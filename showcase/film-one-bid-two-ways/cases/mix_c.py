"""Sound for the 1:57 cut: the 1:16 cut's own soundtrack up to the splice, then the new section's mix
(voice, a chord bed that ducks under the voice, effects from cues.json), crossfaded over 0.3 s.
The new section uses the same synth, levels and soft limiter as mix_short.py, so the join is not heard.
usage: python mix_c.py OLD.mp4   -> full_mix.wav (44.1 kHz stereo)"""
import json, pathlib, subprocess, sys, wave
import numpy as np
import imageio_ffmpeg

HERE = pathlib.Path(__file__).resolve().parent
SR = 44100
SPLICE = 2174 / 30                      # first frame of the new section
FADE = 0.30
TL = json.loads((HERE / "timeline.json").read_text(encoding="utf-8"))
CUES = json.loads((HERE / "cues.json").read_text(encoding="utf-8"))["cues"]
B = {b["id"]: b for b in TL["beats"]}
N = int((TL["duration"] + 0.6) * SR)
rng = np.random.default_rng(11)


def read_wav(p):
    with wave.open(str(p)) as w:
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768


def onepole(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); y = np.empty_like(x); acc = 0.0
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc; y[i] = acc
    return y


# voice
voice = np.zeros(N, np.float32)
for b in TL["beats"]:
    x = read_wav(HERE / "vo" / f"{b['id']}.wav")
    x = x / (np.abs(x).max() + 1e-9) * 0.82
    i = int(b["start"] * SR); voice[i:i + len(x)] += x[: N - i]

# chord bed: the same C the 1:16 cut is holding at the splice, then dark for each lost case and warm for GeM-Ready
NOTE = lambda n: 440 * 2 ** ((n - 69) / 12)
Am, F, G, C = [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [48, 55, 60, 64]
end = lambda i: B[i]["start"] + B[i]["dur"]
S = [B["c1a"]["start"] - .45, B["c2a"]["start"] - .45, B["c3a"]["start"] - .45, end("c3c") + .45]
W = [B["c1c"]["start"] - .5, B["c2c"]["start"] - .5, B["c3c"]["start"] - .5]
E0 = B["e1"]["start"] + 1.45
chords = [(0.0, 0.9, C, False), (0.9, S[0], Am, True)]
for k in range(3):
    s, w, e = S[k], W[k], S[k + 1]
    m = s + (w - s) / 2
    chords += [(s, m, Am, True), (m, w, F, True), (w, e - 1.4, C, True), (e - 1.4, e, G, True)]
chords += [(S[3], E0 - 1.3, F, True), (E0 - 1.3, E0, G, True), (E0, TL["duration"] + 0.2, C, True)]
bed = np.zeros(N, np.float32)
ATT, REL = 0.6, 0.9
for s, e, notes, attack in chords:
    i0, i1 = int(s * SR), min(N, int((e + REL) * SR)); n = i1 - i0
    tt = np.arange(n) / SR
    env = (np.minimum(1, tt / ATT) if attack else np.ones(n)) * np.clip(((e - s) + REL - tt) / REL, 0, 1)
    sig = sum(np.sin(2 * np.pi * NOTE(m) * tt) + 0.5 * np.sin(2 * np.pi * NOTE(m) * 1.003 * tt) for m in notes)
    bed[i0:i1] += (sig * env / len(notes)).astype(np.float32)
bed = onepole(bed, 900) * 0.16
env = np.abs(voice); k = int(0.25 * SR)
env = np.convolve(env, np.ones(k) / k, mode="same")
bed *= 1 - 0.6 * np.clip(env * 8, 0, 1)

# effects: the 1:16 cut's sounds, plus a short swish for the paper wipe
fx = np.zeros(N, np.float32)
for c in CUES:
    i = int(c["t"] * SR)
    if i >= N or i < 0:
        continue
    kind = c["kind"]
    if kind == "stamp":
        n = int(0.5 * SR); tt = np.arange(n) / SR
        thud = np.sin(2 * np.pi * (70 + 40 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 9)
        click = onepole(rng.standard_normal(n).astype(np.float32), 2500) * np.exp(-tt * 60)
        click /= np.abs(click).max() + 1e-9
        s = thud * 0.42 + click * 0.18          # lands on the spoken "Dismissed", so a little under the 1:16 cut's 0.55
    elif kind in ("whoosh", "swish"):
        d = 0.9 if kind == "whoosh" else 0.55
        n = int(d * SR); tt = np.arange(n) / SR
        s = onepole(rng.standard_normal(n).astype(np.float32), 1400 if kind == "whoosh" else 2200) * np.sin(np.pi * tt / d) ** 2
        s = s / (np.abs(s).max() + 1e-9) * (0.25 if kind == "whoosh" else 0.17)
    elif kind == "tick":
        n = int(0.6 * SR); tt = np.arange(n) / SR
        s = (np.sin(2 * np.pi * 1320 * tt) + 0.5 * np.sin(2 * np.pi * 1980 * tt)) * np.exp(-tt * 9) * 0.12
    elif kind == "pop":
        n = int(0.18 * SR); tt = np.arange(n) / SR
        s = np.sin(2 * np.pi * (900 - 2400 * tt) * tt) * np.exp(-tt * 28) * 0.16
    elif kind == "click":
        n = int(0.05 * SR); tt = np.arange(n) / SR
        s = onepole(rng.standard_normal(n).astype(np.float32), 3000) * np.exp(-tt * 120)
        s = s / (np.abs(s).max() + 1e-9) * 0.22
    else:  # chime
        n = int(2.2 * SR); tt = np.arange(n) / SR
        s = sum(np.sin(2 * np.pi * NOTE(m) * tt) for m in (72, 76, 79)) * np.exp(-tt * 2.2) * 0.07
    fx[i:i + len(s)] += s[: N - i].astype(np.float32)

new = voice + bed + fx
new = np.tanh(new * 1.15) / np.tanh(1.15)          # the same soft limit as mix_short.py
mag = np.abs(new)                                   # soft knee above 0.85: peaks stay under the 1:16 cut's 0.96
new = np.where(mag > 0.85, np.sign(new) * (0.85 + 0.11 * np.tanh((mag - 0.85) / 0.11)), new).astype(np.float32)
new = np.stack([new, new], 1)

# the 1:16 cut's soundtrack, decoded
FF = imageio_ffmpeg.get_ffmpeg_exe()
raw = subprocess.run([FF, "-loglevel", "error", "-i", sys.argv[1], "-vn", "-f", "s16le", "-ac", "2", "-ar", str(SR), "-"],
                     capture_output=True, check=True).stdout
old = np.frombuffer(raw, np.int16).astype(np.float32).reshape(-1, 2) / 32768
i0, nf = int(round(SPLICE * SR)), int(FADE * SR)
head = old[: i0 + nf].copy()
head[i0:] *= np.linspace(1, 0, nf)[:, None]
out = np.zeros((i0 + len(new), 2), np.float32)
out[: len(head)] += head
ramp = np.ones(len(new), np.float32); ramp[:nf] = np.linspace(0, 1, nf)
out[i0:] += new * ramp[:, None]

def rms(x): return float(np.sqrt(np.mean(x ** 2)))
print("old voice-section rms", round(rms(old[int(52 * SR):int(70 * SR)]), 4),
      "| new voice-section rms", round(rms(new[int(13 * SR):int(31 * SR)]), 4))
print("peak", round(float(np.abs(out).max()), 3), "length", round(len(out) / SR, 2), "s")
with wave.open(str(HERE / "full_mix.wav"), "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes())

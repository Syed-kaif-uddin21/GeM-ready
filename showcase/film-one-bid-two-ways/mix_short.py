"""Mix the short film's sound: voice clips at their beats, a quiet synthesized chord bed that ducks
under the voice, and a few effects from cues.json. Writes mix.wav (44.1 kHz stereo)."""
import json, pathlib, wave
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
SR = 44100
TL = json.loads((HERE / "timeline.json").read_text(encoding="utf-8"))
CUES = json.loads((HERE / "cues.json").read_text(encoding="utf-8"))["cues"]
N = int((TL["duration"] + 0.5) * SR)
rng = np.random.default_rng(7)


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

# chord bed: darker for the real case, warmer for the product
NOTE = lambda n: 440 * 2 ** ((n - 69) / 12)
a_end = TL["beats"][6]["start"] - 0.4      # b1
chords = []
t = 0.0
for c in [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [45, 52, 57, 60]] * 2:   # Am F G Am
    if t >= a_end: break
    chords.append((t, min(t + 4.0, a_end), c)); t += 4.0
t = a_end
for c in [[48, 55, 60, 64], [53, 57, 60, 65], [55, 59, 62, 67], [48, 55, 60, 64]] * 3:   # C F G C
    if t >= TL["duration"]: break
    chords.append((t, min(t + 4.5, TL["duration"] + 0.5), c)); t += 4.5
bed = np.zeros(N, np.float32)
for s, e, notes in chords:
    i0, i1 = int(s * SR), min(N, int((e + 1.2) * SR)); n = i1 - i0
    tt = np.arange(n) / SR
    env = np.minimum(1, tt / 1.2) * np.clip(((e - s) + 1.2 - tt) / 1.2, 0, 1)
    sig = sum(np.sin(2 * np.pi * NOTE(m) * tt) + 0.5 * np.sin(2 * np.pi * NOTE(m) * 1.003 * tt) for m in notes)
    bed[i0:i1] += (sig * env / len(notes)).astype(np.float32)
bed = onepole(bed, 900) * 0.16
# duck the bed under the voice
env = np.abs(voice); k = int(0.25 * SR)
env = np.convolve(env, np.ones(k) / k, mode="same")
bed *= 1 - 0.6 * np.clip(env * 8, 0, 1)

# effects
fx = np.zeros(N, np.float32)
for c in CUES:
    i = int(c["t"] * SR)
    if c["kind"] == "stamp":
        n = int(0.5 * SR); tt = np.arange(n) / SR
        thud = np.sin(2 * np.pi * (70 + 40 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 9)
        click = onepole(rng.standard_normal(n).astype(np.float32), 2500) * np.exp(-tt * 60)
        click /= np.abs(click).max() + 1e-9
        s = (thud * 0.55 + click * 0.22)
    elif c["kind"] == "whoosh":
        n = int(0.9 * SR); tt = np.arange(n) / SR
        s = onepole(rng.standard_normal(n).astype(np.float32), 1400) * np.sin(np.pi * tt / 0.9) ** 2
        s = s / (np.abs(s).max() + 1e-9) * 0.25
    elif c["kind"] == "tick":
        n = int(0.6 * SR); tt = np.arange(n) / SR
        s = (np.sin(2 * np.pi * 1320 * tt) + 0.5 * np.sin(2 * np.pi * 1980 * tt)) * np.exp(-tt * 9) * 0.12
    elif c["kind"] == "pop":
        n = int(0.18 * SR); tt = np.arange(n) / SR
        s = np.sin(2 * np.pi * (900 - 2400 * tt) * tt) * np.exp(-tt * 28) * 0.16
    elif c["kind"] == "click":
        n = int(0.05 * SR); tt = np.arange(n) / SR
        s = onepole(rng.standard_normal(n).astype(np.float32), 3000) * np.exp(-tt * 120)
        s = s / (np.abs(s).max() + 1e-9) * 0.22
    else:  # chime
        n = int(2.2 * SR); tt = np.arange(n) / SR
        s = sum(np.sin(2 * np.pi * NOTE(m) * tt) for m in (72, 76, 79)) * np.exp(-tt * 2.2) * 0.07
    fx[i:i + len(s)] += s[: N - i].astype(np.float32)

for name, part in (("voice", voice), ("bed", bed), ("fx", fx)):
    print(name, "peak", round(float(np.abs(part).max()), 3))
mix = voice + bed + fx
peak = float(np.abs(mix).max())
mix = np.tanh(mix * 1.15) / np.tanh(1.15)   # soft limit, keeps the voice level
stereo = np.stack([mix, mix], 1)
with wave.open(str(HERE / "mix.wav"), "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(stereo, -1, 1) * 32767).astype(np.int16).tobytes())
print("mix.wav", round(N / SR, 2), "s, peak", round(float(peak), 3))

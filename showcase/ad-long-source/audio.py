"""Build the soundtrack: synthesized music by mood, sound effects at page cues, voice lines at their
timeline starts, music ducked under the voice, then a soft limiter. Writes mix.wav (44.1 kHz stereo).

usage: python audio.py
"""
import json, pathlib, wave
import numpy as np
import scipy.signal as ss

SR = 44100
HERE = pathlib.Path(__file__).resolve().parent
TL = json.loads((HERE / "timeline.json").read_text(encoding="utf-8"))
CU = json.loads((HERE / "cues.json").read_text(encoding="utf-8"))
N = int((TL["duration"] + 0.6) * SR)


def T(d):
    return np.arange(int(d * SR)) / SR


def mf(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def filt(x, kind, f, order=2):
    w = np.array(f, dtype=float) / (SR / 2)
    b, a = ss.butter(order, w, kind)
    return ss.lfilter(b, a, x)


def noise(n, seed):
    return np.random.default_rng(seed).standard_normal(n)


def add(buf, t0, sig, gain=1.0, pan=0.0):
    i = int(round(t0 * SR))
    if i >= len(buf) or len(sig) == 0:
        return
    if i < 0:
        sig = sig[-i:]; i = 0
    sig = sig[: len(buf) - i]
    if sig.ndim == 1:
        gl, gr = min(1.0, 1 - pan), min(1.0, 1 + pan)
        buf[i:i + len(sig), 0] += sig * gain * gl
        buf[i:i + len(sig), 1] += sig * gain * gr
    else:
        buf[i:i + len(sig)] += sig * gain


def fades(x, a=0.01, r=0.03):
    n = len(x); e = np.ones(n)
    na, nr = min(n, int(a * SR)), min(n, int(r * SR))
    if na: e[:na] = np.linspace(0, 1, na)
    if nr: e[n - nr:] *= np.linspace(1, 0, nr)
    return x * e


# ---------------- instruments ----------------
def pluck(f, dur, decay=3.0, nh=8, tilt=1.3, inharm=0.0):
    t = T(dur); y = np.zeros_like(t)
    for k in range(1, nh + 1):
        fk = f * k * (1 + inharm * k * k)
        if fk > SR / 2.3:
            break
        y += (1 / k ** tilt) * np.exp(-t * decay * (1 + 0.45 * (k - 1))) * np.sin(2 * np.pi * fk * t + 0.3 * k)
    return fades(y * np.minimum(1, t / 0.003), 0.0, 0.02)


def marimba(f, dur=0.9):
    t = T(dur)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t * 5) + 0.35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 14) \
        + 0.12 * np.sin(2 * np.pi * f * 9.6 * t) * np.exp(-t * 30)
    return fades(y * np.minimum(1, t / 0.002), 0, 0.02)


def bell(f, dur=1.4, amp=(1, .5, .28, .14), ratios=(1, 2.76, 5.4, 8.93), dec=(2.6, 5, 9, 14)):
    t = T(dur); y = np.zeros_like(t)
    for a, r, d in zip(amp, ratios, dec):
        if f * r < SR / 2.3:
            y += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d)
    return fades(y * np.minimum(1, t / 0.002), 0, 0.03)


def saw(f, dur, nh=12):
    t = T(dur); y = np.zeros_like(t)
    for k in range(1, nh + 1):
        if f * k > SR / 2.3:
            break
        y += np.sin(2 * np.pi * f * k * t) / k
    return y


def kick():
    t = T(0.32); f = 48 + 80 * np.exp(-t * 32)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 10)


def clap(seed):
    t = T(0.16); n = filt(noise(len(t), seed), "band", [900, 2600])
    e = np.exp(-t * 28) + 0.6 * np.exp(-np.maximum(0, t - 0.012) * 60) * (t > 0.012)
    return n * e * 0.8


def shaker(seed):
    t = T(0.06)
    return filt(noise(len(t), seed), "high", 6500) * np.exp(-t * 70) * 0.5


# ---------------- music ----------------
def chord_loop(dur, bpm, prog, seed, style):
    beat = 60 / bpm; bar = 4 * beat
    out = np.zeros((int((dur + 2) * SR), 2)); rng = np.random.default_rng(seed)
    nb = int(np.ceil(dur / bar))
    for b in range(nb):
        root, tones = prog[b % len(prog)]
        t0 = b * bar
        # bass
        for off, m, d in ((0, root, 0.9), (1.5, root, 0.4), (2, root + 7, 0.9), (3.5, root + 12, 0.4)):
            add(out, t0 + off * beat, pluck(mf(root if m == root else m), d * beat * 1.6, decay=5, nh=4, tilt=1.6), 0.30)
        # drums
        for k in (0, 2):
            add(out, t0 + k * beat, kick(), 0.42)
        for k in (1, 3):
            add(out, t0 + k * beat, clap(seed * 100 + b * 4 + k), 0.16, pan=0.15)
        for k in range(8):
            add(out, t0 + k * beat / 2 + 0.004 * rng.standard_normal(), shaker(seed * 1000 + b * 8 + k), 0.10 if k % 2 else 0.06, pan=-0.3)
        if style == "uke":
            for off in (0.5, 1.5, 2.5, 3.5):
                for j, m in enumerate(tones):
                    add(out, t0 + off * beat + 0.011 * j, pluck(mf(m), 0.45, decay=7, nh=7, tilt=1.2), 0.075, pan=0.25 - 0.1 * j)
            if b % 2 == 0:
                for j, off in enumerate((0, 1, 2)):
                    add(out, t0 + off * beat, bell(mf(tones[j] + 12), 1.2), 0.05, pan=-0.35)
        else:  # marimba
            pat = (0, 1, 2, 1, 0, 2, 1, 2)
            for k in range(8):
                m = tones[pat[k]] + (12 if k in (2, 5) else 0)
                add(out, t0 + k * beat / 2, marimba(mf(m)), 0.10 if k % 2 == 0 else 0.07, pan=0.3 if k % 2 else -0.2)
            if b % 2 == 1:
                add(out, t0 + 3 * beat, bell(mf(tones[2] + 24), 1.0), 0.035, pan=0.4)
    return out[: int(dur * SR)]


def spooky(dur, seed):
    out = np.zeros((int((dur + 2) * SR), 2))
    t = T(dur + 1)
    drone = filt(saw(mf(33), dur + 1) + 0.7 * saw(mf(40), dur + 1), "low", 520)
    drone *= (1 - 0.35 * (0.5 + 0.5 * np.sin(2 * np.pi * 4.6 * t))) * 0.09
    out[: len(drone), 0] += drone; out[: len(drone), 1] += drone * 0.92
    e8 = 60 / 92 / 2
    pat = [45, None, 52, None, 45, None, 51, None, 45, None, 52, None, 53, None, 52, None]
    for k in range(int(dur / e8)):
        m = pat[k % len(pat)]
        if m is not None:
            add(out, k * e8, pluck(mf(m), 0.35, decay=11, nh=6, tilt=1.4), 0.17, pan=-0.2 if (k // 2) % 2 else 0.2)
    for k in range(0, int(dur / (e8 * 32)) + 1):  # eerie glide every 4 bars
        tt = T(2.4); f = mf(81) * (1 - 0.06 * tt) * (1 + 0.012 * np.sin(2 * np.pi * 6 * tt))
        g = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * tt / 2.4) ** 2
        add(out, k * e8 * 32 + e8 * 8, g, 0.035, pan=0.4)
    return out[: int(dur * SR)]


def sad(dur, seed):
    out = np.zeros((int((dur + 3) * SR), 2))
    e8 = 60 / 66 / 2
    prog = [(45, [57, 60, 64]), (41, [57, 60, 65]), (48, [55, 60, 64]), (43, [55, 59, 62])]
    pat = (0, 1, 2, 1, 0, 1, 2, 1)
    nb = int(np.ceil(dur / (8 * e8)))
    for b in range(nb):
        root, tones = prog[b % 4]; t0 = b * 8 * e8
        add(out, t0, pluck(mf(root - 12), 3.0, decay=1.2, nh=5, tilt=1.7), 0.22)
        add(out, t0, pluck(mf(root), 3.0, decay=1.4, nh=5, tilt=1.7), 0.10)
        for k in range(8):
            m = tones[pat[k]] + (12 if k == 2 else 0)
            add(out, t0 + k * e8, pluck(mf(m), 1.6, decay=2.2, nh=6, tilt=1.8, inharm=0.0002), 0.085, pan=0.25 if k % 2 else -0.25)
        pad = sum(np.sin(2 * np.pi * mf(m) * T(8 * e8 + 0.6)) for m in tones) / 3
        pad *= np.sin(np.pi * np.linspace(0, 1, len(pad))) ** 1.5
        add(out, t0, pad, 0.03)
    return out[: int(dur * SR)]


def make_music():
    buf = np.zeros((N, 2))
    for i, (t0, t1, mood) in enumerate(CU["music"]):
        dur = t1 - t0
        if mood == "bright":
            seg = chord_loop(dur, 112, [(48, [60, 64, 67]), (43, [59, 62, 67]), (45, [57, 60, 64]), (41, [57, 60, 65])], i + 1, "uke")
        elif mood == "bright2":
            seg = chord_loop(dur, 112, [(48, [60, 64, 67]), (45, [57, 60, 64]), (41, [57, 60, 65]), (43, [55, 59, 62])], i + 1, "marimba")
        elif mood == "spooky":
            seg = spooky(dur, i + 1)
        else:
            seg = sad(dur, i + 1)
        n = len(seg); e = np.ones(n)
        fi, fo = int(0.5 * SR), int(1.0 * SR)
        e[:fi] = np.linspace(0, 1, fi); e[n - fo:] *= np.linspace(1, 0, fo)
        add(buf, t0, seg * e[:, None])
    return buf


# ---------------- sound effects ----------------
def fx_whoosh(p, s):
    t = T(0.55); n = noise(len(t), s)
    out = np.zeros_like(t)
    for j, fc in enumerate(np.geomspace(500, 3500, 12)):
        seg = slice(int(j * len(t) / 12), int((j + 1) * len(t) / 12) + 400)
        out[seg] += filt(n, "band", [fc * 0.7, fc * 1.3])[seg] * 0.5
    return out * np.sin(np.pi * t / t[-1]) ** 2 * 0.55


def fx_pop(p, s):
    t = T(0.09); f = 300 + 900 * np.exp(-t * 60)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 40) * 0.6


def fx_horn(p, s):
    out = np.zeros(int(0.5 * SR))
    for k in range(2):
        t = T(0.16); y = np.tanh(2.5 * (np.sin(2 * np.pi * 415 * t) + 0.8 * np.sin(2 * np.pi * 523 * t)))
        y = filt(y, "low", 2600) * fades(np.ones_like(t), 0.01, 0.03)
        i = int(k * 0.24 * SR); out[i:i + len(y)] += y
    return out * 0.32 * (p or 1)


def fx_notif(p, s):
    return np.concatenate([bell(1319, 0.14, dec=(18, 25, 30, 40)), bell(1760, 0.5, dec=(8, 12, 20, 30))]) * 0.35


def fx_drumroll(p, s):
    d = max(0.6, p or 2.0); t = T(d); out = np.zeros_like(t); n = filt(noise(len(t), s), "band", [1200, 6000])
    hits = np.arange(0, d, 1 / 26)
    env = np.zeros_like(t)
    for h in hits:
        i = int(h * SR); m = min(len(t) - i, int(0.04 * SR))
        env[i:i + m] += np.exp(-np.arange(m) / SR * 80)
    out = n * env * (0.15 + 0.85 * (t / d) ** 1.6)
    return out * 0.22


def fx_thud(p, s):
    t = T(0.6); f = 40 + 90 * np.exp(-t * 18)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7)
    y += filt(noise(len(t), s), "low", 400) * np.exp(-t * 25) * 0.6
    return y * 0.85


def fx_sting(p, s):
    out = np.zeros(int(1.6 * SR))
    for m in (45, 48, 52, 57):
        y = filt(saw(mf(m), 1.6, 10), "low", 1800) * np.exp(-T(1.6) * 2.2)
        out += y
    return fades(out * np.minimum(1, T(1.6) / 0.01), 0, 0.05) * 0.13


def fx_marker(p, s):
    t = T(0.42); n = noise(len(t), s)
    y = filt(n, "band", [2200, 5200]) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t)) * np.sin(np.pi * t / t[-1])
    return y * 0.10


def fx_confetti(p, s):
    rng = np.random.default_rng(s); out = np.zeros(int(1.4 * SR))
    pop = filt(noise(int(0.08 * SR), s), "band", [400, 3000]) * np.exp(-T(0.08) * 50)
    out[: len(pop)] += pop * 0.8
    for k in range(18):
        i = int(rng.uniform(0.05, 1.1) * SR); b = bell(rng.uniform(2200, 4800), 0.25, dec=(18, 30, 40, 50))
        out[i:i + len(b)] += b * rng.uniform(0.05, 0.12)
    return out


def fx_scratch(p, s):
    t = T(0.55); n = noise(len(t), s)
    fc = 900 + 700 * np.sin(2 * np.pi * 7 * t)
    y = np.zeros_like(t)
    for j in range(10):
        seg = slice(int(j * len(t) / 10), int((j + 1) * len(t) / 10))
        c = float(np.mean(fc[seg]))
        y[seg] = filt(n, "band", [c * 0.6, c * 1.5])[seg]
    y *= np.abs(np.sin(2 * np.pi * 3.5 * t)) ** 0.5 * np.exp(-t * 2)
    return y * 0.6


def fx_dun(p, s):
    idx = int(p or 0); m = (40, 40, 36)[idx]; d = (0.42, 0.42, 1.6)[idx]
    t = T(d); y = filt(saw(mf(m), d, 14) + 0.6 * saw(mf(m + 12), d, 8), "low", 900 + 300 * idx)
    return fades(y * np.minimum(1, t / 0.008) * np.exp(-t * (5 if idx < 2 else 1.6)), 0, 0.05) * 0.2


def fx_blip(p, s):
    f = p or 800; t = T(0.08)
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 45) * 0.22


def fx_tick(p, s):
    t = T(0.025)
    return filt(noise(len(t), s), "band", [2500, 6000]) * np.exp(-t * 300) * 0.35


def fx_trombone(p, s):
    notes = [(58, 0.42), (57, 0.42), (56, 0.42), (55, 1.4)]
    out = []
    for j, (m, d) in enumerate(notes):
        t = T(d); vib = 1 + (0.012 * np.sin(2 * np.pi * 5.5 * t) * (t / d) if j == 3 else 0)
        f = mf(m) * vib
        ph = 2 * np.pi * np.cumsum(f) / SR
        y = sum(np.sin(k * ph) / k ** 0.9 for k in range(1, 9))
        wah = 0.35 + 0.65 * np.sin(np.pi * np.minimum(1, t / (0.35 if j < 3 else 0.5)) / 2)
        y = filt(y, "low", 1600) * wah * fades(np.ones_like(t), 0.02, 0.06 if j < 3 else 0.35)
        out.append(y)
    return np.concatenate(out) * 0.16


def fx_splash(p, s):
    rng = np.random.default_rng(s); t = T(0.9)
    y = filt(noise(len(t), s), "band", [400, 3500]) * np.exp(-t * 6) * np.minimum(1, t / 0.01)
    for k in range(10):
        i = int(rng.uniform(0.05, 0.7) * SR); f = rng.uniform(700, 1600); tt = T(0.06)
        d = np.sin(2 * np.pi * np.cumsum(f * (1 + 2 * tt)) / SR) * np.exp(-tt * 70)
        y[i:i + len(d)] += d * 0.25
    return y * 0.45


def fx_knock(p, s):
    t = T(0.25)
    y = filt(noise(len(t), s), "band", [300, 1600]) * np.exp(-t * 40) + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 28)
    return y * 0.9


def fx_rewind(p, s):
    d = p or 2.4; t = T(d)
    f = 1800 + 900 * np.sin(2 * np.pi * 11 * t) + 600 * t
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.25 + filt(noise(len(t), s), "band", [2500, 7000]) * 0.4
    y *= (0.6 + 0.4 * np.sin(2 * np.pi * 23 * t)) * fades(np.ones_like(t), 0.05, 0.25)
    return y * 0.32


def fx_chime(p, s):
    out = np.zeros(int(1.6 * SR))
    for j, m in enumerate((84, 88, 91, 96)):
        b = bell(mf(m), 1.2); i = int(j * 0.075 * SR); out[i:i + len(b)] += b
    return out * 0.12


def fx_boing(p, s):
    t = T(0.6); f = 220 * (1 + 0.6 * np.exp(-t * 6) * np.sin(2 * np.pi * 14 * t)) * (1 + 0.4 * t)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4) * 0.35


def fx_scan(p, s):
    d = p or 1.6; t = T(d); f = 300 + 500 * t / d
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.5 + 0.5 * np.sin(2 * np.pi * 18 * t))
    return y * fades(np.ones_like(t), 0.08, 0.2) * 0.07


def fx_ding(p, s):
    return bell(1568, 0.9) * 0.24


def fx_typing(p, s):
    d = p or 2; rng = np.random.default_rng(s); out = np.zeros(int((d + 0.1) * SR)); tt = 0.0
    while tt < d:
        k = filt(noise(int(0.02 * SR), int(tt * 1000) + s), "band", [1500, 5500]) * np.exp(-T(0.02) * 260)
        i = int(tt * SR); out[i:i + len(k)] += k * rng.uniform(0.5, 1.0)
        tt += rng.uniform(0.055, 0.12)
    return out * 0.22


def fx_scribble(p, s):
    t = T(0.55); y = filt(noise(len(t), s), "band", [1800, 4500]) * np.abs(np.sin(2 * np.pi * 9 * t)) ** 2
    return y * 0.25


def fx_click(p, s):
    t = T(0.03)
    return filt(noise(len(t), s), "band", [1500, 5000]) * np.exp(-t * 220) * 0.6


def fx_party(p, s):
    t = T(0.8); f = 470 * (1 + 0.08 * t) * (1 + 0.01 * np.sin(2 * np.pi * 7 * t))
    y = np.tanh(3 * np.sin(2 * np.pi * np.cumsum(f) / SR)) * fades(np.ones_like(t), 0.02, 0.15)
    out = np.zeros(int(1.6 * SR)); out[: len(y)] += filt(y, "low", 3000) * 0.18
    c = fx_confetti(None, s + 1); out[int(0.15 * SR):int(0.15 * SR) + len(c)] += c[: len(out) - int(0.15 * SR)]
    return out


def fx_alarm(p, s):
    t = T(1.0); f = np.where((t * 4).astype(int) % 2 == 0, 880, 660)
    y = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.5 + np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.5
    return filt(y, "low", 2500) * fades(np.ones_like(t), 0.01, 0.1) * 0.12


def fx_engine(p, s):
    d = p or 2.5; t = T(d); rate = 18 + 10 * (t / d)
    ph = 2 * np.pi * np.cumsum(rate) / SR
    puls = (0.5 + 0.5 * np.sin(ph)) ** 3
    y = filt(saw(70, d, 10) + 0.5 * filt(noise(len(t), s), "low", 500), "low", 900) * puls
    return y * fades(np.ones_like(t), 0.3, 0.4) * 0.35


def fx_tada(p, s):
    out = np.zeros(int(1.8 * SR))
    for j, (m, off) in enumerate(((72, 0), (76, 0.0), (79, 0.0), (84, 0.16))):
        y = pluck(mf(m), 1.5, decay=2.2, nh=7, tilt=1.2) + 0.5 * bell(mf(m + 12), 1.5)
        i = int(off * SR); out[i:i + len(y)] += y
    return out * 0.11


FX = {k[3:]: v for k, v in globals().items() if k.startswith("fx_")}


def make_sfx():
    buf = np.zeros((N, 2))
    missing = set()
    for j, (t0, name, p) in enumerate(CU["cues"]):
        f = FX.get(name)
        if not f:
            missing.add(name); continue
        add(buf, t0, f(p, 1000 + j))
    if missing:
        print("missing fx:", missing)
    return buf


# ---------------- voice ----------------
def read_wav(path):
    with wave.open(str(path), "rb") as w:
        assert w.getframerate() == SR and w.getsampwidth() == 2, path
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32768
        if w.getnchannels() == 2:
            x = x.reshape(-1, 2).mean(1)
    return x


def make_voice():
    v = np.zeros(N)
    for lid, L in TL["lines"].items():
        x = read_wav(HERE / "vo" / L["wav"])
        rms = np.sqrt(np.mean(x ** 2)) + 1e-9
        g = min(0.13 / rms, 0.92 / (np.max(np.abs(x)) + 1e-9))
        x = fades(x * g, 0.005, 0.02)
        i = int(round(L["s"] * SR)); m = min(len(x), N - i)
        v[i:i + m] += x[:m]
    return v


def duck_env(v):
    hop = 441
    blocks = np.abs(v[: len(v) // hop * hop]).reshape(-1, hop).max(1)
    on = (blocks > 0.02).astype(float)
    env = np.zeros_like(on); g = 0.0
    a, r = 1 - np.exp(-1 / 8), 1 - np.exp(-1 / 45)   # ~80 ms attack, ~450 ms release at 100 Hz
    # look ahead 120 ms so the music dips just before the word
    on = np.maximum(on, np.concatenate([on[12:], np.zeros(12)]))
    for k in range(len(on)):
        g += (a if on[k] > g else r) * (on[k] - g); env[k] = g
    full = np.interp(np.arange(len(v)), np.arange(len(env)) * hop + hop / 2, env)
    return full


def limiter(x, thr=0.89):
    hop = 256
    n = len(x) // hop * hop
    pk = np.abs(x[:n]).max(1).reshape(-1, hop).max(1)
    g = np.minimum(1.0, thr / (pk + 1e-9))
    g = np.minimum(g, np.concatenate([g[1:], [1.0]]))   # look ahead one block
    sm = np.empty_like(g); cur = 1.0
    for k in range(len(g)):
        cur = g[k] if g[k] < cur else cur + (g[k] - cur) * 0.02
        sm[k] = cur
    gs = np.interp(np.arange(len(x)), np.arange(len(sm)) * hop, sm)
    return x * gs[:, None]


def main():
    music = make_music(); sfx = make_sfx(); voice = make_voice()
    duck = duck_env(voice)
    music *= (1.25 * (1 - 0.66 * duck))[:, None]
    mix = music + sfx * 0.8
    mix[:, 0] += voice; mix[:, 1] += voice
    mix = limiter(mix)
    mix = mix / max(1e-9, np.max(np.abs(mix))) * 0.94
    vr = np.sqrt(np.mean(voice[voice != 0] ** 2)); print("voice rms dBFS", round(20 * np.log10(vr), 1))
    seg = mix[int(10 * SR):int(20 * SR)]
    print("mix rms 10-20s dBFS", round(20 * np.log10(np.sqrt(np.mean(seg ** 2))), 1), "peak", round(np.max(np.abs(mix)), 3))
    pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
    with wave.open(str(HERE / "mix.wav"), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    print("wrote mix.wav", round(len(mix) / SR, 2), "s")


if __name__ == "__main__":
    main()

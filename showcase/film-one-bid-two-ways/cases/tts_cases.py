"""Voice for the film's new section, "three more real bids": one clip per line with edge-tts (sends only the
script text), trimmed of silence, laid out in time from the splice point (t = 0). Writes vo/*.wav and
timeline.js (window.TL) / timeline.json. Same voices and rates as the 1:16 cut, so the join is not heard."""
import asyncio, json, pathlib, subprocess, wave
import numpy as np
import edge_tts, imageio_ffmpeg

HERE = pathlib.Path(__file__).resolve().parent
VO = HERE / "vo"; VO.mkdir(exist_ok=True)
FF = imageio_ffmpeg.get_ffmpeg_exe()
SR = 44100
VOICES = {
    "N": ("en-IN-PrabhatNeural", "+12%"),          # narrator
    "M": ("en-IN-NeerjaExpressiveNeural", "+22%"),  # Meera, a made-up seller
}

# (id, voice, spoken text, gap before it in seconds, hold after it in seconds)
LINES = [
    ("c0", "N", "Canwork wasn't alone.", 0.75, 0.45),
    ("c1a", "N", "Digitech, a small startup. The bid: fifty crore turnover. No relief for small firms.", 0.5, 0.15),
    ("c1b", "N", "Dismissed.", 0.15, 0.5),
    ("c1c", "N", "Gem-Ready would catch that before you bid.", 0.15, 0.6),
    ("c2a", "N", "Masjid Moth. Bid page: a hundred lakh. Buyer's terms: a hundred crore.", 0.5, 0.2),
    ("c2b", "N", "Bidding meant accepting the terms. Dismissed.", 0.1, 0.5),
    ("c2c", "N", "Gem-Ready flags the clash in time to ask the buyer.", 0.15, 0.6),
    ("c3a", "N", "Trijal: experience certificates, but no work order for each year.", 0.5, 0.15),
    ("c3b", "N", "Dismissed.", 0.15, 0.1),
    ("c3m", "M", "Again?!", 0.1, 0.4),
    ("c3c", "N", "Gem-Ready asks for the work orders. Matching each year comes next.", 0.15, 0.6),
    ("c4", "M", "Fine. I'll read the boring clauses.", 0.4, 0.15),
    ("e1", "N", "Gem-Ready already did. Check before you bid.", 0.15, 1.7),
]


def decode(mp3):
    raw = subprocess.run([FF, "-loglevel", "error", "-i", str(mp3), "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def trim(x, thr=0.012, max_pause=11):
    idx = np.where(np.abs(x) > thr)[0]
    if not len(idx):
        return x
    a, b = max(0, idx[0] - int(0.02 * SR)), min(len(x), idx[-1] + int(0.06 * SR))
    x = x[a:b]
    # shorten long pauses inside a line to 0.22 s
    k = int(0.02 * SR); n = len(x) // k
    loud = np.array([np.abs(x[i * k:(i + 1) * k]).max() > thr for i in range(n)] + [True])
    keep, run = [], 0
    for i in range(n):
        run = 0 if loud[i] else run + 1
        if run <= max_pause:
            keep.append(x[i * k:(i + 1) * k])
    keep.append(x[n * k:])
    return np.concatenate(keep)


async def synth(lid, v, text):
    mp3 = VO / f"{lid}.mp3"
    if not mp3.exists():
        voice, rate = VOICES[v]
        await edge_tts.Communicate(text, voice, rate=rate).save(str(mp3))
    x = trim(decode(mp3))
    with wave.open(str(VO / f"{lid}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
    return len(x) / SR


async def main():
    durs = await asyncio.gather(*(synth(l[0], l[1], l[2]) for l in LINES))
    t, beats = 0.0, []
    for (lid, v, text, gap, hold), d in zip(LINES, durs):
        t += gap
        beats.append({"id": lid, "start": round(t, 3), "dur": round(d, 3), "end": round(t + d + hold, 3), "voice": v, "text": text})
        t += d + hold
    tl = {"duration": round(t, 3), "beats": beats}
    (HERE / "timeline.json").write_text(json.dumps(tl, indent=1), encoding="utf-8")
    (HERE / "timeline.js").write_text("window.TL = " + json.dumps(tl) + ";\n", encoding="utf-8")
    for b in beats:
        print(f"{b['id']:4} {b['start']:6.2f}  {b['dur']:5.2f}  -> {b['end']:6.2f}  {b['text']}")
    print("duration", tl["duration"])


asyncio.run(main())

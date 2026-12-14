"""Voice for the short GeM-Ready film: one clip per line with edge-tts (sends only the script text),
trimmed of silence, laid out in time. Writes vo/*.wav and timeline.js (window.TL) / timeline.json."""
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
    ("t0", "N", "One seller. Two ways.", 0.6, 0.6),
    ("a1", "N", "Without Gem-Ready. A real bid.", 0.4, 0.2),
    ("a2", "N", "Page one says: M.S.E. relaxation for turnover... Yes.", 0.2, 0.35),
    ("a3", "M", "Exempt! I'm micro. I qualify!", 0.1, 0.25),
    ("a4", "M", "Easy bid. Chai time.", 0.1, 0.5),
    ("a5", "N", "Narrator here. A real firm trusted that exact line.", 0.2, 0.4),
    ("a6", "N", "But the buyer's own clause wants turnover of one and a half times the bid value. No exemption for small firms.", 0.1, 0.3),
    ("a7", "N", "Be honest. You skim terms too.", 0.1, 0.5),
    ("a8", "N", "The firm bid, waited, and, if it's anything like us, refreshed the page forty-seven times.", 0.1, 0.2),
    ("a9", "N", "Disqualified.", 0.3, 0.5),
    ("a10", "N", "The High Court dismissed the petition.", 0.2, 0.7),
    ("b1", "N", "With Gem-Ready, on a demo bid, Meera saves documents once.", 0.4, 0.4),
    ("b2", "N", "Uploads the bid. Gem-Ready reads every clause. Even the boring ones.", 0.2, 0.3),
    ("b3", "N", "Before the deadline, it says what would get the bid rejected.", 0.2, 0.3),
    ("b4", "N", "Here: the I.S.O. certificate ends twenty-six days too early. Page forty-one.", 0.2, 0.2),
    ("b5", "M", "Twenty-six days?!", 0.1, 0.4),
    ("b6", "N", "Upload the new certificate. Gem-Ready reads the date.", 0.2, 0.4),
    ("b7", "N", "Nothing blocks the bid now.", 0.2, 0.5),
    ("b8", "N", "Download the packet, in the bid's order. The seller signs and uploads on Gem.", 0.2, 0.2),
    ("b9", "M", "Chai time. For real this time.", 0.1, 0.8),
    ("e1", "N", "Gem-Ready. Check before you bid.", 0.3, 1.5),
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
    x = trim(decode(mp3), max_pause=28 if lid == "a2" else 11)  # keep the beat before "Yes"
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
        print(f"{b['id']}  {b['start']:6.2f}  {b['dur']:5.2f}  -> {b['end']:6.2f}")
    print("duration", tl["duration"])


asyncio.run(main())

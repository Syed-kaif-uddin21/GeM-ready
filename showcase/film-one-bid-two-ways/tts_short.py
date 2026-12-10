"""Voice for the short GeM-Ready film: one clip per line with edge-tts (sends only the script text),
trimmed of silence, laid out in time. Writes vo/*.wav and timeline.js (window.TL) / timeline.json."""
import asyncio, json, pathlib, subprocess, wave
import numpy as np
import edge_tts, imageio_ffmpeg

HERE = pathlib.Path(__file__).resolve().parent
VO = HERE / "vo"; VO.mkdir(exist_ok=True)
FF = imageio_ffmpeg.get_ffmpeg_exe()
SR = 44100
VOICE, RATE = "en-IN-PrabhatNeural", "+6%"

# (id, spoken text, gap before it in seconds, hold after it in seconds)
LINES = [
    ("t0", "One bid. Two ways.", 0.6, 0.7),
    ("a1", "Without Gem-Ready. This is a real bid.", 0.5, 0.3),
    ("a2", "Page one says small firms get relaxation on turnover.", 0.2, 0.5),
    ("a3", "But the buyer's own clause asks for turnover of one and a half times the bid value, and gives small firms no exemption.", 0.2, 0.6),
    ("a4", "Nobody spots the clash. The bid is disqualified.", 0.2, 0.4),
    ("a5", "And the High Court dismisses the petition.", 0.1, 1.0),
    ("b1", "With Gem-Ready, the seller saves documents once.", 0.4, 0.5),
    ("b2", "Uploads the bid. Gem-Ready reads all of it, the buyer's own clauses too.", 0.2, 0.5),
    ("b3", "And before the deadline, it says what would get the bid rejected.", 0.2, 0.5),
    ("b4", "Here, the I.S.O. certificate ends twenty-six days too early. With the page in the bid.", 0.2, 0.6),
    ("b5", "Upload the new certificate. Gem-Ready reads the date.", 0.2, 0.5),
    ("b6", "Nothing blocks the bid now.", 0.2, 0.6),
    ("b7", "Download the packet, in the bid's order. The seller signs and uploads on Gem.", 0.2, 0.8),
    ("e1", "Gem-Ready. Check before you bid.", 0.3, 1.8),
]


def decode(mp3):
    raw = subprocess.run([FF, "-loglevel", "error", "-i", str(mp3), "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def trim(x, thr=0.012):
    idx = np.where(np.abs(x) > thr)[0]
    if not len(idx):
        return x
    a, b = max(0, idx[0] - int(0.02 * SR)), min(len(x), idx[-1] + int(0.06 * SR))
    return x[a:b]


async def synth(lid, text):
    mp3 = VO / f"{lid}.mp3"
    if not mp3.exists():
        await edge_tts.Communicate(text, VOICE, rate=RATE).save(str(mp3))
    x = trim(decode(mp3))
    with wave.open(str(VO / f"{lid}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
    return len(x) / SR


async def main():
    durs = await asyncio.gather(*(synth(l[0], l[1]) for l in LINES))
    t, beats = 0.0, []
    for (lid, text, gap, hold), d in zip(LINES, durs):
        t += gap
        beats.append({"id": lid, "start": round(t, 3), "dur": round(d, 3), "end": round(t + d + hold, 3), "text": text})
        t += d + hold
    tl = {"duration": round(t, 3), "beats": beats}
    (HERE / "timeline.json").write_text(json.dumps(tl, indent=1), encoding="utf-8")
    (HERE / "timeline.js").write_text("window.TL = " + json.dumps(tl) + ";\n", encoding="utf-8")
    for b in beats:
        print(f"{b['id']}  {b['start']:6.2f}  {b['dur']:5.2f}  -> {b['end']:6.2f}")
    print("duration", tl["duration"])


asyncio.run(main())

"""Voiceover for the long GeM-Ready ad.

Generates one clip per line with edge-tts (Microsoft neural voices), trims silence,
then lays the lines out scene by scene and writes timeline.js / timeline.json.
"""
import asyncio, hashlib, json, pathlib, subprocess, wave
import numpy as np
import edge_tts, imageio_ffmpeg

HERE = pathlib.Path(__file__).resolve().parent
VO = HERE / "vo"; VO.mkdir(exist_ok=True)
FF = imageio_ffmpeg.get_ffmpeg_exe()
SR = 44100

VOICES = {
    "N": ("en-IN-PrabhatNeural", "+25%", "+0Hz"),          # narrator
    "M": ("en-IN-NeerjaExpressiveNeural", "+12%", "+0Hz"),  # Meera
    "K": ("kn-IN-SapnaNeural", "+5%", "+0Hz"),             # Kannada
    "H": ("hi-IN-SwaraNeural", "+5%", "+0Hz"),             # Hindi
    "R": ("en-IN-PrabhatNeural", "+0%", "-22Hz"),          # Raju the forklift
}

# (id, voice, spoken text, caption or None, gap before the line in seconds)
SCENES = [
 dict(id="A", lead=.6, tail=0.7, lines=[
  ("a1", "N", "This is Meera.", None, 0),
  ("a2", "M", "Hi!", None, .25),
  ("a3", "N", "She runs a six-person firm in Peenya, Bengaluru.", None, .35),
  ("a4", "N", "She has survived G.S.T. returns, every single month.", None, .5),
  ("a5", "N", "A forklift named Raju.", None, .35)]),
 dict(id="B", lead=.4, tail=1.12, lines=[
  ("b1", "N", "But today, she faces her toughest opponent yet.", None, 0),
  ("b2", "N", "A real Gem bid.", None, 2.9),
  ("b3", "N", "Bid details. A tender notice. Zero pictures.", None, .35)]),
 dict(id="C", lead=.3, tail=1.12, lines=[
  ("c1", "N", "One real bid.", None, 0),
  ("c2", "N", "One clause.", None, .15),
  ("c3", "N", "Two endings.", None, .15)]),
 dict(id="D", lead=.7, tail=0.63, lines=[
  ("d1", "N", "Page one: North Western Railway, Jodhpur. A services bid.", "Page 1: North Western Railway, Jodhpur. A services bid.", 0),
  ("d2", "N", "And one beautiful line: M.S.E. relaxation for turnover... Yes.", "And one beautiful line: “MSE Relaxation for Turnover: Yes.”", .3),
  ("d3", "M", "Exempt! I'm micro. I qualify!", "Exempt! I’m micro. I qualify!", .45),
  ("d4", "M", "Easy bid. Chai time.", "Easy bid. Chai time.", .6)]),
 dict(id="E", lead=1.0, tail=0.77, lines=[
  ("e1", "N", "Narrator here. A real firm trusted that exact line.", None, 0)]),
 dict(id="F", lead=.3, tail=0.63, lines=[
  ("f1", "N", "Because the buyer's tender notice is where clauses go to hide.", "Because the buyer’s tender notice is where clauses go to hide.", 1.7),
  ("f2", "N", "Clause four point two: turnover of at least one and a half times the bid value.", "Clause 4.2: turnover not less than 1.5 times the advertised bid value.", .4),
  ("f3", "N", "Not one word about an M.S.E. exemption.", "Not one word about an MSE exemption.", .25),
  ("f4", "N", "Meera skims it. Be honest, you skim terms too.", "Meera skims it. (Be honest, you skim terms too.)", .5),
  ("f5", "M", "Looks standard.", "Looks standard.", .3)]),
 dict(id="G", lead=.5, tail=0.98, lines=[
  ("g1", "N", "Ending one. This one really happened.", None, 0),
  ("g2", "N", "The real bidder relied on that Yes, and uploaded its bid.", "The real bidder relied on that “Yes” and uploaded its bid.", .3),
  ("g3", "N", "Then it waited for the result.", "Then it waited for the result.", .3),
  ("g4", "N", "And, if it's anything like us, refreshed the page forty-seven times.", "And, if it’s anything like us, refreshed the page 47 times.", .3)]),
 dict(id="H", lead=.4, tail=0.7, lines=[
  ("h1", "N", "Disqualified.", None, 0),
  ("h2", "N", "First of September. The portal gave one line: fails to qualify in Financial Turnover criterion.", "1 Sep 2026. The portal gave one line: “fails to qualify in Financial Turnover criterion”.", 2.0),
  ("h3", "M", "But it said relaxation, yes!", "But it said relaxation: Yes!", .3),
  ("h5", "N", "Also, Meera's chai went cold.", "Also, Meera’s chai went cold.", 1.0)]),
 dict(id="I", lead=.5, tail=0.7, lines=[
  ("i2", "N", "Canwork Amenities versus Union of India. Rajasthan High Court, September twenty twenty-six.", "Canwork Amenities v. Union of India. Rajasthan High Court, 16 Sep 2026.", .4),
  ("i3", "N", "Petition dismissed. The court read the tender as a whole, and the specific clause won.", None, .7),
  ("i5", "N", "Once you bid, you may be held to the buyer's terms.", "Once you bid, you may be held to the buyer’s terms.", .5)]),
 dict(id="J", lead=.3, tail=0.63, lines=[
  ("j1", "N", "Let's rewind.", None, 0),
  ("j2", "N", "Same real bid. This time, Meera has a nerdy friend.", None, 1.7)]),
 dict(id="K", lead=.5, tail=0.7, lines=[
  ("k1", "N", "Meet Gem Ready.", None, 0),
  ("k2", "N", "It reads the whole bid, so you don't have to squint.", None, .25)]),
 dict(id="L", lead=.4, tail=0.6, lines=[
  ("l1", "N", "Meera drops in the bid, and the buyer's tender notice.", "Meera drops in the bid and the buyer’s tender notice.", 0),
  ("l2", "N", "It reads every page: bid details, the tender notice, and Gem's banned-clause list.", "It reads every page: bid details, the tender notice, and GeM’s banned-clause list.", .3)]),
 dict(id="M", lead=.4, tail=0.63, lines=[
  ("m2", "N", "Mismatch: the bid says relaxation, yes. Clause four point two wants one and a half times the bid value, and never mentions it.", "Mismatch: the bid says “MSE Relaxation for Turnover: Yes”. Clause 4.2 wants 1.5× the bid value and never mentions it.", .4),
  ("m4", "N", "And it cites this exact court case, so she knows how that went last time.", "And it cites this exact court case, so she knows how that went last time.", .5),
  ("m5", "N", "And Gem's own Disclaimer says the buyer's terms can't contradict the bid. So ask before you bid.", "GeM’s own Disclaimer says the buyer’s terms can’t contradict the bid details. So ask before you bid.", .5)]),
 dict(id="N", lead=.4, tail=0.6, lines=[
  ("n2", "N", "Ask the buyer which rule applies, before you bid.", None, .3),
  ("n3", "K", "ಯಾವ ಷರತ್ತು ಅನ್ವಯಿಸುತ್ತದೆ ಎಂದು ಖರೀದಿದಾರರನ್ನು ಕೇಳಿ.", None, .35),
  ("n4", "H", "खरीदार से पूछें कि कौन सी शर्त लागू होगी।", None, .35)]),
 dict(id="O", lead=.4, tail=0.91, lines=[
  ("o1", "N", "Gem bids have a Representation window to question the buyer's terms. The buyer must reply.", "GeM bids have a Representation window to question the buyer’s terms. The buyer must reply.", 0),
  ("o2", "N", "Here's Meera's first draft.", "Here’s Meera’s first draft.", .5),
  ("o3", "M", "Dear buyer. What is clause four point two even DOING?", None, .3),
  ("o4", "N", "Maybe not.", "Maybe not.", .4),
  ("o5", "N", "Gem Ready writes the polite version, with the clause number. Meera decides whether to send it.", "GeM-Ready writes the polite version, with the clause number. Meera decides whether to send it.", .5)]),
 dict(id="P", lead=.4, tail=0.7, lines=[
  ("p1", "N", "Then it builds her bid packet.", "Then it builds her bid packet (an example), checked against the bid’s document list.", 0),
  ("p4", "N", "Meera reviews it.", None, .2),
  ("p5", "N", "Meera signs it with her D.S.C.", None, .2),
  ("p6", "N", "Meera uploads it on Gem.", None, .2),
  ("p7", "N", "Gem Ready never bids, sets prices, or signs for you.", None, .4),
  ("p8", "N", "It just nags. Nicely.", None, .4)]),
 dict(id="Q", lead=.4, tail=0.7, lines=[
  ("q1", "N", "Ending two.", None, 0),
  ("q2", "N", "This time, she asked before bidding, not after the rejection.", "This time she asked before bidding, not after the rejection.", .3),
  ("q4", "M", "And my chai is still hot.", "And my chai is still hot.", .5)]),
 dict(id="T", lead=.4, tail=0.91, lines=[
  ("t1", "N", "Is this real? We studied eight rejected Gem bids from court records.", None, 0),
  ("t2", "N", "Gem Ready covers three of the five kinds of mistake: six of the eight cases, two only partly.", None, .4)]),
 dict(id="U", lead=.5, tail=2.24, lines=[
  ("u1", "N", "Gem Ready.", None, 0),
  ("u2", "N", "Catch the clause before it costs you the bid.", None, .3)]),
 dict(id="V", lead=.5, tail=1.54, lines=[
  ("v1", "N", "Oh, and Raju has something to say.", "Oh, and Raju has something to say.", 0),
  ("v2", "R", "Beep beep! Always read clause four point two.", None, 1.2)]),
]

SPEAKER = {"M": "Meera", "R": "Raju"}


def trim(x):
    a = np.abs(x); thr = max(a.max() * 0.02, 1e-4)
    idx = np.where(a > thr)[0]
    if not len(idx): return x
    pad = int(0.03 * SR)
    return x[max(0, idx[0] - pad): min(len(x), idx[-1] + pad)]


async def synth(sem, lid, v, text):
    voice, rate, pitch = VOICES[v]
    key = hashlib.md5(f"{voice}{rate}{pitch}{text}".encode()).hexdigest()[:10]
    wav = VO / f"{lid}_{key}.wav"
    if wav.exists():
        return lid, wav
    mp3 = VO / f"{lid}_{key}.mp3"
    async with sem:
        for attempt in range(8):
            try:
                await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(str(mp3))
                if mp3.exists() and mp3.stat().st_size > 1000:
                    break
            except Exception as e:
                print("retry", lid, attempt, str(e)[:60])
            await asyncio.sleep(2 + 2 * attempt)
        else:
            raise SystemExit(f"no audio for {lid}")
    raw = subprocess.run([FF, "-loglevel", "error", "-i", str(mp3), "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    x = trim(np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768)
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
    mp3.unlink(missing_ok=True)
    return lid, wav


async def main():
    sem = asyncio.Semaphore(2)
    jobs = [synth(sem, l[0], l[1], l[2]) for s in SCENES for l in s["lines"]]
    files = dict(await asyncio.gather(*jobs))
    t = 0.0; scenes = {}; lines = {}
    for s in SCENES:
        start = t; t += s["lead"]
        for lid, v, say, cap, gap in s["lines"]:
            t += gap
            with wave.open(str(files[lid])) as w:
                d = w.getnframes() / SR
            lines[lid] = {"s": round(t, 3), "e": round(t + d, 3), "v": v, "cap": cap, "who": SPEAKER.get(v), "scene": s["id"], "wav": files[lid].name}
            t += d
        t += s["tail"]
        scenes[s["id"]] = {"s": round(start, 3), "e": round(t, 3)}
    tl = {"scenes": scenes, "lines": lines, "duration": round(t, 3)}
    (HERE / "timeline.json").write_text(json.dumps(tl, ensure_ascii=False, indent=1), encoding="utf-8")
    (HERE / "timeline.js").write_text("window.TL = " + json.dumps(tl, ensure_ascii=False) + ";\n", encoding="utf-8")
    print("total", round(t, 1), "s")
    for k, v in scenes.items():
        print(k, v["s"], v["e"], round(v["e"] - v["s"], 1))


asyncio.run(main())

# Three more real bids: the 1:57 cut

Made on 14 Dec 2026 after the 11 Dec mentor review of the 1:16 cut: "with this duration, you can add maybe 2 or 3
examples", like the Canwork turnover case, and "add a few other use cases as well".

Revised later on 14 Dec 2026 after an internal review:
- Three lines re-voiced with the same narrator voice, at the same start times: the title ("One seller. Two
  ways."), "With Gem-Ready, on a demo bid, Meera saves documents once." and "Gem-Ready would catch that
  before you bid." (the original bids were never run through the app).
- Seven 3D shots from Blender laid over the 2D film: see `../blender/README.md`.
- For the pitch deck the film is cut into five parts at frames 1182, 2270, 2575 and 2953, each part starting on
  a clean frame of its title (`../blender/chapters.py`).

The 1:16 cut runs unchanged up to the splice (frame 2174, 72.47 s). A dark page then turns over its last frame and
three more real court cases follow. Each is shown two ways: what happened (dark half), then how GeM-Ready's check
reads it (paper half). A board of all four cases and a new end card close the film. Total length: 1:56.8.

| Case | What sank the bid | What the film says GeM-Ready does |
| --- | --- | --- |
| Digitech Call System v. India Post Payments Bank, Delhi High Court, W.P.(C) 15035/2025, 17 Feb 2026 ([judgment](https://delhihighcourt.nic.in/app/showFileJudgment/59417022026CW150352025_185416.txt)) | ₹50 crore turnover rule; the bid gave no MSE or startup relief; the seller was an MSE and a DPIIT startup | The turnover check fails it against the saved turnover: "Caught before the bid" |
| Masjid Moth Cable Network v. Union of India, Delhi High Court, 31 Aug 2026 ([LawLens summary, 3 Sep 2026](https://lawlens.in/stories/a-bidder-accepting-tender-conditions-is-estopped-from-challenging-them-after-disqualificat-541ba400032941208c1c84ec35f6d601/); judgment not read) | Bid page: OEM turnover ₹100 lakh. Buyer's terms: ₹100 crore. By bidding it had accepted the terms | The bid-field against ATC clash check (`src/lib/atcReview.ts`) flags it and says to ask the buyer: "Caught before the bid" |
| Trijal Construction v. Union of India, Patna High Court, CWJC 12740/2025, 28 Apr 2026 ([order](https://www.livelaw.in/pdf_upload/2026/05/14/cwjc-12740-final-673887.pdf)) | Experience certificates and agreements uploaded, but not the work order for each year | Asks for the work orders and completion proof. Matching each work order to its year is not built yet, so the stamp says "Partly caught" |

The result cards are illustrations of the checks, not screens from the app, and say so on screen. Meera is a
made-up seller and is labelled. GeM-Ready never bids, prices or signs; the buyer, GeM or a court decides any dispute.
The case facts come from the case review in `research_notes/GeM seller needs and competitors/why_bids_fail.md`
(8 Dec 2026, outside this repo).

## Rebuild (Python 3 with playwright, numpy, imageio_ffmpeg, edge-tts, Pillow)

Run these from this folder. The page loads Anek Latin from Google Fonts, and edge-tts sends only the script text.

1. `python tts_cases.py`: voice clips in `vo/` (the same voices and rates as the 1:16 cut), and `timeline.json` / `timeline.js`.
2. `python splice_calibrate.py "../../GeM-Ready film - one bid two ways.mp4"`: saves the 1:16 cut's last frame
   before the splice as `last.png`, colour-matched so that the join is invisible (mean difference about 0.5 of 255).
3. `python render_c.py cues cues.json`, then `python render_c.py video video_c.mp4 30`.
4. `python mix_c.py "../../GeM-Ready film - one bid two ways.mp4"`: the 1:16 cut's own soundtrack up to the splice,
   crossfaded over 0.3 s into the new section's voice, chord bed and effects, written to `full_mix.wav`.
5. Splice and mux:

```
ffmpeg -i "../../GeM-Ready film - one bid two ways.mp4" -i video_c.mp4 -i full_mix.wav -filter_complex "[0:v]trim=start_frame=0:end_frame=2174,setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1:a=0,fps=30,format=yuv420p[v]" -map "[v]" -map 2:a -c:v libx264 -preset medium -crf 18 -r 30 -video_track_timescale 15360 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -shortest -movflags +faststart out.mp4
```

Open `cases.html` in a browser to watch the new section silently (it loops).

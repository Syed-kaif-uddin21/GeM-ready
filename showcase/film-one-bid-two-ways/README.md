# GeM-Ready film: one seller, two ways (1:16)

Titled "One bid. Two ways." until 14 Dec 2026. The two halves show different bids (a real case, then a made-up
demo bid), so the title card and the opening line now say "One seller. Two ways."

The short user-journey film for the 5-minute final pitch, made on 10 Dec 2026 after the mentor review
("Pitch Deck Refinement Guidance"): without GeM-Ready, then with it, using real screens of the product.

- **Without GeM-Ready** is a real case: Canwork Amenities v. Union of India, Rajasthan High Court,
  SBCWP 21872/2026, 16 Sep 2026 (https://indiankanoon.org/doc/168731019/). The bid said
  "MSE Relaxation for Turnover: Yes"; the tender's own turnover clause asked for 1.5 times the bid value
  and gave small firms no exemption. The bidder was disqualified and the petition dismissed.
- **With GeM-Ready** shows the simple seller view (`src/components/seller/`) on the made-up BHEL demo bid:
  documents, the bid read, "Not ready yet" with the ISO certificate 26 days short, a made-up replacement
  certificate read from its file, "Almost ready", and the packet. Every screen is labelled as a demo.

The 11 Dec cut brings back the long ad's humour inside the journey, not as a character intro: Meera, a made-up
seller (labelled on screen), cheers "Exempt! I'm micro. I qualify! Easy bid. Chai time."; the narrator steps in
("Narrator here. A real firm trusted that exact line."); "You skim terms too"; the page refreshed 47 times
("if it's anything like us", so no made-up behaviour is pinned on the real firm); and the payoff, "Chai time.
For real this time." The first, plainer 1:09 cut is in this folder's git history.

GeM-Ready does not bid, set prices or sign; the seller reviews, signs and uploads on GeM.

## Rebuild (Python 3 with playwright, numpy, imageio_ffmpeg, edge-tts, Pillow)

1. Start the app's design preview (`NEXT_PUBLIC_GEM_READY_PREVIEW=1`, `GEM_READY_DB=off`, `next dev -p 3002`).
2. `python capture.py shots`: walks the demo bid through the four steps in a fresh browser and saves
   phone-size screens (390x844 at 2x) plus the made-up ISO certificate PDF it uploads.
3. Fonts: copy Anek Latin (SIL Open Font License) to `fonts/anek-latin.woff2` and `fonts/anek-latin-ext.woff2`,
   for example from the app's own `next/font` build in `.next/dev/static/media`.
4. `python tts_short.py`: voice clips in `vo/` (Microsoft neural voices en-IN-PrabhatNeural and en-IN-NeerjaExpressiveNeural through edge-tts,
   which sends only the script text), and `timeline.json` / `timeline.js`.
5. `python render_short.py cues cues.json`, then `python render_short.py video video.mp4 30`.
6. `python mix_short.py`: voice, a synthesized chord bed and effects into `mix.wav`.
7. Mux: `ffmpeg -i video.mp4 -i mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart out.mp4`

Open `film.html` in a browser to watch it silently (it loops).

The 1:57 cut adds three more real cases after this film's journey; it is built in `cases/` (see its README).

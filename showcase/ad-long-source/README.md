# GeM-Ready ad, long cut with voice (about 3:53)

The 8 Dec 2026 cut: the payment guard is gone (the app no longer has it), and Ending 1 is a real rejected bid.

Rebuild steps (Python 3 with playwright, numpy, scipy, imageio_ffmpeg, edge-tts):

1. Fonts: save Urbanist, Bodoni Moda and JetBrains Mono (Google Fonts, SIL Open Font License) as
   `fonts/urbanist.woff2`, `fonts/bodoni.woff2` and `fonts/jbmono.woff2`. They are not in the repo.
2. `python tts.py`: makes the voice clips in `vo/` and writes `timeline.json` / `timeline.js`.
   It uses Microsoft's online neural voices through edge-tts, and sends only the script text.
3. `python render.py cues cues.json`: exports the sound-effect cues and music sections from the page.
4. `python render.py video video.mp4 30`: renders the frames (no audio).
5. `python audio.py`: synthesizes the music and effects, places the voice lines and writes `mix.wav`.
6. Mux: `ffmpeg -i video.mp4 -i mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart out.mp4`

`vo/`, `mix.wav` and `video.mp4` are made by these steps and not kept in the repo.
Open `index.html` in a browser to preview the animation live (click to restart). It has no sound.

Meera is fictional, and Ending 2 is what could have happened. The bid, its turnover clause, the rejection and the
ruling in Ending 1 are real: Canwork Amenities v. Union of India, Rajasthan High Court, SBCWP 21872/2026,
16 Sep 2026 (https://indiankanoon.org/doc/168731019/, read 8 Dec 2026). The judgment gives no bid value or turnover
figures, so the ad shows none. The portal reason is as the petitioner quoted it in court.

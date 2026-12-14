# 3D shots for the film (Blender)

Seven short 3D shots, rendered in Blender 5.3 (Cycles, AgX view, OIDN denoising) and laid over the 2D film.
Everything in the scene is procedural: no downloaded models, textures or HDRIs. Each shot covers film frames
that already show the same moment in 2D, so the story and the sound do not change.

| Shot | Film frames (30 fps) | What it shows |
|---|---|---|
| `open` | 0–95, 16-frame dissolve out | A seller's desk at night; the camera pushes in to the laptop showing the title card |
| `chai` | 417–453, 4-frame dissolves | A cutting-chai glass with steam, while Meera skims the clauses |
| `disq` | 1044–1092, hard cuts | A rubber stamp leaves "Disqualified" on the Canwork page (the real case) |
| `morning` | 2118–2165, 5-frame dissolves | The same desk in daylight; the laptop shows the packet screen |
| `dism1` | 2439–2465, hard cuts | "Dismissed" on the Digitech case folder |
| `dism2` | 2790–2816, hard cuts | "Dismissed" on the Masjid Moth case folder |
| `dism3` | 3082–3109, hard cuts | "Dismissed" on the Trijal case folder |

The laptop screen in every shot plays the film's own frames for that moment, so what is on the screen is the
film, not a new claim. Meera is made up; the case folders carry the real case names and are sourced in
`../cases/README.md`.

## Rebuild

1. `python make_textures.py tex`: paper, folder labels and ink textures, set in Anek Latin like the film
   (uses Playwright).
2. `python extract_screen.py FILM.mp4 [TITLE_FRAMES_DIR]`: the film frames for the laptop screen. Pass the
   frames of `../film.html`'s title card to show its current title in the opening shot.
3. `BLENDER=/path/to/blender ./render_all.sh`: renders every shot to `render/<shot>/<shot>_NNNN.png`
   (NNNN = film frame + 1). About 20 s a frame at 1080p on an Intel Arc 140T. Run one Blender at a time.
   For a single still: `blender -b --factory-startup --python scene.py -- chai OUT still 436 samples 32 pct 50`.
4. `TITLE_FRAMES=DIR python composite.py FILM.mp4 render AUDIO.wav OUT.mp4`: lays the shots over the 2D film
   with a light vignette and grain, and muxes the soundtrack. Other frames change only by re-encoding
   (the colour conversion is set to round-trip exactly).
   Under the opening shot's dissolve, the 2D layer comes from `TITLE_FRAMES` (the current title card).
5. `python chapters.py OUT.mp4 parts`: the five chapter clips and their posters for the deck.

"""Render the long ad page to stills, cue JSON, or an MP4 (video only; audio is muxed later).

usage: python render.py stills OUTDIR t1 t2 ...
       python render.py cues OUT.json
       python render.py video OUT.mp4 [fps] [t_start t_end]
"""
import json, pathlib, subprocess, sys, time
import imageio_ffmpeg
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
URL = (HERE / "index.html").as_uri() + "?capture"


def open_page(p):
    for channel in ("msedge", "chrome", None):
        try:
            b = p.chromium.launch(channel=channel) if channel else p.chromium.launch()
            break
        except Exception as e:  # try the next installed browser
            print("launch failed", channel, e, file=sys.stderr)
    else:
        raise SystemExit("no browser")
    pg = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    errors = []
    pg.on("console", lambda m: errors.append(m.text) if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(URL)
    pg.wait_for_function("window.READY === true", timeout=30000)
    return b, pg, errors


def main():
    mode = sys.argv[1]
    with sync_playwright() as p:
        b, pg, errors = open_page(p)
        if mode == "stills":
            out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
            for t in sys.argv[3:]:
                pg.evaluate(f"window.__seek({float(t)})")
                pg.screenshot(path=str(out / f"t{float(t):06.1f}.png"))
        elif mode == "cues":
            data = pg.evaluate("({duration: window.DURATION, cues: window.CUES, music: window.MUSIC})")
            pathlib.Path(sys.argv[2]).write_text(json.dumps(data, indent=1), encoding="utf-8")
            print("cues", len(data["cues"]), "music", len(data["music"]), "duration", data["duration"])
        else:
            out = sys.argv[2]
            fps = int(sys.argv[3]) if len(sys.argv) > 3 else 30
            dur = pg.evaluate("window.DURATION")
            t_a = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0
            t_b = float(sys.argv[5]) if len(sys.argv) > 5 else dur
            i0, i1 = int(round(t_a * fps)), int(round(t_b * fps))
            ff = imageio_ffmpeg.get_ffmpeg_exe()
            vf = "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p"
            proc = subprocess.Popen(
                [ff, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
                 "-vf", vf, "-c:v", "libx264", "-preset", "medium", "-crf", "18",
                 "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                 "-movflags", "+faststart", out],
                stdin=subprocess.PIPE)
            start = time.time()
            for i in range(i0, i1):
                pg.evaluate(f"window.__seek({i / fps})")
                proc.stdin.write(pg.screenshot(type="jpeg", quality=93))
                if (i - i0) % 600 == 0:
                    print(f"frame {i - i0}/{i1 - i0} {time.time() - start:.0f}s", flush=True)
            proc.stdin.close(); proc.wait()
            print("done", out, i1 - i0, "frames", f"{time.time() - start:.0f}s")
        b.close()
        if errors:
            print("PAGE ERRORS:", *errors[:40], sep="\n  ")


main()

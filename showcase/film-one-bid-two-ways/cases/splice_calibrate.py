"""usage: python splice_calibrate.py OLD.mp4
Make the new section's first frame match the old film's frame 2173: fit got = a*ref + b per channel from a
probe render, pre-compensate last.png with the inverse, render again and report the remaining difference."""
import pathlib, subprocess, sys
import numpy as np
import imageio_ffmpeg
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
FF = imageio_ffmpeg.get_ffmpeg_exe()
OLD = sys.argv[1]                        # the 1:16 cut


def frame(src, n=0):
    raw = subprocess.run([FF, "-loglevel", "error", "-i", src, "-vf", f"select=eq(n\\,{n}),format=rgb24",
                          "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(1080, 1920, 3).astype(float)


def probe():
    subprocess.run([sys.executable, str(HERE / "render_c.py"), "video", str(HERE / "probe.mp4"), "30", "0", "0.07"],
                   check=True, capture_output=True)
    return frame(str(HERE / "probe.mp4"))


ref = frame(OLD, 2173)
subprocess.run([FF, "-loglevel", "error", "-y", "-i", OLD, "-vf", "select=eq(n\\,2173)", "-frames:v", "1",
                str(HERE / "last_default.png")], check=True)
base = np.asarray(Image.open(HERE / "last_default.png").convert("RGB")).astype(float)
Image.fromarray(base.astype(np.uint8)).save(HERE / "last.png")
got = probe()
fixed = base.copy()
for c in range(3):
    a, b = np.polyfit(got[..., c].ravel(), ref[..., c].ravel(), 1)   # ref ~ a*got + b
    fixed[..., c] = a * base[..., c] + b
    print("channel", c, "fit a", round(a, 4), "b", round(b, 2))
Image.fromarray(np.clip(np.round(fixed), 0, 255).astype(np.uint8)).save(HERE / "last.png")
d = probe() - ref
print("after: mean abs", round(float(np.abs(d).mean()), 2), "per-channel", d.reshape(-1, 3).mean(0).round(2))

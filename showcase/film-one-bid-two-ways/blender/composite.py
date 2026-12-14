"""Put the Blender shots into the film: every other frame and the whole timeline stay as they were.
usage: python composite.py FILM.mp4 RENDER_DIR AUDIO.wav OUT.mp4
Film frame n is the shot's scene frame n + 1 (render/<shot>/<shot>_NNNN.png). Each shot can dissolve in and out;
the opening dissolves from the 3D push-in into the 2D film once the laptop screen fills the frame."""
import os, subprocess, sys, pathlib
import numpy as np
from PIL import Image
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
W, H = 1920, 1080
film, rdir, audio, out = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3], sys.argv[4]

# shot: (first film frame, last film frame, dissolve-in frames, dissolve-out frames)
SHOTS = {
    "open":    (0, 95, 0, 16),       # 3D alone to frame 79, then 16 frames into the 2D film
    "chai":    (417, 453, 4, 4),
    "disq":    (1044, 1092, 0, 0),   # hard cuts around the stamp, as an editor would
    "morning": (2118, 2165, 5, 5),
    "dism1":   (2439, 2465, 0, 0),
    "dism2":   (2790, 2816, 0, 0),
    "dism3":   (3082, 3109, 0, 0),
}

GAIN = {"disq": 1.1, "chai": 1.05, "open": 1.05}
rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:H, 0:W]
r2 = ((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2
VIG = (1 - 0.10 * np.clip(r2, 0, 2) ** 1.4)[..., None].astype(np.float32)    # a lens's gentle corner fall-off


def shot_frame(name, n):
    p = rdir / name / f"{name}_{n + 1:04d}.png"
    if not p.exists():
        if os.environ.get("ALLOW_MISSING"):            # test passes before every shot is rendered
            return None
        raise SystemExit(f"missing render {p}")
    x = np.asarray(Image.open(p).convert("RGB"), np.float32)
    x = x * VIG * GAIN.get(name, 1.0)
    x += rng.normal(0, 2.2, (H, W, 1)).astype(np.float32)                   # fine luminance grain, like a real sensor
    return x


def weight(n, a, b, din, dout):
    """How much of the 3D frame to show at film frame n."""
    if n < a or n > b:
        return 0.0
    w = 1.0
    if din and n < a + din:
        w = (n - a + 1) / (din + 1)
    if dout and n > b - dout:
        w = min(w, (b - n + 1) / (dout + 1))
    return w * w * (3 - 2 * w)                                                 # smoothstep: no visible start or end


SWS = "bicubic+accurate_rnd+full_chroma_int"         # exact colour round trip: untouched frames stay as they were
dec = subprocess.Popen([FF, "-v", "error", "-i", film, "-sws_flags", SWS, "-vf", "scale=in_color_matrix=bt709:in_range=tv,format=rgb24",
                        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
enc = subprocess.Popen([FF, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "30", "-i", "-",
                        "-i", audio, "-map", "0:v", "-map", "1:a", "-sws_flags", SWS,
                        "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
                        "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-r", "30",
                        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
                        "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
TITLE_DIR = pathlib.Path(os.environ.get("TITLE_FRAMES", pathlib.Path(__file__).resolve().parent / "title_frames"))
n, used = 0, {k: 0 for k in SHOTS}
while True:
    buf = dec.stdout.read(W * H * 3)
    if len(buf) < W * H * 3:
        break
    frame = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
    tf = TITLE_DIR / f"f_{n + 1:05d}.jpg"
    if n < 96 and tf.exists():          # under the open shot, the re-titled card: "One seller. Two ways.", never the old title
        frame = np.asarray(Image.open(tf).convert("RGB"), np.uint8)
    for name, (a, b, din, dout) in SHOTS.items():
        w = weight(n, a, b, din, dout)
        if w > 0:
            f3 = shot_frame(name, n)
            if f3 is None:
                break
            frame = np.clip(f3 * w + frame.astype(np.float32) * (1 - w), 0, 255).astype(np.uint8)
            used[name] += 1
            break
    enc.stdin.write(frame.tobytes())
    n += 1
enc.stdin.close(); enc.wait(); dec.wait()
print("frames", n, "3D frames used", used)

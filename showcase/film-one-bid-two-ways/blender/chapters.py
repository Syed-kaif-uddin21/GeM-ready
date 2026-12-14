"""Cut the 1:57 film into five chapter clips for the deck, so a presenter can skip ahead.

python chapters.py FILM.mp4 OUTDIR
Cuts fall in the pauses between spoken lines, at the film's own scene changes.
"""
import subprocess, sys, os, re
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
FPS = 30

# Frame where each chapter starts (the last value is the end of the film).
# 1182 = 39.40 s: after "The High Court dismissed the petition." and the dark-to-light fade.
# 2270 = 75.67 s: first clean frame of the Digitech title; its line starts at frame 2271 ("Canwork wasn't alone" ends part 2).
# 2575 = 85.83 s: first clean frame of the Masjid Moth title.
# 2953 = 98.43 s: first clean frame of the Trijal title.
probe = subprocess.run([FF, "-i", src, "-map", "0:v:0", "-f", "null", "-"], capture_output=True, text=True).stderr
total = int(re.findall(r"frame=\s*(\d+)", probe)[-1])
CUTS = [0, 1182, 2270, 2575, 2953, total]
print("frames in film:", total)

COLOR = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
for i in range(5):
    a, b = CUTS[i], CUTS[i + 1]
    t0, t1 = a / FPS, b / FPS
    dur = t1 - t0
    fc = (f"[0:v]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS,format=yuv420p[v];"
          f"[0:a]atrim=start={t0:.6f}:end={t1:.6f},asetpts=PTS-STARTPTS,"
          f"afade=t=in:st=0:d=0.02,afade=t=out:st={dur - 0.06:.4f}:d=0.06[a]")
    clip = os.path.join(out, f"part{i + 1}.mp4")
    subprocess.run([FF, "-v", "error", "-y", "-i", src, "-filter_complex", fc, "-map", "[v]", "-map", "[a]",
                    "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-tune", "film", "-r", "30", "-video_track_timescale", "15360",
                    *COLOR, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", clip], check=True)
    # Poster: the clip's own first frame, so the cut from the previous part is seamless.
    subprocess.run([FF, "-v", "error", "-y", "-i", clip, "-frames:v", "1", "-q:v", "2",
                    os.path.join(out, f"part{i + 1}-still.jpg")], check=True)
    # Last frame, for checking the hold.
    subprocess.run([FF, "-v", "error", "-y", "-sseof", "-0.2", "-i", clip, "-update", "1", "-q:v", "3",
                    os.path.join(out, f"part{i + 1}-last.jpg")], check=True)
    print(f"part{i + 1}: frames {a}-{b - 1}, {t0:.2f}-{t1:.2f} s, {dur:.2f} s, {os.path.getsize(clip) / 1e6:.2f} MB")

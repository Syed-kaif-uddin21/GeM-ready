"""Film frames for the laptop screen in the Blender shots: python extract_screen.py FILM.mp4 [TITLE_FRAMES_DIR]

Writes screen/f_NNNNN.jpg, where NNNNN = film frame + 1 (the Blender scene starts at frame 1).
Only the ranges the shots use are extracted. If TITLE_FRAMES_DIR is given (frames of film.html's title card,
f_00001.jpg ...), frames 1-96 come from there, so the opening shot shows the current title.
"""
import os, shutil, subprocess, sys
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
film = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "screen"); os.makedirs(out, exist_ok=True)
RANGES = [(0, 100), (410, 460), (1036, 1098), (2110, 2170), (2432, 2470), (2783, 2820), (3075, 3112)]
for a, b in RANGES:
    subprocess.run([FF, "-v", "error", "-y", "-i", film, "-vf", f"select='between(n\\,{a}\\,{b})'", "-vsync", "0",
                    "-q:v", "2", "-start_number", str(a + 1), os.path.join(out, "f_%05d.jpg")], check=True)
if len(sys.argv) > 2:
    for n in range(1, 97):
        shutil.copy(os.path.join(sys.argv[2], f"f_{n:05d}.jpg"), os.path.join(out, f"f_{n:05d}.jpg"))
print("screen frames:", len(os.listdir(out)))

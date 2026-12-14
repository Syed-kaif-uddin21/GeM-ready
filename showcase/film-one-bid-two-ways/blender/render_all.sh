#!/bin/bash
# Render every 3D shot at 1080p, 64 samples. Set BLENDER to Blender 5.3's executable.
# Run one Blender at a time: on an Intel Arc laptop two at once ran out of GPU memory.
cd "$(dirname "$0")"
BL="${BLENDER:-blender}"
for shot in disq dism1 dism2 dism3 open chai morning; do
  start=$SECONDS
  "$BL" -b --factory-startup --python scene.py -- $shot "$PWD/render/$shot" samples 64 2>&1 | grep -iE "^Error|traceback" | head -5
  echo "$shot $(ls "render/$shot" | wc -l) frames in $((SECONDS-start))s"
done

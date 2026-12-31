#!/usr/bin/env bash
# Finish a silent render of SignatureReel: glow around the highlights, a little grain, and the music.
#   finish.sh <render.mp4> <out.mp4> [music.wav]     no music file: a silent cut, for adding a sound in the app
set -euo pipefail
in=$1 out=$2 music=${3:-}
# a 60 fps render becomes 30 fps with each pair of frames blended: motion blur
rate=$(ffprobe -v error -select_streams v -show_entries stream=r_frame_rate -of csv=p=0 "$in")
blur=""; [ "$rate" = "60/1" ] && blur="tmix=frames=2,fps=30:round=down,"
# read the render with the matrix it was written with; write (and tag) bt709, which phones expect
matrix=bt601; ffprobe -v error -select_streams v -show_entries stream=color_space -of csv=p=0 "$in" | grep -q bt709 && matrix=bt709
glow="[0:v]${blur}scale=in_color_matrix=${matrix}:out_range=pc,format=gbrp,split[a][b];[b]scale=iw/4:-2:flags=area,colorlevels=rimin=0.62:gimin=0.62:bimin=0.62,gblur=sigma=9,scale=1080:1920:flags=bilinear[g];[a][g]blend=all_mode=screen:all_opacity=0.42,noise=alls=5:allf=t,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]"
enc=(-c:v libx264 -preset medium -crf 17 -profile:v high -pix_fmt yuv420p -movflags +faststart -color_primaries bt709 -color_trc bt709 -colorspace bt709)
if [ -n "$music" ]; then
  ffmpeg -v error -y -i "$in" -i "$music" -filter_complex "$glow;[1:a]alimiter=limit=0.84:level=false:attack=2:release=60[m]" -map "[v]" -map "[m]" "${enc[@]}" -c:a aac -b:a 256k -shortest "$out"
else
  ffmpeg -v error -y -i "$in" -filter_complex "$glow" -map "[v]" -an "${enc[@]}" "$out"
fi

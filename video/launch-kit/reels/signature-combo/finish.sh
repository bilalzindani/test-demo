#!/usr/bin/env bash
# Finish a silent render of SignatureReel: glow around the highlights, a little grain, and the music.
#   finish.sh <render.mp4> <out.mp4> [music.wav]     no music file: a silent cut, for adding a sound in the app
set -euo pipefail
in=$1 out=$2 music=${3:-}
# read the render with the matrix it was written with; write (and tag) bt709, which phones expect
matrix=bt601; ffprobe -v error -select_streams v -show_entries stream=color_space -of csv=p=0 "$in" | grep -q bt709 && matrix=bt709
glow="[0:v]scale=in_color_matrix=${matrix}:out_range=pc,format=gbrp,split[a][b];[b]scale=iw/4:-2:flags=area,colorlevels=rimin=0.62:gimin=0.62:bimin=0.62,gblur=sigma=9,scale=1080:1920:flags=bilinear[g];[a][g]blend=all_mode=screen:all_opacity=0.32,noise=alls=3:allf=t,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]"
enc=(-c:v libx264 -preset medium -crf 18 -maxrate 20M -bufsize 40M -profile:v high -pix_fmt yuv420p -movflags +faststart -color_primaries bt709 -color_trc bt709 -colorspace bt709)
if [ -n "$music" ]; then
  # hold the peaks at four times the sample rate, into a file of its own, so they stay under -1 dB after AAC
  held=$(mktemp --suffix=.wav); trap 'rm -f "$held"' EXIT
  ffmpeg -v error -y -i "$music" -af "aresample=192000,alimiter=limit=0.76:level=false:attack=2:release=60,aresample=48000" -c:a pcm_s16le "$held"
  ffmpeg -v error -y -i "$in" -i "$held" -filter_complex "$glow" -map "[v]" -map 1:a "${enc[@]}" -c:a aac -b:a 256k -shortest "$out"
else
  ffmpeg -v error -y -i "$in" -filter_complex "$glow" -map "[v]" -an "${enc[@]}" "$out"
fi

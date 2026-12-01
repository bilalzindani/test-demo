#!/bin/bash
# Encode final frames + mix into the delivery file.
# usage: encode.sh FRAMES_DIR MIX_WAV OUT_MP4
set -euo pipefail
FR="$1"; MIX="$2"; OUT="$3"
ffmpeg -hide_banner -loglevel error -y \
  -framerate 24 -start_number 1 -i "$FR/%04d.png" -i "$MIX" \
  -map 0:v -map 1:a \
  -vf "scale=out_color_matrix=bt709:out_range=tv:sws_dither=ed,format=yuv420p" \
  -c:v libx264 -preset slow -crf 14 -tune film -profile:v high -x264-params "aq-mode=3:deblock=-1,-1" \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:a aac -b:a 320k -ar 48000 \
  -movflags +faststart -shortest "$OUT"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate,pix_fmt -of compact "$OUT"

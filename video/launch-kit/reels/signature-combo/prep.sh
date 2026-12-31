#!/usr/bin/env bash
# Cut, steady, grade and upscale the brand's phone footage into the reel's clips.
#   reels/signature-combo/prep.sh <factory.mp4> <foil.mp4>
# factory.mp4: the 64 s line-to-shipping video · foil.mp4: the 6 s holographic box print video.
# Writes public/projects/signature-combo/clips/*.mp4 (1080×1920, 30 fps, silent), and half-size copies in small/ for
# the screens in the 3D wall. The media stays out of git.
set -euo pipefail
FACTORY=$1; FOIL=$2
cd "$(dirname "$0")/../.."
OUT=public/projects/signature-combo/clips
TMP=$(mktemp -d)
mkdir -p "$OUT"
GRADE="eq=contrast=1.10:saturation=0.9:gamma=0.97,colorbalance=rs=0.035:bs=-0.04:rm=0.02:bm=-0.03,scale=1080:1920:flags=lanczos,unsharp=5:5:0.55,fps=30"
clip() { # name src in dur
  local name=$1 src=$2 in=$3 dur=$4
  ffmpeg -v error -y -ss "$in" -t "$dur" -i "$src" -an -vf "vidstabdetect=shakiness=6:accuracy=15:result=$TMP/$name.trf" -f null -
  ffmpeg -v error -y -ss "$in" -t "$dur" -i "$src" -an \
    -vf "vidstabtransform=input=$TMP/$name.trf:smoothing=14:zoom=6:interpol=bicubic,$GRADE" \
    -c:v libx264 -crf 15 -preset slow -pix_fmt yuv420p -movflags +faststart "$OUT/$name.mp4"
  echo "$name"
}
clip made1  "$FACTORY" 0.3  2.1
clip made2  "$FACTORY" 2.4  2.1
clip test1  "$FACTORY" 5.0  2.3
clip test2  "$FACTORY" 7.8  2.3
clip hero1  "$FACTORY" 11.8 2.1
clip pack   "$FACTORY" 14.0 2.5
clip crate  "$FACTORY" 17.0 2.5
clip back   "$FACTORY" 23.0 2.5
clip hero2  "$FACTORY" 25.9 2.1
clip label  "$FACTORY" 29.0 2.1
clip rows   "$FACTORY" 35.0 4.5
clip carton "$FACTORY" 40.0 3.1
clip holo   "$FACTORY" 46.0 5.5
clip foil   "$FOIL"    0.0  1.9
clip foil2  "$FOIL"    3.2  1.4
rm -rf "$TMP"
mkdir -p "$OUT/../small"
ls "$OUT"/*.mp4 | xargs -P 3 -I{} sh -c 'ffmpeg -v error -y -i "$1" -vf "scale=540:960:flags=lanczos,eq=contrast=1.05:saturation=1.08" -an -c:v libx264 -crf 16 -pix_fmt yuv420p "$2/$(basename "$1")"' _ {} "$OUT/../small"

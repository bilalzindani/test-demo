#!/usr/bin/env bash
# One command: music arrangement → sound mix → picture (Remotion) → mux → poster.
# Needs: Node 18+, Python 3.10+ (pip install -r requirements.txt), ffmpeg, ImageMagick (poster only).
set -euo pipefail
cd "$(dirname "$0")"

MUSIC_URL="https://assets.mixkit.co/music/371/371.mp3"   # "Cat Walk" by Arulo — Mixkit Stock Music Free License
[ -d node_modules ] || npm ci

# 1. music: fetch the track once, arrange it on the film's beat grid (silences, tape-stop, two drops)
mkdir -p audio-src out/render
[ -f audio-src/cat-walk.mp3 ] || curl -fsSL "$MUSIC_URL" -o audio-src/cat-walk.mp3
[ -f public/audio/bgm-arranged.wav ] || python3 scripts/arrange_bgm.py audio-src/cat-walk.mp3 public/audio/bgm-arranged.wav

# 2. sound: ambience + frame-pinned foley + music, gated silences, -14 LUFS (and an SFX-only stem)
python3 scripts/mix.py
cp out/render/mix.wav out/render/mix-nobgm.wav public/audio/

# 3. picture: rendered muted; the mix is muxed with ffmpeg so sync is sample-exact (measured lag: 0 samples)
npx remotion render src/index.ts EveryFrame out/render/picture.mp4 --muted --crf=24 --x264-preset=slow

# 4. deliverables
ffmpeg -v error -y -i out/render/picture.mp4 -i out/render/mix.wav -map 0:v -map 1:a -c:v copy \
  -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart out/every-frame.mp4
ffmpeg -v error -y -i out/render/mix-nobgm.wav -c:a aac -b:a 256k out/every-frame-sfx-stem.m4a
npx remotion still src/index.ts EveryFrame out/render/poster.png --frame=425 --scale=1
convert out/render/poster.png -quality 90 poster.jpg
echo "done: out/every-frame.mp4, out/every-frame-sfx-stem.m4a, poster.jpg"

#!/usr/bin/env bash
# The reel's music: "Need for speed" by Arulo, from Mixkit (https://mixkit.co/free-stock-music/trap/).
# Mixkit Stock Music Free License: free for commercial and personal use on social media and in online ads, no credit
# needed. Not for TV or radio, CDs or DVDs, or video games, and the track may not be passed on by itself.
# 140 BPM. It starts two bars before the drop, so the drop falls at 3.43 s, the one-bar breath at 17.14 s and the last
# hit at 18.86 s: the same grid as src/reels/signature/scenes3d.tsx. No generated music and no sound effects.
set -euo pipefail
dir="$(cd "$(dirname "$0")/../.." && pwd)/public/projects/signature-combo"
mkdir -p "$dir"
[ -f "$dir/track.mp3" ] || curl -fsSL -o "$dir/track.mp3" https://assets.mixkit.co/music/369/369.mp3
ffmpeg -v error -y -ss 10.2857 -t 23 -i "$dir/track.mp3" -af "afade=t=in:d=0.02,afade=t=out:st=21.4:d=1.6" -ar 48000 -c:a pcm_s16le "$dir/music.wav"
echo "$dir/music.wav"

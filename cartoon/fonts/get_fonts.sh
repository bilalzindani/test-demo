#!/usr/bin/env bash
# Fetch the open-licensed fonts used for captions and prop lettering (npm @fontsource),
# convert woff2 -> ttf, and register them with fontconfig (rsvg-convert needs them).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
cd "$TMP"
for p in @fontsource/fredoka @fontsource/abril-fatface @fontsource/special-elite @fontsource/homemade-apple \
         @fontsource/playfair-display; do npm pack "$p" --silent >/dev/null; done
for f in *.tgz; do mkdir -p "${f%.tgz}"; tar -xzf "$f" -C "${f%.tgz}"; done
python3 -I - "$TMP" "$HERE" << 'PY'
import glob, sys
from fontTools.ttLib import TTFont
src, dst = sys.argv[1], sys.argv[2]
pairs = {'fredoka-latin-700-normal': 'Fredoka-Bold', 'fredoka-latin-600-normal': 'Fredoka-SemiBold',
         'abril-fatface-latin-400-normal': 'AbrilFatface-Regular', 'special-elite-latin-400-normal': 'SpecialElite-Regular',
         'homemade-apple-latin-400-normal': 'HomemadeApple-Regular', 'playfair-display-latin-900-normal': 'PlayfairDisplay-Black',
         'playfair-display-latin-700-normal': 'PlayfairDisplay-Bold'}
for k, v in pairs.items():
    f = TTFont(glob.glob(f'{src}/**/{k}.woff2', recursive=True)[0]); f.flavor = None; f.save(f'{dst}/{v}.ttf')
PY
mkdir -p "$HOME/.local/share/fonts/cartoon" && cp "$HERE"/*.ttf "$HOME/.local/share/fonts/cartoon/" && fc-cache -f >/dev/null
echo "fonts ready"

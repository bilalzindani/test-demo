"""Captions: bold rounded yellow, dark outline, lower middle, dim for 3 frames."""
from __future__ import annotations

import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "fonts", "Fredoka-Bold.ttf")
YELLOW = (255, 226, 26)
OUTLINE = (23, 11, 8)
_cache = {}


def _font(size):
    if size not in _cache:
        _cache[size] = ImageFont.truetype(FONT, size)
    return _cache[size]


def burn(img: Image.Image, text: str, *, age_frames: int, y: int = 1520, max_w: int = 940,
         size: int = 104) -> Image.Image:
    if not text:
        return img
    text = text.upper()
    f = _font(size)
    while True:
        bb = f.getbbox(text, stroke_width=10)
        if bb[2] - bb[0] <= max_w or size <= 54:
            break
        size -= 6
        f = _font(size)
    W = img.width
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    x = (W - tw) // 2 - bb[0]
    yy = y - th // 2 - bb[1]
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # soft drop shadow
    d.text((x + 6, yy + 8), text, font=f, fill=(23, 11, 8, 150), stroke_width=12, stroke_fill=(23, 11, 8, 150))
    layer = layer.filter(ImageFilter.GaussianBlur(5))
    d = ImageDraw.Draw(layer)
    dim = age_frames < 3
    fill = tuple(int(c * 0.55) for c in YELLOW) + (255,) if dim else YELLOW + (255,)
    d.text((x, yy), text, font=f, fill=fill, stroke_width=10, stroke_fill=OUTLINE + (255,))
    out = img.convert("RGBA")
    out.alpha_composite(layer)
    return out.convert("RGB")

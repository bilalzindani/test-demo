"""Words on screen, the way the library's editors set them. Each kind is drawn once (PIL) and animated per frame.

    slam      one huge condensed word (Anton, caps) that lands at 135% and settles in three frames, with a jolt
              (@lohitvisuals: "GO HUNT FOR INSPIRATION", "ONE WATCH")
    caption   one to three words, bold sans, white with a soft shadow, small and centred; pops in
              (@_campstudios, every phrase of the voiceover)
    serif     one or two words in an italic serif, the key word in the accent colour; fades up
              (@versionzeromedia "French fashion", "$2 billion"; @founded)
    sticker   a chunky word in a coloured pill, tilted, bouncing in with an overshoot (@daizyywho "Dashing!", "Slay!")
    title     a calm serif title with wide tracking, slow fade (cinematic openers and end cards)
    label     small tracked mono caps: a day count, a place, a timecode ("DAY 5", "LISBON, 1998")
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = Path(__file__).resolve().parent.parent / "assets" / "fonts"
FILES = {"anton": "anton.ttf", "bricolage": "bricolage-var.ttf", "inter-tight": "inter-tight-var.ttf",
         "instrument-serif": "instrument-serif.ttf", "instrument-serif-italic": "instrument-serif-italic.ttf",
         "geist-mono": "geist-mono-var.ttf", "dm-serif-italic": "dm-serif-display-italic.ttf"}
DEFAULT_FONT = {"slam": "anton", "caption": "inter-tight", "serif": "instrument-serif-italic", "sticker": "bricolage",
                "title": "instrument-serif", "label": "geist-mono"}


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


@lru_cache(maxsize=64)
def font(name: str, px: int, weight: int | None = None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONTS / FILES.get(name, name)), px)
    if weight:
        try:
            f.set_variation_by_axes([weight])
        except (OSError, ValueError):
            pass
    return f


def norm(w: str) -> str:
    return "".join(ch for ch in w.lower() if ch.isalnum() or ch in "$%")


def _case(s: str, case: str) -> str:
    return s.upper() if case == "upper" else s.lower() if case == "lower" else s


def _shadowed(img: Image.Image, radius: int, opacity: float) -> Image.Image:
    a = img.split()[3]
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sh.putalpha(a.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: int(v * opacity)))
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.alpha_composite(sh, (0, max(1, radius // 3)))
    out.alpha_composite(img)
    return out


@lru_cache(maxsize=256)
def render(words: str, kind: str, W: int, H: int, size: float, color: str, accent: str, accent_words: tuple,
           font_name: str, weight: int | None, case: str, fill: str | None = None, max_w: float = 0.86) -> np.ndarray:
    """RGBA patch (numpy) of the words, already shadowed or boxed."""
    px = max(10, int(size * H))
    text = _case(words, case)
    f = font(font_name, px, weight)
    acc = {norm(a) for a in accent_words}
    toks = text.split()
    # shrink to fit the width
    sp = f.getlength(" ")
    while True:
        widths = [f.getlength(t) for t in toks]
        total = sum(widths) + sp * (len(toks) - 1)
        if total <= max_w * W or px < 12 or kind in ("caption", "serif", "title") and len(toks) > 3:
            break
        px = int(px * 0.92)
        f = font(font_name, px, weight)
        sp = f.getlength(" ")
    # wrap (captions and titles may take two lines); a title's letter spacing counts toward the width
    track = int(px * 0.12) if kind == "title" else (int(px * 0.08) if kind == "label" else 0)
    lines, cur = [], []
    for t in toks:
        trial = " ".join(cur + [t])
        if cur and f.getlength(trial) + track * len(trial.replace(" ", "")) > max_w * W:
            lines.append(cur)
            cur = [t]
        else:
            cur.append(t)
    lines.append(cur)
    asc, desc = f.getmetrics()
    lh = int((asc + desc) * (0.92 if kind == "slam" else 1.08))
    pad = int(px * (0.55 if kind == "sticker" else 0.35))
    line_w = [sum(f.getlength(t) + track * len(t) for t in ln) + sp * (len(ln) - 1) for ln in lines]
    w = int(max(line_w) + 2 * pad)
    h = int(lh * len(lines) + 2 * pad)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if kind == "sticker":
        d.rounded_rectangle([0, 0, w - 1, h - 1], radius=int(h * 0.45), fill=hex_rgb(fill or accent) + (255,),
                            outline=(20, 20, 20, 255), width=max(2, px // 14))
    y = pad
    for ln, lw in zip(lines, line_w):
        x = (w - lw) / 2
        for t in ln:
            c = accent if norm(t) in acc else color
            if track:
                for ch in t:
                    d.text((x, y), ch, font=f, fill=hex_rgb(c) + (255,))
                    x += f.getlength(ch) + track
            else:
                d.text((x, y), t, font=f, fill=hex_rgb(c) + (255,))
                x += f.getlength(t)
            x += sp
        y += lh
    if kind in ("caption", "serif", "title", "label"):
        img = _shadowed(img, max(2, px // 6), 0.55)
    elif kind == "slam":
        img = _shadowed(img, max(3, px // 10), 0.45)
    elif kind == "sticker":
        img = img.rotate(-4 if hash(words) % 2 else 4, resample=Image.BICUBIC, expand=True)
        img = _shadowed(img, max(3, px // 8), 0.35)
    return np.array(img)


def ease_out(p):
    return 1 - (1 - np.clip(p, 0, 1)) ** 3


def overshoot(p):
    p = np.clip(p, 0, 1)
    c = 2.2
    return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2


def animate(kind: str, tau: float, left: float, fps: float) -> tuple[float, float, float, float]:
    """(scale, alpha, dx, dy) at `tau` seconds into the cue with `left` seconds to go."""
    f = tau * fps
    if kind == "slam":
        s = 1.35 - 0.35 * ease_out(f / 3)
        j = (np.sin(f * 7.1) * 6 * max(0, 1 - f / 4))
        return s, 1.0, j, -j / 2
    if kind == "caption":
        return 0.9 + 0.1 * ease_out(f / 3), min(1, f / 2), 0, 0
    if kind == "sticker":
        return max(0.01, overshoot(f / 7)), min(1, f / 2), 0, 0
    if kind == "serif":
        a = min(1, f / 5) * min(1, left * fps / 3)
        return 1.0, a, 0, 12 * (1 - ease_out(f / 6))
    if kind == "title":
        a = min(1, f / 10) * min(1, left * fps / 8)
        return 1.0 + 0.02 * tau, a, 0, 0
    return 1.0, min(1, f / 3) * min(1, left * fps / 3), 0, 0


def composite(frame: np.ndarray, patch: np.ndarray, cx: float, cy: float, scale: float = 1.0, alpha: float = 1.0) -> None:
    """Alpha-blend an RGBA patch onto the frame, centred at (cx, cy) px, in place."""
    if alpha <= 0.01 or scale <= 0.01:
        return
    p = patch
    if abs(scale - 1) > 1e-3:
        p = cv2.resize(patch, (max(1, int(patch.shape[1] * scale)), max(1, int(patch.shape[0] * scale))), interpolation=cv2.INTER_LINEAR)
    H, W = frame.shape[:2]
    h, w = p.shape[:2]
    x0, y0 = int(round(cx - w / 2)), int(round(cy - h / 2))
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xb <= xa or yb <= ya:
        return
    sub = p[ya - y0: yb - y0, xa - x0: xb - x0]
    a = sub[..., 3:4].astype(np.float32) * (alpha / 255)
    roi = frame[ya:yb, xa:xb]
    roi[:] = (roi * (1 - a) + sub[..., :3] * a).astype(np.uint8)


def sparkle(size: int, color=(255, 255, 255)) -> np.ndarray:
    """A four-pointed star with a soft glow."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c, r, k = size / 2, size / 2 * 0.9, size / 2 * 0.16
    pts = [(c, c - r), (c + k, c - k), (c + r, c), (c + k, c + k), (c, c + r), (c - k, c + k), (c - r, c), (c - k, c - k)]
    d.polygon(pts, fill=color + (255,))
    glow = img.filter(ImageFilter.GaussianBlur(size / 10))
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.alpha_composite(glow)
    out.alpha_composite(img)
    return np.array(out)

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
    place     a heavy red word with a small white script line over it ("A day in" / "LONDON"), dropped in from
              above with vertical motion blur; its letters can flash white one by one (@callumajreid)
    lyric     the words of a line one at a time, each blurring in on its syllable: the joining words small and bold,
              the word that matters huge in script (*word*) or big and heavy (**word**) (@callumajreid's lyric edit)
    decode    a small light line that grows word by word as it is said; every word resolves out of white blocks in three
              frames (@msmedia.production.team)
    tower     one or two words in tall letters over the whole frame, a letter at a time (@versionzeromedia "IN 2027")
    invert    a wide-spaced thin word straight across the subject: dark over light, white over dark, letter by letter
              (@versionzeromedia "ALRIGHT / FOUNDERS")
"""
from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = Path(__file__).resolve().parent.parent / "assets" / "fonts"
FILES = {"anton": "anton.ttf", "bricolage": "bricolage-var.ttf", "inter-tight": "inter-tight-var.ttf",
         "instrument-serif": "instrument-serif.ttf", "instrument-serif-italic": "instrument-serif-italic.ttf",
         "geist-mono": "geist-mono-var.ttf", "dm-serif-italic": "dm-serif-display-italic.ttf",
         "great-vibes": "great-vibes.ttf", "archivo-black": "archivo-black.ttf",
         "bowlby-one": "bowlby-one.ttf", "playfair-black": "playfair-display-black.ttf", "unifraktur": "unifraktur-cook.ttf",
         "special-elite": "special-elite.ttf", "courier-prime-italic": "courier-prime-bold-italic.ttf"}
DEFAULT_FONT = {"slam": "anton", "caption": "inter-tight", "serif": "instrument-serif-italic", "sticker": "bricolage",
                "title": "instrument-serif", "label": "geist-mono", "place": "archivo-black", "lyric": "inter-tight",
                "decode": "inter-tight", "tower": "anton", "invert": "inter-tight"}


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
    # wrap (captions and titles may take two lines)
    lines, cur = [], []
    for t in toks:
        trial = " ".join(cur + [t])
        if cur and f.getlength(trial) > max_w * W:
            lines.append(cur)
            cur = [t]
        else:
            cur.append(t)
    lines.append(cur)
    asc, desc = f.getmetrics()
    lh = int((asc + desc) * (0.92 if kind == "slam" else 1.08))
    pad = int(px * (0.55 if kind == "sticker" else 0.35))
    track = int(px * 0.12) if kind == "title" else (int(px * 0.08) if kind == "label" else 0)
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


def pill(img: np.ndarray, color: str) -> np.ndarray:
    """Words on a small dark plate (#RRGGBBAA): how captions stay readable on paper, cloth and film alike."""
    a = np.array(img)[..., 3] > 150
    ys, xs = np.where(a.any(1))[0], np.where(a.any(0))[0]
    if not len(ys):
        return img
    em = ys[-1] - ys[0] + 1
    px, py = int(em * 0.62), int(em * 0.5)
    w, h = xs[-1] - xs[0] + 1 + 2 * px, em + 2 * py
    k = 3
    plate = Image.new("RGBA", (w * k, h * k), hex_rgb(color[:7]) + (0,))
    ImageDraw.Draw(plate).rounded_rectangle([0, 0, w * k - 1, h * k - 1], int(em * 0.34) * k, fill=hex_rgb(color[:7]) + (int(color[7:9] or "cc", 16),))
    plate = plate.resize((w, h), Image.LANCZOS)
    word = Image.fromarray(img).crop((xs[0] - px, ys[0] - py, xs[0] - px + w, ys[0] - py + h))
    return np.array(Image.alpha_composite(plate, word))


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


# ---------------------------------------------------------------- place: "A day in" / "LONDON"

@lru_cache(maxsize=64)
def render_place(word: str, over: str, W: int, H: int, size: float, color: str, over_color: str = "#FFFFFF",
                 white: int = -1, font_name: str = "archivo-black", max_w: float = 0.8) -> np.ndarray:
    """RGBA patch: the word in a heavy face, the small script line above its left half. `white` = the index of a
    letter drawn white (the letter flash), -1 for none."""
    px = max(12, int(size * H))
    word = word.upper()
    f = font(font_name, px)
    while f.getlength(word) > max_w * W and px > 12:
        px = int(px * 0.94)
        f = font(font_name, px)
    asc, desc = f.getmetrics()
    fs = font("great-vibes", max(10, int(px * 0.42)))
    s_asc, s_desc = fs.getmetrics()
    over_h = int((s_asc + s_desc) * 0.75) if over else 0
    pad = int(px * 0.12)
    w = int(f.getlength(word) + 2 * pad)
    h = int(asc + desc * 0.4 + over_h + 2 * pad)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x, y = pad, pad + over_h
    for k, ch in enumerate(word):
        d.text((x, y), ch, font=f, fill=hex_rgb("#FFFFFF" if k == white else color) + (255,))
        x += f.getlength(ch)
    if over:
        d.text((pad + int(px * 0.15), pad - int(s_asc * 0.1)), over, font=fs, fill=hex_rgb(over_color) + (255,))
    return np.array(_shadowed(img, max(2, px // 16), 0.3))


def place_drop(tau: float, H: int, fall: float = 0.4, dur: float = 0.2) -> tuple[float, int]:
    """(dy in px, vertical blur in px) of the title dropping in: from `fall`×H above, landing after `dur` seconds."""
    if tau >= dur:
        return 0.0, 0
    p = max(0.0, tau / dur)
    y = -fall * H * (1 - ease_out(p))
    v = fall * H * 3 * (1 - p) ** 2 / dur  # px per second
    return y, int(v / 30 * 0.8)


def blur_v(patch: np.ndarray, length: int) -> np.ndarray:
    if length < 3:
        return patch
    length = min(length, 201) | 1
    pad = length // 2
    p = np.pad(patch, ((pad, pad), (0, 0), (0, 0)))
    k = np.full((length, 1), 1.0 / length, np.float32)
    return cv2.filter2D(p, -1, k)


# ---------------------------------------------------------------- lyric: words one at a time

def lyric_tokens(line: str) -> list[tuple[str, str]]:
    """[(word, 'small' | 'script' | 'bold')]: *word* is script, **word** is big and heavy."""
    out = []
    for t in line.split():
        if t.startswith("**") and t.rstrip(".,!?").endswith("**") and len(t) > 4:
            out.append((t.replace("*", ""), "bold"))
        elif t.startswith("*") and t.rstrip(".,!?").endswith("*") and len(t) > 2:
            out.append((t.replace("*", ""), "script"))
        else:
            out.append((t, "small"))
    return out


@lru_cache(maxsize=512)
def lyric_word(word: str, look: str, H: int, sizes: tuple, color: str = "#FFFFFF") -> np.ndarray:
    small, script, bold = sizes
    if look == "script":
        f, txt = font("great-vibes", max(12, int(script * H))), word.lower()
    elif look == "bold":
        f, txt = font("archivo-black", max(12, int(bold * H))), word.upper()
    else:
        f, txt = font("inter-tight", max(10, int(small * H)), 800), word.lower()
    asc, desc = f.getmetrics()
    pad = int((asc + desc) * 0.2)
    img = Image.new("RGBA", (int(f.getlength(txt) + 2 * pad), int(asc + desc + 2 * pad)), (0, 0, 0, 0))
    ImageDraw.Draw(img).text((pad, pad), txt, font=f, fill=hex_rgb(color) + (255,))
    return np.array(_shadowed(img, max(2, int((asc + desc) * 0.08)), 0.45))


@lru_cache(maxsize=128)
def lyric_layout(line: str, W: int, H: int, sizes: tuple, max_w: float = 0.42) -> list[tuple[str, str, float, float]]:
    """Where each word of the line sits, as (word, look, dx, dy) from the block's centre, in px. Small words flow on a
    line; a big word takes a line of its own and tucks up under the words above it, the way script is set."""
    toks = lyric_tokens(line)
    lines: list[list[tuple[str, str]]] = []
    for wd, look in toks:
        if look != "small":
            lines.append([(wd, look)])
        elif lines and lines[-1][0][1] == "small" and sum(lyric_word(x, l, H, sizes).shape[1] for x, l in lines[-1]) \
                + lyric_word(wd, look, H, sizes).shape[1] < max_w * W:
            lines[-1].append((wd, look))
        else:
            lines.append([(wd, look)])
    rows, y = [], 0.0
    for ln in lines:
        ps = [lyric_word(x, l, H, sizes) for x, l in ln]
        big = ln[0][1] != "small"
        hh = max(p.shape[0] for p in ps) * (0.62 if big else 0.78)  # script and caps overlap the line above
        rows.append((ln, ps, y + hh / 2))
        y += hh
    out = []
    for ln, ps, cy in rows:
        tw = sum(p.shape[1] for p in ps) * 0.94
        x = -tw / 2
        for (wd, look), p in zip(ln, ps):
            out.append((wd, look, x + p.shape[1] * 0.47, cy - y / 2))
            x += p.shape[1] * 0.94
    return out


def blur_in(patch: np.ndarray, p: float, H: int) -> tuple[np.ndarray, float, float]:
    """(patch, scale, alpha) of a word `p` (0–1) of the way through its blur-in."""
    p = float(np.clip(p, 0, 1))
    if p >= 1:
        return patch, 1.0, 1.0
    s = (1 - p) * 0.012 * H
    if s > 0.6:
        k = int(s * 3) * 2 + 1
        pad = k
        patch = cv2.GaussianBlur(np.pad(patch, ((pad, pad), (pad, pad), (0, 0))), (k, k), s)
    return patch, 1.06 - 0.06 * ease_out(p), min(1.0, 0.25 + p)


# ---------------------------------------------------------------- decode: a line that resolves out of blocks

@lru_cache(maxsize=512)
def _word_mask(word: str, px: int, weight: int, font_name: str) -> np.ndarray:
    f = font(font_name, px, weight)
    asc, desc = f.getmetrics()
    img = Image.new("L", (int(f.getlength(word)) + 4, asc + desc), 0)
    ImageDraw.Draw(img).text((2, 0), word, font=f, fill=255)
    return np.array(img)


def blocks(mask: np.ndarray, k: int, px: int, seed: int) -> np.ndarray:
    """The word `k` frames after it is said: 0 loose blocks, 1 coarse, 2 finer, then the word."""
    if k >= 3:
        return mask
    h, w = mask.shape
    c = max(2, int(px * (0.15, 0.17, 0.085)[k]))
    gh, gw = max(1, round(h / c)), max(1, round(w / c))
    g = cv2.resize(mask, (gw, gh), interpolation=cv2.INTER_AREA)
    if k == 0:
        r = np.random.default_rng(seed)
        ys = np.arange(gh) / gh
        g = np.where((r.random((gh, gw)) < 0.30) & ((ys > 0.42) & (ys < 0.78))[:, None], 255, 0).astype(np.uint8)
    else:
        g = np.where(g > 62, 255, 0).astype(np.uint8)
    return cv2.resize(g, (w, h), interpolation=cv2.INTER_NEAREST)


def draw_decode(img: np.ndarray, c: dict, t: float, fps: float, size: float, color: str, y: float, weight: int = 500, font_name: str = "inter-tight",
                max_w: float = 0.86) -> None:
    """The line in place from the start, each word shown from its own moment; two lines when one is too wide."""
    H, W = img.shape[:2]
    px = max(9, int(size * H))
    words = c["words"].split()
    f = font(font_name, px, weight)
    sp = f.getlength(" ")
    whole = f.getlength(" ".join(words))
    if whole > max_w * W:  # two even lines, never one word alone
        max_w = min(max_w, whole / W / math.ceil(whole / (max_w * W)) + max(f.getlength(w) for w in words) / W * 0.5)
    rows, x = [[]], 0.0
    for i, w in enumerate(words):
        lw = f.getlength(w)
        if rows[-1] and x + lw > max_w * W:
            rows.append([])
            x = 0.0
        rows[-1].append((i, x))
        x += lw + sp
    asc, desc = f.getmetrics()
    lh = int((asc + desc) * 1.02)
    pad = int(px * 1.6)  # room for the soft shadow above and below
    lay = np.zeros((lh * len(rows) + 2 * pad, W), np.float32)
    for r, row in enumerate(rows):
        i_, x_ = row[-1]
        x0 = (c.get("x", 0.5) or 0.5) * W - (x_ + f.getlength(words[i_])) / 2
        for i, dx in row:
            k = int(np.floor((t - c["times"][i]) * fps + 1e-6))
            if k < 0:
                continue
            m = blocks(_word_mask(words[i], px, weight, font_name), k, px, i * 31 + len(words[i]))
            a, b = int(round(x0 + dx)) - 2, r * lh + pad
            xa, xb = max(0, a), min(W, a + m.shape[1])
            if xb > xa:
                lay[b:b + m.shape[0], xa:xb] = np.maximum(lay[b:b + m.shape[0], xa:xb], m[:, xa - a:xb - a])
    y0 = int(y * H - lay.shape[0] / 2)
    ya, yb = max(0, y0), min(H, y0 + lay.shape[0])
    lay = lay[ya - y0:yb - y0, :, None] / 255
    roi = img[ya:yb].astype(np.float32)
    ink = np.array(hex_rgb(color), np.float32)
    if ink.mean() > 110:  # light words: a soft shadow, as strong as the picture behind them is bright
        halo = np.clip(cv2.GaussianBlur(lay, (0, 0), max(1.5, px * 0.42)) * 2.4, 0, 1)
        behind = cv2.GaussianBlur(roi.mean(2), (0, 0), max(2.0, px * 0.8)) / 255
        edge = cv2.GaussianBlur(lay, (0, 0), max(1.0, px * 0.16)) * 0.45
        roi *= 1 - np.maximum(halo * np.clip(behind * 1.15 - 0.08, 0, 0.66), edge)[..., None]
    img[ya:yb] = (roi * (1 - lay) + ink * lay).astype(np.uint8)


# ---------------------------------------------------------------- tower and invert

@lru_cache(maxsize=32)
def _tower(words: str, W: int, H: int, height: float, font_name: str) -> tuple[np.ndarray, tuple]:
    """The mask of every line stretched to the frame, and where each letter ends."""
    lines = words.upper().split("|")
    lh = int(H * height / len(lines))
    out, ends = np.zeros((lh * len(lines), W), np.uint8), []
    for r, ln in enumerate(lines):
        f = font(font_name, 400)
        w = int(f.getlength(ln)) + 1
        im = Image.new("L", (w, 700), 0)
        ImageDraw.Draw(im).text((0, 60), ln, font=f, fill=255)
        a = np.array(im)
        ys = np.where(a.max(1) > 40)[0]
        a = cv2.resize(a[ys[0]:ys[-1] + 1], (int(W * 0.90), int(lh * 0.93)), interpolation=cv2.INTER_AREA)
        x0 = (W - a.shape[1]) // 2
        out[r * lh:r * lh + a.shape[0], x0:x0 + a.shape[1]] = a
        for j in range(len(ln)):
            if ln[j] != " ":
                ends.append((r * lh, (r + 1) * lh, int(x0 + f.getlength(ln[:j + 1]) / w * a.shape[1]) + 2))
    return out, tuple(ends)


def draw_tower(img: np.ndarray, c: dict, t: float, fps: float, color: str, height: float = 0.66, font_name: str = "anton") -> None:
    H, W = img.shape[:2]
    m, ends = _tower(c["words"], W, H, height, font_name)
    step = c.get("every") or min(3 / fps, (c["end"] - c["start"]) * 0.6 / len(ends))
    n = min(len(ends), int((t - c["start"]) / step + 1e-6) + 1)
    vis = np.zeros_like(m)
    for a, b, x in ends[:n]:
        vis[a:b, :x] = m[a:b, :x]
    y0 = int((c.get("y") or 0.5) * H - m.shape[0] / 2)
    ya, yb = max(0, y0), min(H, y0 + m.shape[0])
    a = vis[ya - y0:yb - y0, :, None].astype(np.float32) / 255
    img[ya:yb] = (img[ya:yb] * (1 - a) + np.array(hex_rgb(color), np.float32) * a).astype(np.uint8)


def draw_invert(img: np.ndarray, c: dict, t: float, size: float, weight: int = 400, font_name: str = "inter-tight") -> None:
    H, W = img.shape[:2]
    word, px = c["words"].upper(), int(size * H)
    while True:
        f = font(font_name, px, weight)
        tr = px * 0.34
        w = sum(f.getlength(ch) + tr for ch in word) - tr
        if w <= 0.88 * W or px < 12:
            break
        px = int(px * 0.95)
    asc, desc = f.getmetrics()
    im = Image.new("L", (W, asc + desc), 0)
    d, x = ImageDraw.Draw(im), (W - w) / 2
    for ch in word:
        d.text((x, 0), ch, font=f, fill=255)
        x += f.getlength(ch) + tr
    y0 = int((c.get("y") or 0.5) * H - (asc + desc) / 2)
    roi = img[y0:y0 + asc + desc].astype(np.float32)
    lum = cv2.GaussianBlur(roi @ np.array([0.2126, 0.7152, 0.0722], np.float32), (0, 0), max(1.0, px * 0.03))
    ink = np.where(lum > 120, 26.0, 240.0)[..., None]
    a = np.array(im, np.float32)[:len(roi), :, None] / 255
    img[y0:y0 + asc + desc] = (roi * (1 - a) + ink * a).astype(np.uint8)

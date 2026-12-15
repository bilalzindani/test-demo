"""Words and cards in the speaker's room: the talking-head devices of @eightsenses.media, as read frame by frame.

    room   one huge word behind the speaker (the head and body cut it), with small lead-in words at its corners. The
           big word is filled with the picture behind it, tinted blue (you see the room through the letters), flies up
           from chest height to its place in about six frames with a vertical motion blur, floats while it is up, and
           leaves with the whole line as a sideways smear. Small words blur in where they sit. Markup:
           "ask how **long**" (small words, then the big one), "**tell** them" (a small word after it sits below and
           to the right), "without the | right skill **instead** you get | this" ("|" splits the small words before
           and after the big word between its left and right corners).
    swap   one word at a time in front of the speaker, each on its own syllable, replacing the last in place: plain
           words as outlines, **key** words solid and picture-filled ("it would take **them**").
    ring   the line's words on a 3D ring around the speaker's head: each word lands on the ring as it is said, then
           the ring turns; the far half goes behind the head and out of focus.
    card   in the room: "search" (a bar that types), "progress" (a frosted bar that counts), "capsule" (the glossy
           navy bar that fills behind the speaker, its % at the tip), "chat" (a prompt and the reply), "name", "count",
           "badge", "photo" (a picture on a card tilted in 3D). Cards spring in and shrink out.

Everything is drawn here (PIL and OpenCV), per frame, on the layer render.py masks with the speaker's cut-out.
"""
from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

import text as tx

BIG_FONT, SMALL_FONT = "poppins-extrabold", "poppins-semibold"
tx.FILES.setdefault(BIG_FONT, "poppins-extrabold.ttf")
tx.FILES.setdefault(SMALL_FONT, "poppins-semibold.ttf")

BLUE = ("#A8DAFF", "#3C93F5", "#1E63D6")  # the tint of the big word: light at the top, deep at the foot
FLY, IN, OUT = 0.2, 0.12, 0.17  # seconds: the big word's flight in, a small word's blur-in, the line's smear out


def ease(p):
    p = float(np.clip(p, 0, 1))
    return 1 - (1 - p) ** 3


def spring(p):
    """0 → 1 with one overshoot (to about 1.08), settled by p = 1."""
    p = float(np.clip(p, 0, 1))
    return 1 - math.exp(-6 * p) * math.cos(7.5 * p)


def _pad(patch: np.ndarray, py: int, px: int) -> np.ndarray:
    return cv2.copyMakeBorder(patch, py, py, px, px, cv2.BORDER_CONSTANT, value=(0, 0, 0, 0))


def _blur_rgba(p: np.ndarray, fn) -> np.ndarray:
    p = p.astype(np.float32)
    a = p[..., 3:4] / 255
    rgb = fn(p[..., :3] * a)
    al = fn(a)
    al = al[..., None] if al.ndim == 2 else al
    return np.clip(np.dstack([rgb / np.maximum(al, 1e-4), al * 255]), 0, 255).astype(np.uint8)


def defocus(patch: np.ndarray, sigma: float) -> np.ndarray:
    """Blur an RGBA patch the way a lens does (premultiplied, so edges do not go dark), growing it to fit."""
    if sigma < 0.4:
        return patch
    pad = int(sigma * 3) + 1
    return _blur_rgba(_pad(patch, pad, pad), lambda x: cv2.GaussianBlur(x, (0, 0), sigma))


def streak(patch: np.ndarray, length: float, horizontal: bool) -> np.ndarray:
    """Motion blur along one axis, `length` px long: a word moving fast for one frame."""
    n = int(length)
    if n < 3:
        return patch
    p = _pad(patch, 0 if horizontal else n // 2 + 1, n // 2 + 1 if horizontal else 0)
    k = (n, 1) if horizontal else (1, n)
    return _blur_rgba(p, lambda x: cv2.blur(x, k))


def gradient(h: int, w: int, stops: tuple) -> np.ndarray:
    cols = np.array([tx.hex_rgb(c) for c in stops], np.float32)
    pos = np.linspace(0, 1, len(cols))
    ys = np.linspace(0, 1, h)
    g = np.stack([np.interp(ys, pos, cols[:, k]) for k in range(3)], 1)
    return np.repeat(g[:, None, :], w, 1)


def region(img: np.ndarray, x0: int, y0: int, w: int, h: int) -> np.ndarray:
    """img[y0:y0+h, x0:x0+w], edge-padded where the box leaves the frame."""
    H, W = img.shape[:2]
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xb <= xa or yb <= ya:
        return np.full((h, w, 3), img.mean((0, 1)), np.float32)
    r = img[ya:yb, xa:xb].astype(np.float32)
    return cv2.copyMakeBorder(r, ya - y0, y0 + h - yb, xa - x0, x0 + w - xb, cv2.BORDER_REPLICATE)


# ---------------------------------------------------------------- the words

@lru_cache(maxsize=256)
def word_mask(word: str, px: int, font: str = BIG_FONT, outline: float = 0.0) -> np.ndarray:
    """The word's alpha (0-1) with a little room around it; `outline` > 0 gives only a stroke that wide (in em)."""
    f = tx.font(font, px)
    x0, y0, x1, y1 = f.getbbox(word)
    sw = int(round(outline * px))
    pad = int(px * 0.08) + sw
    m = Image.new("L", (x1 - x0 + 2 * pad, y1 - y0 + 2 * pad), 0)
    d = ImageDraw.Draw(m)
    if sw:
        d.text((pad - x0, pad - y0), word, font=f, fill=255, stroke_width=sw, stroke_fill=255)
        inner = Image.new("L", m.size, 0)
        ImageDraw.Draw(inner).text((pad - x0, pad - y0), word, font=f, fill=255)
        a = np.clip(np.array(m, np.float32) - np.array(inner, np.float32), 0, 255) / 255
    else:
        d.text((pad - x0, pad - y0), word, font=f, fill=255)
        a = np.array(m, np.float32) / 255
    return a


def filled(mask: np.ndarray, bg: np.ndarray | None, x: float, y: float, s: float, stops: tuple = BLUE) -> np.ndarray:
    """The word as RGBA at scale s, centred on (x, y): the picture behind it there, tinted with `stops` (light parts of
    the room show light blue, dark parts deep blue), the way the channel's big words let the room through."""
    m = cv2.resize(mask, None, fx=s, fy=s, interpolation=cv2.INTER_LINEAR) if abs(s - 1) > 1e-3 else mask
    h, w = m.shape
    g = gradient(h, w, stops)
    if bg is not None:
        r = region(bg, int(x - w / 2), int(y - h / 2), w, h)
        lum = cv2.cvtColor(r.astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
        lum = cv2.GaussianBlur(lum, (0, 0), max(1.0, h * 0.01))
        lo, hi = np.percentile(lum, 5), np.percentile(lum, 95)
        lum = np.clip((lum - lo) / max(hi - lo, 0.08), 0, 1)
        rgb = g * (0.62 + 0.62 * lum[..., None])
    else:
        rgb = g
    return np.dstack([np.clip(rgb, 0, 255), m * 255]).astype(np.uint8)


@lru_cache(maxsize=256)
def small_word(word: str, px: int, color: str = "#FFFFFF") -> np.ndarray:
    f = tx.font(SMALL_FONT, px)
    x0, y0, x1, y1 = f.getbbox(word)
    pad = int(px * 0.3)
    img = Image.new("RGBA", (x1 - x0 + 2 * pad, y1 - y0 + 2 * pad), (0, 0, 0, 0))
    ImageDraw.Draw(img).text((pad - x0, pad - y0), word, font=f, fill=tx.hex_rgb(color) + (255,))
    return np.array(tx._shadowed(img, max(2, px // 5), 0.45))


def _run(words: list[str], px: int) -> tuple[list[np.ndarray], list[float], float]:
    """Patches, centres (from the run's left edge) and total width of small words set on one line: patches carry
    0.3 em of padding each side, a word space is 0.26 em."""
    pats = [small_word(w, px) for w in words]
    pad, space = int(px * 0.3), px * 0.26
    xs, x = [], 0.0
    for p in pats:
        ink = p.shape[1] - 2 * pad
        xs.append(x + ink / 2)
        x += ink + space
    return pats, xs, max(0.0, x - space)


def split_line(line: str) -> tuple[list[str], str | None, list[str], list[str], list[str]]:
    """(small words before the big one on the left, the big word, before on the right, after on the left, after on
    the right). "|" moves the rest of a side's words to the right corner; without it, words before sit top-left and
    words after bottom-right."""
    before, after, big, seen = ([], []), ([], []), None, False
    side = 0
    for tok in line.split():
        if tok == "|":
            side = 1
            continue
        if tok.startswith("**") and tok.endswith("**") and big is None:
            big, side, seen = tok.strip("*"), 0, True
            continue
        (after if seen else before)[side].append(tok.strip("*"))
    if not seen:
        return before[0] + before[1], None, [], [], []
    a_left, a_right = after
    if a_left and not a_right and "|" not in line.split("**")[-1]:
        a_left, a_right = [], a_left  # one run after the big word: bottom right
    return before[0], big, before[1], a_left, a_right


def room_layout(line: str, W: int, H: int, big: float, small: float):
    """[(word, 'big' | 'small', patch or mask, dx, dy)] around the big word's centre."""
    bl, bw, br, al, ar = split_line(line)
    spx = int(small * H)
    if bw is None:
        pats, xs, tot = _run(bl, spx)
        return [(w, "small", p, -tot / 2 + x, 0.0) for w, p, x in zip(bl, pats, xs)]
    px = int(big * H)
    while word_mask(bw, px).shape[1] > 0.96 * W and px > 20:
        px = int(px * 0.92)
    m = word_mask(bw, px)
    bh, bwid = m.shape
    out = []
    inset = 0.07 * bwid
    for words, right, top in ((bl, False, True), (br, True, True), (al, False, False), (ar, True, False)):
        if not words:
            continue
        pats, xs, tot = _run(words, spx)
        x0 = bwid / 2 - inset - tot if right else -bwid / 2 + inset
        y = -bh / 2 + spx * 0.15 if top else bh / 2 - spx * 0.1
        out += [(w, "small", p, x0 + x, y) for w, p, x in zip(words, pats, xs)]
    k = len(bl) + len(br)
    out.insert(k, (bw, "big", m, 0.0, 0.0))
    return out


def exit_state(t: float, end: float, W: int, fps: float, dirn: int) -> tuple[float, float, float]:
    """(dx, streak px, alpha) of the line leaving: a fast sideways smear over the last OUT seconds."""
    o = float(np.clip((t - (end - OUT)) / OUT, 0, 1))
    if o <= 0:
        return 0.0, 0.0, 1.0
    dist = 0.32 * W
    dx = dirn * dist * o ** 2
    v = 2 * dist * o / OUT / fps  # px per frame
    return dx, v * 0.9, max(0.0, 1 - o ** 1.6)


def draw_room(layer: np.ndarray, bg: np.ndarray, c: dict, t: float, W: int, H: int, sizes: tuple[float, float], fps: float) -> None:
    items = room_layout(c["words"], W, H, sizes[0], sizes[1])
    times = c.get("times") or [c["start"]]
    times = times + [times[-1]] * (len(items) - len(times))
    cx = (c.get("x") if c.get("x") is not None else 0.5) * W
    cy = (c.get("y") if c.get("y") is not None else 0.25) * H
    dur = max(c["end"] - c["start"], 1e-3)
    drift = (t - c["start"]) / dur
    cy -= 0.012 * H * drift  # the words float up a little while they are up
    grow = 1 + 0.03 * drift
    dirn = -1 if c.get("exit", "left") == "left" else 1
    ex, ev, ea = exit_state(t, c["end"], W, fps, dirn)
    frm = c.get("from", "below")
    for (w, look, pm, dx, dy), ta in zip(items, times):
        if t < ta - 1e-6:
            continue
        x, y = cx + dx * grow + ex, cy + dy * grow
        if look == "big":
            e = ease((t - ta) / FLY)
            dist = (0.3 * H) if frm == "below" else (0.4 * W)
            off = dist * (1 - e)
            vel = 3 * dist * (1 - e) ** 2 / FLY / fps if e < 1 else 0.0  # px per frame, the derivative of the ease
            if frm == "below":
                y += off
            else:
                x += -off if frm == "left" else off
            s = grow * (0.92 + 0.08 * e)
            p = filled(pm, bg, x, y, s, tuple(c.get("stops") or BLUE))
            p = tx._shadowed(Image.fromarray(p, "RGBA"), max(2, int(0.006 * H)), 0.16) if c.get("shadow", True) else p
            p = np.asarray(p)
            if vel > 2:
                p = streak(p, vel, horizontal=frm != "below")
            a = min(1.0, (t - ta) / 0.07)
        else:
            e = ease((t - ta) / IN)
            p = defocus(pm, (1 - e) * 0.016 * H)
            s = grow * (1.08 - 0.08 * e)
            a = min(1.0, (t - ta) / IN * 1.5)
            if abs(s - 1) > 1e-3:
                p = cv2.resize(p, None, fx=s, fy=s, interpolation=cv2.INTER_LINEAR)
        if ev > 2:
            p = streak(p, ev, horizontal=True)
        tx.composite(layer, p, x, y, 1.0, a * ea)


def draw_swap(layer: np.ndarray, bg: np.ndarray, c: dict, t: float, W: int, H: int, fps: float) -> None:
    """One word at a time, in place: outlines for the plain words, the **key** words solid and picture-filled."""
    toks = c["words"].split()
    times = c.get("times") or [c["start"] + 0.25 * i for i in range(len(toks))]
    k = max((i for i, ta in enumerate(times) if t >= ta - 1e-6), default=None)
    if k is None:
        return
    tok = toks[min(k, len(toks) - 1)]
    key = tok.startswith("**")
    w = tok.strip("*")
    px = int((c.get("size") or 0.085) * H)
    while word_mask(w, px).shape[1] > 0.9 * W and px > 20:
        px = int(px * 0.92)
    x = (c.get("x") if c.get("x") is not None else 0.5) * W
    y = (c.get("y") if c.get("y") is not None else 0.62) * H
    ex, ev, ea = exit_state(t, c["end"], W, fps, -1 if c.get("exit", "left") == "left" else 1)
    e = ease((t - times[k]) / 0.08)
    s = 1.06 - 0.06 * e
    if key:
        p = filled(word_mask(w, px), bg, x + ex, y, s, tuple(c.get("stops") or BLUE))
    else:
        m = word_mask(w, px, BIG_FONT, 0.035)
        m = cv2.resize(m, None, fx=s, fy=s) if abs(s - 1) > 1e-3 else m
        col = np.array(tx.hex_rgb(c.get("outline", "#BFE2FF")), np.float32)
        p = np.dstack([np.broadcast_to(col, m.shape + (3,)), m * 255]).astype(np.uint8)
    p = defocus(p, (1 - e) * 0.01 * H)
    if ev > 2:
        p = streak(p, ev, horizontal=True)
    tx.composite(layer, p, x + ex, y, 1.0, min(1.0, (t - times[k]) / 0.05) * ea)


# ---------------------------------------------------------------- the ring

@lru_cache(maxsize=512)
def ring_char(ch: str, px: int, color: str) -> np.ndarray:
    f = tx.font(BIG_FONT, px)
    asc, desc = f.getmetrics()
    w = int(math.ceil(f.getlength(ch)))
    pad = int(px * 0.15)
    img = Image.new("RGBA", (max(w, 2) + 2 * pad, asc + desc + 2 * pad), (0, 0, 0, 0))
    if ch.strip():
        ImageDraw.Draw(img).text((pad, pad), ch, font=f, fill=tx.hex_rgb(color) + (255,))
    return np.array(tx._shadowed(img, max(2, px // 10), 0.35))


def ring_chars(c: dict, t: float, W: int, H: int) -> list[tuple[np.ndarray, float, float, float, float, float]]:
    """Every visible letter: (patch, x, y, angle deg, scale, depth -1..1). The words are laid along the front of the
    ring, left to right, landing as they are said; once the last one is down the ring turns at `spin` degrees a second."""
    px = int((c.get("size") or 0.05) * H)
    cx = (c.get("x") if c.get("x") is not None else 0.5) * W
    cy = (c.get("y") if c.get("y") is not None else 0.3) * H
    R = (c.get("r") or 0.4) * W
    r = R * (c.get("tilt") or 0.24)
    words = c["words"].replace("*", "").split()
    times = c.get("times") or [c["start"] + 0.12 * i for i in range(len(words))]
    accent = {tx.norm(w) for w in (c.get("accent") or [])} | {tx.norm(w.strip("*")) for w in c["words"].split() if w.startswith("**")}
    f = tx.font(BIG_FONT, px)
    text_len = sum(f.getlength(ch) for w in words for ch in w + " ")
    # the line is centred on the front of the ring (theta = pi/2 is nearest the camera), then turns
    turn = math.radians(c.get("spin", 40)) * max(0.0, t - times[-1] - 0.15)
    th = math.pi / 2 + 0.5 * text_len / R + turn
    out = []
    for wi, w in enumerate(words):
        ta = times[min(wi, len(times) - 1)]
        col = c.get("accent_color", BLUE[1]) if tx.norm(w) in accent else c.get("color", "#FFFFFF")
        for ch in w + " ":
            adv = f.getlength(ch) * (0.7 + 0.3 * (math.sin(th) + 1) / 2)
            speed = math.hypot(R * math.sin(th), r * math.cos(th)) or 1.0
            th -= adv / 2 / speed  # to the letter's centre
            d = math.sin(th)
            k = 0.7 + 0.3 * (d + 1) / 2
            if t >= ta and ch.strip():
                e = ease((t - ta) / IN)
                x, y = cx + R * math.cos(th), cy + r * math.sin(th) - (1 - e) * 0.03 * H
                # the baseline follows the ring; on the far side we see the letters from behind: mirrored, upright
                ang = math.degrees(math.atan2(r * math.cos(th), R * math.sin(th)))
                pat = ring_char(ch, px, col)
                if d < 0:
                    ang = (ang + 360) % 360 - 180
                    pat = np.ascontiguousarray(pat[:, ::-1])
                out.append((pat, x, y, ang, k * (1.1 - 0.1 * e), d))
            speed = math.hypot(R * math.sin(th), r * math.cos(th)) or 1.0
            th -= adv / 2 / speed
    return out


def draw_ring(layer: np.ndarray, c: dict, t: float, W: int, H: int, half: str = "both") -> None:
    """The ring's letters on `layer`: half="back" draws the far side only (to go behind the person), "front" the near."""
    o = float(np.clip((t - (c["end"] - OUT)) / OUT, 0, 1)) ** 2
    for patch, x, y, ang, s, d in ring_chars(c, t, W, H):
        if (half == "back" and d >= 0) or (half == "front" and d < 0):
            continue
        p = patch
        if abs(ang) > 0.5:
            h, w = p.shape[:2]
            M = cv2.getRotationMatrix2D((w / 2, h / 2), ang, 1.0)
            cos, sin = abs(M[0, 0]), abs(M[0, 1])
            nw, nh = int(h * sin + w * cos) + 2, int(h * cos + w * sin) + 2
            M[0, 2] += nw / 2 - w / 2
            M[1, 2] += nh / 2 - h / 2
            p = cv2.warpAffine(p, M, (nw, nh), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
        alpha = (0.5 + 0.5 * (d + 1) / 2) * (1 - o)
        if d < 0:
            p = defocus(p, 0.005 * H * (-d))  # the far side is out of focus
        tx.composite(layer, p, x, y, s, alpha)


# ---------------------------------------------------------------- cards

def rounded_mask(w: int, h: int, r: int) -> np.ndarray:
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], radius=max(0, r), fill=255)
    return np.array(m, np.float32) / 255


def glass(img: np.ndarray, x0: int, y0: int, w: int, h: int, dark: bool, H: int) -> np.ndarray:
    """The card's body: what is behind it, blurred and lightened (or darkened), with a thin light rim. RGBA."""
    k = max(3, int(0.03 * H)) | 1
    body = cv2.GaussianBlur(region(img, x0 - k, y0 - k, w + 2 * k, h + 2 * k), (k, k), 0)[k:k + h, k:k + w]
    tint = np.array((18, 20, 26) if dark else (255, 255, 255), np.float32)
    body = body * (0.42 if dark else 0.62) + tint * (0.58 if dark else 0.38)
    r = int(min(h * 0.5, 0.03 * H))
    m = rounded_mask(w, h, r)
    rim = m.copy()
    rim[2:h - 2, 2:w - 2] -= rounded_mask(max(2, w - 4), max(2, h - 4), max(1, r - 2))
    body = body * (1 - rim[..., None] * 0.55) + 255 * rim[..., None] * 0.55
    return np.dstack([np.clip(body, 0, 255), m * 255]).astype(np.uint8)


SIZES = {"search": (0.66, 0.05), "progress": (0.34, 0.045), "capsule": (0.86, 0.034), "chat": (0.74, 0.16),
         "name": (0.56, 0.08), "count": (0.5, 0.1), "badge": (0.3, 0.042), "photo": (0.24, 0.2)}


def card_size(c: dict, W: int, H: int) -> tuple[int, int]:
    w, h = SIZES.get(c.get("card", "badge"), (0.4, 0.06))
    return int((c.get("w") or w) * W), int((c.get("h") or h) * H)


def check(d: ImageDraw.ImageDraw, x: float, y: float, s: float, fill) -> None:
    """A tick, drawn (the fonts have no ✓)."""
    d.line([(x - s * 0.5, y), (x - s * 0.1, y + s * 0.45), (x + s * 0.7, y - s * 0.5)], fill=fill, width=max(2, int(s * 0.32)), joint="curve")


def typed(c: dict, tau: float) -> int:
    s = c.get("text", "")
    return int(np.clip((tau - c.get("type_at", 0.3)) * c.get("cps", 18), 0, len(s)))


def card_content(c: dict, tau: float, w: int, h: int, H: int, dark: bool) -> Image.Image:
    """What is written on the card at tau seconds in (typing, counting): an RGBA overlay the size of the card."""
    kind = c.get("card", "badge")
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    ink = (245, 245, 247, 255) if dark else (24, 26, 32, 255)
    soft = (170, 175, 185, 255) if dark else (110, 114, 125, 255)
    acc = tx.hex_rgb(c.get("accent_color", BLUE[1])) + (255,)
    if kind == "search":
        px = int(h * 0.38)
        f = tx.font(SMALL_FONT, px)
        r = h * 0.2
        cxy = (h * 0.62, h / 2)
        d.ellipse([cxy[0] - r, cxy[1] - r, cxy[0] + r * 0.5, cxy[1] + r * 0.5], outline=soft, width=max(2, px // 9))
        d.line([cxy[0] + r * 0.35, cxy[1] + r * 0.35, cxy[0] + r * 0.95, cxy[1] + r * 0.95], fill=soft, width=max(2, px // 9))
        s = c.get("text", "")
        n = typed(c, tau)
        x = h * 1.05
        bw_ = tx.font(SMALL_FONT, int(h * 0.3)).getlength("Search") + h * 0.5
        field = w - bw_ - h * 0.3 - x
        if f.getlength(s) > field:  # the whole query fits, down to 70% of the size; past that it scrolls
            f = tx.font(SMALL_FONT, max(int(px * 0.7), int(px * field / f.getlength(s))))
            while n and f.getlength(s[:n]) > field:
                s, n = s[1:], n - 1
        d.rounded_rectangle([w - bw_ - h * 0.12, h * 0.16, w - h * 0.12, h * 0.84], radius=int(h * 0.34), fill=acc)
        d.text((w - h * 0.12 - bw_ / 2, h / 2), "Search", font=tx.font(SMALL_FONT, int(h * 0.3)), fill=(255, 255, 255, 255), anchor="mm")
        d.text((x, h / 2), s[:n], font=f, fill=ink, anchor="lm")
        if (tau * 2.2) % 1 < 0.6:  # the caret blinks
            cx_ = x + f.getlength(s[:n]) + 3
            d.line([cx_, h * 0.28, cx_, h * 0.72], fill=acc, width=max(2, px // 12))
    elif kind in ("progress", "capsule"):
        p = ease((tau - 0.15) / c.get("fill", 1.2))
        pct = int(round(c.get("to", 100) * p))
        if kind == "progress":
            f = tx.font(SMALL_FONT, int(h * 0.42))
            bw = w - h * 0.6 - f.getlength("100%") - h * 0.4
            y0, y1 = h * 0.4, h * 0.6
            d.rounded_rectangle([h * 0.3, y0, h * 0.3 + bw, y1], radius=int((y1 - y0) / 2), fill=(255, 255, 255, 90) if dark else (0, 0, 0, 40))
            d.rounded_rectangle([h * 0.3, y0, h * 0.3 + max(y1 - y0, bw * p), y1], radius=int((y1 - y0) / 2), fill=acc)
            d.text((w - h * 0.3, h / 2), f"{pct}%", font=f, fill=ink, anchor="rm")
    elif kind == "chat":
        f = tx.font(SMALL_FONT, int(h * 0.105))
        fb = tx.font(BIG_FONT, int(h * 0.115))
        star(d, h * 0.13, h * 0.15, h * 0.05, acc)
        d.text((h * 0.24, h * 0.15), c.get("title", "Studio"), font=fb, fill=ink, anchor="lm")
        s = c.get("text", "Edit my raw clip.")
        n = int(np.clip((tau - 0.2) * c.get("cps", 30), 0, len(s)))
        bwid = min(w * 0.86, f.getlength(s) + h * 0.24)
        d.rounded_rectangle([w - bwid - h * 0.1, h * 0.27, w - h * 0.1, h * 0.47], radius=int(h * 0.07),
                            fill=(255, 255, 255, 34) if dark else (0, 0, 0, 20))
        d.text((w - bwid + h * 0.02, h * 0.37), s[:n], font=f, fill=ink, anchor="lm")
        t_reply = 0.2 + len(s) / c.get("cps", 30) + 0.3
        if tau > t_reply:
            star(d, h * 0.13, h * 0.6, h * 0.04, acc)
            d.text((h * 0.24, h * 0.6), c.get("reply", "Here is your reel"), font=f, fill=ink, anchor="lm")
        if tau > t_reply + 0.35:
            chip = c.get("chip", "reel.mp4 · edited").replace("✓", "").strip()
            cw = f.getlength(chip) + h * 0.34
            d.rounded_rectangle([h * 0.1, h * 0.72, h * 0.1 + cw, h * 0.9], radius=int(h * 0.07), fill=(255, 255, 255, 40) if dark else (0, 0, 0, 24))
            d.text((h * 0.18, h * 0.81), chip, font=f, fill=soft, anchor="lm")
            check(d, h * 0.18 + f.getlength(chip) + h * 0.07, h * 0.81, h * 0.05, soft)
    elif kind == "name":
        fb = tx.font(BIG_FONT, int(h * 0.36))
        f = tx.font(SMALL_FONT, int(h * 0.22))
        d.text((w / 2, h * 0.36), c.get("text", ""), font=fb, fill=ink, anchor="mm")
        d.text((w / 2, h * 0.72), c.get("sub", ""), font=f, fill=soft, anchor="mm")
    elif kind == "count":
        a, b = float(c.get("from", 0)), float(c.get("to", 100))
        p = ease((tau - 0.15) / c.get("fill", 1.0))
        v = a + (b - a) * p
        dec = int(c.get("decimals", 0))
        s = f"{c.get('prefix', '')}{v:,.{dec}f}{c.get('suffix', '')}".replace("$-", "-$")
        fb = tx.font(BIG_FONT, int(h * 0.46))
        col = tx.hex_rgb(c.get("color", "#E5484D" if b < a else BLUE[1])) + (255,)
        d.text((w / 2, h * 0.42), s, font=fb, fill=col, anchor="mm")
        if c.get("sub"):
            d.text((w / 2, h * 0.82), c["sub"], font=tx.font(SMALL_FONT, int(h * 0.2)), fill=soft, anchor="mm")
    else:  # badge
        f = tx.font(SMALL_FONT, int(h * 0.48))
        d.text((w / 2, h / 2), c.get("text", ""), font=f, fill=ink, anchor="mm")
    return img


def star(d: ImageDraw.ImageDraw, x: float, y: float, r: float, fill) -> None:
    """A small six-armed spark: the assistant's mark on the chat card (ours, drawn)."""
    for k in range(6):
        a = math.pi * k / 3
        d.line([(x, y), (x + r * math.cos(a), y + r * math.sin(a))], fill=fill, width=max(2, int(r * 0.42)))


def capsule(c: dict, tau: float, w: int, h: int) -> np.ndarray:
    """The glossy navy bar that fills with blue, its % riding at the tip (the channel's 'ask how long' bar)."""
    p = ease((tau - 0.15) / c.get("fill", 1.2))
    pct = int(round(c.get("to", 100) * p))
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=h // 2, fill=(14, 28, 74, 215))
    fw = max(h, int(w * p))
    fill = np.zeros((h, w, 4), np.uint8)
    g = gradient(h, fw, ("#7CC4FF", "#2F7EF0", "#1748B8"))
    fill[:, :fw, :3] = g.astype(np.uint8)
    fill[:, :fw, 3] = (rounded_mask(fw, h, h // 2) * 255).astype(np.uint8)
    base = np.array(img)
    a = fill[..., 3:4].astype(np.float32) / 255
    base[..., :3] = (base[..., :3] * (1 - a) + fill[..., :3] * a).astype(np.uint8)
    base[..., 3] = np.maximum(base[..., 3], fill[..., 3])
    # a soft highlight along the top edge: the gloss
    hl = np.zeros((h, w), np.float32)
    hl[int(h * 0.12):int(h * 0.38), int(h * 0.4):w - int(h * 0.4)] = 0.28
    hl = cv2.GaussianBlur(hl, (0, 0), h * 0.08) * (base[..., 3] / 255)
    base[..., :3] = np.clip(base[..., :3] + 255 * hl[..., None], 0, 255).astype(np.uint8)
    img = Image.fromarray(base, "RGBA")
    d = ImageDraw.Draw(img)
    f = tx.font(SMALL_FONT, int(h * 0.56))
    lab = f"{pct}%"
    tw = f.getlength(lab) + h * 0.5
    tip = min(w - tw / 2 - h * 0.1, max(tw / 2 + h * 0.1, fw - tw / 2 - h * 0.1))
    d.rounded_rectangle([tip - tw / 2, h * 0.12, tip + tw / 2, h * 0.88], radius=int(h * 0.38), fill=(230, 242, 255, 235))
    d.text((tip, h / 2), lab, font=f, fill=(20, 60, 150, 255), anchor="mm")
    return np.array(img)


@lru_cache(maxsize=32)
def _photo(path: str, w: int, h: int) -> np.ndarray:
    im = Image.open(path).convert("RGB")
    s = max(w / im.width, h / im.height)
    im = im.resize((max(w, int(im.width * s + 0.5)), max(h, int(im.height * s + 0.5))), Image.LANCZOS)
    x0, y0 = (im.width - w) // 2, (im.height - h) // 2
    a = np.array(im.crop((x0, y0, x0 + w, y0 + h)))
    m = rounded_mask(w, h, int(min(w, h) * 0.08))
    border = 3
    rim = m - np.pad(rounded_mask(w - 2 * border, h - 2 * border, int(min(w, h) * 0.08) - border), border)
    a = (a * (1 - rim[..., None] * 0.7) + 255 * rim[..., None] * 0.7).astype(np.uint8)
    return np.dstack([a, (m * 255).astype(np.uint8)])


def tilt3d(p: np.ndarray, yaw: float, pitch: float = 0.0) -> np.ndarray:
    """The card turned `yaw` degrees about its vertical axis (and `pitch` about the horizontal), in perspective."""
    h, w = p.shape[:2]
    f = 1.6 * max(w, h)
    pts = []
    for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
        a, b = math.radians(yaw), math.radians(pitch)
        X, Z = x * math.cos(a), x * math.sin(a)
        Y, Z = y * math.cos(b) - Z * math.sin(b), y * math.sin(b) + Z * math.cos(b)
        k = f / (f + Z)
        pts.append((X * k, Y * k))
    pts = np.array(pts, np.float32)
    pts -= pts.min(0)
    ow, oh = int(pts[:, 0].max()) + 2, int(pts[:, 1].max()) + 2
    M = cv2.getPerspectiveTransform(np.float32([(0, 0), (w, 0), (w, h), (0, h)]), pts)
    return cv2.warpPerspective(p, M, (ow, oh), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))


def card_state(c: dict, t: float) -> tuple[float, float, float]:
    """(scale, alpha, blur 0-1): springs in over 0.3 s out of a blur, shrinks out over the last 0.18 s."""
    tau = t - c["start"]
    s = 0.6 + 0.4 * spring(tau / 0.3)
    o = float(np.clip((t - (c["end"] - 0.18)) / 0.18, 0, 1))
    return s * (1 - 0.2 * o), min(1.0, tau / 0.06) * (1 - o), max(1 - tau / 0.12, o)


def draw_card(layer: np.ndarray, img: np.ndarray, c: dict, t: float, W: int, H: int) -> None:
    """A card on `layer`; a glass card's body blurs `img`, the frame behind it."""
    w, h = card_size(c, W, H)
    s, a, bl = card_state(c, t)
    if a <= 0.01:
        return
    kind = c.get("card", "badge")
    cx, cy = (c.get("x") if c.get("x") is not None else 0.5) * W, (c.get("y") if c.get("y") is not None else 0.72) * H
    tau = t - c["start"]
    cy -= 0.006 * H * math.sin(tau * 2.2 + cx)  # cards float
    if kind == "capsule":
        body = capsule(c, tau, w, h)
    elif kind == "photo":
        body = _photo(str(c["image"]), w, h)
        yaw = c.get("yaw", 22 if cx < W / 2 else -22) + 4 * math.sin(tau * 1.3)
        body = tilt3d(body, yaw, c.get("pitch", -6))
    else:
        dark = c.get("theme", "light") == "dark"
        body = glass(img, int(cx - w / 2), int(cy - h / 2), w, h, dark, H)
        over = np.array(card_content(c, tau, w, h, H, dark))
        oa = over[..., 3:4].astype(np.float32) / 255
        body[..., :3] = (body[..., :3] * (1 - oa) + over[..., :3] * oa).astype(np.uint8)
    if bl > 0:
        body = defocus(body, bl * 0.012 * H)
    bh, bw = body.shape[:2]
    pad = int(0.02 * H)
    shadow = np.zeros((bh + 2 * pad, bw + 2 * pad, 4), np.uint8)
    shadow[pad:pad + bh, pad:pad + bw, 3] = (body[..., 3] * 0.35).astype(np.uint8)
    shadow = defocus(shadow, 0.012 * H)
    tx.composite(layer, shadow, cx, cy + 0.008 * H, s, a)
    tx.composite(layer, body, cx, cy, s, a)


def photo_path(proj: Path, image: str) -> str:
    p = Path(image)
    return str(p if p.is_absolute() else proj / p)

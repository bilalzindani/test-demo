"""End title: 'Little Light' written in light by a small glowing point.

Original monoline lettering (strokes defined here), rendered in numpy with the
film's tone curve. Frames 481..552 (3.0 s): write, hold, fade.
usage: python title.py OUT_DIR
"""
import sys, os
import numpy as np
import cv2
sys.path.insert(0, os.path.dirname(__file__))
from comp import tonemap, srgb_oetf

W, H = 1920, 804
F0, F_WRITE_END, F_HOLD_END, F1 = 481, 515, 538, 552


def arc(cx, cy, r, a0, a1, n=40, ry=None):
    ry = r if ry is None else ry
    a = np.radians(np.linspace(a0, a1, n))
    return [(cx + r * np.cos(t), cy + ry * np.sin(t)) for t in a]


def glyph(ch):
    """Return (strokes, advance). Units: x-height 1.0, baseline 0."""
    if ch == 'L':
        return [[(0, 1.48), (0, 0.0), (0.62, 0.0)]], 0.74
    if ch == 'i':
        return [[(0, 0.98), (0, 0.0)], arc(0.0, 1.30, 0.055, 90, 450, 18)], 0.30
    if ch == 't':
        stem = [(0.12, 1.36), (0.12, 0.22)] + arc(0.34, 0.22, 0.22, 180, 270, 16)[1:] + [(0.48, 0.0)]
        return [stem, [(-0.06, 0.98), (0.46, 0.98)]], 0.58
    if ch == 'l':
        return [[(0.08, 1.52), (0.08, 0.20)] + arc(0.28, 0.20, 0.20, 180, 270, 14)[1:] + [(0.36, 0.0)]], 0.46
    if ch == 'e':
        return [[(0.02, 0.50), (0.88, 0.50)] + arc(0.45, 0.50, 0.45, 0, 300, 60)[1:]], 0.98
    if ch == 'g':
        ring = arc(0.44, 0.50, 0.44, 0, 360, 72)
        desc = [(0.88, 0.98), (0.88, -0.18)] + arc(0.48, -0.18, 0.40, 0, -160, 30)[1:]
        return [ring, desc], 1.02
    if ch == 'h':
        return [[(0, 1.52), (0, 0.0)], [(0, 0.56)] + arc(0.42, 0.56, 0.42, 180, 0, 36)[1:] + [(0.84, 0.0)]], 0.98
    if ch == ' ':
        return [], 0.55
    raise KeyError(ch)


def layout(text='Little Light', x_height=80.0, spacing=0.16):
    strokes = []
    x = 0.0
    for ch in text:
        st, adv = glyph(ch)
        for s in st:
            strokes.append([(x + px, py) for px, py in s])
        x += adv + spacing
    total_w = x - spacing
    # to pixels, centred
    out = []
    for s in strokes:
        out.append(np.array([(W / 2 + (px - total_w / 2) * x_height, H / 2 + 30 - py * x_height) for px, py in s]))
    return out


def resample(poly, step=0.5):
    if len(poly) == 1 or np.allclose(poly[0], poly[-1]) and len(poly) == 2:
        return poly
    seg = np.linalg.norm(np.diff(poly, axis=0), axis=1)
    L = np.r_[0, np.cumsum(seg)]
    if L[-1] < 1e-6:
        return poly[:1]
    t = np.arange(0, L[-1], step)
    return np.stack([np.interp(t, L, poly[:, 0]), np.interp(t, L, poly[:, 1])], 1)


def render(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    strokes = [resample(s) for s in layout()]
    lens = np.array([max(len(s), 1) for s in strokes], float)
    cum = np.r_[0, np.cumsum(lens)]
    total = cum[-1]
    warm = np.array([1.0, 0.62, 0.24], np.float32)
    core = np.array([1.0, 0.90, 0.70], np.float32)
    rng = np.random.default_rng(3)
    for f in range(F0, F1 + 1):
        wr = np.clip((f - F0) / (F_WRITE_END - F0), 0, 1)
        wr = wr * wr * (3 - 2 * wr)
        upto = wr * total
        acc = np.zeros((H, W), np.float32)
        head = None
        for s, c0 in zip(strokes, cum[:-1]):
            k = int(np.clip(upto - c0, 0, len(s)))
            if k <= 0:
                continue
            pts = s[:k]
            xi = np.clip(np.round(pts[:, 0]).astype(int), 0, W - 1)
            yi = np.clip(np.round(pts[:, 1]).astype(int), 0, H - 1)
            np.add.at(acc, (yi, xi), 1.0)
            if k < len(s):
                head = pts[-1]
        if head is None and wr < 1:
            head = strokes[-1][-1]
        line = cv2.GaussianBlur(acc, (0, 0), 1.6) * 2.2
        glow1 = cv2.GaussianBlur(line, (0, 0), 7) * 1.4
        glow2 = cv2.GaussianBlur(line, (0, 0), 28) * 1.2
        img = line[..., None] * core + glow1[..., None] * warm + glow2[..., None] * warm * 0.8
        if head is not None and wr < 1:
            hd = np.zeros((H, W), np.float32)
            hx, hy = int(head[0]), int(head[1])
            hd[np.clip(hy, 0, H - 1), np.clip(hx, 0, W - 1)] = 60.0 * (0.85 + 0.15 * rng.random())
            hd = cv2.GaussianBlur(hd, (0, 0), 2.5) + cv2.GaussianBlur(hd, (0, 0), 16) * 0.5
            img += hd[..., None] * warm
        fade_in = np.clip((f - F0 + 1) / 4, 0, 1)
        fade_out = 1 - np.clip((f - F_HOLD_END) / (F1 - F_HOLD_END), 0, 1)
        fade_out = fade_out * fade_out * (3 - 2 * fade_out)
        img *= 0.55 * fade_in * fade_out
        out = srgb_oetf(tonemap(img))
        dith = (rng.random(out.shape, dtype=np.float32) - rng.random(out.shape, dtype=np.float32)) / 255.0
        out = np.clip(out + dith, 0, 1)
        cv2.imwrite(os.path.join(out_dir, f'{f:04d}.png'), (out[..., ::-1] * 65535 + 0.5).astype(np.uint16))


if __name__ == '__main__':
    render(sys.argv[1])

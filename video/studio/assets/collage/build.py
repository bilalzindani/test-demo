#!/usr/bin/env python3
"""Bake the collage backdrops from photographed CC0 textures (sources and licences: CREDITS.md).

    python3 build.py <folder with the downloaded textures>

Only needed to change a backdrop: the baked pictures are in this folder. Visuals may be made in code; music and
sound may not.
"""
import sys
from pathlib import Path

import cv2
import numpy as np

SRC, OUT = Path(sys.argv[1]), Path(__file__).resolve().parent
W, H = 1296, 2304
rng = np.random.default_rng(7)


def tex(name, scale=1.0, rot=False):
    im = cv2.cvtColor(cv2.imread(str(next(SRC.rglob(name)))), cv2.COLOR_BGR2RGB)
    if rot:
        im = np.rot90(im)
    s = int(W * scale)
    im = cv2.resize(im, (s, s), interpolation=cv2.INTER_AREA)
    ny, nx = H // s + 2, W // s + 2
    row = np.concatenate([im if i % 2 == 0 else im[:, ::-1] for i in range(nx)], 1)
    return np.concatenate([row if j % 2 == 0 else row[::-1] for j in range(ny)], 0)[:H, :W].astype(np.float32) / 255


def blobs(sig, amp, seed):
    r = np.random.default_rng(seed).normal(size=(H // 16, W // 16)).astype(np.float32)
    r = cv2.resize(cv2.GaussianBlur(r, (0, 0), sig / 16), (W, H), interpolation=cv2.INTER_CUBIC)
    return 1 + amp * (r / (np.abs(r).max() + 1e-6))


def light(cx=0.5, cy=0.38, edge=0.72, power=1.5):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.sqrt(((x / W - cx) / 0.75) ** 2 + ((y / H - cy) / 0.72) ** 2)
    return (1 - (1 - edge) * np.clip(d, 0, 1.3) ** power)[..., None]


def grid(step, width, strength, color, warp=7, seed=3):
    """Printed squares, a little crooked, like an old exercise book."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    n1, n2 = (blobs(260, 1, seed) - 1) * warp, (blobs(260, 1, seed + 1) - 1) * warp
    gx, gy = np.abs(((x + n1) % step) - step / 2), np.abs(((y + n2) % step) - step / 2)
    ln = np.maximum(np.clip(1 - (step / 2 - gx) / width, 0, 1), np.clip(1 - (step / 2 - gy) / width, 0, 1))
    ln *= blobs(60, 0.5, seed + 2)
    return np.clip(ln * strength, 0, 1)[..., None], np.array(color, np.float32) / 255


def save(name, img, q=86):
    cv2.imwrite(str(OUT / f"{name}.jpg"), cv2.cvtColor((np.clip(img, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2BGR),
                [cv2.IMWRITE_JPEG_QUALITY, q])


def lum(t):
    g = t.mean(2, keepdims=True)
    return g / g.mean()


crease = lum(tex("Paper003*olor.jpg", 1.0))
fibre = lum(tex("Paper001*olor.jpg", 0.9))
speck = lum(tex("Paper002*olor.jpg", 0.8))
wrinkled = np.clip(1 + (crease - 1) * 1.9, 0.4, 1.5) * fibre ** 2 * speck ** 0.6
dirt = blobs(170, 0.06, 11)[..., None] * blobs(40, 0.03, 12)[..., None]

save("paper", np.array([0.885, 0.875, 0.845], np.float32) * wrinkled * dirt * light(edge=0.8))
g, c = grid(54, 2.0, 0.30, (150, 142, 120))
p = np.array([0.925, 0.905, 0.855], np.float32) * (1 + (wrinkled - 1) * 0.6) * dirt
save("grid", (p * (1 - g) + c * g) * light(edge=0.82))
k = tex("Paper005*olor.jpg", 0.9) * 0.55 + tex("Paper006*olor.jpg", 0.9) * 0.5
g, c = grid(88, 2.4, 0.5, (150, 96, 48), 12)
k = k * np.array([1.12, 1.02, 0.86], np.float32) * (1 + (wrinkled - 1) * 0.5)
save("kraft", (k * (1 - g) + c * g) * light(0.3, 0.25, 0.62))
save("plain", np.clip(0.82 * (1 + (wrinkled - 1) * 0.8) * dirt, 0, 1) * np.ones(3, np.float32))  # neutral: tinted to any colour

board = 0.115 * (1 + (wrinkled - 1) * 2.0) * blobs(230, 0.22, 21)[..., None] * (1 + (speck - 1) * 2.5)
dust = np.zeros((H, W), np.float32)
for _ in range(260):
    x, y, r = rng.integers(0, W), rng.integers(0, H), rng.choice([0, 1, 1, 2])
    cv2.circle(dust, (int(x), int(y)), int(r), float(rng.uniform(0.1, 0.55)), -1, cv2.LINE_AA)
for _ in range(26):
    x, y, a, L = rng.integers(0, W), rng.integers(0, H), rng.uniform(0, 6.28), rng.uniform(15, 70)
    cv2.line(dust, (int(x), int(y)), (int(x + L * np.cos(a)), int(y + L * np.sin(a))), float(rng.uniform(0.08, 0.3)), 1, cv2.LINE_AA)
save("board", (board * np.array([1.0, 1.0, 0.99], np.float32) + cv2.GaussianBlur(dust, (0, 0), 0.8)[..., None] * 0.7) * light(edge=0.55))
g, c = grid(118, 2.6, 0.62, (176, 205, 240), 9, 31)
bp = np.array([0.055, 0.20, 0.56], np.float32) * (1 + (wrinkled - 1) * 1.1)
save("blueprint", (bp * (1 - g) + c * g) * light(0.5, 0.42, 0.42))
save("wood", tex("wood_table_worn.jpg", 1.0, True) * np.array([1.35, 1.25, 1.2], np.float32) * light(0.5, 0.4, 0.5))

# velvet: hanging folds lit from the left, the cloth's own weave on top
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
u = x / W * 11 + (blobs(420, 1, 41) - 1) * 0.9 + (blobs(160, 1, 42) - 1) * 0.25
h = np.sin(2 * np.pi * u) * 0.62 + np.sin(2 * np.pi * u * 0.47 + 1.3) * 0.5 + np.sin(2 * np.pi * u * 2.1 + 0.4) * 0.12
dx = np.gradient(cv2.GaussianBlur(h, (0, 0), 6), axis=1) * W / (2 * np.pi * 11)
shade = 0.50 - 0.62 * dx + 0.16 * h
shade = np.clip(cv2.GaussianBlur(shade, (0, 0), 2.5), 0.05, 1.25)
rim = np.clip(-dx - 0.75, 0, 1) ** 1.3 * 0.5  # velvet lights up at its edges
weave = 1 + (lum(tex("velour_velvet.jpg", 0.7)) - 1) * 1.3
save("curtain", np.clip((shade + rim) * 0.82, 0, 1)[..., None] * weave * np.ones(3, np.float32) * light(edge=0.55))

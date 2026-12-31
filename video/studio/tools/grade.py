"""Colour grades as lookup tables, plus film grain and vignette.

Each look is a function on RGB floats in 0–1. It is baked once into a 128×128×128 table (7 bits a channel, a step of
2 in 8-bit, below what the eye sees and hidden by grain), so grading a 1080×1920 frame is one table lookup.

    neutral        a gentle contrast curve
    mono-accent    black and white with the reds kept (the @lohitvisuals look: B&W portrait, one red), hard contrast
    warm-natural   daylight warmth, a little contrast and saturation (@_campstudios: desk, hands, props)
    pop            saturated and bright, warm highlights, clean whites (@daizyywho: colour-blocked frames)
    archive-film   colour kept, warm highs and cool lows, firm blacks, under heavy grain (@versionzeromedia: measured
                   saturation 0.37 and crushed blacks in 79% of the archive reels; the "old film" is the grain)
    teal-amber     moody: teal shadows, amber highlights, deep blacks (@founded's cinematic B-roll)
    teal-orange    the blockbuster split tone with an S-curve (cinematic mood edits)
    golden-night   orange city light on crushed black (@lohitvisuals 'some nights glow differently')
    vivid          bright daylight: a deeper blue sky, warm sun, real reds, firm contrast (@callumajreid's city days:
                   measured saturation 0.44)
    gold-noir      a luxury product look: deep blacks, warm gold highlights, firm contrast, and dark greens (a factory
                   belt, office light) pulled to grey, so gold, black and cream lead; bright colours (holographic foil)
                   are kept
"""
from __future__ import annotations

import numpy as np

LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


def _scurve(x, k):
    s = x * x * (3 - 2 * x)
    return np.clip((1 - k) * x + k * s, 0, 1)


def _sat(c, k):
    y = (c @ LUMA)[:, None]
    return np.clip(y + (c - y) * k, 0, 1)


def _split(c, shadow, highlight, amount=1.0):
    y = (c @ LUMA)[:, None]
    ws = np.clip(1 - y / 0.5, 0, 1) ** 1.5
    wh = np.clip((y - 0.5) / 0.5, 0, 1) ** 1.2
    return np.clip(c + amount * (ws * np.array(shadow, np.float32) + wh * np.array(highlight, np.float32)), 0, 1)


def _levels(c, black=0.0, white=1.0):
    return np.clip(black + c * (white - black), 0, 1)


def neutral(c):
    return _scurve(c, 0.25)


def mono_accent(c):
    r, g, b = c[:, 0], c[:, 1], c[:, 2]
    mx, mn = c.max(1), c.min(1)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    red = np.clip((r - np.maximum(g, b) * 1.25) / 0.25, 0, 1) * np.clip((sat - 0.3) / 0.2, 0, 1)
    y = _scurve((c @ LUMA), 0.75)[:, None]
    grey = np.repeat(y, 3, 1)
    keep = _sat(c, 1.35)
    keep = keep * np.array([1.08, 0.9, 0.9], np.float32)
    out = grey * (1 - red[:, None]) + np.clip(keep, 0, 1) * red[:, None]
    return _levels(_scurve(out, 0.3), 0.0, 0.98)


def warm_natural(c):
    c = np.clip(c * np.array([1.04, 1.0, 0.94], np.float32) + np.array([0.01, 0.005, 0.0], np.float32), 0, 1)
    c = _sat(c, 1.08)
    return _scurve(c, 0.18)


def pop(c):
    mx, mn = c.max(1, keepdims=True), c.min(1, keepdims=True)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    c = _sat(c, 1.0 + 0.45 * (1 - sat))  # vibrance: the dull colours gain the most
    c = np.clip(c * np.array([1.03, 1.0, 0.98], np.float32) * 1.04 + 0.01, 0, 1)
    return _scurve(c, 0.22)


def archive_film(c):
    c = _sat(c, 1.08)
    c = _split(c, [-0.02, 0.01, 0.035], [0.05, 0.025, -0.03])
    c = _scurve(c, 0.32)
    return _levels(c, 0.015, 0.95)


def teal_amber(c):
    c = _split(c, [-0.04, 0.02, 0.045], [0.07, 0.03, -0.05])
    c = _sat(c, 0.92)
    c = _scurve(c, 0.4)
    return _levels(c, 0.0, 0.96)


def teal_orange(c):
    c = _split(c, [-0.05, 0.025, 0.06], [0.09, 0.035, -0.06])
    c = _sat(c, 1.1)
    return _levels(_scurve(c, 0.45), 0.01, 0.97)


def golden_night(c):
    c = np.clip(c * np.array([1.12, 0.96, 0.72], np.float32), 0, 1)
    c = _sat(c, 1.15)
    return _levels(_scurve(c, 0.6), -0.02, 1.0)


def vivid(c):
    mx, mn = c.max(1, keepdims=True), c.min(1, keepdims=True)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    c = _sat(c, 1.0 + 0.35 * (1 - sat) + 0.12)  # vibrance, then a little saturation for all
    b = np.clip((c[:, 2:3] - c[:, 0:1]) / 0.25, 0, 1)  # the blue of the sky: a touch deeper
    c = np.clip(c - b * np.array([0.02, 0.01, -0.01], np.float32), 0, 1)
    c = _split(c, [0.0, 0.0, 0.015], [0.03, 0.015, -0.02])
    return _levels(_scurve(c, 0.3), 0.0, 0.99)


def gold_noir(c):
    r, g, b = c[:, 0], c[:, 1], c[:, 2]
    y = c @ LUMA
    # dark greens only: a belt or a fluorescent cast. Bright greens (foil, a logo) keep their colour.
    green = np.clip((g - np.maximum(r, b) * 1.08) / 0.12, 0, 1) * np.clip((0.55 - y) / 0.2, 0, 1)
    c = c * (1 - 0.75 * green[:, None]) + y[:, None] * 0.75 * green[:, None]
    c = _split(c, [-0.008, -0.006, 0.0], [0.05, 0.026, -0.035])
    c = _sat(c, 1.06)
    return _levels(_scurve(_scurve(c, 0.5), 0.35), -0.05, 0.99)


LOOKS = {"neutral": neutral, "mono-accent": mono_accent, "warm-natural": warm_natural, "pop": pop, "archive-film": archive_film,
         "teal-amber": teal_amber, "teal-orange": teal_orange, "golden-night": golden_night, "vivid": vivid, "gold-noir": gold_noir}
_CACHE: dict[str, np.ndarray] = {}


def table(name: str) -> np.ndarray:
    if name not in _CACHE:
        v = (np.arange(128, dtype=np.float32) * 2 + 1) / 255
        r, g, b = np.meshgrid(v, v, v, indexing="ij")
        c = np.stack([r.ravel(), g.ravel(), b.ravel()], 1)
        out = np.empty_like(c)
        for k in range(0, len(c), 1 << 18):
            out[k:k + (1 << 18)] = LOOKS[name](c[k:k + (1 << 18)])
        _CACHE[name] = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
    return _CACHE[name]


def apply(frame: np.ndarray, name: str) -> np.ndarray:
    t = table(name)
    f = frame >> 1
    idx = (f[..., 0].astype(np.int32) << 14) | (f[..., 1].astype(np.int32) << 7) | f[..., 2].astype(np.int32)
    return t[idx]


def vignette_mask(w: int, h: int, amount: float) -> np.ndarray:
    """uint16 multiplier (256 = 1.0), darkening the corners by `amount`."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2) / np.sqrt(2)
    m = 1 - amount * np.clip((d - 0.35) / 0.65, 0, 1) ** 1.6
    return (m * 256).astype(np.uint16)[..., None]


def grain_frames(w: int, h: int, amount: float, n: int = 8, seed: int = 5) -> list[np.ndarray]:
    """Signed grain (int16), a few frames to cycle through; 'amount' is the standard deviation in 0–1."""
    import cv2

    r = np.random.default_rng(seed)
    out = []
    for _ in range(n):
        g = r.standard_normal((h // 2, w // 2)).astype(np.float32) * amount * 255
        g = cv2.resize(g, (w, h), interpolation=cv2.INTER_LINEAR)
        out.append(g.astype(np.int16)[..., None])
    return out

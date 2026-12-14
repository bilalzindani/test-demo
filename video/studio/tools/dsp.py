#!/usr/bin/env python3
"""The mixer's tools: loudness (BS.1770), a true-peak limiter, and the player for the recorded sound effects in
assets/sfx. Nothing here makes a sound of its own: every effect is a recording (assets/sfx) and every bed is a
recorded track (assets/music) or the user's song.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import minimum_filter1d, uniform_filter1d

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
_LIB: dict[str, np.ndarray] = {}


def N(d: float) -> int:
    return int(round(d * SR))


def db(x: float) -> float:
    return 10 ** (x / 20)


def lufs(x):
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0)
    y = signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0)
    blk, hop = N(0.4), N(0.1)
    ms = np.array([np.sum(np.mean(y[i: i + blk] ** 2, axis=0)) for i in range(0, len(y) - blk + 1, hop)])
    lk = -0.691 + 10 * np.log10(ms + 1e-12)
    g = ms[lk > -70]
    if not len(g):
        return -70.0
    rel = -0.691 + 10 * np.log10(np.mean(g)) - 10
    return float(-0.691 + 10 * np.log10(np.mean(ms[(lk > -70) & (lk > rel)])))


def limiter(x, ceiling_db=-1.2, look=0.004, rel=0.09):
    c = db(ceiling_db)
    up = np.abs(signal.resample_poly(x, 4, 1, axis=0)).max(axis=1)
    pk = up[: len(x) * 4].reshape(-1, 4).max(axis=1)
    need = np.minimum(1.0, c / np.maximum(pk, 1e-9))
    L = N(look)
    g = minimum_filter1d(need, 2 * L + 1)
    g = uniform_filter1d(g, L + 1)
    g = np.minimum(g, need)
    a = 1 - np.exp(-1 / (rel * SR))
    out = np.empty_like(g)
    cur = 1.0
    for i in range(len(g)):  # instant attack (already look-ahead smoothed), exponential release
        cur = min(g[i], cur + (1 - cur) * a)
        out[i] = cur
    return x * out[:, None], float(20 * np.log10(out.min()))


def lib_sample(key: str) -> np.ndarray:
    if key not in _LIB:
        y, sr = sf.read(ROOT / "assets/sfx" / f"{key}.wav", always_2d=True)
        assert sr == SR, key
        _LIB[key] = y if y.shape[1] == 2 else y[:, 0]
    return _LIB[key].copy()


def repitch(y: np.ndarray, st: float) -> np.ndarray:
    """Varispeed pitch shift (like a sampler): +st semitones plays faster."""
    if not st:
        return y
    from fractions import Fraction
    fr = Fraction(2 ** (-st / 12)).limit_denominator(240)
    return signal.resample_poly(y, fr.numerator, fr.denominator, axis=0)


def loudest_at(y: np.ndarray) -> float:
    m = y if y.ndim == 1 else y.mean(axis=1)
    w = N(0.02)
    e = np.convolve(m ** 2, np.ones(w) / w, "same")
    return float(np.argmax(e) / SR)


def cap(y: np.ndarray, d: float | None, fade: float = 0.12) -> np.ndarray:
    if d is None or len(y) <= N(d):
        return y
    y = y[: N(d)].copy()
    n = N(min(fade, d / 3))
    ramp = np.linspace(1, 0, n)
    y[-n:] *= ramp[:, None] if y.ndim == 2 else ramp
    return y


def library_cue(name: str, e: dict, spec: dict, seed: int) -> tuple[np.ndarray, float]:
    """Return (audio, start time) for one events.json cue."""
    t, dur = e["t"], e.get("dur", 0.5)
    y = lib_sample(spec["sample"])
    if spec.get("pitch"):
        y = repitch(y, e.get("pitch", 0))
    align = spec.get("align", "onset")
    if align == "roll":  # a counter / sweep: the same tick, re-triggered
        r = np.random.default_rng(seed)
        rate = 23.0 if dur > 0.8 else 30.0
        out = np.zeros(N(dur + 0.1) + len(y))
        k = 0.0
        while k < dur:
            x = repitch(y, 4 * k / dur + r.uniform(-0.3, 0.3))
            g = r.uniform(0.6, 1.0) * min(1, (k + 0.05) / 0.1) * min(1, (dur - k) / 0.2 + 0.2)
            i = N(k)
            out[i: i + len(x)] += (x if x.ndim == 1 else x.mean(axis=1)) * g
            k += 1 / rate
        return out, t
    if align == "segment":  # a slice of a longer take (typing)
        a = N(spec.get("from", 0.0))
        y = y[a: a + N(dur + 0.05)].copy()
        n = N(0.02)
        ramp = np.linspace(0, 1, n)
        y[:n] *= ramp[:, None] if y.ndim == 2 else ramp
        return cap(y, dur + 0.05, 0.05), t
    y = cap(y, spec.get("max"))
    if spec.get("layer"):
        z = cap(lib_sample(spec["layer"]), spec.get("max")) * db(spec.get("layer_gain", -6))
        if z.ndim == 1 and y.ndim == 2:
            z = np.stack([z, z], axis=1)
        if y.ndim == 1 and z.ndim == 2:
            y = np.stack([y, y], axis=1)
        n = max(len(y), len(z))
        y = np.pad(y, ((0, n - len(y)),) + ((0, 0),) * (y.ndim - 1)) + np.pad(z, ((0, n - len(z)),) + ((0, 0),) * (z.ndim - 1))
    if align == "peak":
        return y, t + spec.get("lead", 0.1) - loudest_at(y)
    if align == "end":  # risers: the climax lands exactly on t + dur, then cut for the hit
        pk = loudest_at(y)
        y = y[: N(pk + 0.03)].copy()
        n = N(0.025)
        ramp = np.linspace(1, 0, n)
        y[-n:] *= ramp[:, None] if y.ndim == 2 else ramp
        start = t + dur - pk
        if start < t:  # longer than the cue: fade it in from the cue time
            k = N(t - start + 0.25)
            fin = np.clip(np.arange(len(y)) / max(1, k), 0, 1) ** 2
            y *= fin[:, None] if y.ndim == 2 else fin
        return y, start
    return y, t

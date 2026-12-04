#!/usr/bin/env python3
"""Penny soundtrack: an original music bed and every SFX, synthesized here, mixed under the VO.

Reads  src/data/events.json  (the same named moments the scenes animate to)
       public/audio/vo.wav   (built by tools/build_vo.py)
Writes public/audio/mix.wav     (v1: SFX synthesized here)
       public/audio/mix_v2.wav  (v2, --sfx library: SFX are CC0 library recordings from assets/sfx)
       public/audio/mix_v3.wav  (v3, --cut v3: library SFX, the v2 timeline with the two bars from
                                src/data/v3.json inserted, VO from public/audio/vo_v3.wav)
       48 kHz stereo, about -14 LUFS, -1.2 dBTP

    python3 tools/build_audio.py [--sfx synth|library] [--cut v3] [--stems DIR]

Music: 120 BPM in F major. Bar lines fall on 0.5 + 2k seconds, so both drops (4.5, 24.5),
the breakdown (22.5), the muffled "weeks" bar (34.5) and the logo hit (40.5) land on the grid
the VO phrases were placed on.
"""
from __future__ import annotations

import argparse
import json
import zlib
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import maximum_filter1d, minimum_filter1d, uniform_filter1d

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
BEAT = 0.5  # 120 BPM
STEP = BEAT / 4
GRID0 = 0.5


# ───────────────────────────── basics ─────────────────────────────

def N(d: float) -> int:
    return int(round(d * SR))


def tt(d: float) -> np.ndarray:
    return np.arange(N(d)) / SR


def db(x: float) -> float:
    return 10 ** (x / 20)


def mtof(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def noise(d: float, seed: int = 0) -> np.ndarray:
    return np.random.default_rng(seed).standard_normal(N(d))


def pink(d: float, seed: int = 0) -> np.ndarray:
    n = N(d)
    w = np.fft.rfft(np.random.default_rng(seed).standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = f[1]
    y = np.fft.irfft(w / np.sqrt(f), n)
    return y / (np.max(np.abs(y)) + 1e-9)


def perc(t: np.ndarray, a: float, d: float) -> np.ndarray:
    """Linear attack over `a`, then exponential decay with time-constant `d`."""
    return np.where(t < a, t / a, np.exp(-(t - a) / d))


def fade_tail(y: np.ndarray, d: float = 0.02) -> np.ndarray:
    n = min(len(y), N(d))
    if n:
        y[-n:] *= np.linspace(1, 0, n)[:, None] if y.ndim == 2 else np.linspace(1, 0, n)
    return y


def _sos(kind: str, f, order: int = 2):
    if isinstance(f, (list, tuple)):
        f = [max(10, f[0]), min(f[1], SR * 0.45)]
    else:
        f = min(max(10, f), SR * 0.45)
    return signal.butter(order, f, btype=kind, fs=SR, output="sos")


def lp(x, f, o=2):
    return signal.sosfilt(_sos("lowpass", f, o), x, axis=0)


def hp(x, f, o=2):
    return signal.sosfilt(_sos("highpass", f, o), x, axis=0)


def bp(x, lo, hi, o=2):
    return signal.sosfilt(_sos("bandpass", [lo, hi], o), x, axis=0)


def auto(points):
    """[(t, Hz), ...] → f(times) interpolating log-frequency (filter automation)."""
    ts = np.array([p[0] for p in points], float)
    vs = np.log(np.array([p[1] for p in points], float))
    return lambda x: np.exp(np.interp(x, ts, vs))


NPS, HOP = 1024, 256


def tv_filter(x: np.ndarray, fc, kind: str = "lp", bw: float = 0.7, slope: float = 2.0) -> np.ndarray:
    """Time-varying filter in the STFT domain. `fc` maps frame times (s) → Hz."""
    if x.ndim == 2:
        return np.stack([tv_filter(x[:, c], fc, kind, bw, slope) for c in range(x.shape[1])], axis=1)
    f, fr, X = signal.stft(x, SR, nperseg=NPS, noverlap=NPS - HOP)
    F = np.maximum(f[:, None], 1.0)
    FC = np.maximum(fc(fr), 20.0)[None, :]
    if kind == "lp":
        M = 1 / np.sqrt(1 + (F / FC) ** (2 * slope))
    elif kind == "hp":
        M = 1 / np.sqrt(1 + (FC / F) ** (2 * slope))
    else:
        M = np.exp(-0.5 * (np.log2(F / FC) / bw) ** 2)
    _, y = signal.istft(X * M, SR, nperseg=NPS, noverlap=NPS - HOP)
    out = np.zeros(len(x))
    out[: min(len(x), len(y))] = y[: len(x)]
    return out


_WT: dict[int, np.ndarray] = {}


def osc_saw(phase_cycles: np.ndarray, nh: int) -> np.ndarray:
    """Band-limited saw from a wavetable (nh harmonics)."""
    nh = max(1, int(nh))
    if nh not in _WT:
        ph = np.arange(4096) / 4096
        w = sum(((-1) ** (k + 1)) * np.sin(2 * np.pi * k * ph) / k for k in range(1, nh + 1))
        _WT[nh] = w * (2 / np.pi)
    w = _WT[nh]
    idx = (phase_cycles % 1.0) * 4096
    i0 = idx.astype(np.int64)
    fr = idx - i0
    return w[i0 % 4096] * (1 - fr) + w[(i0 + 1) % 4096] * fr


def pan_stereo(x: np.ndarray, pan: float) -> np.ndarray:
    th = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    gl, gr = np.sqrt(2) * np.cos(th), np.sqrt(2) * np.sin(th)
    if x.ndim == 1:
        return np.stack([x * gl, x * gr], axis=1)
    return np.stack([x[:, 0] * min(1.0, gl), x[:, 1] * min(1.0, gr)], axis=1)


def moving_pan(x: np.ndarray, p0: float, p1: float) -> np.ndarray:
    th = (np.clip(np.linspace(p0, p1, len(x)), -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.sqrt(2) * np.cos(th), x * np.sqrt(2) * np.sin(th)], axis=1)


class Bus:
    def __init__(self, dur: float):
        self.y = np.zeros((N(dur), 2))
        self.send = np.zeros((N(dur), 2))

    def add(self, x: np.ndarray, t: float, gain_db: float = 0.0, pan: float = 0.0, send: float = 0.0):
        x = pan_stereo(x, pan) * db(gain_db)
        i = N(t)
        if i < 0:
            x, i = x[-i:], 0
        j = min(i + len(x), len(self.y))
        if j <= i:
            return
        self.y[i:j] += x[: j - i]
        if send:
            self.send[i:j] += x[: j - i] * send


# ───────────────────────────── instruments ─────────────────────────────

def fm_bell(f, d=1.4, ratio=2.0, index=1.4, idecay=0.22, decay=0.55):
    t = tt(d)
    I = index * np.exp(-t / idecay)
    y = np.sin(2 * np.pi * f * t + I * np.sin(2 * np.pi * f * ratio * t))
    y += 0.12 * np.sin(2 * np.pi * f * 4.07 * t) * np.exp(-t / 0.04)
    env = np.minimum(t / 0.0015, 1) * np.exp(-t / decay)
    return fade_tail(y * env, 0.05)


def pluck(f, d=0.45, bright=1.0):
    t = tt(d + 0.5)
    y = np.zeros_like(t)
    for k in range(1, 10):
        if k * f > 15000:
            break
        y += k ** -1.15 * np.exp(-t * (2.0 + 2.6 * k / bright)) * np.sin(2 * np.pi * k * f * t + 0.3 * k)
    env = np.minimum(t / 0.002, 1) * np.exp(-t / 0.6)
    env *= np.where(t > d, np.exp(-(t - d) / 0.07), 1)
    return fade_tail(y * env)


def pad_note(f, d, att=0.35, rel=0.8, seed=0):
    r = np.random.default_rng(seed)
    t = tt(d + rel)
    env = 0.5 - 0.5 * np.cos(np.pi * np.minimum(t / att, 1))
    env *= np.where(t > d, np.exp(-(t - d) / (rel / 4.5)), 1)
    nh = min(40, int(13000 / f))
    out = np.zeros((len(t), 2))
    for c, cents in enumerate([(-12, 4), (12, -4)]):
        for dc in cents:
            out[:, c] += osc_saw(f * 2 ** (dc / 1200) * t + r.random(), nh)
    out[:, 0] += 0.5 * np.sin(2 * np.pi * f * t)
    out[:, 1] += 0.5 * np.sin(2 * np.pi * f * t + 1.0)
    return fade_tail(out * env[:, None] * 0.25, 0.05)


def bass_note(f, d):
    t = tt(d + 0.06)
    ph = f * t
    y = 0.9 * np.sin(2 * np.pi * ph) + 0.4 * osc_saw(ph, min(16, int(5000 / f)))
    y = lp(y, 720)
    env = np.minimum(t / 0.004, 1) * (0.72 + 0.28 * np.exp(-t / 0.12))
    env *= np.clip((d + 0.06 - t) / 0.06, 0, 1)
    return np.tanh(1.7 * y * env) / np.tanh(1.7)


def kick():
    t = tt(0.5)
    f = 47 + 125 * np.exp(-t / 0.028)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.24) * np.minimum(t / 0.0008, 1)
    y += 0.22 * hp(noise(0.5, 1), 2500) * np.exp(-t / 0.004)
    return np.tanh(1.4 * y)


def clap():
    t = tt(0.45)
    env = np.zeros_like(t)
    for o in (0, 0.010, 0.021, 0.030):
        s = t - o
        env += np.where(s >= 0, np.exp(-np.maximum(s, 0) / 0.0055), 0)
    env += np.where(t > 0.03, np.exp(-(t - 0.03) / 0.10), 0) * 0.55
    return bp(noise(0.45, 2), 850, 5200) * env


def hat(open_=False, seed=3):
    d = 0.55 if open_ else 0.12
    t = tt(d)
    return hp(noise(d, seed), 7200, 4) * np.exp(-t / (0.17 if open_ else 0.022))


def shaker(seed=4):
    t = tt(0.12)
    return bp(noise(0.12, seed), 4500, 12000) * np.minimum(t / 0.012, 1) * np.exp(-t / 0.032)


def snare(seed=5):
    t = tt(0.3)
    return bp(noise(0.3, seed), 1200, 7500) * np.exp(-t / 0.075) + 0.5 * np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.035)


def crash(d=2.6, seed=6):
    t = tt(d)
    out = np.stack([hp(noise(d, seed + c), 3200) for c in range(2)], axis=1)
    out = lp(out, 13000)
    return fade_tail(out * (np.exp(-t / 0.7) * np.minimum(t / 0.002, 1))[:, None], 0.2)


def reverse_cymbal(d, seed=7):
    t = tt(d)
    out = np.stack([hp(noise(d, seed + c), 2500) for c in range(2)], axis=1)
    out = tv_filter(out, lambda x: 1500 * (9.0 ** (x / d)), "lp")
    return fade_tail(out * ((t / d) ** 2.6)[:, None], 0.012)


def clock_tick(f):
    t = tt(0.08)
    return np.sin(2 * np.pi * f * t) * perc(t, 0.0006, 0.012) + 0.3 * bp(noise(0.08, int(f)), 2000, 8000) * perc(t, 0.0003, 0.003)


# ───────────────────────────── SFX library ─────────────────────────────
# Each returns mono or stereo; the dispatcher peak-normalises, then applies the event's gain.

def k_(e):
    return 2 ** (e.get("pitch", 0) / 12)


def sfx_notif(e, seed):
    f1 = 1318.5 * k_(e)

    def tone(f):
        t = tt(0.4)
        y = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t) * np.exp(-t / 0.05) + 0.12 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t / 0.03)
        return y * perc(t, 0.002, 0.10)

    y = np.zeros(N(0.5))
    a = tone(f1)
    y[: len(a)] += a
    i = N(0.068)
    b = tone(f1 * 1.335)
    y[i: i + len(b)] += 0.85 * b[: len(y) - i]
    return y


def sfx_thud(e, seed):
    t = tt(0.7)
    f = 42 + 80 * np.exp(-t / 0.05)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * perc(t, 0.002, 0.17)
    knock = lp(noise(0.7, seed), 1600) * perc(t, 0.001, 0.02) * 0.6
    stack = bp(noise(0.7, seed + 1), 300, 2200) * perc(t, 0.001, 0.06) * 0.35
    return np.tanh(1.5 * (body + knock + stack))


def _whoosh(dur, seed, f0, f1, f2, bw, rise_pow=2.0, p0=-0.5, p1=0.5):
    d = dur + 0.3
    t = tt(d)
    peak = dur * 0.45
    amp = np.where(t < peak, (t / peak) ** rise_pow, np.exp(-(t - peak) / (dur * 0.32)))
    src = pink(d, seed) + 0.25 * noise(d, seed + 9) / 3
    fc = auto([(0, f0), (peak, f1), (d, f2)])
    y = tv_filter(src, fc, "bp", bw=bw) * amp
    air = tv_filter(noise(d, seed + 3), auto([(0, f1 * 1.5), (peak, f1 * 3), (d, f1)]), "bp", bw=0.6) * amp * 0.12
    return moving_pan(y + air, p0, p1)


def sfx_whoosh(e, seed):
    return _whoosh(e.get("dur", 0.5), seed, 260, 2600, 700, 0.95)


def sfx_whooshSoft(e, seed):
    return _whoosh(e.get("dur", 0.5), seed, 160, 1200, 380, 1.1, rise_pow=1.4, p0=-0.25, p1=0.25)


def sfx_swish(e, seed):
    return _whoosh(0.26, seed, 900, 5200, 2200, 0.7, rise_pow=1.6, p0=0.35, p1=-0.35)


def sfx_sparkle(e, seed):
    r = np.random.default_rng(seed)
    notes = [89, 91, 93, 96, 98, 101, 103]
    out = np.zeros((N(1.6), 2))
    times = np.sort(r.uniform(0, 0.42, 7))
    for i, t0 in enumerate(times):
        m = notes[min(len(notes) - 1, i + r.integers(0, 2))]
        b = fm_bell(mtof(m), 1.1, ratio=3.0, index=0.9, idecay=0.08, decay=0.32) * (1 - i * 0.08)
        b = pan_stereo(b, r.uniform(-0.7, 0.7))
        j = N(t0)
        out[j: j + len(b)] += b[: len(out) - j]
    t = tt(1.6)
    sh = np.stack([hp(noise(1.6, seed + 20), 7500), hp(noise(1.6, seed + 21), 7500)], axis=1)
    sh *= (np.where(t < 0.18, t / 0.18, np.exp(-(t - 0.18) / 0.25)) * 0.12)[:, None]
    return out + sh


def sfx_riser(e, seed):
    d = e.get("dur", 2.0)
    t = tt(d)
    x = t / d
    nz = np.stack([tv_filter(noise(d, seed + c), lambda s: 240 * 30 ** ((s / d) ** 1.25), "bp", bw=0.75) for c in range(2)], axis=1)
    nz *= (x ** 2.4)[:, None]
    rate = 3 + 15 * x ** 2
    trem = 0.7 + 0.3 * np.sin(2 * np.pi * np.cumsum(rate) / SR)
    tone = np.zeros((len(t), 2))
    for m in (48, 55, 60):
        f = mtof(m) * 2 ** x  # one octave up
        for c, dc in enumerate((-8, 8)):
            tone[:, c] += osc_saw(np.cumsum(f * 2 ** (dc / 1200)) / SR, 20)
    tone = tv_filter(tone, lambda s: 300 * 25 ** (s / d), "lp") * (x ** 2.0 * trem)[:, None] * 0.35
    y = nz + tone
    n = N(0.03)
    y[-n:] *= np.linspace(1, 0, n)[:, None]
    return y


def sfx_impact(e, seed):
    d = 2.4
    t = tt(d)
    f = 36 + 85 * np.exp(-t / 0.055)
    sub = np.tanh(1.8 * np.sin(2 * np.pi * np.cumsum(f) / SR) * perc(t, 0.002, 0.34))
    punch = lp(noise(d, seed), 1300) * perc(t, 0.001, 0.05)
    crack = bp(noise(d, seed + 1), 1500, 7000) * perc(t, 0.0005, 0.025) * 0.55
    mono = sub + 0.8 * punch + crack
    air = np.stack([hp(noise(d, seed + 2 + c), 4000) for c in range(2)], axis=1) * (perc(t, 0.002, 0.6) * 0.16)[:, None]
    return np.stack([mono, mono], axis=1) + air


def sfx_boom(e, seed):
    d = 4.5
    t = tt(d)
    f = 30 + 62 * np.exp(-t / 0.08)
    sub = np.tanh(2.0 * np.sin(2 * np.pi * np.cumsum(f) / SR) * perc(t, 0.003, 1.1))
    whomp = lp(noise(d, seed), 600) * perc(t, 0.004, 0.25) * 0.8
    crack = bp(noise(d, seed + 1), 1200, 6000) * perc(t, 0.0005, 0.03) * 0.5
    mono = sub + whomp + crack
    out = np.stack([mono, mono], axis=1)
    for i, m in enumerate((77, 81, 84, 91, 96)):
        b = fm_bell(mtof(m), d, ratio=2.0, index=0.8, idecay=0.3, decay=1.6) * 0.16
        out += pan_stereo(b, (-0.5, 0.5, -0.2, 0.3, 0)[i])
    air = np.stack([hp(noise(d, seed + 4 + c), 5000) for c in range(2)], axis=1) * (perc(t, 0.002, 1.0) * 0.12)[:, None]
    return out + air


def sfx_bloop(e, seed):
    t = tt(0.4)
    f = k_(e) * 290 * (2.7 ** np.minimum(t / 0.085, 1))
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * perc(t, 0.003, 0.09) + 0.22 * np.sin(2 * ph) * perc(t, 0.002, 0.035)


def sfx_pop(e, seed):
    t = tt(0.2)
    f = k_(e) * 520 * (2.8 ** np.minimum(t / 0.028, 1))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * perc(t, 0.001, 0.034)
    y += 0.35 * hp(noise(0.2, seed), 4000) * perc(t, 0.0003, 0.0025)
    return y


def sfx_click(e, seed):
    t = tt(0.14)

    def c(f, s, g):
        return g * (bp(noise(0.14, s), 2500, 9500) * perc(t, 0.0002, 0.0024)
                    + 0.55 * np.sin(2 * np.pi * f * t) * perc(t, 0.0002, 0.005)
                    + 0.7 * np.sin(2 * np.pi * 165 * t) * perc(t, 0.0005, 0.011))

    y = c(3300, seed, 1.0)
    j = N(0.052)
    y[j:] += c(2800, seed + 1, 0.42)[: len(y) - j]
    return y


def sfx_tick(e, seed):
    f = 1396.9 * k_(e)  # F6
    t = tt(0.16)
    return (np.sin(2 * np.pi * f * t) * perc(t, 0.0008, 0.035)
            + 0.3 * np.sin(2 * np.pi * 2.76 * f * t) * perc(t, 0.0005, 0.010)
            + 0.15 * hp(noise(0.16, seed), 5000) * perc(t, 0.0002, 0.002))


def sfx_chime(e, seed):
    k = k_(e)
    out = np.zeros((N(2.0), 2))
    for i, (m, p, g) in enumerate([(77, -0.35, 1.0), (81, 0.0, 0.9), (84, 0.35, 0.85), (96, 0.1, 0.25)]):
        b = pan_stereo(fm_bell(mtof(m) * k, 1.8, ratio=3.5, index=1.0, idecay=0.12, decay=0.55) * g, p)
        j = N(i * 0.055)
        out[j: j + len(b)] += b[: len(out) - j]
    return out


def sfx_ding(e, seed):
    return fm_bell(1396.9 * k_(e), 1.5, ratio=2.0, index=1.1, idecay=0.1, decay=0.45)


def sfx_shutter(e, seed):
    t = tt(0.32)
    y = bp(noise(0.32, seed), 2000, 9000) * perc(t, 0.0002, 0.004) + 0.4 * np.sin(2 * np.pi * 2400 * t) * perc(t, 0.0002, 0.006)
    gate = ((t > 0.008) & (t < 0.06)).astype(float) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 150 * t)))
    y += 0.35 * bp(noise(0.32, seed + 1), 800, 3000) * gate * np.exp(-t / 0.05)
    j = N(0.075)
    s = t[: len(t) - j]
    y[j:] += 1.1 * (bp(noise(0.32, seed + 2), 1800, 8000)[: len(s)] * perc(s, 0.0002, 0.005) + 0.6 * np.sin(2 * np.pi * 120 * s) * perc(s, 0.001, 0.02))
    return y


def sfx_paper(e, seed):
    t = tt(0.4)
    grain = lp(np.abs(noise(0.4, seed + 1)), 70)
    grain /= grain.max() + 1e-9
    slide = bp(noise(0.4, seed), 1300, 7500) * (0.35 + grain) * np.where(t < 0.03, t / 0.03, np.exp(-(t - 0.03) / 0.09))
    s = np.maximum(t - 0.15, 0)
    tap = lp(noise(0.4, seed + 2), 2600) * np.where(t >= 0.15, perc(s, 0.001, 0.02), 0) * 0.6
    return slide + tap


def sfx_scan(e, seed):
    d = e.get("dur", 0.5)
    t = tt(d + 0.12)
    tone = np.sin(2 * np.pi * 2600 * t + 0.35 * np.sin(2 * np.pi * 7 * t)) * (0.6 + 0.4 * np.sin(2 * np.pi * 26 * t))
    sweep = tv_filter(noise(d + 0.12, seed), lambda s: 1400 * 4.5 ** np.minimum(s / d, 1), "bp", bw=0.45)
    env = np.minimum(t / 0.03, 1) * np.clip((d + 0.12 - t) / 0.12, 0, 1)
    return (0.3 * tone + sweep) * env


def sfx_shimmerWhoosh(e, seed):
    w = _whoosh(0.7, seed, 300, 3200, 900, 0.9)
    sp = sfx_sparkle(e, seed + 11)
    d = 1.4
    t = tt(d)
    peak = 0.32
    amp = np.where(t < peak, (t / peak) ** 1.5, np.exp(-(t - peak) / 0.35))
    sw = np.zeros(len(t))
    for m in (77, 81, 84, 89):
        f = mtof(m) * (1 + 0.03 * np.minimum(t / peak, 1))
        sw += np.sin(2 * np.pi * np.cumsum(f) / SR)
    sw *= amp * (0.8 + 0.2 * np.sin(2 * np.pi * 12 * t)) * 0.18
    out = np.zeros((max(len(w), len(sp), len(t)), 2))
    out[: len(w)] += 0.8 * w
    out[: len(sp)] += 0.55 * sp
    out[: len(t)] += pan_stereo(sw, 0)
    return out


def sfx_zip(e, seed):
    t = tt(0.24)
    nz = tv_filter(noise(0.24, seed), lambda s: 700 * 9 ** np.minimum(s / 0.16, 1), "bp", bw=0.5)
    tone = 0.25 * np.sin(2 * np.pi * np.cumsum(450 * 4.2 ** np.minimum(t / 0.15, 1)) / SR)
    env = np.where(t < 0.12, (t / 0.12) ** 1.5, np.exp(-(t - 0.12) / 0.04))
    return (nz + tone) * env


def sfx_tickRoll(e, seed):
    d = e.get("dur", 1.0)
    r = np.random.default_rng(seed)
    rate = 23.0 if d > 0.8 else 30.0
    out = np.zeros(N(d + 0.1))
    t0 = 0.0
    while t0 < d:
        x = t0 / d
        f = 2100 * 2 ** (0.35 * x + r.uniform(-0.05, 0.05))
        t = tt(0.05)
        tk = np.sin(2 * np.pi * f * t) * perc(t, 0.0005, 0.008) + 0.25 * hp(noise(0.05, seed + int(t0 * 100)), 4000) * perc(t, 0.0002, 0.0015)
        g = r.uniform(0.6, 1.0) * min(1, (t0 + 0.05) / 0.1) * min(1, (d - t0) / 0.2 + 0.2)
        j = N(t0)
        out[j: j + len(tk)] += tk[: len(out) - j] * g
        t0 += 1 / rate
    return out


def sfx_scratch(e, seed):
    t = tt(0.4)
    strokes = np.abs(np.sin(2 * np.pi * 9 * t)) ** 0.6 * (0.7 + 0.3 * lp(np.abs(noise(0.4, seed + 1)), 40) / 0.5)
    y = (bp(noise(0.4, seed), 1800, 6500) + 0.4 * bp(noise(0.4, seed + 2), 500, 1500)) * strokes
    return y * np.minimum(t / 0.01, 1) * np.clip((0.4 - t) / 0.12, 0, 1)


def sfx_drawUp(e, seed):
    d = e.get("dur", 0.9)
    t = tt(d + 0.25)
    f = 420 * 2.6 ** np.minimum(t / d, 1)
    y = np.zeros(len(t))
    for dc in (0, 7):
        ph = 2 * np.pi * np.cumsum(f * 2 ** (dc / 1200)) / SR
        y += np.sin(ph) + 0.25 * np.sin(2 * ph)
    y += 0.15 * bp(noise(d + 0.25, seed), 3000, 7000)
    env = np.minimum(t / 0.08, 1) * np.clip((d + 0.25 - t) / 0.25, 0, 1)
    return lp(y * env, 3200)


def sfx_typing(e, seed):
    d = e.get("dur", 1.0)
    r = np.random.default_rng(seed)
    out = np.zeros(N(d + 0.1))
    t0 = 0.0
    i = 0
    while t0 < d:
        t = tt(0.06)
        f = 240 + r.uniform(-40, 60)
        key = bp(noise(0.06, seed + i), 1500, 7000) * perc(t, 0.0003, 0.006) + 0.5 * np.sin(2 * np.pi * f * t) * perc(t, 0.0005, 0.010)
        j = N(t0)
        out[j: j + len(key)] += key[: len(out) - j] * r.uniform(0.55, 1.0)
        k2 = j + N(0.032)
        if k2 < len(out):
            rel = bp(noise(0.06, seed + 500 + i), 2000, 8000) * perc(t, 0.0002, 0.003) * 0.3
            out[k2: k2 + len(rel)] += rel[: len(out) - k2]
        t0 += r.uniform(0.06, 0.11)
        i += 1
    return out


def sfx_send(e, seed):
    t = tt(0.45)
    nz = tv_filter(noise(0.45, seed), lambda s: 500 * 12 ** np.minimum(s / 0.18, 1), "bp", bw=0.7)
    tone = 0.3 * np.sin(2 * np.pi * np.cumsum(520 * 3 ** np.minimum(t / 0.12, 1)) / SR) * perc(t, 0.005, 0.08)
    env = np.where(t < 0.12, (t / 0.12) ** 1.4, np.exp(-(t - 0.12) / 0.07))
    return moving_pan(nz * env + tone, -0.3, 0.4)


def sfx_deflate(e, seed):
    t = tt(0.75)
    f = 540 * 0.33 ** np.minimum(t / 0.58, 1) * (1 + 0.02 * np.sin(2 * np.pi * 6 * t))
    ph = np.cumsum(f) / SR
    y = osc_saw(ph, 6) * 0.6 + np.sin(2 * np.pi * ph)
    y = lp(y, 2200)
    y += 0.15 * bp(noise(0.75, seed), 400, 1500) * np.exp(-t / 0.3)
    return y * np.minimum(t / 0.02, 1) * np.clip((0.75 - t) / 0.2, 0, 1)


def sfx_lift(e, seed):
    d = e.get("dur", 0.3)
    t = tt(d + 0.15)
    x = np.minimum(t / d, 1)
    tone = np.sin(2 * np.pi * np.cumsum(330 * 3 ** x) / SR)
    nz = tv_filter(noise(d + 0.15, seed), lambda s: 600 * 8 ** np.minimum(s / d, 1), "bp", bw=0.6)
    env = np.where(t < d, (t / d) ** 2, np.exp(-(t - d) / 0.05))
    return (0.4 * tone + nz) * env


def sfx_twinkle(e, seed):
    out = np.zeros((N(1.8), 2))
    for i, (m, p) in enumerate([(84, -0.4), (89, -0.1), (91, 0.2), (96, 0.45)]):
        b = pan_stereo(fm_bell(mtof(m), 1.4, ratio=3.0, index=0.7, idecay=0.06, decay=0.4) * (1 - 0.1 * i), p)
        j = N(i * 0.075)
        out[j: j + len(b)] += b[: len(out) - j]
    return out


SFX = {name[4:]: fn for name, fn in globals().items() if name.startswith("sfx_")}
# where the sound starts relative to the event (whooshes lead into the motion)
OFFSET = {"whoosh": -0.08, "whooshSoft": -0.1, "swish": -0.06, "shimmerWhoosh": -0.12, "click": -0.008, "send": -0.04, "zip": -0.04}
SEND = {"notif": 0.18, "sparkle": 0.45, "chime": 0.4, "ding": 0.35, "twinkle": 0.45, "boom": 0.35, "impact": 0.22,
        "bloop": 0.2, "pop": 0.12, "whoosh": 0.15, "whooshSoft": 0.25, "shimmerWhoosh": 0.35, "riser": 0.15,
        "deflate": 0.2, "lift": 0.2, "drawUp": 0.2, "tick": 0.1, "send": 0.15}


# ───────────────────────────── music ─────────────────────────────

CH = {  # pad voicing, bass root (MIDI)
    "Dm": ([50, 53, 57, 64], 38),
    "Bbmaj9": ([53, 57, 60, 62], 34),
    "Csus4": ([53, 55, 60, 65], 36),
    "C": ([52, 55, 60, 64], 36),
    "Fadd9": ([53, 57, 60, 67], 41),
    "C/E": ([52, 55, 60, 67], 40),
    "Dm9": ([53, 57, 60, 64], 38),
    "Gm9": ([53, 57, 58, 62], 43),
}

CHORDS = [
    (2.45, 3.5, "Bbmaj9"), (3.5, 4.0, "Csus4"), (4.0, 4.44, "C"),
    (4.5, 6.5, "Fadd9"), (6.5, 8.5, "C/E"), (8.5, 10.5, "Dm9"), (10.5, 12.5, "Bbmaj9"),
    (12.5, 14.5, "Fadd9"), (14.5, 16.5, "C/E"), (16.5, 18.5, "Dm9"), (18.5, 20.5, "Bbmaj9"),
    (20.5, 22.5, "Fadd9"), (22.5, 23.5, "Gm9"), (23.5, 24.44, "Csus4"),
    (24.5, 26.5, "Fadd9"), (26.5, 28.5, "C/E"), (28.5, 30.5, "Dm9"), (30.5, 32.5, "Bbmaj9"),
    (32.5, 34.5, "Fadd9"), (34.5, 36.5, "Dm9"), (36.5, 38.5, "Bbmaj9"),
    (38.5, 39.5, "Gm9"), (39.5, 40.44, "Csus4"),
    (40.5, 42.5, "Fadd9"), (42.5, 44.5, "Bbmaj9"), (44.5, 45.0, "Fadd9"),
]

GROOVE = [(4.5, 22.5, "A"), (24.5, 38.5, "B"), (40.5, 44.5, "F")]
ARP = [[(0, 0), (3, 1), (6, 2), (8, 3), (10, 2), (12, 1), (14, 2)],
       [(0, 3), (3, 2), (6, 1), (8, 0), (11, 1), (13, 2), (14, 3)]]
BASS = [(0, 1.5, 0, 0.55), (2, 1.7, 0, 1.0), (6, 1.7, 0, 1.0), (8, 1.5, 0, 0.55), (10, 1.7, 0, 1.0), (13, 1.0, 1, 0.6), (14, 1.7, 0, 1.0)]
LEAD = {
    "Fadd9": [(0, 81, 3), (4, 84, 2), (6, 81, 2), (8, 79, 5), (14, 77, 2)],
    "C/E": [(0, 79, 3), (4, 76, 2), (6, 79, 2), (8, 84, 6)],
    "Dm9": [(0, 81, 3), (4, 77, 2), (6, 81, 2), (8, 86, 4), (12, 84, 2), (14, 81, 2)],
    "Bbmaj9": [(0, 77, 3), (4, 81, 2), (6, 84, 2), (8, 86, 8)],
}


def in_groove(t):
    for a, b, g in GROOVE:
        if a - 1e-6 <= t < b - 1e-6:
            return g
    return None


def build_music(dur):
    pads, keys, low, drums = Bus(dur), Bus(dur), Bus(dur), Bus(dur)
    kicks = []
    K, CL, HC, HO, SH, SN = kick(), clap(), hat(False), hat(True), shaker(), snare()

    # intro (0 → 2.3): the "mess" — ticking clock, nervous low pulse, uneasy cluster
    for i in range(int(2.25 / 0.25) + 1):
        tk = i * 0.25
        g = -22 + 6 * tk / 2.25
        drums.add(clock_tick(2100 if i % 2 == 0 else 1550), tk, g, 0.25 if i % 2 else -0.25)
        n = bass_note(mtof(38), 0.16)
        low.add(lp(n, 380), tk, -9 + 4 * tk / 2.25)
    intro = sum(pad_note(mtof(m), 2.25, att=0.5, rel=0.15, seed=m) for m in CH["Dm"][0])
    ti = tt(len(intro) / SR)
    intro *= (0.7 + 0.3 * np.sin(2 * np.pi * 8 * ti))[:, None] * np.minimum(1, ti / 2.25 + 0.4)[:, None]
    pads.add(lp(intro, 1300), 0.0, -4, send=0.2)

    # chords
    for ci, (a, b, name) in enumerate(CHORDS):
        notes, root = CH[name]
        last = b >= dur - 0.01
        rel = 1.6 if last else 0.6
        att = 0.6 if a in (2.45, 22.5, 38.5) else 0.08
        for m in notes:
            pads.add(pad_note(mtof(m), b - a + 0.04, att=att, rel=rel, seed=ci * 10 + m), a, -1, send=0.35)
        g = in_groove(a)
        if g:
            for s, ln, octv, vel in BASS:
                t0 = a + s * STEP
                if t0 < b - 1e-6:
                    low.add(bass_note(mtof(root + 12 * octv), ln * STEP), t0, -1 + 20 * np.log10(vel))
            for bar in range(int(round((b - a) / 2.0))):
                pat = ARP[(ci + bar) % 2]
                arp = sorted(notes)
                for s, ni in pat:
                    t0 = a + bar * 2.0 + s * STEP
                    keys.add(pluck(mtof(arp[ni] + 12), 0.2, bright=0.9), t0, -6 + (0 if s % 4 == 0 else -2.5), pan=(-0.28 if s % 3 else 0.28), send=0.3)
            if g == "B" and name in LEAD and not (34.5 <= a < 36.5):
                for s, m, ln in LEAD[name]:
                    keys.add(fm_bell(mtof(m), ln * STEP + 0.6, ratio=2.0, index=1.0, idecay=0.15, decay=0.45), a + s * STEP, -15, pan=0.18, send=0.45)
        elif a in (38.5, 39.5):  # evenings: dreamy bell arpeggio + held bass
            arp = sorted(notes)
            for s in range(0, 8, 2):
                keys.add(fm_bell(mtof(arp[s // 2 % 4] + 24), 1.2, ratio=3.0, index=0.6, idecay=0.08, decay=0.5), a + s * STEP, -15, pan=(-0.3 if s % 4 else 0.3), send=0.55)
            low.add(lp(bass_note(mtof(root), b - a), 300), a, -5)
    # effortless: rising pluck pickup into the first drop
    for i, m in enumerate([60, 65, 67, 72, 77, 79, 84]):
        keys.add(pluck(mtof(m), 0.15, bright=1.2), 3.62 + i * 0.125, -16 + i * 1.3, pan=(-0.3 if i % 2 else 0.3), send=0.4)

    # drums
    t = 0.0
    while t < dur - 1e-6:
        g = in_groove(t)
        if g:
            beat = int(round((t - GRID0) / BEAT)) % 4
            fin = g == "F"
            kicks.append(t)
            drums.add(K, t, -2 - (2 if fin else 0))
            if beat in (1, 3):
                drums.add(CL, t, -9 - (2 if fin else 0), send=0.18)
            drums.add(HC, t + 2 * STEP, -15, pan=0.2)
            if g == "B":
                for s in (1, 3):
                    drums.add(HC, t + s * STEP, -23, pan=-0.25)
                if beat == 3:
                    drums.add(HO, t + 2 * STEP, -19, pan=0.15)
            if (g == "A" and t >= 12.5) or g == "B":
                for s in range(4):
                    drums.add(SH, t + s * STEP, -24 + (2 if s == 2 else 0), pan=-0.35)
        t = round(t + BEAT, 6)
    # breakdown snare roll into drop 2
    t = 23.5
    while t < 24.42:
        x = (t - 23.5) / 0.92
        drums.add(SN, t, -24 + 15 * x, send=0.15)
        t += STEP if t < 24.0 else STEP / 2
    for at, g in ((4.5, -8), (24.5, -8), (36.5, -11), (40.5, -9)):
        drums.add(crash(), at, g, send=0.2)
    for end, d, g in ((4.47, 1.3, -14), (24.47, 1.3, -14), (36.47, 0.6, -16), (40.47, 1.1, -14)):
        drums.add(reverse_cymbal(d), end - d, g, send=0.2)
    # final note
    for m in (65, 72, 77, 81):
        keys.add(fm_bell(mtof(m), 2.0, ratio=2.0, index=0.9, idecay=0.2, decay=0.8), 44.5, -12, send=0.5)

    # filter automation
    pad_y = tv_filter(pads.y, auto([(0, 1300), (2.4, 1300), (2.45, 600), (4.4, 4200), (4.5, 2300), (22.4, 2300),
                                    (22.5, 700), (24.4, 3600), (24.5, 3000), (38.4, 3000), (38.5, 2200), (40.4, 3200), (40.5, 3200), (45, 2400)]))
    keys_y = tv_filter(keys.y, auto([(0, 9000), (22.45, 9000), (22.5, 1100), (24.4, 6000), (24.5, 11000), (45, 11000)]))
    low_y = low.y

    # sidechain: pads/bass/keys breathe with the kick
    def sidechain(depth, rel):
        g = np.ones(N(dur))
        s = tt(rel)
        shape = 1 - depth * np.where(s < 0.006, s / 0.006, 0.5 + 0.5 * np.cos(np.pi * np.clip((s - 0.006) / (rel - 0.006), 0, 1)))
        for k in kicks:
            i = N(k)
            j = min(i + len(shape), len(g))
            g[i:j] = np.minimum(g[i:j], shape[: j - i])
        return g[:, None]

    music = pad_y * sidechain(0.45, 0.3) + keys_y * sidechain(0.25, 0.22) + low_y * sidechain(0.7, 0.24) + drums.y
    send = (pads.send * sidechain(0.45, 0.3) + keys.send + drums.send)
    # "Stop closing your books in weeks": the bed sinks behind a wall, then lifts open for "Start"
    muffle = auto([(0, 60000), (34.42, 60000), (34.56, 420), (36.15, 420), (36.3, 1400), (36.47, 60000), (dur, 60000)])
    music = tv_filter(music, muffle, "lp", slope=2.5)
    send = tv_filter(send, muffle, "lp", slope=2.5)
    music[N(34.5): N(36.4)] *= db(-2.5)

    # silence for punch right before each drop
    for a, b in ((2.28, 2.45), (4.44, 4.5), (24.44, 24.5), (40.44, 40.5)):
        i, j = N(a), N(b)
        ramp = np.linspace(1, 0, min(N(0.03), j - i))
        music[i: i + len(ramp)] *= ramp[:, None]
        music[i + len(ramp): j] = 0
        send[i:j] *= 0
    return music, send


# ───────────────────────────── reverb, loudness, limiting ─────────────────────────────

def make_ir(rt60=2.0, length=2.8, seed=31, predelay=0.02):
    t = tt(length)
    out = np.zeros((len(t), 2))
    for c in range(2):
        w = np.random.default_rng(seed + c).standard_normal(len(t))
        ir = lp(w, 3800) * 10 ** (-3 * t / rt60) + hp(w, 3800) * 10 ** (-3 * t / (rt60 * 0.4)) * 0.5
        ir *= np.minimum(1, t / 0.008)
        pd = N(predelay) + c * N(0.004)
        out[pd:, c] = ir[: len(t) - pd]
    return out / np.sqrt(np.sum(out ** 2) / 2)


def reverb(send):
    ir = make_ir()
    s = hp(send, 220)
    return np.stack([signal.fftconvolve(s[:, c], ir[:, c])[: len(s)] for c in range(2)], axis=1)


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


def max_momentary(x):
    """Loudest 400 ms window (LUFS) of a short sound."""
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = np.pad(x, ((0, max(0, N(0.4) + 1 - len(x))), (0, 0)))
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0)
    y = signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0)
    p = np.cumsum(np.sum(y ** 2, axis=1))
    b = N(0.4)
    ms = (p[b:] - p[:-b]) / b
    return float(-0.691 + 10 * np.log10(np.max(ms) + 1e-12))


def true_peak(x):
    up = signal.resample_poly(x, 4, 1, axis=0)
    return float(np.max(np.abs(up)))


def smooth_gain(g, att, rel):
    """One-pole smoothing of a linear gain curve: fast toward reduction, slow back up."""
    a_att, a_rel = 1 - np.exp(-1 / (att * SR)), 1 - np.exp(-1 / (rel * SR))
    out = np.empty_like(g)
    cur = 1.0
    for i in range(len(g)):
        cur += (g[i] - cur) * (a_att if g[i] < cur else a_rel)
        out[i] = cur
    return out


def compress(x, thr_db=-24.0, ratio=3.0, knee=6.0, att=0.002, rel=0.08):
    """Gentle feed-forward compressor for the voice (mono)."""
    lvl = 10 * np.log10(np.maximum(lp(x ** 2, 160), 1e-12))
    over = lvl - thr_db
    gr = np.where(over <= -knee / 2, 0.0,
                  np.where(over >= knee / 2, over * (1 - 1 / ratio), (1 - 1 / ratio) * (over + knee / 2) ** 2 / (2 * knee)))
    return x * smooth_gain(db(-gr), att, rel)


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


# ───────────────────────────── library SFX (v2) ─────────────────────────────
# v2 plays real recordings from public CC0 libraries (assets/sfx, see sources.json) instead of the synths above.

_LIB: dict[str, np.ndarray] = {}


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


def library_sfx(events: dict, dur: float) -> Bus:
    cfg = json.loads((ROOT / "src/data/sfx_library.json").read_text())
    bus = Bus(dur)
    for name, e in events.items():
        kind = e.get("sfx")
        if not kind:
            continue
        spec = {**cfg["kinds"][kind], **cfg["events"].get(name, {})}
        x, start = library_cue(name, e, spec, zlib.crc32(name.encode()) % 100000)
        x = x * min(db(-11.0 - max_momentary(x)), 1 / (np.max(np.abs(x)) + 1e-9))
        bus.add(x, start, e.get("gain", 0) + spec.get("trim", 0), e.get("pan", 0), SEND.get(kind, 0.08) * 0.5)
    return bus


# ───────────────────────────── v3: inserted bars ─────────────────────────────
# v3 is the v2 timeline with two extra bars (src/data/v3.json). The music is built on the v2 timeline,
# then spliced: a "silence" insert leaves the bar empty, a "repeat" insert plays the bar before it again.

def v2_to_v3(t: float, inserts: list[dict]) -> float:
    return t + sum(i["len"] for i in inserts if t >= i["at"] - 1e-9)


def splice(x: np.ndarray, inserts: list[dict], xf: float = 0.012) -> np.ndarray:
    for ins in sorted(inserts, key=lambda i: -i["at"]):  # latest first, so earlier times stay valid
        a, n = N(ins["at"]), N(ins["len"])
        if ins.get("music") == "repeat":
            block = x[a - n: a].copy()
            k = N(xf)  # short crossfade where the bar starts over
            ramp = np.linspace(0, 1, k)[:, None]
            block[:k] = block[:k] * ramp + x[a: a + k] * (1 - ramp)
        else:
            block = np.zeros((n,) + x.shape[1:])
        x = np.concatenate([x[:a], block, x[a:]])
    return x


# ───────────────────────────── main ─────────────────────────────

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stems", type=Path)
    ap.add_argument("--sfx", choices=["synth", "library"], default="synth",
                    help="synth: v1 sound design synthesized here · library: v2, recordings from CC0 libraries")
    ap.add_argument("--cut", choices=["v3"], help="v3: the 49 s cut (implies --sfx library)")
    ap.add_argument("--out", type=Path, help="default public/audio/mix.wav (synth), mix_v2.wav (library) or mix_v3.wav (--cut v3)")
    args = ap.parse_args()
    v3 = json.loads((ROOT / "src/data/v3.json").read_text()) if args.cut == "v3" else None
    if v3:
        args.sfx = "library"

    v2_dur = float(json.loads((ROOT / "src/data/vo.json").read_text())["duration"])
    events = {k: v for k, v in json.loads((ROOT / "src/data/events.json").read_text()).items() if isinstance(v, dict)}
    fade_at = events["fadeOut"]["t"]
    if v3:
        dur = float(v3["duration"])
        events = {k: {**v, "t": round(v2_to_v3(v["t"], v3["inserts"]), 3)} for k, v in events.items()}
        events.update(v3["cues"])
        fade_at = events["fadeOut"]["t"]
    else:
        dur = v2_dur

    vo, sr = sf.read(ROOT / ("public/audio/vo_v3.wav" if v3 else "public/audio/vo.wav"), always_2d=False)
    assert sr == SR
    vo = np.pad(vo, (0, max(0, N(dur) - len(vo))))[: N(dur)]
    vo = vo * db(-16.5 - lufs(vo))
    vo = compress(vo)
    vo = vo * db(-16.5 - lufs(vo))
    vo = limiter(np.stack([vo, vo], axis=1), ceiling_db=-5.0, look=0.003, rel=0.05)[0][:, 0]
    vo = vo * db(-16.5 - lufs(vo))
    vo_st = np.stack([vo, vo], axis=1)

    # VO activity → ducking curve (looks ahead ~0.1 s, so the bed dips just before each phrase)
    env = signal.sosfilt(_sos("lowpass", 18), np.abs(vo))
    act = np.clip((20 * np.log10(np.maximum(env, 1e-9)) + 50) / 14, 0, 1)
    act = uniform_filter1d(maximum_filter1d(act, N(0.24)), N(0.14))[:, None]

    print("music…")
    music, music_send = build_music(v2_dur)
    if v3:
        music, music_send = splice(music, v3["inserts"]), splice(music_send, v3["inserts"])
        music, music_send = (np.pad(m, ((0, max(0, N(dur) - len(m))), (0, 0)))[: N(dur)] for m in (music, music_send))
    g = db(-23.0 - lufs(music))
    music, music_send = music * g, music_send * g

    print(f"sfx ({args.sfx})…")
    if args.sfx == "library":
        sfx = library_sfx(events, dur)
    else:
        sfx = Bus(dur)
        for name, e in events.items():
            kind = e.get("sfx")
            if not kind:
                continue
            seed = zlib.crc32(name.encode()) % 100000
            x = SFX[kind](e, seed)
            # level by loudness (so a long bell and a 5 ms click with the same gain feel alike), peak-capped at 0 dBFS
            x = x * min(db(-11.0 - max_momentary(x)), 1 / (np.max(np.abs(x)) + 1e-9))
            sfx.add(x, e["t"] + OFFSET.get(kind, 0.0), e.get("gain", 0), e.get("pan", 0), SEND.get(kind, 0.08))

    sfx_rev = reverb(sfx.send) * 0.55
    music_rev = reverb(music_send) * 0.5

    duck_music = db(-6.0) ** act
    # v3: SFX step further back while Penny speaks, so the words stay on top (v2's speech share measured 79%)
    duck_sfx = db(-4.0 if v3 else -1.5) ** act
    bed = (music + music_rev) * duck_music
    fx = (sfx.y + sfx_rev) * duck_sfx
    mix = vo_st + bed + fx

    # end: fade with the picture
    t = tt(dur)
    fade = np.clip((dur - t) / (dur - fade_at), 0, 1)
    mix *= (0.5 - 0.5 * np.cos(np.pi * fade))[:, None]

    # master to -14 LUFS, -1 dBTP
    target, trim = -14.0, 0.0
    base = db(target - lufs(mix))
    for _ in range(4):  # limiting costs a little loudness: push the pre-gain until the result lands on target
        lim, gr = limiter(mix * base * db(trim))
        err = target - lufs(lim)
        if abs(err) < 0.1:
            break
        trim += err
    mix = lim
    print(f"integrated {lufs(mix):.2f} LUFS · true peak {20 * np.log10(true_peak(mix)):.2f} dBTP · max GR {gr:.1f} dB")
    print(f"vo {lufs(vo_st):.1f} · bed {lufs(bed):.1f} · sfx {lufs(fx):.1f} (pre-master)")

    out = args.out or ROOT / ("public/audio/mix_v3.wav" if v3 else "public/audio/mix_v2.wav" if args.sfx == "library" else "public/audio/mix.wav")
    sf.write(out, mix.astype(np.float32), SR, subtype="PCM_16")
    print("wrote", out)
    if args.stems:
        args.stems.mkdir(parents=True, exist_ok=True)
        for nm, y in (("vo", vo_st), ("bed", bed), ("sfx", fx)):
            sf.write(args.stems / f"{nm}.wav", y.astype(np.float32), SR, subtype="FLOAT")


if __name__ == "__main__":
    main()

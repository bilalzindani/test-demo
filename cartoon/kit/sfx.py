"""Procedural sound effects (no sample pack): each returns (mono float array,
peak_offset_seconds) so the loudest moment can be placed on the impact frame."""
from __future__ import annotations

import math
import wave

import numpy as np

SR = 48000


def _t(d):
    return np.arange(int(d * SR)) / SR


def _env(n, a=0.005, d=0.3, curve=4.0):
    t = np.arange(n) / SR
    att = np.clip(t / max(a, 1e-4), 0, 1)
    dec = np.exp(-np.maximum(t - a, 0) / max(d, 1e-4) * curve / 4)
    return att * dec


def _lp(x, cutoff):
    """One-pole low-pass (cutoff may be an array)."""
    if np.ndim(cutoff) == 0:
        from scipy.signal import lfilter
        a = math.exp(-2 * math.pi * float(cutoff) / SR)
        return lfilter([1 - a], [1, -a], x)
    cutoff = np.broadcast_to(np.asarray(cutoff, float), x.shape)
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc = (1 - a[i]) * x[i] + a[i] * acc
        y[i] = acc
    return y


def _bp_noise(d, f_lo, f_hi, rng):
    n = rng.normal(0, 1, int(d * SR))
    hi = _lp(n, f_hi)
    lo = _lp(n, f_lo)
    return hi - lo


def whoosh(rng, d=0.42, f0=300, f1=2400, amp=0.7):
    n = int(d * SR)
    t = np.arange(n) / SR
    sweep = f0 + (f1 - f0) * np.sin(np.pi * t / d) ** 2
    noise = rng.normal(0, 1, n)
    x = _lp(noise, sweep) - _lp(noise, sweep * 0.35)
    env = np.sin(np.pi * t / d) ** 2
    x = x * env
    return amp * x / (np.abs(x).max() + 1e-9), d * 0.5


def swish(rng):
    x, p = whoosh(rng, d=0.24, f0=900, f1=4200, amp=0.45)
    return x, p


def hit(rng, f0=110, f1=42, d=0.45, amp=1.0, click=0.35):
    t = _t(d)
    f = f1 + (f0 - f1) * np.exp(-t * 18)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * 7)
    n = rng.normal(0, 1, len(t)) * np.exp(-t * 60) * click
    x = body + _lp(n, 3000)
    return amp * x / (np.abs(x).max() + 1e-9), 0.004


def bell(rng, f=880.0, d=1.2, amp=0.6, parts=((1, 1.0), (2.76, 0.5), (5.4, 0.25), (8.93, 0.12))):
    t = _t(d)
    x = np.zeros_like(t)
    for k, (m, a) in enumerate(parts):
        x += a * np.sin(2 * np.pi * f * m * t + k) * np.exp(-t * (2.5 + 1.8 * k))
    x *= np.clip(t / 0.002, 0, 1)
    return amp * x / (np.abs(x).max() + 1e-9), 0.003


def chime(rng):
    a, _ = bell(rng, 1318.5, 1.1, 0.5)
    b, _ = bell(rng, 1975.5, 0.9, 0.35)
    n = max(len(a), len(b) + int(0.07 * SR))
    x = np.zeros(n)
    x[:len(a)] += a
    x[int(0.07 * SR):int(0.07 * SR) + len(b)] += b
    return 0.55 * x / np.abs(x).max(), 0.004


def chime_soft(rng):
    x, p = bell(rng, 987.8, 1.6, 0.35)
    return x, p


def coin(rng):
    x, p = bell(rng, 2637.0, 0.35, 0.4, parts=((1, 1.0), (1.48, 0.6), (2.1, 0.3)))
    return x, p


def _saw(f, t):
    return 2 * ((f * t) % 1.0) - 1


def sting(rng, notes=(220.0, 261.6, 311.1, 370.0), d=0.75, amp=0.6):
    t = _t(d)
    x = np.zeros_like(t)
    for k, f in enumerate(notes):
        x += _saw(f * (1 + 0.003 * k), t) + 0.6 * _saw(f * 1.004, t)
    env = np.clip(t / 0.01, 0, 1) * np.exp(-t * 3.2)
    x = _lp(x * env, 1800 * np.exp(-t * 2.2) + 400)
    return amp * x / (np.abs(x).max() + 1e-9), 0.012


def sting_small(rng):
    return sting(rng, notes=(392.0, 466.2, 554.4), d=0.45, amp=0.4)


def sting_end(rng):
    x, p = sting(rng, notes=(130.8, 196.0, 261.6, 311.1, 392.0), d=2.6, amp=0.7)
    return x, p


def paper(rng):
    d = 0.32
    n = int(d * SR)
    x = rng.normal(0, 1, n)
    x = x - _lp(x, 1500)
    t = np.arange(n) / SR
    env = np.zeros(n)
    for k in range(6):
        c = rng.uniform(0, d * 0.8)
        env += np.exp(-np.abs(t - c) / 0.012)
    x = x * env
    return 0.4 * x / (np.abs(x).max() + 1e-9), 0.05


def flick(rng):
    x, p = hit(rng, f0=1800, f1=900, d=0.06, amp=0.35, click=0.8)
    return x, p


def crunch(rng):
    d = 0.3
    n = int(d * SR)
    t = np.arange(n) / SR
    x = rng.normal(0, 1, n) * (rng.uniform(0, 1, n) > 0.85)
    x = _lp(x, 3500) * np.exp(-t * 9)
    h, _ = hit(rng, f0=180, f1=80, d=0.2, amp=0.5)
    x[:len(h)] += h
    return 0.8 * x / (np.abs(x).max() + 1e-9), 0.01


def boing(rng):
    t = _t(0.5)
    f = 160 + 260 * (1 - np.exp(-t * 9)) + 18 * np.sin(2 * np.pi * 11 * t)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4)
    return 0.45 * x, 0.02


def squeak(rng):
    t = _t(0.28)
    f = 2400 + 900 * np.sin(np.pi * t / 0.14) ** 2
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * (np.sin(np.pi * (t % 0.14) / 0.14) ** 2)
    return 0.25 * x, 0.07


def shh(rng):
    d = 0.6
    t = _t(d)
    x = rng.normal(0, 1, len(t))
    x = x - _lp(x, 2500)
    x *= np.sin(np.pi * t / d) ** 1.5
    return 0.3 * x / (np.abs(x).max() + 1e-9), d * 0.5


def flutter(rng):
    d = 0.45
    t = _t(d)
    x = rng.normal(0, 1, len(t))
    x = _lp(x, 1200) * (0.5 + 0.5 * np.sin(2 * np.pi * 26 * t)) * np.sin(np.pi * t / d)
    return 0.3 * x / (np.abs(x).max() + 1e-9), d * 0.5


def flap(rng):
    x, p = hit(rng, f0=300, f1=120, d=0.15, amp=0.4, click=0.9)
    return x, p


def laugh(rng):
    d = 0.75
    t = _t(d)
    x = np.zeros_like(t)
    for k in range(3):
        c = 0.06 + k * 0.21
        e = np.exp(-((t - c) / 0.05) ** 2)
        f = 150 - k * 8
        buzz = _saw(f, t) + 0.5 * _saw(f * 2, t)
        x += buzz * e
    x = _lp(x, 900) + 0.3 * (_lp(x, 2400) - _lp(x, 1200))
    return 0.45 * x / (np.abs(x).max() + 1e-9), 0.06


def tap(rng):
    x, p = hit(rng, f0=900, f1=600, d=0.06, amp=0.3, click=0.6)
    return x, p


def slide(rng):
    d = 0.55
    t = _t(d)
    x = rng.normal(0, 1, len(t))
    x = _lp(x, 900) * np.sin(np.pi * t / d)
    return 0.35 * x / (np.abs(x).max() + 1e-9), d * 0.5


def clasp(rng):
    a, _ = hit(rng, f0=2200, f1=1400, d=0.05, amp=0.35, click=1.0)
    b, _ = hit(rng, f0=2000, f1=1300, d=0.05, amp=0.3, click=1.0)
    x = np.zeros(int(0.12 * SR))
    x[:len(a)] += a
    x[int(0.05 * SR):int(0.05 * SR) + len(b)] += b
    return x, 0.002


def sad(rng):
    d = 1.1
    t = _t(d)
    f = np.where(t < 0.5, 233.1 - 20 * t, 196 - 14 * (t - 0.5))
    wob = 1 + 0.02 * np.sin(2 * np.pi * 5.5 * t)
    x = _saw(1.0, np.cumsum(f * wob) / SR)
    x = _lp(x, 700 + 500 * np.sin(np.pi * np.clip(t / 0.5, 0, 1)))
    x *= np.clip(t / 0.03, 0, 1) * np.exp(-t * 1.4)
    return 0.4 * x / (np.abs(x).max() + 1e-9), 0.05


def tiptoe(rng):
    x, p = hit(rng, f0=1400, f1=900, d=0.05, amp=0.18, click=0.7)
    return x, p


def steps(rng):
    x = np.zeros(int(1.0 * SR))
    for k in range(5):
        h, _ = hit(rng, f0=700, f1=300, d=0.07, amp=0.22, click=0.8)
        i = int(k * 0.18 * SR)
        x[i:i + len(h)] += h
    return x, 0.002


def whistle(rng):
    d = 0.8
    t = _t(d)
    f = 2750 + 180 * np.sign(np.sin(2 * np.pi * 22 * t))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.clip(t / 0.02, 0, 1) * np.clip((d - t) / 0.08, 0, 1)
    x += 0.15 * rng.normal(0, 1, len(t)) * np.clip(t / 0.02, 0, 1)
    return 0.32 * _lp(x, 6000), 0.03


def toll(rng):
    x, p = bell(rng, 146.8, 3.0, 0.6, parts=((1, 1.0), (2.0, 0.4), (2.76, 0.35), (5.4, 0.15)))
    return x, p


def bonk(rng):
    x, p = hit(rng, f0=260, f1=120, d=0.25, amp=0.5, click=0.4)
    return x, p


def train(rng, d=3.4):
    t = _t(d)
    rumble = _lp(rng.normal(0, 1, len(t)), 140) * 3.0
    x = rumble * 0.4
    for k in range(int(d / 0.42) + 1):
        for off in (0.0, 0.11):
            h, _ = hit(rng, f0=200, f1=90, d=0.12, amp=0.35, click=0.6)
            i = int((k * 0.42 + off) * SR)
            if i + len(h) < len(x):
                x[i:i + len(h)] += h
    wf = np.zeros_like(t)
    tw = t[: int(0.9 * SR)]
    whist = (np.sin(2 * np.pi * 520 * tw) + np.sin(2 * np.pi * 660 * tw)) * np.clip(tw / 0.08, 0, 1) * np.clip((0.9 - tw) / 0.2, 0, 1)
    wf[: len(tw)] = whist * 0.18
    x += wf
    return 0.6 * x / (np.abs(x).max() + 1e-9), 0.0


BANK = dict(whoosh=whoosh, swish=swish, hit=hit, chime=chime, chime_soft=chime_soft, coin=coin, sting=sting,
            sting_small=sting_small, sting_end=sting_end, paper=paper, flick=flick, crunch=crunch, boing=boing,
            squeak=squeak, shh=shh, flutter=flutter, flap=flap, laugh=laugh, tap=tap, slide=slide, clasp=clasp,
            sad=sad, tiptoe=tiptoe, steps=steps, whistle=whistle, toll=toll, bonk=bonk, train=train)
GAIN = dict(whoosh=0.55, swish=0.32, hit=0.8, chime=0.42, chime_soft=0.35, coin=0.35, sting=0.5, sting_small=0.4,
            sting_end=0.55, paper=0.5, flick=0.45, crunch=0.6, boing=0.45, squeak=0.4, shh=0.45, flutter=0.4,
            flap=0.45, laugh=0.5, tap=0.45, slide=0.45, clasp=0.5, sad=0.45, tiptoe=0.5, steps=0.45, whistle=0.38,
            toll=0.5, bonk=0.55, train=0.32)


def crackle(rng, d):
    """Projector/vinyl bed: faint hiss + sparse clicks + slow flutter."""
    n = int(d * SR)
    t = np.arange(n) / SR
    hiss = _lp(rng.normal(0, 1, n), 5000) - _lp(rng.normal(0, 1, n), 800)
    hiss *= 0.008 * (1 + 0.3 * np.sin(2 * np.pi * 0.4 * t))
    clicks = np.zeros(n)
    idx = rng.choice(n, size=int(d * 9), replace=False)
    clicks[idx] = rng.uniform(-1, 1, len(idx)) * 0.12
    clicks = _lp(clicks, 3500) * 3
    hum = 0.004 * np.sin(2 * np.pi * 50 * t)
    return hiss + clicks + hum


def mix(events, dur, seed=5, out_path="sfx.wav", voice=None, voice_sr=24000, sfx_gain=1.0):
    """events: [(time_of_impact, name)]; voice: mono float array (ducks the effects)."""
    rng = np.random.default_rng(seed)
    n = int((dur + 3.0) * SR)
    L = np.zeros(n)
    Rr = np.zeros(n)
    cache = {}
    for k, (t, name) in enumerate(sorted(events)):
        fn = BANK[name]
        if name == "train":
            x, peak = fn(rng)
        else:
            key = (name, k % 3)
            if key not in cache:
                cache[key] = fn(np.random.default_rng(seed + k))
            x, peak = cache[key]
        x = x * GAIN.get(name, 0.5)
        i0 = int((t - peak) * SR)
        if i0 < 0:
            x = x[-i0:]
            i0 = 0
        j = min(n, i0 + len(x))
        pan = 0.5 + 0.18 * math.sin(k * 1.7)
        L[i0:j] += x[: j - i0] * math.sqrt(1 - pan) * 1.2 * sfx_gain
        Rr[i0:j] += x[: j - i0] * math.sqrt(pan) * 1.2 * sfx_gain
    if voice is not None:
        from scipy.signal import resample_poly
        v = resample_poly(np.asarray(voice, float), SR, voice_sr)[:n]
        v = np.pad(v, (0, n - len(v)))
        env = _lp(_lp(np.abs(v), 12.0), 12.0)
        duck = 1.0 - 0.5 * np.clip(env / (env.max() * 0.35 + 1e-9), 0, 1)   # about -6 dB under speech
        L *= duck
        Rr *= duck
        L += v * 0.95
        Rr += v * 0.95
    bed = crackle(rng, n / SR)
    L += bed
    Rr += bed * 0.97
    st = np.stack([L, Rr], axis=1)[: int(dur * SR)]
    pk = np.abs(st).max()
    st = st / pk * 0.89 if pk > 0.89 else st
    # short fade at the end
    fl = int(0.4 * SR)
    st[-fl:] *= np.linspace(1, 0, fl)[:, None]
    pcm = (np.clip(st, -1, 1) * 32767).astype(np.int16)
    with wave.open(out_path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return out_path

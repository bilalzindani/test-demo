"""Procedural foley for EVERY FRAME IS A DECISION. Mono float64 @ 48 kHz.

click/clack/whoosh/thump/creak/limit/add are adapted from Lemo-Opuscar core/audio/sfx.py
(https://github.com/lemomo-ai/lemo-opuscar, MIT License; copyright notice in LICENSE-lemo-opuscar-MIT.txt).
projector/claw/paper_tick/tail_flap are new for this film.
"""
import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
_rng = np.random.default_rng(1560)


def t_(d): return np.arange(int(round(d * SR))) / SR
def env_exp(d, tau): return np.exp(-t_(d) / tau)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def noise(d): return _rng.standard_normal(int(round(d * SR)))
def norm(x, p=1.0): m = np.abs(x).max(); return x * (p / m) if m > 0 else x


# ── from Lemo-Opuscar sfx.py (MIT), lightly adapted ─────────────────────────
def click(pitch=1.0, v=1.0):
    d = .06; tt = t_(d)
    tr = hp(noise(d), 2500) * env_exp(d, .0015)
    res = sum(a * np.sin(2 * np.pi * f * pitch * tt + _rng.random() * 6) * env_exp(d, tau)
              for f, a, tau in [(2900, .6, .012), (4600, .4, .008), (1500, .35, .018)])
    body = np.sin(2 * np.pi * 190 * pitch * tt) * env_exp(d, .01) * .5
    return norm(tr * .8 + res + body) * v


def clack(pitch=1.0, v=1.0):
    d = .09; tt = t_(d); p = pitch * (.85 + _rng.random() * .3)
    x = hp(noise(d), 1200) * env_exp(d, .004) + sum(a * np.sin(2 * np.pi * f * p * tt) * env_exp(d, tau)
        for f, a, tau in [(1200, .6, .02), (2300, .5, .012), (380, .5, .03)])
    return norm(x) * v


def whoosh(d=.35, v=1.0, lo=600, span=2600):
    n = noise(d); tt = t_(d); out = np.zeros_like(n)
    for i in range(0, len(n), 480):
        hi = min(len(n), i + 480)
        f = lo + span * np.sin(np.pi * i / len(n)); seg = bp(n[max(0, i - 2000):hi], f * .7, f * 1.3)[-(hi - i):]; out[i:hi] = seg
    return norm(out * np.sin(np.pi * tt / d) ** 2) * v


def thump(v=1.0, f=70):
    d = .35; tt = t_(d)
    return norm(np.sin(2 * np.pi * f * tt * (1 - .3 * tt)) * env_exp(d, .07) + lp(noise(d), 300) * env_exp(d, .02) * .5) * v


def creak(v=1.0, d=.22):
    tt = t_(d); f0 = 70 + _rng.random() * 40
    saw = 2 * ((tt * f0 * (1 + .3 * np.sin(2 * np.pi * 9 * tt))) % 1) - 1
    return norm(bp(saw, 400, 3000) * (np.abs(np.sin(2 * np.pi * 23 * tt)) ** 3) * np.sin(np.pi * tt / d)) * v


def limit(x, ceil=.89, look=.005):
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    n = int(look * SR); pk = np.abs(x)
    m = maximum_filter1d(pk, size=2 * n + 1); g = np.minimum(1, ceil / np.maximum(m, 1e-9)); g = uniform_filter1d(g, size=n)
    return x * g


def add(buf, x, at, gain=1.0, pan=0.0):
    s = int(round(at * SR))
    if s >= len(buf) or s + len(x) <= 0: return
    if s < 0: x = x[-s:]; s = 0
    e = min(len(buf), s + len(x)); l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[s:e, 0] += x[:e - s] * gain * l * 1.414; buf[s:e, 1] += x[:e - s] * gain * r * 1.414


# ── new for this film ───────────────────────────────────────────────────────
def projector(d, fps=24.0):
    """16 mm projector: motor hum with a little wow, shutter flutter at 24 Hz, sprocket grit."""
    tt = t_(d)
    wow = 1 + .004 * np.sin(2 * np.pi * .6 * tt)
    hum = sum(a * np.sin(2 * np.pi * f * np.cumsum(wow) / SR) for f, a in [(50, .5), (100, .35), (150, .12), (300, .05)])
    phase = (tt * fps) % 1
    pulse = np.exp(-phase / .045) + .5 * np.exp(-((phase + .5) % 1) / .03)
    flutter = bp(noise(d), 900, 4200) * pulse
    grit = hp(noise(d), 4000) * (_rng.random(len(tt)) > .9993) * 4
    x = hum * .55 + flutter * .9 + lp(grit, 9000) * .4 + lp(noise(d), 200) * .15
    return norm(x)


def spin(d, up=True):
    """motor speed ramp (spin-up / wind-down) as a pitch-swept hum + flutter."""
    tt = t_(d); k = tt / d if up else 1 - tt / d
    k = np.clip(k, 0, 1) ** (0.7 if up else 1.4)
    f = 50 * (.2 + .8 * k)
    hum = np.sin(2 * np.pi * np.cumsum(f) / SR) + .5 * np.sin(2 * np.pi * np.cumsum(2 * f) / SR)
    rate = 24 * (.2 + .8 * k); ph = (np.cumsum(rate) / SR) % 1
    flutter = bp(noise(d), 900, 4200) * np.exp(-ph / .045)
    return norm((hum * .55 + flutter * .9) * (k ** .5))


def claw(v=1.0):
    """projector claw: soft engage, then the register pin seats (hard, short)."""
    a = clack(1.35, .45); b = clack(.9, 1.0)
    out = np.zeros(int(.12 * SR)); out[:len(a)] += a; s = int(.045 * SR); out[s:s + len(b)] += b[:len(out) - s]
    return norm(out) * v


def paper_tick(v=1.0, pitch=1.0):
    d = .035; tt = t_(d)
    x = hp(noise(d), 2800) * env_exp(d, .0025) + .35 * np.sin(2 * np.pi * 3400 * pitch * tt) * env_exp(d, .004)
    return norm(x) * v


def tail_flap(d=.9):
    """the film tail slapping the reel as it runs out: a slowing train of plastic slaps."""
    out = np.zeros(int(d * SR)); t = 0.0; iv = .045
    while t < d - .05:
        s = int(t * SR); sl = bp(noise(.03), 500, 3500) * env_exp(.03, .006) + .4 * thump(.6, 120)[:int(.03 * SR)]
        g = 1 - t / d
        out[s:s + len(sl)] += sl[:len(out) - s] * g
        t += iv; iv *= 1.13
    return norm(out)

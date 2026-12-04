"""Sound for EVERY FRAME IS A DECISION (lemo-opuscar method: sound first, three layers, real silences).

Layers
  ambience : a 16 mm projector (procedural) that runs while we are "looking at film": prologue → the riser,
             and again when the last frame is pulled back into a strip; it winds down at the first stop,
             spins up for the rewind, is cut by drop 1 and runs out (tail flapping) at the end.
  foley    : every cue is pinned to the frame where its picture event happens (S2), transients aligned
             by each sample's measured energy peak; pans follow the dot's x.
  music    : public/audio/bgm-arranged.wav (Cat Walk by Arulo, Mixkit free licence) arranged on the beat grid.
Silences  : (1) the stop before the rewind, (2) HOLD (one bar, everything off, projector included).

usage: python3 scripts/mix.py            → out/render/mix.wav, out/render/mix-nobgm.wav
"""
import json
import os
import sys

import librosa
import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

sys.path.insert(0, os.path.dirname(__file__))
import foley as fx  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), '..')
SR = fx.SR
FPS = 30
BPM = 129.99
BEAT = 60 / BPM * FPS
TOTAL = 1560
DUR = TOTAL / FPS


def bf(n):  # global frame of film beat n (Math.round, as in src/lib/timeline.ts)
    return int(np.floor(n * BEAT + .5))


def sec(frame):
    return frame / FPS


# ── samples ────────────────────────────────────────────────────────────────
MAN = {a['file']: a for a in json.load(open(os.path.join(ROOT, 'public/audio/sfx/audio-manifest.json')))['assets']}


def sample(fid, rate=1.0):
    """load mono, peak-normalised; return (signal, hit offset in s) where hit = measured energy peak."""
    f = f'fs-{fid}.mp3'
    y, _ = librosa.load(os.path.join(ROOT, 'public/audio/sfx', f), sr=SR, mono=True)
    y = fx.norm(y.astype(np.float64))
    hit = MAN[f]['analysis']['energy_peak_seconds']
    if rate != 1.0:  # varispeed (pitch and time together, like tape)
        idx = np.arange(0, len(y) - 1, rate)
        y = np.interp(idx, np.arange(len(y)), y)
        hit /= rate
    return y, hit


def db(x):
    return 10 ** (x / 20)


N = int(round(DUR * SR))
amb = np.zeros((N, 2))
fol = np.zeros((N, 2))


def cue(buf, sig, frame, gain_db, pan=0.0, hit=0.0):
    """place `sig` so that its hit point lands on `frame`."""
    fx.add(buf, sig, sec(frame) - hit, db(gain_db), pan)


def pan_x(x):
    return float(np.clip((x / 1920) * 2 - 1, -1, 1)) * 0.65


def ease(x1, y1, x2, y2):
    def f(t):
        t = min(1.0, max(0.0, t))
        lo, hi = 0.0, 1.0
        for _ in range(50):
            u = (lo + hi) / 2
            x = 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3
            if x < t: lo = u
            else: hi = u
        u = (lo + hi) / 2
        return 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3
    return f


E_OUT = ease(.22, 1, .36, 1)
E_SMOOTH = ease(.65, 0, .35, 1)

tick, tick_hit = sample(534094)
latch, latch_hit = sample(815493)
rewind, _ = sample(700527, rate=2.0)
qwoosh, qwoosh_hit = sample(683101)
passby, passby_hit = sample(877978)
backw, backw_hit = sample(446010)
riser, riser_hit = sample(685256)
boom, boom_hit = sample(157245)
subdrop, subdrop_hit = sample(856174)
shutter, shutter_hit = sample(520684)
click9, click9_hit = sample(872341)
rubber, _ = sample(792463)

# ── AMBIENCE: the projector ────────────────────────────────────────────────
proj = fx.projector(DUR + 1)


def proj_span(f0, f1, gain_db, fin=.05, fout=.05):
    a, b = int(sec(f0) * SR), int(sec(f1) * SR)
    seg = proj[a:b].copy()
    nin, nout = int(fin * SR), int(fout * SR)
    if nin: seg[:nin] *= np.linspace(0, 1, nin)
    if nout: seg[-nout:] *= np.linspace(1, 0, nout)
    amb[a:b, 0] += seg * db(gain_db) * .95
    amb[a:b, 1] += seg * db(gain_db)


proj_span(0, bf(8), -22, fin=.4, fout=.01)                      # prologue, until the stop
fx.add(amb, fx.spin(.3, up=False), sec(bf(8)), db(-22))         # winds down with the latch
fx.add(amb, fx.spin(.5, up=True), sec(bf(12)) - .5, db(-24))     # spins up under the rewind's end
proj_span(bf(12), bf(16), -22, fin=.02, fout=.0)
# under the music it sits lower and is choked by the riser into drop 1
a, b = bf(16), bf(48)
seg_gain = np.linspace(1, .35, int(sec(b - a) * SR)) ** 1.5
proj_span(a, b, -28, fin=0, fout=.02)
amb[int(sec(a) * SR):int(sec(a) * SR) + len(seg_gain)] *= seg_gain[:, None]
# the outro: the projector comes back as the camera pulls out onto the film strip, then the tail runs out
proj_span(bf(106), TOTAL - 16, -22, fin=1.0, fout=.02)
fx.add(amb, fx.spin(.55, up=False), sec(TOTAL - 16), db(-24))
fx.add(amb, fx.tail_flap(.75), sec(TOTAL - 18), db(-19))

# ── FOLEY ───────────────────────────────────────────────────────────────────
X0, X1 = 300, 1620
# Prologue: a wall-clock tick on every beat of the linear run (it is the only rhythm we have yet)
for n in range(1, 9):
    lin = (bf(n) - bf(1)) / (bf(8) - bf(1))
    cue(fol, tick, bf(n), -6 + (2 if n == 8 else 0), pan_x(X0 + (X1 - X0) * lin), tick_hit)
cue(fol, latch, bf(8), -9, pan_x(X1), latch_hit)                # the stop (silence #1 follows)
fx.add(fol, rewind, sec(bf(10)) - 3 / FPS, db(-12), 0.0)         # J-cut: the rewind is heard 3 frames early
cue(fol, click9, bf(13) + 6, -20, .35, click9_hit)              # grab the bezier handles
cue(fol, click9, bf(15) + 6, -22, .35, click9_hit)              # let go
cue(fol, backw, bf(16), -14, 0.0, backw_hit + .1)               # reverse swell into the launch
cue(fol, qwoosh, bf(16) + 3, -11, -.2, qwoosh_hit)               # launch on the first downbeat

# Title: the dot's flight into the period, the click as it lands, a tick as the ring locks
cue(fol, passby, bf(24) + 14, -15, .25, passby_hit)
cue(fol, click9, bf(24) + 22, -14, .35, click9_hit)
cue(fol, fx.paper_tick(1, 1.2), bf(27), -20, .35)

# Chapter pull-downs: film whoosh through the gate + the claw seating the frame on the beat
for b in (32, 40, 56, 64):
    fx.add(fol, fx.whoosh(.24, 1, lo=300, span=1400), sec(bf(b) - 7), db(-20), 0.0)
    cue(fol, fx.claw(), bf(b), -12, 0.0, .045)

# Stagger: a paper tick per letter as the dot passes under it (fontTools metrics, same maths as the shot)
var = TTFont(os.path.join(ROOT, 'public/fonts/fraunces-var.woff2'))
inst = instancer.instantiateVariableFont(var, {'wght': 900, 'opsz': 144, 'SOFT': 100, 'WONK': 1})
gs, cm, upm = inst.getGlyphSet(), inst.getBestCmap(), inst['head'].unitsPerEm
SIZE, TRACK, LEFT = 300, -0.025, 150
adv = [gs[cm[ord(c)]].width * SIZE / upm + TRACK * SIZE for c in 'stagger']
xs = LEFT + np.concatenate([[0], np.cumsum(adv)[:-1]])
centers = xs + np.array(adv) / 2 - SIZE * .012
L35, L36, L376 = bf(35) - bf(32), bf(36) - bf(32), bf(37.6) - bf(32)
run1 = lambda k: -60 + (1790 + 60) * E_OUT(k / L35)  # noqa: E731
run2 = lambda k: 1790 + (176 - 1790) * E_SMOOTH((k - L36) / (L376 - L36))  # noqa: E731
for i, cx in enumerate(centers):
    k = next((k for k in np.arange(0, L35 + .25, .25) if run1(k) >= cx), L35)
    cue(fol, fx.paper_tick(1, 1 + .06 * i), bf(32) + k, -15 - 1.2 * i, pan_x(cx))
    k2 = next((k for k in np.arange(L36, bf(38) - bf(32), .25) if run2(k) <= cx), L376)
    cue(fol, fx.click(1.4 - .05 * i, 1), bf(32) + k2, -27, pan_x(cx))

# Anticipate: the rubber stretches through the wind-up, a riser lands on the release, the dot fires
REL = bf(48) - 4
fx.add(fol, rubber[:int(2.3 * SR)] * np.linspace(.3, 1, int(2.3 * SR)) ** 2, sec(REL) - 2.3, db(-16), -.1)
for k, fr in enumerate(range(bf(47), REL, 3)):
    cue(fol, fx.creak(1, .1), fr, -28 + k * 1.5, -.1)
cue(fol, riser, bf(48), -19, 0.0, riser_hit)
cue(fol, qwoosh, REL + 1, -10, .55, qwoosh_hit)

# Overshoot: drop 1 — a sub boom, the word passing L→R
cue(fol, boom, bf(48), -8, 0.0, boom_hit)
cue(fol, passby, bf(48) + 5, -13, -.3, passby_hit)
cue(fol, fx.paper_tick(1, .8), bf(48) + 9, -22, .5)            # the peak (+19%)

# Weight: the dot falls, four thuds, each heavier (lower, louder); the last one stays
fx.add(fol, fx.whoosh(.3, 1, lo=250, span=900), sec(bf(57)) - .3, db(-24), -.1)
for k, b in enumerate((57, 58, 59, 60)):
    th = fx.thump(1, 95 - 12 * k)
    cue(fol, th, bf(b), -14 + 2.5 * k, -.15)
    cue(fol, fx.clack(.8 - .08 * k, 1), bf(b), -24 + k, -.15)
cue(fol, click9, bf(60) + 9, -22, -.15, click9_hit)            # it seats as the tittle

# Mask: on each beat the seven lanes ratchet one step (seven clicks, 1.2 frames apart)
for b in range(65, 72):
    for lane in range(7):
        cue(fol, fx.click(1.9 + .05 * lane, 1), bf(b) - 2 + lane * 1.2, -30 + (2 if lane == 0 else 0) - (6 if b == 71 else 0), (lane - 3) * .12)
cue(fol, backw, bf(70.5) + 4, -11, 0.0, backw_hit)            # the inhale (camera pulls back)
cue(fol, passby, bf(71.6) - 3, -9, 0.0, passby_hit)            # the rush into the K

# Timing: a flip-book riffle on threes, the shutter on the impact frame, a clean swoosh on ones
for k in range(11):
    cue(fol, fx.paper_tick(1, .9 + .03 * k), bf(72.5) + 3 * k, -16, pan_x(330 + (1590 - 330) * E_SMOOTH(3 * k / 30)))
cue(fol, shutter, bf(76), -8, 0.0, shutter_hit)
cue(fol, boom, bf(76), -16, 0.0, boom_hit)
fx.add(fol, fx.whoosh(1.0, 1, lo=500, span=2200), sec(bf(76) + 3), db(-16), 0.0)

# Hold: nothing. (gated below)

# Rhythm: drop 2 — the slam; a soft hop-tick on every landing; film flips on the bar lines; the collapse
cue(fol, boom, bf(84), -7, 0.0, boom_hit)
cue(fol, subdrop, bf(84), -14, 0.0, 0.05)
for n in range(1, 16):
    cue(fol, fx.click(.75, 1), bf(84 + n), -26, 0.0)
for b in (88, 92, 96):
    fx.add(fol, fx.whoosh(.22, 1, lo=400, span=1800), sec(bf(b) - 4), db(-19), 0.0)
cue(fol, backw, bf(100) - 1, -10, 0.0, backw_hit)

# Outro: the dot steps aside, winds up, leaps, and lands on the i
fx.add(fol, fx.whoosh(.3, 1, lo=700, span=1600), sec(bf(100) + 3), db(-24), .35)
fx.add(fol, fx.creak(1, .2), sec(bf(103.5) - 16), db(-26), .5)
fx.add(fol, fx.whoosh(.33, 1, lo=500, span=2000), sec(bf(103.5) - 10), db(-19), .1)
cue(fol, click9, bf(103.5), -9, -.15, click9_hit)
cue(fol, fx.clack(1.2, 1), bf(103.5), -20, -.15)
fx.add(fol, fx.whoosh(1.25, 1, lo=150, span=500), sec(bf(106)), db(-21), 0.0)    # the pull-back: air
cue(fol, fx.claw(), bf(108.6) + 4 + 7, -11, 0.0, .045)            # the claw pulls the next (blank) frame in

# ── MUSIC ──────────────────────────────────────────────────────────────────
music, msr = sf.read(os.path.join(ROOT, 'public/audio/bgm-arranged.wav'), always_2d=True)
assert msr == SR
music = music[:N].astype(np.float64)
if len(music) < N:
    music = np.vstack([music, np.zeros((N - len(music), 2))])


# ── gates: the two real silences ───────────────────────────────────────────
def gate(buf, f0, f1, fade=.01):
    a, b = int(sec(f0) * SR), int(sec(f1) * SR); n = int(fade * SR)
    buf[a:b] = 0
    buf[a - n:a] *= np.linspace(1, 0, n)[:, None]
    buf[b:b + n] *= np.linspace(0, 1, n)[:, None]


def build(with_music):
    out = amb + fol + (music * db(-2.5) if with_music else 0)
    gate(out, bf(80) + 1, bf(84) - 1, fade=.02)     # HOLD: one bar of nothing
    # stop before the rewind: let the latch ring, then nothing until the rewind's J-cut
    gate(out, bf(8) + 9, bf(10) - 4, fade=.06)
    meter = pyln.Meter(SR)
    loud = meter.integrated_loudness(out)
    target = -14.0 if with_music else -18.0   # the no-music version is a stem for a new score: leave headroom
    out = out * db(target - loud)
    for c in range(2):
        out[:, c] = fx.limit(out[:, c], ceil=db(-1.3))
    return out, loud, meter.integrated_loudness(out)


os.makedirs(os.path.join(ROOT, 'out/render'), exist_ok=True)
for name, wm in (('mix.wav', True), ('mix-nobgm.wav', False)):
    out, before, after = build(wm)
    sf.write(os.path.join(ROOT, 'out/render', name), out.astype(np.float32), SR, subtype='FLOAT')
    print(f'{name}: {before:.1f} LUFS → {after:.1f} LUFS, peak {20 * np.log10(np.abs(out).max()):.2f} dBFS')

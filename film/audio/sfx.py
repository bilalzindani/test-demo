"""Synthesised sound design for 'Little Light' (no recorded samples).

Writes stereo stems: amb (wind + crickets + owl), fx (events), foley (paper
rustle driven by the animation curves), hum (firefly wings, distance-based).
"""
import sys, os, json
import numpy as np
import soundfile as sf
from scipy import signal

SR = 48000
END = 24.0
N = int(END * SR)
FPS = 24.0
rng = np.random.default_rng(2024)
sys.path.insert(0, '/home/user/test-demo/film/src')


def t_of(frame):
    return (frame - 1) / FPS


def bp(x, lo, hi, order=2):
    sos = signal.butter(order, [lo, hi], btype='band', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def lp(x, fc, order=2):
    sos = signal.butter(order, fc, btype='low', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def hp(x, fc, order=2):
    sos = signal.butter(order, fc, btype='high', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def pan(mono, p):
    """Constant-power pan, p in [-1, 1]."""
    a = (p + 1) * np.pi / 4
    return np.stack([mono * np.cos(a), mono * np.sin(a)], 1)


def place(buf, clip, t, p=0.0, gain=1.0):
    s = int(t * SR)
    if clip.ndim == 1:
        clip = pan(clip, p)
    e = min(N, s + len(clip))
    if s < N and e > s:
        buf[s:e] += clip[:e - s] * gain


def env_adsr(n, a, d, sustain=0.0):
    t = np.arange(n) / SR
    att = np.clip(t / max(a, 1e-4), 0, 1)
    dec = np.exp(-np.clip(t - a, 0, None) / max(d, 1e-4))
    return att * (sustain + (1 - sustain) * dec)


def smooth_noise(n, rate_hz, seed):
    r = np.random.default_rng(seed)
    k = int(n / SR * rate_hz) + 4
    v = r.uniform(-1, 1, k)
    x = np.linspace(0, k - 3, n)
    i = np.floor(x).astype(int); f = x - i
    f = f * f * (3 - 2 * f)
    return v[i] * (1 - f) + v[i + 1] * f


# ------------------------------------------------------------------ ambience
def wind():
    out = np.zeros((N, 2))
    for ch in range(2):
        w = rng.normal(size=N)
        b = np.cumsum(w); b -= signal.savgol_filter(b, 4801, 1)     # brownish, detrended
        b = bp(b / (np.abs(b).max() + 1e-9), 120, 900)
        b = b / (np.abs(b).max() + 1e-9)
        am = 0.55 + 0.45 * (0.5 + 0.5 * smooth_noise(N, 0.25, 10 + ch))
        out[:, ch] = b * am
    return out * 0.20


def cricket_track(f0, period, start_phase, p, gain, seed, silence=None):
    r = np.random.default_rng(seed)
    out = np.zeros((N, 2))
    t = start_phase
    pulse_n = int(0.016 * SR)
    pe = np.sin(np.pi * np.arange(pulse_n) / pulse_n) ** 2
    tt = np.arange(pulse_n) / SR
    while t < END:
        if silence is None or not (silence[0] < t < silence[1]):
            for k in range(3):
                ff = f0 * (1 + r.normal(0, 0.003))
                tone = (np.sin(2 * np.pi * ff * tt) + 0.25 * np.sin(2 * np.pi * 2 * ff * tt)) * pe
                place(out, tone, t + k * 0.028, p, gain * (0.85 + 0.15 * r.random()))
        t += period * r.uniform(0.85, 1.2)
    return lp(out, 7500)


def owl(t0=2.25):
    out = np.zeros((N, 2))
    def hoot(t, dur, f, amp):
        n = int(dur * SR); tt = np.arange(n) / SR
        fr = f * (1 + 0.04 * np.exp(-tt / 0.05) - 0.03 * tt / dur)
        ph = 2 * np.pi * np.cumsum(fr) / SR
        x = np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
        e = np.sin(np.pi * np.clip(tt / dur, 0, 1)) ** 1.5
        breath = bp(rng.normal(size=n), 300, 1400) * 0.05
        place(out, (x + breath) * e, t, -0.75, amp)
    hoot(t0, 0.42, 352, 0.8); hoot(t0 + 0.62, 0.22, 340, 0.55); hoot(t0 + 0.88, 0.40, 330, 0.65)
    return lp(out, 2500)


# ------------------------------------------------------------------ events
def modal(freqs, decays, amps, dur):
    n = int(dur * SR); tt = np.arange(n) / SR
    x = np.zeros(n)
    for f, d, a in zip(freqs, decays, amps):
        x += a * np.sin(2 * np.pi * f * tt + rng.random() * 6.28) * np.exp(-tt / d)
    return x


def twig_snap(t):
    out = np.zeros((N, 2))
    exc = rng.normal(size=int(0.003 * SR)) * np.linspace(1, 0, int(0.003 * SR)) ** 2
    crack = modal([780, 1430, 2380, 3150, 4620, 6100], [0.045, 0.035, 0.025, 0.02, 0.015, 0.01],
                  [0.6, 0.8, 0.7, 0.5, 0.4, 0.25], 0.18)
    crack[:len(exc)] += exc * 1.5
    crack = hp(crack, 350)
    place(out, crack / np.abs(crack).max(), t, 0.65, 0.9)
    crack2 = modal([1040, 1980, 3300, 5200], [0.03, 0.02, 0.015, 0.01], [0.5, 0.6, 0.4, 0.2], 0.12)
    place(out, crack2 / np.abs(crack2).max(), t + 0.034, 0.7, 0.45)
    rust = bp(rng.normal(size=int(0.25 * SR)), 1500, 7000) * env_adsr(int(0.25 * SR), 0.005, 0.06)
    place(out, rust, t + 0.01, 0.6, 0.25)
    return out


def thump(t, amp=1.0, p=0.0):
    n = int(0.25 * SR); tt = np.arange(n) / SR
    body = np.sin(2 * np.pi * (95 + 40 * np.exp(-tt / 0.01)) * tt) * np.exp(-tt / 0.05)
    nz = lp(rng.normal(size=n), 900) * np.exp(-tt / 0.02) * 0.6
    crinkle = bp(rng.normal(size=n), 2500, 8000) * np.exp(-tt / 0.03) * 0.25
    out = np.zeros((N, 2))
    place(out, body + nz + crinkle, t, p, amp)
    return out


def ember_sounds():
    out = np.zeros((N, 2))
    glow = np.load('/home/user/film-work/glow.npy')
    t_fr = (np.arange(N) / SR) * FPS + 1
    g = np.interp(t_fr, np.arange(1, len(glow) + 1), glow)
    g_ember = np.where(t_fr < 300, g, 0.0) / 0.12
    # crackle: sparse impulses, rate follows ember intensity
    rate = 45 * g_ember
    prob = rate / SR
    imp = (rng.random(N) < prob) * rng.uniform(0.3, 1.0, N)
    crack = bp(imp, 1800, 7000) * 3.0
    out += pan(crack, -0.1) * 0.35
    # soft flame breath
    breath = lp(rng.normal(size=N), 600) * np.clip(g_ember, 0, 1) * 0.6
    out += pan(breath, 0.0) * 0.25
    # fizzle as it dies
    n = int(0.45 * SR); tt = np.arange(n) / SR
    fz = rng.normal(size=n)
    fz = bp(fz, 900, 5000) * np.exp(-tt / 0.15) * (1 + 0.5 * np.sin(2 * np.pi * 23 * tt))
    place(out, fz, t_of(188), 0.0, 0.18)
    return out


def sigh(t):
    n = int(0.9 * SR); tt = np.arange(n) / SR
    x = rng.normal(size=n)
    lo = np.linspace(1800, 900, n)
    y = np.zeros(n)
    # time-varying bandpass via short blocks
    blk = 2400
    for i in range(0, n, blk):
        c = lo[i]
        y[i:i + blk] = bp(x[i:i + blk + 2000], c * 0.6, c * 1.8)[:len(y[i:i + blk])]
    e = np.sin(np.pi * np.clip(tt / 0.9, 0, 1)) ** 1.2 * np.exp(-tt / 0.6)
    out = np.zeros((N, 2))
    place(out, lp(y * e, 5000), t, 0.0, 0.22)
    return out


def bell(f, dur, amp):
    n = int(dur * SR); tt = np.arange(n) / SR
    x = np.zeros(n)
    for k, (r, a, d) in enumerate(((1.0, 1.0, 0.9), (2.756, 0.35, 0.35), (5.40, 0.15, 0.18), (8.93, 0.06, 0.08))):
        x += a * np.sin(2 * np.pi * f * r * tt) * np.exp(-tt / (d * dur))
    return x * env_adsr(n, 0.004, dur) * amp


def kindle(t):
    out = np.zeros((N, 2))
    n = int(2.6 * SR); tt = np.arange(n) / SR
    swell = lp(rng.normal(size=n), 420) * (np.clip(tt / 0.22, 0, 1) ** 2) * np.exp(-np.clip(tt - 0.22, 0, None) / 0.9)
    sub = np.sin(2 * np.pi * 73.4 * tt) * (np.clip(tt / 0.3, 0, 1)) * np.exp(-np.clip(tt - 0.3, 0, None) / 1.2)
    place(out, swell * 0.9 + sub * 0.35, t, 0.0, 0.55)
    # shimmer: many soft high partials blooming in
    for k in range(26):
        f = rng.uniform(1800, 6200)
        on = rng.uniform(0.0, 0.7)
        nn = int(2.0 * SR); t2 = np.arange(nn) / SR
        vib = 1 + 0.003 * np.sin(2 * np.pi * rng.uniform(4, 7) * t2)
        x = np.sin(2 * np.pi * f * np.cumsum(vib) / SR) * env_adsr(nn, 0.15, 0.8)
        place(out, x, t + on, rng.uniform(-0.6, 0.6), 0.022)
    return out


def whoosh(t, dur=0.35, amp=0.3, p=0.0):
    n = int(dur * SR); tt = np.arange(n) / SR
    x = rng.normal(size=n)
    y = np.zeros(n); blk = 1200
    cs = np.linspace(700, 3500, n)
    for i in range(0, n, blk):
        y[i:i + blk] = bp(x[i:i + blk + 1500], cs[i] * 0.7, cs[i] * 1.4)[:len(y[i:i + blk])]
    e = np.sin(np.pi * tt / dur) ** 2
    out = np.zeros((N, 2)); place(out, y * e, t, p, amp)
    return out


# ------------------------------------------------------------------ animation-driven foley
def paper_foley():
    import shots as SH
    d = SH.all_data()
    ch = d['ch']
    e = (np.abs(np.gradient(ch['squash'])) * 6 + np.abs(np.gradient(ch['pitch'])) * 3 +
         np.abs(np.gradient(ch['roll'])) * 3 + np.abs(np.gradient(ch['z'])) * 90 + np.abs(np.gradient(ch['yaw'])) * 2)
    e = np.convolve(e, np.ones(3) / 3, mode='same')
    t_fr = (np.arange(N) / SR) * FPS + 1
    env = np.interp(t_fr, np.arange(1, 481), e)
    env = np.clip(env * 2.2, 0, 1.2)
    grains = (rng.random(N) < 0.004) * rng.exponential(1.0, N)
    crinkle = bp(grains, 2500, 9000) * 2.5 + bp(rng.normal(size=N), 1500, 6000) * 0.25
    return pan(crinkle * env, 0.0) * 0.32, d


def firefly_hum(d):
    ff = d['ff']; cams = d['cams']
    pos = ff['pos']; vis = ff['vis']
    F = np.arange(1, 481)
    amp = np.zeros(480); pn = np.zeros(480)
    for c in cams:
        a, b = c['frames']
        m = (F >= a) & (F <= b)
        cp = c['pos'](F[m]); ct = c['tgt'](F[m])
        fwd = ct - cp; fwd /= np.linalg.norm(fwd, axis=1, keepdims=True)
        right = np.cross(fwd, [0, 0, 1]); right /= np.linalg.norm(right, axis=1, keepdims=True)
        rel = pos[m] - cp
        dist = np.linalg.norm(rel, axis=1)
        amp[m] = np.clip(0.06 / np.maximum(dist, 0.03), 0, 1.0)
        pn[m] = np.clip(np.sum(rel * right, 1) / np.maximum(np.sum(rel * fwd, 1), 0.02) * 1.2, -0.9, 0.9)
    amp *= vis * ff['glow'] ** 0.3
    t_fr = (np.arange(N) / SR) * FPS + 1
    A = np.interp(t_fr, F, amp); Pn = np.interp(t_fr, F, pn)
    tt = np.arange(N) / SR
    f0 = 182 * (1 + 0.01 * smooth_noise(N, 3, 5))
    ph = 2 * np.pi * np.cumsum(f0) / SR
    buzz = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.3 * np.sin(3 * ph + 0.4) + 0.15 * np.sin(5 * ph))
    buzz *= 0.75 + 0.25 * np.sin(2 * np.pi * 18.5 * tt)
    buzz = bp(buzz, 140, 2400) * A * 0.10
    a = (Pn + 1) * np.pi / 4
    return np.stack([buzz * np.cos(a), buzz * np.sin(a)], 1)


def swarm_glints(d):
    out = np.zeros((N, 2))
    for s in d['swarm']:
        on = np.argmax(s['glow'] > 0.5)
        if on == 0:
            continue
        f = rng.choice([1174.7, 1318.5, 1480.0, 1760.0, 1975.5, 2349.3])
        place(out, bell(f, 1.2, 1.0), t_of(on + 1), rng.uniform(-0.7, 0.7), 0.025)
    return out


if __name__ == '__main__':
    outd = sys.argv[1]
    os.makedirs(outd, exist_ok=True)
    ev = json.load(open('/home/user/film-work/events.json'))
    amb = wind()
    snap_t = t_of(ev['snap'])
    for f0, per, ph, p, g, sd in ((4350, 0.62, 0.1, -0.55, 0.045, 1), (4720, 0.81, 0.33, 0.6, 0.035, 2), (5150, 0.55, 0.2, 0.2, 0.022, 3)):
        amb += cricket_track(f0, per, ph, p, g, sd, silence=(snap_t - 0.05, snap_t + 2.1 + rng.uniform(0, 0.6)))
    amb += owl(2.25) * 0.28
    fx = np.zeros((N, 2))
    fx += twig_snap(snap_t)
    fx += thump(t_of(122), 0.55, 0.05)
    fx += ember_sounds()
    fx += sigh(t_of(ev['sigh']))
    place(fx, bell(2093.0, 1.8, 0.06), t_of(ev['firefly_on']), 0.1)
    fx += kindle(t_of(ev['kindle']))
    fx += whoosh(t_of(400), 0.30, 0.22)
    fx += thump(t_of(ev['hop_land']), 0.75, 0.0)
    fx += thump(t_of(ev['bounce_land']), 0.35, 0.0)
    foley, d = paper_foley()
    hum = firefly_hum(d)
    fx += swarm_glints(d)
    for name, a in (('amb', amb), ('fx', fx), ('foley', foley), ('hum', hum)):
        sf.write(os.path.join(outd, f'sfx_{name}.wav'), a.astype(np.float32), SR, subtype='FLOAT')
        print(name, 'peak', float(np.abs(a).max()))

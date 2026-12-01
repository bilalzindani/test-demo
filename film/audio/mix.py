"""Mix score stems + sound design into the final stereo master.

- synthetic convolution reverbs (hall for music, open forest for ambience)
- per-stem balance and placement
- loudness normalised to -16 LUFS integrated, true peak <= -1 dBTP
usage: python mix.py STEMS_DIR OUT_WAV
"""
import sys, os, glob
import numpy as np
import soundfile as sf
from scipy import signal
import pyloudnorm as pyln

SR = 48000
rng = np.random.default_rng(7)


def ir(rt60_lo, rt60_mid, rt60_hi, length, predelay=0.02, er=True):
    n = int(length * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for ch in range(2):
        noise = rng.normal(size=n)
        bands = [(None, 400, rt60_lo), (400, 3000, rt60_mid), (3000, None, rt60_hi)]
        tail = np.zeros(n)
        for lo, hi, rt in bands:
            if lo is None:
                sos = signal.butter(2, hi, 'low', fs=SR, output='sos')
            elif hi is None:
                sos = signal.butter(2, lo, 'high', fs=SR, output='sos')
            else:
                sos = signal.butter(2, [lo, hi], 'band', fs=SR, output='sos')
            tail += signal.sosfilt(sos, noise) * np.exp(-6.91 * t / rt)
        onset = np.clip((t - predelay) / 0.03, 0, 1)
        tail *= onset
        if er:
            for k in range(12):
                d = predelay * 0.4 + rng.uniform(0.004, 0.065)
                i = int(d * SR)
                if i < n:
                    tail[i] += rng.uniform(0.2, 0.6) * (1 if rng.random() < 0.5 else -1)
        out[:, ch] = tail
    out /= np.sqrt(np.sum(out ** 2) / 2)
    return out


def convolve(x, h):
    y = np.zeros((len(x) + len(h) - 1, 2))
    for c in range(2):
        y[:, c] = signal.fftconvolve(x[:, c], h[:, c])
    return y[:len(x)]


def rms_active(x):
    e = np.sqrt(np.mean(x ** 2, axis=1))
    act = e > (e.max() * 0.05)
    return np.sqrt(np.mean(x[act] ** 2)) if act.any() else 1e-9


def widen(x, amount):
    mid = (x[:, 0] + x[:, 1]) / 2; side = (x[:, 0] - x[:, 1]) / 2
    side *= amount
    return np.stack([mid + side, mid - side], 1)


def balance(x, p):
    """Shift stereo image toward p in [-1,1] (constant power)."""
    a = (p + 1) * np.pi / 4
    gl, gr = np.cos(a) * np.sqrt(2), np.sin(a) * np.sqrt(2)
    return np.stack([x[:, 0] * gl, x[:, 1] * gr], 1)


def true_peak_limiter(x, ceiling_db=-1.0, lookahead=0.003, release=0.08):
    ceiling = 10 ** (ceiling_db / 20)
    up = signal.resample_poly(x, 4, 1, axis=0)
    peak = np.abs(up).max(axis=1).reshape(-1, 4).max(axis=1)[:len(x)]
    need = np.minimum(1.0, ceiling / np.maximum(peak, 1e-9))
    la = int(lookahead * SR)
    # sliding-window minimum (lookahead) then smooth release
    from scipy.ndimage import minimum_filter1d
    gmin = minimum_filter1d(need, size=2 * la + 1, mode='nearest')
    gs = np.empty_like(gmin)
    coef = np.exp(-1.0 / (release * SR))
    cur = 1.0
    for i in range(len(gmin)):
        tgt = gmin[i]
        cur = tgt if tgt < cur else tgt + (cur - tgt) * coef
        gs[i] = cur
    return x * gs[:, None]


def main(stems, out_wav):
    def load(name):
        a, sr = sf.read(os.path.join(stems, name), always_2d=True)
        assert sr == SR
        return a.astype(np.float64)
    music_target = {   # target RMS (dBFS) of each stem while active, before bus
        'low': -24, 'vln': -25, 'trem': -27, 'pizz': -27, 'harp': -27, 'cel': -29, 'glock': -32,
        'fl': -28, 'hn': -25, 'vc': -26, 'timp': -29, 'choir': -31}
    pans = {'low': 0.25, 'vln': -0.25, 'trem': -0.1, 'pizz': 0.15, 'harp': -0.45, 'cel': 0.35, 'glock': 0.2,
            'fl': -0.15, 'hn': 0.1, 'vc': 0.3, 'timp': 0.0, 'choir': 0.0}
    sends = {'low': 0.30, 'vln': 0.35, 'trem': 0.35, 'pizz': 0.30, 'harp': 0.40, 'cel': 0.45, 'glock': 0.45,
             'fl': 0.35, 'hn': 0.35, 'vc': 0.30, 'timp': 0.35, 'choir': 0.5}
    hall = ir(2.8, 2.3, 1.3, 3.5, 0.025)
    forest = ir(1.4, 1.1, 0.6, 1.8, 0.012)
    L = None
    dry = None; wet_in = None
    for p in music_target:
        f = os.path.join(stems, f'stem_{p}.wav')
        if not os.path.exists(f):
            continue
        x = load(f'stem_{p}.wav')
        if L is None:
            L = len(x); dry = np.zeros((L, 2)); wet_in = np.zeros((L, 2))
        x = x / rms_active(x) * 10 ** (music_target[p] / 20)
        x = balance(widen(x, 0.8), pans[p])
        dry += x * (1 - 0.35 * sends[p])
        wet_in += x * sends[p]
    music = dry + convolve(wet_in, hall) * 0.55
    # sound design
    amb = load('sfx_amb.wav'); fx = load('sfx_fx.wav'); foley = load('sfx_foley.wav'); hum = load('sfx_hum.wav')
    amb = amb + convolve(amb, forest) * 0.35
    fx = fx + convolve(fx, forest) * 0.30
    foley = foley + convolve(foley, forest) * 0.15
    t = np.arange(L) / SR
    # ambience ducks slightly under the big musical moments, never disappears
    amb_g = 0.55 - 0.2 * np.clip((t - 14.2) / 1.5, 0, 1) * np.clip((22.0 - t) / 1.0, 0, 1)
    sfx = amb * amb_g[:, None] * 0.8 + fx * 0.85 + foley * 0.35 + hum * 0.9
    mix = music + sfx
    # fades: in over the picture fade-in, out after the title
    fade = np.clip(t / 0.9, 0, 1) ** 1.5 * np.clip((22.98 - t) / 1.5, 0, 1) ** 1.5
    mix *= fade[:, None]
    # gentle high-pass to remove sub rumble
    mix = signal.sosfilt(signal.butter(2, 28, 'high', fs=SR, output='sos'), mix, axis=0)
    meter = pyln.Meter(SR)
    loud = meter.integrated_loudness(mix)
    g_norm = 10 ** ((-16.0 - loud) / 20)
    mix *= g_norm
    if os.environ.get('BUSES'):
        hpf = signal.butter(2, 28, 'high', fs=SR, output='sos')
        for nm, bus in (('music', music), ('amb', amb * amb_g[:, None] * 0.8), ('fx', fx * 0.85), ('foley', foley * 0.35), ('hum', hum * 0.9)):
            sf.write(os.path.join(os.environ['BUSES'], f'bus_{nm}.wav'), (signal.sosfilt(hpf, bus * fade[:, None], axis=0) * g_norm).astype(np.float32), SR, subtype='FLOAT')
    mix = true_peak_limiter(mix, -1.0)
    loud2 = meter.integrated_loudness(mix)
    up = signal.resample_poly(mix, 4, 1, axis=0)
    tp = 20 * np.log10(np.abs(up).max() + 1e-12)
    sf.write(out_wav, mix.astype(np.float32), SR, subtype='PCM_24')
    # also stems of the bus for reference
    print(f'MIX integrated {loud2:.2f} LUFS, true peak {tp:.2f} dBTP, sample peak {20*np.log10(np.abs(mix).max()):.2f} dBFS, length {L/SR:.2f}s')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])

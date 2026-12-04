"""Arrange 'Cat Walk' (Arulo, Mixkit free license) onto the film's beat grid.

Film beat k sits at k*T seconds (T = 60/129.99). The track's own grid was measured with
librosa (least-squares beat fit, residual 17 ms): bar n starts at T0 + 4*n*T.

  film beats  0-15  : silence (prologue, metronome ticks only)
  film beats 16-79  : track bars 8-23  (build 8 bars -> drop at film beat 48)
                      last ~0.30 s get a tape-stop (pitch/speed ramp to zero)
  film beats 80-83  : silence (HOLD)
  film beats 84-99  : track bars 48-51 (drop 2)
  film beats 100-   : track bars 60-   (final hit + natural decay), faded out
"""
import sys
import numpy as np
import librosa
from scipy.io import wavfile

SR = 48000
BPM = 129.99
T = 60.0 / BPM
T0 = 0.724
TOTAL_FRAMES = 1560
FPS = 30

src = sys.argv[1] if len(sys.argv) > 1 else 'audio-src/cat-walk.mp3'
out = sys.argv[2] if len(sys.argv) > 2 else 'public/audio/bgm-arranged.wav'

y, _ = librosa.load(src, sr=SR, mono=False)
if y.ndim == 1:
    y = np.vstack([y, y])
n_total = int(round(TOTAL_FRAMES / FPS * SR))
mix = np.zeros((2, n_total), dtype=np.float64)

def bar_t(n):
    return T0 + 4 * n * T

def fade(seg, fin_ms=3.0, fout_ms=6.0):
    seg = seg.copy()
    a = int(SR * fin_ms / 1000); b = int(SR * fout_ms / 1000)
    if a: seg[:, :a] *= np.linspace(0, 1, a)
    if b: seg[:, -b:] *= np.linspace(1, 0, b)
    return seg

def place(film_beat, track_start, length_s, tape_stop_s=0.0, fade_out_s=0.0):
    i0 = int(round(film_beat * T * SR))
    s0 = int(round(track_start * SR))
    n = int(round(length_s * SR))
    seg = y[:, s0:s0 + n].astype(np.float64)
    n = seg.shape[1]
    if tape_stop_s > 0:
        L = int(tape_stop_s * SR)
        head = seg[:, :n - L]
        # speed ramps 1 -> 0 (quadratic, like a platter losing power)
        u = np.linspace(0, 1, L)
        speed = (1 - u) ** 1.6
        pos = np.cumsum(speed)  # source samples advanced
        pos = (n - L) + pos - pos[0]
        idx = np.arange(y.shape[1])
        tail = np.vstack([np.interp(pos, idx[s0:s0 + n + L] - s0, y[c, s0:s0 + n + L]) for c in range(2)])
        tail *= np.linspace(1, 0, L) ** 0.5
        seg = np.hstack([head, tail])
    if fade_out_s > 0:
        F = int(fade_out_s * SR)
        seg[:, -F:] *= np.linspace(1, 0, F) ** 2
    seg = fade(seg)
    end = min(n_total, i0 + seg.shape[1])
    mix[:, i0:end] += seg[:, :end - i0]

# A: bars 8-23 (64 beats) at film beat 16, tape stop on the last 0.30 s
place(16, bar_t(8), 64 * T, tape_stop_s=0.30)
# C: bars 48-51 (16 beats) at film beat 84
place(84, bar_t(48), 16 * T)
# D: bars 60- at film beat 100, until the film ends, gentle fade on the tail
rest = TOTAL_FRAMES / FPS - 100 * T
place(100, bar_t(60), rest, fade_out_s=2.2)

peak = np.abs(mix).max()
gain = 10 ** (-1.0 / 20) / peak if peak > 0 else 1
mix *= min(1.0, gain)
wavfile.write(out, SR, (mix.T * 32767).astype(np.int16))
print(f'wrote {out}: {n_total / SR:.2f}s peak={20*np.log10(np.abs(mix).max()):.2f} dBFS')
for k in (16, 48, 80, 84, 100):
    print(f'film beat {k:3d} -> {k*T:7.3f}s = frame {k*T*FPS:7.2f}')

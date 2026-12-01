"""Original score for 'Little Light' (composed in code, rendered with sampled
instruments from the MuseScore General soundfont via tinysoundfont).

Writes one stereo stem per instrument to OUT_DIR/stem_<part>.wav (48 kHz float).
Timeline in seconds; picture events: snap 4.542, ember 6.96-7.88, cut to shot 3
at 9.0, firefly light 9.33, shot 4 at 12.0, firefly enters 14.04, kindle 14.21,
shot 5 at 16.0, hop 16.79/17.29/17.75, fade 18.8-19.9, title 20.0-22.0.
"""
import sys, os
import numpy as np
import soundfile as sf
import tinysoundfont

SR = 48000
SF2 = '/home/user/film-assets-ext/soundfont/MuseScore_General.sf2'
END = 24.0

NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def m(name):
    """'F#4' -> midi number."""
    n = NOTE[name[0]]
    i = 1
    if name[i] == '#':
        n += 1; i += 1
    elif name[i] == 'b':
        n -= 1; i += 1
    return 12 * (int(name[i:]) + 1) + n


PROGRAM = {'vln': 49, 'low': 49, 'trem': 44, 'pizz': 45, 'harp': 46, 'cel': 8, 'glock': 9,
           'fl': 73, 'hn': 60, 'vc': 42, 'timp': 47, 'choir': 52}

notes = []      # (t_on, dur, midi, vel, part)
cc = {}         # part -> list of (t, value) for CC11 expression


def N(t, dur, names, vel, part):
    for nm in (names if isinstance(names, (list, tuple)) else [names]):
        notes.append((t, dur, m(nm), vel, part))


def EXPR(part, pts):
    cc.setdefault(part, []).extend(pts)


# ------------------------------------------------------------------ A: alone (0-4.5)
N(0.05, 4.45, ['D2', 'D3'], 62, 'low')
EXPR('low', [(0.0, 22), (1.4, 70), (3.6, 60), (4.4, 40)])
N(0.40, 2.25, ['F4', 'A4'], 46, 'vln')
N(2.60, 1.90, ['F4', 'Bb4'], 46, 'vln')
EXPR('vln', [(0.0, 20), (1.6, 62), (3.8, 55), (4.45, 25)])
N(0.25, 3.0, 'D3', 52, 'harp'); N(0.31, 3.0, 'A3', 46, 'harp')
for t, nm, v in ((0.90, 'A5', 58), (1.55, 'F5', 54), (2.25, 'E5', 52), (3.15, 'D5', 50), (3.85, 'A4', 40)):
    N(t, 1.1, nm, v, 'cel')

# ------------------------------------------------------------------ B: snap, fear, failed ember (4.0-9.0)
N(4.05, 0.50, ['D3', 'Eb3'], 34, 'trem')
EXPR('trem', [(4.0, 30), (4.50, 55)])
S = 4.542
N(S, 0.40, ['D2', 'A2'], 112, 'pizz')
N(S, 0.9, 'D2', 92, 'timp')
N(S, 1.55, ['D4', 'Eb4', 'A4'], 104, 'trem')
EXPR('trem', [(S - 0.01, 127), (S + 0.25, 85), (S + 0.9, 42), (S + 1.5, 30)])
N(5.0, 2.0, ['Bb1', 'Bb2'], 52, 'low')
EXPR('low', [(4.9, 30), (5.6, 58), (6.8, 50), (7.0, 30)])
for t, nm, v in ((5.30, 'D3', 60), (5.62, 'F3', 55), (5.95, 'E3', 58), (6.35, 'D3', 52)):
    N(t, 0.3, nm, v, 'pizz')
# ember attempt: hopeful rising harp + celesta that falls away
for k, nm in enumerate(['D4', 'F4', 'A4', 'D5', 'F5', 'A5']):
    N(6.96 + 0.12 * k, 1.6 - 0.1 * k, nm, 58 + 3 * k, 'harp')
N(7.50, 0.5, 'D6', 48, 'cel'); N(7.64, 0.5, 'F6', 44, 'cel')
N(6.90, 1.05, ['F4', 'A4', 'C5'], 44, 'vln')
EXPR('vln', [(6.85, 25), (7.55, 78), (7.95, 22)])
for t, nm, v in ((7.88, 'A5', 46), (8.04, 'F5', 38), (8.22, 'D5', 30)):
    N(t, 1.0, nm, v, 'cel')
# sigh
N(8.25, 0.42, 'F3', 58, 'vc'); N(8.62, 0.36, 'E3', 54, 'vc'); N(8.92, 1.0, 'D3', 50, 'vc')
N(8.20, 1.3, 'D2', 40, 'low')
EXPR('low', [(8.2, 35), (9.0, 45)])

# ------------------------------------------------------------------ C: a light appears (9.0-12.0)
N(9.00, 3.25, 'A5', 30, 'trem')
EXPR('trem', [(8.95, 30), (10.5, 48), (12.1, 55), (12.25, 20)])
N(9.00, 3.2, ['D2', 'A2'], 46, 'low')
EXPR('low', [(9.0, 40), (12.0, 55), (12.2, 40)])
N(9.36, 2.0, 'F#6', 62, 'glock')
N(9.00, 1.5, ['Bb4', 'D5'], 40, 'vln')
N(10.5, 0.9, ['G4', 'B4', 'D5'], 42, 'vln')
N(11.4, 0.85, ['A4', 'C#5', 'E5'], 44, 'vln')
EXPR('vln', [(9.0, 30), (10.4, 48), (11.4, 58), (12.2, 40)])
for k, nm in enumerate(['D4', 'F#4', 'A4', 'E5']):
    N(10.2 + 0.16 * k, 1.4, nm, 44, 'harp')
for t, d, nm, v in ((10.00, 0.50, 'A5', 56), (10.55, 0.40, 'B5', 58), (11.00, 0.45, 'C#6', 60), (11.50, 0.70, 'D6', 62)):
    N(t, d, nm, v, 'fl')

# ------------------------------------------------------------------ D: hello, kindle (12.0-16.0)
for t, nm, v in ((12.05, 'D4', 56), (12.30, 'F#4', 52), (12.55, 'A4', 55), (12.80, 'F#4', 50), (13.05, 'B4', 54),
                 (13.30, 'A4', 50), (13.55, 'G4', 50), (13.80, 'F#4', 46)):
    N(t, 0.25, nm, v, 'pizz')
for t, nm, v in ((12.42, 'A5', 44), (12.68, 'D6', 42), (13.18, 'F#6', 44), (13.44, 'E6', 40)):
    N(t, 0.7, nm, v, 'cel')
N(12.0, 1.95, 'D3', 40, 'low'); N(12.0, 1.95, ['D5', 'F#5'], 34, 'vln')
EXPR('low', [(12.0, 45), (13.9, 40)]); EXPR('vln', [(12.0, 35), (13.9, 32)])
for k, nm in enumerate(['D5', 'E5', 'F#5', 'G5', 'A5', 'B5', 'C#6', 'D6']):
    N(13.05 + 0.075 * k, 0.9, nm, 44 + 2 * k, 'harp')
N(13.90, 0.65, 'E6', 32, 'vln')                  # held breath as the firefly slips inside
K = 14.21
N(K, 2.1, ['D2', 'D3'], 72, 'low')
EXPR('low', [(K, 35), (K + 0.9, 112), (K + 1.9, 100)])
N(K + 0.04, 2.0, ['D4', 'F#4', 'A4', 'E5'], 66, 'vln')
EXPR('vln', [(K, 28), (K + 0.9, 112), (K + 1.9, 104)])
N(K, 1.2, 'D2', 58, 'timp')
scale = ['D3', 'E3', 'F#3', 'G3', 'A3', 'B3', 'C#4', 'D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C#5', 'D5', 'E5', 'F#5', 'G5', 'A5', 'B5', 'C#6', 'D6']
for k, nm in enumerate(scale):
    N(K + 0.032 * k, 1.4, nm, 48 + int(32 * k / len(scale)), 'harp')
N(K + 0.40, 1.6, ['D4', 'A4'], 62, 'hn')
EXPR('hn', [(K + 0.3, 40), (K + 1.0, 100), (16.0, 95)])
for t, d, nm, v in ((15.10, 0.34, 'F#4', 80), (15.45, 0.30, 'A4', 82), (15.76, 0.55, 'D5', 86)):
    N(t, d, nm, v, 'hn')
rng = np.random.default_rng(11)
pent = ['D6', 'E6', 'F#6', 'A6', 'B6', 'D7']
t = K + 0.30
while t < 15.85:
    N(t, 0.8, pent[rng.integers(0, len(pent))], int(rng.integers(34, 54)), 'glock' if rng.random() < 0.4 else 'cel')
    t += rng.uniform(0.11, 0.21)

# ------------------------------------------------------------------ E: little light theme (16.0-20.0)
melody = [(16.05, 0.42, 'A4'), (16.50, 0.38, 'D5'), (16.90, 0.33, 'E5'), (17.25, 0.68, 'F#5'), (17.95, 0.33, 'E5'),
          (18.30, 0.33, 'D5'), (18.65, 0.38, 'B4'), (19.05, 0.42, 'A4'), (19.50, 2.2, 'D5')]
for t_, d, nm in melody:
    N(t_, d, nm, 80, 'hn')
EXPR('hn', [(16.0, 90), (19.4, 96), (20.6, 70), (21.8, 20)])
for t_, d, nm in melody[:-1]:
    N(t_, d, nm, 40, 'fl')                       # flute doubles softly (octave below is implied by horn)
harm = [(16.0, 0.9, ['D3', 'A3'], ['F#4', 'A4']), (16.9, 1.0, ['G2', 'D3'], ['G4', 'B4']),
        (17.9, 0.7, ['B2', 'F#3'], ['B3', 'D4', 'F#4']), (18.6, 0.5, ['G2', 'D3'], ['G4', 'B4', 'D5']),
        (19.1, 0.4, ['A2', 'E3'], ['C#4', 'G4']), (19.5, 3.1, ['D2', 'A2', 'D3'], ['F#4', 'A4', 'D5'])]
for t_, d, lo, hi in harm:
    N(t_, d + 0.05, lo, 62, 'low'); N(t_, d + 0.05, hi, 56, 'vln')
EXPR('low', [(16.0, 85), (19.4, 92), (20.2, 100), (21.5, 60), (22.6, 0)])
EXPR('vln', [(16.0, 78), (19.4, 90), (20.2, 98), (21.5, 55), (22.6, 0)])
for t_, ch in ((16.9, ['G3', 'B3', 'D4', 'G4']), (17.9, ['B3', 'D4', 'F#4', 'B4']), (18.6, ['G3', 'B3', 'D4', 'G4']),
               (19.5, ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5'])):
    for k, nm in enumerate(ch):
        N(t_ + 0.07 * k, 1.5, nm, 48, 'harp')
N(16.79, 0.5, 'A5', 52, 'glock'); N(16.87, 0.5, 'D6', 54, 'glock'); N(16.95, 0.7, 'F#6', 56, 'glock')
N(17.29, 0.3, ['D3', 'A3'], 62, 'pizz'); N(17.75, 0.3, 'A3', 48, 'pizz')
t = 17.4
while t < 19.6:
    N(t, 0.9, pent[rng.integers(0, len(pent))], int(rng.integers(28, 42)), 'cel')
    t += rng.uniform(0.17, 0.30)

# ------------------------------------------------------------------ F: title (20.0-22.0+)
N(19.5, 3.1, ['D4', 'F#4', 'A4'], 44, 'choir')
EXPR('choir', [(19.5, 20), (20.4, 70), (21.8, 45), (22.6, 0)])
for t_, nm in ((20.30, 'A6'), (20.80, 'F#6'), (21.40, 'D6')):
    N(t_, 1.6, nm, 42, 'cel')
for k, nm in enumerate(['D2', 'A2', 'D3', 'F#3', 'A3', 'D4']):
    N(19.5 + 0.06 * k, 2.5, nm, 50, 'harp')


def render_part(part):
    syn = tinysoundfont.Synth(samplerate=SR)
    sfid = syn.sfload(SF2)
    syn.program_select(0, sfid, 0, PROGRAM[part])
    ev = []
    for (t, d, k, v, p) in notes:
        if p == part:
            ev.append((t, 1, k, v)); ev.append((t + d, 0, k, 0))
    if part in cc:
        pts = sorted(cc[part])
        ts = np.arange(0, END, 0.02)
        vals = np.interp(ts, [p[0] for p in pts], [p[1] for p in pts])
        for t, v in zip(ts, vals):
            ev.append((t, 2, 11, int(np.clip(v, 0, 127))))
    else:
        ev.append((0.0, 2, 11, 127))
    ev.append((0.0, 2, 7, 110))
    ev.sort(key=lambda e: (e[0], -e[1] if e[1] != 2 else -3))
    out = []; cur = 0
    for (t, kind, a, b) in ev:
        s = int(round(t * SR))
        if s > cur:
            buf = syn.generate(s - cur)
            out.append(np.frombuffer(buf, dtype=np.float32).reshape(-1, 2).copy()); cur = s
        if kind == 1:
            syn.noteon(0, a, b)
        elif kind == 0:
            syn.noteoff(0, a)
        else:
            syn.control_change(0, a, b)
    tail = int(END * SR) - cur
    if tail > 0:
        out.append(np.frombuffer(syn.generate(tail), dtype=np.float32).reshape(-1, 2).copy())
    return np.concatenate(out, 0)[:int(END * SR)]


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    parts = sorted(set(p for *_, p in notes))
    for p in parts:
        a = render_part(p)
        sf.write(os.path.join(out, f'stem_{p}.wav'), a, SR, subtype='FLOAT')
        print(p, a.shape, 'peak', float(np.abs(a).max()))

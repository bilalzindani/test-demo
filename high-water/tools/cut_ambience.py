#!/usr/bin/env python3
"""Single bird calls, grass steps and long wind and sea takes, cut from CC0 Freesound recordings after tools/cut_sounds.py has run.
usage: python3 -I tools/cut_ambience.py <birds_dir> <wind_dir> <first_raw_dir> <sfx_dir>
Birds are kept as separate calls, never as a loop: the game places each one in the air, seldom, and never the same twice running.
Nothing is generated: the recordings are only trimmed, filtered, levelled and faded."""
import json, os, subprocess, sys, numpy as np
BIRDS, WIND, RAW, OUT = sys.argv[1:5]; SR = 44100
def load(f, ch=1, af='anull'): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', af, '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, ch)
memo = {}
def call(n, t, L, hp, fi=0.05, fo=0.22, pk=0.8):
    k = (n, hp)
    if k not in memo: memo[k] = load(f'{BIRDS}/{n}.mp3', 1, f'highpass=f={hp}:p=2,highpass=f={hp}:p=2,afftdn=nr=14:nf=-32:tn=1')[:, 0]
    x = memo[k][int(t * SR):int((t + L) * SR)].copy(); a, b = int(fi * SR), int(fo * SR); x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2; x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x * pk / np.abs(x).max()
def steps(f, k, L, gap, hp=60):
    a = load(f, 1, f'highpass=f={hp}')[:, 0]; n = int(.012 * SR); e = np.sqrt(np.convolve(a ** 2, np.ones(n) / n, 'same') + 1e-12); q = e.copy(); G = int(gap * SR); c = []
    while len(c) < k * 2 and q.max() > e.max() * .15:
        i = int(np.argmax(q)); q[max(0, i - G):i + G] = 0; s = i - int(.05 * SR)
        if s > 0 and s + int(L * SR) < len(a): c.append((s, e[i]))
    m = np.median([v for _, v in c]); c.sort(key=lambda v: abs(np.log(v[1] / m))); r = []
    for s, _ in c[:k]: x = a[s:s + int(L * SR)].copy(); f0, f1 = int(.008 * SR), int(.16 * SR); x[:f0] *= np.linspace(0, 1, f0); x[-f1:] *= np.linspace(1, 0, f1) ** 1.4; r.append(x * .75 / np.abs(x).max())
    assert len(r) == k, (f, len(r)); return r
g = lambda n, t, L: call(n, t, L, 550); c = lambda n, t, L: call(n, t, L, 330); s = lambda n, t, L: call(n, t, L, 1900, .12, .3)
C = {
 'gull': [g('gu10', 1.4, 1.0), g('gu10', 2.72, 1.05), g('gu10', 4.0, .62), g('gu10', 5.42, .62), g('gu11', 3.38, .5), g('gu11', 4.0, .6), g('gu11', 5.5, .75), g('gu11', 6.8, .65), g('gu11', 7.95, .55), g('gu6', 8.05, .55), g('gu5', 13.85, .55), g('gu5', 20.85, .6)],
 'mew': [g('gu6', .22, 1.5), g('gu6', 2.55, 1.4), g('gu6', 18.95, 1.2), g('gu12', 14.4, 1.1), g('gu12', 18.5, 1.25), g('gu12', 33.0, 1.1)],
 'crow': [c('cr1', 1.14, 1.0), c('cr1', 1.92, .85), c('cr2', .22, .62), c('cr2', 2.5, .55), c('cr2', 3.65, .75), c('cr5', 3.88, .5), c('cr5', 5.0, .5), c('cr5', 6.5, .55), c('cr6', 0, .95)],
 'song': [s('ro1', 2.9, 2.1), s('ro1', 7.4, 2.3), s('ro1', 14.6, 1.7), s('ro1', 26.5, 1.9), s('ro1', 32.2, 2.3), s('ro1', 40.4, 2.0), s('ch2', 1.7, 2.3), s('ch2', 19.8, 2.3), s('ch2', 33.0, 2.1), s('wr1', 2.4, 4.4), s('wr1', 19.7, 3.8)],
 'grass': steps(f'{WIND}/gr3.mp3', 11, .36, .3) + steps(f'{WIND}/gr1.mp3', 11, .46, .45, 120) }
meta = json.load(open(f'{OUT}/sfx.json')); parts, at = [np.zeros(int(.15 * SR), np.float32)], int(.15 * SR); GAP = int(.05 * SR)
for k, vs in C.items():
    L = []
    for v in vs: L.append([round(at / SR, 5), round(len(v) / SR, 4)]); parts += [v, np.zeros(GAP, np.float32)]; at += len(v) + GAP
    meta['clips'][k] = ['field', L]
x = np.concatenate(parts).astype(np.float32); f = int(np.argmax(np.abs(x) > .3)); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', f'{OUT}/field.mp3'], input=x.tobytes(), check=True); meta['sheets']['field'] = [round(at / SR, 2), round(f / SR, 5)]; assert f / SR < .95, f / SR
# long takes; the game wanders about in them instead of looping
def take(name, f, t, L, rms, k=96, af='anull'):
    x = load(f, 2, af)[int(t * SR):int((t + L) * SR)].copy(); x -= x.mean(0)
    n = SR * 3; c = np.concatenate([[0], np.cumsum((x.astype(np.float64) ** 2).mean(1))]); i = np.arange(len(x)); a, b = np.maximum(i - n, 0), np.minimum(i + n, len(x)); w = np.sqrt((c[b] - c[a]) / (b - a)) + 1e-6; x *= ((np.median(w) / w) ** .45)[:, None]  # ride the level a little
    x *= rms / np.sqrt((x ** 2).mean()); m = np.abs(x).max(); x = np.tanh(x / .9) * .9 if m > .95 else x; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{k}k', f'{OUT}/{name}.mp3'], input=np.ascontiguousarray(x, np.float32).tobytes(), check=True); meta['loops'][name] = [0, L]
r0 = float(np.sqrt((load(f'{OUT}/wind_trees.mp3', 2) ** 2).mean())) if meta['loops']['wind_trees'][1] == 60 else .1
take('wind_trees', f'{WIND}/wt2.mp3', 95, 110, r0); take('storm', f'{RAW}/wind2.mp3', 1, 82, .16); take('sea', f'{RAW}/wave1.mp3', 2, 80, .12); take('grasswind', f'{WIND}/wg1.mp3', 10, 100, .1, 80, 'highpass=f=140')
json.dump(meta, open(f'{OUT}/sfx.json', 'w'), separators=(',', ':')); print(r0, meta['sheets']['field'], {k: os.path.getsize(f'{OUT}/{k}.mp3') // 1024 for k in ('field', 'wind_trees', 'storm', 'sea', 'grasswind')})

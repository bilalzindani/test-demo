#!/usr/bin/env python3
"""Outboard motor, water along a hull, planks breaking, and the camera and slow-motion sounds, cut from CC0 Freesound recordings after tools/cut_ambience.py has run.
usage: python3 -I tools/cut_boats.py <engine_dir> <water_dir> <sfx_dir>
Nothing is generated: the recordings are only trimmed, filtered, levelled and faded; the end of each engine take is blended into its start so that it can run on."""
import json, os, subprocess, sys, numpy as np
ENG, WAT, OUT = sys.argv[1:4]; SR = 44100; PAD = .12
def load(f, ch=1, af='anull'): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', af, '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, ch)
def save(n, x, ch, k): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{k}k', f'{OUT}/{n}.mp3'], input=np.ascontiguousarray(x, np.float32).tobytes(), check=True)
meta = json.load(open(f'{OUT}/sfx.json'))
def loop(name, f, t, L, rms, ch=1, k=72, xf=2.0, af='highpass=f=35'):
    a = load(f, ch, af); X, s, n = int(xf * SR), int(t * SR), int(L * SR); x = a[s:s + n + X].copy(); assert len(x) == n + X, (name, len(a) / SR)
    w = SR; c = np.concatenate([[0], np.cumsum((x.astype(np.float64) ** 2).mean(1))]); i = np.arange(len(x)); p, q = np.maximum(i - w, 0), np.minimum(i + w, len(x)); e = np.sqrt((c[q] - c[p]) / (q - p)) + 1e-6; x *= ((np.median(e) / e) ** .7)[:, None].astype(np.float32)
    u = np.linspace(0, np.pi / 2, X)[:, None]; y = x[:n].copy(); y[:X] = x[:X] * np.sin(u) + x[n:] * np.cos(u); y -= y.mean(0); y *= rms / np.sqrt((y ** 2).mean()); m = np.abs(y).max(); y = np.tanh(y / .9) * .9 if m > .95 else y; P = int(PAD * SR); save(name, np.concatenate([y[-P:], y, y[:P]]), ch, k); meta['loops'][name] = [PAD, L]
loop('eng_idle', f'{WAT}/idle.mp3', 14.5, 18, .16); loop('eng_low', f'{ENG}/low.mp3', 14, 22, .16); loop('eng_high', f'{ENG}/high.mp3', 40, 26, .17); loop('bow', f'{WAT}/bow.mp3', 12, 28, .12, 2, 88)
def cut(f, t, L, fi=.004, fo=.25, pk=.85, hp=40): x = load(f, 1, f'highpass=f={hp}')[:, 0][int(t * SR):int((t + L) * SR)].copy(); a, b = int(fi * SR), min(int(fo * SR), len(x) // 2); x[:a] *= np.linspace(0, 1, a); x[-b:] *= np.linspace(1, 0, b) ** 1.4; return x * pk / np.abs(x).max()
def peaks(f, k, L, gap, hp=60):
    a = load(f, 1, f'highpass=f={hp}')[:, 0]; n = int(.03 * SR); e = np.sqrt(np.convolve(a ** 2, np.ones(n) / n, 'same') + 1e-12); r = []; G = int(gap * SR)
    while len(r) < k:
        i = int(np.argmax(e)); e[max(0, i - G):i + G] = 0; s = i - int(.12 * SR)
        if s < 0 or s + int(L * SR) > len(a): continue
        x = a[s:s + int(L * SR)].copy(); f0, f1 = int(.03 * SR), int(.35 * SR); x[:f0] *= np.linspace(0, 1, f0); x[-f1:] *= np.linspace(1, 0, f1) ** 1.4; r.append(x * .8 / np.abs(x).max())
    return r
dur = lambda f: len(load(f)) / SR
def onset(f, hp=60): x = np.abs(load(f, 1, f'highpass=f={hp}')[:, 0]); return max(0, int(np.argmax(x > .12 * x.max())) / SR - .02)  # where the first real sound begins
C = {'planks': [cut(f'{WAT}/crack.mp3', onset(f'{WAT}/crack.mp3'), min(2.6, dur(f'{WAT}/crack.mp3') - onset(f'{WAT}/crack.mp3') - .02), fo=.6)], 'engstart': [cut(f'{WAT}/idle.mp3', 5.4, 2.9, .05, .9)], 'slap': peaks(f'{WAT}/slap.mp3', 5, 1.0, 1.0), 'lap': peaks(f'{ENG}/lap.mp3', 6, 1.6, 2.0), 'shutter': [cut(f'{WAT}/shutter.mp3', onset(f'{WAT}/shutter.mp3'), min(1.6, dur(f'{WAT}/shutter.mp3') - onset(f'{WAT}/shutter.mp3') - .02), fo=.3, hp=80)], 'ramp': [cut(f'{WAT}/ramp.mp3', 0, min(4.1, dur(f'{WAT}/ramp.mp3') - .02), .02, .8, hp=25)]}
parts, at, GAP = [np.zeros(int(.15 * SR), np.float32)], int(.15 * SR), int(.05 * SR)
for k, vs in C.items():
    L = []
    for v in vs: L.append([round(at / SR, 5), round(len(v) / SR, 4)]); parts += [v, np.zeros(GAP, np.float32)]; at += len(v) + GAP
    meta['clips'][k] = ['boat', L]
x = np.concatenate(parts).astype(np.float32); f = int(np.argmax(np.abs(x) > .3)); save('boat', x[:, None], 1, 96); meta['sheets']['boat'] = [round(at / SR, 2), round(f / SR, 5)]; assert f / SR < .95, f / SR
json.dump(meta, open(f'{OUT}/sfx.json', 'w'), separators=(',', ':')); print(meta['sheets']['boat'], {k: os.path.getsize(f'{OUT}/{k}.mp3') // 1024 for k in ('boat', 'eng_idle', 'eng_low', 'eng_high', 'bow')})

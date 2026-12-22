#!/usr/bin/env python3
"""Cut CC0 Freesound recordings into the clips the game plays.
usage: python3 tools/cut_sounds.py <raw_dir> <low_water_sfx_dir> <out_dir>
One-shots are packed into a few sheets (the page lines them up by the first loud sample, so decoder padding does not matter); loops and long pieces get files of their own.
Nothing is generated: every sample comes out of a recording and is only trimmed, levelled and faded."""
import json, os, subprocess, sys, shutil, numpy as np
from concurrent.futures import ThreadPoolExecutor
RAW, LW, OUT = sys.argv[1:4]; SR = 44100; os.makedirs(OUT, exist_ok=True); memo = {}
def load(n, ch=1):
    if (n, ch) not in memo:
        a = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{RAW}/{n}.mp3', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-'], capture_output=True, check=True).stdout; memo[(n, ch)] = np.frombuffer(a, np.float32).reshape(-1, ch).copy()
    return memo[(n, ch)]
def env(a, w=0.004): n = max(1, int(SR * w)); return np.sqrt(np.convolve(a ** 2, np.ones(n) / n, 'same'))
def cut(src, t, L, pk=0.9, on=True, pre=0.003, hp=0):
    a = load(src)[:, 0]
    if on: # start on the attack itself
        i0 = max(0, int((t - 0.12) * SR)); w = np.abs(a[i0:i0 + int(0.6 * SR)]); m = w.max(); i = i0 + int(np.argmax(w > m * 0.18)); s = max(0, i - int(pre * SR))
    else: s = int(t * SR)
    x = a[s:s + int(L * SR)].copy(); x -= x.mean(); n = len(x); f = min(n // 2, int(SR * min(0.25, L * 0.35))); x[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
    if not on: g = min(n // 4, int(SR * 0.02)); x[:g] *= np.linspace(0, 1, g)
    return x / (np.abs(x).max() + 1e-9) * pk
def auto(src, k, L, pk=0.8, gap=0.25, t0=0, t1=1e9):  # the k cleanest separate hits in a take
    a = load(src)[:, 0]; a = a[int(t0 * SR):int(min(t1, len(a) / SR) * SR)]; e = env(a, 0.01); c = []; q = e.copy(); G = int(gap * SR)
    while len(c) < k * 3 and q.max() > e.max() * 0.12:
        i = int(np.argmax(q)); q[max(0, i - G):i + G] = 0; s = max(0, i - int(0.03 * SR))
        if s + int(L * SR) < len(a): c.append((s, e[i]))
    c.sort(key=lambda v: abs(np.log(v[1] / np.median([b for _, b in c])))); return [cut(src, t0 + s / SR, L, pk, on=False) for s, _ in c[:k]]
C = cut
S = {
 'guns': {
  'pistol': [C('g9set', t, 1.5) for t in (82.2, 86.2, 93.1)], 'm1911': [C('gp220', 0, .95), C('g1911', 0, .5), C('g9set', 6.9, 1.6)], 'smg': [C('gcolt', t, 1.0) for t in (.1, 1.45, 2.7, 3.95)],
  'shotgun': [C('gmoss', .05, 1.12), C('gsg20', .7, 2.2), C('g870', 0, .85)], 'akm': [C('gak1', 0, 1.35), C('gak2', 0, 1.5), C('gsaiga', 0, 1.35)], 'l1a1': [C('gd4', 0, 1.6), C('gar50', .58, 1.9), C('g308', 2.35, 1.2)], 'rifle': [C('gd6', .05, 3.2), C('gd3', .08, 3.2)],
  'far': [C('gd1', 0, 2.4), C('gd2', 0, 3.2), C('gd5', 0, 3.0), C('greal', 23.4, 2.6), C('greal', 27.7, 2.8)],
  'boom': [C('ex1', .78, 5.0), C('ex2', 0, 4.0), C('ex3', 0, 1.9)], 'boomfar': [C('exd2', .3, 2.5), C('exd2', 3.75, 1.0), C('exd2', 7.8, 2.6), C('exd3', 0, 2.6)] },
 'hits': {
  'crack': [C('fly1', 0, .08), C('fly2', 0, .36), C('fly3', .57, .6)], 'ric': [C('ric3', t, .45) for t in (0, .97)] + [C('ric3', 1.6, .7), C('ric2', 0, .45), C('fly4', 2.66, .6, on=False)],
  'concrete': [C('impc', 0, .4)] + [C('imp1', t, .32) for t in (6.55, 7.85, 8.9, 9.8, 10.4, 11.0, 12.0)], 'metal': [C('impm', .15, .8), C('small', .13, .3), C('ammo2', 2.7, .3), C('ammo2', 4.35, .3)], 'wood': [C('impw', 0, .22)] + [C('axe', t, .3) for t in (.3, 1.85, 3.4, 5.8)], 'dirt': [C('impd1', .28, .2), C('impd2', .3, .2), C('fall2', .58, .3)] + auto('fsrun', 2, .22, .9), 'water': [C('impwat', t, .8) for t in (.95, 2.75, 4.2, 5.5, 6.9, 8.6)], 'flesh': [C('flesh1', .38, .3), C('flesh1', 1.66, .3), C('flesh2', 0, .24), C('flesh3', .18, .42)], 'glass': [C('gl1', .32, .6), C('gl4', 1.0, .95), C('gl4', 6.7, .85), C('gl3', 0, 2.2)],
  'case': [C('case1', t, L) for t, L in ((.1, .95), (2.45, .7), (4.4, .8), (6.8, .7))] + [C('case2', .4, 1.2)], 'shellcase': [C('case3', 0, 1.0)], 'fall': [C('fall1', 0, 1.45, on=False), C('fall2', .58, .5), C('fall3', .05, .78)], 'swing': [C('sw1', 0, .16, .6), C('sw2', .42, .28, .6, on=False), C('sw3', 1.75, .3, .6, on=False)],
  'splash': [C('spl1', 0, 2.1), C('spl2', 0, 1.65), C('spl3', 0, 1.9)], 'plip': [C('spl4', t, .5) for t in (.1, 1.75, 5.4, 8.7, 10.0)], 'swim': auto('swim1', 6, 1.1, .7, .8, 3, 40) },
 'foley': {
  'magout': [C('rak', .02, .5)], 'magin': [C('rak', .83, .48)], 'charge': [C('rrifle', 1.27, .72, on=False)], 'smgout': [C('ruzi', 0, .46)], 'smgin': [C('ruzi', 1.55, .66)], 'smgbolt': [C('ruzi', 2.93, .34), C('ruzi', 3.36, .34)], 'pisout': [C('rpist', .3, .4)], 'pisin': [C('rpist', 1.3, .47)], 'slide': [C('rpist', 2.3, .38)],
  'bolt': [C('rmosin', .05, 1.45), C('rmosin', 1.8, 1.45), C('rmosin', 5.6, 1.5)], 'sgopen': [C('rsg', 1.42, .6)], 'sgclose': [C('rsg', 3.16, .6)], 'shell': [C('rbolt', 3.05, .5), C('ammo1', .3, .4)], 'dry': [C('dryr', 0, .32, .6), C('dryp', 0, .14, .6)], 'pin': [C('pin', 2.35, 1.3, .7, on=False)], 'tink': [C('small', .13, .3), C('small', .4, .5)],
  'dooro': [C('door2', .75, .75), C('door1', .75, 1.35, on=False)], 'doorc': [C('door1', 4.4, .9), C('door2', 2.78, 1.2)], 'dooro_m': [C('doorm', .05, 1.6, on=False)], 'doorc_m': [C('doorm', 5.5, 2.2)], 'latch': [C('latch', .45, .4), C('latch', 1.1, .4)],
  'chute': [C('para3', .35, 1.15, on=False), C('para3', 2.27, 1.2, on=False)], 'cloth': [C('cloth1', 0, .4, .5, on=False), C('cloth1', .75, .35, .5, on=False), C('cloth1', 1.05, .5, .5, on=False)], 'zip': [C('zip', t, .5, .5, on=False) for t in (1.0, 2.0, 3.25)], 'ammo': [C('ammo1', .2, .6), C('ammo1', 8.4, .5), C('ammo1', 13.0, .6), C('ammo1', 27.8, .6)], 'pills': [C('pills', .1, .6, .7, on=False)], 'tape': [C('tape', 0, .16, .7, on=False), C('tape', .58, .2, .7, on=False)], 'gunup': [C('rrifle', 0, .3), C('rrifle', .56, .34)],
  'grass': [C('fsgrass2', t, .3, .7) for t in (.05, .77, 1.5, 2.27, 3.05, 3.8)], 'dirt2': auto('fsrun', 8, .28, .8), 'painm': [C('pm3', t, L, .8, on=False) for t, L in ((.12, .32), (.66, .5), (1.36, .42), (2.65, .5), (3.38, .3), (3.86, .52))], 'diem': [C('pm3', t, L, .8, on=False) for t, L in ((4.5, .7), (5.32, .82), (6.76, .76))] + [C('pm1', 1.05, 1.45, .8, on=False)], 'painf': [C('pfset', t, L, .8, on=False) for t, L in ((6.7, .62), (9.45, .62), (15.75, .62), (16.8, .48), (19.05, .75), (21.85, .52))] + [C('pf2', .2, .38, .8, on=False)], 'dief': [C('pfset', 20.25, 1.08, .8, on=False), C('pfset', 17.82, .82, .8, on=False), C('pfb', .33, .68, .8, on=False)], 'bell': [C('bell2', 1.0, 4.4, .8), C('bell2', 14.2, 4.4, .8)] },
 'rooms': { 'ir_room': [C('irroom', 0, .5)], 'ir_hall': [C('irhall', 0, 1.6), C('irhall2', 0, 2.0)], 'ir_out': [C('irout', 0, 1.25)] }, # recorded echoes of real places
}
# steps cut earlier for the baths: evenly spaced in their files
old = json.load(open(f'{LW}/sfx.json')); S['steps'] = {}
for n in ['concrete', 'tile', 'gravel', 'debris', 'dirt', 'metal', 'ladder', 'water', 'water2', 'wood', 'glass']:
    a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{LW}/step_{n}.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32); q = old['step_' + n]; L = int(q['slot'] * SR); S['steps']['st_' + n] = []
    for i in range(q['n']): x = a[i * L:(i + 1) * L][:int(.46 * SR)].copy(); x[-3000:] *= np.linspace(1, 0, 3000); S['steps']['st_' + n].append(x / (np.abs(x).max() + 1e-9) * .8)
meta = {'sheets': {}, 'clips': {}, 'loops': {}}; GAP = int(.05 * SR); LEAD = int(.15 * SR)
for sh, clips in S.items():
    parts, at = [np.zeros(LEAD, np.float32)], LEAD
    for k, vs in clips.items():
        L = []
        for v in vs: L.append([round(at / SR, 5), round(len(v) / SR, 4)]); parts += [v, np.zeros(GAP, np.float32)]; at += len(v) + GAP
        meta['clips'][k] = [sh, L]
    x = np.concatenate(parts).astype(np.float32); f = int(np.argmax(np.abs(x) > .3)); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', f'{OUT}/{sh}.mp3'], input=x.tobytes(), check=True); meta['sheets'][sh] = [round(at / SR, 2), round(f / SR, 5)]
PAD = 0.12
def save(name, x, k): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(x.shape[1]), '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{k}k', f'{OUT}/{name}.mp3'], input=np.ascontiguousarray(x, np.float32).tobytes(), check=True)
def loop(name, src, t, L, rms=0.12, ch=2, k=96, xf=1.5): # the end is blended into the start; a little of the join is repeated at both ends so that padding does not matter
    a = load(src, ch); X = int(xf * SR); s = int(t * SR); n = int(L * SR); x = a[s:s + n + X].copy(); assert len(x) == n + X, (name, len(a) / SR); u = np.linspace(0, np.pi / 2, X)[:, None]; y = x[:n].copy(); y[:X] = x[:X] * np.sin(u) + x[n:] * np.cos(u); y -= y.mean(0); y *= rms / (np.sqrt((y ** 2).mean()) + 1e-9); m = np.abs(y).max(); y = np.tanh(y / .9) * .9 if m > .95 else y; P = int(PAD * SR); save(name, np.concatenate([y[-P:], y, y[:P]]), k); meta['loops'][name] = [PAD, L]
def long(name, src, t, L, pk=0.9, k=96, fi=.05, fo=1.5): x = load(src)[int(t * SR):int((t + L) * SR)].copy(); x *= pk / np.abs(x).max(); a, b = int(fi * SR), int(fo * SR); x[:a] *= np.linspace(0, 1, a)[:, None]; x[-b:] *= np.linspace(1, 0, b)[:, None] ** 1.5; save(name, x, k); meta['loops'][name] = [0, 0]
J = [lambda: loop('rain', 'rain1', 0, 14, .12, xf=1.2), lambda: loop('roof', 'rain3', 5, 24, .12), lambda: loop('storm', 'wind2', 2, 60, .16), lambda: loop('surf', 'wave2', 2, 46, .12), lambda: loop('sea', 'wave1', 4, 40, .12), lambda: loop('gulls', 'gull', 2, 50, .08, 1, 64), lambda: loop('rush', 'wind4', .5, 17, .2), lambda: loop('flap', 'flap1', .5, 10, .14, 1, 80, 1.0), lambda: loop('ship', 'ship1', 1.0, 8.5, .16, 1, 80, 1.5), lambda: loop('hiss', 'gasg', .6, 6.4, .14, 1, 80, .8), lambda: loop('heart', 'heart', .22, 9.76, .14, 1, 64, .1),
     lambda: long('thunder1', 'th1', .5, 13), lambda: long('thunder2', 'th2', 2.0, 15), lambda: long('thunder3', 'th4', 2.5, 16), lambda: long('thunder4', 'th3', 7.6, 12), lambda: long('horn', 'horn', 0, 7.8, .8)]
for j in J: j()
# the siren winds up, holds a while and runs down
x = load('siren2')[:, 0]; a, b = x[:int(9 * SR)].copy(), x[int(36.5 * SR):int(50 * SR)].copy(); F = int(1.2 * SR); u = np.linspace(0, np.pi / 2, F); y = np.concatenate([a[:-F], a[-F:] * np.cos(u) + b[:F] * np.sin(u), b[F:]]); y[-SR:] *= np.linspace(1, 0, SR); save('siren', (y / np.abs(y).max() * .8)[:, None], 80); meta['loops']['siren'] = [0, 0]
# breath and quiet places were already cut for the baths
for n in ['breath_calm', 'breath_run', 'breath_heavy', 'wind_trees', 'amb_birds', 'amb_hall']: shutil.copy(f'{LW}/{n}.mp3', f'{OUT}/{n}.mp3'); meta['loops'][n] = [0, old[n]['len']]
json.dump(meta, open(f'{OUT}/sfx.json', 'w'), separators=(',', ':')); print(meta['sheets'], sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'kB')

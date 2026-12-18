#!/usr/bin/env python3
"""Cut the downloaded CC0 Freesound recordings into game-ready files.

usage: python3 tools/process_audio.py <raw_dir> <out_dir>

- one-shot sprites (footsteps per surface, drips): individual events found by
  onset detection, level-matched, packed at fixed slots in one file each
- seamless loops (ambiences, breathing, showers, fire, hum): a stretch of the
  recording whose tail is cross-faded into its head
Nothing is synthesised: every sample comes from the recordings.
"""
import json, os, subprocess, sys
import numpy as np

SR = 44100
RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)


def load(name, ch=1):
    cmd = ['ffmpeg', '-v', 'error', '-i', os.path.join(RAW, name + '.mp3'), '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-']
    a = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32)
    return a.reshape(-1, ch).copy()


def save(name, a, kbps=96):
    ch = a.shape[1]
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-i', '-',
           '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', os.path.join(OUT, name + '.mp3')]
    subprocess.run(cmd, input=np.ascontiguousarray(a, dtype=np.float32).tobytes(), check=True)


def rms(a):
    return float(np.sqrt(np.mean(a.astype(np.float64) ** 2)) + 1e-9)


def envelope(m, win=0.01):
    n = max(1, int(SR * win))
    e = np.sqrt(np.convolve(m ** 2, np.ones(n) / n, mode='same'))
    return e


def onsets(m, min_gap=0.32, thresh_db=-26):
    e = envelope(m, 0.006)
    peak = np.percentile(e, 99.7)
    th = peak * 10 ** (thresh_db / 20)
    # rising edges of a fast envelope over a slow one
    slow = envelope(m, 0.12)
    cand = np.where((e > th) & (e > slow * 2.2))[0]
    res, last = [], -1e9
    for i in cand:
        if i - last > min_gap * SR:
            res.append(i)
        last = i if i - last > min_gap * SR else last
    return res, e


def one_shots(src, n, length=0.55, gap=0.32, pre=0.025, thresh_db=-26, skip=0.0):
    a = load(src)[:, 0]
    a = a[int(skip * SR):]
    ons, _ = onsets(a, gap, thresh_db)
    env = envelope(a, 0.01)
    L = int(length * SR)
    cands, used = [], set()
    for o in ons:
        # re-anchor on the loudest moment just after the detected onset
        w = env[o:o + int(0.3 * SR)]
        if len(w) == 0:
            continue
        pk_i = o + int(np.argmax(w))
        s = max(0, pk_i - int(pre * SR))
        if s // int(0.2 * SR) in used or s + L > len(a):
            continue
        seg_env = env[s:s + L]
        main = env[pk_i]
        # reject double events (a second footstep inside the window)
        tail = seg_env[int(0.16 * SR):]
        if len(tail) and np.max(tail) > main * 0.45:
            continue
        before = env[max(0, s - int(0.1 * SR)):s]
        q = main / (np.median(before) + 1e-4) if len(before) else 1.0
        used.add(s // int(0.2 * SR))
        cands.append((q, main, a[s:s + L].copy()))
    if len(cands) < n:
        print('  warning:', src, 'only', len(cands), 'clean events')
    if not cands:
        raise SystemExit('no onsets in ' + src)
    cands.sort(key=lambda c: -c[0])
    chosen = cands[: max(n * 2, n)]
    med = np.median([c[1] for c in chosen])
    chosen = sorted(chosen, key=lambda c: abs(np.log(c[1] / med)))[:n]
    out = []
    for _, main, seg in chosen:
        seg = seg * (0.22 / main)            # level-match on the 10 ms envelope, not the sample peak
        pk = np.max(np.abs(seg))
        if pk > 0.95:
            seg *= 0.95 / pk
        fi, fo = int(0.004 * SR), int(min(0.15, len(seg) / SR * 0.4) * SR)
        seg[:fi] *= np.linspace(0, 1, fi)
        seg[-fo:] *= np.linspace(1, 0, fo) ** 2
        out.append(seg)
    return out


def sprite(name, shots, slot):
    S = int(slot * SR)
    buf = np.zeros((S * len(shots), 1), np.float32)
    for i, s in enumerate(shots):
        s = s[:S - int(0.02 * SR)]
        buf[i * S:i * S + len(s), 0] = s
    save(name, buf, 96)
    return {'n': len(shots), 'slot': slot}


def loop(name, src, start, length, xfade=1.5, ch=2, level=0.12, kbps=96):
    a = load(src, ch)
    s = int(start * SR); L = int(length * SR); X = int(xfade * SR)
    seg = a[s:s + L + X].copy()
    if len(seg) < L + X:
        raise SystemExit(f'{src}: too short for loop {start}+{length}')
    t = np.linspace(0, np.pi / 2, X)[:, None]
    head = seg[:X] * np.sin(t) + seg[L:L + X] * np.cos(t)  # equal-power: tail fades out over the head
    out = np.concatenate([head, seg[X:L]], axis=0)
    out *= level / rms(out)
    out = np.clip(out, -0.98, 0.98)
    save(name, out, kbps)
    return {'loop': True, 'len': round(len(out) / SR, 3)}


def clip(name, src, start, length, level_peak=0.8, ch=1, fade=0.05, kbps=96):
    a = load(src, ch)
    seg = a[int(start * SR):int((start + length) * SR)].copy()
    seg *= level_peak / (np.max(np.abs(seg)) + 1e-6)
    fi, fo = int(0.004 * SR), int(fade * SR)
    seg[:fi] *= np.linspace(0, 1, fi)[:, None]
    seg[-fo:] *= np.linspace(1, 0, fo)[:, None]
    save(name, seg, kbps)
    return {'len': round(len(seg) / SR, 3)}


manifest = {}
# ---------------------------------------------------------------- footsteps
FS = {
    'step_concrete': ('fs_concrete', 8), 'step_hall': ('fs_warehouse', 8), 'step_tile': ('fs_tile', 8),
    'step_gravel': ('fs_gravel', 8), 'step_debris': ('fs_debris', 8), 'step_dirt': ('fs_leaves', 8),
    'step_metal': ('fs_metal', 6), 'step_ladder': ('fs_metalstairs', 6), 'step_water': ('fs_puddle', 6),
    'step_water2': ('fs_puddle2', 4), 'step_wood': ('fs_wood', 8), 'step_glass': ('fs_glass', 6),
}
for out, (src, n) in FS.items():
    shots = one_shots(src, n)
    manifest[out] = sprite(out, shots, 0.6)
    print(out, len(shots))
# ---------------------------------------------------------------- drips (one-shots)
drips = one_shots('drip_echo', 5, length=1.2, gap=0.5, thresh_db=-30) + one_shots('drip_cave', 5, length=1.2, gap=0.5, thresh_db=-30)
manifest['drips'] = sprite('drips', drips, 1.25)
# ---------------------------------------------------------------- loops
manifest['amb_hall'] = loop('amb_hall', 'amb_wind_hall', 20, 70, 3.0)
manifest['amb_room'] = loop('amb_room', 'amb_factory', 15, 60, 3.0, level=0.08)
manifest['amb_out'] = loop('amb_out', 'amb_city_swifts', 30, 75, 3.0)
manifest['amb_birds'] = loop('amb_birds', 'amb_blackbird', 20, 60, 3.0, level=0.1)
manifest['amb_sparrows'] = loop('amb_sparrows', 'amb_sparrows', 3, 30, 2.0, ch=1, level=0.1)
manifest['wind_trees'] = loop('wind_trees', 'wind_trees', 15, 60, 3.0)
manifest['breath_calm'] = loop('breath_calm', 'breath_calm', 1.0, 15.0, 0.8, ch=1, level=0.1)
manifest['breath_mid'] = loop('breath_mid', 'breath_mid', 2.0, 20.0, 0.8, ch=1, level=0.1)
manifest['breath_run'] = loop('breath_run', 'breath_run', 5.0, 30.0, 0.8, ch=1, level=0.12)
manifest['breath_heavy'] = loop('breath_heavy', 'breath_heavy', 3.0, 28.0, 0.8, ch=1, level=0.12)
manifest['shower_a'] = loop('shower_a', 'shower_a', 4, 28, 2.0, ch=1)
manifest['shower_b'] = loop('shower_b', 'shower_b', 20, 40, 2.0, ch=1)
manifest['fire_a'] = loop('fire_a', 'fire_a', 2, 16, 1.5, ch=1)
manifest['fire_b'] = loop('fire_b', 'fire_b', 10, 40, 2.0, ch=1)
manifest['hum'] = loop('hum', 'hum_low', 20, 40, 3.0, ch=1, level=0.1)
manifest['bunting'] = loop('bunting', 'bunting', 4, 24, 2.0, ch=1)
manifest['cloth'] = loop('cloth', 'cloth_walk', 5, 30, 1.0, ch=1)
manifest['pigeons'] = loop('pigeons', 'pigeon_coo', 0.5, 11.0, 1.0, ch=1)
# ---------------------------------------------------------------- one-off clips
manifest['flap1'] = clip('flap1', 'pigeon_fly', 0, 7.4)
manifest['flap2'] = clip('flap2', 'pigeon_fly2', 0, 4.2)
manifest['creak'] = clip('creak', 'creak_metal', 0, 3.1)
manifest['squeak'] = clip('squeak', 'squeak', 0, 6.8)
manifest['torch_on'] = clip('torch_on', 'torch_click', 0, 0.36, fade=0.02)
manifest['torch_off'] = clip('torch_off', 'torch_click2', 0, 0.58, fade=0.02)
manifest['land'] = clip('land', 'land', 0, 0.83)
manifest['land2'] = clip('land2', 'land2', 0, 0.47)
manifest['glass'] = clip('glass', 'glass_crunch', 0, 0.78)
json.dump(manifest, open(os.path.join(OUT, 'sfx.json'), 'w'), indent=1)
print('ok', len(manifest))

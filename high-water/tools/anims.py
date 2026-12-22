#!/usr/bin/env python3
"""Cut seamless, phase-aligned gait cycles out of the 100STYLE motion capture (CC BY 4.0) and retarget
them to the game skeleton.  usage: python3 tools/anims.py <bvh dir> <people dir> <out.json>
Every clip: rotations relative to the parent in rest-aligned axes (int16 quaternions), hip offset, speed."""
import json, sys, os, base64
import numpy as np
from scipy.spatial.transform import Rotation as R
from scipy.ndimage import gaussian_filter1d
SRC, PEOPLE, OUT = sys.argv[1:4]
MAP = {'pelvis': 'Hips', 'spine_01': 'Chest', 'spine_02': 'Chest2', 'spine_03': 'Chest4', 'neck_01': 'Neck', 'head': 'Head'}
for a, b in (('l', 'Left'), ('r', 'Right')):
    MAP.update({f'clavicle_{a}': b + 'Collar', f'upperarm_{a}': b + 'Shoulder', f'lowerarm_{a}': b + 'Elbow', f'hand_{a}': b + 'Wrist',
                f'thigh_{a}': b + 'Hip', f'calf_{a}': b + 'Knee', f'foot_{a}': b + 'Ankle', f'ball_{a}': b + 'Toe'})
BONES = list(MAP)
BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
PAR = {'spine_01': 'pelvis', 'spine_02': 'spine_01', 'spine_03': 'spine_02', 'neck_01': 'spine_03', 'head': 'neck_01'}
for s in 'lr': PAR.update({f'clavicle_{s}': 'spine_03', f'upperarm_{s}': f'clavicle_{s}', f'lowerarm_{s}': f'upperarm_{s}', f'hand_{s}': f'lowerarm_{s}', f'thigh_{s}': 'pelvis', f'calf_{s}': f'thigh_{s}', f'foot_{s}': f'calf_{s}', f'ball_{s}': f'foot_{s}'})
NEXT = {f'{a}_{s}': f'{b}_{s}' for s in 'lr' for a, b in (('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('thigh', 'calf'), ('calf', 'foot'), ('foot', 'ball'))}

def read_bvh(path):
    J, stack = [], []; f = open(path); 
    for ln in f:
        s = ln.split()
        if not s: continue
        if s[0] in ('ROOT', 'JOINT'): J.append(dict(name=s[1], par=stack[-1] if stack else -1)); cur = len(J) - 1
        elif s[0] == 'End': cur = -1
        elif s[0] == '{': stack.append(cur)
        elif s[0] == '}': stack.pop()
        elif s[0] == 'OFFSET' and stack[-1] >= 0: J[stack[-1]]['off'] = np.array([float(x) for x in s[1:4]])
        elif s[0] == 'CHANNELS': J[stack[-1]]['ch'] = s[2:]
        elif s[0] == 'MOTION': break
    n = int(f.readline().split()[1]); f.readline()
    D = np.array([[float(x) for x in l.split()] for l in f if l.strip()])
    return J, D[:n]

def fk(J, D):
    n = len(D); k = 0; G = {}; P = {}
    for i, j in enumerate(J):
        c = j['ch']; pos = np.tile(j['off'], (n, 1)); rot = R.identity(n); order = ''; ang = []
        for x in c:
            v = D[:, k]; k += 1
            if x.endswith('position'): pos[:, 'XYZ'.index(x[0])] = v
            else: order += x[0]; ang.append(v)
        rot = R.from_euler(order, np.stack(ang, 1), degrees=True)
        if j['par'] < 0: G[j['name']] = rot; P[j['name']] = pos
        else:
            p = J[j['par']]['name']; G[j['name']] = G[p] * rot; P[j['name']] = P[p] + G[p].apply(j['off'])
    return G, P

def align(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); c = np.cross(a, b); d = a @ b
    s = np.linalg.norm(c)
    return R.identity() if s < 1e-6 else R.from_rotvec(c / s * np.arctan2(s, d))

d = np.load(os.path.join(PEOPLE, 'keel.npz')); JP = {b: d['J'][i] for i, b in enumerate(d['bones'])}
def rest(b): return JP[NEXT[b]][:3] - JP[b][:3]
LEG = JP['thigh_l'][1] - JP['foot_l'][1]

def load(name):
    J, D = read_bvh(f'{SRC}/{name}.bvh'); G, P = fk(J, D); off = {j['name']: j['off'] for j in J}
    A = {}
    for b in BONES:
        if b in NEXT: A[b] = align(rest(b), off[MAP[NEXT[b]]])
        elif b.startswith('hand'): A[b] = A['lowerarm_' + b[-1]]
        elif b.startswith('ball'): A[b] = A['foot_' + b[-1]] 
        else: A[b] = R.identity()
        if b.startswith('ball'): A[b] = R.identity()
    g = {b: G[MAP[b]] * A[b] for b in BONES}
    leg = 43.74 + 43.21; hip = P['Hips']
    # heading: smoothed facing of the hips and chest
    fw = G['Hips'].apply([0, 0, 1]) + G['Chest2'].apply([0, 0, 1]); fw[:, 1] = 0
    fw = gaussian_filter1d(fw, 20, axis=0); yaw = np.unwrap(np.arctan2(fw[:, 0], fw[:, 2]))
    H = R.from_euler('y', -yaw[:, None]); vel = np.gradient(gaussian_filter1d(hip, 6, axis=0), axis=0) * 60 / leg * LEG
    lv = H.apply(vel); g = {b: H * g[b] for b in BONES}
    foot = {s: H.apply(P[n + 'Ankle'] - hip) for s, n in (('l', 'Left'), ('r', 'Right'))}
    fy = np.minimum(P['LeftAnkle'][:, 1], P['RightAnkle'][:, 1])
    return dict(g=g, lv=lv, hip=hip / leg * LEG, yaw=yaw, foot=foot, n=len(D), floor=np.percentile(fy, 3) / leg * LEG, name=name)

def quat(M, idx, w=None):
    """sample quaternions at fractional frames"""
    i0 = np.floor(idx).astype(int); f = (idx - i0)[:, None]; out = {}
    for b in BONES:
        q = M['g'][b].as_quat(); a, c = q[i0], q[np.minimum(i0 + 1, len(q) - 1)]; c = np.where((a * c).sum(1, keepdims=True) < 0, -c, c)
        r = a * (1 - f) + c * f; out[b] = r / np.linalg.norm(r, axis=1, keepdims=True)
    return out

def posevec(M):
    return np.concatenate([M['g'][b].apply(v) for b, v in [(b, [0, 1, 0]) for b in BONES[:14]] + [(b, [0, 1, 0]) for b in BONES[14:]] + [('pelvis', [0, 0, 1]), ('thigh_l', [0, 0, 1]), ('thigh_r', [0, 0, 1])]], axis=1)

cuts = {}
rows = [l.strip().split(',') for l in open(f'{SRC}/Frame_Cuts.csv')]
for r in rows[1:]:
    for k, h in enumerate(rows[0]):
        if h.endswith('_START') and r[k] not in ('N/A', ''): cuts[f'{r[0]}_{h[:-6]}'] = (int(r[k]), int(r[k + 1]))

def finish(M, t0, t1, n, loop=True):
    idx = np.linspace(t0, t1, n + 1); q = quat(M, idx); hip = np.stack([np.interp(idx, np.arange(M['n']), M['hip'][:, k]) for k in range(3)], 1)
    if loop: # spread the leftover difference between the ends over the whole cycle
        for b in BONES:
            a, z = R.from_quat(q[b][0]), R.from_quat(q[b][-1]); e = (a * z.inv()).as_rotvec(); w = np.linspace(-0.5, 0.5, n + 1)
            q[b] = (R.from_rotvec(e[None] * w[:, None]) * R.from_quat(q[b])).as_quat()
    y = hip[:, 1] - M['floor']; 
    if loop: y = y - np.linspace(-0.5, 0.5, n + 1) * (y[-1] - y[0])
    # sway across the walking direction
    dr = hip - np.outer(np.linspace(0, 1, n + 1), hip[-1] - hip[0]) - hip[0]; yw = float(np.interp(idx, np.arange(M['n']), M['yaw']).mean())
    sw = R.from_euler('y', -yw).apply(dr); sw -= sw.mean(0)
    loc = {}
    for b in BONES:
        g = R.from_quat(q[b]); loc[b] = (R.from_quat(q[PAR[b]]).inv() * g if b in PAR else g).as_quat()[:n]
    v = M['lv'][int(t0):int(t1)].mean(0)
    return dict(q=np.stack([loc[b] for b in BONES], 1), hip=np.stack([sw[:n, 0], y[:n] - 0.0, sw[:n, 2]], 1), speed=[float(v[0]), float(v[2])], dur=(t1 - t0) / 60)

def cycle(name, direction, n=32, vmin=0.3, speed=None):
    M = load(name); a, b = cuts[name]; a, b = max(a, 5), min(b, M['n'] - 5); dv = np.array(direction, float); X = posevec(M)
    fwd = np.stack([M['lv'][:, 0], M['lv'][:, 2]], 1) @ dv; side = np.abs(np.stack([M['lv'][:, 0], M['lv'][:, 2]], 1) @ np.array([-dv[1], dv[0]]))
    # heel strikes of the left foot: furthest reach along the travel direction
    fx = gaussian_filter1d(M['foot']['l'][:, [0, 2]] @ dv, 3); hits = [i for i in range(a + 1, b - 1) if fx[i] > fx[i - 1] and fx[i] >= fx[i + 1] and fx[i] > np.percentile(fx[a:b], 70)]
    good = [f for f in fwd[hits] if f > vmin]; ref = speed or (np.median(good) if good else 1)
    best = None
    for h0, h1 in zip(hits, hits[1:]):
        if not 24 < h1 - h0 < 110: continue
        s = fwd[h0:h1]
        if s.mean() < vmin: continue
        for t1 in range(h1 - 2, h1 + 3):
            e = np.linalg.norm(X[h0] - X[t1]) + 6 * np.linalg.norm((X[h0 + 1] - X[h0 - 1]) - (X[t1 + 1] - X[t1 - 1]))
            c = e + 1.2 * s.std() / ref + 1.5 * abs(s.mean() - ref) / ref + 1.2 * side[h0:h1].mean() / ref + 0.8 * abs(M['yaw'][t1] - M['yaw'][h0])
            if best is None or c < best[0]: best = (c, h0, t1, e)
    c, t0, t1, e = best; r = finish(M, t0, t1, n); print(f'{name:18s} {direction} frames {t0}-{t1} dur {r["dur"]:.2f} speed {np.hypot(*r["speed"]):.2f} seam {e:.2f} cost {c:.2f}'); return r

def idle(name, secs=4.0, n=60):
    M = load(name); a, b = cuts[name]; X = posevec(M); L = int(secs * 60); best = None
    for t0 in range(a, b - L - 40, 4):
        for t1 in range(t0 + L - 30, min(t0 + L + 30, b - 2), 4):
            e = np.linalg.norm(X[t0] - X[t1]) + 6 * np.linalg.norm((X[t0 + 1] - X[t0 - 1]) - (X[t1 + 1] - X[t1 - 1])) + 0.02 * np.abs(np.diff(X[t0:t1], axis=0)).sum() / secs
            if best is None or e < best[0]: best = (e, t0, t1)
    e, t0, t1 = best; r = finish(M, t0, t1, n); print(f'{name:18s} idle {t0}-{t1} cost {e:.2f}'); return r

F, B_, Lf, Rt = (0, 1), (0, -1), (1, 0), (-1, 0)
clips = {
 'idle': idle('Neutral_ID'), 'ready': idle('BentKnees_ID'), 'crouch': idle('Crouched_ID'),
 'walk_f': cycle('Neutral_FW', F), 'walk_b': cycle('Neutral_BW', B_), 'walk_l': cycle('Neutral_SW', Lf), 'walk_r': cycle('Neutral_SW', Rt),
 'jog_f': cycle('Neutral_FR', F), 'jog_b': cycle('Neutral_BR', B_), 'jog_l': cycle('Neutral_SR', Lf), 'jog_r': cycle('Neutral_SR', Rt),
 'sprint_f': cycle('Rushed_FR', F),
 'crouch_f': cycle('Crouched_FW', F), 'crouch_b': cycle('Crouched_BW', B_), 'crouch_l': cycle('Crouched_SW', Lf), 'crouch_r': cycle('Crouched_SW', Rt),
}
buf = b''; meta = {}
for k, c in clips.items():
    q = np.round(np.where(c['q'][..., 3:] < 0, -c['q'], c['q']) * 32767).astype('<i2'); h = np.round(c['hip'] * 10000).astype('<i2')
    meta[k] = dict(o=len(buf), n=len(q), dur=round(c['dur'], 4), v=[round(x, 3) for x in c['speed']]); buf += q.tobytes() + h.tobytes()
json.dump(dict(bones=BONES, leg=float(LEG), clips=meta, data=base64.b64encode(buf).decode()), open(OUT, 'w')); print(os.path.getsize(OUT), 'bytes')

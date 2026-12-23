#!/usr/bin/env python3
"""Motion capture for the islanders, moved to the game's skeleton.  Walks, runs, limps and long standing idles come from the
Microsoft Rocketbox library (MIT), one set for men and one for women; steps sideways, steps back and crouching from 100STYLE (CC BY 4.0).

usage: python tools/anims.py read <work dir> <rest|clip> <fbx>...      (Blender's Python: fbx -> npz.  rest: one man and one woman avatar)
       python tools/anims.py cut <100STYLE bvh dir> <work dir> <assets/people>
Every clip: turns relative to the parent in rest-aligned axes (int16 quaternions), hip offset, speed, and when each foot is on the ground.
A stride starts when the left foot reaches furthest forward, so all gaits can be mixed at the same point of the step."""
import json, sys, os, base64, gzip
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); UPR = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float) # z up, facing -y -> y up, facing +z
RBN = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [f'{s} {b}' for s in 'LR' for b in ('Clavicle', 'UpperArm', 'Forearm', 'Hand')] + [f'{s} {b}' for s in 'LR' for b in ('Thigh', 'Calf', 'Foot', 'Toe0')]
if sys.argv[1] == 'read':
    import bpy
    unit = lambda m: m[..., :3, :3] / np.linalg.norm(m[..., :3, :1], axis=-2, keepdims=True); rest = {}
    for k, f in enumerate(sys.argv[4:]):
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=f); ar = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); sc = bpy.context.scene
        if sys.argv[3] == 'rest': W = np.array(ar.matrix_world); m = np.array([W @ np.array(ar.data.bones['Bip01 ' + n].matrix_local) for n in RBN]); rest['mf'[k] + 'R'] = unit(m); rest['mf'[k] + 'X'] = m[:, :3, 3] @ UPR.T; np.savez(f'{sys.argv[2]}/rest.npz', **rest); continue
        a, b = (int(round(x)) for x in ar.animation_data.action.frame_range); M = []
        for i in range(a, b + 1): sc.frame_set(i); W = np.array(ar.matrix_world); M.append([W @ np.array(ar.pose.bones['Bip01 ' + n].matrix) for n in RBN])
        M = np.array(M); np.savez(f'{sys.argv[2]}/{os.path.basename(f)[:-8]}.npz', M=unit(M), X=M[..., :3, 3] @ UPR.T)
    sys.exit()
from scipy.spatial.transform import Rotation as R
from scipy.ndimage import gaussian_filter1d
SRC, WORK, OUT = sys.argv[2:5]; REST = json.load(open(HERE + '/rest.json'))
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

JP = {b: np.array(REST['J'][i]) for i, b in enumerate(REST['bones'])}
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

def finish(M, t0, t1, n, loop=True, idx=None):
    if idx is None: idx = np.linspace(t0, t1, n + 1)
    q = quat(M, idx); hip = np.stack([np.interp(idx, np.arange(M['n']), M['hip'][:, k]) for k in range(3)], 1)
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

def cycle(name, direction, m=3, n=32, vmin=0.2):
    """m strides on end, each from one reach of the left foot to the next"""
    M = load(name); a, b = cuts[name]; a, b = max(a, 5), min(b, M['n'] - 5); dv = np.array(direction, float); X = posevec(M); V2 = np.stack([M['lv'][:, 0], M['lv'][:, 2]], 1)
    fwd = V2 @ dv; side = np.abs(V2 @ np.array([-dv[1], dv[0]])); fx = gaussian_filter1d(M['foot']['l'][:, [0, 2]] @ dv, 3); hits = [i for i in range(a + 1, b - 1) if fx[i] > fx[i - 1] and fx[i] >= fx[i + 1] and fx[i] > np.percentile(fx[a:b], 65)]
    good = [f for f in fwd[hits] if f > vmin]; ref = np.median(good); best = None
    for i in range(len(hits) - m):
        h = hits[i:i + m + 1]; d = np.diff(h)
        if d.min() < 24 or d.max() > 110 or fwd[h[0]:h[-1]].mean() < vmin: continue
        s = fwd[h[0]:h[-1]]; e = np.linalg.norm(X[h[0]] - X[h[-1]]) + 6 * np.linalg.norm((X[h[0] + 1] - X[h[0] - 1]) - (X[h[-1] + 1] - X[h[-1] - 1])); c = e + 1.2 * s.std() / ref + 1.5 * abs(s.mean() - ref) / ref + 1.2 * side[h[0]:h[-1]].mean() / ref + 2 * d.std() / d.mean() + 0.8 * abs(M['yaw'][h[-1]] - M['yaw'][h[0]])
        if best is None or c < best[0]: best = (c, h, e)
    c, h, e = best; idx = np.concatenate([np.linspace(p, q, n, endpoint=False) for p, q in zip(h, h[1:])] + [[h[-1]]]); r = finish(M, h[0], h[-1], n * m, idx=idx); r['m'] = m; r['dur'] /= m; print(f'{name:18s} {direction} frames {h} dur {r["dur"]:.2f} speed {np.hypot(*r["speed"]):.2f} seam {e:.2f} cost {c:.2f}'); return r

def idle(name, secs=4.0, n=60):
    M = load(name); a, b = cuts[name]; X = posevec(M); L = int(secs * 60); best = None
    for t0 in range(a, b - L - 40, 4):
        for t1 in range(t0 + L - 30, min(t0 + L + 30, b - 2), 4):
            e = np.linalg.norm(X[t0] - X[t1]) + 6 * np.linalg.norm((X[t0 + 1] - X[t0 - 1]) - (X[t1 + 1] - X[t1 - 1])) + 0.02 * np.abs(np.diff(X[t0:t1], axis=0)).sum() / secs
            if best is None or e < best[0]: best = (e, t0, t1)
    e, t0, t1 = best; r = finish(M, t0, t1, n); r['m'] = 0; print(f'{name:18s} idle {t0}-{t1} cost {e:.2f}'); return r

# ---- Rocketbox: the clips are whole strides already
RR = np.load(f'{WORK}/rest.npz')
def rocket(name, loop='stride', n=32, fps=10, rev=False):
    k = name[0]; d = np.load(f'{WORK}/{name}.npz'); G = np.einsum('ij,tbjk,blk,ml->tbim', UPR, d['M'], RR[k + 'R'], UPR); X0 = RR[k + 'X']; ix = {b: i for i, b in enumerate(BONES)}; T = len(G); leg = X0[ix['thigh_l'], 1] - X0[ix['foot_l'], 1]
    g = {}
    for b in BONES:
        A = align(rest(b), X0[ix[NEXT[b]]] - X0[ix[b]]) if b in NEXT and not b.startswith(('foot', 'hand')) else R.identity()
        if b.startswith('hand'): A = align(rest('lowerarm_' + b[-1]), X0[ix[b]] - X0[ix['lowerarm_' + b[-1]]])
        if b.startswith(('foot', 'ball')): f = np.array([1, 0, 1]); A = align(rest('foot_' + b[-1]) * f, (X0[ix['ball_' + b[-1]]] - X0[ix['foot_' + b[-1]]]) * f)
        g[b] = R.from_matrix(G[:, ix[b]]) * A
    hip = d['X'][:, 0] / leg * LEG; M = dict(g=g, hip=hip, yaw=np.zeros(T), n=T, floor=0, lv=np.repeat(((hip[-1] - hip[0]) / (T - 1) * 30)[None], T, 0))
    if loop == 'stride':
        lf = d['X'][:-1, ix['foot_l'], 2] - d['X'][:-1, 0, 2]; f3 = np.r_[lf, lf, lf]; i = int(lf.argmax()); y0, y1, y2 = f3[T - 1 + i - 1:T - 1 + i + 2]; t0 = i + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 + 1e-9) # where the left foot reaches furthest
        L = T - 1; tt = (t0 + np.linspace(0, L, n + 1)) % L; q = {b: quat(M, tt)[b] for b in BONES}; dr = hip - np.outer(np.linspace(0, 1, T), hip[-1] - hip[0]); H = np.stack([np.interp(tt, np.arange(T), dr[:, k]) for k in range(3)], 1); dur = L / 30
    else: # a loop out of a long take: its ends are brought together
        L = T - 1; n = int(round(L / 30 * fps)); r = finish(M, 0, L, n); r['m'] = 0; r['dur'] = L / 30; print(f'{name:22s} idle {L / 30:.1f} s'); return r
    if rev: q = {b: v[::-1].copy() for b, v in q.items()}; H = H[::-1].copy()
    loc = np.stack([(R.from_quat(q[PAR[b]]).inv() * R.from_quat(q[b]) if b in PAR else R.from_quat(q[b])).as_quat()[:n] for b in BONES], 1); H = H - [H[:n, 0].mean(), 0, H[:n, 2].mean()]; v = M['lv'][0] * (-1 if rev else 1)
    r = dict(q=loc, hip=H[:n], speed=[float(v[0]), float(v[2])], dur=dur, m=1); 
    if rev: # start again where the left foot is furthest back, which is where it lands
        P = ground(r)[1]; z = P[:, ix['foot_l'], 2] - P[:, 0, 2]; s = -int(z.argmin()); r['q'] = np.roll(r['q'], s, 0); r['hip'] = np.roll(r['hip'], s, 0)
    print(f'{name:22s} stride {dur:.2f} s speed {np.hypot(*r["speed"]):.2f}'); return r

# ---- on the game's own legs: how high the hips must be so that the lowest foot just touches, and when each foot stands
def ground(c):
    n = len(c['q']); G, P = {}, np.zeros((n, len(BONES), 3)); ix = {b: i for i, b in enumerate(BONES)}
    for b in BONES:
        q = R.from_quat(c['q'][:, ix[b]])
        if b == 'pelvis': G[b] = q; P[:, 0] = c['hip']
        else: p = PAR[b]; G[b] = G[p] * q; P[:, ix[b]] = P[:, ix[p]] + G[p].apply(JP[b][:3] - JP[p][:3])
    return G, P
def settle(c):
    G, P = ground(c); ix = {b: i for i, b in enumerate(BONES)}; n = len(P); S = {}
    for s in 'lr':
        A, B = JP['foot_' + s][:3], JP['ball_' + s][:3]; a, b = P[:, ix['foot_' + s]], P[:, ix['ball_' + s]]; S[s] = np.stack([a + G['foot_' + s].apply([0, -A[1], -0.055]), b + G['ball_' + s].apply([0, -B[1], 0.0]), b + G['ball_' + s].apply([0, -B[1], 0.07])], 1) # heel, ball, toe
    lo = min(S[s][:, :, 1].min() for s in 'lr'); c['hip'] = c['hip'] - [0, lo, 0]; c['on'] = []
    if c['m']:
        dt = c['dur'] * c['m'] / n; v = np.array([c['speed'][0], 0, c['speed'][1]]); sp = np.linalg.norm(v)
        for s in 'lr':
            u = (np.roll(S[s], -1, 0) - np.roll(S[s], 1, 0)) / (2 * dt) + v; w = np.linalg.norm(u, axis=2); st = ((w < max(0.42 * sp, 0.25)) & (S[s][:, :, 1] - lo < 0.045)).any(1); nn = n // c['m']; p = st.reshape(c['m'], nn).mean(0) > 0.5; best = (0, 0)
            for i in range(nn):
                k = 0
                while k < nn and p[(i + k) % nn]: k += 1
                if k > best[1]: best = (i, k)
            c['on'].append([round(best[0] / nn, 3), round(best[1] / nn, 3)])
    return c

F, B_, Lf, Rt = (0, 1), (0, -1), (1, 0), (-1, 0)
clips = {'ready': idle('BentKnees_ID', 8, 80), 'crouch': idle('Crouched_ID', 8, 80), 'walk_b': cycle('Neutral_BW', B_), 'walk_l': cycle('Neutral_SW', Lf), 'walk_r': cycle('Neutral_SW', Rt)}
for k, w2, i in (('m', 'walk_bruised', ('neutral_01', 'neutral_02', 'breathe_03')), ('f', 'walk_injured', ('neutral_02', 'neutral_01', 'neutral_03'))):
    for a, b in (('walk0', 'walk_neutral'), ('walk1', 'walk_neutral_02'), ('fast', 'walk_fast_02'), ('run0', 'run_neutral'), ('run1', 'run_neutral_01'), ('dash0', 'run_fast_01'), ('dash1', 'run_fast_02'), ('limp', w2), ('limprun', 'run_injured')):
        if os.path.exists(f'{WORK}/{k}_{b}.npz'): clips[f'{k}_{a}'] = rocket(f'{k}_{b}')
    clips[f'{k}_back'] = rocket(f'{k}_run_slow_01', rev=True)
    for j, b in enumerate(i): clips[f'{k}_idle{j}'] = rocket(f'{k}_idle_{b}', loop='idle')
buf = b''; meta = {}
for k, c in clips.items():
    settle(c); q = np.round(np.where(c['q'][..., 3:] < 0, -c['q'], c['q']) * 32767).astype('<i2'); h = np.round(c['hip'] * 10000).astype('<i2')
    meta[k] = dict(o=len(buf), n=len(q), m=c['m'], dur=round(c['dur'], 4), v=[round(x, 3) for x in c['speed']], on=c['on']); buf += q.tobytes() + h.tobytes(); print(k, meta[k], 'hip', c['hip'][:, 1].min().round(3), c['hip'][:, 1].max().round(3))
json.dump(dict(leg=round(float(LEG), 4), clips=meta), open(f'{OUT}/anims.json', 'w')); open(f'{OUT}/anims.b64.txt', 'w').write(base64.b64encode(gzip.compress(buf, 9, mtime=0)).decode()); print(len(buf), 'raw', os.path.getsize(f'{OUT}/anims.b64.txt'), 'packed')

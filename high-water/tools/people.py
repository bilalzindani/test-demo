#!/usr/bin/env python3
"""The islanders, made from Microsoft Rocketbox avatars (MIT): moved to the game's skeleton and rest pose, face shapes boiled
down to eight, one picture sheet each, three levels of detail, and a load vest and rucksack cut to every body.  Runs in Blender's Python.

usage: python tools/people.py build <Rocketbox Assets/Avatars> <work dir> <name>      (one person, writes <name>.npz + pictures)
       python tools/people.py pack <work dir> <assets/people>                         (everybody into one file)"""
import base64, gzip, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); CAST = json.load(open(HERE + '/people.json')); REST = json.load(open(HERE + '/rest.json')); SHEET = 2048
BONES = REST['bones'] + ['eye_l', 'eye_r']; BI = {b: i for i, b in enumerate(BONES)}; NB = len(BONES)
FROM = {'Pelvis': 'pelvis', 'Spine': 'spine_01', 'Spine1': 'spine_02', 'Spine2': 'spine_03', 'Neck': 'neck_01', 'Head': 'head', 'LEye': 'eye_l', 'REye': 'eye_r'}
for S, s in (('L', 'l'), ('R', 'r')):
    FROM.update({f'{S} Clavicle': f'clavicle_{s}', f'{S} UpperArm': f'upperarm_{s}', f'{S} Forearm': f'lowerarm_{s}', f'{S} Hand': f'hand_{s}', f'{S} Thigh': f'thigh_{s}', f'{S} Calf': f'calf_{s}', f'{S} Foot': f'foot_{s}', f'{S} Toe0': f'ball_{s}'})
    for i, f in enumerate(('thumb', 'index', 'middle', 'ring', 'pinky')):
        for j, t in enumerate(('', '1', '2')): FROM[f'{S} Finger{i}{t}'] = f'{f}_{j + 1:02d}_{s}'
PARENT = {'spine_01': 'pelvis', 'spine_02': 'spine_01', 'spine_03': 'spine_02', 'neck_01': 'spine_03', 'head': 'neck_01', 'eye_l': 'head', 'eye_r': 'head'}
for s in 'lr':
    PARENT.update({f'clavicle_{s}': 'spine_03', f'upperarm_{s}': f'clavicle_{s}', f'lowerarm_{s}': f'upperarm_{s}', f'hand_{s}': f'lowerarm_{s}', f'thigh_{s}': 'pelvis', f'calf_{s}': f'thigh_{s}', f'foot_{s}': f'calf_{s}', f'ball_{s}': f'foot_{s}'})
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'): PARENT.update({f'{f}_01_{s}': f'hand_{s}', f'{f}_02_{s}': f'{f}_01_{s}', f'{f}_03_{s}': f'{f}_02_{s}'})
NEXT = {}
for s in 'lr':
    NEXT.update({f'upperarm_{s}': f'lowerarm_{s}', f'lowerarm_{s}': f'hand_{s}', f'hand_{s}': f'middle_01_{s}', f'thigh_{s}': f'calf_{s}', f'calf_{s}': f'foot_{s}'})
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'): NEXT.update({f'{f}_01_{s}': f'{f}_02_{s}', f'{f}_02_{s}': f'{f}_03_{s}'})
# the eight faces a person can pull, out of the library's 175
FACES = [('blink', {'EyeBlinkLeft': 1, 'EyeBlinkRight': 1}), ('squint', {'EyeSquintLeft': 1, 'EyeSquintRight': 1, 'CheekSquintLeft': .5, 'CheekSquintRight': .5}), ('frown', {'BrowDownLeft': 1, 'BrowDownRight': 1}),
         ('brows', {'BrowInnerUp': 1, 'BrowOuterUpLeft': .5, 'BrowOuterUpRight': .5, 'EyeWideLeft': .5, 'EyeWideRight': .5}), ('jaw', {'JawOpen': 1}),
         ('grit', {'MouthStretchLeft': 1, 'MouthStretchRight': 1, 'MouthUpperUpLeft': .6, 'MouthUpperUpRight': .6, 'NoseSneerLeft': .7, 'NoseSneerRight': .7, 'MouthLowerDownLeft': .4, 'MouthLowerDownRight': .4}),
         ('press', {'MouthPressLeft': 1, 'MouthPressRight': 1, 'MouthFrownLeft': .6, 'MouthFrownRight': .6}), ('smile', {'MouthSmileLeft': 1, 'MouthSmileRight': 1, 'CheekSquintLeft': .3, 'CheekSquintRight': .3})]

def align(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); c = np.cross(a, b); d = a @ b; K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]]); return np.eye(3) + K + K @ K / (1 + d)
def normals(P, F):
    n = np.zeros_like(P); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def scatter(P, F, n=60000):
    """dense points on a mesh with their normals"""
    e1, e2 = P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]; c = np.cross(e1, e2); a = np.linalg.norm(c, axis=1); r = np.random.default_rng(1); t = r.choice(len(F), n, p=a / a.sum()); u, v = r.random(n), r.random(n); k = u + v > 1; u[k], v[k] = 1 - u[k], 1 - v[k]
    N = normals(P, F); nn = N[F[t, 0]] * (1 - u - v)[:, None] + N[F[t, 1]] * u[:, None] + N[F[t, 2]] * v[:, None]; return P[F[t, 0]] + e1[t] * u[:, None] + e2[t] * v[:, None], nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)

# ------------------------------------------------------------------ reading an avatar
def load(path):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=path)
    ob = next(o for o in bpy.data.objects if o.type == 'MESH'); ar = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); me = ob.data; me.calc_loop_triangles(); C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float) # z up -> y up, facing +z
    M = np.array(ob.matrix_world); nv, nl = len(me.vertices), len(me.loops); g = lambda c, a, n, t=np.float64: (lambda b: (c.foreach_get(a, b), b)[1])(np.zeros(n, t))
    P = (g(me.vertices, 'co', nv * 3).reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]) @ C.T; R = C @ (M[:3, :3] / np.linalg.norm(M[:3, 0])); LN = g(me.corner_normals, 'vector', nl * 3).reshape(-1, 3) @ R.T
    LV = g(me.loops, 'vertex_index', nl, np.int32); UV = g(me.uv_layers[0].data, 'uv', nl * 2, np.float32).reshape(-1, 2).astype(float); T = np.array([t.loops[:] for t in me.loop_triangles]); TM = np.array([t.material_index for t in me.loop_triangles])
    W = np.zeros((nv, NB)); face = np.zeros(nv); to = {}
    for q in ob.vertex_groups: n = q.name.replace('Bip01 ', ''); to[q.index] = (BI[FROM.get(n, 'head')], n not in FROM)
    for v in me.vertices:
        for q in v.groups: b, f = to[q.group]; W[v.index, b] += q.weight; face[v.index] += q.weight * f
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9); J = np.zeros((NB, 3)); A = np.array(ar.matrix_world)
    for n, b in FROM.items(): J[BI[b]] = C @ (A[:3, :3] @ np.array(ar.data.bones['Bip01 ' + n].head_local) + A[:3, 3])
    keys = {k.name.split('_', 2)[-1]: k for k in me.shape_keys.key_blocks if k.name.startswith('AK_')}; base = g(me.shape_keys.key_blocks[0].data, 'co', nv * 3).reshape(-1, 3); D = []
    for _, mix in FACES: D.append(sum(w * (g(keys[k].data, 'co', nv * 3).reshape(-1, 3) - base) for k, w in mix.items()) @ M[:3, :3].T @ C.T)
    return dict(P=P, LN=LN, LV=LV, UV=UV, T=T, TM=TM, W=W, J=J, D=np.stack(D, 1), mats=[m.name.split('_')[-1] for m in me.materials], face=face)

def reshoe(a, b, cut, take):
    """other boots: everything below `cut` metres goes, the lower legs of avatar b up to `take` come instead"""
    leg = [BI[f'{n}_{s}'] for n in ('calf', 'foot', 'ball') for s in 'lr']; low = lambda q, y: (q['P'][q['LV'][q['T']]][:, :, 1].max(1) < y) & (q['W'][q['LV'][q['T']]][:, :, leg].sum(2).min(1) > .5) & (np.array(q['mats'])[q['TM']] == 'body')
    keep = ~low(a, cut); t = b['T'][low(b, take)]; c, inv = np.unique(t, return_inverse=True); v, vi = np.unique(b['LV'][c], return_inverse=True); nv, nl = len(a['P']), len(a['LV']); a['T'] = np.concatenate([a['T'][keep], inv.reshape(-1, 3) + nl]); a['TM'] = np.r_[a['TM'][keep], np.full(len(t), len(a['mats']))]; a['mats'] = a['mats'] + ['body']
    a['LV'] = np.r_[a['LV'], vi.ravel() + nv]; a['LN'] = np.concatenate([a['LN'], b['LN'][c]]); a['UV'] = np.concatenate([a['UV'], b['UV'][c]]); p = b['P'][v]; ax = np.where(p[:, 0] > 0, 1, -1); c0 = np.stack([b['J'][BI['calf_l' if q > 0 else 'calf_r']] + (b['J'][BI['foot_l' if q > 0 else 'foot_r']] - b['J'][BI['calf_l' if q > 0 else 'calf_r']]) * .5 for q in ax]); k_ = np.clip((p[:, 1] - cut + .07) / .05, 0, 1)[:, None] * .24; p = p + (c0 - p) * [1, 0, 1] * k_ # tucked up the trouser leg
    a['P'] = np.concatenate([a['P'], p]); a['W'] = np.concatenate([a['W'], b['W'][v]]); a['D'] = np.concatenate([a['D'], b['D'][v] * 0]); return a
def repose(a):
    """arms, legs and fingers point exactly where the game's skeleton expects them at rest"""
    K = np.array(REST['J'])[:, :3]; J, W = a['J'], a['W']; R = {}; Jn = np.zeros_like(J)
    for b in BONES:
        i = BI[b]; p = PARENT.get(b); Rp = R[p] if p else np.eye(3); Jn[i] = Jn[BI[p]] + Rp @ (J[i] - J[BI[p]]) if p else J[i]
        if b in NEXT: n = BI[NEXT[b]]; R[b] = align(Rp @ (J[n] - J[i]), K[n] - K[i]) @ Rp
        elif b.startswith('foot'): # flat on the floor, turned as the skeleton's foot is turned
            n = BI['ball_' + b[-1]]; f = np.array([1, 0, 1]); R[b] = align((J[n] - J[i]) * f, (K[n] - K[i]) * f)
        else: R[b] = Rp if not b.startswith(('spine', 'pelvis', 'neck', 'head', 'clavicle', 'eye')) else np.eye(3)
    RR = np.stack([R[b] for b in BONES]); X = np.einsum('bij,vbj->vbi', RR, a['P'][:, None] - J[None]) + Jn[None]; a['P'] = (X * W[:, :, None]).sum(1); Rv = np.einsum('vb,bij->vij', W, RR)
    N = np.einsum('lij,lj->li', Rv[a['LV']], a['LN']); l = np.linalg.norm(N, axis=1, keepdims=True); a['LN'] = np.where(l > 1e-6, N / np.maximum(l, 1e-6), normals(a['P'], a['LV'][a['T']])[a['LV']]); a['D'] = np.einsum('vij,vkj->vki', Rv, a['D']); lo = a['P'][:, 1].min(); a['P'][:, 1] -= lo; Jn[:, 1] -= lo; a['J'] = Jn

# ------------------------------------------------------------------ picture sheet
def islands(a):
    """connected pieces of the unwrapped surface, each with what it is"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    T, TM, UV, W, LV = a['T'], a['TM'], a['UV'], a['W'], a['LV']; key = np.column_stack([np.round(UV * 8192).astype(int)]); eye = (a['J'][BI['eye_l']], a['J'][BI['eye_r']]); out = []; hand = [i for b, i in BI.items() if b[:4] in ('hand', 'thum', 'inde', 'midd', 'ring', 'pink')]
    for m, mn in enumerate(a['mats']):
        ti = np.where(TM == m)[0]
        if not len(ti): continue
        L = T[ti]; _, inv = np.unique(key[L.ravel()], axis=0, return_inverse=True); q = inv.reshape(-1, 3); n = q.max() + 1; _, c = connected_components(coo_matrix((np.ones(len(q) * 2), (np.r_[q[:, 0], q[:, 1]], np.r_[q[:, 1], q[:, 2]])), (n, n)), False); c = c[q[:, 0]]; big = np.bincount(c).argmax()
        for k in np.unique(c):
            t = ti[c == k]; v = np.unique(LV[T[t]]); u = UV[T[t]].reshape(-1, 2); lo, hi = u.min(0), u.max(0); w = W[v].mean(0); mid = a['P'][v].mean(0); near = min(np.linalg.norm(a['P'][v] - e, axis=1).max() for e in eye)
            if mn == 'head': kind = 'eye' if w[BI['eye_l']] + w[BI['eye_r']] > .5 else 'face' if k == big else 'mouth' if hi[0] < .26 and hi[1] < .46 and near < .13 else 'cap'
            elif mn == 'opacity': kind = 'lash' if near < .035 else 'hair'
            else: kind = 'hand' if w[hand].sum() > .5 else 'body'
            out.append([m, kind, t, lo, hi])
    ch = True
    while ch: # pieces that share a rectangle travel together
        ch = False
        for i in range(len(out)):
            for j in range(len(out) - 1, i, -1):
                A, B = out[i], out[j]
                if A[0] != B[0] or A[1] != B[1] and 'face' in (A[1], B[1]) and 'eye' in (A[1], B[1]): continue
                lo, hi = np.minimum(A[3], B[3]), np.maximum(A[4], B[4])
                if (A[1] == B[1] or A[1] in ('body', 'hand') and np.prod(B[4] - B[3]) < 2e-4) and np.prod(hi - lo) < (np.prod(A[4] - A[3]) + np.prod(B[4] - B[3])) * 1.03 + 1e-5: out[i] = [A[0], A[1] if A[1] != 'body' or B[1] != 'hand' else 'body', np.r_[A[2], B[2]], lo, hi]; out.pop(j); ch = True
    return out
DENS = dict(face=1.08, eye=1.5, mouth=.42, cap=.9, lash=.55, hair=.9, hand=1.05, body=1.0)
def pack(items, size, pad=5):
    """biggest scale at which everything fits on the sheet, laid out along a skyline"""
    def attempt(s):
        order = sorted(range(len(items)), key=lambda i: -items[i]['h'] * min(1, s * items[i]['d'])); sky = [(0, 0, size)]; pos = {}
        for i in order:
            k = min(1, s * items[i]['d']); w = max(8, int(items[i]['w'] * k)) + pad * 2; h = max(8, int(items[i]['h'] * k)) + pad * 2; best = None
            for a in range(len(sky)):
                x = sky[a][0]
                if x + w > size: break
                y = 0; b = a
                while b < len(sky) and sky[b][0] < x + w: y = max(y, sky[b][1]); b += 1
                if y + h <= size and (best is None or y + h < best[0]): best = (y + h, x, y)
            if best is None: return None
            t, x, y = best; pos[i] = (x + pad, y + pad, w - pad * 2, h - pad * 2); new = []
            for (sx, sy, sw) in sky:
                if sx + sw <= x or sx >= x + w: new.append((sx, sy, sw)); continue
                if sx < x: new.append((sx, sy, x - sx))
                if sx + sw > x + w: new.append((x + w, sy, sx + sw - x - w))
            new.append((x, t, w)); sky = sorted(new)
        return pos
    lo, hi = .1, 1.6
    for _ in range(18):
        m = (lo + hi) / 2
        if attempt(m): lo = m
        else: hi = m
    return attempt(lo), lo
def sheet(a, src, spec, isl):
    from PIL import Image; from scipy.ndimage import gaussian_filter as blur, uniform_filter as box
    tex = {}
    for m, mn in enumerate(a['mats']):
        root = f'{src if m < 3 or "shoes" not in spec else src.rsplit("/", 2)[0] + "/" + spec["shoes"][0]}/Textures/'; fs = os.listdir(root)
        o = lambda k, mode: np.asarray(Image.open(root + next(f for f in fs if f'_{mn}_{k}' in f)).convert(mode)).astype(np.float32) / 255 if any(f'_{mn}_{k}' in f for f in fs) else None
        tex[m] = (o('color', 'RGBA'), o('normal', 'RGB'), o('specular', 'L'))
    items = [dict(w=(i[4][0] - i[3][0]) * tex[i[0]][0].shape[1], h=(i[4][1] - i[3][1]) * tex[i[0]][0].shape[0], d=DENS[i[1]] * spec.get('dens', {}).get(i[1], 1)) for i in isl]; pos, s = pack(items, SHEET)
    A = np.zeros((SHEET, SHEET, 4), np.float32); A[..., :3] = .25; NN = np.zeros((SHEET, SHEET, 4), np.float32); NN[:] = (.5, .5, .85, .5); UV = a['UV'].copy(); lum3 = np.array([.2126, .7152, .0722]); pad = 5; gain = spec.get('gain', 1)
    ref = None
    for i in isl: # skin tone, read off the cheeks
        if i[1] == 'face': c = tex[i[0]][0]; H, Wd = c.shape[:2]; q = np.concatenate([c[int(H * y):int(H * (y + .03)), int(Wd * x):int(Wd * (x + .03)), :3].reshape(-1, 3) for x, y in ((.41, .31), (.56, .31), (.485, .19))]); ref = np.median(q, 0)
    for k, (m, kind, t, lo, hi) in enumerate(isl):
        x, y, w, h = pos[k]; c, n, sp = tex[m]; H, Wd = c.shape[:2]; ex, ey = (hi - lo) / [w, h] * pad; bx = ((lo[0] - ex) * Wd, (1 - hi[1] - ey) * H, (hi[0] + ex) * Wd, (1 - lo[1] + ey) * H)
        def cut(im):
            im = im if im.ndim == 3 else im[..., None]; H1, W1 = im.shape[:2]; r = []; b = np.array(bx) * [W1 / Wd, H1 / H, W1 / Wd, H1 / H]; p = 80; big = np.pad(im, ((p, p), (p, p), (0, 0)), 'edge')
            for j in range(im.shape[2]): r.append(np.asarray(Image.fromarray(big[..., j]).resize((w + 2 * pad, h + 2 * pad), Image.LANCZOS, box=tuple(b + p))))
            return np.clip(np.stack(r, -1), 0, 1)
        C = cut(c); N = cut(n) if n is not None else np.full(C.shape[:2] + (3,), .5); S = cut(sp)[..., 0] if sp is not None else np.full(C.shape[:2], .05); L = C[..., :3] @ lum3; Z = np.zeros(C.shape[:2] + (4,), np.float32); Z[..., :2] = N[..., :2]
        l0 = ref @ lum3; ch = np.abs(C[..., :3] / np.maximum(L, .02)[..., None] - ref / l0).sum(-1); sat = C[..., :3].max(-1) - C[..., :3].min(-1); s0 = ref.max() - ref.min()
        if kind != 'hair' and kind != 'lash': C[..., 3] = 1
        if kind in ('face', 'cap'):
            rough_ = np.sqrt(np.maximum(box(L * L, 7) - box(L, 7) ** 2, 0)) / np.maximum(L, .05); hair = np.maximum.reduce([np.clip((.62 - L / l0) / .22, 0, 1), np.clip((.55 - sat / np.maximum(L, .05) / (s0 / l0)) / .25, 0, 1), np.clip((blur(rough_, 4) - .085) / .06, 0, 1)]); hair = np.clip(blur(hair, 3) * 1.5 - .25, 0, 1) if kind == 'face' else np.ones_like(L)
            Z[..., 3] = .40 - .10 * hair; Z[..., 2] = (1 - hair) * np.clip(.74 - 1.3 * S, .44, .76) + hair * .58; C[..., :3] *= gain
        elif kind == 'eye': Z[..., 3] = .20; Z[..., 2] = .06; Z[..., :2] = .5
        elif kind == 'mouth': Z[..., 3] = .10; Z[..., 2] = .30; Z[..., :2] = .5 + (Z[..., :2] - .5) * .6
        elif kind in ('hair', 'lash'): Z[..., 3] = .30; Z[..., 2] = .55; Z[..., :2] = .5
        else:
            skin = np.ones_like(L) if kind == 'hand' else np.zeros_like(L); parts = [p for p in spec['skin'] if p != 'hand']
            if kind == 'body' and parts: # bare forearms and throats: skin coloured, and where skin can be
                from PIL import ImageDraw
                im = Image.new('L', (w + 2 * pad, h + 2 * pad)); dr = ImageDraw.Draw(im); ok = [BI[b] for b in BONES if ('arm' in parts and b.startswith('lowerarm')) or ('chest' in parts and b in ('neck_01', 'spine_03', 'clavicle_l', 'clavicle_r'))]
                for q in t:
                    if a['W'][a['LV'][a['T'][q]]][:, ok].sum(1).mean() > .5: u = a['UV'][a['T'][q]]; dr.polygon([(float((p[0] - lo[0]) / (hi[0] - lo[0]) * w + pad), float((hi[1] - p[1]) / (hi[1] - lo[1]) * h + pad)) for p in u], fill=255)
                skin = np.clip(blur(((ch < .34) & (L > l0 * .45) & (sat > s0 * .45)).astype(np.float32), 3) * 2 - .5, 0, 1) * (np.asarray(im) > 0)
            C[..., :3] *= 1 + (gain - 1) * skin[..., None]; metal = np.clip((S - .38) / .1, 0, 1) * (sat < .08); Z[..., 3] = np.where(skin > .5, .40, .5 + .4 * metal); Z[..., 2] = np.where(skin > .5, np.clip(.74 - 1.3 * S, .46, .76), np.clip(.96 - 2.7 * S, .40, .95))
        sl = (slice(y - pad, y + h + pad), slice(x - pad, x + w + pad)); A[sl] = C; NN[sl] = Z; u = a['T'][t].ravel(); UV[u, 0] = (x + (a['UV'][u, 0] - lo[0]) / (hi[0] - lo[0]) * w) / SHEET; UV[u, 1] = (y + (hi[1] - a['UV'][u, 1]) / (hi[1] - lo[1]) * h) / SHEET
    im = lambda q: Image.fromarray((np.clip(q, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA'); return im(A), im(NN), UV, s, [(i[1], pos[k]) for k, i in enumerate(isl)]

# ------------------------------------------------------------------ vest and rucksack (decimetres)
def gear(P, F, W, J, woman):
    from scipy.spatial import cKDTree
    def push_out(P, Q, QN, gap, reach=.55):
        for _ in range(2):
            d, i = cKDTree(Q).query(P, k=6); n = QN[i].mean(1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); s = ((P[:, None] - Q[i]) * n[:, None]).sum(-1).mean(1); m = (d[:, 0] < reach) & (s < gap); P[m] += n[m] * (gap - s[m])[:, None]
        return P
    out = []; T = np.load(HERE + '/torso.npz'); k = 'f' if woman else 'm'; TJ = T[k + 'J'][:, :3]; O0 = T[k + 'P'].astype(float); F0 = T[k + 'F']; w0 = REST['bones'].index; n_, s_, a_, h_ = w0('neck_01'), w0('spine_02'), w0('upperarm_l'), w0('spine_03')
    # the template torso, moved between this body's shoulders, neck and waist
    ky = (J[BI['neck_01'], 1] - J[BI['pelvis'], 1]) / (TJ[n_, 1] - TJ[0, 1]); kx = J[BI['upperarm_l'], 0] / TJ[a_, 0]; P0 = np.column_stack([O0[:, 0] * kx, J[BI['pelvis'], 1] + (O0[:, 1] - TJ[0, 1]) * ky, O0[:, 2] - TJ[h_, 2] + J[BI['spine_03'], 2]])
    trunk = [BI[b] for b in ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'neck_01')]; tw = W[:, trunk].sum(1); FT = F[(tw[F] > .55).all(1)]; Q, QN = scatter(P, FT); vt = np.unique(FT); d, i = cKDTree(P[vt]).query(P0, k=8); g = 1 / (d + .15); w = (W[vt][i] * g[..., None]).sum(1); w[:, [b for b in range(NB) if b not in trunk]] = 0; w /= w.sum(1, keepdims=True)
    neck = J[BI['neck_01'], 1]; waist = P0[:, 1].min(); F = F0; P = P0.copy(); E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); nb = [[] for _ in P]
    for a, b in E: nb[a].append(b); nb[b].append(a)
    nb = [list(set(x)) for x in nb]; key = {}
    for a, b in E: key[(a, b)] = key.get((a, b), 0) + 1
    rim = [(a, b) for a, b in E if (b, a) not in key]; rv = {a for a, _ in rim} | {b for _, b in rim}
    # how far the clothes underneath stand out from it, smoothed, and never less
    ring = {i: [k for k in nb[i] if k in rv] for i in rv}
    def ease(X, k): q = np.array([X[x].mean(0) if i not in rv else X[ring[i]].mean(0) if len(ring[i]) == 2 else X[i] for i, x in enumerate(nb)]); return X * (1 - k) + q * k
    for it in range(26): P = ease(P, .6)
    n = normals(P, F)
    for it in range(6): n = ease(n, .6)
    n /= np.linalg.norm(n, axis=1, keepdims=True); h = np.zeros(len(P)); tq = cKDTree(Q)
    for i, c in enumerate(tq.query_ball_point(P, 1.5)):
        if c: d = Q[c] - P[i]; t = d @ n[i]; m = np.linalg.norm(d - t[:, None] * n[i], axis=1) < .28; h[i] = max(-.3, t[m].max()) if m.any() else 0
    h = np.minimum(h, 1.3); h = np.array([max(h[i], h[x].max()) for i, x in enumerate(nb)])
    for it in range(7): h = ease(h, .6)
    P = P + n * (h + .06)[:, None]
    for it in range(3): P = ease(P, .4)
    n = normals(P, F); O = P + n * .10; Pv = [O]; Nv = [n]; Wv = [w]; Fv = [F]; nO = len(O); r = sorted(rv); ri = {v: k for k, v in enumerate(r)}
    a = np.array([O[v] for v in r]); b = np.array([P[v] - n[v] * .12 for v in r]); Pv += [a, b]; Nv += [n[r]] * 2; Wv += [w[r]] * 2; fr = []
    for x, y in rim: i, j = ri[x], ri[y]; fr += [[nO + j, nO + i, nO + len(r) + i], [nO + j, nO + len(r) + i, nO + len(r) + j]]
    Fv.append(np.array(fr)); base = nO + 2 * len(r); tree = cKDTree(O)
    def lump(c, U, Vv, Nn, hw, hh, hd, wi, k=.72): # soft-cornered box
        nonlocal base
        q = []; fs = []
        for (z, s) in ((-.2, 1), (.55, 1), (1, k)):
            for x, y in ((-1, -1), (-.75, -1), (.75, -1), (1, -1), (1, -.8), (1, .8), (1, 1), (.75, 1), (-.75, 1), (-1, 1), (-1, .8), (-1, -.8)): m = .93 if abs(x) == 1 and abs(y) == 1 else 1; q.append(c + U * hw * x * s * m + Vv * hh * y * s * m + Nn * hd * z)
        for L in range(2):
            for i in range(12): j = (i + 1) % 12; fs += [[L * 12 + i, L * 12 + j, L * 12 + 12 + j], [L * 12 + i, L * 12 + 12 + j, L * 12 + 12 + i]]
        for i in range(1, 11): fs.append([24, 24 + i, 24 + i + 1])
        q = np.array(q); fs = np.array(fs); Pv.append(q); Nv.append(normals(q, fs)); Wv.append(np.repeat(w[wi][None], len(q), 0)); Fv.append(fs + base); base += len(q)
    yb = waist + .75
    for x in (-.95, 0, .95): i = np.argmin((O[:, 0] - x) ** 2 + (O[:, 1] - yb) ** 2 + 100 * (O[:, 2] < J[BI['spine_02'], 2])); N0 = n[i] * [1, .2, 1]; N0 /= np.linalg.norm(N0); U = np.cross([0, 1, 0], N0); U /= np.linalg.norm(U); lump(O[i], U, np.array([0, 1., 0]), N0, .40, .72, .42, i, .9)
    i = np.argmin((O[:, 0] - .95) ** 2 + (O[:, 1] - neck + 1.35) ** 2 + 100 * (O[:, 2] < J[BI['spine_03'], 2])); N0 = n[i]; U = np.cross([0, 1, 0], N0); U /= np.linalg.norm(U); lump(O[i], U, np.cross(N0, U), N0, .42, .55, .26, i, .92)
    def done():
        P, N, Wt, Fc = map(np.concatenate, (Pv, Nv, Wv, Fv)); a = np.abs(N); k = np.where((a[:, 1] > a[:, 0]) & (a[:, 1] > a[:, 2]), 1, np.where(a[:, 0] > a[:, 2], 0, 2)); uv = np.where((k == 0)[:, None], P[:, [2, 1]], np.where((k == 1)[:, None], P[:, [0, 2]], P[:, [0, 1]])); uv = uv * .1 / .45; uv -= np.floor(uv.min(0)); return P * .1, N, uv / 8, Wt, Fc
    out.append(done())
    # rucksack: a round-cornered canvas bag, lid, two side pockets and shoulder straps
    Pv, Nv, Wv, Fv = [], [], [], []; base = 0; back = O[O[:, 2] < J[BI['spine_03'], 2]]; yc = neck - 2.35; bz = back[np.argsort(np.abs(back[:, 1] - yc) + np.abs(back[:, 0]))[:6], 2].min(); wi = int(np.argmin(O[:, 0] ** 2 + (O[:, 1] - yc) ** 2 + 100 * (O[:, 2] > J[BI['spine_03'], 2]))); w = np.repeat(np.eye(NB)[BI['spine_03']][None], len(O), 0)
    Bk = np.array([0, 0, -1.]); Ur = np.array([-1., 0, 0]); Up = np.array([0, 1., 0]); lump(np.array([0, yc, bz + .25]), Ur, Up, Bk, 1.45, 2.0, 1.55, wi, .84); lump(np.array([0, yc + 1.72, bz + .05]), Ur, -Bk, Up, 1.5, .95, .42, wi, .8); lump(np.array([0, yc - .75, bz - 1.15]), Ur, Up, Bk, .95, .95, .62, wi, .88)
    for sg in (-1, 1): lump(np.array([sg * 1.42, yc - .6, bz - .55]), np.array([0, 0, sg * 1.]), Up, np.array([sg * 1., 0, 0]), .5, 1.05, .5, wi, .85)
    for sg in (-1, 1): # straps lie on the vest surface
        x = sg * .98; pts = []
        for t in np.linspace(0, 1, 15): ang = np.pi * (.02 + .98 * t); c = np.array([x * (1 + .12 * np.sin(ang)), (neck - .35) - (1 - np.sin(ang)) * 1.9, J[BI['spine_03'], 2] - np.cos(ang) * .9]); i = tree.query(c)[1]; pts.append(O[i] * [0, 1, 1] + [x, 0, 0] + n[i] * .09)
        pts = np.array(pts)
        for _ in range(3): pts[1:-1] = (pts[:-2] + pts[1:-1] * 2 + pts[2:]) / 4
        q = np.concatenate([pts + [-.24, 0, 0], pts + [.24, 0, 0]]); fs = []; m = len(pts)
        for i in range(m - 1): fs += [[i, i + 1, m + i + 1], [i, m + i + 1, m + i]]
        fs = np.array(fs); nn = normals(q, fs); fs = fs if nn[m // 2, 1] > 0 else fs[:, ::-1]; Pv.append(q); Nv.append(normals(q, fs)); Wv.append(w[:len(q)]); Fv.append(fs + base); base += len(q)
    out.append(done()); return out

# ------------------------------------------------------------------ levels of detail
def fewer(P, F, UV, W, tris):
    """Blender's edge collapse, seams kept. F indexes P; UV is per corner"""
    import bpy
    me = bpy.data.meshes.new('m'); me.from_pydata(P.tolist(), [], F.tolist()); lv = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lv)
    if len(lv) != F.size: raise RuntimeError('face count changed')
    me.uv_layers.new(name='uv').data.foreach_set('uv', UV.astype(np.float32).ravel()); ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob); used = []
    for b in range(NB):
        ids = np.where(W[:, b] > .004)[0]
        if len(ids):
            g = ob.vertex_groups.new(name=str(b)); used.append(b)
            for i in ids: g.add([int(i)], float(W[i, b]), 'REPLACE')
    if len(F) > tris * 1.05: m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(F); m.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get(); q = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg); q.calc_loop_triangles(); nv = len(q.vertices); p = np.zeros(nv * 3); q.vertices.foreach_get('co', p); n = np.zeros(nv * 3); q.vertices.foreach_get('normal', n); w = np.zeros((nv, NB))
    for v in q.vertices:
        for g in v.groups: w[v.index, used[g.group]] = g.weight
    lv = np.zeros(len(q.loops), int); q.loops.foreach_get('vertex_index', lv); uv = np.zeros(len(lv) * 2, np.float32); q.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); T = np.array([t.loops[:] for t in q.loop_triangles]).reshape(-1, 3); bpy.data.objects.remove(ob)
    _, fi, inv = np.unique(np.column_stack([lv, np.round(uv * 4096)]), axis=0, return_index=True, return_inverse=True); return p.reshape(-1, 3)[lv[fi]], n.reshape(-1, 3)[lv[fi]], uv[fi], w[lv[fi]], inv.ravel()[T], None

def build(root, out, name):
    spec = CAST[name]; src = f"{root}/{spec['src']}"; a = load(f"{src}/Export/{src.split('/')[-1]}_facial.fbx")
    if 'shoes' in spec: d = spec['shoes']; reshoe(a, load(f"{root}/{d[0]}/Export/{d[0].split('/')[-1]}_facial.fbx"), d[1], d[2])
    repose(a); k = spec['tall'] / 1.80 if not spec.get('woman') else spec['tall'] / 1.72; a['P'] *= k; a['J'] *= k; a['D'] *= k
    isl = islands(a); A, N, UV, s, where = sheet(a, src, spec, isl); os.makedirs(out, exist_ok=True); A.save(f'{out}/{name}_a.png'); N.save(f'{out}/{name}_n.png'); T, LV = a['T'], a['LV']; kind = np.empty(len(T), object)
    for i in isl: kind[i[2]] = i[1]
    # level 0: every corner of the original, with its own normal
    _, fi, inv = np.unique(np.column_stack([LV, np.round(UV * 8192), np.round(a['LN'] * 60)]), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); v = LV[fi]; order = np.argsort(np.isin(kind, ('hair', 'lash')), kind='stable'); L0 = (a['P'][v], a['LN'][fi], UV[fi], a['W'][v], inv[T[order]], a['D'][v]); lods = [[L0]]
    def piece(kinds):
        t = T[np.isin(kind, kinds)]
        if not len(t): return None
        vid, i2 = np.unique(LV[t], return_inverse=True); i2 = i2.reshape(-1, 3); ok = (i2[:, 0] != i2[:, 1]) & (i2[:, 1] != i2[:, 2]) & (i2[:, 0] != i2[:, 2]); t, i2 = t[ok], i2[ok]; _, u = np.unique(np.sort(i2, 1), axis=0, return_index=True); u = np.sort(u); return a['P'][vid], i2[u], UV[t[u].ravel()], a['W'][vid]
    for body, head, hair in ((2000, 1150, 500), (720, 330, 160)): lods.append([fewer(*q, n) for q, n in ((piece(('body', 'hand')), body), (piece(('face', 'eye')), head), (piece(('cap',)), head // 4), (piece(('hair',)), hair)) if q])
    F = np.concatenate([LV[T[np.isin(kind, ('body',))]]]); G = gear(a['P'] * 10, F, a['W'], a['J'] * 10, spec.get('woman', False))
    for g in G:
        for r in (1, .3): lods.append([fewer(g[0], g[4], g[2][g[4]].reshape(-1, 2), g[3], int(len(g[4]) * r))])
    st = {}
    for li, L in enumerate(lods):
        n0 = 0; q = [[], [], [], [], []]; D = []
        for l in L: [q[i].append(l[i] + (n0 if i == 4 else 0)) for i in range(5)]; D.append(l[5]); n0 += len(l[0])
        for i, c in enumerate('PNUWF'): st[f'{li}{c}'] = np.concatenate(q[i])
        if li == 0: st['0D'] = D[0]
    e = (a['J'][BI['eye_l']] + a['J'][BI['eye_r']]) / 2; np.savez_compressed(f'{out}/{name}.npz', J=a['J'], eye=e, h=a['P'][:, 1].max(), n=len(lods), **st); print(name, 'scale %.2f' % s, 'tris', [len(st[f'{i}F']) for i in range(len(lods))], 'verts', [len(st[f'{i}P']) for i in range(len(lods))], {k: sum(1 for i in isl if i[1] == k) for k in DENS}, [w for w in where if w[0] in ('face', 'eye', 'hand')], flush=True)

def pack_all(work, out):
    from PIL import Image
    blob = []; off = 0; meta = {}
    def put(a):
        nonlocal off
        b = np.ascontiguousarray(a).tobytes(); pad = (4 - off % 4) % 4; blob.append(b'\0' * pad); off += pad; o = off; blob.append(b); off += len(b); return o
    for name in CAST:
        d = np.load(f'{work}/{name}.npz'); e = meta[name] = dict(lods=[], joints=np.round(d['J'], 4).tolist(), h=round(float(d['h']), 4), eye=np.round(d['eye'], 4).tolist())
        for li in range(int(d['n'])):
            P, N, U, W, F = (d[f'{li}{c}'] for c in 'PNUWF'); I = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, I, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9); w8 = np.floor(w * 255 + .5).astype(int); w8[:, 0] += 255 - w8.sum(1)
            lo, hi = P.min(0), P.max(0); q = np.zeros((len(P), 4), np.uint16); q[:, :3] = np.round((P - lo) / (hi - lo) * 65535); nn = np.zeros((len(P), 4), np.int8); nn[:, :3] = np.round(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9) * 127)
            l = dict(n=len(P), t=int(F.size), lo=np.round(lo, 5).tolist(), hi=np.round(hi, 5).tolist(), p=put(q), nr=put(nn), uv=put(np.round(np.clip(U, 0, 1) * 65535).astype(np.uint16)), bi=put(I.astype(np.uint8)), bw=put(w8.astype(np.uint8)), ix=put(F.astype(np.uint16)))
            if li == 0: D = d['0D']; m = np.abs(D).max((0, 2)); l['face'] = [dict(o=put(np.column_stack([np.round(D[:, k] / m[k] * 127), np.zeros(len(D))]).astype(np.int8)), k=round(float(m[k]), 5)) for k in range(D.shape[1])]
            e['lods'].append(l)
        A = Image.open(f'{work}/{name}_a.png'); A.save(f'{out}/{name}_a.webp', quality=84, method=5, exact=True); N = Image.open(f'{work}/{name}_n.png'); N.resize((SHEET // 2,) * 2, Image.BOX).save(f'{out}/{name}_n.webp', quality=90, alpha_quality=100, method=5, exact=True)
    raw = b''.join(blob); open(f'{out}/people.b64.txt', 'w').write(base64.b64encode(gzip.compress(raw, 9)).decode()); json.dump(dict(bones=BONES, faces=[f for f, _ in FACES], people=meta), open(f'{out}/people.json', 'w')); print('raw', len(raw), {f: os.path.getsize(f'{out}/{f}') for f in sorted(os.listdir(out))})

if __name__ == '__main__': (build if sys.argv[1] == 'build' else pack_all)(*sys.argv[2:])

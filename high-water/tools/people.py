#!/usr/bin/env python3
"""Assemble the islanders from MakeHuman data: morph the base body, fit the clothes, bind to the
game skeleton and pack every texture of one person into a single sheet.

usage: python3 tools/people.py <mpfb2 data dir> <unpacked asset packs dir> <out dir> [name ...]
Writes <out>/<name>.npz (geometry, weights, joints) + <name>_a.png / <name>_n.png
"""
import glob, gzip, json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

MH, PACKS, OUT = sys.argv[1:4]
ATLAS = 2048
rng = np.random.default_rng(7)

# ------------------------------------------------------------------ obj / mhclo / target readers
def read_obj(path):
    v, vt, f, ft, g = [], [], [], [], []
    cur = ''
    for ln in open(path, errors='ignore'):
        s = ln.split()
        if not s: continue
        if s[0] == 'v': v.append([float(x) for x in s[1:4]])
        elif s[0] == 'vt': vt.append([float(x) for x in s[1:3]])
        elif s[0] == 'g': cur = s[1] if len(s) > 1 else ''
        elif s[0] == 'f':
            q = [p.split('/') for p in s[1:]]
            f.append([int(p[0]) - 1 for p in q]); ft.append([int(p[1]) - 1 if len(p) > 1 and p[1] else 0 for p in q]); g.append(cur)
    return np.array(v), np.array(vt) if vt else np.zeros((1, 2)), f, ft, g

def read_target(path):
    d = np.zeros((19158, 3))
    for ln in gzip.open(path, 'rt'):
        s = ln.split()
        if len(s) == 4 and s[0][0] != '#': d[int(s[0])] = [float(x) for x in s[1:]]
    return d

def T(name): return read_target(os.path.join(MH, 'targets', name + '.target.gz'))

BASE_V, BASE_VT, BASE_F, BASE_FT, BASE_G = read_obj(os.path.join(MH, '3dobjs/base.obj'))
RIG = json.load(open(os.path.join(MH, 'rigs/standard/rig.game_engine.json')))
WT = json.load(open(os.path.join(MH, 'rigs/standard/weights.game_engine.json')))['weights']
CUBES = {}
for f, g in zip(BASE_F, BASE_G):
    if g.startswith('joint-'): CUBES.setdefault(g, set()).update(f)

BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
         'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
         'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'] + \
        [f'{n}_{i:02d}_{s}' for s in 'lr' for n in ('thumb', 'index', 'middle', 'ring', 'pinky') for i in (1, 2, 3)]
BI = {b: i for i, b in enumerate(BONES)}
W = np.zeros((19158, len(BONES)))
for b, L in WT.items():
    j = BI.get(b, BI['pelvis'])
    for i, w in L: W[int(i), j] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

def joints(V):
    J = np.zeros((len(BONES), 6))
    for b, j in BI.items():
        for k, e in enumerate(('head', 'tail')):
            h = RIG[b][e]
            if h['strategy'] == 'CUBE': p = V[sorted(CUBES[h['cube_name']])].mean(0)
            elif h['strategy'] == 'MEAN': p = V[h['vertex_indices']].mean(0)
            elif h['strategy'] == 'VERTEX': p = V[h['vertex_index']]
            else: raise ValueError(h['strategy'])
            J[j, 3 * k:3 * k + 3] = p
    return J

def body(gender, age, eth, muscle, weight, height, props, extra):
    """gender 0 f .. 1 m, age 0 young .. 1 old, muscle/weight -1..1"""
    V = BASE_V.copy()
    gs = [('female', 1 - gender), ('male', gender)]; ags = [('young', 1 - age), ('old', age)]
    mu = [('minmuscle', max(-muscle, 0)), ('averagemuscle', 1 - abs(muscle)), ('maxmuscle', max(muscle, 0))]
    we = [('minweight', max(-weight, 0)), ('averageweight', 1 - abs(weight)), ('maxweight', max(weight, 0))]
    for g, wg in gs:
        for a, wa in ags:
            if wg * wa < 1e-3: continue
            for e, w_ in eth.items(): V += T(f'macrodetails/{e}-{g}-{a}') * wg * wa * w_
            for m, wm in mu:
                for w, ww in we:
                    k = wg * wa * wm * ww
                    if k < 1e-3: continue
                    V += T(f'macrodetails/universal-{g}-{a}-{m}-{w}') * k
                    if height:
                        V += T(f'macrodetails/height/{g}-{a}-{m}-{w}-' + ('maxheight' if height > 0 else 'minheight')) * k * abs(height)
                    if props:
                        V += T(f'macrodetails/proportions/{g}-{a}-{m}-{w}-' + ('idealproportions' if props > 0 else 'uncommonproportions')) * k * abs(props)
    for t, w in extra.items(): V += T(t) * w
    return V

# ------------------------------------------------------------------ fitted parts (clothes, hair, eyes)
def find(name, kind='clothes'):
    d = glob.glob(os.path.join(PACKS, '*', kind, name))
    if not d: raise FileNotFoundError(name)
    return d[0]

def read_mat(path):
    m = {}
    for ln in open(path, errors='ignore'):
        s = ln.split()
        if len(s) >= 2 and s[0] in ('diffuseTexture', 'normalmapTexture', 'specularmapTexture'): m[s[0]] = os.path.join(os.path.dirname(path), ' '.join(s[1:]))
        if len(s) >= 4 and s[0] == 'diffuseColor': m['color'] = [float(x) for x in s[1:4]]
    return m

def fit(V, d, mat=None, clo=None):
    clo = clo or sorted(glob.glob(d + '/*.mhclo'))[0]
    scale = {}; rows = []; dele = []; mode = ''; info = {}
    for ln in open(clo, errors='ignore'):
        s = ln.split()
        if not s or s[0].startswith('#'): continue
        if s[0] in ('x_scale', 'y_scale', 'z_scale'): scale[s[0][0]] = (int(s[1]), int(s[2]), float(s[3]))
        elif s[0] == 'verts': mode = 'v'
        elif s[0] == 'delete_verts': mode = 'd'; s = s[1:]
        elif s[0] in ('obj_file', 'material'): info[s[0]] = ' '.join(s[1:])
        elif mode == 'v' and (s[0][0].isdigit()):
            if len(s) == 1: rows.append([int(s[0])] * 3 + [1, 0, 0, 0, 0, 0])
            else: rows.append([int(x) for x in s[:3]] + [float(x) for x in s[3:9]])
        elif mode == 'v': mode = ''
        if mode == 'd':
            t = [x for x in s if x != 'delete_verts']; i = 0
            while i < len(t):
                if i + 2 < len(t) and t[i + 1] == '-': dele += range(int(t[i]), int(t[i + 2]) + 1); i += 3
                else: dele.append(int(t[i])); i += 1
    R = np.array(rows); I = R[:, :3].astype(int); B = R[:, 3:6]; O = R[:, 6:9]
    S = np.array([abs(V[scale[a][0], k] - V[scale[a][1], k]) / scale[a][2] if a in scale else 1.0 for k, a in enumerate('xyz')])
    P = (V[I] * B[:, :, None]).sum(1) + O * S
    w = (W[I] * np.abs(B)[:, :, None]).sum(1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    v0, vt, f, ft, _g = read_obj(os.path.join(d, info['obj_file']))
    if len(P) != len(v0): raise ValueError(f'{d}: {len(P)} bindings for {len(v0)} vertices')
    m = read_mat(mat or os.path.join(d, info['material']))
    return dict(P=P, W=w, vt=vt, f=f, ft=ft, dele=set(dele), mat=m, name=os.path.basename(d))

def tri(f, ft):
    a, b = [], []
    for q, t in zip(f, ft):
        for k in range(1, len(q) - 1): a.append([q[0], q[k], q[k + 1]]); b.append([t[0], t[k], t[k + 1]])
    return np.array(a, int).reshape(-1, 3), np.array(b, int).reshape(-1, 3)

def normals(P, F):
    n = np.zeros_like(P); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

# ------------------------------------------------------------------ texture sheet
def img(path, mode='RGBA'):
    im = Image.open(path)
    return im.convert(mode)

def tinted(im, tint=None, sat=None, gain=1.0, recolor=None, med=0.5, flat=1.0):
    a = np.asarray(im).astype(np.float32) / 255
    rgb = a[..., :3]; lum = (rgb * [0.2126, 0.7152, 0.0722]).sum(-1, keepdims=True)
    if recolor is not None: # keep the weave, change the dye
        rgb = np.asarray(recolor) ** (1 / 2.2) * np.clip((lum / max(med, 0.02)) ** flat, 0, 2.0)
    if sat is not None: rgb = lum + (rgb - lum) * sat
    if tint is not None: rgb = rgb * np.asarray(tint)
    a[..., :3] = np.clip(rgb * gain, 0, 1)
    return Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGBA')

def islands(FT, vt):
    """connected uv islands -> list of (triangle indices, rect)"""
    n = len(vt); par = np.arange(n)
    # weld identical uv coordinates so islands split only at real seams
    _, inv = np.unique(np.round(vt, 6), axis=0, return_inverse=True); inv = inv.ravel(); par = np.arange(inv.max() + 1); F = inv[FT]
    def root(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for t in F:
        a, b, c = root(t[0]), root(t[1]), root(t[2]); par[b] = a; par[root(c)] = a
    r = np.array([root(x) for x in F[:, 0]]); out = []
    for k in np.unique(r):
        ti = np.where(r == k)[0]; uv = vt[FT[ti]].reshape(-1, 2); out.append([ti, uv.min(0), uv.max(0)])
    # merge islands whose boxes overlap a lot or are tiny neighbours
    ch = True
    while ch:
        ch = False
        for i in range(len(out)):
            for j in range(len(out) - 1, i, -1):
                a, b = out[i], out[j]; lo = np.minimum(a[1], b[1]); hi = np.maximum(a[2], b[2])
                A = np.prod(a[2] - a[1]) + np.prod(b[2] - b[1])
                if np.prod(hi - lo) < A * 1.12 + 1e-5: out[i] = [np.concatenate([a[0], b[0]]), lo, hi]; out.pop(j); ch = True
    return out

def pack(items, size, pad=6):
    """items: list of dict(w,h) in wanted texels; find the biggest scale that fits, shelf packing"""
    def attempt(s):
        order = sorted(range(len(items)), key=lambda i: -items[i]['h']); x = y = rowh = 0; pos = {}
        for i in order:
            w = max(8, int(items[i]['w'] * s)) + pad * 2; h = max(8, int(items[i]['h'] * s)) + pad * 2
            if w > size: return None
            if x + w > size: x = 0; y += rowh; rowh = 0
            if y + h > size: return None
            pos[i] = (x + pad, y + pad, w - pad * 2, h - pad * 2); x += w; rowh = max(rowh, h)
        return pos
    lo, hi = 0.02, 8.0
    for _ in range(26):
        m = (lo + hi) / 2
        if attempt(m): lo = m
        else: hi = m
    return attempt(lo), lo

def F_of(p): return tri(p['f'], p['ft'])[0]
def surface(P, F, n=60000):
    """dense points on a mesh with their normals"""
    e1, e2 = P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]; c = np.cross(e1, e2); a = np.linalg.norm(c, axis=1); r = np.random.default_rng(1); t = r.choice(len(F), n, p=a / a.sum()); u, v = r.random(n), r.random(n); k = u + v > 1; u[k], v[k] = 1 - u[k], 1 - v[k]
    N = normals(P, F); nn = N[F[t, 0]] * (1 - u - v)[:, None] + N[F[t, 1]] * u[:, None] + N[F[t, 2]] * v[:, None]
    return P[F[t, 0]] + e1[t] * u[:, None] + e2[t] * v[:, None], nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
def push_out(P, Q, QN, gap, reach=0.55):
    """move points that sit under the surface Q out through it (decimetres)"""
    for _ in range(2):
        d, i = cKDTree(Q).query(P, k=6); n = QN[i].mean(1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); s = ((P[:, None] - Q[i]) * n[:, None]).sum(-1).mean(1); m = (d[:, 0] < reach) & (s < gap); P[m] += n[m] * (gap - s[m])[:, None]
    return P
ORDER = {'skin': 0, 'shoe': 1, 'pants': 2, 'top': 3}
def kind_of(n):
    return 'shoe' if 'boot' in n or 'shoe' in n else 'pants' if any(k in n for k in ('pants', 'jeans', 'trouser')) else 'top' if any(k in n for k in ('sweater', 'shirt', 'jacket', 'lusekofta', 'cardigan')) else None
def layer(parts, F_of):
    """cloth over cloth: the outer piece is eased outwards, what it hides is dropped"""
    L = sorted([p for p in parts if kind_of(p['name'])], key=lambda p: p.get('over', ORDER[kind_of(p['name'])]))
    for i, p in enumerate(L):
        for q in L[:i]:
            Fq = F_of(q); Fp = F_of(p); used = np.unique(Fp); Q, QN = surface(q['P'], Fq); p['P'][used] = push_out(p['P'][used], Q, QN, 0.055)
    pants = [p for p in L if kind_of(p['name']) == 'pants' or 'coverall' in p['name']] or [p for p in parts if 'coverall' in p['name']]
    for q in L:
        if kind_of(q['name']) == 'shoe' and 'over' not in q and pants: # only the foot of the boot shows below the hem
            hem = np.percentile(pants[0]['P'][np.unique(F_of(pants[0])), 1], 1) + 0.12; keep = [not all(q['P'][v, 1] > hem for v in f) for f in q['f']]; q['f'] = [f for f, z in zip(q['f'], keep) if z]; q['ft'] = [f for f, z in zip(q['ft'], keep) if z]; m = q['P'][:, 1] > hem - 0.25; c = np.where(q['P'][:, 0] > 0, 1, -1)
            for sd in (1, -1):
                k = c == sd; top = k & m; ax = q['P'][k & (q['P'][:, 1] > hem)].mean(0) if (k & (q['P'][:, 1] > hem)).any() else q['P'][k].mean(0); t = np.clip((q['P'][top, 1] - hem + 0.25) / 0.4, 0, 1)[:, None] * 0.35; q['P'][top, ::2] += (ax[::2] - q['P'][top, ::2]) * t
    for h in parts:
        if any(k in h['name'] for k in ('knitted_hat', 'patrol_cap', 'fishing_hat', 'flat_cap')):
            H = h['P']; rim = np.percentile(H[:, 1], 12 if 'knit' in h['name'] else 30)
            for q in parts:
                if q.get('kind') == 'hair': keep = [not any(q['P'][v, 1] > rim for v in f) for f in q['f']]; q['f'] = [f for f, z in zip(q['f'], keep) if z]; q['ft'] = [f for f, z in zip(q['ft'], keep) if z]
    for i, q in enumerate(L):
        for p in L[i + 1:]:
            Q, QN = surface(p['P'], F_of(p)); d, k = cKDTree(Q).query(q['P'], k=4); s = ((q['P'][:, None] - Q[k]) * QN[k]).sum(-1).max(1); hid = (d[:, 0] < 0.6) & (s < -0.02) & (np.linalg.norm((q['P'][:, None] - Q[k]) - s[:, None, None] * QN[k], axis=-1).min(1) < 0.12)
            keep = [not all(hid[v] for v in f) for f in q['f']]; q['f'] = [f for f, z in zip(q['f'], keep) if z]; q['ft'] = [f for f, z in zip(q['ft'], keep) if z]

CANVAS = None
def gear(V, J, parts):
    """load vest and rucksack cut to this body: (positions, normals, uv, weights, faces) each"""
    from scipy.spatial import ConvexHull
    out = []; dom = W.argmax(1); neck = J[BI['neck_01'], 1]; waist = J[BI['spine_02'], 1] - 0.25; sh = abs(J[BI['upperarm_l'], 0]); ok = {BI[b] for b in ('spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'neck_01', 'pelvis')}
    lim = lambda y: sh * (1.10 if y < neck - 1.9 else 0.83 - 0.10 * max(0, (y - (neck - 0.8))))
    good = np.array([dom[i] in ok and waist < V[i, 1] < neck - 0.18 and abs(V[i, 0]) < lim(V[i, 1]) for i in range(13380)] + [False] * (len(V) - 13380))
    f = [q for q, g in zip(BASE_F, BASE_G) if g == 'body' and all(good[i] for i in q)]; F = np.array([[q[0], q[k], q[k + 1]] for q in f for k in range(1, len(q) - 1)]); vid, inv = np.unique(F, return_inverse=True); F = inv.reshape(-1, 3); P = V[vid].copy(); w = W[vid]
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); nb = [[] for _ in P]
    for a, b in E: nb[a].append(b); nb[b].append(a)
    nb = [list(set(x)) for x in nb]; key = {}; 
    for a, b in E: key[(a, b)] = key.get((a, b), 0) + 1
    rim = [(a, b) for a, b in E if (b, a) not in key]; rv = {a for a, _ in rim} | {b for _, b in rim}
    n = normals(P, F); P = P + n * 0.22; tops = [p for p in parts if kind_of(p['name']) == 'top' or 'coverall' in p['name'] or 'suit' in p['name']]
    for it in range(10): Q = np.array([P[x].mean(0) if i not in rv or len(x) < 2 else (P[i] * 0.5 + np.mean([P[k] for k in x if k in rv], axis=0) * 0.5) for i, x in enumerate(nb)]); P = P * 0.45 + Q * 0.55
    for p in tops: Q, QN = surface(p['P'], F_of(p)); P = push_out(P, Q, QN, 0.26, 0.9)
    n = normals(P, F); O = P + n * 0.10; Pv = [O]; Nv = [n]; Wv = [w]; Fv = [F]; nO = len(O); r = sorted(rv); ri = {v: k for k, v in enumerate(r)}
    a = np.array([O[v] for v in r]); b = np.array([P[v] - n[v] * 0.12 for v in r]); Pv += [a, b]; Nv += [n[r]] * 2; Wv += [w[r]] * 2; fr = []
    for x, y in rim: i, j = ri[x], ri[y]; fr += [[nO + j, nO + i, nO + len(r) + i], [nO + j, nO + len(r) + i, nO + len(r) + j]]
    Fv.append(np.array(fr)); base = nO + 2 * len(r); tree = cKDTree(O)
    def lump(c, U, Vv, Nn, hw, hh, hd, wi, k=0.72): # soft-cornered box
        nonlocal base
        q = []; fs = []
        for (z, s) in ((-0.2, 1), (0.55, 1), (1, k)):
            for x, y in ((-1, -1), (-0.75, -1), (0.75, -1), (1, -1), (1, -0.8), (1, 0.8), (1, 1), (0.75, 1), (-0.75, 1), (-1, 1), (-1, 0.8), (-1, -0.8)): m = 0.93 if abs(x) == 1 and abs(y) == 1 else 1; q.append(c + U * hw * x * s * m + Vv * hh * y * s * m + Nn * hd * z)
        for L in range(2):
            for i in range(12): j = (i + 1) % 12; fs += [[L * 12 + i, L * 12 + j, L * 12 + 12 + j], [L * 12 + i, L * 12 + 12 + j, L * 12 + 12 + i]]
        for i in range(1, 11): fs.append([24, 24 + i, 24 + i + 1])
        q = np.array(q); fs = np.array(fs); Pv.append(q); Nv.append(normals(q, fs)); Wv.append(np.repeat(w[wi][None], len(q), 0)); Fv.append(fs + base); base += len(q)
    yb = waist + 0.75; front = [np.array([x, yb, 9.0]) for x in (-0.95, 0.0, 0.95)]
    for c in front: i = np.argmin((O[:, 0] - c[0]) ** 2 + (O[:, 1] - c[1]) ** 2 + 100 * (O[:, 2] < J[BI['spine_02'], 2])); N0 = n[i] * [1, 0.2, 1]; N0 /= np.linalg.norm(N0); Uu = np.cross([0, 1, 0], N0); Uu /= np.linalg.norm(Uu); lump(O[i], Uu, np.array([0, 1.0, 0]), N0, 0.40, 0.72, 0.42, i, 0.9)
    i = np.argmin((O[:, 0] - 0.95) ** 2 + (O[:, 1] - neck + 1.35) ** 2 + 100 * (O[:, 2] < J[BI['spine_03'], 2])); N0 = n[i]; Uu = np.cross([0, 1, 0], N0); Uu /= np.linalg.norm(Uu); lump(O[i], Uu, np.cross(N0, Uu), N0, 0.42, 0.55, 0.26, i, 0.92)
    def done():
        P, N, Wt, Fc = np.concatenate(Pv), np.concatenate(Nv), np.concatenate(Wv), np.concatenate(Fv); a = np.abs(N); k = np.where((a[:, 1] > a[:, 0]) & (a[:, 1] > a[:, 2]), 1, np.where(a[:, 0] > a[:, 2], 0, 2)); uv = np.where((k == 0)[:, None], P[:, [2, 1]], np.where((k == 1)[:, None], P[:, [0, 2]], P[:, [0, 1]])); uv = uv * 0.1 / 0.45; uv -= np.floor(uv.min(0)); return P * 0.1, N, uv / 8, Wt, Fc
    out.append(done())
    # rucksack: a round-cornered canvas bag, lid, two side pockets and shoulder straps
    Pv, Nv, Wv, Fv = [], [], [], []; base = 0; back = O[O[:, 2] < J[BI['spine_03'], 2]]; yc = neck - 2.35; bz = back[np.argsort(np.abs(back[:, 1] - yc) + np.abs(back[:, 0]))[:6], 2].min(); wi = int(np.argmin((O[:, 0]) ** 2 + (O[:, 1] - yc) ** 2 + 100 * (O[:, 2] > J[BI['spine_03'], 2]))); w = np.repeat(np.eye(len(BONES))[BI['spine_03']][None], len(O), 0)
    Bk = np.array([0, 0, -1.0]); Ur = np.array([-1.0, 0, 0]); Up = np.array([0, 1.0, 0]); lump(np.array([0, yc, bz + 0.25]), Ur, Up, Bk, 1.45, 2.0, 1.55, wi, 0.84); lump(np.array([0, yc + 1.72, bz + 0.05]), Ur, Bk * -1, Up, 1.5, 0.95, 0.42, wi, 0.8); lump(np.array([0, yc - 0.75, bz - 1.15]), Ur, Up, Bk, 0.95, 0.95, 0.62, wi, 0.88)
    for sgn in (-1, 1): lump(np.array([sgn * 1.42, yc - 0.6, bz - 0.55]), np.array([0, 0, sgn * 1.0]), Up, np.array([sgn * 1.0, 0, 0]), 0.5, 1.05, 0.5, wi, 0.85)
    for sgn in (-1, 1): # straps lie on the vest surface
        x = sgn * 0.98; pts = []
        for t in np.linspace(0, 1, 15): ang = np.pi * (0.02 + 0.98 * t); zt = -np.cos(ang); yy = (neck - 0.35) - (1 - np.sin(ang)) * 1.9; c = np.array([x * (1 + 0.12 * np.sin(ang)), yy, J[BI['spine_03'], 2] + zt * 0.9]); i = tree.query(c)[1]; pts.append(O[i] * [0, 1, 1] + [x, 0, 0] + n[i] * 0.09)
        pts = np.array(pts); 
        for _ in range(3): pts[1:-1] = (pts[:-2] + pts[1:-1] * 2 + pts[2:]) / 4
        q = np.concatenate([pts + [-0.24, 0, 0], pts + [0.24, 0, 0]]); fs = []; m = len(pts)
        for i in range(m - 1): fs += [[i, i + 1, m + i + 1], [i, m + i + 1, m + i]]
        fs = np.array(fs); nn = normals(q, fs); fs = fs if nn[m // 2, 1] > 0 else fs[:, ::-1]; Pv.append(q); Nv.append(normals(q, fs)); Wv.append(w[:len(q)]); Fv.append(fs + base); base += len(q)
    out.append(done()); return out

def build(name, spec):
    V = body(**spec['body'])
    ymin = V[[i for f, g in zip(BASE_F, BASE_G) if g == 'body' for i in f]][:, 1].min()
    V[:, 1] -= ymin; V *= spec['tall'] * 10 / V[:13380, 1].max()
    J = joints(V)
    parts = []
    for c in spec['wear']:
        q = fit(V, find(c['id'], c.get('kind', 'clothes')), mat=glob.glob(os.path.join(PACKS, '*', c['mat']))[0] if 'mat' in c else None); q.update({k: v for k, v in c.items() if k not in ('id', 'mat')}); parts.append(q)
    dele = set().union(*[p['dele'] for p in parts]) if parts else set()
    dom = W.argmax(1); neck = J[BI['neck_01'], 1]
    ok_b = {BI[b] for b in BONES if b[:4] in ('head', 'neck', 'hand', 'thum', 'inde', 'midd', 'ring', 'pink') or (spec.get('arms') and b.startswith('lowerarm'))}
    def shown(f): return any(dom[i] in ok_b or (dom[i] in (BI['spine_03'], BI['clavicle_l'], BI['clavicle_r']) and V[i, 1] > neck - 0.7) for i in f)
    bf = [(f, ft) for f, ft, g in zip(BASE_F, BASE_FT, BASE_G) if g == 'body' and not all(i in dele for i in f) and shown(f)]
    skin = spec['skin']; sd = glob.glob(os.path.join(PACKS, '*', 'skins', skin))[0]
    sk = [p for p in glob.glob(sd + '/*.png') + glob.glob(sd + '/*.jpg') if 'thumb' not in p and not p.lower().endswith(('_n.png', 'norm.png', 'normal.png'))]
    bodyp = dict(P=V, W=W, vt=BASE_VT, f=[x[0] for x in bf], ft=[x[1] for x in bf], mat=dict(diffuseTexture=max(sk, key=os.path.getsize)), name='skin', rough=0.52, dens=spec.get('skinDens', 1.3), skin=True, gain=spec.get('skinGain', 1.0), tint=spec.get('skinTint'))
    parts.insert(0, bodyp)
    clothed = set().union(*[p['dele'] for p in parts[1:]]) if len(parts) > 1 else set()
    layer(parts, F_of)
    P_, N_, UV_, W_, F_, K_ = [], [], [], [], [], []; items = []; base = 0
    for pi, p in enumerate(parts):
        F, FT = tri(p['f'], p['ft'])
        if p.get('dropShared') is not None: pass
        # degenerate triangles out
        ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, FT = F[ok], FT[ok]
        n = normals(p['P'], F)
        vt = p['vt'].copy(); vt = vt - np.floor(vt.min(0) + 1e-6) if (vt.max() > 1.01 or vt.min() < -0.01) else vt
        p['tex'] = img(p['mat']['diffuseTexture']) if 'diffuseTexture' in p['mat'] and os.path.exists(p['mat']['diffuseTexture']) else Image.new('RGBA', (64, 64), tuple(int(255 * c) for c in p['mat'].get('color', [0.5] * 3)) + (255,))
        q = np.asarray(p['tex'].resize((256, 256))).astype(np.float32) / 255; uvm = Image.new('L', (256, 256)); dr = ImageDraw.Draw(uvm)
        for t in FT: dr.polygon([(vt[k, 0] * 256, (1 - vt[k, 1]) * 256) for k in t], fill=255)
        um = (np.asarray(uvm) > 0) & (q[..., 3] > 0.5); p['med'] = float(np.median((q[..., :3] @ [0.2126, 0.7152, 0.0722])[um])) if um.any() else 0.5
        p['nrm'] = img(p['mat']['normalmapTexture'], 'RGB') if 'normalmapTexture' in p['mat'] and os.path.exists(p['mat']['normalmapTexture']) else None
        for ti, lo, hi in islands(FT, vt):
            # texel density follows the real surface area so every part is equally sharp
            A3 = np.linalg.norm(np.cross(p['P'][F[ti, 1]] - p['P'][F[ti, 0]], p['P'][F[ti, 2]] - p['P'][F[ti, 0]]), axis=1).sum() / 2
            u = vt[FT[ti]]; e1 = u[:, 1] - u[:, 0]; e2 = u[:, 2] - u[:, 0]; Au = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum() / 2
            asp = p['tex'].size[1] / p['tex'].size[0]
            k = np.sqrt(A3 / max(Au, 1e-9)) * 100 * p.get('dens', 1.0); sz = np.maximum(hi - lo, 1e-4) * k
            items.append(dict(pi=pi, ti=ti, lo=lo, hi=hi, w=sz[0], h=sz[1]))
        p['tri'] = (F, FT, n, vt)
    pos, s = pack(items, ATLAS)
    A = Image.new('RGBA', (ATLAS, ATLAS), (90, 80, 70, 0)); NN = np.zeros((ATLAS, ATLAS, 4), np.float32); NN[..., :2] = 0.5; NN[..., 2] = 0.8; NN[..., 3] = 0.5
    for k, it in enumerate(items):
        p = parts[it['pi']]; F, FT, n, vt = p['tri']; x, y, w, h = pos[k]; W0, H0 = p['tex'].size; lo, hi = it['lo'], it['hi']
        pad = 6; ex, ey = (hi - lo) / [w, h] * pad
        box = ((lo[0] - ex) * W0, (1 - hi[1] - ey) * H0, (hi[0] + ex) * W0, (1 - lo[1] + ey) * H0)
        def cut(im, bg):
            W1, H1 = im.size; b = (box[0] * W1 / W0, box[1] * H1 / H0, box[2] * W1 / W0, box[3] * H1 / H0)
            cx = im.crop(tuple(int(np.floor(q)) if i < 2 else int(np.ceil(q)) for i, q in enumerate(b))); ox, oy = np.floor(b[0]), np.floor(b[1])
            return cx.resize((w + 2 * pad, h + 2 * pad), Image.LANCZOS if cx.size[0] > w else Image.BICUBIC, box=(max(0, b[0] - ox), max(0, b[1] - oy), min(cx.size[0], b[2] - ox), min(cx.size[1], b[3] - oy)))
        t = tinted(cut(p['tex'], None), p.get('tint'), p.get('sat'), p.get('gain', 1.0), p.get('recolor'), p['med'], p.get('flat', 1.0))
        if p.get('opaque', p.get('kind', 'clothes') == 'clothes'): t.putalpha(255)
        if p['name'] == 'skin': t.putalpha(255)
        A.paste(t, (x - pad, y - pad))
        block = np.zeros((h + 2 * pad, w + 2 * pad, 4), np.float32); block[..., 3] = 0.5 + 0.5 * p.get('metal', 0)
        lum = np.asarray(t.convert('L')).astype(np.float32) / 255
        if p['nrm'] is not None:
            q = np.asarray(cut(p['nrm'], None).convert('RGB')).astype(np.float32) / 255; block[..., 0] = q[..., 0]; block[..., 1] = q[..., 1]
        else: # fine relief from the photograph itself
            gy, gx = np.gradient(lum); g = p.get('relief', 0.8); block[..., 0] = np.clip(0.5 - gx * g, 0, 1); block[..., 1] = np.clip(0.5 + gy * g, 0, 1)
        r = p.get('rough', 0.86); block[..., 2] = np.clip(r + (lum.mean() - lum) * p.get('roughVar', 0.25), 0.08, 1)
        NN[y - pad:y + h + pad, x - pad:x + w + pad] = block
        # vertices: split per uv
        ti = it['ti']; key = np.stack([F[ti].ravel(), FT[ti].ravel()], 1); uq, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
        uv = vt[uq[:, 1]]; uu = (x + (uv[:, 0] - lo[0]) / (hi[0] - lo[0] + 1e-9) * w) / ATLAS; vv = (y + (hi[1] - uv[:, 1]) / (hi[1] - lo[1] + 1e-9) * h) / ATLAS
        P_.append(p['P'][uq[:, 0]]); N_.append(n[uq[:, 0]]); UV_.append(np.stack([uu, vv], 1)); W_.append(p['W'][uq[:, 0]]); F_.append(inv.reshape(-1, 3) + base); K_.append(np.full(len(ti), it['pi'])); base += len(uq)
    P = np.concatenate(P_) * 0.1; N = np.concatenate(N_); UV = np.concatenate(UV_); WW = np.concatenate(W_); F = np.concatenate(F_); K = np.concatenate(K_)
    os.makedirs(OUT, exist_ok=True)
    A.save(f'{OUT}/{name}_a.png'); Image.fromarray((NN * 255 + 0.5).astype(np.uint8), 'RGBA').save(f'{OUT}/{name}_n.png')
    G = gear(V, J, parts); hats = [i for i, p in enumerate(parts) if len(p['f']) and any(k in p['name'] for k in ('hat', 'cap', 'beanie', 'helmet'))]
    np.savez_compressed(f'{OUT}/{name}.npz', hats=hats, **{f'g{i}_{k}': a for i, g in enumerate(G) for k, a in zip(('P', 'N', 'UV', 'W', 'F'), g)}, P=P, N=N, UV=UV, W=WW, F=F, K=K, J=J * 0.1, names=[p['name'] for p in parts], bones=BONES, bodyV=V * 0.1)
    print(name, 'verts', len(P), 'tris', len(F), 'height %.2f' % (V[:13380, 1].max() * 0.1), 'texel scale %.2f' % s, {p['name']: int((K == i).sum()) for i, p in enumerate(parts)})

EY = dict(id='low-poly', kind='eyes', rough=0.12, opaque=True, dens=2.5)
def brow(n): return dict(id=f'eyebrow{n:03d}', kind='eyebrows', dens=1.6, rough=0.8)
LASH = dict(id='eyelashes01', kind='eyelashes', dens=1.2, rough=0.8)
def hair(n, **k): return dict(id=n, kind='hair', dens=0.9, rough=0.62, **k)

PEOPLE = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'people.json')))
if __name__ == '__main__':
    for n in sys.argv[4:] or PEOPLE:
        s = PEOPLE[n]; s['wear'] = [dict(EY, mat='eyes/materials/' + s.get('eyes', 'brown') + '.mhmat'), LASH] + [brow(s.pop('brow', 1))] + s['wear']; build(n, s)

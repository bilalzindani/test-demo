"""Grow a coat of hair for every islander: python hair.py <assets/people>
Reads the packed people (people.json, people.b64.txt, <name>_a.webp, <name>_n.webp) and writes hair.json + hair.b64.txt:
a fitted cap for scalp, beard and wool hats, with the length, lie, colour and thickness of the hair at every point.
The game draws that cap as many thin layers with single hairs in them (js/render/surface.js, HAIR)."""
import sys, json, gzip, base64, numpy as np
from PIL import Image
D = sys.argv[1].rstrip('/') + '/'
J = json.load(open(D + 'people.json')); B = gzip.decompress(base64.b64decode(open(D + 'people.b64.txt').read()))
# len: scalp, beard (m); lean: how flat the hair lies; curl; thin: share of hairs; cards: drop the flat hair strips, grow from the scalp
WHO = {
    'keel':   dict(len=.013, beard=.0065, lean=.8, curl=0, thin=1, cards=1),
    'marl':   dict(len=.0055, beard=.002, lean=.2, curl=1, thin=1),
    'harrow': dict(len=.014, beard=0, lean=.55, curl=0, thin=1, cards=1, up=1),
    'rook':   dict(len=.022, beard=.006, lean=.1, curl=1, thin=1, puff=1),
    'sorrel': dict(len=.010, beard=.011, lean=.9, curl=.25, thin=1),
    'petra':  dict(len=.0045, beard=0, lean=1.6, curl=0, thin=.55, over=1, tie=[0, .055, -.115]),
    'tamsin': dict(len=.0045, beard=0, lean=1.6, curl=0, thin=.55, over=1, tie=[0, .02, -.12]),
    'wren':   dict(len=.0055, beard=0, lean=1.8, curl=0, thin=.6, over=1),
    'dorn':   dict(len=.0075, beard=0, lean=.9, curl=0, thin=.9),
    'calder': dict(len=.014, beard=0, lean=.75, curl=.2, thin=1),
    'bram':   dict(len=.010, beard=.005, lean=.9, curl=0, thin=1),
    'ines':   dict(len=.0045, beard=0, lean=1.6, curl=0, thin=.55, over=1, tie=[0, .05, -.12]),
}
# half the width of the skull, and how far behind the eyes it ends: what a helmet has to go over
HEAD = {'keel': (.0865, -.182), 'marl': (.0865, -.188), 'harrow': (.082, -.176), 'rook': (.084, -.186), 'sorrel': (.087, -.186), 'petra': (.077, -.184), 'tamsin': (.077, -.180), 'wren': (.083, -.172), 'dorn': (.083, -.176), 'calder': (.087, -.188), 'bram': (.084, -.180), 'ines': (.083, -.178)}
def ico(n):
    t = (1 + 5 ** .5) / 2; V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    V = [np.array(v) / np.linalg.norm(v) for v in V]
    for _ in range(n):
        m, G = {}, []
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in m: v = V[a] + V[b]; V.append(v / np.linalg.norm(v)); m[k] = len(V) - 1
            return m[k]
        for a, b, c in F: x, y, z = mid(a, b), mid(b, c), mid(c, a); G += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        F = G
    return np.array(V), np.array(F)
DIR, TRI = ico(4); NV = len(DIR)
E = np.concatenate([TRI[:, [0, 1]], TRI[:, [1, 2]], TRI[:, [2, 0]]]); DEG = np.bincount(E.ravel(), minlength=NV)
def spread(x, k=1, w=None):  # average over neighbours
    x = np.asarray(x, float); f = x.reshape(NV, -1).copy(); w = np.ones(NV) if w is None else w
    for _ in range(k):
        s = f * w[:, None]; c = w.copy()
        for a, b in ((0, 1), (1, 0)): np.add.at(s, E[:, a], f[E[:, b]] * w[E[:, b], None] * .5); np.add.at(c, E[:, a], w[E[:, b]] * .5)
        f = np.where(c[:, None] > 1e-6, s / np.maximum(c, 1e-6)[:, None], f)
    return f.reshape(x.shape)
def cast(C, dirs, P, I, ok):  # all hits: for each direction a list of (distance, triangle, u, v), outermost first
    a, b, c = P[I[:, 0]] - C, P[I[:, 1]] - C, P[I[:, 2]] - C; e1, e2 = b - a, c - a; out = []
    for d in dirs:
        h = np.cross(d, e2); det = (e1 * h).sum(1); g = np.abs(det) > 1e-12; f = np.where(g, 1 / np.where(g, det, 1), 0); s = -a; u = f * (s * h).sum(1); q = np.cross(s, e1); v = f * (q @ d); t = f * (e2 * q).sum(1)
        m = np.nonzero(g & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > .02) & (t < .3))[0]; o = m[np.argsort(-t[m])]; out.append([(t[i], i, u[i], v[i]) for i in o if ok(i, u[i], v[i])])
    return out
blob, meta = [], {}
def put(a):
    global blob; o = sum(map(len, blob)); b = a.tobytes(); blob.append(b + b'\0' * (-len(b) % 4)); return o
for name, o in WHO.items():
    q = J['people'][name]; l = q['lods'][0]; N = l['n']; f = lambda at, t, c: np.frombuffer(B, t, N * c, at).reshape(N, c)
    P = f(l['p'], np.uint16, 4)[:, :3] / 65535 * (np.array(l['hi']) - l['lo']) + l['lo']; uv = f(l['uv'], np.uint16, 2) / 65535; I = np.frombuffer(B, np.uint32 if l.get('i32') else np.uint16, l['t'], l['ix']).reshape(-1, 3).astype(int)
    bi, bw = f(l['bi'], np.uint8, 4), f(l['bw'], np.uint8, 4) / 255; K = [f(k['o'], np.int8, 4)[:, :3] / 127 * k['k'] for k in l['face']]
    A = np.asarray(Image.open(D + name + '_a.webp').convert('RGBA')) / 255; M = np.asarray(Image.open(D + name + '_n.webp').convert('RGBA'))[..., 3] / 255
    tap = lambda T, w: T[(w[..., 1] * (T.shape[0] - 1)).round().astype(int).clip(0, T.shape[0] - 1), (w[..., 0] * (T.shape[1] - 1)).round().astype(int).clip(0, T.shape[1] - 1)]
    J5 = np.array(q['joints'][5][:3]); eye = np.array(q['eye']); top = P[I].mean(1)[:, 1] > J5[1] - .10; tri = np.nonzero(top)[0]
    # strips of hair: pieces of the picture with see-through edges
    par = np.arange(N)
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for t in I[tri]: a, b, c = map(find, t); par[b] = a; par[find(c)] = a
    root = np.array([find(t[0]) for t in I[tri]]); W = np.array([[.34, .33, .33], [.7, .15, .15], [.15, .7, .15], [.15, .15, .7]]); smp = np.einsum('sk,tkc->tsc', W, uv[I[tri]]); al = tap(A[..., 3], smp).mean(1); card = np.zeros(len(tri), bool)
    for r in np.unique(root): m = root == r; card[m] = al[m].mean() < .97
    hairy = (np.abs(tap(M, smp) - .3) < .05).mean(1) > .5; card &= hairy
    C = np.array([0, eye[1] + .015, J5[2] + .012])
    use = tri if o.get('puff') or o.get('over') else tri[~card]; T = I[use]
    solid = lambda i, u, v: tap(A[..., 3], uv[T[i]].T @ np.array([1 - u - v, u, v])) > .5 and tap(M, uv[T[i]].T @ np.array([1 - u - v, u, v])) > .25
    H = cast(C, DIR, P, T, solid); hit = np.array([len(h) > 0 for h in H]); r = np.zeros(NV); dens = np.zeros(NV); wool = np.zeros(NV); UV = np.zeros((NV, 2)); col = np.zeros((NV, 3)); BA = np.zeros((NV, 3)); TI = np.zeros(NV, int)
    for i, h in enumerate(H):
        if not h: continue
        t, k, u, v = h[0]; b = np.array([1 - u - v, u, v]); r[i] = t; TI[i] = k; BA[i] = b; w = uv[T[k]].T @ b; off = np.array([[0, 0], *[(np.cos(a) * s, np.sin(a) * s) for s in (.004, .008) for a in np.arange(6) * np.pi / 3]]); s = tap(M, w + off); hm = np.abs(s - .3) < .05; dens[i] = hm.mean() if hm[0] else hm.mean() * .5; c = tap(A[..., :3], w + off) ** 2.2; col[i] = c[hm].mean(0) if hm.any() else c.mean(0); wool[i] = (np.abs(s - .5) < .06).mean(); UV[i] = w
    p = C + DIR * r[:, None]; rel = p - [0, eye[1], 0]
    face = (rel[:, 2] > eye[2] - .045) & (np.abs(rel[:, 0]) < .068) & (rel[:, 1] > -.03) & (rel[:, 1] < .052); low = p[:, 1] < J5[1] - .035; front = (rel[:, 2] > J5[2] + .02) & (rel[:, 1] < .0); nose = (np.abs(rel[:, 0]) < .021) & (rel[:, 1] > -.043) & (rel[:, 1] < .02) & (rel[:, 2] > eye[2] - .01); dens[face | low | ~hit | nose | (front if not o['beard'] else nose)] = 0
    ear = (r - spread(r, 6) > .0022) & (np.abs(rel[:, 0]) > .05) & (rel[:, 1] > -.065) & (rel[:, 1] < .045); ear = spread(ear * 1., 1) > .12; dens[ear] = 0  # nothing grows on the ears
    dens *= np.clip((p[:, 1] - np.where(rel[:, 2] > J5[2] + .01, J5[1] - .012, J5[1] - .035)) / .022, 0, 1)  # and it thins out down the neck
    hat = (wool > .5) & (rel[:, 1] > .025) if name == 'sorrel' else np.zeros(NV, bool)
    if name == 'bram': dens *= np.clip((np.where(rel[:, 2] < -.06, -.004, .018) - rel[:, 1]) / .008, 0, 1)
    d = spread(dens, 1); d = np.where(dens > .02, np.maximum(d, dens * .8), d * .6); d[ear] = 0
    beard = 1 - np.clip((rel[:, 1] + .010) / .03, 0, 1); beard *= np.clip((rel[:, 2] - J5[2] - .012) / .02, 0, 1); L = (o['len'] * (1 - beard) + o['beard'] * beard)
    if o.get('up'): L = L * (.55 + .9 * np.clip((rel[:, 1] - .06) / .06, 0, 1))
    if name in ('keel', 'calder', 'dorn'): L = L * (.5 + .5 * np.clip((rel[:, 1] - .005) / .06, 0, 1) + (0 if name == 'dorn' else .25) * np.clip((rel[:, 1] - .09) / .03, 0, 1))  # short at the sides
    L *= np.clip(d * 1.6, 0, 1); near = spread(hit * 1., 1)
    rs = r.copy(); keep = hit * 1.
    rs = spread(r, 7 if o.get('puff') else 3 if o.get('over') else 2, np.where(dens > .05, 1, .35) * keep * np.where(ear, .02, 1)); rs = np.where(d > .02, rs, r); rs = np.minimum(rs, r + np.where(rel[:, 1] > -.012, .02, .0012)) if o.get('puff') else np.minimum(rs, r + .0012)
    if o.get('puff'): rs = rs - .010 * np.clip(d * 1.5, 0, 1) * (1 - beard)
    if hat.any(): d = np.where(hat, .42, d); L = np.where(hat, .0019, L); rs = np.where(hat, r, rs); col = np.where(hat[:, None], np.maximum(col, .012) * 1.5, col)
    col = spread(col, 2, np.where(dens > .3, 1, .02) if not hat.any() else np.where((dens > .3) | hat, 1, .02))
    p = C + DIR * (rs - .0006)[:, None]
    n = np.zeros((NV, 3)); fn = np.cross(p[TRI[:, 1]] - p[TRI[:, 0]], p[TRI[:, 2]] - p[TRI[:, 0]])
    for k in range(3): np.add.at(n, TRI[:, k], fn)
    n = spread(n, 1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    # which way it lies: from the crown outwards, towards the knot, or down
    crown = C + np.array([.012, .10, -.055]); g = p - crown
    if o.get('tie'): g = np.array(o['tie']) + [0, eye[1], 0] - p
    elif name == 'wren': g = np.tile([0., -1, 0], (NV, 1)) + .5 * (p - crown)
    if o.get('up'): k = np.clip((rel[:, 1] - .07) / .04, 0, 1)[:, None]; g = g * (1 - k) + k * np.array([.02, .05, .10])
    g = g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9); g = g * (1 - beard)[:, None] + beard[:, None] * np.array([0, -1, .15]); g -= n * (g * n).sum(1, keepdims=True); g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    keepT = (d[TRI].max(1) > .04) & hit[TRI].all(1) & (np.ptp(rs[TRI], axis=1) < (.016 if o.get('puff') else .011)) & ~ear[TRI].any(1); Tn = TRI[keepT]; ids = np.unique(Tn); re = -np.ones(NV, int); re[ids] = np.arange(len(ids)); Tn = re[Tn]
    # where the picture runs on without a seam, its own detail can be used
    span = np.ptp(UV[TRI], axis=1).max(1); flat = np.ones(NV)
    for k in range(3): np.minimum.at(flat, TRI[:, k], (span < .045) * 1.)
    flat[hat] = 0
    # bones and face movement come from the skin underneath
    vb, vw = np.zeros((len(ids), 4), np.uint8), np.zeros((len(ids), 4)); mk = [np.zeros((len(ids), 3)) for _ in K]
    for j, i in enumerate(ids):
        acc = {}
        for k in range(3):
            vi = T[TI[i]][k]
            for x in range(4): acc[bi[vi, x]] = acc.get(bi[vi, x], 0) + bw[vi, x] * BA[i, k]
            for z in range(len(K)): mk[z][j] += K[z][vi] * BA[i, k]
        for x, (b, w) in enumerate(sorted(acc.items(), key=lambda e: -e[1])[:4]): vb[j, x] = b; vw[j, x] = w
    vw /= np.maximum(vw.sum(1, keepdims=True), 1e-9); lo, hi = p[ids].min(0), p[ids].max(0); LM = .03; s8 = lambda a: np.clip(np.round(a * 127), -127, 127).astype(np.int8); u8 = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8)
    pos = np.concatenate([np.round((p[ids] - lo) / (hi - lo) * 65535), np.round(np.clip(L[ids] / LM, 0, 1) * 65535)[:, None]], 1).astype(np.uint16); th = np.where(hat, 1, o['thin'])
    m = dict(n=len(ids), t=int(Tn.size), lo=lo.round(5).tolist(), hi=hi.round(5).tolist(), len=LM, lean=o['lean'], curl=o['curl'], p=put(pos), nr=put(np.concatenate([s8(n[ids]), s8(np.clip(d * th, 0, 1))[ids, None]], 1)), g=put(np.concatenate([s8(g[ids]), s8(hat[ids, None] * 1.)], 1)), c=put(np.concatenate([u8(np.clip(col[ids], 0, 1) ** (1 / 2.2)), u8(flat[ids, None])], 1)), uv=put(np.round(np.clip(UV[ids], 0, 1) * 65535).astype(np.uint16)), bi=put(vb), bw=put(u8(vw)))
    m['face'] = []
    for i, z in enumerate(mk):  # only what the jaw and the mouth do
        if i < 4: m['face'].append(dict(k=0)); continue
        k = float(np.abs(z).max()) or 1e-6; m['face'].append(dict(o=put(np.concatenate([s8(z / k), np.zeros((len(ids), 1), np.int8)], 1)), k=round(k, 6)))
    m['ix'] = put(Tn.astype(np.uint16))
    # the body without its strips: which triangles to leave out up close
    if o.get('cards') or o.get('puff'): bald = np.ones(len(I), bool); bald[tri[card]] = False; m['body'] = put(I[bald].astype(np.uint16)); m['bodyT'] = int(bald.sum() * 3)
    # a chin strap: pulled tight from the helmet's edge, down in front of the ears and under the jaw
    zc = eye[2] + (.008 + HEAD[name][1]) / 2; kx = (HEAD[name][0] + .0235) / .110; m['helm'] = dict(o=[0, round(float(eye[1] + .030 - J5[1]), 4), round(float(zc - J5[2]), 4)], k=[round(kx, 4), 1, round(((.008 - HEAD[name][1]) / 2 + .034) / .131, 4)])
    TL = np.array([.101 * kx, eye[1] + .012, zc + .030]); C0 = np.array([0, eye[1] - .055, zc + .050]); skin = I[tri]; ok2 = lambda i, u, v: tap(A[..., 3], uv[skin[i]].T @ np.array([1 - u - v, u, v])) > .5 and abs(tap(M, uv[skin[i]].T @ np.array([1 - u - v, u, v])) - .35) < .09
    U = np.array([0, -.90, .44]); U /= np.linalg.norm(U); h = cast(C0, [U], P, skin, ok2)[0]; under = C0 + U * h[0][0]; w = np.cross(TL * [2, 0, 0], under - TL); w /= np.linalg.norm(w); w *= np.sign(w[2]) or 1; ax = np.array([1., 0, 0]); ay = np.cross(w, ax); ay *= np.sign(ay[1]); cen = np.array([0, *(TL + (under - TL) * .45)[1:]]); rows = []
    from scipy.spatial import ConvexHull
    for side in (-1, 0, 1):
        q0 = []; an = np.linspace(-np.pi * .98, -np.pi * .02, 90); wd = .0085 + .0045 * np.exp(-((an + np.pi / 2) / .42) ** 2)
        for t, wi in zip(an, wd):
            g_ = ax * np.cos(t) + ay * np.sin(t); c_ = cen + w * side * wi; hh = cast(c_, [g_], P, skin, ok2)[0]; hh = [x for x in hh if x[0] < .135]
            if hh and (c_ + g_ * hh[0][0])[1] < TL[1] - .03: q0.append(((g_ * hh[0][0]) @ ax, (g_ * hh[0][0]) @ ay))
        e_ = TL - cen; q0 = np.array(q0 + [(e_[0], e_ @ ay), (-e_[0], e_ @ ay)]); q0[:, 0] = np.where(np.abs(q0[:, 0]) > 0, q0[:, 0], 0); hv = q0[ConvexHull(q0).vertices]; s_ = np.argmin(np.hypot(hv[:, 0] + e_[0], hv[:, 1] - e_ @ ay)); hv = np.roll(hv, -s_, 0)
        if hv[1, 1] > hv[-1, 1]: hv = np.concatenate([hv[:1], hv[1:][::-1]])
        # drop the closing edge along the top
        z_ = int(np.argmin(np.hypot(hv[:, 0] - e_[0], hv[:, 1] - e_ @ ay))); hv = hv[:z_ + 1]; sl = np.r_[0, np.cumsum(np.hypot(*np.diff(hv, axis=0).T))]; ss = np.linspace(0, sl[-1], 49); r2 = np.stack([np.interp(ss, sl, hv[:, k]) for k in (0, 1)], 1)
        for _ in range(2): r2[1:-1] = (r2[:-2] + r2[1:-1] * 2 + r2[2:]) / 4
        rows.append((r2, ss, side))
    mid2, ss, _ = rows[1]; tn_ = np.gradient(mid2, axis=0); tn_ /= np.linalg.norm(tn_, axis=1, keepdims=True); nn = np.stack([tn_[:, 1], -tn_[:, 0]], 1); nn *= np.sign((nn * (mid2 - mid2.mean(0))).sum(1, keepdims=True)); an = np.arctan2(mid2[:, 1], mid2[:, 0]); wd = .0085 + .0045 * np.exp(-((an + np.pi / 2) / .42) ** 2); SP, SN, SU = [], [], []
    for (r_, up_, sd, nk) in ((0, .0002, -1, -.9), (0, .0024, -1, -.3), (1, .0032, 0, 0), (2, .0024, 1, .3), (2, .0002, 1, .9)):
        r2 = rows[r_][0]; q3 = cen + np.outer(r2[:, 0] + nn[:, 0] * up_, ax) + np.outer(r2[:, 1] + nn[:, 1] * up_, ay) + w * (sd * wd)[:, None]; nv = np.outer(nn[:, 0], ax) + np.outer(nn[:, 1], ay) + w * nk; SP.append(q3); SN.append(nv / np.linalg.norm(nv, axis=1, keepdims=True)); SU.append(np.stack([ss / .5, np.full(49, (sd * .008 + nk * .001 + .02) / .5)], 1))
    SP, SN, SU = map(np.concatenate, (SP, SN, SU)); ST = np.array([[a, a + 1, a + 49, a + 1, a + 50, a + 49] for r_ in range(4) for a in (r_ * 49 + np.arange(48))]).reshape(-1, 3); used = np.unique(skin); near_ = used[np.argmin(((SP[:, None] - P[used][None]) ** 2).sum(2), 1)]; fade = np.clip((TL[1] - .02 - SP[:, 1]) / .04, 0, 1)[:, None]
    lo, hi = SP.min(0), SP.max(0); st = dict(n=len(SP), t=int(ST.size), lo=lo.round(5).tolist(), hi=hi.round(5).tolist(), p=put(np.concatenate([np.round((SP - lo) / (hi - lo) * 65535), np.zeros((len(SP), 1))], 1).astype(np.uint16)), nr=put(np.concatenate([s8(SN), np.zeros((len(SP), 1), np.int8)], 1)), uv=put(np.round(np.clip(SU, 0, 1) * 65535).astype(np.uint16)), bi=put(np.tile(np.array([5, 0, 0, 0], np.uint8), (len(SP), 1))), bw=put(np.tile(np.array([255, 0, 0, 0], np.uint8), (len(SP), 1))), ix=put(ST.astype(np.uint16)), face=[])
    for i, k_ in enumerate(K):
        if i < 4: st['face'].append(dict(k=0)); continue
        z = (k_[near_] * fade).reshape(5, 49, 3); z = np.tile(z.mean(0), (5, 1, 1))
        for _ in range(4): z[:, 1:-1] = (z[:, :-2] + z[:, 1:-1] * 2 + z[:, 2:]) / 4
        z = z.reshape(-1, 3); k = float(np.abs(z).max()) or 1e-6; st['face'].append(dict(o=put(np.concatenate([s8(z / k), np.zeros((len(SP), 1), np.int8)], 1)), k=round(k, 6)))
    m['strap'] = st; meta[name] = m; print(name, 'points', len(ids), 'triangles', len(Tn), 'strips', int(card.sum()), 'longest %.1f mm' % (L[ids].max() * 1e3))
raw = b''.join(blob); z = base64.b64encode(gzip.compress(raw, 9)); open(D + 'hair.b64.txt', 'wb').write(z); json.dump(meta, open(D + 'hair.json', 'w'), separators=(',', ':')); print('raw', len(raw), 'packed', len(z))

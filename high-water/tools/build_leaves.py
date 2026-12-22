#!/usr/bin/env python3
"""Compose ivy, fallen-leaf and tree-spray atlases from scanned leaves (ambientCG LeafSet005/010/016/017/021/029, CC0).

usage: build_leaves.py <folder with unpacked LeafSetNNN_1K-JPG sets> [sprays]
       build_leaves.py <Poly Haven grass_medium_02 folder> grass
Writes assets/tex/{ivy,litter}_{a,n}.webp and assets/models/spray_{sycamore,elm}_{a,n}.webp : 2x2 cells, RGB albedo + alpha cut-out / normal XY + roughness.
"""
import os, sys, math
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi

SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'tex')
rng = np.random.default_rng(1931)
def leaves(name, bad=()):
    b = f'{SRC}/{name}/{name}_1K-JPG_'
    C, N, O = (np.asarray(Image.open(b + k + '.jpg').convert(m), np.float32) / 255 for k, m in (('Color', 'RGB'), ('NormalGL', 'RGB'), ('Opacity', 'L')))
    lab, n = ndi.label(ndi.binary_dilation(O > .5, iterations=2)); out = []
    for i, sl in enumerate(ndi.find_objects(lab)):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if h < 90 or w < 60: continue
        m = np.where(lab[sl] == i + 1, O[sl], 0)
        # bleed the leaf colour outwards so no backdrop shows on the rim
        core = ndi.binary_erosion(m > .8, iterations=2); idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
        s = max(h, w); pad = lambda a, v: np.pad(a, [((s - h) // 2, s - h - (s - h) // 2), ((s - w) // 2, s - w - (s - w) // 2)] + [(0, 0)] * (a.ndim - 2), constant_values=v)
        out.append((pad(C[sl][idx[0], idx[1]], 0), pad(N[sl][idx[0], idx[1]], .5), pad(m, 0)))
    return out
def paste(A, N, M, cell, leaf, size, ang, x, y, tint, dark, tilt=.22):
    c, n, m = leaf; ox, oy = (cell % 2) * 512, (cell // 2) * 512
    rs = lambda a, mode: np.asarray(Image.fromarray((a * 255).clip(0, 255).astype(np.uint8), mode).resize((size, size), Image.LANCZOS).rotate(ang, Image.BICUBIC, expand=True), np.float32) / 255
    c, n, m = rs(c, 'RGB'), rs(n, 'RGB'), rs(m, 'L'); s = m.shape[0]; x, y = int(x - s / 2), int(y - s / 2)
    x0, y0, x1, y1 = max(0, x), max(0, y), min(512, x + s), min(512, y + s)
    if x1 <= x0 or y1 <= y0: return
    q = (slice(y0 - y, y1 - y), slice(x0 - x, x1 - x)); d = (slice(oy + y0, oy + y1), slice(ox + x0, ox + x1)); a = m[q][..., None]
    sh = ndi.gaussian_filter(m, 5)[q][..., None]; A[d] *= 1 - .45 * sh  # soft contact shade on what lies below
    lin = (c[q] ** 2.2) * tint * dark; A[d] = A[d] * (1 - a) + lin * a
    v = n[q][..., :2] * 2 - 1; r = math.radians(ang); v = np.stack([v[..., 0] * math.cos(r) - v[..., 1] * math.sin(r), v[..., 0] * math.sin(r) + v[..., 1] * math.cos(r)], -1) + rng.normal(0, tilt, 2)
    N[d] = N[d] * (1 - a) + v * a; M[d] = np.maximum(M[d], a[..., 0])
def save(name, A, N, M, rough, OUT=OUT):
    # fill colour under the transparent part so mip levels stay clean
    idx = ndi.distance_transform_edt(M < .5, return_distances=False, return_indices=True); A = A[idx[0], idx[1]]; N = N[idx[0], idx[1]]
    a = np.dstack([(A.clip(0, 1) ** (1 / 2.2)), M]); Image.fromarray((a * 255).astype(np.uint8), 'RGBA').save(f'{OUT}/{name}_a.webp', quality=88, method=6, exact=True)
    n = np.dstack([N * .5 + .5, np.full(M.shape, rough, np.float32)]); Image.fromarray((n.clip(0, 1) * 255).astype(np.uint8), 'RGB').save(f'{OUT}/{name}_n.webp', quality=88, method=6)
    print(name, 'coverage %.2f' % M.mean(), 'mean', (A[M > .5].mean(0)).round(3), {k: os.path.getsize(f'{OUT}/{name}_{k}.webp') // 1024 for k in 'an'})
new = lambda: (np.zeros((1024, 1024, 3), np.float32), np.zeros((1024, 1024, 2), np.float32), np.zeros((1024, 1024), np.float32))
only = sys.argv[2] if len(sys.argv) > 2 else ''
# grass tufts put together from single scanned blades (Poly Haven grass_medium_02, CC0); roots at the bottom edge
def blades():
    C = np.asarray(Image.open(f'{SRC}/textures/grass_medium_02_diff_1k.jpg').convert('RGB'), np.float32) / 255; N = np.asarray(Image.open(f'{SRC}/textures/grass_medium_02_nor_gl_1k.jpg').convert('RGB'), np.float32) / 255
    m = ndi.binary_closing(C.max(2) > .13, iterations=2); lab, n = ndi.label(m); out = []
    for i, sl in enumerate(ndi.find_objects(lab)):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if h < 300 or w > h * .5: continue
        q = lab[sl] == i + 1; idx = ndi.distance_transform_edt(~ndi.binary_erosion(q, iterations=1), return_distances=False, return_indices=True); rows = np.nonzero(q[-12:].any(0))[0]; root = rows.mean() if len(rows) else w / 2
        c = C[sl][idx[0], idx[1]]; out.append((c, N[sl][idx[0], idx[1]], ndi.gaussian_filter(q.astype(np.float32), .7), root, C[sl][q].mean(0)[0] > 1.06 * C[sl][q].mean(0)[1]))
    return out
def tufts():
    B = blades(); green = [b for b in B if not b[4]]; dry = [b for b in B if b[4]]; print('blades', len(green), 'green', len(dry), 'dry'); A, N, M = new()
    for cell, (n, h0, h1, lean, pd) in enumerate([(400, 130, 330, .46, .08), (360, 180, 480, .34, .16), (380, 150, 400, .42, .45), (440, 80, 230, .58, .12)]):
        ox, oy = (cell % 2) * 512, (cell // 2) * 512
        for i in range(n):
            isdry = rng.random() < pd; b = (dry if isdry and dry else green)[rng.integers(len(dry if isdry and dry else green))]; t = i / n; h = int(rng.uniform(h0, h1) * (1.05 - .35 * t)); H, W = b[2].shape; w = max(5, int(W * h / H * rng.uniform(.26, .55))); ang = rng.normal(0, lean) * (1 - .3 * t); fl = rng.random() < .5
            rs = lambda a, mode: np.asarray(Image.fromarray((a * 255).clip(0, 255).astype(np.uint8), mode).resize((w, h), Image.LANCZOS), np.float32) / 255
            c, nn, m = rs(b[0], 'RGB'), rs(b[1], 'RGB'), rs(b[2], 'L'); root = b[3] / W * w
            if fl: c, nn, m, root = c[:, ::-1], nn[:, ::-1], m[:, ::-1], w - root
            S2 = 2 * int(math.hypot(w, h)) + 4; big = np.zeros((S2, S2, 7), np.float32); by, bx = S2 // 2 - h, int(S2 / 2 - root)
            if bx < 0 or bx + w > S2: continue
            big[by:by + h, bx:bx + w] = np.dstack([c, nn, m]); big = ndi.rotate(big, -math.degrees(ang), axes=(0, 1), reshape=False, order=1)
            x, y = int(256 + rng.normal(0, 46) + ang * 40), int(507 + rng.uniform(-2, 3)); x0, y0 = x - S2 // 2, y - S2 // 2
            xa, ya, xb, yb = max(2, x0), max(2, y0), min(510, x0 + S2), min(511, y0 + S2)
            if xb <= xa or yb <= ya: continue
            q = big[ya - y0:yb - y0, xa - x0:xb - x0]; a = q[..., 6:7].clip(0, 1); d = (slice(oy + ya, oy + yb), slice(ox + xa, ox + xb)); root_sh = np.clip((507 - np.arange(ya, yb)) / 170, 0, 1)[:, None, None]
            lin = q[..., :3].clip(0, 1) ** 2.2 * (np.array([.52, .46, .31]) if isdry else np.array([.27, .58, .17])) * rng.uniform(.7, 1.25) * (.45 + .55 * t) * (.35 + .65 * root_sh)
            A[d] = A[d] * (1 - a) + lin * a; N[d] = N[d] * (1 - a) + (q[..., 3:5] * 2 - 1) * a * .5; M[d] = np.maximum(M[d], a[..., 0])
    save('grass', A, N, M, .6)
if only == 'grass': tufts(); sys.exit()
# ivy: two dense mats, a trailing strand, a loose tip
ivy = leaves('LeafSet017') + leaves('LeafSet029')[:7]; A, N, M = new()
for cell, (n, fn) in enumerate([(70, lambda t: (256 + rng.normal(0, 95), 256 + rng.normal(0, 95))), (58, lambda t: (256 + rng.normal(0, 110), 40 + 430 * t)),
                                (34, lambda t: (256 + 50 * math.sin(t * 7) + rng.normal(0, 26), 30 + 450 * t)), (26, lambda t: (256 + rng.normal(0, 70), 256 + rng.normal(0, 80)))]):
    for i in range(n):
        t = i / n; x, y = fn(t); x, y = np.clip([x, y], 62, 450); k = .45 + .55 * t + rng.normal(0, .08)
        paste(A, N, M, cell, ivy[rng.integers(len(ivy))], int(rng.uniform(64, 112)), rng.uniform(130, 230) if rng.random() < .75 else rng.uniform(0, 360), x, y, np.array([.80, .92, .62]) * rng.uniform(.8, 1.15), k)
if only != 'sprays': save('ivy', A, N, M, .52)
# fallen leaves gone brown
lit = leaves('LeafSet010') + leaves('LeafSet016') + leaves('LeafSet021') * 2; A, N, M = new()
BROWN = [(1.5, .55, .7), (1.05, .42, .5), (1.9, .85, .9), (.75, .34, .45), (1.3, .7, .5)]
for cell, n in enumerate([46, 30, 16, 9]):
    for i in range(n):
        r = 185 * math.sqrt(rng.random()); a = rng.uniform(0, 6.28); lf = lit[rng.integers(len(lit))]; g = lf[0].mean(2, keepdims=True)
        paste(A, N, M, cell, (np.clip(g * .55 + lf[0] * .45, 0, 1), lf[1], lf[2]), int(rng.uniform(80, 130)), rng.uniform(0, 360), 256 + r * math.cos(a), 256 + r * math.sin(a), np.array(BROWN[rng.integers(5)]) * rng.uniform(.7, 1.1), .6 + .4 * i / n)
if only != 'sprays': save('litter', A, N, M, .72)
# leafy branch ends for the trees: a forked twig with leaves set along it, stem at the bottom of the cell
def spray(name, lvs, size, tints, step, seed):
    rng = np.random.default_rng(seed); A, N, M = new()
    for cell in range(4):
        ox, oy = (cell % 2) * 512, (cell // 2) * 512; twigs = []
        def grow(x, y, ang, length, depth):
            pts = [(x, y)]; n = max(3, int(length / 16)); b = ang
            for k in range(n):
                b += rng.normal(0, .07) + .02 * (ang - b); x += math.sin(b) * length / n; y -= math.cos(b) * length / n; pts.append((x, y))
                if depth < 2 and k > 1 and k < n - 1 and rng.random() < (.36 if depth == 0 else .2): grow(x, y, b + rng.choice([-1, 1]) * rng.uniform(.45, .95), length * rng.uniform(.42, .68) * (1.05 - .4 * k / n), depth + 1)
            twigs.append((pts, depth))
        grow(256 + rng.uniform(-14, 14), 508, rng.uniform(-.12, .12), 350, 0)
        im = Image.new('L', (512, 512)); from PIL import ImageDraw; dr = ImageDraw.Draw(im)
        for pts, d in twigs:
            for i in range(len(pts) - 1): dr.line([pts[i], pts[i + 1]], fill=255, width=max(2, int((6 - 2 * d) * (1 - .6 * i / len(pts)))))
        t = np.asarray(im, np.float32) / 255; A[oy:oy + 512, ox:ox + 512] = t[..., None] * np.array([.075, .05, .028]); M[oy:oy + 512, ox:ox + 512] = t
        spots = []
        for pts, d in twigs:
            acc = 0; side = 1
            for i in range(1, len(pts)):
                acc += math.dist(pts[i], pts[i - 1])
                if (acc > step or i == len(pts) - 1) and (d > 0 or i > len(pts) * .3): acc = 0; side = -side; b = math.atan2(pts[i][0] - pts[i - 1][0], pts[i - 1][1] - pts[i][1]); spots.append((pts[i], b + (0 if i == len(pts) - 1 else side * rng.uniform(.5, 1.1)))); 
        rng.shuffle(spots)
        for i, (p, b) in enumerate(spots):
            z = int(rng.uniform(*size)); px, py = p[0] + math.sin(b) * z * .42, p[1] - math.cos(b) * z * .42; 
            if not (z * .6 < px < 511 - z * .6 and z * .6 < py < 511 - z * .3): continue
            paste(A, N, M, cell, lvs[rng.integers(len(lvs))], z, -math.degrees(b), px, py, np.array(tints[rng.integers(len(tints))]) * rng.uniform(.75, 1.2), .5 + .5 * i / len(spots), .42)
    save(name, A, N, M, .5, os.path.join(OUT, '..', 'models'))
spray('spray_sycamore', leaves('LeafSet010'), (46, 80), [(.36, .33, .9), (.44, .38, 1.), (.29, .29, .9), (.56, .43, 1.)], 25, 5)
spray('spray_elm', leaves('LeafSet005')[1:], (40, 68), [(.52, .56, .42), (.42, .48, .36), (.66, .56, .38)], 21, 9)

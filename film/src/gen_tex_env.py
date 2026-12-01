"""Environment textures: forest-floor ground, leaves, bark, mushroom caps.
Ground height function is shared with build_env (imported from here)."""
import sys, os, time
import numpy as np
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
import texlib as T

F32 = np.float32
PATCH = 1.2           # hero ground patch size (m), centred on origin
NZ = T.Noise(101)


def smooth(e0, e1, x):
    return T.smoothstep(e0, e1, x)


def moss_mask(x, y):
    """0..1 where moss cushions grow (kept away from the lantern's spot)."""
    n = NZ.fbm2(x / 0.11 + 3.1, y / 0.11 - 7.7, octaves=4)
    n2 = NZ.fbm2(x / 0.035 + 11, y / 0.035, octaves=3)
    m = smooth(0.10, 0.28, n + 0.25 * n2)
    r = np.sqrt(x * x + y * y)
    m = m * smooth(0.050, 0.085, r)
    # a guaranteed cushion arc behind-right and front-left for composition
    for (cx, cy, rr) in ((0.075, 0.045, 0.05), (-0.085, -0.06, 0.045), (-0.03, 0.11, 0.05), (0.13, -0.09, 0.06)):
        d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        m = np.maximum(m, smooth(rr, rr * 0.45, d))
    return np.clip(m * smooth(0.05, 0.085, r), 0, 1)


def ground_height(x, y):
    x = np.asarray(x, F32); y = np.asarray(y, F32)
    r = np.sqrt(x * x + y * y)
    big = 0.018 * NZ.fbm2(x / 0.7 + 5, y / 0.7 + 1, octaves=3)
    mid = 0.004 * NZ.fbm2(x / 0.09 - 2, y / 0.09 + 4, octaves=3)
    mm = moss_mask(x, y)
    mound = 0.010 * mm ** 0.7 * (0.75 + 0.25 * NZ.fbm2(x / 0.03, y / 0.03, octaves=2))
    flat = smooth(0.040, 0.10, r)
    h = (big + mid) * flat + mound
    # gently rise toward the back (+Y) and sides so the horizon is never flat
    h += 0.04 * smooth(0.35, 1.2, y) + 0.02 * smooth(0.4, 1.5, np.abs(x))
    return h.astype(F32)


def gen_ground(out, N=4096):
    t0 = time.time()
    xs = (np.arange(N) + 0.5) / N * PATCH - PATCH / 2
    def rows(rs):
        y = (PATCH / 2 - (np.arange(N)[rs] + 0.5) / N * PATCH)[:, None] * np.ones((1, N), F32)   # row 0 = +Y (top)
        x = np.broadcast_to(xs[None, :], y.shape)
        mm = moss_mask(x, y)
        soil_n = NZ.fbm2(x / 0.02 + 9, y / 0.02, octaves=5)
        grain = NZ.fbm2(x / 0.0016, y / 0.0016 + 3, octaves=3)
        clod = NZ.ridged3(x / 0.006, y / 0.006, np.zeros_like(x) + 0.5, octaves=3)
        litter = NZ.fbm2(x / 0.05 - 4, y / 0.05 + 2, octaves=4)
        return np.stack([mm, soil_n, grain, clod, litter], -1)
    A = T.chunked(rows, (N, N), rows=256)
    mm, soil_n, grain, clod, litter = [A[..., k] for k in range(5)]
    print('ground fields', time.time() - t0)
    # needles / twig debris: thin strokes
    deb = T.rasterize_fibres((N, N), 9000, 70, 5, width=0.9, curl=0.01, wrap_x=False, strength=(0.4, 1.0))
    deb = np.clip(deb / np.percentile(deb, 99.6), 0, 1)
    print('debris', time.time() - t0)
    soil_dark = T.srgb_to_lin(np.array([0.16, 0.11, 0.075]))
    soil_light = T.srgb_to_lin(np.array([0.33, 0.24, 0.16]))
    litter_c = T.srgb_to_lin(np.array([0.42, 0.29, 0.17]))
    moss_dark = T.srgb_to_lin(np.array([0.13, 0.19, 0.06]))
    deb_c = T.srgb_to_lin(np.array([0.50, 0.36, 0.22]))
    t = T.remap01(soil_n)[..., None]
    col = T.lerp(soil_dark[None, None], soil_light[None, None], t * 0.8)
    col = col * (0.85 + 0.3 * T.remap01(grain)[..., None])
    lit = smooth(0.0, 0.35, litter)[..., None]
    col = T.lerp(col, litter_c[None, None] * (0.8 + 0.4 * T.remap01(grain)[..., None]), lit * 0.55)
    col = T.lerp(col, deb_c[None, None], deb[..., None] * 0.7)
    col = T.lerp(col, moss_dark[None, None], smooth(0.1, 0.6, mm)[..., None])
    T.save_png(os.path.join(out, 'ground_albedo.png'), T.lin_to_srgb(np.clip(col, 0, 1)), 16)
    h = 0.35 * T.remap01(clod) + 0.25 * T.remap01(grain) + 0.4 * deb
    T.save_png(os.path.join(out, 'ground_height.png'), T.remap01(h), 16)
    rough = np.clip(0.78 + 0.12 * T.remap01(grain) - 0.12 * deb - 0.05 * smooth(0.1, 0.6, mm), 0.62, 0.95)
    T.save_png(os.path.join(out, 'ground_rough.png'), rough, 8)
    T.save_png(os.path.join(out, 'moss_mask.png'), mm, 16)
    print('ground done', time.time() - t0)


def gen_leaf(out, idx, N=1024):
    """Leaf texture in leaf UV space: u along midrib (0 base..1 tip), v across (0..1)."""
    rng = np.random.default_rng(200 + idx)
    nz = T.Noise(300 + idx)
    v, u = np.mgrid[0:1:N * 1j, 0:1:N * 1j].astype(F32)
    w = (v - 0.5) * 2                                 # -1..1 across
    mid = np.exp(-(w / 0.018) ** 2)
    # secondary veins: lines angled toward the tip from the midrib
    ang = 0.9
    phase = (u * 9.0 - np.abs(w) * ang * 2.2)
    sec = np.exp(-((phase - np.round(phase)) / 0.035) ** 2) * smooth(1.0, 0.75, np.abs(w))
    vor = T.chunked(lambda rs: nz.fbm2(u[rs] * 60, v[rs] * 60, octaves=2), (N, N))
    tert = np.exp(-(np.abs(vor) / 0.04) ** 2) * 0.35
    veins = np.clip(mid + 0.6 * sec + tert, 0, 1)
    palette = [((0.55, 0.30, 0.10), (0.35, 0.17, 0.06)), ((0.62, 0.45, 0.16), (0.40, 0.25, 0.09)),
               ((0.40, 0.25, 0.14), (0.25, 0.14, 0.08)), ((0.48, 0.40, 0.15), (0.30, 0.26, 0.09))]
    c1, c2 = [T.srgb_to_lin(np.array(c)) for c in palette[idx % 4]]
    blot = T.remap01(T.chunked(lambda rs: nz.fbm2(u[rs] * 5 + 7, v[rs] * 5, octaves=5), (N, N)))
    col = T.lerp(c1[None, None], c2[None, None], blot[..., None])
    spots = smooth(0.70, 0.85, T.remap01(T.chunked(lambda rs: nz.fbm2(u[rs] * 14 + 3, v[rs] * 14 + 9, octaves=3), (N, N))))
    col = col * (1 - 0.45 * spots[..., None])
    col = col * (1 - 0.25 * veins[..., None]) + veins[..., None] * c1[None, None] * 0.25
    edge = smooth(0.80, 1.0, np.abs(w))
    col = col * (1 - 0.3 * edge[..., None])
    T.save_png(os.path.join(out, f'leaf{idx}_albedo.png'), T.lin_to_srgb(np.clip(col, 0, 1)), 8)
    T.save_png(os.path.join(out, f'leaf{idx}_height.png'), np.clip(1 - veins * 0.8 + 0.1 * blot, 0, 1), 8)


def gen_bark(out, W=1024, H=4096):
    nz = T.Noise(55)
    v, u = np.mgrid[0:1:H * 1j, 0:1:W * 1j].astype(F32)
    ang = u * 2 * np.pi
    def f(rs):
        X = np.cos(ang[rs]) * 3; Y = np.sin(ang[rs]) * 3; Z = v[rs] * 25
        warp = nz.fbm3(X * 0.5, Y * 0.5, Z * 0.2, octaves=3) * 0.8
        ridges = nz.ridged3(X * 1.6 + warp, Y * 1.6, Z * 0.25 + warp, octaves=4)
        fine = nz.fbm3(X * 12, Y * 12, Z * 3, octaves=3)
        return np.stack([ridges, fine], -1)
    A = T.chunked(f, (H, W))
    ridges, fine = A[..., 0], A[..., 1]
    h = T.remap01(0.8 * ridges + 0.2 * fine)
    c_dark = T.srgb_to_lin(np.array([0.09, 0.075, 0.065])); c_light = T.srgb_to_lin(np.array([0.30, 0.27, 0.23]))
    col = T.lerp(c_dark[None, None], c_light[None, None], h[..., None] ** 1.3)
    lich = smooth(0.62, 0.8, T.remap01(T.chunked(lambda rs: nz.fbm3(np.cos(ang[rs]) * 2, np.sin(ang[rs]) * 2, v[rs] * 8, octaves=4), (H, W))))
    col = T.lerp(col, T.srgb_to_lin(np.array([0.35, 0.40, 0.30]))[None, None], lich[..., None] * 0.6)
    T.save_png(os.path.join(out, 'bark_albedo.png'), T.lin_to_srgb(col), 8)
    T.save_png(os.path.join(out, 'bark_height.png'), h, 16)


def gen_mushroom(out, N=2048):
    """Cap texture in polar-UV (u=angle, v=radius from centre 0..1)."""
    nz = T.Noise(77)
    v, u = np.mgrid[0:1:N * 1j, 0:1:N * 1j].astype(F32)
    ang = u * 2 * np.pi
    def f(rs):
        X = np.cos(ang[rs]) * v[rs] * 6; Y = np.sin(ang[rs]) * v[rs] * 6
        a = nz.fbm2(X, Y, octaves=5)
        b = nz.fbm2(X * 5 + 3, Y * 5, octaves=3)
        streak = nz.fbm2(np.cos(ang[rs]) * 40 + 2, np.sin(ang[rs]) * 40 + v[rs] * 3, octaves=3)
        return np.stack([a, b, streak], -1)
    A = T.chunked(f, (N, N))
    a, b, streak = A[..., 0], A[..., 1], A[..., 2]
    centre = T.srgb_to_lin(np.array([0.42, 0.26, 0.15])); outer = T.srgb_to_lin(np.array([0.78, 0.62, 0.44]))
    tt = smooth(0.0, 0.75, v)[..., None]
    col = T.lerp(centre[None, None], outer[None, None], tt)
    col = col * (0.85 + 0.25 * T.remap01(a)[..., None]) * (0.92 + 0.12 * T.remap01(streak)[..., None])
    # pale scales / flecks
    flk = smooth(0.72, 0.82, T.remap01(b)) * smooth(0.15, 0.4, v)
    col = T.lerp(col, T.srgb_to_lin(np.array([0.90, 0.84, 0.72]))[None, None], flk[..., None] * 0.6)
    T.save_png(os.path.join(out, 'mush_cap_albedo.png'), T.lin_to_srgb(np.clip(col, 0, 1)), 8)
    T.save_png(os.path.join(out, 'mush_cap_height.png'), T.remap01(0.5 * T.remap01(streak) + 0.3 * flk + 0.2 * T.remap01(b)), 16)


if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    which = sys.argv[2:] or ['ground', 'leaf', 'bark', 'mush']
    if 'leaf' in which:
        for i in range(4):
            gen_leaf(out, i)
    if 'bark' in which: gen_bark(out)
    if 'mush' in which: gen_mushroom(out)
    if 'ground' in which: gen_ground(out)


def gen_canopy(out, N=2048):
    """Leafy canopy mask (1 = gap/transparent) over a 30 m square, ~42% open."""
    nz = T.Noise(808)
    v, u = np.mgrid[0:1:N * 1j, 0:1:N * 1j].astype(F32)
    X = u * 30.0; Y = v * 30.0
    big = T.chunked(lambda rs: nz.fbm2(X[rs] / 3.2, Y[rs] / 3.2, octaves=5), (N, N))
    leafy = T.chunked(lambda rs: nz.fbm2(X[rs] / 0.35 + 7, Y[rs] / 0.35, octaves=3), (N, N))
    val = big + 0.22 * leafy
    thr = np.percentile(val, 58)
    gap = smooth(thr - 0.015, thr + 0.015, val)
    T.save_png(os.path.join(out, 'canopy_gap.png'), gap, 8)
    print('canopy open fraction', float(gap.mean()))

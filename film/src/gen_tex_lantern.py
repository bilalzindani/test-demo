"""Generate the lantern character's texture maps (paper, iris, lacquer).

Run with the film venv python:  python gen_tex_lantern.py OUT_DIR
"""
import sys, os, time
import numpy as np
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
import texlib as T
import lantern_spec as S

F32 = np.float32


def arc_table(n=4096):
    t = np.linspace(0, 1, n)
    z = S.Z0 + t * (S.Z1 - S.Z0)
    r = S.base_radius(t)
    ds = np.sqrt(np.gradient(r) ** 2 + np.gradient(z) ** 2)
    s = np.concatenate([[0], np.cumsum(0.5 * (ds[1:] + ds[:-1]))])
    return t, s / s[-1], s[-1]


def v_to_t(v):
    t, vv, _ = arc_table()
    return np.interp(v, vv, t)


def t_to_v(tq):
    t, vv, _ = arc_table()
    return np.interp(tq, t, vv)


def fibres_bincount(H, W, n, L, seed, rfun, width=0.55, curl=0.07, strength=(0.35, 1.0)):
    """Rasterise fibres in physical space on a cylinder (x wraps)."""
    rng = np.random.default_rng(seed)
    acc = np.zeros(H * W, np.float64)
    for b0 in range(0, n, 1500):
        b = min(1500, n - b0)
        x = rng.random(b) * W; y = rng.random(b) * H
        ang = rng.random(b) * 2 * np.pi
        w = rng.uniform(*strength, b)
        lens = rng.integers(max(4, L // 4), L + 1, b)
        dang = np.zeros(b)
        idx_l, w_l = [], []
        for s in range(L):
            alive = s < lens
            if not alive.any():
                break
            dang = 0.88 * dang + rng.normal(0, curl, b)
            ang = ang + dang
            v = np.clip(y / H, 0, 1)
            sx = (S.R_MAX / rfun(v)) * (W / H) / 2.75   # equalise physical step
            x = x + np.cos(ang) * sx
            y = y + np.sin(ang)
            tt = s / np.maximum(lens, 1)
            taper = np.clip(np.minimum(tt, 1 - tt) * 5, 0, 1)
            val = w * taper * alive * (y > 0) * (y < H - 1)
            xs = np.mod(x, W); ys = np.clip(y, 0, H - 1.001)
            x0 = np.floor(xs).astype(np.int64); y0 = np.floor(ys).astype(np.int64)
            fx = xs - x0; fy = ys - y0
            x1 = (x0 + 1) % W; y1 = np.minimum(y0 + 1, H - 1)
            idx_l += [y0 * W + x0, y0 * W + x1, y1 * W + x0, y1 * W + x1]
            w_l += [val * (1 - fx) * (1 - fy), val * fx * (1 - fy), val * (1 - fx) * fy, val * fx * fy]
        acc += np.bincount(np.concatenate(idx_l), weights=np.concatenate(w_l), minlength=H * W)
    img = acc.reshape(H, W).astype(F32)
    return ndimage.gaussian_filter(img, width, mode=['nearest', 'wrap'])


def gen_paper(out, W=4096, H=2048):
    t0 = time.time()
    nz = T.Noise(11)
    v = (np.arange(H) + 0.5) / H
    u = (np.arange(W) + 0.5) / W
    tq = v_to_t(v)
    rv = S.base_radius(tq)                          # radius per row (m)
    zv = S.Z0 + tq * (S.Z1 - S.Z0)
    _, _, arclen = arc_table()

    def pos(rows):
        # physical 3D position (mm) of each texel
        ang = 2 * np.pi * u[None, :]
        r = rv[rows][:, None] * 1000
        X = r * np.cos(ang); Y = r * np.sin(ang)
        Z = np.broadcast_to((v[rows] * arclen * 1000)[:, None], X.shape)
        return X.astype(F32), Y.astype(F32), Z.astype(F32)

    def formation(rows):
        X, Y, Z = pos(rows)
        a = nz.fbm3(X / 4.0, Y / 4.0, Z / 4.0, octaves=4)          # ~4 mm clouds
        b = nz.fbm3(X / 0.9 + 50, Y / 0.9, Z / 0.9, octaves=3)     # ~1 mm flocs
        return (0.65 * a + 0.35 * b)
    form = T.chunked(formation, (H, W))
    print('formation', time.time() - t0)

    rfun = lambda vv: S.base_radius(v_to_t(vv))
    fib_long = fibres_bincount(H, W, 30000, 260, 3, rfun, width=0.6, curl=0.012)
    fib_short = fibres_bincount(H, W, 60000, 60, 4, rfun, width=0.5, curl=0.03)
    fib = fib_long / np.percentile(fib_long, 99.7) * 0.8 + fib_short / np.percentile(fib_short, 99.7) * 0.35
    fib = np.clip(fib, 0, 1.4)
    print('fibres', time.time() - t0)

    # bark flecks: short, slightly thick, irregular strands (inclusions in handmade paper)
    fl = fibres_bincount(H, W, 420, 26, 9, rfun, width=1.1, curl=0.05, strength=(0.3, 1.0))
    fl = fl / np.percentile(fl[fl > 0.01], 99) if (fl > 0.01).any() else fl
    fl = np.clip(fl, 0, 1) * 0.55

    density = 0.55 + 0.22 * form + 0.30 * fib
    density = np.clip(density, 0.15, 1.4).astype(F32)

    # --- albedo (linear) ---
    base = T.srgb_to_lin(np.array([0.925, 0.872, 0.770]))
    def low(rows):
        X, Y, Z = pos(rows)
        return nz.fbm3(X / 18 + 100, Y / 18, Z / 18, octaves=3)
    stain = T.chunked(low, (H, W))
    stain = T.smoothstep(0.15, 0.55, stain)
    vgrad = v[:, None]
    soot = T.smoothstep(0.78, 1.0, vgrad) * 0.35 + T.smoothstep(0.0, 0.12, 1 - vgrad) * 0  # top soot
    dust = T.smoothstep(0.25, 0.0, vgrad) * 0.10
    alb = np.ones((H, W, 3), F32) * base[None, None, :]
    alb *= (1 + 0.035 * form)[..., None]
    alb *= (1 + 0.06 * np.clip(fib - 0.3, 0, 1))[..., None]
    alb = alb * (1 - stain[..., None] * 0.10 * np.array([0.6, 0.9, 1.4], F32))
    alb = alb * (1 - soot[..., None] * np.array([0.30, 0.34, 0.38], F32))
    alb = alb * (1 - dust[..., None] * np.array([0.5, 0.6, 0.75], F32))
    fleck_col = T.srgb_to_lin(np.array([0.60, 0.46, 0.32]))
    alb = alb * (1 - fl[..., None]) + fleck_col[None, None, :] * fl[..., None]
    T.save_png(os.path.join(out, 'paper_albedo.png'), T.lin_to_srgb(alb), 16)

    # --- height (fibres raised + crinkles + soft creases) ---
    def crink(rows):
        X, Y, Z = pos(rows)
        c1 = nz.ridged3(X / 2.2 + 7, Y / 2.2, Z / 2.2, octaves=3)
        c2 = nz.fbm3(X / 0.35, Y / 0.35, Z / 0.35 + 3, octaves=2)
        return 0.6 * c1 + 0.25 * c2
    cr = T.chunked(crink, (H, W))
    height = 0.45 * fib + 0.35 * T.remap01(cr) + 0.2 * form
    height = T.remap01(height)
    T.save_png(os.path.join(out, 'paper_height.png'), height, 16)

    rough = np.clip(0.62 + 0.10 * form - 0.12 * np.clip(fib - 0.4, 0, 1) + 0.08 * stain, 0.4, 0.85)
    T.save_png(os.path.join(out, 'paper_rough.png'), rough, 16)

    # --- transmittance for the lit state: thicker paper / ribs / flecks block light ---
    trans = np.exp(-1.25 * (density - 0.55)) * (1 - 0.9 * fl)
    ribv = t_to_v(S.rib_ts())
    band = np.ones(H, F32)
    w_rib = 0.0011 / arclen        # ~1.1 mm half width of rib shadow
    for rv_ in ribv:
        band *= 1 - 0.80 * np.exp(-((v - rv_) / w_rib) ** 2)
    # paper tucked into caps
    band *= T.smoothstep(0.0, 0.035, v) * T.smoothstep(1.0, 0.965, v)
    # fade rib shadows inside the eye windows
    trans2 = trans * band[:, None]
    ec = S.eye_centres()
    ang = 2 * np.pi * u[None, :]
    for i, c in enumerate(ec):
        # angular distance in physical units on the surface (approx)
        az_c = np.arctan2(c[1], c[0])
        dang = np.angle(np.exp(1j * (ang - az_c)))
        dx = dang * rv[:, None]
        dz = (zv - c[2])[:, None]
        d = np.sqrt(dx ** 2 + (dz / S.EYE_SCALE_Z) ** 2) / S.EYE_R
        fade = T.smoothstep(S.RIDGE_FADE_R - 0.25, S.RIDGE_FADE_R + 0.35, d)
        trans2 = trans2 * fade + trans * (1 - fade) * T.smoothstep(0.0, 0.035, v)[:, None]
    trans2 = np.clip(trans2 / np.percentile(trans2, 99.5), 0, 1)
    T.save_png(os.path.join(out, 'paper_trans.png'), trans2, 16)
    print('paper done', time.time() - t0)


def gen_iris(out, N=1024):
    """Iris texture: planar, radius 1 = limbus. Warm chocolate with amber core."""
    nz = T.Noise(21)
    y, x = np.mgrid[-1:1:N * 1j, -1:1:N * 1j].astype(F32)
    r = np.sqrt(x * x + y * y); a = np.arctan2(y, x)
    # radial stroma fibres: noise in (angle, radius) with high angular freq
    ca, sa = np.cos(a), np.sin(a)
    fibres = nz.fbm3(ca * 9, sa * 9, r * 1.2, octaves=4)
    fibres2 = nz.fbm3(ca * 30 + 4, sa * 30, r * 2.5, octaves=3)
    rad = 0.55 * fibres + 0.45 * fibres2
    rad = T.remap01(rad)
    # collarette (zig-zag ring)
    zz = 0.42 + 0.035 * nz.n2(ca * 6 + 9, sa * 6)
    coll = np.exp(-((r - zz) / 0.035) ** 2)
    # crypts
    crypt = T.smoothstep(0.62, 0.8, T.remap01(nz.fbm3(ca * 5, sa * 5, r * 4 + 1, octaves=3))) * T.smoothstep(0.3, 0.5, r) * (1 - T.smoothstep(0.8, 0.95, r))
    inner = T.srgb_to_lin(np.array([0.78, 0.52, 0.22]))
    mid = T.srgb_to_lin(np.array([0.40, 0.22, 0.10]))
    outer = T.srgb_to_lin(np.array([0.16, 0.085, 0.045]))
    t1 = T.smoothstep(0.18, 0.55, r)[..., None]
    col = T.lerp(inner[None, None], mid[None, None], t1)
    t2 = T.smoothstep(0.55, 0.98, r)[..., None]
    col = T.lerp(col, outer[None, None], t2)
    col = col * (0.72 + 0.55 * rad[..., None])
    col = col + coll[..., None] * np.array([0.22, 0.13, 0.05], F32) * 0.6
    col = col * (1 - 0.45 * crypt[..., None])
    limb = T.smoothstep(0.80, 1.0, r)
    col = col * (1 - 0.75 * limb[..., None])
    col = np.clip(col, 0, 1)
    T.save_png(os.path.join(out, 'iris.png'), T.lin_to_srgb(col), 16)
    # iris relief (for bump): fibres + collarette
    T.save_png(os.path.join(out, 'iris_height.png'), np.clip(0.6 * rad + 0.4 * coll, 0, 1), 16)


def gen_lacquer(out, N=2048):
    """Lacquer/wood detail map in planar UV: grain lines + fine scratches + wear noise."""
    nz = T.Noise(31)
    y, x = np.mgrid[0:1:N * 1j, 0:1:N * 1j].astype(F32)
    warp = nz.fbm2(x * 3, y * 3, octaves=3) * 0.08
    grain = 0.5 + 0.5 * np.sin((y + warp) * 2 * np.pi * 60 + nz.fbm2(x * 8, y * 40, octaves=3) * 3)
    grain = grain ** 3
    # scratches: thin random line segments
    img = np.zeros((N, N), F32)
    rng = np.random.default_rng(5)
    for i in range(500):
        x0, y0 = rng.random(2) * N
        ang = rng.random() * np.pi
        L = rng.uniform(20, 160)
        ts = np.linspace(0, 1, int(L * 2))
        xs = np.clip(x0 + np.cos(ang) * L * ts, 0, N - 1).astype(int)
        ys = np.clip(y0 + np.sin(ang) * L * ts, 0, N - 1).astype(int)
        img[ys, xs] += rng.uniform(0.2, 1.0)
    scr = np.clip(ndimage.gaussian_filter(img, 0.6) * 2.0, 0, 1)
    wear = T.remap01(nz.fbm2(x * 9 + 3, y * 9, octaves=5))
    rgb = np.stack([grain, scr, wear], -1)
    T.save_png(os.path.join(out, 'lacquer_detail.png'), rgb, 16)


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    which = sys.argv[2:] or ['paper', 'iris', 'lacquer']
    if 'iris' in which: gen_iris(out)
    if 'lacquer' in which: gen_lacquer(out)
    if 'paper' in which: gen_paper(out)

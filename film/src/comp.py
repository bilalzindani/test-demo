"""Composite + grade: beauty (full res) + fog inscatter (low res) -> final frames.

final = beauty * T(ray distance) + upsample(fog)      (homogeneous fog)
then bloom, grade, tone-map, vignette, fades, dither -> 16-bit PNG.

usage: python comp.py BEAUTY_DIR FOG_DIR OUT_DIR START END [STEP]
"""
import sys, os, json, math
import numpy as np
import cv2
import OpenEXR

FOG_DENSITY = 0.42           # must match render_pass.FOG_DENSITY (fog colour is white)
SENSOR = 36.0
W_OUT, H_OUT = 1920, 804
LENS = None
CAMS = None


def load_lens():
    global LENS, CAMS
    if LENS is None:
        LENS = np.load('/home/user/film-work/lens.npy')
        CAMS = np.load('/home/user/film-work/cams.npy')
    return LENS


def ray_dirs(W, H, lens, cam):
    """World-space unit view rays per pixel and the per-pixel planar->euclid factor."""
    th = (SENSOR / 2) / lens; tv = th * H / W
    x = (np.arange(W) + 0.5 - W / 2) / (W / 2) * th
    y = (H / 2 - (np.arange(H) + 0.5)) / (H / 2) * tv
    X, Y = np.meshgrid(x, y)
    v = np.stack([X, Y, -np.ones_like(X)], -1)
    fac = np.linalg.norm(v, axis=-1)
    R = cam[:9].reshape(3, 3)
    dw = (v / fac[..., None]) @ R.T
    return dw.astype(np.float32), fac.astype(np.float32)


def read_exr(path):
    f = OpenEXR.File(path)
    rgba = z = None
    for p in f.parts:
        for k, c in p.channels.items():
            if k.endswith('Combined'):
                rgba = np.asarray(c.pixels, dtype=np.float32)
            elif k.endswith('Depth.Z') or k.endswith('.Z'):
                z = np.asarray(c.pixels, dtype=np.float32)
    return rgba, z


def ray_factor(W, H, lens):
    th = (SENSOR / 2) / lens
    tv = th * H / W
    x = (np.arange(W) + 0.5 - W / 2) / (W / 2) * th
    y = (np.arange(H) + 0.5 - H / 2) / (H / 2) * tv
    return np.sqrt(1 + x[None, :] ** 2 + y[:, None] ** 2).astype(np.float32)


def upsample_fog(fog, zlo, zhi):
    """Joint bilateral upsample of fog (h,w,3) guided by depth."""
    H, W = zhi.shape
    h, w = zlo.shape
    sx, sy = w / W, h / H
    u = (np.arange(W) + 0.5) * sx - 0.5
    v = (np.arange(H) + 0.5) * sy - 0.5
    u0 = np.clip(np.floor(u).astype(int), 0, w - 1); v0 = np.clip(np.floor(v).astype(int), 0, h - 1)
    u1 = np.clip(u0 + 1, 0, w - 1); v1 = np.clip(v0 + 1, 0, h - 1)
    fu = np.clip(u - u0, 0, 1).astype(np.float32); fv = np.clip(v - v0, 0, 1).astype(np.float32)
    lzh = np.log(np.clip(zhi, 1e-4, 1e6))
    lzl = np.log(np.clip(zlo, 1e-4, 1e6))
    acc = np.zeros((H, W, 3), np.float32); wsum = np.zeros((H, W), np.float32)
    for (vv, wv) in ((v0, 1 - fv), (v1, fv)):
        for (uu, wu) in ((u0, 1 - fu), (u1, fu)):
            wb = wv[:, None] * wu[None, :]
            zl = lzl[vv][:, uu]
            wd = np.exp(-((lzh - zl) / 0.25) ** 2)
            wgt = wb * wd + 1e-6 * wb
            acc += fog[vv][:, uu] * wgt[..., None]
            wsum += wgt
    return acc / wsum[..., None]


def blur(img, sigma):
    k = int(sigma * 3) | 1
    return cv2.GaussianBlur(img, (k, k), sigma, borderType=cv2.BORDER_REFLECT)


def bloom(img):
    """Multi-scale energy-conserving bloom on linear HDR."""
    out = np.zeros_like(img)
    small = img
    total = 0.0
    levels = [(2, 0.030), (4, 0.030), (8, 0.025), (16, 0.022), (32, 0.018)]
    H, W = img.shape[:2]
    for scale, wgt in levels:
        s = cv2.resize(img, (W // scale, H // scale), interpolation=cv2.INTER_AREA)
        s = blur(s, 2.0)
        out += cv2.resize(s, (W, H), interpolation=cv2.INTER_LINEAR) * wgt
        total += wgt
    return img * (1 - total) + out


def tonemap(x):
    """Filmic curve (per channel) with gentle toe and long shoulder."""
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    x = np.maximum(x, 0)
    y = (x * (a * x + b)) / (x * (c * x + d) + e)
    return np.clip(y, 0, 1)


def srgb_oetf(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def grade_params(f):
    """Per-frame grade: exposure (stops), shadow tint, highlight tint, saturation, fade."""
    cold = dict(exp=2.55, sh=np.array([0.88, 0.97, 1.10]), hi=np.array([0.97, 1.0, 1.04]), sat=0.88)
    if 97 <= f <= 216:
        cold = dict(cold, exp=2.10)
    if 217 <= f <= 288:
        cold = dict(cold, exp=2.35)
    if 289 <= f:
        cold = dict(cold, exp=1.85)
    warm = dict(exp=0.05, sh=np.array([1.03, 0.98, 0.97]), hi=np.array([1.03, 1.0, 0.95]), sat=1.05)
    t = smooth(343, 366, f) if f < 385 else 1.0
    if 385 <= f:
        warm = dict(warm, exp=0.65)
    p = {k: cold[k] * (1 - t) + warm[k] * t for k in cold}
    fade = smooth(1, 22, f) * (1 - smooth(452, 479, f))
    p['fade'] = fade
    return p


def vignette(H, W, strength=0.32):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    nx = (x - W / 2) / (W / 2); ny = (y - H / 2) / (H / 2) * (H / W) * 1.6
    r2 = nx * nx + ny * ny
    return (1 - strength * smooth(0.25, 1.6, r2)).astype(np.float32)


_VIG = None
_RAY = {}


def composite_frame(f, bdir, fdir, odir, use_fog=True):
    global _VIG
    b, zb = read_exr(os.path.join(bdir, f'{f:04d}.exr'))
    H, W = b.shape[:2]
    # Cycles' Z pass is not denoised: at defocused / motion-blurred edges each pixel's
    # depth is a random pick between near and far samples. A median on log-depth gives
    # a clean guide for both the transmittance and the fog upsampling.
    lzb = np.log(np.clip(zb, 1e-4, 1e6)).astype(np.float32)
    lzb = cv2.medianBlur(cv2.medianBlur(lzb, 5), 5)
    zb = np.exp(lzb)
    rgb = b[..., :3]
    lens = float(load_lens()[f - 1])
    cam = CAMS[f - 1]
    if use_fog and os.path.exists(os.path.join(fdir, f'{f:04d}.exr')):
        import fog_layers as FL
        fg, zf = read_exr(os.path.join(fdir, f'{f:04d}.exr'))
        dw, fac = ray_dirs(W, H, lens, cam)
        dist = np.minimum(zb, 1e4) * fac
        od = FL.optical_depth(cam[11], dw[..., 2], dist)
        T = np.exp(-od).astype(np.float32)[..., None]
        # the fog render's own Z records random volume-scatter depths; guide the
        # upsampling with the clean surface depth of the beauty pass instead
        h, w = fg.shape[:2]
        lz = np.log(np.clip(zb, 1e-4, 1e6))
        zf = np.exp(cv2.resize(lz, (w, h), interpolation=cv2.INTER_AREA))
        fog_up = upsample_fog(fg[..., :3], zf, zb)
        # match the softness of defocused edges in the beauty (hides depth-edge stair-steps)
        T = cv2.GaussianBlur(T[..., 0], (0, 0), 1.2)[..., None]
        fog_up = cv2.GaussianBlur(fog_up, (0, 0), 1.2)
        rgb = rgb * T + fog_up
    p = grade_params(f)
    rgb = bloom(rgb)
    rgb = rgb * (2.0 ** p['exp'])
    if _VIG is None or _VIG.shape != (H, W):
        _VIG = vignette(H, W)
    rgb = rgb * _VIG[..., None]
    # split-tone: shadows vs highlights by luminance
    lum = (rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    wsh = 1 - smooth(0.02, 0.35, lum)
    rgb = rgb * (wsh * p['sh'] + (1 - wsh) * p['hi'])
    lum = (rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    rgb = lum + (rgb - lum) * p['sat']
    out = tonemap(rgb * 0.85)
    out = srgb_oetf(out) * p['fade']
    # triangular dither at 8-bit LSB to kill banding in dark gradients
    rng = np.random.default_rng(f)
    dith = (rng.random(out.shape, dtype=np.float32) - rng.random(out.shape, dtype=np.float32)) / 255.0
    out = np.clip(out + dith, 0, 1)
    os.makedirs(odir, exist_ok=True)
    cv2.imwrite(os.path.join(odir, f'{f:04d}.png'), (out[..., ::-1] * 65535 + 0.5).astype(np.uint16))
    return out


if __name__ == '__main__':
    bdir, fdir, odir, a, b_ = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    step = int(sys.argv[6]) if len(sys.argv) > 6 else 1
    for f in range(a, b_ + 1, step):
        if os.path.exists(os.path.join(bdir, f'{f:04d}.exr')):
            composite_frame(f, bdir, fdir, odir)
            print('comp', f, flush=True)

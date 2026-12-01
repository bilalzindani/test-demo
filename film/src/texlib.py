"""Procedural texture toolkit (pure numpy/scipy).

Everything in the film's textures is generated here from mathematical noise
functions: gradient (Perlin-style) noise in 2D/3D, fractal sums, Worley
(cellular) noise, domain warping and fibre rasterisation. 3D noise is sampled
at the real surface position of each texel, which makes textures on revolved
objects seamless with no tiling or repetition.
"""
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

F32 = np.float32


class Noise:
    """Gradient noise with a seeded permutation table (2D and 3D)."""

    def __init__(self, seed=0, size=1024):
        rng = np.random.default_rng(seed)
        self.mask = size - 1
        p = rng.permutation(size).astype(np.int64)
        self.perm = np.concatenate([p, p])
        g3 = rng.normal(size=(size, 3))
        self.g3 = (g3 / np.linalg.norm(g3, axis=1, keepdims=True)).astype(F32)
        a = rng.random(size) * 2 * np.pi
        self.g2 = np.stack([np.cos(a), np.sin(a)], 1).astype(F32)

    @staticmethod
    def _fade(t):
        return t * t * t * (t * (t * 6 - 15) + 10)

    def n2(self, x, y):
        x = np.asarray(x, F32); y = np.asarray(y, F32)
        xi = np.floor(x).astype(np.int64); yi = np.floor(y).astype(np.int64)
        xf = x - xi; yf = y - yi
        m = self.mask; P = self.perm
        xi &= m; yi &= m
        u = self._fade(xf); v = self._fade(yf)
        def grad(ix, iy, dx, dy):
            h = P[P[ix] + iy]
            g = self.g2[h]
            return g[..., 0] * dx + g[..., 1] * dy
        n00 = grad(xi, yi, xf, yf)
        n10 = grad((xi + 1) & m, yi, xf - 1, yf)
        n01 = grad(xi, (yi + 1) & m, xf, yf - 1)
        n11 = grad((xi + 1) & m, (yi + 1) & m, xf - 1, yf - 1)
        nx0 = n00 + u * (n10 - n00)
        nx1 = n01 + u * (n11 - n01)
        return (nx0 + v * (nx1 - nx0)) * F32(1.41)

    def n3(self, x, y, z):
        x = np.asarray(x, F32); y = np.asarray(y, F32); z = np.asarray(z, F32)
        xi = np.floor(x).astype(np.int64); yi = np.floor(y).astype(np.int64); zi = np.floor(z).astype(np.int64)
        xf = x - xi; yf = y - yi; zf = z - zi
        m = self.mask; P = self.perm
        xi &= m; yi &= m; zi &= m
        u = self._fade(xf); v = self._fade(yf); w = self._fade(zf)
        def grad(ix, iy, iz, dx, dy, dz):
            h = P[P[P[ix] + iy] + iz]
            g = self.g3[h]
            return g[..., 0] * dx + g[..., 1] * dy + g[..., 2] * dz
        x1 = (xi + 1) & m; y1 = (yi + 1) & m; z1 = (zi + 1) & m
        c000 = grad(xi, yi, zi, xf, yf, zf)
        c100 = grad(x1, yi, zi, xf - 1, yf, zf)
        c010 = grad(xi, y1, zi, xf, yf - 1, zf)
        c110 = grad(x1, y1, zi, xf - 1, yf - 1, zf)
        c001 = grad(xi, yi, z1, xf, yf, zf - 1)
        c101 = grad(x1, yi, z1, xf - 1, yf, zf - 1)
        c011 = grad(xi, y1, z1, xf, yf - 1, zf - 1)
        c111 = grad(x1, y1, z1, xf - 1, yf - 1, zf - 1)
        x00 = c000 + u * (c100 - c000); x10 = c010 + u * (c110 - c010)
        x01 = c001 + u * (c101 - c001); x11 = c011 + u * (c111 - c011)
        y0 = x00 + v * (x10 - x00); y1_ = x01 + v * (x11 - x01)
        return (y0 + w * (y1_ - y0)) * F32(1.15)

    def fbm2(self, x, y, octaves=5, lac=2.0, gain=0.5):
        s = np.zeros(np.shape(x), F32); a = 1.0; f = 1.0; norm = 0.0
        for o in range(octaves):
            s += F32(a) * self.n2(x * f + o * 17.31, y * f - o * 9.73)
            norm += a; a *= gain; f *= lac
        return s / F32(norm)

    def fbm3(self, x, y, z, octaves=5, lac=2.0, gain=0.5):
        s = np.zeros(np.shape(x), F32); a = 1.0; f = 1.0; norm = 0.0
        for o in range(octaves):
            s += F32(a) * self.n3(x * f + o * 17.31, y * f - o * 9.73, z * f + o * 5.11)
            norm += a; a *= gain; f *= lac
        return s / F32(norm)

    def ridged3(self, x, y, z, octaves=5, lac=2.0, gain=0.5):
        s = np.zeros(np.shape(x), F32); a = 1.0; f = 1.0; norm = 0.0
        for o in range(octaves):
            n = 1.0 - np.abs(self.n3(x * f + o * 3.1, y * f + o * 1.7, z * f - o * 2.3))
            s += F32(a) * n * n
            norm += a; a *= gain; f *= lac
        return s / F32(norm)


def chunked(fn, shape, rows=256):
    """Evaluate fn(row_slice) -> array for big images in row chunks."""
    out = None
    for r0 in range(0, shape[0], rows):
        r1 = min(shape[0], r0 + rows)
        part = fn(slice(r0, r1))
        if out is None:
            out = np.zeros((shape[0],) + part.shape[1:], F32)
        out[r0:r1] = part
    return out


def worley3(points_xyz, query_xyz, k=2):
    tree = cKDTree(points_xyz)
    d, _ = tree.query(query_xyz.reshape(-1, 3), k=k, workers=-1)
    return d.reshape(query_xyz.shape[:-1] + (k,)).astype(F32)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def remap01(x):
    lo, hi = np.percentile(x, 0.5), np.percentile(x, 99.5)
    return np.clip((x - lo) / (hi - lo + 1e-8), 0, 1).astype(F32)


def srgb_to_lin(c):
    c = np.asarray(c, F32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F32)


def lin_to_srgb(c):
    c = np.clip(np.asarray(c, F32), 0, None)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055).astype(F32)


def rasterize_fibres(shape, n, length_px, seed, width=0.8, curl=0.08,
                     wrap_x=True, angle_bias=None, strength=(0.4, 1.0)):
    """Draw n soft, gently curving fibres into a float image.

    Each fibre is a random walk with smoothly varying heading; points are
    splatted bilinearly and the result is blurred to the given width.
    """
    H, W = shape
    rng = np.random.default_rng(seed)
    img = np.zeros((H, W), F32)
    L = int(length_px)
    for batch in range(0, n, 2000):
        b = min(2000, n - batch)
        x = rng.random(b) * W
        y = rng.random(b) * H
        if angle_bias is None:
            ang = rng.random(b) * 2 * np.pi
        else:
            ang = angle_bias + rng.normal(0, 0.35, b)
        w = rng.uniform(strength[0], strength[1], b).astype(F32)
        lens = rng.integers(L // 3, L + 1, b)
        dang = np.zeros(b)
        for s in range(L):
            alive = s < lens
            dang = 0.9 * dang + rng.normal(0, curl, b)
            ang = ang + dang
            x = x + np.cos(ang)
            y = y + np.sin(ang)
            # taper at fibre ends
            t = s / np.maximum(lens, 1)
            taper = np.clip(np.minimum(t, 1 - t) * 6, 0, 1).astype(F32)
            xs = np.mod(x, W) if wrap_x else np.clip(x, 0, W - 1.001)
            ys = np.clip(y, 0, H - 1.001)
            x0 = np.floor(xs).astype(np.int64); y0 = np.floor(ys).astype(np.int64)
            fx = (xs - x0).astype(F32); fy = (ys - y0).astype(F32)
            x1 = (x0 + 1) % W if wrap_x else np.minimum(x0 + 1, W - 1)
            y1 = np.minimum(y0 + 1, H - 1)
            val = w * taper * alive
            np.add.at(img, (y0, x0), val * (1 - fx) * (1 - fy))
            np.add.at(img, (y0, x1), val * fx * (1 - fy))
            np.add.at(img, (y1, x0), val * (1 - fx) * fy)
            np.add.at(img, (y1, x1), val * fx * fy)
    mode = ('wrap', 'nearest')
    img = ndimage.gaussian_filter(img, width, mode=['nearest', 'wrap' if wrap_x else 'nearest'])
    return img


def height_to_normal(h, strength, wrap_x=False):
    """Tangent-space normal map (OpenGL convention) from a height field."""
    mode = 'wrap' if wrap_x else 'nearest'
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 if wrap_x else np.gradient(h, axis=1)
    dy = np.gradient(h, axis=0)
    nx = -dx * strength; ny = dy * strength; nz = np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], -1)
    return (n * 0.5 + 0.5).astype(F32)


def save_png(path, arr, bits=16):
    """Save float [0,1] image (H,W) or (H,W,3/4) as PNG (8/16-bit). Row 0 = top."""
    import cv2
    a = np.clip(np.asarray(arr, F32), 0, 1)
    if a.ndim == 3:
        a = a[..., ::-1] if a.shape[2] == 3 else a[..., [2, 1, 0, 3]]
    if bits == 16:
        cv2.imwrite(path, (a * 65535 + 0.5).astype(np.uint16))
    else:
        cv2.imwrite(path, (a * 255 + 0.5).astype(np.uint8))


def load_png(path):
    import cv2
    a = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    a = a.astype(F32) / (65535.0 if a.dtype == np.uint16 else 255.0)
    if a.ndim == 3:
        a = a[..., ::-1] if a.shape[2] == 3 else a[..., [2, 1, 0, 3]]
    return a

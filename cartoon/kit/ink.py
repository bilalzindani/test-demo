"""Ink + texture kit.

Every line in the films is drawn with `stroke()` / `outline()`: a filled,
variable-width polygon built from a Catmull-Rom smoothed centre line, with
pressure modulation, pointed ends and a slight wobble.  No SVG stroke is ever
used.  Every function takes an explicit seed so a part redraws identically on
every render; callers reseed per body part with `seed_of(...)`.
"""
from __future__ import annotations

import hashlib
import math

import numpy as np

INK = "#170b08"      # warm sepia-black
FINE = "#4d140a"     # finest strokes: dark red, slightly see-through
FINE_OP = 0.78


def seed_of(*keys) -> int:
    h = hashlib.md5("|".join(str(k) for k in keys).encode()).hexdigest()
    return int(h[:8], 16)


def rng_of(*keys) -> np.random.Generator:
    return np.random.default_rng(seed_of(*keys))


# ----------------------------------------------------------------- geometry
def _dedupe(P, eps=1e-6):
    P = np.asarray(P, float)
    if len(P) < 2:
        return P
    keep = np.ones(len(P), bool)
    keep[1:] = np.linalg.norm(np.diff(P, axis=0), axis=1) > eps
    return P[keep]


def cr(points, closed=False, step=2.0, alpha=0.5):
    """Centripetal Catmull-Rom through `points`, sampled every ~`step` units."""
    P = _dedupe(points)
    if closed and len(P) > 2 and np.linalg.norm(P[0] - P[-1]) < 1e-6:
        P = P[:-1]
    if len(P) < 2:
        return P
    if not closed and len(P) == 2:
        return resample(P, step)
    if closed:
        ext = np.vstack([P[-1], P, P[0], P[1]])
        nseg = len(P)
    else:
        ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
        nseg = len(P) - 1
    out = []
    for i in range(nseg):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        d01 = max(np.linalg.norm(p1 - p0), 1e-3) ** alpha
        d12 = max(np.linalg.norm(p2 - p1), 1e-3) ** alpha
        d23 = max(np.linalg.norm(p3 - p2), 1e-3) ** alpha
        t0, t1 = 0.0, d01
        t2 = t1 + d12
        t3 = t2 + d23
        n = max(2, int(np.linalg.norm(p2 - p1) / step))
        t = np.linspace(t1, t2, n, endpoint=False)[:, None]
        A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
        A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
        A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
        B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
        out.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
    if not closed:
        out.append(P[-1:])
    return np.vstack(out)


def arclen(P, closed=False):
    if closed:
        P = np.vstack([P, P[:1]])
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    return np.concatenate([[0.0], np.cumsum(seg)])


def resample(P, step, closed=False):
    P = _dedupe(P)
    if len(P) < 2:
        return P
    Q = np.vstack([P, P[:1]]) if closed else P
    s = arclen(Q)
    L = s[-1]
    if L < 1e-6:
        return P[:1]
    n = max(2, int(round(L / step)) + 1)
    si = np.linspace(0, L, n, endpoint=not closed)
    return np.column_stack([np.interp(si, s, Q[:, 0]), np.interp(si, s, Q[:, 1])])


def normals(P, closed=False):
    if closed:
        T = np.roll(P, -1, axis=0) - np.roll(P, 1, axis=0)
    else:
        T = np.gradient(P, axis=0)
    ln = np.linalg.norm(T, axis=1, keepdims=True)
    ln[ln < 1e-9] = 1e-9
    T = T / ln
    return np.column_stack([-T[:, 1], T[:, 0]])


def lf_noise(s, rng, scale=60.0, octaves=3, period=None):
    """Smooth 1-D noise along arclength positions `s`, roughly in [-1, 1].
    With `period` (closed curves) every component is an integer number of
    cycles so there is no seam."""
    s = np.asarray(s, float)
    out = np.zeros_like(s)
    tot = 0.0
    for k in range(octaves):
        amp = 1.0 / (1.8 ** k)
        f = 1.0 / max(scale / (2 ** k), 1e-3)
        if period:
            cyc = max(1, int(round(period * f * rng.uniform(0.8, 1.2))))
            f = cyc / period
        else:
            f *= rng.uniform(0.75, 1.3)
        out += amp * np.sin(2 * np.pi * f * s + rng.uniform(0, 2 * np.pi))
        tot += amp
    return out / tot


def path_d(poly, closed=True):
    P = np.asarray(poly)
    if len(P) == 0:
        return ""
    parts = [f"M{P[0,0]:.1f},{P[0,1]:.1f}"]
    parts += [f"L{x:.1f},{y:.1f}" for x, y in P[1:]]
    if closed:
        parts.append("Z")
    return "".join(parts)


def inside(poly, pts):
    """Vectorised even-odd point-in-polygon."""
    poly = np.asarray(poly, float)
    pts = np.asarray(pts, float)
    x, y = pts[:, 0][None, :], pts[:, 1][None, :]
    xi, yi = poly[:, 0][:, None], poly[:, 1][:, None]
    xj, yj = np.roll(poly[:, 0], 1)[:, None], np.roll(poly[:, 1], 1)[:, None]
    cond = ((yi > y) != (yj > y)) & (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi)
    return (np.count_nonzero(cond, axis=0) % 2) == 1


def scatter(poly, n, rng, margin=0.0, min_dist=0.0, tries=30):
    poly = np.asarray(poly, float)
    lo, hi = poly.min(0) + margin, poly.max(0) - margin
    if np.any(hi <= lo):
        return np.zeros((0, 2))
    got = []
    for _ in range(tries):
        cand = rng.uniform(lo, hi, size=(max(n * 3, 16), 2))
        cand = cand[inside(poly, cand)]
        for c in cand:
            if min_dist > 0 and got:
                if np.min(np.linalg.norm(np.array(got) - c, axis=1)) < min_dist:
                    continue
            got.append(c)
            if len(got) >= n:
                return np.array(got)
    return np.array(got) if got else np.zeros((0, 2))


def transform(points, *, tx=0.0, ty=0.0, rot=0.0, sx=1.0, sy=None, about=(0.0, 0.0)):
    P = np.asarray(points, float) - np.asarray(about)
    sy = sx if sy is None else sy
    P = P * np.array([sx, sy])
    if rot:
        c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        P = P @ np.array([[c, s], [-s, c]])
    return P + np.asarray(about) + np.array([tx, ty])


def ellipse(cx, cy, rx, ry, n=24, rot=0.0, start=0.0):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False) + start
    P = np.column_stack([cx + rx * np.cos(t), cy + ry * np.sin(t)])
    if rot:
        P = transform(P, rot=rot, about=(cx, cy))
    return P


def arc(cx, cy, rx, ry, a0, a1, n=16):
    t = np.radians(np.linspace(a0, a1, n))
    return np.column_stack([cx + rx * np.cos(t), cy + ry * np.sin(t)])


def lerp(a, b, t):
    return np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t


# ------------------------------------------------------------------- strokes
def _taper(x):
    x = np.clip(x, 0.0, 1.0)
    return np.sin(x * np.pi / 2) ** 0.85


def stroke(points, w=3.6, *, seed=0, smooth=True, taper=(14.0, 14.0), pressure=0.28,
           wobble=0.55, swell=0.2, step=1.1, min_w=0.0, peak=0.42):
    """Open dip-pen stroke -> polygon (N,2)."""
    P = np.asarray(points, float)
    if smooth and len(P) > 2:
        P = cr(P, step=step)
    P = resample(P, step)
    if len(P) < 2:
        return np.zeros((0, 2))
    rng = np.random.default_rng(seed)
    s = arclen(P)
    L = s[-1]
    n = normals(P)
    wob = wobble * lf_noise(s, rng, scale=75) + 0.05 * wobble * lf_noise(s, rng, scale=16)
    P = P + n * wob[:, None]
    pr = 1.0 + pressure * lf_noise(s, rng, scale=48)
    u = s / max(L, 1e-6)
    sw = 1.0 + swell * np.exp(-((u - peak) ** 2) / 0.08)
    tin = min(taper[0], 0.48 * L) if taper[0] else 0
    tout = min(taper[1], 0.48 * L) if taper[1] else 0
    env = np.ones_like(s)
    if tin > 0:
        env *= _taper(s / tin)
    if tout > 0:
        env *= _taper((L - s) / tout)
    W = np.maximum(w * pr * sw * env, min_w)
    n2 = normals(P)
    left = P + n2 * (W / 2)[:, None]
    right = P - n2 * (W / 2)[:, None]
    return np.vstack([left, right[::-1]])


def outline(points, w=3.6, *, seed=0, closed=True, smooth=True, seg_len=300.0, overlap=9.0,
            pressure=0.3, wobble=0.55, taper=16.0, step=1.2):
    """Closed contour inked as a few overlapping pen strokes (each tapered)."""
    P = np.asarray(points, float)
    if not closed:
        return [stroke(P, w, seed=seed, smooth=smooth, pressure=pressure, wobble=wobble,
                       taper=(taper, taper), step=step)]
    D = cr(P, closed=True, step=step) if smooth else resample(P, step, closed=True)
    D = resample(D, step, closed=True)
    L = arclen(D, closed=True)[-1]
    rng = np.random.default_rng(seed)
    k = max(1, int(round(L / seg_len)))
    start = rng.uniform(0, L)
    cuts = start + np.sort(rng.uniform(0.85, 1.15, k)).cumsum()
    cuts = start + (cuts - start) / (cuts[-1] - start) * L
    cuts = np.concatenate([[start], cuts])
    N = len(D)
    sD = arclen(D, closed=True)[:-1]
    polys = []
    for i in range(k):
        a, b = cuts[i] - overlap, cuts[i + 1] + overlap * rng.uniform(0.3, 1.0)
        ss = np.arange(a, b, step)
        idx_f = np.interp(np.mod(ss, L), sD, np.arange(N))
        i0 = np.floor(idx_f).astype(int) % N
        i1 = (i0 + 1) % N
        fr = (idx_f - np.floor(idx_f))[:, None]
        seg = D[i0] * (1 - fr) + D[i1] * fr
        if len(seg) < 3:
            continue
        tl = min(taper, 0.3 * (b - a))
        polys.append(stroke(seg, w, seed=seed + 101 * (i + 1), smooth=False,
                            taper=(tl * rng.uniform(0.7, 1.2), tl * rng.uniform(0.7, 1.2)),
                            pressure=pressure, wobble=wobble, step=step))
    return polys


def fill_poly(points, *, closed=True, smooth=True, jitter=0.7, seed=0, step=2.0):
    P = np.asarray(points, float)
    if smooth and len(P) > 2:
        P = cr(P, closed=closed, step=step)
    P = resample(P, step, closed=True)
    if jitter and len(P) > 3:
        rng = np.random.default_rng(seed + 7)
        s = arclen(P, closed=True)
        L = s[-1]
        s = s[:-1]
        n = normals(P, closed=True)
        j = jitter * (0.8 * lf_noise(s, rng, scale=55, period=L) +
                      0.35 * lf_noise(s, rng, scale=11, period=L))
        P = P + n * j[:, None]
    return P


def tick(p, angle, length, w=2.0, *, seed=0, curve=0.05):
    p = np.asarray(p, float)
    a = math.radians(angle)
    d = np.array([math.cos(a), math.sin(a)])
    q = np.array([-d[1], d[0]])
    pts = [p - d * length / 2, p + q * curve * length, p + d * length / 2]
    return stroke(pts, w, seed=seed, taper=(length * 0.5, length * 0.5), wobble=0.1,
                  pressure=0.15, swell=0.1, step=0.6)


def blob(cx, cy, r, *, seed=0, lump=0.18, n=9):
    rng = np.random.default_rng(seed)
    t = np.linspace(0, 2 * np.pi, n, endpoint=False) + rng.uniform(0, 1)
    rr = r * (1 + lump * rng.uniform(-1, 1, n))
    return np.column_stack([cx + rr * np.cos(t), cy + rr * 0.9 * np.sin(t)])


def barbed(points, *, seed=0, barb=6.0, spacing=7.0, closed=True, jag=0.5, outward=1.0,
           frac=(0.0, 1.0)):
    """Make a contour's edge barbed (facial hair, fur).  Barbs point outward
    along part of the contour given by `frac` (fractions of arclength)."""
    P = cr(points, closed=closed, step=1.5)
    P = resample(P, spacing / 2.0, closed=closed)
    rng = np.random.default_rng(seed)
    n = normals(P, closed=closed)
    # orientation: make normals point outward for a CCW/CW polygon
    area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
    sgn = -1.0 if area > 0 else 1.0
    sgn *= outward
    N = len(P)
    out = P.copy()
    f = np.arange(N) / N
    on = (f >= frac[0]) & (f <= frac[1])
    for i in range(N):
        if on[i] and i % 2 == 1:
            out[i] = P[i] + sgn * n[i] * barb * rng.uniform(1 - jag, 1 + jag * 0.6)
            t = np.array([n[i, 1], -n[i, 0]])
            out[i] += t * barb * 0.35 * rng.uniform(-1, 1)
    return out


# ------------------------------------------------------------------ textures
def dash_rows(x0, y0, x1, y1, *, spacing=9.0, dash=6.0, gap=5.0, angle=0.0, w=1.6, seed=0,
              bend=0.0, slant=0.0, jitter=1.2):
    """Rows of short dashes covering a box (clip to a region with SVG clip)."""
    rng = np.random.default_rng(seed)
    polys = []
    a = math.radians(angle)
    d = np.array([math.cos(a), math.sin(a)])
    q = np.array([-d[1], d[0]])
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    R = math.hypot(x1 - x0, y1 - y0) / 2 + 10
    row = 0
    v = -R
    while v < R:
        u = -R + rng.uniform(0, dash + gap)
        while u < R:
            ln = dash * rng.uniform(0.7, 1.25)
            c = np.array([cx, cy]) + d * u + q * (v + bend * (u / R) ** 2 * R * 0.1)
            c = c + rng.normal(0, jitter, 2)
            if x0 - 5 <= c[0] <= x1 + 5 and y0 - 5 <= c[1] <= y1 + 5:
                polys.append(tick(c, angle + slant + rng.uniform(-8, 8), ln, w,
                                  seed=int(rng.integers(1e9)), curve=0.04))
            u += ln + gap * rng.uniform(0.7, 1.3)
        v += spacing
        row += 1
    return polys


def fur_edge(points, *, seed=0, length=9.0, spacing=5.0, w=1.7, closed=False, outward=1.0,
             spread=25.0):
    """Short tapered hairs sprouting from a contour (fur stoles, eyebrows)."""
    P = cr(points, closed=closed, step=1.5)
    P = resample(P, spacing, closed=closed)
    n = normals(P, closed=closed) * outward
    rng = np.random.default_rng(seed)
    out = []
    for p, nn in zip(P, n):
        ang = math.degrees(math.atan2(nn[1], nn[0])) + rng.uniform(-spread, spread)
        ln = length * rng.uniform(0.6, 1.2)
        a = math.radians(ang)
        q = p + np.array([math.cos(a), math.sin(a)]) * ln
        mid = (p + q) / 2 + rng.normal(0, ln * 0.12, 2)
        out.append(stroke([p, mid, q], w, seed=int(rng.integers(1e9)), taper=(1.0, ln * 0.7),
                          wobble=0.1, pressure=0.1, step=0.6))
    return out


def cracks(start, angle, length, *, seed=0, w=2.2, branches=2, depth=2):
    rng = np.random.default_rng(seed)
    out = []

    def walk(p, ang, ln, wd, lvl):
        pts = [np.array(p, float)]
        steps = max(3, int(ln / 9))
        a = ang
        for _ in range(steps):
            a += rng.uniform(-35, 35)
            r = math.radians(a)
            pts.append(pts[-1] + np.array([math.cos(r), math.sin(r)]) * ln / steps)
        out.append(stroke(pts, wd, seed=int(rng.integers(1e9)), smooth=False,
                          taper=(2.0, ln * 0.4), wobble=0.2, pressure=0.35))
        if lvl < depth:
            for _ in range(branches):
                k = int(rng.integers(1, len(pts) - 1))
                walk(pts[k], a + rng.choice([-1, 1]) * rng.uniform(30, 70), ln * 0.5, wd * 0.7,
                     lvl + 1)

    walk(start, angle, length, w, 0)
    return out


def masonry(x0, y0, x1, y1, *, course=46.0, block=(70.0, 120.0), seed=0, w=2.4,
            broken=0.25):
    """Stone courses: broken horizontal course lines + staggered joints + chips."""
    rng = np.random.default_rng(seed)
    lines, chips = [], []
    y = y0 + rng.uniform(0.3, 0.9) * course
    row = 0
    while y < y1:
        # broken course line
        x = x0
        while x < x1:
            seg = rng.uniform(60, 200)
            if rng.uniform() > broken:
                pts = [[x, y + rng.uniform(-1.5, 1.5)],
                       [x + seg / 2, y + rng.uniform(-2, 2)],
                       [min(x + seg, x1), y + rng.uniform(-1.5, 1.5)]]
                lines.append(stroke(pts, w, seed=int(rng.integers(1e9)), taper=(8, 8)))
            x += seg + rng.uniform(4, 18)
        # joints of the course above
        x = x0 + (row % 2) * block[0] * 0.5 + rng.uniform(0, 20)
        while x < x1:
            if rng.uniform() > broken * 0.6:
                yy = y - course
                pts = [[x + rng.uniform(-2, 2), max(yy + 2, y0)], [x + rng.uniform(-3, 3), y - 2]]
                lines.append(stroke(pts, w * 0.85, seed=int(rng.integers(1e9)), taper=(5, 5)))
            if rng.uniform() < 0.18:
                cx, cy = x + rng.uniform(5, 40), y - rng.uniform(4, 12)
                chips.append(blob(cx, cy, rng.uniform(2.5, 6), seed=int(rng.integers(1e9)), lump=0.5,
                                  n=5))
            x += rng.uniform(*block)
        y += course * rng.uniform(0.92, 1.08)
        row += 1
    return lines, chips


def wood(x0, y0, x1, y1, *, plank=60.0, seed=0, w=2.2, vertical=False, knots=True):
    """Plank seams (ink) + grain ticks (fine) + knots."""
    rng = np.random.default_rng(seed)
    seams, grain = [], []
    if not vertical:
        y = y0 + plank
        while y < y1:
            seams.append(stroke([[x0, y], [(x0 + x1) / 2, y + rng.uniform(-1.5, 1.5)], [x1, y]], w,
                                seed=int(rng.integers(1e9)), taper=(6, 6)))
            y += plank * rng.uniform(0.9, 1.1)
        n = min(2600, int((x1 - x0) * (y1 - y0) / 900))
        for _ in range(n):
            c = rng.uniform([x0, y0], [x1, y1])
            grain.append(tick(c, rng.uniform(-4, 4), rng.uniform(8, 22), w * 0.55,
                              seed=int(rng.integers(1e9)), curve=0.05))
        if knots:
            for _ in range(max(1, int((x1 - x0) * (y1 - y0) / 60000))):
                c = rng.uniform([x0 + 20, y0 + 10], [x1 - 20, y1 - 10])
                for r in (3.5, 7.0):
                    grain.append(stroke(ellipse(c[0], c[1], r * 2.2, r, n=14).tolist() +
                                        [ellipse(c[0], c[1], r * 2.2, r, n=14)[0].tolist()],
                                        w * 0.5, seed=int(rng.integers(1e9)), taper=(3, 3)))
    else:
        x = x0 + plank
        while x < x1:
            seams.append(stroke([[x, y0], [x + rng.uniform(-1.5, 1.5), (y0 + y1) / 2], [x, y1]], w,
                                seed=int(rng.integers(1e9)), taper=(6, 6)))
            x += plank * rng.uniform(0.9, 1.1)
        n = min(2600, int((x1 - x0) * (y1 - y0) / 900))
        for _ in range(n):
            c = rng.uniform([x0, y0], [x1, y1])
            grain.append(tick(c, 90 + rng.uniform(-4, 4), rng.uniform(8, 22), w * 0.55,
                              seed=int(rng.integers(1e9)), curve=0.05))
    return seams, grain


def scroll_motif(cx, cy, size, *, seed=0, w=2.0, flip=False):
    """One brocade scroll: an S-curve with a curl at each end and two leaves."""
    rng = np.random.default_rng(seed)
    sgn = -1 if flip else 1
    polys = []
    t = np.linspace(0, 1, 9)
    spine = np.column_stack([cx + sgn * size * (t - 0.5) * 1.2,
                             cy + size * 0.35 * np.sin(t * 2 * np.pi)])
    polys.append(stroke(spine, w, seed=int(rng.integers(1e9)), taper=(4, 4)))
    for end, s2 in ((spine[0], -1), (spine[-1], 1)):
        a = np.linspace(0, 1.6 * np.pi, 12)
        r = size * 0.22 * (1 - a / (2.2 * np.pi))
        curl = np.column_stack([end[0] + sgn * s2 * r * np.cos(a) * 0.9,
                                end[1] + s2 * r * np.sin(a)])
        curl = curl - curl[0] + end
        polys.append(stroke(curl, w * 0.9, seed=int(rng.integers(1e9)), taper=(2, 6)))
    for k in (0.3, 0.7):
        p = spine[int(k * 8)]
        leaf = np.array([[0, 0], [size * 0.12, -size * 0.18], [size * 0.02, -size * 0.36],
                         [-size * 0.1, -size * 0.18]]) * np.array([sgn, (1 if k < 0.5 else -1)])
        polys.append(("leaf", (leaf + p)))
    return polys


def medallion(cx, cy, r, *, seed=0, petals=8, w=1.8):
    rng = np.random.default_rng(seed)
    out = []
    ring = ellipse(cx, cy, r, r, n=20)
    out.append(("ring", ring))
    for k in range(petals):
        a = 2 * np.pi * k / petals + rng.uniform(-0.05, 0.05)
        p = np.array([cx + np.cos(a) * r * 0.55, cy + np.sin(a) * r * 0.55])
        out.append(("petal", ellipse(p[0], p[1], r * 0.26, r * 0.12, n=10,
                                     rot=math.degrees(a))))
    out.append(("core", ellipse(cx, cy, r * 0.22, r * 0.22, n=10)))
    return out


def flower(cx, cy, r, *, seed=0, petals=5):
    rng = np.random.default_rng(seed)
    out = []
    for k in range(petals):
        a = 2 * np.pi * k / petals + rng.uniform(-0.15, 0.15)
        p = np.array([cx + np.cos(a) * r * 0.6, cy + np.sin(a) * r * 0.6])
        out.append(ellipse(p[0], p[1], r * 0.5, r * 0.32, n=10, rot=math.degrees(a)))
    return out, ellipse(cx, cy, r * 0.28, r * 0.28, n=10)


def sparkle(cx, cy, r, *, thin=0.16, rot=0.0):
    """Four-point star glint (no ink)."""
    pts = []
    for k in range(8):
        a = math.radians(rot + k * 45)
        rr = r if k % 2 == 0 else r * thin
        pts.append([cx + rr * math.cos(a), cy + rr * math.sin(a)])
    return np.array(pts)


def jaw_warp(mouth_y, drop, *, x_c=0.0, half_w=200.0, chin_y=None, soft=40.0, swing=0.0):
    """Return a point-warp: everything below `mouth_y` moves down by `drop`,
    fading out sideways past `half_w` and above the mouth over `soft`.
    `swing` shifts the dropped jaw sideways (jaw swing on a gasp)."""
    def f(P):
        P = np.asarray(P, float).copy()
        if drop == 0:
            return P
        y = P[:, 1]
        x = P[:, 0]
        v = np.clip((y - (mouth_y - soft)) / soft, 0, 1)
        v = v * v * (3 - 2 * v)
        h = np.clip(1 - (np.abs(x - x_c) - half_w) / (half_w * 0.6), 0, 1)
        h = h * h * (3 - 2 * h)
        k = v * h
        if chin_y is not None:
            # stretch: points far below the mouth move fully, near ones partly
            k = k * np.clip(0.55 + 0.45 * (y - mouth_y) / max(chin_y - mouth_y, 1), 0.55, 1.0)
        P[:, 1] = y + drop * k
        P[:, 0] = x + swing * k
        return P
    return f


def identity(P):
    return np.asarray(P, float)

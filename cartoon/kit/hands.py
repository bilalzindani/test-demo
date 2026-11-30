"""Hands: padded finger joints, crease ticks at the knuckles, a short dark nail
that stops at the fingertip, knuckle bumps, an optional ring.

Local frame: wrist pivot at (0,0), hand hangs toward +y.  Thumb on -x.
Views: 'back' (nails, knuckle wrinkles), 'palm' (palm creases, no nails),
'side' (thumb side, for grips).  Fists and points are back views with the
curled fingers drawn as short padded stubs.
"""
from __future__ import annotations

import math

import numpy as np

from . import ink as K

SK = dict(base="#ef8a6c", sh="#c95b4f", lt="#ffb69c", nail_lit="#c95b4f", nail_sh="#7e2023",
          ring="#e8ae3e", ring_sh="#b07928", gem="#b5332e", glint="#f4eef8")


def _chain(base, ang, lens, curls):
    pts = [np.asarray(base, float)]
    a = ang
    for L, c in zip(lens, curls):
        a -= c
        r = math.radians(a)
        pts.append(pts[-1] + L * np.array([math.sin(r), math.cos(r)]))
    return np.array(pts)


def _sausage(J, w, *, back=10.0, tip=0.88, fat_tip=False):
    d0 = (J[1] - J[0]) / (np.linalg.norm(J[1] - J[0]) + 1e-9)
    chain = np.vstack([J[0] - d0 * back, J])
    C, Wd = [], []
    nseg = len(chain) - 1
    for i in range(nseg):
        a, b = chain[i], chain[i + 1]
        n = max(4, int(np.linalg.norm(b - a) / 2.0))
        for u in np.linspace(0, 1, n, endpoint=False):
            C.append(a + (b - a) * u)
            k = i - 1
            pad = 0.9 + 0.12 * math.sin(math.pi * u) if k >= 0 else 1.0
            taper = 1.0 - 0.12 * (k / max(nseg - 2, 1)) if (k >= 0 and not fat_tip) else 1.0
            Wd.append(w * pad * taper)
    C.append(chain[-1])
    Wd.append(w * (1.0 if fat_tip else tip))
    C, Wd = np.array(C), np.array(Wd)
    N = K.normals(C)
    L = C + N * (Wd / 2)[:, None]
    R = C - N * (Wd / 2)[:, None]
    ang0 = math.atan2(N[-1, 1], N[-1, 0])
    tipArc = [C[-1] + (Wd[-1] / 2) * np.array([math.cos(ang0 - t), math.sin(ang0 - t)])
              for t in np.linspace(0, math.pi, 11)]
    poly = np.vstack([L, tipArc, R[::-1]])
    contour = np.vstack([L[3:], tipArc, R[::-1][:-3]])
    return poly, contour


def finger(svg, base, ang, lens, curls, w, *, seed, fill, nail, view="back", ring=None, lit=True,
           creases=True, knuckle=False, stub=False, pal=SK, shade_side=None):
    J = _chain(base, ang, lens, curls)
    poly, contour = _sausage(J, w, fat_tip=stub)
    F = K.fill_poly(poly, seed=seed, jitter=0.35, smooth=False, step=1.5)
    svg.poly(F, fill)
    cid = svg.clip(F)
    a, b = J[0], J[1]
    d = (b - a) / (np.linalg.norm(b - a) + 1e-9)
    n = np.array([-d[1], d[0]])
    if shade_side is not None:
        # one hard-edged shade strip along one side of the finger
        s = shade_side
        for i in range(len(J) - 1):
            p, q = J[i], J[i + 1]
            dd = (q - p) / (np.linalg.norm(q - p) + 1e-9)
            nn = np.array([-dd[1], dd[0]]) * s
            svg.poly(np.array([p + nn * w * 0.18 - dd * 3, q + nn * w * 0.18 + dd * 3,
                               q + nn * w, p + nn * w]), pal["sh"], op=1.0 if lit else 0.0, clip=cid)
    if lit and view != "side" and not stub:
        p = J[0] + d * 4
        svg.poly(np.array([p - n * w * 0.15, p + d * 9 - n * w * 0.15, p + d * 9 - n * w * 0.4,
                           p - n * w * 0.4]), pal["lt"], clip=cid)
    svg.line(contour, 2.6, seed=seed + 1, taper=(5, 5), pressure=0.25)
    glint = None
    # nail: short, dark, stops before the tip
    if view in ("back", "side") and not stub:
        p_, q_ = J[-2], J[-1]
        dd = (q_ - p_) / (np.linalg.norm(q_ - p_) + 1e-9)
        nn = np.array([-dd[1], dd[0]])
        seg = np.linalg.norm(q_ - p_)
        if view == "side":
            off = nn * w * 0.36
            p0, p1 = p_ + dd * seg * 0.45 + off, p_ + dd * seg * 0.88 + off
            nailP = np.array([p0, p1, p1 + nn * w * 0.14, p0 + nn * w * 0.12])
        else:
            p0, p1 = p_ + dd * seg * 0.38, p_ + dd * seg * 0.86
            nailP = np.array([p0 + nn * w * 0.27, p1 + nn * w * 0.24, p1 + dd * 1.5, p1 - nn * w * 0.24,
                              p0 - nn * w * 0.27, p0 - dd * 1.2])
        svg.shape(nailP, nail, seed=seed + 2, w=1.3, jitter=0.15)
    if creases:
        for i in range(1, len(J) - 1):
            p = J[i]
            dd = J[i + 1] - J[i - 1]
            dd = dd / (np.linalg.norm(dd) + 1e-9)
            nn = np.array([-dd[1], dd[0]])
            if view == "palm":
                svg.fline([p - nn * w * 0.32, p + dd * 1.2, p + nn * w * 0.32], seed=seed + 30 + i, w=1.4)
            elif view == "side":
                q = p - nn * w * 0.42
                svg.fline([q - dd * 2, q + nn * 5], seed=seed + 10 + i, w=1.4)
            else:
                for k in (-2.2, 2.4):
                    q = p + dd * k
                    svg.fline([q - nn * w * 0.22, q + dd * 1.2, q + nn * w * 0.22], seed=seed + 40 + i + int(k * 3),
                              w=1.2)
    if stub:
        # bent joint: a crease across the fold + a knuckle bump at the base
        q = J[-2] + (J[-1] - J[-2]) * 0.55
        svg.fline([q - n * w * 0.35, q + d * 2, q + n * w * 0.35], seed=seed + 60, w=1.5)
    if knuckle:
        p = J[0] - d * 1.5
        svg.line([p - n * w * 0.42, p - d * 5, p + n * w * 0.42], 2.0, seed=seed + 41, taper=(3, 3))
    if ring is not None:
        c = J[0] + d * np.linalg.norm(J[1] - J[0]) * 0.45
        band = np.array([c - d * 4 + n * (w * 0.57), c + d * 4 + n * (w * 0.57),
                         c + d * 4 - n * (w * 0.57), c - d * 4 - n * (w * 0.57)])
        svg.shape(band, pal["ring"], seed=seed + 3, w=1.7, jitter=0.1,
                  shades=[(np.array([c - d * 6, c + d * 6, c + d * 6 - n * w, c - d * 6 - n * w]), pal["ring_sh"])])
        if view != "palm":
            svg.shape(K.ellipse(c[0], c[1], 4.6, 4.2, n=8), pal["gem"], seed=seed + 4, w=1.3)
            glint = c
    return J, glint


POSES = {
    "open":   dict(view="back", fan=(-17, -5, 6, 18), curls=[(4, 6, 3)] * 4, stubs=[0, 0, 0, 0],
                   thumb=dict(ang=-60, curls=(6, 8))),
    "flat":   dict(view="back", fan=(-4, -1, 2, 5), curls=[(2, 2, 1)] * 4, stubs=[0, 0, 0, 0],
                   thumb=dict(ang=-28, curls=(4, 6))),
    "palm":   dict(view="palm", fan=(-17, -5, 6, 18), curls=[(-4, -6, -3)] * 4, stubs=[0, 0, 0, 0],
                   thumb=dict(ang=-60, curls=(-6, -8))),
    "fist":   dict(view="back", fan=(-4, -1, 2, 5), curls=[(0, 0, 0)] * 4, stubs=[1, 1, 1, 1],
                   thumb=dict(ang=62, curls=(-6, -14), over=True)),
    "point":  dict(view="back", fan=(-2, -1, 2, 5), curls=[(3, 4, 2), 0, 0, 0], stubs=[0, 1, 1, 1],
                   thumb=dict(ang=58, curls=(-6, -12), over=True)),
    "grip":   dict(view="back", fan=(-4, -1, 2, 5), curls=[(0, 0, 0)] * 4, stubs=[1, 1, 1, 1],
                   thumb=dict(ang=48, curls=(-4, -10), over=True)),
    "rub":    dict(view="palm", fan=(8, 2, 2, 5), curls=[(0, 0, 0)] * 4, stubs=[0.8, 0.85, 1, 1],
                   thumb=dict(ang=40, curls=(-14, -18), over=True, at=(-0.5, 0.75))),
    "pinch":  dict(view="back", fan=(14, -1, 2, 5), curls=[(0, 0, 0)] * 4, stubs=[0.85, 1, 1, 1],
                   thumb=dict(ang=34, curls=(-12, -16), over=True, at=(-0.5, 0.8))),
}


def hand(svg, *, pose="open", lit=True, seed=0, scale=1.0, finger_w=16.0, palm_w=60.0, long=1.0,
         ring="ring", pal=SK, flip=False):
    """Returns dict(glints, tips, grip)."""
    P = POSES[pose]
    s = scale
    fill = pal["base"] if lit else pal["sh"]
    nail = pal["nail_lit"] if lit else pal["nail_sh"]
    fw = finger_w * s
    pw = palm_w * s
    pl = 62 * s
    lens = {
        "index": np.array([30, 20, 17]) * s * long,
        "middle": np.array([33, 22, 18]) * s * long,
        "ring": np.array([31, 21, 17]) * s * long,
        "pinky": np.array([24, 16, 14]) * s * long,
    }
    names = ["index", "middle", "ring", "pinky"]
    glints, tips = [], {}
    sd = lambda k: K.seed_of(seed, pose, lit, k)
    sg = -1 if flip else 1

    def X(p):
        p = np.asarray(p, float).copy()
        if flip:
            p[..., 0] *= -1
        return p

    view = P["view"]
    if view in ("back", "palm"):
        palm = X(np.array([[-pw * 0.40, -12], [-pw * 0.53, pl * 0.55], [-pw * 0.50, pl * 1.0],
                           [-pw * 0.2, pl * 1.08], [pw * 0.15, pl * 1.08], [pw * 0.5, pl * 0.98],
                           [pw * 0.46, pl * 0.45], [pw * 0.40, -12]]))
        if P.get("stubs") and any(P["stubs"]):
            palm = palm * np.array([1.0, 0.94])
        # thumb behind for open poses (drawn first) / over for fists
        th = P["thumb"]
        tb = X(np.array([-pw * 0.45, pl * 0.34]))
        tlens = np.array([26, 20, 15]) * s * long ** 0.5
        if not th.get("over"):
            J, _ = finger(svg, tb, sg * th["ang"], tlens, tuple(sg * c for c in th["curls"]), fw * 1.12,
                          seed=sd("th"), fill=fill, nail=nail, view=view, lit=lit, pal=pal,
                          shade_side=-sg if view == "back" else None)
            tips["thumb"] = J[-1]
        F = K.fill_poly(palm, seed=sd("palm"), jitter=0.4)
        svg.poly(F, fill)
        cid = svg.clip(F)
        if lit:
            svg.poly(X(np.array([[-pw * 0.05, pl * 0.18], [pw * 0.42, pl * 0.12], [pw * 0.42, pl * 0.55],
                                 [pw * 0.08, pl * 0.66]])), pal["lt"], clip=cid)
            svg.poly(X(np.array([[-pw, pl * 0.45], [pw * 0.1, pl * 1.25], [-pw, pl * 1.4]])), pal["sh"], clip=cid)
        svg.line(X(np.array([[-pw * 0.40, -6], [-pw * 0.53, pl * 0.55], [-pw * 0.50, pl * 0.95]])), 2.6,
                 seed=sd("pl"), taper=(4, 6))
        svg.line(X(np.array([[pw * 0.40, -6], [pw * 0.46, pl * 0.45], [pw * 0.5, pl * 0.95]])), 2.6,
                 seed=sd("pr"), taper=(4, 6))
        if view == "back":
            for k in (-0.25, 0.0, 0.22):
                svg.fline(X(np.array([[pw * k * 0.6, pl * 0.15], [pw * k, pl * 0.8]])), seed=sd(("td", k)), w=1.2)
        else:
            svg.fline(X(np.array([[-pw * 0.42, pl * 0.62], [-pw * 0.05, pl * 0.7], [pw * 0.4, pl * 0.6]])),
                      seed=sd("hl"), w=1.5)
            svg.fline(X(np.array([[-pw * 0.4, pl * 0.42], [-pw * 0.12, pl * 0.45], [pw * 0.18, pl * 0.32]])),
                      seed=sd("hl2"), w=1.4)
            svg.fline(X(np.array([[-pw * 0.18, pl * 0.1], [-pw * 0.25, pl * 0.4], [-pw * 0.2, pl * 0.7]])),
                      seed=sd("hl3"), w=1.4)
        xs = np.linspace(-pw * 0.36, pw * 0.38, 4)
        stubs = P.get("stubs", [0, 0, 0, 0])
        for i, nm in enumerate(names):
            yb = pl * (1.0 if i in (1, 2) else 0.96)
            if any(stubs):
                yb *= 0.94
            b = X(np.array([xs[i], yb]))
            wf = fw * (1.0 if nm != "pinky" else 0.86)
            r = 1 if ring == nm else None
            if stubs[i]:
                f = stubs[i] if stubs[i] < 1 else None
                ln = (np.array([lens[nm][0] * 0.62, lens[nm][1] * 0.34]) if f is None
                      else np.array([lens[nm][0] * f, lens[nm][1] * f * 0.9]))
                J, g = finger(svg, b, sg * P["fan"][i], ln, (0, 0), wf * 1.08, seed=sd(nm), fill=fill,
                              nail=nail, view=view, ring=r, lit=lit, knuckle=True, stub=True, pal=pal,
                              creases=False)
            else:
                curls = tuple(sg * c for c in P["curls"][i])
                J, g = finger(svg, b, sg * P["fan"][i], lens[nm], curls, wf, seed=sd(nm), fill=fill,
                              nail=nail, view=view, ring=r, lit=lit, knuckle=view == "back", pal=pal)
            tips[nm] = J[-1]
            if g is not None:
                glints.append(g)
        if th.get("over"):
            at = th.get("at", (-0.5, 0.5))
            J, _ = finger(svg, X(np.array([pw * at[0], pl * at[1]])), sg * th["ang"], tlens * 0.92,
                          tuple(sg * c for c in th["curls"]), fw * 1.12, seed=sd("th"), fill=fill, nail=nail,
                          view="back", lit=lit, pal=pal, shade_side=1)
            tips["thumb"] = J[-1]
        grip = X(np.array([0, pl * 1.3]))
    else:
        # side view (thumb side toward camera).  palm faces -x, back of hand +x.
        order = ["pinky", "ring", "middle"]
        offs = {"middle": (3, 5), "ring": (6, 9), "pinky": (9, 12)}
        for nm in order:
            i = names.index(nm)
            b = X(np.array([pw * 0.06 + offs[nm][0], pl * 0.98 + offs[nm][1]]))
            curls = tuple(sg * c for c in P["curls"][i])
            r = 1 if ring == nm else None
            J, g = finger(svg, b, 0, lens[nm], curls, fw * (0.95 if nm != "pinky" else 0.84), seed=sd(nm),
                          fill=pal["sh"], nail=pal["nail_sh"], view="side", ring=r, lit=False, pal=pal)
            tips[nm] = J[-1]
            if g is not None:
                glints.append(g)
        palm = X(np.array([[-pw * 0.28, -12], [-pw * 0.38, pl * 0.45], [-pw * 0.26, pl * 0.98],
                           [pw * 0.06, pl * 1.12], [pw * 0.30, pl * 1.0], [pw * 0.32, pl * 0.5],
                           [pw * 0.28, -12]]))
        F = K.fill_poly(palm, seed=sd("palm"), jitter=0.4)
        svg.poly(F, fill)
        cid = svg.clip(F)
        if lit:
            svg.poly(X(np.array([[pw * 0.1, -12], [pw * 0.4, -12], [pw * 0.4, pl * 0.95], [pw * 0.16, pl * 0.9]])),
                     pal["lt"], clip=cid)
            svg.poly(X(np.array([[-pw, pl * 0.15], [-pw * 0.16, pl * 0.3], [-pw * 0.08, pl * 1.3], [-pw, pl * 1.3]])),
                     pal["sh"], clip=cid)
        svg.line(X(np.array([[pw * 0.28, -6], [pw * 0.32, pl * 0.5], [pw * 0.30, pl * 0.98]])), 2.6,
                 seed=sd("pb"), taper=(4, 6))
        svg.line(X(np.array([[-pw * 0.28, -6], [-pw * 0.38, pl * 0.45], [-pw * 0.28, pl * 0.85]])), 2.6,
                 seed=sd("pf"), taper=(4, 6))
        curls = tuple(sg * c for c in P["curls"][0])
        r = 1 if ring == "index" else None
        J, g = finger(svg, X(np.array([pw * 0.06, pl * 0.98])), 0, lens["index"], curls, fw, seed=sd("index"),
                      fill=fill, nail=nail, view="side", ring=r, lit=lit, knuckle=max(P["curls"][0]) > 40,
                      pal=pal, shade_side=-sg)
        tips["index"] = J[-1]
        if g is not None:
            glints.append(g)
        th = P["thumb"]
        tb = X(np.array([-pw * 0.22, pl * 0.30]))
        J, _ = finger(svg, tb, sg * th["ang"], np.array([28, 20, 16]) * s * long ** 0.5,
                      tuple(sg * c for c in th["curls"]), fw * 1.1, seed=sd("th"), fill=fill, nail=nail,
                      view="side", lit=lit, pal=pal, shade_side=-sg)
        tips["thumb"] = J[-1]
        grip = X(np.array([-pw * 0.12, pl * 1.22]))
    return dict(glints=glints, tips=tips, grip=grip)

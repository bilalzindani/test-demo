"""Faces: eyes with a hooded lid, brows, mouths with real teeth, tongue, gums."""
from __future__ import annotations

import math

import numpy as np

from . import ink as K

MOUTH_DARK = "#3b110e"


def _almond(cx, cy, rx, ry, n=28, rot=0.0):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    x = rx * np.cos(t)
    y = ry * np.sin(t) * (0.72 + 0.28 * np.abs(np.sin(t)))
    P = np.column_stack([cx + x, cy + y])
    if rot:
        P = K.transform(P, rot=rot, about=(cx, cy))
    return P


def eye(svg, cx, cy, rx, ry, *, seed, pal, look=(0.25, 0.0), lid=0.42, tilt=0.0, inner=1,
        pupil=1.0, disc=False, closed=False, happy=False, lower=True, bags=2, lash=4.6,
        crease=True, rot=0.0, bag_col=None, squint=0.0):
    """pal: dict(white, skin, skin_sh, pupil).  `inner` = +1 if the eye's inner
    corner (toward the nose) is on the +x side.  `tilt` (deg) > 0 drops the inner
    end of the lid (anger), < 0 raises it (sorrow)."""
    lw = svg.lw
    sd = lambda k: K.seed_of(seed, k)
    if closed or happy:
        # closed lid: a heavy curved line (down-curve for blink, up-curve for joy)
        sag = -ry * 0.55 if happy else ry * 0.55
        P = [[cx - rx * 1.05, cy + (ry * 0.2 if happy else 0)], [cx, cy + sag],
             [cx + rx * 1.05, cy + (ry * 0.2 if happy else 0)]]
        P = K.transform(P, rot=rot, about=(cx, cy))
        svg.line(P, lash * 0.9, seed=sd("cl"), taper=(rx * 0.5, rx * 0.4))
        if not happy:
            for k in (0.3, 0.55, 0.8):
                q = K.lerp(P[0], P[2], k) + np.array([0, sag * 0.9])
                svg.line([q, q + np.array([(k - 0.5) * 8, 7])], 1.6, seed=sd(("lsh", k)),
                         taper=(1, 4))
        if crease:
            svg.fline(K.transform([[cx - rx * 0.9, cy - ry * 0.9], [cx, cy - ry * 1.5],
                                   [cx + rx * 0.9, cy - ry * 0.9]], rot=rot, about=(cx, cy)),
                      seed=sd("cr"))
        for b in range(bags):
            off = ry * (0.9 + 0.55 * b) + (-ry * 0.5 if happy else 0)
            wid = rx * (0.75 + 0.15 * b)
            svg.fline(K.transform([[cx - wid, cy + off - 2], [cx + 2 * inner, cy + off + ry * 0.35],
                                   [cx + wid, cy + off - 2]], rot=rot, about=(cx, cy)),
                      seed=sd(("bag", b)))
        return
    if disc:
        r = max(rx, ry) * 1.35
        W = K.ellipse(cx, cy - ry * 0.3, r, r * 1.08, n=30)
    else:
        W = _almond(cx, cy, rx, ry, rot=rot)
    F = svg.shape(W, pal["white"], seed=sd("w"), w=1.6, jitter=0.25, no_ink=True)
    cid = svg.clip(F)
    if disc:
        pr = 2.6 * lw
        pc = np.array([cx + look[0] * r * 0.2, cy - ry * 0.3 + look[1] * r * 0.2])
    else:
        pr = ry * 0.68 * pupil
        pc = np.array([cx + look[0] * rx * 0.5, cy + look[1] * ry * 0.35 + ry * 0.12])
    svg.poly(K.ellipse(pc[0], pc[1], pr, pr * 1.05, n=16), pal.get("pupil", K.INK), clip=cid)
    if not disc and pr > 4:
        svg.poly(K.ellipse(pc[0] - pr * 0.35, pc[1] - pr * 0.35, pr * 0.22, pr * 0.22, n=8),
                 pal["white"], clip=cid)
    top = W[np.argsort(W[:, 1])][: len(W) // 2]
    if not disc:
        # hooded upper lid covering `lid` of the eye, tilted
        ly = cy - ry + lid * 2 * ry
        a = math.radians(tilt) * inner
        P = []
        for xx in np.linspace(cx - rx * 1.3, cx + rx * 1.3, 9):
            yy = ly + (xx - cx) * math.tan(a) - ry * 0.25 * (1 - ((xx - cx) / (rx * 1.3)) ** 2)
            P.append([xx, yy])
        P = np.array(P)
        lidpoly = np.vstack([P, [[cx + rx * 1.4, cy - ry * 3], [cx - rx * 1.4, cy - ry * 3]]])
        svg.poly(lidpoly, pal["skin"], clip=cid)
        # thick lash line along the lid edge (clipped to the eye but overshooting outer corner)
        lashline = P[1:-1].copy()
        outer = -inner
        if outer > 0:
            lashline = np.vstack([lashline, lashline[-1] + [rx * 0.25, -ry * 0.15]])
        else:
            lashline = np.vstack([lashline[0] + [-rx * 0.25, -ry * 0.15], lashline])
        lid_mask = svg.clip(K.ellipse(cx, cy, rx * 1.5, ry * 1.6, n=20))
        svg.line(lashline, lash, seed=sd("lash"), taper=(rx * 0.3, rx * 0.5), clip=lid_mask)
        if squint > 0:
            svg.poly(np.vstack([[[cx - rx * 1.4, cy + ry * 3]], [[cx + rx * 1.4, cy + ry * 3]],
                                [[cx + rx * 1.4, cy + ry * (1 - squint * 1.6)]],
                                [[cx - rx * 1.4, cy + ry * (1 - squint * 1.6)]]]),
                     pal["skin"], clip=cid)
    else:
        svg.ink(K.outline(W, 2.6 * lw, seed=sd("dl")))
    # thin lower rim
    if lower and not disc:
        bot = W[(W[:, 1] > cy)]
        bot = bot[np.argsort(bot[:, 0])]
        if len(bot) > 2:
            svg.line(bot, 1.7, seed=sd("low"), taper=(rx * 0.4, rx * 0.4))
    if crease:
        k = 1.35 if not disc else 1.9
        svg.fline([[cx - rx * 0.95, cy - ry * k * 0.8], [cx + 3 * inner, cy - ry * k - 3],
                   [cx + rx * 0.95, cy - ry * k * 0.8]], seed=sd("cr"))
    for b in range(bags):
        off = ry * (1.25 + 0.6 * b) + (ry * 0.6 if disc else 0)
        wid = rx * (0.8 + 0.18 * b)
        svg.fline(K.transform([[cx - wid, cy + off - 3], [cx + inner * rx * 0.15, cy + off + ry * 0.35],
                               [cx + wid, cy + off - 4]], rot=rot, about=(cx, cy)),
                  seed=sd(("bag", b)), w=1.6)


def brow(svg, pts, *, seed, kind="thin", w=6.0, color=K.INK, barb=4.0):
    pts = np.asarray(pts, float)
    if kind == "thin":
        svg.line(pts, w, seed=seed, taper=(w * 1.5, w * 3), pressure=0.2)
        return
    # solid / bushy: build a lens-shaped shape around the centre line
    C = K.resample(K.cr(pts, step=1.0), 2.0)
    N = K.normals(C)
    t = np.linspace(0, 1, len(C))
    th = w * (0.45 + 0.75 * np.sin(np.pi * np.clip(t * 1.05, 0, 1)) ** 0.7)
    top = C + N * th[:, None] * 0.5
    bot = C - N * th[:, None] * 0.5
    shape = np.vstack([top, bot[::-1]])
    if kind == "bushy":
        shape = K.barbed(shape, seed=seed, barb=barb, spacing=6.0, frac=(0.0, 0.55))
    svg.shape(shape, color, seed=seed + 3, w=2.0, jitter=0.4, smooth=kind != "bushy")


def teeth_row(svg, edge, *, n, h, down=True, seed, gold=None, clip=None, w=1.5,
              col="#f3ecf4", gold_col="#e8ae3e", gold_hi="#ffdb7e"):
    """Teeth drawn one by one hanging from (down=True) or standing on `edge`."""
    E = K.resample(K.cr(np.asarray(edge, float), step=1.0), 1.0)
    s = K.arclen(E)
    L = s[-1]
    bounds = np.linspace(0, L, n + 1)
    rng = np.random.default_rng(seed)
    sg = 1 if down else -1
    glints = []
    for i in range(n):
        a, b = bounds[i] + 0.6, bounds[i + 1] - 0.6
        f = (i + 0.5) / n
        hh = h * (1 - 0.45 * abs(f - 0.5) * 2) * rng.uniform(0.88, 1.08)
        pa = np.array([np.interp(a, s, E[:, 0]), np.interp(a, s, E[:, 1])])
        pb = np.array([np.interp(b, s, E[:, 0]), np.interp(b, s, E[:, 1])])
        mid = (pa + pb) / 2
        wd = np.linalg.norm(pb - pa)
        tooth = np.array([pa - [0, sg * 3], pa + [wd * 0.04, sg * hh * 0.85],
                          mid + [0, sg * hh], pb + [-wd * 0.04, sg * hh * 0.85], pb - [0, sg * 3]])
        is_gold = gold is not None and i == gold
        F = K.fill_poly(tooth, seed=seed + i, jitter=0.15, step=1.0)
        svg.poly(F, gold_col if is_gold else col, clip=clip)
        svg.ink(K.outline(tooth, w * svg.lw, seed=seed + 50 + i, seg_len=400, taper=4),
                K.INK, 1.0, clip=clip)
        if is_gold:
            svg.poly(K.ellipse(mid[0] - wd * 0.15, mid[1] + sg * hh * 0.4, wd * 0.12, hh * 0.22, n=8),
                     gold_hi, clip=clip)
            glints.append(mid + [0, sg * hh * 0.45])
    return glints


def mouth(svg, kind, cx, cy, w, *, seed, pal, open_h=0.0, curve=0.0, corners=(0.0, 0.0),
          gold=None, upper_n=8, lower_n=7, tooth_h=None, gums=False, lip=True, tongue=True,
          skew=0.0, lw_line=3.4):
    """Mouths.  corners=(left_up, right_up) in units (positive = up).
    Returns a list of glint points (gold teeth)."""
    sd = lambda k: K.seed_of(seed, k)
    lc = np.array([cx - w / 2, cy - corners[0]])
    rc = np.array([cx + w / 2, cy - corners[1]])
    glints = []
    if kind in ("line", "smirk", "frown", "pursed"):
        mid = (lc + rc) / 2 + np.array([skew, curve])
        P = [lc, K.lerp(lc, mid, 0.5) + [0, curve * 0.3], mid, K.lerp(mid, rc, 0.5) + [0, curve * 0.3], rc]
        if kind == "pursed":
            P = [lc + [w * 0.2, 0], mid + [0, -2], rc - [w * 0.2, 0]]
        svg.line(P, lw_line, seed=sd("ml"), taper=(6, 6))
        if lip:
            lp = mid + np.array([0, 12 + abs(curve) * 0.3])
            svg.fline([lp - [w * 0.18, -1], lp + [0, 3], lp + [w * 0.18, 1]], seed=sd("lip"), w=1.8)
        for c, up in ((lc, corners[0]), (rc, corners[1])):
            d = -1 if c is lc else 1
            svg.fline([c + [d * 2, -3], c + [d * 7, 2 if up >= 0 else -4]], seed=sd(("cn", d)), w=1.6)
        return glints
    if kind == "o":
        O = K.ellipse(cx, cy + open_h * 0.4, w * 0.32, max(open_h * 0.55, 6), n=18)
        svg.shape(O, MOUTH_DARK, seed=sd("o"), w=lw_line * 0.8, jitter=0.2)
        svg.fline(K.arc(cx, cy + open_h * 0.4, w * 0.42, max(open_h * 0.7, 9), 20, 160, 10),
                  seed=sd("olip"))
        return glints
    # open mouths: upper edge from lc to rc, lower edge sagging by open_h
    th = tooth_h or max(8.0, w * 0.12)
    up_mid = (lc + rc) / 2 + np.array([skew, curve])
    if kind == "grin":
        upper = [lc, K.lerp(lc, up_mid, 0.5) + [0, curve * 0.2 + 2], up_mid,
                 K.lerp(up_mid, rc, 0.5) + [0, curve * 0.2 + 2], rc]
        lo_mid = up_mid + np.array([0, open_h])
        lower = [rc, K.lerp(rc, lo_mid, 0.55) + [w * 0.08, open_h * 0.1], lo_mid,
                 K.lerp(lc, lo_mid, 0.55) + [-w * 0.08, open_h * 0.1], lc]
    elif kind == "gape":
        upper = [lc, lc + [w * 0.18, -open_h * 0.22], up_mid + [0, -open_h * 0.18],
                 rc + [-w * 0.18, -open_h * 0.22], rc]
        lo_mid = up_mid + np.array([0, open_h])
        lower = [rc, rc + [-w * 0.04, open_h * 0.55], lo_mid, lc + [w * 0.04, open_h * 0.55], lc]
    elif kind == "snarl":
        upper = [lc, lc + [w * 0.15, -open_h * 0.15], up_mid + [0, -open_h * 0.1],
                 rc + [-w * 0.15, -open_h * 0.15], rc]
        lo_mid = up_mid + np.array([0, open_h * 0.9])
        lower = [rc, rc + [-w * 0.1, open_h * 0.75], lo_mid, lc + [w * 0.1, open_h * 0.75], lc]
    else:  # "open" — talking
        upper = [lc, K.lerp(lc, up_mid, 0.5) + [0, -open_h * 0.08], up_mid,
                 K.lerp(up_mid, rc, 0.5) + [0, -open_h * 0.08], rc]
        lo_mid = up_mid + np.array([0, open_h])
        lower = [rc, K.lerp(rc, lo_mid, 0.5) + [w * 0.06, open_h * 0.15], lo_mid,
                 K.lerp(lc, lo_mid, 0.5) + [-w * 0.06, open_h * 0.15], lc]
    U = K.cr(np.array(upper, float), step=1.0)
    Lw = K.cr(np.array(lower, float), step=1.0)
    hole = np.vstack([U, Lw[1:-1]])
    F = K.fill_poly(hole, seed=sd("h"), jitter=0.25, smooth=False, step=1.0)
    # lip rim: lower lip pad + upper lip band in skin shade
    if lip:
        lipP = np.vstack([Lw, (Lw[::-1] + np.array([0, 10 + open_h * 0.08]))])
        svg.poly(K.fill_poly(lipP, seed=sd("lp"), jitter=0.3, smooth=False), pal["skin_sh"])
        svg.fline(K.resample(Lw, 3)[2:-2] + np.array([0, 11 + open_h * 0.08]), seed=sd("lpl"), w=1.6)
    svg.poly(F, MOUTH_DARK)
    cid = svg.clip(F)
    if gums:
        G = np.vstack([U, (U[::-1] + np.array([0, th * 0.6]))])
        svg.poly(G, pal.get("gum", "#d9594a"), clip=cid)
    if tongue and kind != "snarl":
        ty = lo_mid[1] - open_h * 0.12
        T = K.ellipse(up_mid[0] + w * 0.08, ty + open_h * 0.05, w * 0.33, max(open_h * 0.32, 8), n=20)
        svg.poly(T, pal.get("tongue", "#d9594a"), clip=cid)
        svg.fline([[up_mid[0] + w * 0.08, ty - open_h * 0.15], [up_mid[0] + w * 0.09, ty + open_h * 0.12]],
                  seed=sd("tl"), clip=cid)
    # teeth: upper row hangs from the upper edge, lower row stands on the lower edge
    ue = U + np.array([0, (th * 0.55 if gums else 0)])
    glints += teeth_row(svg, ue[3:-3], n=upper_n, h=th, down=True, seed=sd("ut"), gold=gold,
                        clip=cid, col=pal.get("teeth", "#f3ecf4"))
    if kind in ("gape", "snarl", "grin") or open_h > th * 1.6:
        le = Lw[::-1][3:-3]
        teeth_row(svg, le, n=lower_n, h=th * (0.8 if kind != "snarl" else 0.95), down=False,
                  seed=sd("lt"), clip=cid, col=pal.get("teeth", "#f3ecf4"))
    svg.ink(K.outline(hole, lw_line * svg.lw, seed=sd("mo"), smooth=False, seg_len=220))
    # smile folds at corners
    if kind == "grin":
        for c, d in ((lc, -1), (rc, 1)):
            svg.line([c + [d * 3, 2], c + [d * 10, -6], c + [d * 12, -16]], 2.2, seed=sd(("sf", d)),
                     taper=(3, 6))
    return glints

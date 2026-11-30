"""Sets, each built in depth layers.  Layers are drawn in 'reference view'
coordinates (as seen from the set's reference camera); parallax p scales how
far each layer slides when the camera moves (sky ~0.1 ... front > 1).

Light is always two flat tones split by hard diagonal edges.
"""
from __future__ import annotations

import math

import numpy as np

from kit import ink as K
from . import palette as C
from .cast import half, S

LIGHT = {
    "night": dict(sky=C.NIGHT_SKY, lit=C.NIGHT_LIT, lit2=C.NIGHT_LIT2, sh=C.NIGHT_SH, sh2=C.NIGHT_SH2,
                  win=C.GOLD, win_off=C.COBALT_DK, roof_lit=C.COBALT_LT, roof_sh=C.NIGHT_SH2,
                  brick=C.RED_LT, brick_sh=C.NIGHT_SH, far=C.NIGHT_SH2, far_lit=C.COBALT_SH,
                  tower_lit=C.NIGHT_LIT, tower_sh=C.NIGHT_SH, cloud=C.COBALT_LT, cloud_sh=C.NIGHT_SH),
    "day": dict(sky=C.DAY_SKY, lit=C.DAY_LIT, lit2=C.DAY_LIT2, sh=C.DAY_SH, sh2=C.DAY_SH2,
                win=C.LILAC_LT, win_off=C.DAY_SH2, roof_lit=C.LILAC, roof_sh=C.DAY_SH,
                brick=C.SKIN, brick_sh=C.DAY_SH, far=C.DAY_SH, far_lit=C.LILAC_SH,
                tower_lit=C.DAY_LIT2, tower_sh=C.DAY_SH2, cloud=C.LILAC_LT, cloud_sh=C.LILAC),
}

SET_LW = 1.45   # sets are seen wider than characters: heavier pen


def _shp(svg, pts, fill, **kw):
    """Sets are architecture: hard corners unless asked otherwise."""
    kw.setdefault("smooth", False)
    return svg.shape(pts, fill, **kw)


# =====================================================================
#                              PARIS
# =====================================================================
def paris_sky(svg, light="night"):
    L = LIGHT[light]
    svg.poly(np.array([[-2400, -4600], [2400, -4600], [2400, 1800], [-2400, 1800]]), L["sky"])
    if light == "night":
        svg.radial(420, -2150, 520, C.MOON, 0.55, 0.0)
        svg.radial(420, -2150, 260, C.MOON, 0.5, 0.0)
        _shp(svg, K.ellipse(420, -2150, 130, 130, n=40), C.MOON, seed=S("sky", "moon"), w=3.0,
                  shades=[(np.array([[360, -2190], [400, -2210], [420, -2180], [380, -2160]]), C.LILAC, 0.9),
                          (np.array([[440, -2120], [480, -2110], [470, -2090], [436, -2100]]), C.LILAC, 0.9)])
        rng = np.random.default_rng(S("sky", "stars"))
        for _ in range(70):
            x, y = rng.uniform(-2300, 2300), rng.uniform(-4400, -800)
            if math.hypot(x - 420, y + 2150) < 420:
                continue
            svg.poly(K.sparkle(x, y, rng.uniform(5, 13), thin=0.2, rot=rng.uniform(0, 45)), C.LILAC_LT,
                     op=rng.uniform(0.5, 0.95))
    rng = np.random.default_rng(S("sky", "clouds", light))
    for k in range(7):
        cx, cy = rng.uniform(-2200, 2200), rng.uniform(-3800, -1200)
        if light == "night" and math.hypot(cx - 420, cy + 2150) < 600:
            cx += 1200
        pts = []
        n = 7
        for i in range(n):
            pts.append([cx - 300 + i * 100, cy - rng.uniform(30, 90) * math.sin(math.pi * i / (n - 1))])
        pts += [[cx + 320, cy + 20], [cx - 320, cy + 20]]
        _shp(svg, np.array(pts), L["cloud"], seed=S("cloud", k, light), w=4.0 * SET_LW, smooth=True,
                  shades=[(np.array([[cx - 400, cy - 10], [cx + 400, cy - 30], [cx + 400, cy + 60], [cx - 400, cy + 60]]),
                           L["cloud_sh"])], ink_op=0.85)


def _tower_outline():
    """Half-width profile of the tower (y, outer x, inner x)."""
    return [(200, 560, 300), (60, 470, 0), (-120, 400, 0), (-260, 352, 0), (-560, 260, 0), (-820, 200, 0),
            (-1200, 128, 0), (-1600, 80, 0), (-1900, 52, 0), (-2150, 30, 0)]


def tower(svg, light="night", cx=0.0, base=200.0, s=1.0, detail=1.0):
    """The Eiffel Tower.  Lit edge on the moon side (+x), cobalt shade on the other."""
    L = LIGHT[light]
    lw = svg.lw

    def P(x, y):
        return np.array([cx + x * s, base + (y - 200) * s])

    # legs + body as left/right halves split hard down the middle (two flat tones)
    prof = _tower_outline()
    outer_r = [P(o, y) for y, o, i in prof]
    outer_l = [P(-o, y) for y, o, i in prof]
    body = np.array(outer_r + [P(0, -2190)] + outer_l[::-1])
    F = _shp(svg, body, L["tower_sh"], seed=S("tower", "body", light), w=4.5, jitter=0.4, smooth=False,
                  shades=[(np.array([P(0, 260), P(700, 260), P(700, -2300), P(0, -2300)]), L["tower_lit"])])
    # arch between the legs (cut the sky back in)
    arch = [P(-300, 210)] + [P(300 * math.cos(t), 200 - 250 * math.sin(t)) for t in np.linspace(math.pi, 0, 16)] + [P(300, 210)]
    _shp(svg, np.array(arch), L["sky"], seed=S("tower", "arch", light), w=4.0, smooth=False)
    svg.radial(*P(0, 120), 160 * s, L["sky"], 0.0, 0.0)
    # platforms
    for (y0, hw, hh) in ((-270, 400, 44), (-830, 220, 34), (-1920, 64, 26)):
        plat = np.array([P(-hw, y0 - hh), P(hw, y0 - hh), P(hw * 1.02, y0), P(-hw * 1.02, y0)])
        _shp(svg, plat, L["tower_sh"], seed=S("tower", "plat", y0, light), w=4.0, smooth=False,
                  shades=[(np.array([P(0, y0 - 80), P(500, y0 - 80), P(500, y0 + 10), P(0, y0 + 10)]), L["tower_lit"])])
        # railing ticks
        for x in np.linspace(-hw, hw, int(hw / 18)):
            svg.ink(K.stroke([P(x, y0 - hh), P(x, y0 - hh - 16)], 1.6 * lw, seed=S("rail", y0, int(x)), taper=(1, 1)))
    # lattice: X bracing inside each section
    def lattice(y_top, y_bot, side):
        rows = max(2, int(abs(y_bot - y_top) / (90 * detail)))
        ys = np.linspace(y_bot, y_top, rows + 1)
        out = []
        for a, b in zip(ys[:-1], ys[1:]):
            def ox(y):
                for (y1, o1, _), (y2, o2, _) in zip(prof[:-1], prof[1:]):
                    if y2 <= y <= y1:
                        return o1 + (o2 - o1) * (y - y1) / (y2 - y1)
                return 30
            xa, xb = ox(a), ox(b)
            ia, ib = xa * 0.45, xb * 0.45
            if y_bot > -270:
                ia, ib = xa * 0.62, xb * 0.62
            pa_o, pb_o = P(side * xa, a), P(side * xb, b)
            pa_i, pb_i = P(side * ia, a), P(side * ib, b)
            out.append(K.stroke([pa_o, pb_i], 1.9 * lw, seed=S("lat", a, side, light), taper=(2, 2), wobble=0.3))
            out.append(K.stroke([pa_i, pb_o], 1.9 * lw, seed=S("lat2", a, side, light), taper=(2, 2), wobble=0.3))
            out.append(K.stroke([pa_i, pb_i], 2.2 * lw, seed=S("latv", a, side, light), taper=(2, 2), wobble=0.3))
        return out
    for side in (-1, 1):
        strokes = lattice(-270, 200, side) + lattice(-830, -300, side) + lattice(-1900, -860, side)
        svg.ink(strokes, K.INK, 0.85)
    # centre split line + spire
    svg.line([P(0, -830), P(0, -2190)], 2.4, seed=S("tower", "mid", light), taper=(4, 4))
    _shp(svg, np.array([P(-8, -2190), P(8, -2190), P(4, -2330), P(-4, -2330)]), L["tower_sh"],
              seed=S("tower", "ant", light), w=2.6)
    _shp(svg, K.ellipse(*P(0, -2220), 34 * s, 40 * s, n=14), L["tower_lit"], seed=S("tower", "cup", light), w=3.0)
    if light == "night":
        _shp(svg, K.ellipse(*P(0, -2222), 14 * s, 14 * s, n=10), C.GOLD, seed=S("tower", "beacon"), w=2.0)


def paris_far(svg, light="night"):
    L = LIGHT[light]
    tower(svg, light, cx=140, base=340, s=1.0)
    # distant rooftops with lit windows
    rng = np.random.default_rng(S("farroofs", light))
    x = -2400
    while x < 2400:
        w = rng.uniform(160, 320)
        h = rng.uniform(140, 300)
        y0 = -60
        roof = np.array([[x, y0 + 500], [x, y0 - h * 0.6], [x + w * 0.15, y0 - h], [x + w * 0.85, y0 - h],
                         [x + w, y0 - h * 0.6], [x + w, y0 + 500]])
        _shp(svg, roof, L["far"], seed=S("fr", int(x), light), w=3.2 * SET_LW, ink_op=0.7,
                  shades=[(half([x + w * 0.5, y0 - h], [x + w * 0.9, y0 + 500], 1), L["far_lit"], 0.0)])
        for k in range(int(w / 60)):
            if rng.uniform() < 0.45:
                wx = x + 25 + k * 60
                wy = y0 - h * 0.45 + rng.uniform(0, 80)
                svg.poly(np.array([[wx, wy], [wx + 22, wy], [wx + 22, wy + 32], [wx, wy + 32]]),
                         L["win"] if rng.uniform() < 0.7 else L["win_off"])
        if rng.uniform() < 0.5:
            cxx = x + rng.uniform(30, w - 30)
            _shp(svg, np.array([[cxx - 18, y0 - h + 10], [cxx - 18, y0 - h - 60], [cxx + 18, y0 - h - 60],
                                [cxx + 18, y0 - h + 10]]), L["far"], seed=S("frc", int(x), light), w=2.6 * SET_LW,
                      ink_op=0.7)
        x += w + rng.uniform(-20, 30)


def _mansard(svg, x, w, top, L, k, light, windows=True):
    """One building across the street: stone facade + zinc mansard + chimneys."""
    lw = svg.lw
    face_top = top
    roof_top = top - 230
    facade = np.array([[x, 900], [x, face_top], [x + w, face_top], [x + w, 900]])
    _shp(svg, facade, L["lit2"], seed=S("fac", k, light), w=3.6 * SET_LW,
              shades=[(half([x + w * 0.62, face_top - 10], [x + w * 0.9, 900], 1), L["sh"])])
    # masonry courses on the facade (broken lines)
    lines, chips = K.masonry(x + 6, face_top + 20, x + w - 6, 900, course=58, block=(80, 150), seed=S("mas", k, light),
                             w=1.6 * lw, broken=0.35)
    svg.fine(lines)
    # windows with shutters
    for j in range(max(1, int(w / 140))):
        wx = x + 40 + j * 140
        for row, wy in enumerate((face_top + 80, face_top + 330)):
            lit = (S("win", k, j, row, light) % 3) != 0
            win = np.array([[wx, wy], [wx + 70, wy], [wx + 70, wy + 150], [wx, wy + 150]])
            _shp(svg, win, L["win"] if lit else L["win_off"], seed=S("w", k, j, row, light), w=3.2 * SET_LW,
                      shades=[(np.array([[wx, wy], [wx + 70, wy], [wx + 70, wy + 30], [wx, wy + 60]]), L["sh2"], 0.6)])
            svg.line([[wx + 35, wy], [wx + 35, wy + 150]], 2.2, seed=S("wm", k, j, row, light), taper=(2, 2))
            svg.line([[wx, wy + 75], [wx + 70, wy + 75]], 2.2, seed=S("wm2", k, j, row, light), taper=(2, 2))
            for sx in (-26, 74):
                sh = np.array([[wx + sx, wy - 4], [wx + sx + 22, wy - 4], [wx + sx + 22, wy + 154], [wx + sx, wy + 154]])
                _shp(svg, sh, L["roof_sh"], seed=S("sh", k, j, row, sx, light), w=2.8 * SET_LW)
            # balcony rail
            svg.line([[wx - 30, wy + 160], [wx + 100, wy + 160]], 4.0, seed=S("bal", k, j, row, light), taper=(3, 3))
            for bx in np.linspace(wx - 24, wx + 94, 9):
                svg.line([[bx, wy + 160], [bx, wy + 200]], 2.0, seed=S("bal2", k, j, row, int(bx), light), taper=(1, 1))
    # mansard roof (zinc), with dormers
    roof = np.array([[x - 20, face_top + 6], [x + 30, roof_top], [x + w - 30, roof_top], [x + w + 20, face_top + 6]])
    _shp(svg, roof, L["roof_lit"], seed=S("roof", k, light), w=3.8 * SET_LW,
              shades=[(half([x + w * 0.55, roof_top], [x + w * 0.75, face_top + 10], 1), L["roof_sh"])])
    for j in range(max(1, int(w / 170))):
        dx = x + 60 + j * 170
        dorm = np.array([[dx, face_top - 10], [dx, roof_top + 70], [dx + 40, roof_top + 30], [dx + 80, roof_top + 70],
                         [dx + 80, face_top - 10]])
        _shp(svg, dorm, L["lit"], seed=S("dorm", k, j, light), w=3.0 * SET_LW,
                  shades=[(half([dx + 40, roof_top], [dx + 50, face_top], 1), L["sh"])])
        glass = np.array([[dx + 18, face_top - 26], [dx + 18, roof_top + 86], [dx + 62, roof_top + 86], [dx + 62, face_top - 26]])
        on = (S("dg", k, j, light) % 2) == 0
        _shp(svg, glass, L["win"] if on else L["win_off"], seed=S("dgl", k, j, light), w=2.4 * SET_LW)
    # zinc seams
    for sx in np.linspace(x + 20, x + w - 20, int(w / 40)):
        svg.fline([[sx, roof_top + 10], [sx + (sx - (x + w / 2)) * 0.06, face_top]], seed=S("zinc", k, int(sx), light),
                  w=1.4)
    # chimney stack with pots
    cxs = [x + w * 0.25, x + w * 0.72] if w > 360 else [x + w * 0.5]
    chims = []
    for j, cxx in enumerate(cxs):
        ch = np.array([[cxx - 46, roof_top + 40], [cxx - 46, roof_top - 150], [cxx + 46, roof_top - 150],
                       [cxx + 46, roof_top + 40]])
        _shp(svg, ch, L["brick"], seed=S("ch", k, j, light), w=3.4 * SET_LW,
                  shades=[(half([cxx + 6, roof_top - 160], [cxx + 14, roof_top + 50], 1), L["brick_sh"])])
        ls, _ = K.masonry(cxx - 44, roof_top - 146, cxx + 44, roof_top + 36, course=24, block=(30, 46),
                          seed=S("chm", k, j, light), w=1.4 * lw, broken=0.2)
        svg.fine(ls)
        for pi, px in enumerate((cxx - 24, cxx + 2, cxx + 26)):
            pot = np.array([[px - 10, roof_top - 150], [px - 8, roof_top - 196], [px + 8, roof_top - 196],
                            [px + 10, roof_top - 150]])
            _shp(svg, pot, C.RED if light == "night" else C.RED_LT, seed=S("pot", k, j, pi, light), w=2.4 * SET_LW,
                      shades=[(half([px + 2, roof_top - 200], [px + 2, roof_top - 140], 1), C.RED_SH)])
        chims.append((cxx, roof_top - 196))
    return chims


def paris_mid(svg, light="night"):
    L = LIGHT[light]
    rng = np.random.default_rng(S("midroofs"))
    x = -1900
    k = 0
    chims = []
    while x < 1900:
        w = rng.uniform(330, 520)
        top = rng.uniform(-420, -300)
        chims += _mansard(svg, x, w, top, L, k, light)
        x += w + rng.uniform(0, 20)
        k += 1
    return {"chimneys": chims}


def paris_near(svg, light="night"):
    """The rooftop terrace the characters stand on: floor + stone balustrade."""
    L = LIGHT[light]
    lw = svg.lw
    floor = np.array([[-2000, -40], [2000, -40], [2000, 1400], [-2000, 1400]])
    _shp(svg, floor, L["lit"], seed=S("terr", light), w=4.0 * SET_LW,
              shades=[(np.array([[-2000, 250], [-400, 120], [800, 1400], [-2000, 1400]]), L["sh"]),
                      (np.array([[1100, -40], [2000, -40], [2000, 1400], [1600, 1400]]), L["sh"])])
    # flagstones
    lines, chips = K.masonry(-1990, -30, 1990, 1390, course=110, block=(160, 260), seed=S("flag", light), w=2.0 * lw,
                             broken=0.3)
    svg.fine(lines)
    svg.polys(chips, L["sh2"], 0.8)
    for k in range(5):
        svg.ink(K.cracks([-1500 + k * 700, 300 + (k % 2) * 400], 30 + k * 40, 160, seed=S("crk", k, light),
                         w=2.2 * lw, branches=2, depth=2), K.FINE, 0.8)
    # balustrade: rail, balusters, plinth
    top, bot = -330, -40
    rail = np.array([[-2000, top - 40], [2000, top - 40], [2000, top + 10], [-2000, top + 10]])
    plinth = np.array([[-2000, bot - 40], [2000, bot - 40], [2000, bot], [-2000, bot]])
    for xx in np.arange(-1980, 2000, 70):
        bal = np.array([[xx - 16, top + 10], [xx + 16, top + 10], [xx + 26, (top + bot) / 2 - 30], [xx + 14, (top + bot) / 2],
                        [xx + 28, bot - 50], [xx + 18, bot - 40], [xx - 18, bot - 40], [xx - 28, bot - 50],
                        [xx - 14, (top + bot) / 2], [xx - 26, (top + bot) / 2 - 30]])
        _shp(svg, bal, L["lit2"], seed=S("bal", int(xx), light), w=3.0 * SET_LW,
                  shades=[(half([xx + 4, top], [xx + 8, bot], 1), L["sh"])])
    _shp(svg, plinth, L["lit2"], seed=S("plinth", light), w=3.6 * SET_LW,
              shades=[(np.array([[-2000, bot - 14], [2000, bot - 14], [2000, bot], [-2000, bot]]), L["sh"])])
    _shp(svg, rail, L["lit2"], seed=S("rail", light), w=3.8 * SET_LW,
              shades=[(np.array([[-2000, top - 6], [2000, top - 6], [2000, top + 10], [-2000, top + 10]]), L["sh"])])
    svg.fine(K.masonry(-1990, top - 36, 1990, top + 6, course=60, block=(300, 520), seed=S("railm", light),
                       w=1.6 * lw, broken=0.3)[0])


def paris_front(svg, light="night"):
    """Gas lamp on a cast-iron post (in front of the actors)."""
    L = LIGHT[light]
    x = -760
    post = np.array([[x - 22, 1400], [x - 16, -1100], [x + 16, -1100], [x + 22, 1400]])
    _shp(svg, post, C.NOIR, seed=S("lamp", "post", light), w=3.6 * SET_LW,
              shades=[(np.array([[x - 12, 1400], [x - 8, -1100], [x - 2, -1100], [x - 4, 1400]]), C.NOIR_LT)])
    for yy in (-300, 600):
        _shp(svg, np.array([[x - 40, yy], [x + 40, yy], [x + 30, yy + 60], [x - 30, yy + 60]]), C.NOIR,
                  seed=S("lamp", "collar", yy, light), w=3.0 * SET_LW)
    head = np.array([[x - 70, -1100], [x - 90, -1300], [x, -1360], [x + 90, -1300], [x + 70, -1100]])
    if light == "night":
        svg.radial(x, -1220, 260, C.GOLD_LT, 0.45, 0.0)
    _shp(svg, head, C.GOLD_LT if light == "night" else C.LILAC, seed=S("lamp", "glass", light), w=3.6 * SET_LW,
              shades=[(half([x, -1360], [x + 20, -1100], 1), C.GOLD if light == "night" else C.LILAC_SH)])
    for xx in (x - 45, x, x + 45):
        svg.line([[xx, -1110], [xx * 0.98 + x * 0.02, -1320]], 2.6, seed=S("lamp", "bar", int(xx), light), taper=(2, 2))
    cap = np.array([[x - 110, -1290], [x, -1420], [x + 110, -1290]])
    _shp(svg, cap, C.NOIR, seed=S("lamp", "cap", light), w=3.6 * SET_LW)
    _shp(svg, np.array([[x - 50, -1100], [x + 50, -1100], [x + 30, -1060], [x - 30, -1060]]), C.NOIR,
              seed=S("lamp", "base", light), w=3.0 * SET_LW)
    return {"glint": (x + 30, -1230), "glow": (x, -1220)}


# =====================================================================
#                              SALON
# =====================================================================
def salon_wall(svg, _=None):
    lw = svg.lw
    W0, W1, T0, B0 = -1700, 1700, -2700, -330
    wall = np.array([[W0, T0], [W1, T0], [W1, B0], [W0, B0]])
    F = _shp(svg, wall, C.COBALT, seed=S("sal", "wall"), w=3.0, no_ink=True)
    cid = svg.clip(F)
    rng = np.random.default_rng(S("sal", "scroll"))
    for yy in np.arange(T0 + 120, B0, 170):
        for xx in np.arange(W0 + 60, W1, 190):
            ox = 95 if int((yy - T0) / 170) % 2 else 0
            for el in K.scroll_motif(xx + ox, yy, 90, seed=int(rng.integers(1e9)), w=2.6 * lw, flip=bool(int(xx) % 2)):
                if isinstance(el, tuple):
                    svg.poly(el[1], C.COBALT_LT, clip=cid)
                else:
                    svg.poly(el, C.COBALT_LT, clip=cid)
    # cool shadow side + crown molding
    svg.poly(np.array([[W0, T0], [-900, T0], [-1300, B0], [W0, B0]]), C.COBALT_SH, op=0.85, clip=cid)
    cm = np.array([[W0, T0], [W1, T0], [W1, T0 + 90], [W0, T0 + 90]])
    _shp(svg, cm, C.LILAC_SH, seed=S("sal", "crown"), w=4.0 * SET_LW,
              shades=[(np.array([[W0, T0 + 60], [W1, T0 + 60], [W1, T0 + 90], [W0, T0 + 90]]), C.COBALT_SH)])
    for xx in np.arange(W0 + 20, W1, 46):
        svg.ink(K.stroke([[xx, T0 + 14], [xx, T0 + 54]], 2.0 * lw, seed=S("dentil", int(xx)), taper=(1, 1)))
    # wainscot panels
    wc = np.array([[W0, B0 - 380], [W1, B0 - 380], [W1, B0 + 10], [W0, B0 + 10]])
    _shp(svg, wc, C.LILAC_SH, seed=S("sal", "wain"), w=4.0 * SET_LW,
              shades=[(np.array([[W0, B0 - 380], [-1000, B0 - 380], [-1200, B0 + 10], [W0, B0 + 10]]), C.COBALT_SH)])
    for xx in np.arange(W0 + 60, W1 - 200, 300):
        pn = np.array([[xx, B0 - 330], [xx + 240, B0 - 330], [xx + 240, B0 - 40], [xx, B0 - 40]])
        svg.ink(K.outline(pn, 2.6 * lw * SET_LW, seed=S("pan", int(xx)), smooth=False))
        svg.fline([[xx + 16, B0 - 314], [xx + 224, B0 - 314]], seed=S("pan2", int(xx)))
    # gilt-framed painting (a sunset over a harbour, simplified)
    px0, py0, px1, py1 = -1250, -2150, -620, -1500
    fr = np.array([[px0 - 50, py0 - 50], [px1 + 50, py0 - 50], [px1 + 50, py1 + 50], [px0 - 50, py1 + 50]])
    _shp(svg, fr, C.GOLD, seed=S("sal", "frame"), w=4.0 * SET_LW,
              shades=[(half([px0, py1 + 50], [px1 + 50, py0 - 50], -1), C.GOLD_SH)])
    can = np.array([[px0, py0], [px1, py0], [px1, py1], [px0, py1]])
    _shp(svg, can, C.LILAC_SH, seed=S("sal", "canvas"), w=3.0 * SET_LW,
              shades=[(np.array([[px0, py0 + 380], [px1, py0 + 330], [px1, py1], [px0, py1]]), C.COBALT_SH),
                      (K.ellipse(px0 + 400, py0 + 330, 70, 70, n=20), C.GOLD)])
    svg.line([[px0 + 80, py0 + 470], [px0 + 300, py0 + 420], [px0 + 560, py0 + 470]], 3.0, seed=S("sal", "boat"), taper=(4, 4))
    # tall window with red velvet curtains: outside is a pale morning sky + the tower
    wx0, wx1, wy0, wy1 = 330, 900, -2250, -560
    sky = np.array([[wx0, wy0], [wx1, wy0], [wx1, wy1], [wx0, wy1]])
    _shp(svg, sky, C.DAY_SKY, seed=S("sal", "winsky"), w=4.2 * SET_LW,
              shades=[(np.array([[wx0, wy1 - 300], [wx1, wy1 - 360], [wx1, wy1], [wx0, wy1]]), C.LILAC)])
    sv = svg.clip(K.fill_poly(sky, seed=1, jitter=0))
    svg.begin(clip=sv)
    tower(svg, "day", cx=650, base=wy1 + 60, s=0.62, detail=1.6)
    svg.end()
    for xx in (wx0 + 190, wx0 + 380):
        _shp(svg, np.array([[xx - 10, wy0], [xx + 10, wy0], [xx + 10, wy1], [xx - 10, wy1]]), C.LILAC,
                  seed=S("sal", "mull", xx), w=2.8 * SET_LW)
    for yy in (wy0 + 420, wy0 + 900, wy0 + 1300):
        _shp(svg, np.array([[wx0, yy - 9], [wx1, yy - 9], [wx1, yy + 9], [wx0, yy + 9]]), C.LILAC,
                  seed=S("sal", "tran", yy), w=2.8 * SET_LW)
    for side, (a, b) in (("L", (wx0 - 170, wx0 + 60)), ("R", (wx1 - 60, wx1 + 170))):
        cur = np.array([[a, wy0 - 120], [b, wy0 - 120], [b + (30 if side == "L" else -30), wy0 + 900],
                        [b - (40 if side == "L" else -40), wy1 + 220], [a, wy1 + 230]])
        Fc = _shp(svg, cur, C.RED, seed=S("sal", "cur", side), w=4.0 * SET_LW,
                       shades=[(half([a + 40, wy0], [a + 70, wy1], 1 if side == "L" else -1), C.RED_SH)])
        cc = svg.clip(Fc)
        for k in range(4):
            xx = a + (b - a) * (0.2 + 0.2 * k)
            svg.ink(K.stroke([[xx, wy0 - 100], [xx + 10, wy0 + 600], [xx - 6, wy1 + 200]], 2.4 * lw,
                             seed=S("fold", side, k), taper=(30, 30)), K.INK, 0.8, clip=cc)
        _shp(svg, K.ellipse((a + b) / 2, wy0 + 900, 40, 30, n=14), C.GOLD, seed=S("sal", "tie", side), w=2.8 * SET_LW)
        _shp(svg, np.array([[(a + b) / 2 - 16, wy0 + 920], [(a + b) / 2 + 16, wy0 + 920], [(a + b) / 2 + 24, wy0 + 1010],
                            [(a + b) / 2 - 24, wy0 + 1010]]), C.GOLD_SH, seed=S("sal", "tassel", side), w=2.4 * SET_LW)
    val = np.array([[wx0 - 200, wy0 - 160], [wx1 + 200, wy0 - 160], [wx1 + 200, wy0 - 40],
                    [(wx0 + wx1) / 2, wy0 + 10], [wx0 - 200, wy0 - 40]])
    _shp(svg, val, C.RED_SH, seed=S("sal", "valance"), w=4.0 * SET_LW)
    svg.ink(K.fur_edge([[wx0 - 200, wy0 - 40], [(wx0 + wx1) / 2, wy0 + 10], [wx1 + 200, wy0 - 40]],
                       seed=S("sal", "fringe"), length=26, spacing=12, w=2.4 * lw, outward=1, spread=8), C.GOLD_SH)


def salon_floor(svg, _=None):
    """Marble checker floor in perspective + the warm patch from the window."""
    lw = svg.lw
    y0, y1 = -340, 1400
    vx, vy = 200, -1700         # vanishing point
    floor = np.array([[-2400, y0], [2400, y0], [2400, y1], [-2400, y1]])
    F = _shp(svg, floor, C.LILAC_SH, seed=S("sal", "floor"), w=3.0, no_ink=True)
    cid = svg.clip(F)
    rows = [y0]
    y = y0
    step = 60
    while y < y1:
        y += step
        step *= 1.32
        rows.append(y)
    for i in range(len(rows) - 1):
        ya, yb = rows[i], rows[i + 1]
        for j in range(-16, 17):
            xa0 = vx + (j * 220 - vx) * (ya - vy) / (y0 + 600 - vy)
            xa1 = vx + ((j + 1) * 220 - vx) * (ya - vy) / (y0 + 600 - vy)
            xb0 = vx + (j * 220 - vx) * (yb - vy) / (y0 + 600 - vy)
            xb1 = vx + ((j + 1) * 220 - vx) * (yb - vy) / (y0 + 600 - vy)
            if (i + j) % 2 == 0:
                svg.poly(np.array([[xa0, ya], [xa1, ya], [xb1, yb], [xb0, yb]]), C.COBALT_SH, clip=cid)
    for j in range(-16, 18):
        xa = vx + (j * 220 - vx) * (y0 - vy) / (y0 + 600 - vy)
        xb = vx + (j * 220 - vx) * (y1 - vy) / (y0 + 600 - vy)
        svg.ink(K.stroke([[xa, y0], [xb, y1]], 1.8 * lw, seed=S("fl", j), taper=(2, 2)), K.INK, 0.5, clip=cid)
    for ya in rows:
        svg.ink(K.stroke([[-2400, ya], [2400, ya]], 1.8 * lw, seed=S("fr", int(ya)), taper=(2, 2)), K.INK, 0.5, clip=cid)
    # warm patch from the window (flat, hard-edged)
    patch = np.array([[-300, y0 + 40], [700, y0 + 40], [300, y1], [-1200, y1]])
    svg.poly(patch, C.GOLD_LT, op=0.42, clip=cid)
    svg.ink(K.stroke([[-2400, y0], [2400, y0]], 5.0 * lw, seed=S("sal", "skirting"), taper=(4, 4)))


def salon_shaft(svg, _=None):
    """The beam itself (translucent flat) + the chandelier."""
    beam = np.array([[330, -2250], [900, -2250], [700, -300], [-300, -300]])
    svg.poly(beam, C.GOLD_LT, op=0.16)
    svg.poly(np.array([[480, -2250], [700, -2250], [300, -300], [80, -300]]), C.GOLD_LT, op=0.1)
    # chandelier
    x, y = -420, -2000
    svg.line([[x, -2800], [x, y - 120]], 4.0, seed=S("ch", "chain"), taper=(2, 2))
    body = np.array([[x - 40, y - 140], [x + 40, y - 140], [x + 70, y - 40], [x, y + 40], [x - 70, y - 40]])
    _shp(svg, body, C.GOLD, seed=S("ch", "body"), w=4.0 * SET_LW, shades=[(half([x, y - 140], [x + 20, y + 40], 1), C.GOLD_SH)])
    arms = []
    for k in range(-3, 4):
        ax = x + k * 85
        arms.append(K.stroke([[x, y - 30], [x + k * 40, y + 10], [ax, y - 10], [ax, y - 60]], 3.4, seed=S("ch", "arm", k),
                             taper=(2, 2)))
        _shp(svg, np.array([[ax - 12, y - 60], [ax + 12, y - 60], [ax + 10, y - 110], [ax - 10, y - 110]]), C.LILAC_LT,
                  seed=S("ch", "candle", k), w=2.4 * SET_LW)
        _shp(svg, np.array([[ax - 6, y - 110], [ax, y - 140], [ax + 6, y - 110]]), C.GOLD_LT, seed=S("ch", "flame", k), w=1.6)
        for d in (0, 1):
            cy = y + 40 + d * 60
            _shp(svg, np.array([[ax - 8, cy - 20], [ax + 8, cy - 20], [ax, cy + 22]]), C.LILAC_LT,
                      seed=S("ch", "drop", k, d), w=1.8 * SET_LW)
    svg.ink(arms)
    return {"glint": (x + 30, y - 20)}


def salon_table(svg, _=None):
    """Mahogany table (front view) — drawn in front of the seated dealers."""
    lw = svg.lw
    x0, x1 = -260, 1600
    top = np.array([[x0 - 40, -170], [x1 + 40, -170], [x1 + 60, -120], [x0 - 60, -120]])
    _shp(svg, top, C.RED, seed=S("tab", "top"), w=4.0 * SET_LW,
              shades=[(np.array([[x0 - 70, -140], [x1 + 70, -140], [x1 + 70, -110], [x0 - 70, -110]]), C.RED_SH)])
    front = np.array([[x0 - 50, -120], [x1 + 50, -120], [x1 + 50, 60], [x0 - 50, 60]])
    Ff = _shp(svg, front, C.RED_SH, seed=S("tab", "front"), w=4.0 * SET_LW,
                   shades=[(np.array([[300, -120], [x1 + 60, -120], [x1 + 60, 60], [0, 60]]), C.GOLD_SH, 0.28)])
    cf = svg.clip(Ff)
    seams, grain = K.wood(x0 - 50, -120, x1 + 50, 60, plank=60, seed=S("tab", "wood"), w=2.0 * lw)
    svg.ink(seams, K.INK, 0.6, clip=cf)
    svg.ink(grain, K.FINE, 0.55, clip=cf)
    for xx in (x0 - 10, x1 + 10):
        leg = np.array([[xx - 34, 60], [xx + 34, 60], [xx + 22, 500], [xx - 22, 500]])
        _shp(svg, leg, C.RED_SH, seed=S("tab", "leg", xx), w=3.6 * SET_LW)
        _shp(svg, K.ellipse(xx, 500, 34, 14, n=12), C.GOLD, seed=S("tab", "foot", xx), w=2.4 * SET_LW)
    # papers, inkwell, ashtray on the table top
    for k, (px, pr) in enumerate(((60, -6), (420, 4), (900, -3), (1250, 6))):
        pap = np.array([[px - 70, -150], [px + 70, -152], [px + 76, -126], [px - 78, -124]])
        _shp(svg, K.transform(pap, rot=pr, about=(px, -138)), C.LILAC_LT, seed=S("tab", "pap", k), w=2.4 * SET_LW)
    _shp(svg, np.array([[640, -200], [700, -200], [710, -140], [630, -140]]), C.NOIR, seed=S("tab", "ink"), w=2.6 * SET_LW)
    _shp(svg, np.array([[660, -230], [672, -290], [680, -290], [668, -228]]), C.LILAC_LT, seed=S("tab", "quill"), w=2.0)
    _shp(svg, K.ellipse(1080, -158, 60, 16, n=16), C.GOLD, seed=S("tab", "ash"), w=2.6 * SET_LW)
    return {"smoke": [(1080, -190), (420, -200)]}


# =====================================================================
#                              TRAIN
# =====================================================================
def train_outside(svg, _=None):
    """Night landscape strip (tiles horizontally; scrolled by the engine)."""
    L = LIGHT["night"]
    svg.poly(np.array([[-1500, -2200], [1500, -2200], [1500, 400], [-1500, 400]]), L["sky"])
    svg.radial(2200, -1500, 300, C.MOON, 0.5, 0.0)
    _shp(svg, K.ellipse(2200, -1500, 70, 70, n=30), C.MOON, seed=S("tr", "moon"), w=2.6)
    rng = np.random.default_rng(S("tr", "hills"))
    for layer, (base, amp, col) in enumerate(((-700, 220, C.COBALT_SH), (-560, 140, C.NIGHT_SH2))):
        xs = np.linspace(-1500, 1500, 13)
        ys = base - amp * (0.5 + 0.5 * np.sin(xs / 3000 * 2 * np.pi * (2 + layer) + layer))
        pts = np.vstack([[[-1500, 400]], np.column_stack([xs, ys]), [[1500, 400]]])
        _shp(svg, pts, col, seed=S("tr", "hill", layer), w=3.2, ink_op=0.7, smooth=True)
    for k in range(14):
        x = rng.uniform(-1500, 1500)
        svg.poly(np.array([[x, -560], [x + 10, -600], [x + 20, -560]]), C.NIGHT_SH2)
        if rng.uniform() < 0.5:
            svg.poly(np.array([[x + 30, -600], [x + 44, -600], [x + 44, -585], [x + 30, -585]]), C.GOLD)


def train_wall(svg, _=None):
    lw = svg.lw
    wx0, wx1, wy0, wy1 = -520, 520, -1500, -620
    outer = np.array([[-1400, -2300], [1400, -2300], [1400, 900], [-1400, 900]])
    win = K.fill_poly(np.array([[wx0, wy0 + 60], [wx0 + 60, wy0], [wx1 - 60, wy0], [wx1, wy0 + 60], [wx1, wy1 - 60],
                                [wx1 - 60, wy1], [wx0 + 60, wy1], [wx0, wy1 - 60]]), seed=1, jitter=0.4)
    O = K.fill_poly(outer, seed=2, jitter=0)
    svg.raw(f'<path d="{K.path_d(O)}{K.path_d(win[::-1])}" fill="{C.RED_SH}" fill-rule="evenodd"/>')
    svg._bounds(O)
    wall_clip = svg.clip([O, win[::-1]])
    seams, grain = K.wood(-1400, -2300, 1400, 900, plank=130, seed=S("tr", "wood"), w=2.2 * lw, vertical=True)
    svg.ink(seams, K.INK, 0.7, clip=wall_clip)
    svg.ink(grain, K.FINE, 0.6, clip=wall_clip)
    # cool shadow + warm lamp patch (two flat tones, hard edges)
    svg.poly(np.array([[-1400, -2300], [-700, -2300], [-1000, 900], [-1400, 900]]), C.COBALT_DK, op=0.45, clip=wall_clip)
    svg.poly(np.array([[560, -1900], [1400, -1900], [1400, 0], [700, 200]]), C.GOLD, op=0.28, clip=wall_clip)
    # brass window frame
    svg.ink(K.outline(win, 16 * lw, seed=S("tr", "frame")), C.GOLD_SH)
    svg.ink(K.outline(win, 4.2 * lw, seed=S("tr", "frame2")))
    # luggage rack
    for yy in (-1900, -1780):
        _shp(svg, np.array([[-1100, yy - 10], [1100, yy - 10], [1100, yy + 10], [-1100, yy + 10]]), C.GOLD,
                  seed=S("tr", "rack", yy), w=3.0 * SET_LW, shades=[(np.array([[-1100, yy], [1100, yy], [1100, yy + 12],
                                                                              [-1100, yy + 12]]), C.GOLD_SH)])
    net = np.array([[-1100, -1890], [1100, -1890], [1100, -1790], [-1100, -1790]])
    svg.ink(K.dash_rows(-1100, -1890, 1100, -1790, spacing=16, dash=10, gap=8, angle=30, w=1.6 * lw, seed=S("tr", "net")),
            K.INK, 0.5, clip=svg.clip(net))
    # sconce lamp
    lx, ly = 760, -1250
    svg.radial(lx, ly, 280, C.GOLD_LT, 0.5, 0.0)
    _shp(svg, np.array([[lx - 40, ly + 60], [lx + 40, ly + 60], [lx + 60, ly - 60], [lx, ly - 110], [lx - 60, ly - 60]]),
              C.GOLD_LT, seed=S("tr", "lampglass"), w=3.4 * SET_LW, shades=[(half([lx, ly - 110], [lx + 10, ly + 60], 1), C.GOLD)])
    _shp(svg, np.array([[lx - 50, ly + 60], [lx + 50, ly + 60], [lx + 20, ly + 120], [lx - 20, ly + 120]]), C.GOLD_SH,
              seed=S("tr", "lampbase"), w=3.0 * SET_LW)
    # plaque PARIS — WIEN
    px, py = 0, -470
    plq = np.array([[px - 260, py - 50], [px + 260, py - 50], [px + 260, py + 50], [px - 260, py + 50]])
    _shp(svg, plq, C.GOLD, seed=S("tr", "plaque"), w=3.6 * SET_LW,
              shades=[(np.array([[px - 260, py + 20], [px + 260, py + 10], [px + 260, py + 50], [px - 260, py + 50]]), C.GOLD_SH)])
    svg.text(px, py + 22, "PARIS — WIEN", 62, family="Playfair Display", weight="bold", fill=K.INK, spacing=4)
    for sx in (-230, 230):
        _shp(svg, K.ellipse(px + sx, py, 9, 9, n=8), C.GOLD_SH, seed=S("tr", "screw", sx), w=1.8)
    # seat: red velvet with buttons
    seat = np.array([[-1400, -330], [1400, -330], [1400, 900], [-1400, 900]])
    Fs = _shp(svg, seat, C.RED, seed=S("tr", "seat"), w=4.0 * SET_LW,
                   shades=[(np.array([[-1400, 80], [1400, 40], [1400, 900], [-1400, 900]]), C.RED_SH)])
    cs = svg.clip(Fs)
    for yy in (-230, -60):
        for xx in np.arange(-1300, 1400, 170):
            ox = 85 if yy > -100 else 0
            _shp(svg, K.ellipse(xx + ox, yy, 10, 10, n=8), C.RED_SH, seed=S("tr", "btn", int(xx), yy), w=1.8)
            for a in (40, 140, 220, 320):
                r = math.radians(a)
                svg.fine([K.stroke([[xx + ox + 12 * math.cos(r), yy + 12 * math.sin(r)],
                                    [xx + ox + 46 * math.cos(r), yy + 30 * math.sin(r)]], 1.4 * lw,
                                   seed=S("tr", "tuft", int(xx), yy, a), taper=(2, 6))], clip=cs)
    return {"glint": (lx + 22, ly - 40), "glow": (lx, ly)}


# =====================================================================
#                              CELL (1947)
# =====================================================================
def cell_wall(svg, _=None):
    lw = svg.lw
    wall = np.array([[-1600, -2600], [1600, -2600], [1600, -300], [-1600, -300]])
    F = _shp(svg, wall, C.LILAC_SH, seed=S("cell", "wall"), w=3.0, no_ink=True)
    cid = svg.clip(F)
    svg.poly(np.array([[-1600, -2600], [-200, -2600], [-700, -300], [-1600, -300]]), C.COBALT_SH, op=0.9, clip=cid)
    # warm patch where the window light lands
    patch = np.array([[-260, -1300], [420, -1300], [150, -300], [-650, -300]])
    svg.poly(patch, C.GOLD_LT, op=0.55, clip=cid)
    lines, chips = K.masonry(-1600, -2600, 1600, -300, course=120, block=(180, 300), seed=S("cell", "mas"), w=2.6 * lw,
                             broken=0.22)
    svg.ink(lines, K.INK, 0.8, clip=cid)
    svg.polys(chips, C.COBALT_SH, 0.9, clip=cid)
    for k, (x, y, a) in enumerate(((-1100, -2300, 70), (600, -2500, 110), (1200, -900, 200), (-400, -700, 20))):
        svg.ink(K.cracks([x, y], a, 260, seed=S("cell", "crk", k), w=2.6 * lw, branches=2, depth=2), K.FINE, 0.85, clip=cid)
    # barred window high on the wall
    wx0, wx1, wy0, wy1 = 120, 620, -2250, -1700
    sky = np.array([[wx0, wy0], [wx1, wy0], [wx1, wy1], [wx0, wy1]])
    _shp(svg, sky, C.DAY_SKY, seed=S("cell", "sky"), w=4.4 * SET_LW,
              shades=[(np.array([[wx0, wy1 - 120], [wx1, wy1 - 160], [wx1, wy1], [wx0, wy1]]), C.LILAC_LT)])
    for xx in np.linspace(wx0 + 70, wx1 - 70, 5):
        _shp(svg, np.array([[xx - 14, wy0 - 10], [xx + 14, wy0 - 10], [xx + 14, wy1 + 10], [xx - 14, wy1 + 10]]), C.NOIR,
                  seed=S("cell", "bar", int(xx)), w=3.0 * SET_LW,
                  shades=[(np.array([[xx - 8, wy0], [xx - 2, wy0], [xx - 2, wy1], [xx - 8, wy1]]), C.NOIR_LT)])
    _shp(svg, np.array([[wx0 - 30, wy1], [wx1 + 30, wy1], [wx1 + 50, wy1 + 50], [wx0 - 50, wy1 + 50]]), C.LILAC,
              seed=S("cell", "sill"), w=3.6 * SET_LW)
    # floor
    floor = np.array([[-1800, -300], [1800, -300], [1800, 1400], [-1800, 1400]])
    Ff = _shp(svg, floor, C.COBALT_SH, seed=S("cell", "floor"), w=4.0 * SET_LW,
                   shades=[(np.array([[-500, -300], [300, -300], [700, 1400], [-900, 1400]]), C.GOLD_SH, 0.75)])
    fl, fc = K.masonry(-1800, -290, 1800, 1400, course=130, block=(240, 400), seed=S("cell", "fmas"), w=2.2 * lw, broken=0.3)
    svg.ink(fl, K.INK, 0.6, clip=svg.clip(Ff))
    # the light shaft itself
    svg.poly(np.array([[wx0, wy1], [wx1, wy0 + 200], [420, -300], [-650, -300]]), C.GOLD_LT, op=0.14)


def cell_floor(svg, _=None):
    """Iron cot with wool blanket, small table."""
    lw = svg.lw
    # cot
    x0, x1, y = -1150, 150, -200
    for xx in (x0 + 30, x1 - 30):
        _shp(svg, np.array([[xx - 14, y], [xx + 14, y], [xx + 14, y + 330], [xx - 14, y + 330]]), C.NOIR,
                  seed=S("cot", "leg", xx), w=3.0 * SET_LW)
    mat = np.array([[x0, y - 70], [x1, y - 70], [x1 + 10, y + 40], [x0 - 10, y + 40]])
    _shp(svg, mat, C.LILAC, seed=S("cot", "mat"), w=3.6 * SET_LW, shades=[(np.array([[x0, y + 10], [x1, y + 10], [x1, y + 40], [x0, y + 40]]), C.LILAC_SH)])
    blanket = np.array([[x0 + 300, y - 80], [x1 + 10, y - 84], [x1 + 30, y + 120], [x0 + 260, y + 130]])
    Fb = _shp(svg, blanket, C.COBALT, seed=S("cot", "blanket"), w=3.6 * SET_LW,
                   shades=[(np.array([[x0, y + 40], [x1 + 40, y + 20], [x1 + 40, y + 140], [x0, y + 140]]), C.COBALT_SH)])
    svg.ink(K.dash_rows(x0 + 260, y - 90, x1 + 40, y + 140, spacing=12, dash=8, gap=5, w=1.6 * lw, seed=S("cot", "wool")),
            K.INK, 0.5, clip=svg.clip(Fb))
    _shp(svg, np.array([[x0 - 20, y - 260], [x0 + 20, y - 260], [x0 + 20, y + 40], [x0 - 20, y + 40]]), C.NOIR,
              seed=S("cot", "head"), w=3.0 * SET_LW)
    # small table at right
    tx = 700
    _shp(svg, np.array([[tx - 260, -330], [tx + 260, -330], [tx + 260, -290], [tx - 260, -290]]), C.GOLD_SH,
              seed=S("ctab", "top"), w=3.6 * SET_LW)
    for xx in (tx - 220, tx + 220):
        _shp(svg, np.array([[xx - 16, -290], [xx + 16, -290], [xx + 12, 200], [xx - 12, 200]]), C.GOLD_SH,
                  seed=S("ctab", "leg", xx), w=3.0 * SET_LW)

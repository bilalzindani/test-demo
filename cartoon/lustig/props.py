"""Props: every noun in the script gets a drawing in the same ink + flat colour.
Each draws in local units with its pivot at (0,0)."""
from __future__ import annotations

import math

import numpy as np

from kit import ink as K
from . import palette as C
from .cast import half, S
from .sets import tower

SERIF = "Playfair Display"
DISPLAY = "Abril Fatface"
TYPE = "Special Elite"
HAND = "Homemade Apple"


def _shp(svg, pts, fill, **kw):
    kw.setdefault("smooth", False)
    return svg.shape(pts, fill, **kw)


def text_lines(svg, x0, y0, x1, n, gap, *, seed, w=2.2, clip=None):
    """Fake set type: rows of short ink dashes of word lengths."""
    rng = np.random.default_rng(seed)
    out = []
    for r in range(n):
        y = y0 + r * gap
        x = x0
        end = x1 - (rng.uniform(0, (x1 - x0) * 0.5) if r == n - 1 else 0)
        while x < end:
            ln = rng.uniform(14, 60)
            if x + ln > end:
                ln = end - x
            if ln > 6:
                out.append(K.stroke([[x, y], [x + ln, y + rng.uniform(-0.6, 0.6)]], w * svg.lw,
                                    seed=int(rng.integers(1e9)), taper=(2, 2), wobble=0.15, pressure=0.1))
            x += ln + rng.uniform(8, 14)
    svg.ink(out, K.INK, 0.8, clip=clip)


# ----------------------------------------------------------------- tower insert
def girder(svg, _=None):
    """Huge close-up of a tower girder, rivets and all (insert background)."""
    lw = svg.lw
    svg.poly(np.array([[-1400, -2200], [1400, -2200], [1400, 2200], [-1400, 2200]]), C.NIGHT_SKY)
    svg.radial(600, -1400, 700, C.MOON, 0.4, 0.0)
    rng = np.random.default_rng(S("gird"))
    beams = [((-1400, 1600), (900, -2200), 150), ((-1200, -2200), (1400, 900), 130), ((-300, 2200), (-200, -2200), 170),
             ((500, 2200), (700, -2200), 120), ((-1400, 300), (1400, 100), 110)]
    for k, (a, b, wd) in enumerate(beams):
        a, b = np.array(a, float), np.array(b, float)
        d = (b - a) / np.linalg.norm(b - a)
        n = np.array([-d[1], d[0]])
        bm = np.array([a + n * wd / 2, b + n * wd / 2, b - n * wd / 2, a - n * wd / 2])
        _shp(svg, bm, C.NIGHT_SH, seed=S("gird", "b", k), w=5.0,
             shades=[(np.array([a + n * wd / 2, b + n * wd / 2, b + n * wd * 0.1, a + n * wd * 0.1]), C.NIGHT_LIT)])
        # flange lines and rivets
        for off in (0.32, -0.32):
            svg.line([a + n * wd * off, b + n * wd * off], 2.6, seed=S("gird", "fl", k, off), taper=(10, 10))
        L = np.linalg.norm(b - a)
        for t in np.arange(40, L, 55):
            for off in (0.4, -0.4):
                p = a + d * t + n * wd * off
                _shp(svg, K.ellipse(p[0], p[1], 9, 9, n=10), C.NIGHT_LIT if off > 0 else C.NIGHT_SH2,
                     seed=S("riv", k, int(t), off), w=2.0)
        # rust ticks
        svg.ticks_in(bm, 30, seed=S("gird", "rust", k), length=10, angle=math.degrees(math.atan2(d[1], d[0])), w=2.0)
        svg.dots_in(bm, 25, seed=S("gird", "rustd", k), r=2.6)


def sale_tag(svg, _=None):
    """'À VENDRE — FERRAILLE' tag on a red string.  Pivot = string top."""
    svg.line([[0, 0], [4, 140], [0, 260]], 3.2, seed=S("tag", "str"), color=C.RED, taper=(2, 2))
    tag = np.array([[-170, 250], [170, 250], [190, 290], [190, 560], [-190, 560], [-190, 290]])
    _shp(svg, tag, C.LILAC_LT, seed=S("tag", "card"), w=4.2,
         shades=[(np.array([[-200, 480], [200, 460], [200, 570], [-200, 570]]), C.LILAC_SH)])
    _shp(svg, K.ellipse(0, 290, 22, 22, n=14), C.GOLD, seed=S("tag", "eye"), w=2.6)
    svg.poly(K.ellipse(0, 290, 9, 9, n=10), C.NIGHT_SKY)
    svg.text(0, 378, "À VENDRE", 70, family=DISPLAY, fill=C.RED, spacing=1)
    svg.text(0, 470, "FERRAILLE", 58, family=SERIF, weight="bold", fill=K.INK, spacing=5)
    svg.line([[-150, 400], [150, 398]], 3.0, seed=S("tag", "rule"), taper=(6, 6))
    svg.text(0, 530, "— TRÈS BON PRIX —", 30, family=TYPE, fill=K.INK)
    return {"glint": (8, 282)}


# ----------------------------------------------------------------- con man cards
CARD_TEXT = [("Comte V. Lustig", "PARIS · VIENNE"), ("Baron von Lustig", "AU CHÂTEAU"),
             ("Le Directeur", "MINISTÈRE"), ("Capt. Victor Lustig", "MARINE")]


def calling_card(svg, k=0):
    """Pivot at bottom-left corner (for fanning)."""
    c = np.array([[0, 0], [0, -300], [520, -300], [520, 0]])
    _shp(svg, c, C.LILAC_LT, seed=S("card", k), w=4.0,
         shades=[(np.array([[0, -40], [520, -60], [520, 0], [0, 0]]), C.LILAC_SH)])
    svg.ink(K.outline(np.array([[18, -18], [18, -282], [502, -282], [502, -18]]), 1.8 * svg.lw, seed=S("card", "b", k),
                      smooth=False), C.GOLD_SH)
    t1, t2 = CARD_TEXT[k % len(CARD_TEXT)]
    svg.text(260, -170, t1, 42, family=SERIF, weight="bold", style="italic", fill=K.INK)
    svg.line([[140, -140], [380, -140]], 2.0, seed=S("card", "rule", k), taper=(8, 8))
    svg.text(260, -92, t2, 30, family=SERIF, fill=K.INK, spacing=4)
    # crest
    _shp(svg, np.array([[60, -250], [100, -250], [100, -214], [80, -196], [60, -214]]), C.RED, seed=S("card", "crest", k),
         w=2.2)


# ----------------------------------------------------------------- newspaper
def newspaper(svg, _=None):
    """Front page, 1925: the tower is rusting; repairs cost a fortune."""
    lw = svg.lw
    W, H = 900, 1240
    page = np.array([[-W / 2, -H / 2], [W / 2, -H / 2 + 6], [W / 2 + 4, H / 2], [-W / 2 - 4, H / 2 - 4]])
    F = _shp(svg, page, C.LILAC_LT, seed=S("news", "page"), w=4.0,
             shades=[(np.array([[W / 2 - 120, -H / 2], [W / 2 + 10, -H / 2], [W / 2 + 10, H / 2], [W / 2 - 60, H / 2]]), C.LILAC)])
    svg.text(0, -H / 2 + 120, "La Gazette", 104, family=DISPLAY, fill=K.INK)
    svg.line([[-W / 2 + 30, -H / 2 + 150], [W / 2 - 30, -H / 2 + 150]], 4.0, seed=S("news", "r1"), taper=(4, 4))
    svg.text(-W / 2 + 40, -H / 2 + 186, "PARIS", 26, family=TYPE, anchor="start", fill=K.INK)
    svg.text(0, -H / 2 + 186, "MAI 1925", 26, family=TYPE, fill=K.INK)
    svg.text(W / 2 - 40, -H / 2 + 186, "25 c.", 26, family=TYPE, anchor="end", fill=K.INK)
    svg.line([[-W / 2 + 30, -H / 2 + 204], [W / 2 - 30, -H / 2 + 204]], 2.4, seed=S("news", "r2"), taper=(4, 4))
    svg.text(0, -H / 2 + 320, "LA TOUR ROUILLE !", 92, family=SERIF, weight="bold", fill=K.INK, spacing=1)
    # engraving of the rusting tower in a box
    bx0, by0, bx1, by1 = -W / 2 + 40, -H / 2 + 360, 60, H / 2 - 260
    box = np.array([[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]])
    Fb = _shp(svg, box, C.LILAC, seed=S("news", "box"), w=3.0)
    cb = svg.clip(Fb)
    svg.begin(clip=cb)
    tower(svg, "day", cx=(bx0 + bx1) / 2, base=by1 + 40, s=0.33, detail=2.4)
    svg.end()
    rng = np.random.default_rng(S("news", "rust"))
    for _ in range(26):
        x, y = rng.uniform(bx0 + 120, bx1 - 120), rng.uniform(by0 + 80, by1 - 40)
        svg.poly(K.blob(x, y, rng.uniform(5, 11), seed=int(rng.integers(1e9)), lump=0.5, n=7), C.RED_SH, op=0.9, clip=cb)
    svg.dash_hatch = None
    # column of type at right
    text_lines(svg, 90, -H / 2 + 380, W / 2 - 40, 15, 34, seed=S("news", "col1"))
    svg.text(-W / 2 + 40, H / 2 - 200, "Réparations : une fortune !", 46, family=SERIF, weight="bold",
             style="italic", anchor="start", fill=K.INK)
    text_lines(svg, -W / 2 + 40, H / 2 - 150, W / 2 - 280, 4, 32, seed=S("news", "col2"))
    # coins drawing beside it
    for k, (cx, cy) in enumerate(((W / 2 - 160, H / 2 - 110), (W / 2 - 100, H / 2 - 140), (W / 2 - 60, H / 2 - 90))):
        coin(svg, cx, cy, 44, seed=k)
    svg.fine([K.stroke([[0, -H / 2 + 220], [0, -H / 2 + 230]], 1, seed=1)])
    return {"glints": [(W / 2 - 160, H / 2 - 120)]}


def coin(svg, cx, cy, r, *, seed=0, edge=False):
    c = K.ellipse(cx, cy, r, r * (0.35 if edge else 1.0), n=22)
    _shp(svg, c, C.GOLD, seed=S("coin", seed, cx), w=2.8, smooth=True,
         shades=[(half([cx - r, cy + r], [cx + r, cy - r], 1), C.GOLD_SH)])
    if not edge:
        svg.ink(K.outline(K.ellipse(cx, cy, r * 0.72, r * 0.72, n=18), 1.6 * svg.lw, seed=S("coin", "in", seed, cx)),
                C.GOLD_SH)
        svg.text(cx, cy + r * 0.28, "F", r * 0.8, family=SERIF, weight="bold", fill=C.GOLD_SH)


def coin_sprite(svg, k=0):
    coin(svg, 0, 0, 60, seed=k, edge=(k % 3 == 2))
    svg.poly(K.sparkle(-20, -24, 20, rot=15), C.LILAC_LT)


# ----------------------------------------------------------------- forged papers
def letterhead(svg, _=None):
    lw = svg.lw
    W, H = 860, 1120
    page = np.array([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]])
    _shp(svg, page, C.LILAC_LT, seed=S("lh", "page"), w=4.0,
         shades=[(np.array([[-W / 2, H / 2 - 90], [W / 2, H / 2 - 140], [W / 2, H / 2], [-W / 2, H / 2]]), C.LILAC)])
    # seal: RF in a laurel ring
    _shp(svg, K.ellipse(0, -H / 2 + 150, 86, 86, n=36), C.LILAC, seed=S("lh", "seal"), w=3.6, smooth=True)
    svg.ink(K.outline(K.ellipse(0, -H / 2 + 150, 66, 66, n=30), 2.2 * lw, seed=S("lh", "seal2")))
    svg.text(0, -H / 2 + 172, "RF", 64, family=SERIF, weight="bold", fill=C.COBALT_SH)
    for side in (-1, 1):
        for k in range(6):
            a = math.radians(200 + k * 22) if side < 0 else math.radians(-20 - k * 22)
            p = np.array([math.cos(a) * 104, -H / 2 + 150 + math.sin(a) * -104])
            svg.poly(K.ellipse(p[0], p[1], 14, 6, n=10, rot=math.degrees(a) + 90), C.COBALT, op=0.9)
    svg.text(0, -H / 2 + 300, "RÉPUBLIQUE FRANÇAISE", 44, family=SERIF, weight="bold", fill=K.INK, spacing=3)
    svg.text(0, -H / 2 + 350, "MINISTÈRE — CABINET DU DIRECTEUR", 26, family=TYPE, fill=K.INK, spacing=2)
    svg.line([[-W / 2 + 60, -H / 2 + 380], [W / 2 - 60, -H / 2 + 380]], 3.0, seed=S("lh", "rule"), taper=(6, 6))
    svg.text(-W / 2 + 60, -H / 2 + 450, "CONFIDENTIEL", 36, family=TYPE, anchor="start", fill=C.RED)
    text_lines(svg, -W / 2 + 60, -H / 2 + 520, W / 2 - 60, 10, 40, seed=S("lh", "body"))
    # flourish signature
    sig = [[-W / 2 + 420, H / 2 - 190], [-W / 2 + 470, H / 2 - 250], [-W / 2 + 500, H / 2 - 170], [-W / 2 + 560, H / 2 - 240],
           [-W / 2 + 600, H / 2 - 180], [-W / 2 + 700, H / 2 - 210], [W / 2 - 60, H / 2 - 230]]
    svg.line(sig, 3.4, seed=S("lh", "sig"), taper=(4, 30))


def stamp_mark(svg, _=None):
    """The red OFFICIEL stamp impression (appears on impact)."""
    r = np.array([[-200, -70], [200, -70], [200, 70], [-200, 70]])
    svg.ink(K.outline(r, 9 * svg.lw, seed=S("stamp", "o"), smooth=False), C.RED, 0.92)
    svg.text(0, 26, "OFFICIEL", 76, family=DISPLAY, fill=C.RED, spacing=4, op=0.92)


def rubber_stamp(svg, _=None):
    """Hand stamp: pivot at the bottom of the rubber pad."""
    _shp(svg, np.array([[-190, -50], [190, -50], [190, 0], [-190, 0]]), C.RED_SH, seed=S("rst", "pad"), w=3.6)
    _shp(svg, np.array([[-210, -110], [210, -110], [210, -50], [-210, -50]]), C.GOLD_SH, seed=S("rst", "block"), w=3.6,
         shades=[(np.array([[0, -110], [210, -110], [210, -50], [0, -50]]), C.RED_SH, 0.5)])
    _shp(svg, np.array([[-40, -360], [40, -360], [30, -110], [-30, -110]]), C.GOLD_SH, seed=S("rst", "neck"), w=3.4)
    _shp(svg, K.ellipse(0, -400, 90, 70, n=24), C.RED, seed=S("rst", "knob"), w=3.6, smooth=True,
         shades=[(half([-80, -360], [80, -440], -1), C.RED_SH)])
    svg.poly(K.sparkle(-30, -430, 22, rot=10), C.LILAC_LT)


# ----------------------------------------------------------------- the hotel
def hotel_plaque(svg, _=None):
    """Brass plaque on rusticated stone: HÔTEL DE CRILLON."""
    lw = svg.lw
    wall = np.array([[-1300, -2100], [1300, -2100], [1300, 2100], [-1300, 2100]])
    F = _shp(svg, wall, C.LILAC, seed=S("hp", "wall"), w=3.0, no_ink=True)
    cid = svg.clip(F)
    svg.poly(np.array([[-1300, -2100], [-300, -2100], [-900, 2100], [-1300, 2100]]), C.LILAC_SH, clip=cid)
    lines, chips = K.masonry(-1300, -2100, 1300, 2100, course=170, block=(320, 520), seed=S("hp", "mas"), w=3.0 * lw,
                             broken=0.15)
    svg.ink(lines, K.INK, 0.8, clip=cid)
    svg.polys(chips, C.COBALT_SH, 0.6, clip=cid)
    pl = np.array([[-560, -330], [560, -330], [560, 330], [-560, 330]])
    _shp(svg, pl, C.GOLD, seed=S("hp", "plate"), w=5.0,
         shades=[(np.array([[-560, 120], [560, 30], [560, 330], [-560, 330]]), C.GOLD_SH)])
    svg.ink(K.outline(np.array([[-510, -280], [510, -280], [510, 280], [-510, 280]]), 3.0 * lw, seed=S("hp", "in"),
                      smooth=False), C.GOLD_SH)
    svg.text(0, -40, "HÔTEL", 150, family=DISPLAY, fill=K.INK, spacing=12)
    svg.text(0, 150, "DE CRILLON", 110, family=SERIF, weight="bold", fill=K.INK, spacing=8)
    for sx, sy in ((-500, -270), (500, -270), (-500, 270), (500, 270)):
        _shp(svg, K.ellipse(sx, sy, 16, 16, n=10), C.GOLD_SH, seed=S("hp", "scr", sx, sy), w=2.4)
    return {"glint": (380, -250)}


def folder(svg, _=None):
    """CONFIDENTIEL folder.  Pivot = bottom centre."""
    f = np.array([[-260, 0], [-260, -620], [-60, -620], [-30, -660], [260, -660], [260, 0]])
    _shp(svg, f, C.GOLD_LT, seed=S("fold", "f"), w=4.0,
         shades=[(np.array([[120, -660], [260, -660], [260, 0], [60, 0]]), C.GOLD)])
    st = np.array([[-200, -400], [200, -440], [210, -330], [-190, -290]])
    svg.ink(K.outline(st, 7 * svg.lw, seed=S("fold", "st"), smooth=False), C.RED, 0.9)
    svg.text(0, -340, "CONFIDENTIEL", 58, family=DISPLAY, fill=C.RED, rot=-5.5, spacing=2, op=0.92)
    text_lines(svg, -200, -560, 200, 3, 40, seed=S("fold", "t"))


def easel(svg, _=None):
    """Easel with a sale drawing of the tower.  Pivot = floor centre."""
    lw = svg.lw
    for a, b in (((-260, 0), (-80, -1500)), ((260, 0), (80, -1500)), ((0, 60), (0, -1400))):
        svg.line([a, b], 14, seed=S("easel", a[0]), color=C.GOLD_SH, taper=(2, 2))
        svg.line([a, b], 3.0, seed=S("easel2", a[0]), taper=(2, 2))
    board = np.array([[-430, -1450], [430, -1450], [430, -480], [-430, -480]])
    F = _shp(svg, board, C.LILAC_LT, seed=S("easel", "board"), w=4.4,
             shades=[(np.array([[300, -1450], [430, -1450], [430, -480], [250, -480]]), C.LILAC)])
    cb = svg.clip(F)
    svg.begin(clip=cb)
    tower(svg, "day", cx=-80, base=-540, s=0.36, detail=2.4)
    svg.end()
    svg.text(230, -1300, "VENTE", 70, family=DISPLAY, fill=C.RED)
    svg.text(230, -1230, "7 300 t", 46, family=TYPE, fill=K.INK)
    svg.text(230, -1170, "de fer", 40, family=TYPE, fill=K.INK)
    svg.line([[110, -1150], [350, -1150]], 3.0, seed=S("easel", "rule"), taper=(6, 6))
    _shp(svg, np.array([[-470, -500], [470, -500], [470, -460], [-470, -460]]), C.GOLD_SH, seed=S("easel", "ledge"), w=3.4)


# ----------------------------------------------------------------- Poisson's things
def cigar(svg, v="whole"):
    """Pivot = mouth end."""
    if v == "whole":
        c = np.array([[0, -16], [300, -22], [330, -10], [330, 10], [300, 22], [0, 16]])
        _shp(svg, c, C.RED_SH, seed=S("cig"), w=3.0, smooth=False,
             shades=[(np.array([[0, 4], [330, 4], [330, 24], [0, 24]]), K.FINE)])
        _shp(svg, np.array([[40, -18], [90, -19], [90, 19], [40, 18]]), C.GOLD, seed=S("cig", "band"), w=2.4)
        _shp(svg, np.array([[300, -22], [340, -20], [340, 20], [300, 22]]), C.LILAC_SH, seed=S("cig", "ash"), w=2.4)
        svg.ink(K.dash_rows(110, -18, 290, 18, spacing=9, dash=8, gap=6, w=1.3 * svg.lw, seed=S("cig", "leaf")), K.FINE, 0.6)
        return {"tip": (345, 0)}
    # the bitten-off end: falls away
    c = np.array([[0, -16], [140, -20], [170, -10], [170, 10], [140, 20], [0, 16]])
    _shp(svg, c, C.RED_SH, seed=S("cig", "b"), w=3.0, smooth=False)
    _shp(svg, np.array([[140, -20], [180, -18], [180, 18], [140, 20]]), C.LILAC_SH, seed=S("cig", "ashb"), w=2.4)
    for k in range(5):
        svg.line([[0, -14 + k * 7], [-14, -16 + k * 8]], 2.0, seed=S("cig", "frayed", k), taper=(1, 3))


def pocket_watch(svg, _=None):
    """Open gold hunter watch on its chain.  Pivot = top of chain."""
    for k, p in enumerate(K.resample(K.cr(np.array([[0, 0], [-20, 120], [0, 240], [10, 300]], float), step=2), 18)):
        _shp(svg, K.ellipse(p[0], p[1], 9, 6, n=8, rot=90 * (k % 2)), C.GOLD, seed=S("wch", k), w=1.8)
    c = (10, 420)
    _shp(svg, K.ellipse(c[0], c[1], 120, 120, n=40), C.GOLD, seed=S("watch", "case"), w=4.2, smooth=True,
         shades=[(half([c[0] - 120, c[1] + 60], [c[0] + 120, c[1] - 60], 1), C.GOLD_SH)])
    _shp(svg, K.ellipse(c[0], c[1], 94, 94, n=36), C.LILAC_LT, seed=S("watch", "dial"), w=3.0, smooth=True)
    for h in range(12):
        a = math.radians(h * 30)
        svg.line([[c[0] + math.cos(a) * 76, c[1] + math.sin(a) * 76], [c[0] + math.cos(a) * 88, c[1] + math.sin(a) * 88]],
                 3.0 if h % 3 == 0 else 1.8, seed=S("watch", "tick", h), taper=(1, 1))
    svg.line([[c[0], c[1]], [c[0] + 40, c[1] - 50]], 4.0, seed=S("watch", "h1"), taper=(1, 6))
    svg.line([[c[0], c[1]], [c[0] - 10, c[1] - 74]], 3.0, seed=S("watch", "h2"), taper=(1, 6))
    _shp(svg, K.ellipse(c[0], c[1] - 130, 22, 14, n=12), C.GOLD, seed=S("watch", "bow"), w=2.4)
    return {"glint": (c[0] - 50, c[1] - 60)}


def rat(svg, v="peek"):
    """The rat that Madame smells.  Pivot = belly bottom."""
    lw = svg.lw
    tail = [[60, -20], [180, 10], [260, -40], [330, -10]]
    svg.line(tail, 9, seed=S("rat", "tail"), color=C.SKIN_SH, taper=(2, 40))
    svg.line(tail, 2.6, seed=S("rat", "tail2"), taper=(2, 40))
    body = np.array([[-120, 0], [-150, -90], [-80, -170], [40, -170], [110, -100], [100, 0]])
    F = _shp(svg, body, C.LILAC_SH, seed=S("rat", "body"), w=3.6, smooth=True,
             shades=[(half([-60, 0], [80, -180], 1), C.COBALT_SH, 0.6)])
    svg.ink(K.dash_rows(-150, -170, 110, 0, spacing=11, dash=8, gap=5, angle=-20, w=1.4 * lw, seed=S("rat", "fur")),
            K.INK, 0.5, clip=svg.clip(F))
    head = np.array([[-110, -150], [-190, -170], [-260, -140], [-280, -120], [-250, -100], [-170, -90], [-110, -100]])
    _shp(svg, head, C.LILAC_SH, seed=S("rat", "head"), w=3.4, smooth=True)
    _shp(svg, K.ellipse(-130, -186, 32, 40, n=14, rot=-20), C.SKIN, seed=S("rat", "ear"), w=2.8, smooth=True,
         shades=[(K.ellipse(-126, -180, 18, 26, n=12, rot=-20), C.SKIN_SH)])
    svg.poly(K.ellipse(-286, -122, 10, 9, n=10), C.SKIN_SH)
    svg.poly(K.ellipse(-200, -140, 9, 10, n=10), K.INK)
    svg.poly(K.ellipse(-203, -144, 3, 3, n=6), C.LILAC_LT)
    for k, (dx, dy) in enumerate(((-90, -30), (-96, -6), (-84, 14))):
        svg.line([[-268, -118], [-268 + dx, -118 + dy]], 1.6, seed=S("rat", "wh", k), taper=(1, 8))
        svg.line([[-268, -116], [-268 + dx * 0.8 + 10, -116 + dy + 8]], 1.4, seed=S("rat", "wh2", k), taper=(1, 8))
    for k, x in enumerate((-90, 40)):
        _shp(svg, np.array([[x - 18, -10], [x + 18, -10], [x + 24, 10], [x - 24, 10]]), C.SKIN, seed=S("rat", "paw", k), w=2.4)
    svg.dots_in(head, 6, seed=S("rat", "pores"), r=1.4)


def pockets(svg, _=None):
    """Turned-out trouser pockets, lilac lining.  Pivot = belt centre."""
    lw = svg.lw
    tr = np.array([[-420, -100], [420, -100], [440, 900], [-440, 900]])
    _shp(svg, tr, C.COBALT_DK, seed=S("pk", "tr"), w=4.4,
         shades=[(np.array([[0, -100], [420, -100], [440, 900], [60, 900]]), C.NOIR, 0.6)])
    svg.line([[0, -100], [10, 400], [0, 900]], 3.0, seed=S("pk", "fly"), taper=(6, 6))
    _shp(svg, np.array([[-430, -160], [430, -160], [430, -90], [-430, -90]]), C.NOIR, seed=S("pk", "belt"), w=3.6)
    _shp(svg, np.array([[-60, -170], [60, -170], [60, -80], [-60, -80]]), C.GOLD, seed=S("pk", "buckle"), w=3.0)
    for side in (-1, 1):
        lin = np.array([[side * 250, 20], [side * 410, 60], [side * 470, 300], [side * 380, 360], [side * 270, 260]])
        _shp(svg, lin, C.LILAC_LT, seed=S("pk", "lin", side), w=3.6, smooth=True,
             shades=[(half([side * 300, 40], [side * 440, 340], side), C.LILAC_SH)])
        for k in range(3):
            svg.fline([[side * (300 + k * 30), 100 + k * 40], [side * (340 + k * 30), 200 + k * 40]], seed=S("pk", "cr", side, k))
        svg.dots_in(lin, 5, seed=S("pk", "lint", side), r=3)


def moth(svg, v=0):
    up = v == 0
    body = K.ellipse(0, 0, 10, 34, n=14)
    for side in (-1, 1):
        wing = np.array([[0, -10], [side * 90, -80 if up else 10], [side * 100, -20 if up else 60], [side * 20, 20]])
        _shp(svg, wing, C.LILAC_SH, seed=S("moth", v, side), w=2.6, smooth=True,
             shades=[(K.ellipse(side * 60, -30 if up else 30, 14, 14, n=10), C.COBALT_SH)])
    _shp(svg, body, C.GOLD_SH, seed=S("moth", "b"), w=2.4, smooth=True)
    for side in (-1, 1):
        svg.line([[0, -30], [side * 30, -70]], 1.6, seed=S("moth", "ant", side), taper=(1, 3))


def banknote(svg, x=0, y=0, rot=0.0, seed=0, w=520, h=280, band=False):
    """A 1000-franc note: lilac/cobalt engraving, medallion, value."""
    lw = svg.lw
    P = K.transform(np.array([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]), rot=rot) + [x, y]
    F = _shp(svg, P, C.LILAC, seed=S("note", seed), w=3.2)
    cid = svg.clip(F)
    inner = K.transform(np.array([[-w / 2 + 20, -h / 2 + 20], [w / 2 - 20, -h / 2 + 20], [w / 2 - 20, h / 2 - 20],
                                  [-w / 2 + 20, h / 2 - 20]]), rot=rot) + [x, y]
    svg.ink(K.outline(inner, 2.0 * lw, seed=S("note", "in", seed), smooth=False), C.COBALT_SH, clip=cid)
    mc = K.transform(np.array([[-w * 0.24, 0]]), rot=rot)[0] + [x, y]
    for kind, Pm in K.medallion(mc[0], mc[1], h * 0.3, seed=S("note", "m", seed), petals=10):
        svg.poly(Pm, C.COBALT if kind == "petal" else C.LILAC_SH, op=0.8, clip=cid)
    tc = K.transform(np.array([[w * 0.16, 10]]), rot=rot)[0] + [x, y]
    svg.text(tc[0], tc[1], "1000", h * 0.3, family=SERIF, weight="bold", fill=C.COBALT_SH, rot=rot)
    tc2 = K.transform(np.array([[w * 0.16, h * 0.28]]), rot=rot)[0] + [x, y]
    svg.text(tc2[0], tc2[1], "FRANCS", h * 0.12, family=SERIF, weight="bold", fill=C.COBALT_SH, rot=rot, spacing=3)
    if band:
        b = K.transform(np.array([[-36, -h / 2 - 6], [36, -h / 2 - 6], [36, h / 2 + 6], [-36, h / 2 + 6]]), rot=rot) + [x, y]
        _shp(svg, b, C.GOLD, seed=S("note", "band", seed), w=2.6)


def note_stack(svg, _=None):
    """A fat stack of banded notes.  Pivot = bottom centre."""
    for k in range(9):
        banknote(svg, 0, -40 - k * 22, rot=(-1) ** k * 1.5, seed=k, band=(k == 8))
    _shp(svg, np.array([[-262, -36], [262, -40], [262, -18], [-262, -14]]), C.LILAC_SH, seed=S("stack", "edge"), w=2.4)


def envelope(svg, _=None):
    """Fat bribe envelope, notes peeking out.  Pivot = centre."""
    banknote(svg, 30, -110, rot=-8, seed=21, w=420, h=220)
    banknote(svg, -20, -90, rot=6, seed=22, w=420, h=220)
    env = np.array([[-300, -150], [300, -150], [300, 170], [-300, 170]])
    _shp(svg, env, C.LILAC_LT, seed=S("env", "e"), w=4.0,
         shades=[(np.array([[-300, 60], [300, 20], [300, 170], [-300, 170]]), C.LILAC)])
    svg.line([[-300, -150], [0, 30], [300, -150]], 3.2, seed=S("env", "flap"), taper=(6, 6))
    _shp(svg, K.ellipse(0, 30, 34, 30, n=14), C.RED, seed=S("env", "wax"), w=2.8, smooth=True,
         shades=[(half([-30, 50], [30, 10], 1), C.RED_SH)])


def suitcase(svg, v="open"):
    """Leather suitcase stuffed with cash.  Pivot = bottom centre."""
    lw = svg.lw
    body = np.array([[-460, 0], [-470, -330], [470, -330], [460, 0]])
    _shp(svg, body, C.RED_SH, seed=S("case", "body"), w=4.4,
         shades=[(np.array([[150, -330], [470, -330], [460, 0], [100, 0]]), K.FINE, 0.5)])
    if v == "open":
        lid = np.array([[-470, -330], [-500, -700], [500, -700], [470, -330]])
        _shp(svg, lid, C.RED_SH, seed=S("case", "lid"), w=4.4,
             shades=[(np.array([[-450, -660], [450, -660], [430, -360], [-430, -360]]), C.GOLD_SH)])
        svg.ink(K.dash_rows(-440, -660, 440, -360, spacing=14, dash=10, gap=6, w=1.5 * lw, seed=S("case", "silk")),
                C.GOLD, 0.5, clip=svg.clip(K.fill_poly(np.array([[-450, -660], [450, -660], [430, -360], [-430, -360]]),
                                                       seed=1, jitter=0)))
        for k in range(12):
            r, c = divmod(k, 4)
            banknote(svg, -320 + c * 210, -300 + r * 70 - (c % 2) * 14, rot=(-1) ** k * 4, seed=40 + k, w=260, h=130,
                     band=True)
    else:
        lid = np.array([[-470, -330], [-470, -360], [470, -360], [470, -330]])
        _shp(svg, lid, C.RED_SH, seed=S("case", "lidc"), w=4.0)
    for sx in (-300, 300):
        _shp(svg, np.array([[sx - 40, -350], [sx + 40, -350], [sx + 40, -300], [sx - 40, -300]]), C.GOLD,
             seed=S("case", "clasp", sx), w=2.8, shades=[(half([sx, -350], [sx + 10, -300], 1), C.GOLD_SH)])
    svg.ink(K.outline(np.array([[-430, -30], [-438, -300], [438, -300], [430, -30]]), 2.0 * lw, seed=S("case", "stitch"),
                      smooth=False), C.GOLD_SH, 0.7)
    return {"glint": (-290, -330)}


def telephone(svg, _=None):
    """Candlestick telephone.  Pivot = base centre."""
    _shp(svg, np.array([[-170, 0], [170, 0], [130, -80], [-130, -80]]), C.NOIR, seed=S("tel", "base"), w=3.8,
         shades=[(np.array([[-150, -40], [-60, -40], [-70, -80], [-130, -80]]), C.NOIR_LT)])
    _shp(svg, np.array([[-34, -80], [34, -80], [26, -620], [-26, -620]]), C.NOIR, seed=S("tel", "stem"), w=3.6,
         shades=[(np.array([[-20, -80], [-8, -80], [-8, -620], [-16, -620]]), C.NOIR_LT)])
    _shp(svg, K.ellipse(0, -650, 80, 60, n=24), C.GOLD, seed=S("tel", "mouth"), w=3.6, smooth=True,
         shades=[(half([-80, -620], [80, -690], 1), C.GOLD_SH)])
    _shp(svg, K.ellipse(0, -650, 40, 28, n=18), C.NOIR, seed=S("tel", "mouth2"), w=2.6, smooth=True)
    _shp(svg, np.array([[30, -500], [130, -520], [140, -490], [40, -470]]), C.GOLD, seed=S("tel", "hook"), w=3.0)
    rec = np.array([[110, -560], [190, -560], [200, -280], [100, -280]])
    _shp(svg, rec, C.NOIR, seed=S("tel", "rec"), w=3.6, shades=[(np.array([[110, -560], [135, -560], [125, -280], [100, -280]]), C.NOIR_LT)])
    _shp(svg, K.ellipse(150, -280, 60, 30, n=16), C.NOIR, seed=S("tel", "ear"), w=3.2, smooth=True)
    svg.line([[0, -40], [-120, 60], [-300, 80]], 6, seed=S("tel", "cord"), taper=(2, 2))
    return {"glint": (-30, -680)}


def certificate(svg, _=None):
    """1947 death certificate (stylised).  Occupation: apprentice salesman."""
    lw = svg.lw
    W, H = 920, 1240
    page = np.array([[-W / 2, -H / 2], [W / 2, -H / 2 + 8], [W / 2 + 6, H / 2], [-W / 2 - 4, H / 2 - 6]])
    _shp(svg, page, C.LILAC_LT, seed=S("cert", "page"), w=4.2,
         shades=[(np.array([[-W / 2, H / 2 - 260], [W / 2, H / 2 - 330], [W / 2, H / 2], [-W / 2, H / 2]]), C.LILAC)])
    svg.text(0, -H / 2 + 110, "CERTIFICATE OF DEATH", 60, family=SERIF, weight="bold", fill=K.INK, spacing=3)
    svg.line([[-W / 2 + 60, -H / 2 + 140], [W / 2 - 60, -H / 2 + 140]], 3.4, seed=S("cert", "r"), taper=(6, 6))
    rows = [("NAME", "Victor Lustig"), ("PLACE OF DEATH", "Springfield, Missouri"), ("DATE OF DEATH", "March 11, 1947"),
            ("CAUSE", "Pneumonia")]
    y = -H / 2 + 240
    for lab, val in rows:
        svg.text(-W / 2 + 60, y, lab, 26, family=TYPE, anchor="start", fill=K.INK)
        svg.text(-W / 2 + 60, y + 50, val, 44, family=TYPE, anchor="start", fill=C.COBALT_SH)
        svg.line([[-W / 2 + 60, y + 64], [W / 2 - 60, y + 64]], 1.6, seed=S("cert", "ln", y), taper=(4, 4), color=K.FINE,
                 op=0.8)
        y += 130
    # the box that matters
    by = H / 2 - 330
    box = np.array([[-W / 2 + 40, by - 60], [W / 2 - 40, by - 60], [W / 2 - 40, by + 190], [-W / 2 + 40, by + 190]])
    svg.ink(K.outline(box, 3.0 * lw, seed=S("cert", "box"), smooth=False))
    svg.text(-W / 2 + 70, by - 10, "USUAL OCCUPATION", 30, family=TYPE, anchor="start", fill=K.INK)
    svg.text(0, by + 120, "Apprentice salesman", 66, family=HAND, fill=C.COBALT_SH)
    # rubber stamp + seal
    svg.ink(K.outline(K.ellipse(W / 2 - 170, H / 2 - 110, 90, 90, n=30), 6 * lw, seed=S("cert", "seal")), C.RED, 0.8)
    svg.text(W / 2 - 170, H / 2 - 98, "FILED", 40, family=DISPLAY, fill=C.RED, op=0.8, rot=-12)
    return {"focus": (0, by + 100)}


def top_hat(svg, _=None):
    """Lustig's top hat on its own (on the cot).  Pivot = brim centre."""
    crown = np.array([[-150, 0], [-152, -170], [-162, -300], [-150, -322], [0, -336], [150, -326], [168, -304],
                      [152, -170], [148, 0], [0, 12]])
    _shp(svg, crown, C.NOIR, seed=S("hat", "crown"), w=4.0, smooth=True,
         shades=[(np.array([[-112, -10], [-86, -10], [-92, -310], [-120, -312]]), C.NOIR_LT)])
    _shp(svg, np.array([[-150, 0], [-151, -60], [0, -50], [151, -60], [148, 0], [0, 12]]), C.RED_SH, seed=S("hat", "band"),
         w=3.0, smooth=True)
    _shp(svg, K.ellipse(4, -322, 158, 22, n=24), C.NOIR_LT, seed=S("hat", "top"), w=3.0, smooth=True)
    brim = np.vstack([K.arc(5, 0, 212, 40, 0, 180, 26), K.arc(5, 12, 150, 24, 180, 0, 18)])
    _shp(svg, brim, C.NOIR, seed=S("hat", "brim"), w=3.6, smooth=True)
    return {"glint": (-100, -250)}


# ----------------------------------------------------------------- life sprites
def smoke_puff(svg, k=0):
    b = K.blob(0, 0, 60, seed=S("puff", k), lump=0.28, n=9)
    _shp(svg, b, C.LILAC, seed=S("puff", k, "f"), w=2.2, smooth=True,
         shades=[(half([-60, 40], [60, -10], 1), C.LILAC_SH)], ink=K.FINE, ink_op=0.45)


def bird(svg, k=0):
    up = k % 2 == 0
    w = np.array([[-60, -30 if up else 10], [-20, 0], [0, 4], [20, 0], [60, -30 if up else 10]])
    svg.line(w, 7, seed=S("bird", k), taper=(4, 4))


def flag(svg, k=0):
    """French tricolour, waving (k = phase frame 0..7).  Pivot = pole top."""
    ph = k / 8 * 2 * np.pi
    xs = np.linspace(0, 180, 10)
    top = np.column_stack([xs, -8 * np.sin(xs / 60 + ph) * (xs / 180)])
    bot = np.column_stack([xs, 110 - 8 * np.sin(xs / 60 + ph + 0.6) * (xs / 180)])
    for i, col in enumerate((C.COBALT, C.LILAC_LT, C.RED)):
        a, b = int(i * 3), int(i * 3 + 4)
        P = np.vstack([top[a:b], bot[a:b][::-1]])
        svg.poly(K.fill_poly(P, seed=S("flag", k, i), jitter=0.3, smooth=False), col)
    svg.ink(K.outline(np.vstack([top, bot[::-1]]), 2.6 * svg.lw, seed=S("flag", k, "o"), smooth=False))
    svg.line([[0, -20], [0, 200]], 4, seed=S("flag", "pole"), taper=(1, 1))


def pole(svg, _=None):
    """Telegraph pole (train window)."""
    _shp(svg, np.array([[-18, 0], [-12, -1400], [12, -1400], [18, 0]]), C.NOIR, seed=S("pole"), w=3.0)
    for y in (-1300, -1180):
        _shp(svg, np.array([[-120, y], [120, y], [120, y + 18], [-120, y + 18]]), C.NOIR, seed=S("pole", y), w=2.4)
        for x in (-100, -40, 40, 100):
            svg.poly(K.ellipse(x, y - 8, 7, 9, n=8), C.LILAC_SH)


def spark(svg, k=0):
    svg.poly(K.sparkle(0, 0, 16, thin=0.25, rot=k * 20), C.GOLD_LT)


def glint(svg, _=None):
    svg.poly(K.sparkle(0, 0, 40, thin=0.14, rot=0), C.LILAC_LT)
    svg.poly(K.sparkle(0, 0, 20, thin=0.3, rot=45), C.LILAC_LT)


def tabletop(svg, v="mahogany"):
    """Big wooden surface for inserts (props lie on it)."""
    lw = svg.lw
    base, sh = (C.RED_SH, K.FINE) if v == "mahogany" else (C.GOLD_SH, C.RED_SH)
    top = np.array([[-1500, -2200], [1500, -2200], [1500, 2200], [-1500, 2200]])
    F = _shp(svg, top, base, seed=S("tt", v), w=3.0, no_ink=True)
    cid = svg.clip(F)
    seams, grain = K.wood(-1500, -2200, 1500, 2200, plank=210, seed=S("tt", v, "w"), w=2.6 * lw)
    svg.ink(seams, K.INK, 0.75, clip=cid)
    svg.ink(grain, K.FINE if v != "mahogany" else C.RED, 0.6, clip=cid)
    svg.poly(np.array([[-1500, -2200], [-200, -2200], [-900, 2200], [-1500, 2200]]), sh, op=0.35, clip=cid)
    svg.poly(np.array([[200, -2200], [1500, -2200], [1500, 600]]), C.GOLD_LT, op=0.22, clip=cid)


def under_table(svg, _=None):
    """Dark under-the-table space with chair and table legs."""
    svg.poly(np.array([[-1500, -2200], [1500, -2200], [1500, 2200], [-1500, 2200]]), C.COBALT_DK)
    for k, x in enumerate((-900, -300, 500, 1100)):
        _shp(svg, np.array([[x - 50, -2200], [x + 50, -2200], [x + 36, 2200], [x - 36, 2200]]), C.RED_SH,
             seed=S("ut", k), w=4.0, shades=[(np.array([[x, -2200], [x + 50, -2200], [x + 36, 2200], [x, 2200]]), K.FINE, 0.6)])
    _shp(svg, np.array([[-1500, -2200], [1500, -2200], [1500, -1700], [-1500, -1600]]), C.RED_SH, seed=S("ut", "top"), w=4.0)

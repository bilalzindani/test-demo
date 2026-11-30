"""Cast for 'The Man Who Sold the Eiffel Tower'.

Victor Lustig  — the thin one: top hat, waxed upturned moustache, long hooked
                 nose, long chin, gold tooth, cheek scar.  Faces right.
André Poisson  — the huge one: bald dome, pale walrus moustache, giant jowls and
                 chins, loud red plaid.  Faces left.
Madame Poisson — the short one: cloche hat with a huge plume, needle nose up,
                 lorgnette, fox stole.  Faces left.
Extras         — five scrap dealers, a gendarme, a second buyer (fewer marks).

Every part draws in its own local frame with its pivot at (0, 0).
"""
from __future__ import annotations

import math

import numpy as np

from kit import ink as K
from kit import face as FC
from kit.hands import hand as draw_hand
from . import palette as C

SKINPAL = dict(white=C.LILAC, skin=C.SKIN, skin_sh=C.SKIN_SH, pupil=K.INK, teeth="#f3ecf4",
               tongue=C.RED_LT, gum=C.RED_LT)


def half(p, q, side=1, big=3000.0):
    """Polygon of the half-plane on one side of the line p->q (hard light edge)."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    d = (q - p) / (np.linalg.norm(q - p) + 1e-9)
    n = np.array([-d[1], d[0]]) * side
    return np.array([p - d * big, q + d * big, q + d * big + n * big, p - d * big + n * big])


def S(*k):
    return K.seed_of(*k)


# ======================================================================
#                                LUSTIG
# ======================================================================
LUSTIG_EXPR = {
    "neutral": dict(lid=0.42, look=(0.5, 0.05), brow=0, mouth="smirk", jaw=0),
    "blink":   dict(closed=True, brow=0, mouth="smirk", jaw=0),
    "talk":    dict(lid=0.36, look=(0.6, 0.0), brow=4, mouth="open", jaw=22),
    "talk2":   dict(lid=0.4, look=(0.5, 0.1), brow=2, mouth="open", jaw=12),
    "smug":    dict(lid=0.55, look=(0.7, -0.1), brow=10, brow_tilt=6, mouth="grin", jaw=14),
    "anger":   dict(lid=0.5, look=(0.5, 0.0), brow=-16, brow_tilt=-30, mouth="snarl", jaw=12,
                    pupil=0.5, nostril=1, tilt=26),
    "shock":   dict(disc=True, look=(0.0, 0.0), brow=26, mouth="gape", jaw=62),
    "sorrow":  dict(lid=0.6, look=(0.2, 0.7), brow=4, brow_tilt=0, mouth="frown", jaw=0, tilt=-18, sad=True),
    "whisper": dict(lid=0.5, look=(1.0, 0.1), brow=6, brow_tilt=4, mouth="o", jaw=8),
    "joy":     dict(happy=True, brow=12, mouth="grin", jaw=26),
    "wink":    dict(lid=0.5, look=(0.7, 0.0), brow=10, brow_tilt=6, mouth="grin", jaw=12, wink=True),
}


def lustig_head(svg, expr="neutral"):
    E = LUSTIG_EXPR[expr]
    pal = SKINPAL
    jaw = E.get("jaw", 0)
    W = K.jaw_warp(mouth_y=-150, drop=jaw, x_c=95, half_w=105, chin_y=-40, soft=18)
    lw = svg.lw

    # ---------------- hat brim (back half) -------------------------------
    hat_rot = 7.0
    hat_about = (10, -390)
    def H(P):
        return K.transform(P, rot=hat_rot, about=hat_about)
    brim_back = H(K.arc(5, -392, 212, 40, 180, 360, 24))
    brim_back = np.vstack([brim_back, H(K.arc(5, -380, 150, 26, 0, -180, 16))])
    svg.shape(brim_back, C.NOIR, seed=S("L", "brimb"), w=3.2)

    # ---------------- neck ----------------------------------------------
    neck = W(np.array([[-62, 40], [-70, -60], [-60, -110], [40, -95], [62, -40], [55, 40]]))
    svg.shape(neck, C.SKIN, seed=S("L", "neck"), w=3.4,
              shades=[(half([-90, -20], [80, 10], -1), C.SKIN_SH)])
    svg.fline(W(np.array([[42, -40], [50, -20], [44, 0]])), seed=S("L", "adam"))

    # ---------------- head mass -------------------------------------------
    head = np.array([
        [-55, -95], [-110, -150], [-150, -215], [-168, -300], [-160, -385], [-120, -455],
        [-40, -490], [60, -488], [130, -455], [158, -395], [166, -345], [160, -318],
        [150, -300], [152, -262], [146, -228], [150, -196], [168, -170], [164, -146],
        [154, -124], [152, -96], [142, -56], [120, -28], [92, -28], [66, -46], [30, -72],
    ])
    head = W(head)
    shades = [
        (half([-200, -170], [-60, -480], -1), C.SKIN_SH),              # back of skull
        (np.array([[-112, -222], [-30, -196], [44, -176], [30, -146], [-40, -160], [-100, -186]]), C.SKIN_SH),  # hollow cheek
    ]
    if jaw < 30:
        shades.append((W(np.array([[72, -136], [120, -138], [116, -128], [78, -127]])), C.SKIN_SH))
    lights = [
        (np.array([[-42, -262], [-6, -260], [14, -250], [-18, -244], [-46, -250]]), C.SKIN_LT),  # cheekbone
        (W(np.array([[110, -86], [136, -84], [132, -58], [112, -52]])), C.SKIN_LT),             # chin tip
        (np.array([[20, -360], [110, -352], [140, -330], [60, -336]]), C.SKIN_LT),               # brow ridge
    ]
    svg.shape(head, C.SKIN, seed=S("L", "head"), w=4.0, shades=shades + lights)

    # ---------------- ear -------------------------------------------------
    ear = np.array([[-98, -300], [-140, -312], [-158, -280], [-150, -232], [-128, -205],
                    [-104, -210], [-96, -240]])
    svg.shape(ear, C.SKIN, seed=S("L", "ear"), w=3.2,
              shades=[(np.array([[-140, -290], [-118, -290], [-112, -240], [-130, -226]]), C.SKIN_SH)])
    svg.line([[-120, -292], [-142, -282], [-140, -250], [-124, -234]], 2.4, seed=S("L", "earin"),
             taper=(4, 6))
    svg.fline([[-128, -270], [-118, -262], [-126, -250]], seed=S("L", "earin2"))

    # ---------------- hair: slick black temples + sideburn ----------------
    hair = np.array([[-165, -350], [-150, -395], [-60, -402], [10, -392], [-30, -374],
                     [-70, -366], [-80, -340], [-78, -290], [-76, -248], [-84, -226],
                     [-94, -250], [-98, -300], [-126, -318], [-150, -300], [-166, -322]])
    svg.shape(K.barbed(hair, seed=S("L", "hairb"), barb=4, spacing=6, frac=(0.55, 0.75)),
              C.NOIR, seed=S("L", "hair"), w=2.6, smooth=False)
    for k in range(3):
        svg.line([[-150 + k * 22, -385 + k * 3], [-110 + k * 24, -383 + k * 2], [-80 + k * 20, -372]],
                 1.6, seed=S("L", "sheen", k), color=C.NOIR_LT, taper=(6, 6))

    # ---------------- wrinkles, scar, pores --------------------------------
    for k, y in enumerate((-352, -342)):
        svg.fline([[0, y + 4], [55, y - 2], [120, y + 2]], seed=S("L", "fw", k))
    # deep nose-to-jowl fold
    svg.line(W(np.array([[112, -196], [86, -178], [70, -150], [72, -118]])), 3.0,
             seed=S("L", "fold"), taper=(4, 10))
    svg.fline(W(np.array([[-20, -205], [10, -160], [30, -112]])), seed=S("L", "fold2"))
    # scar on the cheek: slash with stitch ticks
    svg.fline([[-60, -220], [-20, -186]], seed=S("L", "scar"), w=2.2)
    for k in range(4):
        p = K.lerp([-60, -220], [-20, -186], 0.15 + 0.22 * k)
        svg.fline([p + [-5, 6], p + [5, -6]], seed=S("L", "stitch", k), w=1.4)
    # chin crease and stubble bristles
    svg.fline(W(np.array([[88, -78], [104, -86], [122, -80]])), seed=S("L", "chin"))
    rng = np.random.default_rng(S("L", "stub"))
    jawzone = W(np.array([[-40, -120], [40, -60], [120, -40], [140, -80], [60, -100], [-20, -150]]))
    svg.ticks_in(jawzone, 22, seed=S("L", "stubt"), length=6, angle=100, spread=20, w=1.3)
    svg.dots_in(np.array([[-60, -280], [0, -270], [10, -230], [-60, -235]]), 7, seed=S("L", "pores"),
                r=1.3)

    # ---------------- eyes + brows -----------------------------------------
    up = E.get("brow", 0)
    bt = E.get("brow_tilt", 0)
    eyekw = dict(pal=pal, look=E.get("look", (0.4, 0)), lid=E.get("lid", 0.42),
                 tilt=E.get("tilt", 0), pupil=E.get("pupil", 1.0), disc=E.get("disc", False),
                 closed=E.get("closed", False), happy=E.get("happy", False), inner=1)
    if E.get("tilt") is None and bt < 0:
        eyekw["tilt"] = -bt * 0.6
    FC.eye(svg, 36, -292, 27, 15, seed=S("L", "eyeN"), bags=2, **eyekw)
    if E.get("wink"):
        FC.eye(svg, 120, -296, 19, 13, seed=S("L", "eyeF"), bags=1, closed=True, pal=pal, inner=-1)
    else:
        kw2 = dict(eyekw)
        kw2["inner"] = -1
        if "tilt" in kw2:
            kw2["tilt"] = -kw2["tilt"]
        FC.eye(svg, 120, -296, 19, 13, seed=S("L", "eyeF"), bags=1, **kw2)
    # brows: sly arches; tilt>0 raises outer ends, <0 drives inner ends down
    nb = np.array([[0, -320], [32, -336 - 4], [66, -330]], float)
    fb = np.array([[100, -332], [124, -338], [146, -326]], float)
    nb[:, 1] -= up
    fb[:, 1] -= up
    nb[2, 1] += -bt * 0.8 if bt < 0 else 0
    nb[0, 1] -= bt * 0.6 if bt > 0 else -bt * -0.2
    fb[0, 1] += -bt * 0.8 if bt < 0 else 0
    fb[2, 1] -= bt * 0.5 if bt > 0 else 0
    if E.get("sad"):   # sorrow: inner ends up, outer ends down
        nb[2, 1] -= 16
        fb[0, 1] -= 16
        nb[0, 1] += 8
        fb[2, 1] += 8
    FC.brow(svg, nb, seed=S("L", "browN"), kind="solid", w=7.5, color=C.NOIR)
    FC.brow(svg, fb, seed=S("L", "browF"), kind="solid", w=6.0, color=C.NOIR)

    # ---------------- nose: long and hooked ---------------------------------
    nose = np.array([[84, -306], [104, -300], [128, -268], [158, -236], [186, -212], [184, -194],
                     [166, -186], [140, -190], [122, -182], [100, -188], [92, -208], [90, -250]])
    fl = E.get("nostril", 0)
    if fl:
        nose = nose + np.array([[0, 0]] * 6 + [[0, 3], [0, 4], [-8, 6], [-10, 4], [-6, 0], [0, 0]])
    svg.shape(nose, C.SKIN, seed=S("L", "nose"), w=3.8,
              shades=[(np.array([[95, -200], [150, -200], [190, -190], [160, -170], [100, -175]]), C.SKIN_SH),
                      (half([96, -300], [160, -186], 1), C.SKIN_SH, 0.0),
                      (np.array([[104, -294], [116, -292], [150, -246], [172, -224], [160, -222], [124, -258]]),
                       C.SKIN_LT)])
    svg.line([[118, -200], [130, -192 - fl * 3], [146, -196]], 2.6 + fl, seed=S("L", "nostril"),
             taper=(3, 3))
    svg.dots_in(np.array([[130, -240], [170, -218], [176, -205], [140, -210]]), 6, seed=S("L", "npores"),
                r=1.2)

    # ---------------- mouth ------------------------------------------------
    m = E.get("mouth", "smirk")
    glints = []
    if m == "smirk":
        FC.mouth(svg, "smirk", 92, -150, 80, seed=S("L", "mouth"), pal=pal, curve=1,
                 corners=(-2, 7))
    elif m == "frown":
        FC.mouth(svg, "frown", 92, -146, 70, seed=S("L", "mouth"), pal=pal, curve=-6,
                 corners=(-8, -8))
    elif m == "o":
        FC.mouth(svg, "o", 104, -152, 52, seed=S("L", "mouth"), pal=pal, open_h=jaw + 8)
    elif m == "open":
        glints = FC.mouth(svg, "open", 94, -152, 78, seed=S("L", "mouth"), pal=pal, open_h=jaw,
                          gold=2, upper_n=7, lower_n=6, tooth_h=9)
    elif m == "grin":
        glints = FC.mouth(svg, "grin", 92, -158, 104, seed=S("L", "mouth"), pal=pal, open_h=jaw + 6,
                          curve=10, corners=(14, 20), gold=3, upper_n=9, lower_n=8, tooth_h=12,
                          gums=True)
    elif m == "snarl":
        FC.mouth(svg, "snarl", 94, -150, 84, seed=S("L", "mouth"), pal=pal, open_h=jaw + 4,
                 corners=(-8, -6), upper_n=8, lower_n=7, tooth_h=8)
    elif m == "gape":
        glints = FC.mouth(svg, "gape", 92, -150, 70, seed=S("L", "mouth"), pal=pal, open_h=jaw,
                          gold=2, upper_n=6, lower_n=6, tooth_h=11)

    # ---------------- moustache: solid black, barbed, waxed tips curling up ----
    lift = 10 if m == "grin" else (4 if m in ("open", "gape") else 0)
    droop = 6 if m == "frown" else 0
    ms = np.array([
        [104, -186], [70, -176], [40, -172 + droop], [6, -178 + droop], [-22, -196 + droop],
        [-38, -218], [-30, -232], [-22, -222], [-28, -210], [-6, -192], [30, -186], [66, -190],
        [102, -196], [140, -194], [170, -190], [196, -204], [214, -228], [222, -238], [214, -244],
        [204, -228], [186, -202], [160, -178], [130, -172],
    ], float)
    ms[:, 1] -= lift
    ms = K.barbed(ms, seed=S("L", "mstb"), barb=3.5, spacing=6.0, frac=(0.0, 0.12))
    svg.shape(ms, C.NOIR, seed=S("L", "mst"), w=2.4, smooth=True, jitter=0.3)
    svg.line([[40, -182 - lift], [80, -186 - lift], [120, -186 - lift]], 1.5, seed=S("L", "mstsh"),
             color=C.NOIR_LT, taper=(8, 8))

    # ---------------- top hat ------------------------------------------------
    crown = H(np.array([[-148, -392], [-150, -560], [-160, -690], [-150, -712], [0, -726],
                        [150, -716], [168, -694], [152, -560], [148, -392], [0, -378]]))
    svg.shape(crown, C.NOIR, seed=S("L", "crown"), w=3.8,
              shades=[(H(np.array([[-112, -400], [-86, -400], [-92, -700], [-120, -702]])), C.NOIR_LT),
                      (H(np.array([[-70, -400], [-62, -400], [-66, -706], [-76, -706]])), C.NOIR_LT)])
    band = H(np.array([[-149, -392], [-150, -452], [0, -440], [151, -452], [148, -392], [0, -380]]))
    svg.shape(band, C.RED_SH, seed=S("L", "band"), w=3.0)
    top = H(K.ellipse(4, -712, 158, 22, n=24))
    svg.shape(top, C.NOIR_LT, seed=S("L", "top"), w=3.0)
    brim_front = np.vstack([H(K.arc(5, -392, 212, 40, 0, 180, 26)),
                            H(K.arc(5, -380, 150, 24, 180, 0, 18))])
    svg.shape(brim_front, C.NOIR, seed=S("L", "brimf"), w=3.6,
              shades=[(H(np.array([[-210, -392], [-120, -372], [-60, -362], [-150, -384]])), C.NOIR_LT)])
    return glints


# ----------------------------------------------------------------------
def lustig_body(svg, pose="stand"):
    """Torso + legs.  Pivot (0,0) = hips centre.  Neck socket at (0,-560)."""
    lw = svg.lw
    if pose in ("stand", "sneakA", "sneakB"):
        lean = {"stand": 0, "sneakA": 1, "sneakB": 1}[pose]
        # legs: long, thin, striped trousers, spats
        if pose == "stand":
            legs = [((-46, 0), (-56, 430), (-60, 800)), ((40, 0), (52, 430), (66, 800))]
        elif pose == "sneakA":
            legs = [((-40, 0), (-140, 380), (-190, 740)), ((40, 0), (120, 330), (90, 730))]
        else:
            legs = [((-40, 0), (-60, 400), (-110, 760)), ((40, 0), (170, 360), (250, 700))]
        for i, (a, b, c) in enumerate(legs):
            a, b, c = map(np.array, (a, b, c))
            d1 = (b - a) / np.linalg.norm(b - a)
            n1 = np.array([-d1[1], d1[0]])
            d2 = (c - b) / np.linalg.norm(c - b)
            n2 = np.array([-d2[1], d2[0]])
            leg = np.array([a + n1 * 50, b + n1 * 36, c + n2 * 30, c - n2 * 30, b - n1 * 36, a - n1 * 52])
            sh = C.NOIR if i == 0 else C.COBALT_DK
            svg.shape(leg, sh, seed=S("L", "leg", pose, i), w=3.4,
                      shades=[(half(a + n1 * 10, c + n2 * 6, 1), C.NOIR, 0.55)])
            # pinstripes: fine pale dashed lines along the leg
            for k in (-16, 8):
                P = [a + n1 * k, b + n1 * k * 0.8, c + n2 * k * 0.7]
                svg.ink(K.dash_rows(0, 0, 0, 0)[:0])
                pts = K.resample(K.cr(np.array(P, float), step=2), 14)
                dashes = [K.stroke([pts[j], pts[j + 1] * 0.55 + pts[j] * 0.45], 1.3 * lw,
                                   seed=S("L", "pin", pose, i, k, j), taper=(2, 2))
                          for j in range(0, len(pts) - 1, 1)]
                svg.polys(dashes, C.LILAC_SH, 0.55)
            # shoe + spat
            foot_dir = 1 if i == 1 or pose == "stand" else 1
            shoe = np.array([c + [-34, -10], c + [-30, 26], c + [70 * foot_dir, 34], c + [96 * foot_dir, 22],
                             c + [80 * foot_dir, 0], c + [20, -18]])
            spat = np.array([c + [-32, -52], c + [-36, 4], c + [40, 10], c + [44, -48]])
            svg.shape(shoe, C.NOIR, seed=S("L", "shoe", pose, i), w=3.2,
                      shades=[(np.array([c + [10, -12], c + [70, -2], c + [80, 6], c + [20, 4]]), C.NOIR_LT)])
            svg.shape(spat, C.LILAC, seed=S("L", "spat", pose, i), w=3.0,
                      shades=[(half(c + [10, -60], c + [30, 20], 1), C.LILAC_SH)])
            for k in range(3):
                svg.poly(K.ellipse(c[0] + 26, c[1] - 40 + k * 15, 3.5, 3.5, n=8), C.GOLD)
    if pose == "sit":
        # seated, legs crossed (thin legs folded toward +x)
        for i, (hip, knee, foot) in enumerate((((-30, 0), (330, 40), (320, 430)), ((30, -20), (360, 0), (470, 260)))):
            hip, knee, foot = map(np.array, (hip, knee, foot))
            d1 = (knee - hip) / np.linalg.norm(knee - hip)
            n1 = np.array([-d1[1], d1[0]])
            d2 = (foot - knee) / np.linalg.norm(foot - knee)
            n2 = np.array([-d2[1], d2[0]])
            leg = np.array([hip + n1 * 58, knee + n1 * 44 + d1 * 20, foot + n2 * 30, foot - n2 * 30, knee - n1 * 40,
                            hip - n1 * 58])
            svg.shape(leg, C.NOIR if i == 0 else C.COBALT_DK, seed=S("L", "sitleg", i), w=3.4)
            shoe = np.array([foot + [-30, -10], foot + [-26, 24], foot + [80, 30], foot + [100, 16], foot + [70, -6]])
            svg.shape(shoe, C.NOIR, seed=S("L", "sitshoe", i), w=3.0)
            spat = np.array([foot + [-30, -50], foot + [-34, 6], foot + [36, 10], foot + [40, -46]])
            svg.shape(spat, C.LILAC, seed=S("L", "sitspat", i), w=2.8)
    # coat tails (behind torso)
    tails = np.array([[-100, -60], [-130, 200], [-120, 330], [-60, 300], [0, 120], [60, 300],
                      [118, 320], [124, 200], [96, -60]])
    if pose == "sit":
        tails = np.array([[-100, -60], [-150, 60], [-90, 90], [96, 60], [96, -60]])
    svg.shape(tails, C.COBALT_DK, seed=S("L", "tails"), w=3.4,
              shades=[(half([-140, 330], [40, -80], 1), C.NOIR, 0.6)])
    # torso: long, narrow, cinched waist
    torso = np.array([[-96, 20], [-108, -200], [-128, -420], [-150, -505], [-120, -550],
                      [-40, -572], [40, -572], [118, -550], [146, -505], [124, -420],
                      [104, -200], [92, 20], [0, 34]])
    svg.shape(torso, C.COBALT_DK, seed=S("L", "torso"), w=4.0,
              shades=[(half([-60, 40], [-140, -520], -1), C.NOIR, 0.55),
                      (np.array([[60, -540], [120, -530], [110, -300], [80, -260]]), C.COBALT_SH)])
    # shirt front + wing collar
    shirt = np.array([[-40, -560], [40, -560], [36, -330], [0, -250], [-36, -330]])
    svg.shape(shirt, C.LILAC, seed=S("L", "shirt"), w=3.0,
              shades=[(half([0, -560], [0, -250], 1), C.LILAC_SH)])
    for k in range(3):
        svg.poly(K.ellipse(0, -480 + k * 60, 5, 5, n=8), C.GOLD)
        svg.ink(K.outline(K.ellipse(0, -480 + k * 60, 5, 5, n=8), 1.4 * lw, seed=S("L", "stud", k)))
    # lapels: black satin, peaked
    lapL = np.array([[-40, -560], [-100, -540], [-96, -470], [-70, -420], [-36, -330]])
    lapR = np.array([[40, -560], [100, -540], [96, -470], [70, -420], [36, -330]])
    svg.shape(lapL, C.NOIR, seed=S("L", "lapL"), w=3.0)
    svg.shape(lapR, C.NOIR, seed=S("L", "lapR"), w=3.0,
              shades=[(np.array([[50, -550], [90, -536], [80, -480], [56, -440]]), C.NOIR_LT)])
    # red carnation in buttonhole
    car = K.blob(-74, -470, 17, seed=S("L", "carn"), lump=0.35, n=10)
    svg.shape(K.barbed(car, seed=S("L", "carnb"), barb=4, spacing=5), C.RED, seed=S("L", "carn2"), w=2.2,
              shades=[(half([-90, -450], [-60, -490], 1), C.RED_SH)])
    svg.fline([[-80, -474], [-72, -466], [-66, -476]], seed=S("L", "carnl"))
    # coat buttons and seams
    svg.fline([[-30, -320], [-20, -160], [-10, 10]], seed=S("L", "seam"))
    for k in range(2):
        svg.shape(K.ellipse(-24, -300 + k * 70, 7, 7, n=10), C.NOIR, seed=S("L", "btn", k), w=1.8)
    svg.ink([K.tick([-60, -150], 80, 30, 1.6 * lw, seed=S("L", "fold1")),
             K.tick([70, -120], 100, 26, 1.6 * lw, seed=S("L", "fold2"))])


def lustig_uarm(svg, side="near"):
    """Upper sleeve: shoulder pivot (0,0), elbow at (0,250)."""
    col = C.COBALT_DK if side == "near" else C.NOIR
    arm = np.array([[-46, -30], [0, -50], [46, -28], [40, 120], [36, 262], [0, 280], [-38, 262], [-44, 120]])
    svg.shape(arm, col, seed=S("L", "uarm", side), w=3.6,
              shades=[(half([20, -40], [10, 280], 1), C.NOIR, 0.55)])
    svg.fline([[-20, 200], [0, 214], [22, 206]], seed=S("L", "uarmf", side))


def lustig_farm(svg, side="near"):
    """Forearm sleeve with shirt cuff: elbow pivot (0,0), wrist at (0,230)."""
    col = C.COBALT_DK if side == "near" else C.NOIR
    arm = np.array([[-40, -24], [0, -40], [40, -24], [34, 120], [30, 206], [-30, 206], [-36, 120]])
    svg.shape(arm, col, seed=S("L", "farm", side), w=3.6,
              shades=[(half([16, -30], [8, 210], 1), C.NOIR, 0.55)])
    cuff = np.array([[-30, 198], [30, 198], [28, 238], [-28, 238]])
    svg.shape(cuff, C.LILAC, seed=S("L", "cuff", side), w=2.8,
              shades=[(half([10, 190], [6, 240], 1), C.LILAC_SH)])
    svg.shape(K.ellipse(-8, 218, 6, 6, n=8), C.GOLD, seed=S("L", "link", side), w=1.6)
    svg.fline([[-20, 60], [-4, 70], [14, 62]], seed=S("L", "farmf", side))


LUSTIG_HAND = dict(scale=1.0, finger_w=15.0, palm_w=58, long=1.15, ring="pinky")


def lustig_hand(svg, pose="open", side="near"):
    lit = side == "near"
    return draw_hand(svg, pose=pose, lit=lit, seed=S("L", "hand", side), flip=True, **LUSTIG_HAND)


# ======================================================================
#                                POISSON
# ======================================================================
POISSON_EXPR = {
    "neutral": dict(lid=0.45, look=(-0.5, 0.05), brow=0, mouth="hidden", jaw=0),
    "blink":   dict(closed=True, brow=0, mouth="hidden", jaw=0),
    "talk":    dict(lid=0.4, look=(-0.6, 0.0), brow=6, mouth="open", jaw=26),
    "talk2":   dict(lid=0.42, look=(-0.5, 0.1), brow=3, mouth="open", jaw=14),
    "joy":     dict(happy=True, brow=18, mouth="laugh", jaw=70, cheek=14),
    "smug":    dict(lid=0.6, look=(-0.8, -0.1), brow=12, brow_tilt=8, mouth="grin", jaw=12, cheek=12),
    "shock":   dict(disc=True, brow=34, mouth="gape", jaw=86),
    "anger":   dict(lid=0.52, look=(-0.6, 0.0), brow=-14, brow_tilt=-26, mouth="snarl", jaw=18,
                    pupil=0.5, tilt=24),
    "grief":   dict(lid=0.72, look=(-0.2, 0.9), brow=4, sad=True, mouth="frown", jaw=0, tilt=-16),
    "greedy":  dict(lid=0.25, look=(-0.9, 0.0), brow=14, mouth="lick", jaw=22, cheek=6),
    "chomp":   dict(lid=0.35, look=(-0.7, 0.0), brow=-4, brow_tilt=-8, mouth="clench", jaw=6),
}


def poisson_head(svg, expr="neutral"):
    E = POISSON_EXPR[expr]
    pal = SKINPAL
    jaw = E.get("jaw", 0)
    ck = E.get("cheek", 0)
    W = K.jaw_warp(mouth_y=-150, drop=jaw, x_c=-70, half_w=190, chin_y=10, soft=26)

    # ---------- head mass: bald dome, giant jowls, stacked chins ---------------
    head = np.array([
        [-120, 22], [-222, -18], [-276, -88], [-288, -160], [-266, -224], [-238, -262],
        [-214, -300], [-214, -352], [-196, -422], [-138, -480], [-48, -510], [52, -512],
        [140, -482], [198, -420], [226, -352], [242, -292], [266, -230], [282, -150],
        [266, -70], [216, -8], [128, 28], [10, 42]])
    head = W(head)
    shades = [
        (half([150, 40], [200, -500], 1), C.SKIN_SH),                         # back of head
        (W(np.array([[-290, -70], [-150, -30], [40, -20], [220, -50], [260, 60], [-290, 60]])), C.SKIN_SH),  # under jowls
        (np.array([[-215, -335], [-140, -320], [20, -318], [120, -330], [120, -300], [-200, -300]]), C.SKIN_SH, 0.0),
    ]
    lights = [
        (np.array([[-150, -470], [-60, -505], [30, -508], [-30, -470], [-110, -450]]), C.SKIN_LT),   # dome
        (np.array([[-262, -200], [-236, -206], [-230, -170], [-258, -160]]), C.SKIN_LT),            # front cheek
        (W(np.array([[-250, -110], [-206, -96], [-222, -70], [-262, -84]])), C.SKIN_LT),             # jowl
    ]
    svg.shape(head, C.SKIN, seed=S("P", "head"), w=4.4, shades=shades + lights)
    # dome glint
    svg.poly(K.sparkle(-60, -488, 22, thin=0.18, rot=12), C.LILAC_LT)

    # ---------- ear (big, fleshy) on the back side ----------------------------
    ear = np.array([[196, -330], [242, -342], [266, -300], [262, -236], [238, -196], [206, -200],
                    [196, -250]])
    svg.shape(ear, C.SKIN, seed=S("P", "ear"), w=3.4,
              shades=[(np.array([[214, -320], [244, -310], [244, -240], [218, -224]]), C.SKIN_SH)])
    svg.line([[228, -318], [252, -300], [250, -250], [232, -228]], 2.6, seed=S("P", "earin"), taper=(4, 6))
    svg.fline([[226, -280], [238, -266], [228, -252]], seed=S("P", "earin2"))

    # ---------- pale fringe of hair, barbed --------------------------------------
    fr = np.array([[150, -420], [210, -400], [262, -352], [282, -280], [272, -200], [248, -160],
                   [232, -190], [246, -250], [238, -320], [196, -362], [150, -380]])
    svg.shape(K.barbed(fr, seed=S("P", "frb"), barb=7, spacing=7, frac=(0.0, 0.6)), C.LILAC,
              seed=S("P", "fr"), w=2.6, smooth=False,
              shades=[(half([200, -420], [280, -200], 1), C.LILAC_SH)])
    fr2 = np.array([[-212, -330], [-238, -350], [-246, -300], [-230, -276], [-214, -292]])
    svg.shape(K.barbed(fr2, seed=S("P", "fr2b"), barb=5, spacing=6), C.LILAC, seed=S("P", "fr2"), w=2.2,
              smooth=False)

    # ---------- skull wrinkles (follow the dome), pores, stubble ---------------
    for k, (y, a) in enumerate(((-392, 0.0), (-372, 6), (-352, 10))):
        svg.fline([[-170 + a, y + 18], [-80, y - 4], [20, y - 6], [100, y + 6]], seed=S("P", "fw", k), w=2.0)
    svg.dots_in(W(np.array([[-240, -200], [-160, -200], [-150, -120], [-230, -110]])), 14,
                seed=S("P", "pore1"), r=1.5)
    svg.ticks_in(W(np.array([[-200, -90], [-60, -60], [120, -70], [180, -120], [60, -110], [-150, -130]])),
                 40, seed=S("P", "stub"), length=7, angle=95, spread=25, w=1.4)

    # ---------- eyes (tiny), stacked bags, bushy pale brows ------------------------
    up = E.get("brow", 0) + ck * 0.3
    bt = E.get("brow_tilt", 0)
    ey = -300 - ck * 0.6
    ekw = dict(pal=pal, look=E.get("look", (-0.5, 0)), lid=E.get("lid", 0.45), tilt=E.get("tilt", 0),
               pupil=E.get("pupil", 1.0), disc=E.get("disc", False), closed=E.get("closed", False),
               happy=E.get("happy", False))
    FC.eye(svg, 34, ey, 24, 14, seed=S("P", "eyeN"), bags=3, inner=-1, **ekw)
    kw2 = dict(ekw)
    kw2["tilt"] = -kw2["tilt"]
    FC.eye(svg, -116, ey - 4, 18, 12, seed=S("P", "eyeF"), bags=2, inner=1, **kw2)
    nb = np.array([[78, -334], [40, -350], [-2, -340]], float)
    fb = np.array([[-80, -344], [-116, -352], [-150, -340]], float)
    nb[:, 1] -= up
    fb[:, 1] -= up
    if bt < 0:
        nb[2, 1] -= bt * 0.9
        fb[0, 1] -= bt * 0.9
    elif bt > 0:
        nb[0, 1] -= bt
        fb[2, 1] -= bt
    if E.get("sad"):
        nb[2, 1] -= 18
        fb[0, 1] -= 18
        nb[0, 1] += 8
        fb[2, 1] += 8
    FC.brow(svg, nb, seed=S("P", "browN"), kind="bushy", w=20, color=C.LILAC, barb=6)
    FC.brow(svg, fb, seed=S("P", "browF"), kind="bushy", w=16, color=C.LILAC, barb=5)

    # ---------- bulbous nose ---------------------------------------------------------
    nose = np.array([[-48, -290], [-66, -268], [-96, -258], [-142, -260], [-176, -238], [-184, -204],
                     [-168, -174], [-130, -164], [-98, -172], [-72, -166], [-46, -180], [-38, -212],
                     [-36, -258]])
    svg.shape(nose, C.SKIN, seed=S("P", "nose"), w=4.0,
              shades=[(np.array([[-190, -190], [-40, -196], [-30, -150], [-190, -150]]), C.SKIN_SH),
                      (np.array([[-60, -300], [-40, -300], [-36, -200], [-56, -210], [-64, -260]]), C.SKIN_SH),
                      (np.array([[-160, -238], [-132, -248], [-122, -230], [-148, -220]]), C.SKIN_LT),
                      (np.array([[-74, -292], [-64, -292], [-70, -262], [-80, -262]]), C.SKIN_LT)])
    svg.line([[-130, -182], [-112, -176], [-98, -184]], 3.0, seed=S("P", "nostril"), taper=(3, 3))
    svg.line([[-48, -196], [-58, -184], [-74, -182]], 2.4, seed=S("P", "nostril2"), taper=(3, 3))
    svg.dots_in(np.array([[-170, -236], [-110, -250], [-90, -200], [-170, -196]]), 12, seed=S("P", "npore"),
                r=1.4)
    # nose-to-jowl folds (deep)
    svg.line(W(np.array([[-178, -200], [-232, -150], [-246, -96], [-226, -48]])), 3.4, seed=S("P", "fold"),
             taper=(4, 12))
    svg.line(W(np.array([[-10, -190], [30, -150], [52, -96], [40, -50]])), 3.0, seed=S("P", "fold2"),
             taper=(4, 12))
    svg.fline(W(np.array([[60, -200], [100, -150], [120, -90]])), seed=S("P", "fold3"))

    # ---------- mouth --------------------------------------------------------------
    m = E.get("mouth", "hidden")
    lift = {"laugh": 26, "gape": 18, "grin": 22, "open": 6, "lick": 10, "snarl": 8, "clench": 6}.get(m, 0)
    if m == "open":
        FC.mouth(svg, "open", -70, -140, 120, seed=S("P", "mouth"), pal=pal, open_h=jaw, upper_n=8,
                 lower_n=7, tooth_h=10)
    elif m == "laugh":
        FC.mouth(svg, "gape", -70, -146, 170, seed=S("P", "mouth"), pal=pal, open_h=jaw, upper_n=10,
                 lower_n=9, tooth_h=14, gums=True)
    elif m == "gape":
        FC.mouth(svg, "gape", -70, -138, 110, seed=S("P", "mouth"), pal=pal, open_h=jaw, upper_n=7,
                 lower_n=7, tooth_h=12)
    elif m == "grin":
        FC.mouth(svg, "grin", -80, -126, 190, seed=S("P", "mouth"), pal=pal, open_h=jaw + 4, curve=10,
                 corners=(26, 20), upper_n=12, lower_n=10, tooth_h=11, gums=True)
    elif m == "snarl":
        FC.mouth(svg, "snarl", -70, -136, 130, seed=S("P", "mouth"), pal=pal, open_h=jaw, corners=(-10, -8),
                 upper_n=9, lower_n=8, tooth_h=9)
    elif m == "clench":
        FC.mouth(svg, "snarl", -70, -136, 130, seed=S("P", "mouth"), pal=pal, open_h=14, corners=(4, 4),
                 upper_n=9, lower_n=8, tooth_h=7)
    elif m == "lick":
        FC.mouth(svg, "open", -70, -140, 120, seed=S("P", "mouth"), pal=pal, open_h=jaw, upper_n=8,
                 lower_n=7, tooth_h=10)
        tongue = np.array([[-130, -128], [-150, -112], [-160, -94], [-146, -82], [-126, -96], [-112, -118]])
        svg.shape(tongue, C.RED_LT, seed=S("P", "tongue"), w=2.8,
                  shades=[(half([-150, -120], [-130, -84], 1), C.RED)])
    elif m == "frown":
        FC.mouth(svg, "frown", -70, -120, 90, seed=S("P", "mouth"), pal=pal, curve=-6, corners=(-10, -10))
    # ---------- walrus moustache: pale, barbed bottom edge -----------------------------
    ms = np.array([[-40, -186], [-6, -178], [34, -160], [62, -128], [74, -88], [60, -84],
                   [38, -106], [6, -122], [-34, -128], [-70, -124], [-110, -126], [-150, -122],
                   [-190, -104], [-222, -78], [-238, -88], [-232, -126], [-212, -160], [-180, -178],
                   [-140, -170], [-100, -172], [-70, -174]], float)
    ms[:, 1] -= lift
    if m == "frown":
        ms[[3, 4, 5, 12, 13, 14], 1] += 12
    ms = K.barbed(ms, seed=S("P", "msb"), barb=9, spacing=7.0, frac=(0.12, 0.72))
    svg.shape(ms, C.LILAC, seed=S("P", "ms"), w=3.0, smooth=False,
              shades=[(np.array([[-240, -132], [-60, -150], [80, -120], [80, -60], [-240, -60]]) - [0, lift],
                       C.LILAC_SH)])
    rng = np.random.default_rng(S("P", "mshr"))
    for k in range(11):
        f = k / 10
        top = K.lerp([-200, -170], [30, -166], f) + [0, -lift]
        bot = K.lerp([-226, -96], [66, -100], f) + [0, -lift + 10 * math.sin(math.pi * f)]
        mid = (top + bot) / 2 + [rng.uniform(-6, 6), 0]
        svg.fline([top, mid, bot], seed=S("P", "msh", k), w=1.5)
    # chin rolls (drawn as structure)
    svg.line(W(np.array([[-150, -50], [-90, -36], [-20, -40], [50, -58]])), 3.0, seed=S("P", "chin1"),
             taper=(10, 10))
    svg.line(W(np.array([[-120, -6], [-40, 8], [40, 4], [110, -18]])), 2.8, seed=S("P", "chin2"),
             taper=(10, 10))
    svg.fline(W(np.array([[-100, -70], [-60, -62], [-20, -66]])), seed=S("P", "chin3"))


def plaid(svg, region_F, x0, y0, x1, y1, *, seed, base=C.RED, step=58.0):
    """Window-pane plaid: broad cobalt bands + thin gold lines + dashed lilac
    over-check, all clipped to the garment fill."""
    cid = svg.clip(region_F)
    rng = np.random.default_rng(seed)
    x = x0 + rng.uniform(0, step)
    while x < x1:
        svg.poly(np.array([[x, y0], [x + step * 0.28, y0], [x + step * 0.28, y1], [x, y1]]), C.COBALT_SH,
                 op=0.32, clip=cid)
        svg.poly(np.array([[x + step * 0.55, y0], [x + step * 0.58, y0], [x + step * 0.58, y1],
                           [x + step * 0.55, y1]]), C.GOLD, op=0.9, clip=cid)
        x += step
    y = y0 + rng.uniform(0, step)
    while y < y1:
        svg.poly(np.array([[x0, y], [x1, y], [x1, y + step * 0.28], [x0, y + step * 0.28]]), C.COBALT_SH,
                 op=0.32, clip=cid)
        svg.poly(np.array([[x0, y + step * 0.55], [x1, y + step * 0.55], [x1, y + step * 0.58],
                           [x0, y + step * 0.58]]), C.GOLD, op=0.9, clip=cid)
        y += step
    return cid


def poisson_body(svg, pose="stand"):
    """Pivot = hips centre.  Head pivot at (10,-575)."""
    lw = svg.lw
    if pose == "stand":
        for i, (bx, fx) in enumerate(((-120, -150), (110, 130))):
            leg = np.array([[bx - 85, -20], [bx + 85, -20], [fx + 70, 250], [fx - 70, 250]])
            F = svg.shape(leg, C.RED, seed=S("P", "leg", i), w=3.8,
                          shades=[(half([bx + 20, -40], [fx + 10, 260], 1 if i else -1), C.RED_SH)])
            plaid(svg, F, bx - 120, -40, fx + 120, 260, seed=S("P", "legpl", i))
            shoe = np.array([[fx - 80, 236], [fx + 70, 236], [fx + 110 * (1 if i else -1) * 0 + 96, 270],
                             [fx + 70, 296], [fx - 90, 296], [fx - 100, 262]])
            svg.shape(shoe, C.NOIR, seed=S("P", "shoe", i), w=3.4,
                      shades=[(np.array([[fx - 40, 242], [fx + 40, 242], [fx + 30, 256], [fx - 40, 256]]), C.NOIR_LT)])
    # the belly: a huge egg
    torso = np.array([[-250, -520], [-310, -420], [-350, -250], [-350, -90], [-290, 10], [-150, 50],
                      [0, 60], [150, 50], [290, 10], [350, -90], [354, -250], [316, -420],
                      [250, -520], [120, -572], [-120, -572]])
    F = svg.shape(torso, C.RED, seed=S("P", "torso"), w=4.4,
                  shades=[(half([140, 80], [240, -560], 1), C.RED_SH),
                          (np.array([[-360, -40], [360, -40], [360, 80], [-360, 80]]), C.RED_SH)])
    plaid(svg, F, -380, -600, 380, 80, seed=S("P", "plaid"))
    svg.ink(K.outline(torso, 4.4 * lw, seed=S("P", "torso") + 1))
    # waistcoat (lilac medallions) showing in the open jacket
    vest = np.array([[-120, -560], [-150, -400], [-170, -200], [-150, -40], [-60, 20], [0, 26], [60, 20],
                     [150, -40], [170, -200], [150, -400], [120, -560]])
    VF = svg.shape(vest, C.LILAC, seed=S("P", "vest"), w=3.6,
                   shades=[(half([60, 30], [120, -560], 1), C.LILAC_SH),
                           (np.array([[-200, -60], [200, -60], [200, 40], [-200, 40]]), C.LILAC_SH)])
    vc = svg.clip(VF)
    rng = np.random.default_rng(S("P", "med"))
    for yy in range(-540, 40, 70):
        for xx in range(-160, 180, 70):
            ox = 35 if (yy // 70) % 2 else 0
            for kind, P in K.medallion(xx + ox, yy, 16, seed=int(rng.integers(1e9)), petals=6):
                col = C.COBALT if kind == "petal" else C.GOLD_SH
                svg.poly(P, col, op=0.55 if kind != "ring" else 0.0, clip=vc)
            svg.ink(K.outline(K.ellipse(xx + ox, yy, 16, 16, n=14), 1.2 * lw, seed=int(rng.integers(1e9))),
                    K.FINE, 0.5, clip=vc)
    svg.ink(K.outline(vest, 3.6 * lw, seed=S("P", "vest") + 1))
    for k in range(5):
        y = -460 + k * 95
        svg.shape(K.ellipse(0, y, 11, 11, n=10), C.GOLD, seed=S("P", "vb", k), w=2.0)
        # straining button gaps
        svg.fline([[-30, y - 12], [0, y + 2], [30, y - 12]], seed=S("P", "strain", k))
    # gold watch chain across the belly
    chain = K.resample(K.cr(np.array([[-150, -250], [-90, -190], [0, -170], [80, -186], [140, -230]], float),
                            step=2), 9)
    for k, p in enumerate(chain):
        svg.shape(K.ellipse(p[0], p[1], 6, 4, n=8, rot=30 * (k % 2)), C.GOLD, seed=S("P", "ch", k), w=1.5)
    svg.shape(K.ellipse(146, -238, 20, 20, n=14), C.GOLD, seed=S("P", "watch"), w=2.6,
              shades=[(half([130, -250], [160, -224], 1), C.GOLD_SH)])
    # lapels of the jacket
    lapL = np.array([[-120, -572], [-200, -520], [-200, -420], [-150, -400]])
    lapR = np.array([[120, -572], [200, -520], [200, -420], [150, -400]])
    for nm, lp in (("lapL", lapL), ("lapR", lapR)):
        F = svg.shape(lp, C.RED_SH, seed=S("P", nm), w=3.4)
    svg.ink([K.tick([-240, -200], 70, 40, 1.8 * lw, seed=S("P", "f1")),
             K.tick([250, -150], 110, 40, 1.8 * lw, seed=S("P", "f2")),
             K.tick([-200, -60], 20, 60, 1.8 * lw, seed=S("P", "f3"))])


def poisson_collar(svg):
    """Shirt collar + cobalt tie knot (under the chins).  Pivot = neck socket."""
    col = np.array([[-150, 30], [-170, -30], [-60, 0], [0, 40], [60, 0], [170, -30], [150, 30], [0, 70]])
    svg.shape(col, C.LILAC, seed=S("P", "collar"), w=3.2, shades=[(half([0, 0], [0, 80], 1), C.LILAC_SH)])
    tie = np.array([[-26, 34], [26, 34], [40, 120], [0, 150], [-40, 120]])
    svg.shape(tie, C.COBALT, seed=S("P", "tie"), w=3.0, shades=[(half([0, 30], [0, 150], 1), C.COBALT_SH)])
    svg.shape(K.ellipse(0, 40, 24, 16, n=12), C.COBALT_SH, seed=S("P", "knot"), w=2.6)


def poisson_uarm(svg, side="near"):
    arm = np.array([[-76, -40], [0, -64], [76, -40], [70, 120], [60, 226], [0, 248], [-60, 226], [-72, 120]])
    F = svg.shape(arm, C.RED if side == "near" else C.RED_SH, seed=S("P", "uarm", side), w=3.8,
                  shades=[(half([30, -60], [20, 250], 1), C.RED_SH)])
    plaid(svg, F, -100, -80, 100, 260, seed=S("P", "uapl", side))
    svg.ink(K.outline(arm, 3.8 * svg.lw, seed=S("P", "uarm", side) + 1))
    svg.fline([[-40, 170], [0, 190], [40, 176]], seed=S("P", "uaf", side))


def poisson_farm(svg, side="near"):
    arm = np.array([[-68, -34], [0, -56], [68, -34], [60, 110], [54, 196], [-54, 196], [-60, 110]])
    F = svg.shape(arm, C.RED if side == "near" else C.RED_SH, seed=S("P", "farm", side), w=3.8,
                  shades=[(half([26, -50], [20, 200], 1), C.RED_SH)])
    plaid(svg, F, -90, -70, 90, 210, seed=S("P", "fapl", side))
    svg.ink(K.outline(arm, 3.8 * svg.lw, seed=S("P", "farm", side) + 1))
    cuff = np.array([[-52, 186], [52, 186], [50, 226], [-50, 226]])
    svg.shape(cuff, C.LILAC, seed=S("P", "cuff", side), w=3.0, shades=[(half([20, 180], [16, 230], 1), C.LILAC_SH)])


POISSON_HAND = dict(scale=1.35, finger_w=22.0, palm_w=70, long=0.86, ring="ring")


def poisson_hand(svg, pose="open", side="near"):
    return draw_hand(svg, pose=pose, lit=side == "near", seed=S("P", "hand", side), flip=False, **POISSON_HAND)


# ======================================================================
#                             MADAME POISSON
# ======================================================================
MADAME_EXPR = {
    "neutral":  dict(lid=0.45, look=(-0.6, 0.0), brow=0, mouth="pursed"),
    "blink":    dict(closed=True, brow=0, mouth="pursed"),
    "suspect":  dict(lid=0.62, look=(-1.0, 0.1), brow=-8, brow_tilt=-20, mouth="pursed", squint=0.35, tilt=18),
    "sniff":    dict(closed=True, brow=12, mouth="pursed", nose_up=10),
    "shock":    dict(disc=True, brow=26, mouth="o", jaw=26),
    "smug":     dict(lid=0.6, look=(-0.7, -0.1), brow=10, brow_tilt=10, mouth="smile"),
    "talk":     dict(lid=0.42, look=(-0.6, 0.0), brow=4, mouth="open", jaw=16),
    "glare":    dict(lid=0.55, look=(0.9, 0.1), brow=-10, brow_tilt=-24, mouth="frown", tilt=22, pupil=0.6),
}


def madame_head(svg, expr="neutral", lorgnette=False):
    E = MADAME_EXPR[expr]
    pal = SKINPAL
    jaw = E.get("jaw", 0)
    W = K.jaw_warp(mouth_y=-120, drop=jaw, x_c=-60, half_w=80, chin_y=-40, soft=16)
    nu = E.get("nose_up", 0)
    # plume behind the hat (lilac ostrich feather)
    spine = np.array([[60, -330], [120, -420], [150, -520], [120, -600], [60, -640]], float)
    C_ = K.resample(K.cr(spine, step=2), 4)
    N_ = K.normals(C_)
    t = np.linspace(0, 1, len(C_))
    wid = 70 * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) ** 0.6 + 6
    plume = np.vstack([C_ + N_ * wid[:, None], (C_ - N_ * wid[:, None] * 0.7)[::-1]])
    plume = K.barbed(plume, seed=S("M", "plumeb"), barb=12, spacing=9, frac=(0.0, 1.0))
    svg.shape(plume, C.LILAC, seed=S("M", "plume"), w=2.6, smooth=False,
              shades=[(half([60, -330], [100, -640], 1), C.LILAC_SH)])
    svg.line(C_, 2.6, seed=S("M", "plumesp"), taper=(4, 20))
    for k in range(1, len(C_) - 1, 2):
        svg.fline([C_[k], C_[k] + N_[k] * wid[k] * 0.8 + [0, -6]], seed=S("M", "barbl", k), w=1.3)
    # head mass (short, wide jowls, small chin)
    head = W(np.array([[-40, -20], [-100, -40], [-150, -90], [-168, -150], [-160, -210], [-170, -260],
                       [-150, -320], [-80, -370], [20, -376], [110, -340], [150, -270], [150, -180],
                       [130, -100], [70, -40], [10, -10]]))
    svg.shape(head, C.SKIN, seed=S("M", "head"), w=3.8,
              shades=[(half([40, 0], [130, -360], 1), C.SKIN_SH),
                      (W(np.array([[-170, -70], [-40, -40], [110, -60], [110, 10], [-170, 10]])), C.SKIN_SH)])
    # double chin + jowl folds
    svg.line(W(np.array([[-110, -60], [-60, -40], [0, -44], [50, -62]])), 2.6, seed=S("M", "chin"), taper=(8, 8))
    svg.line(W(np.array([[-130, -170], [-150, -120], [-130, -84]])), 2.6, seed=S("M", "fold"), taper=(4, 8))
    svg.fline(W(np.array([[10, -170], [30, -120], [24, -80]])), seed=S("M", "fold2"))
    # ear + gold drop earring
    ear = np.array([[96, -240], [128, -250], [140, -214], [130, -176], [104, -176], [96, -206]])
    svg.shape(ear, C.SKIN, seed=S("M", "ear"), w=3.0)
    svg.shape(K.ellipse(118, -150, 10, 16, n=12), C.GOLD, seed=S("M", "earring"), w=2.0)
    svg.poly(K.sparkle(114, -156, 9, rot=10), C.LILAC_LT)
    # grey curls under the cloche
    for k, (cx, cy) in enumerate(((-150, -260), (-130, -300), (80, -300), (120, -270), (140, -230))):
        curl = K.blob(cx, cy, 24, seed=S("M", "curl", k), lump=0.25, n=8)
        svg.shape(curl, C.LILAC_SH, seed=S("M", "curls", k), w=2.4)
        a = np.linspace(0, 1.8 * np.pi, 10)
        svg.fline(np.column_stack([cx + 12 * np.cos(a) * (1 - a / 12), cy + 12 * np.sin(a) * (1 - a / 12)]),
                  seed=S("M", "curll", k))
    # eyes, thin arched brows (drawn on)
    ekw = dict(pal=pal, look=E.get("look", (-0.6, 0)), lid=E.get("lid", 0.45), tilt=E.get("tilt", 0),
               pupil=E.get("pupil", 1.0), disc=E.get("disc", False), closed=E.get("closed", False),
               squint=E.get("squint", 0), lash=5.4)
    if lorgnette:
        # magnified near eye through the lens
        FC.eye(svg, 0, -232, 34, 22, seed=S("M", "eyeNL"), bags=1, inner=-1, **ekw)
    else:
        FC.eye(svg, 0, -232, 20, 12, seed=S("M", "eyeN"), bags=2, inner=-1, **ekw)
    kw2 = dict(ekw)
    kw2["tilt"] = -kw2["tilt"]
    FC.eye(svg, -100, -236, 15, 10, seed=S("M", "eyeF"), bags=1, inner=1, **kw2)
    up = E.get("brow", 0)
    bt = E.get("brow_tilt", 0)
    nb = np.array([[40, -262], [6, -286], [-30, -270]], float)
    fb = np.array([[-70, -272], [-100, -288], [-128, -272]], float)
    nb[:, 1] -= up
    fb[:, 1] -= up
    if bt < 0:
        nb[2, 1] -= bt * 0.8
        fb[0, 1] -= bt * 0.8
    elif bt > 0:
        nb[0, 1] -= bt
        fb[2, 1] -= bt
    FC.brow(svg, nb, seed=S("M", "browN"), kind="thin", w=3.6)
    FC.brow(svg, fb, seed=S("M", "browF"), kind="thin", w=3.2)
    # needle nose, turned up
    nose = np.array([[-40, -250], [-70, -200], [-130, -176 - nu], [-150, -184 - nu * 1.4], [-120, -160],
                     [-80, -150], [-50, -160], [-36, -200]])
    svg.shape(nose, C.SKIN, seed=S("M", "nose"), w=3.4,
              shades=[(np.array([[-150, -170], [-40, -165], [-40, -140], [-150, -140]]), C.SKIN_SH),
                      (np.array([[-80, -196], [-120, -180], [-110, -174], [-74, -188]]), C.SKIN_LT)])
    svg.line([[-102, -160], [-90, -156 + (3 if nu else 0)], [-80, -162]], 2.4 + (1 if nu else 0),
             seed=S("M", "nostril"), taper=(3, 3))
    # mouth: tiny red lips
    m = E.get("mouth", "pursed")
    if m in ("pursed", "smile", "frown"):
        lips = np.array([[-96, -122], [-72, -132], [-56, -128], [-40, -134], [-22, -122], [-40, -108],
                         [-74, -106]])
        if m == "smile":
            lips = lips + np.array([[-6, -8], [0, 0], [0, 0], [0, 0], [6, -10], [0, 0], [0, 0]])
        if m == "frown":
            lips = lips + np.array([[-4, 8], [0, 0], [0, 0], [0, 0], [4, 8], [0, 0], [0, 0]])
        svg.shape(lips, C.RED, seed=S("M", "lips"), w=2.6, shades=[(half([-100, -120], [0, -120], -1), C.RED_SH)])
        svg.line([[-92, -121], [-58, -118], [-26, -121]], 2.0, seed=S("M", "lipl"), taper=(4, 4))
        for k in range(4):
            x = -88 + k * 18
            svg.fline([[x, -138], [x + 2, -146]], seed=S("M", "purse", k), w=1.2)
    elif m == "o":
        FC.mouth(svg, "gape", -60, -124, 46, seed=S("M", "mouth"), pal=pal, open_h=jaw, upper_n=4, lower_n=4,
                 tooth_h=7)
        svg.ink(K.outline(K.ellipse(-60, -124 + jaw * 0.4, 30, jaw * 0.55 + 8, n=18), 3.2, seed=S("M", "lipr")),
                C.RED)
    else:
        FC.mouth(svg, "open", -60, -124, 56, seed=S("M", "mouth"), pal=pal, open_h=jaw, upper_n=5, lower_n=4,
                 tooth_h=7)
    # cobalt cloche, pulled low, with a red flower
    cl = np.array([[-190, -280], [-176, -360], [-110, -430], [0, -452], [110, -430], [170, -360], [184, -282],
                   [140, -296], [60, -318], [-40, -316], [-130, -300]])
    svg.shape(cl, C.COBALT, seed=S("M", "cloche"), w=3.8,
              shades=[(half([60, -280], [120, -450], 1), C.COBALT_SH),
                      (np.array([[-150, -420], [-80, -440], [-60, -420], [-130, -400]]), C.COBALT_LT)])
    band = np.array([[-186, -300], [-180, -332], [-40, -346], [100, -342], [180, -318], [184, -290],
                     [100, -312], [-40, -318]])
    svg.shape(band, C.COBALT_SH, seed=S("M", "band"), w=2.8)
    petals, core = K.flower(120, -330, 40, seed=S("M", "flower"), petals=6)
    for k, P in enumerate(petals):
        svg.shape(P, C.RED, seed=S("M", "pet", k), w=2.0, shades=[(half([120, -330], [170, -290], 1), C.RED_SH)])
    svg.shape(core, C.GOLD, seed=S("M", "core"), w=1.8)
    if lorgnette:
        # gold lorgnette held to the eye (lens over the near eye)
        svg.shape(np.array([[30, -190], [44, -190], [70, -40], [56, -38]]), C.GOLD, seed=S("M", "lhandle"), w=2.4,
                  shades=[(half([36, -190], [62, -40], 1), C.GOLD_SH)])
        for cx_ in (0, -100):
            ring = K.ellipse(cx_, -232, 48 if cx_ == 0 else 34, 36 if cx_ == 0 else 26, n=26)
            svg.poly(ring, C.LILAC_LT, op=0.22)
            svg.ink(K.outline(ring, 6.0 * svg.lw, seed=S("M", "lring", cx_)), C.GOLD_SH)
            svg.ink(K.outline(ring * 1.0, 2.4 * svg.lw, seed=S("M", "lring2", cx_)))
        svg.line([[-52, -236], [-66, -240]], 4, seed=S("M", "lbridge"), color=C.GOLD_SH, taper=(1, 1))
        svg.poly(K.sparkle(26, -258, 14, rot=20), C.LILAC_LT)


def madame_body(svg, pose="stand"):
    """Short.  Pivot = hips.  Head pivot (neck) at (0,-330)."""
    lw = svg.lw
    for i, x in enumerate((-50, 40)):
        leg = np.array([[x - 22, 140], [x + 22, 140], [x + 18, 250], [x - 18, 250]])
        svg.shape(leg, C.SKIN_SH, seed=S("M", "leg", i), w=3.0)
        shoe = np.array([[x - 40, 244], [x + 26, 244], [x + 30, 276], [x - 44, 278]])
        svg.shape(shoe, C.RED_SH, seed=S("M", "shoe", i), w=3.0)
    dress = np.array([[-110, -330], [-170, -200], [-200, 0], [-210, 160], [0, 176], [210, 160], [196, 0],
                      [170, -200], [110, -330]])
    F = svg.shape(dress, C.LILAC, seed=S("M", "dress"), w=3.8,
                  shades=[(half([-60, 180], [60, -330], 1), C.LILAC_SH),
                          (np.array([[-220, 60], [220, 60], [220, 190], [-220, 190]]), C.LILAC_SH)])
    cid = svg.clip(F)
    rng = np.random.default_rng(S("M", "flor"))
    for yy in range(-320, 180, 64):
        for xx in range(-220, 230, 64):
            ox = 32 if ((yy + 320) // 64) % 2 else 0
            petals, core = K.flower(xx + ox, yy, 14, seed=int(rng.integers(1e9)), petals=5)
            for P in petals:
                svg.poly(P, C.RED, op=0.85, clip=cid)
            svg.poly(core, C.GOLD, clip=cid)
            svg.poly(K.ellipse(xx + ox + 18, yy + 12, 9, 4, n=8, rot=30), C.COBALT, op=0.6, clip=cid)
    svg.ink(K.outline(dress, 3.8 * lw, seed=S("M", "dress") + 1))
    # sash at the low waist
    sash = np.array([[-200, 20], [200, 20], [198, 60], [-202, 60]])
    svg.shape(sash, C.COBALT, seed=S("M", "sash"), w=3.0)
    svg.shape(K.ellipse(-120, 40, 26, 22, n=12), C.COBALT_SH, seed=S("M", "bow"), w=2.4)


def madame_stole(svg):
    """Fox-fur stole round the shoulders, with the little fox head.  Pivot = neck."""
    lw = svg.lw
    st = np.array([[-200, 60], [-150, -10], [-60, -40], [40, -40], [150, -16], [210, 50], [190, 110],
                   [120, 80], [40, 50], [-60, 54], [-150, 100]])
    F = svg.shape(st, C.GOLD_SH, seed=S("M", "stole"), w=3.0, shades=[(half([0, 100], [100, -40], 1), C.RED_SH, 0.5)])
    cid = svg.clip(F)
    svg.ink(K.dash_rows(-220, -60, 230, 130, spacing=10, dash=8, gap=4, angle=-10, w=1.6 * lw,
                        seed=S("M", "fur")), K.INK, 0.65, clip=cid)
    svg.ink(K.fur_edge(st[:7], seed=S("M", "furedge"), length=10, spacing=6, w=1.7 * lw, outward=-1))
    # fox head at the front end
    fx = np.array([[-200, 60], [-250, 40], [-290, 70], [-250, 100], [-196, 110]])
    svg.shape(fx, C.GOLD_SH, seed=S("M", "fox"), w=2.8)
    svg.shape(np.array([[-236, 44], [-226, 14], [-212, 50]]), C.GOLD_SH, seed=S("M", "foxear"), w=2.4)
    svg.poly(K.ellipse(-292, 70, 7, 6, n=8), K.INK)
    svg.poly(K.ellipse(-246, 62, 4, 4, n=8), K.INK)
    svg.poly(K.ellipse(-244, 61, 1.4, 1.4, n=6), C.LILAC_LT)
    # pearls
    for k, p in enumerate(K.resample(K.cr(np.array([[-60, -30], [0, 0], [60, -30]], float), step=2), 14)):
        svg.shape(K.ellipse(p[0], p[1], 7, 7, n=8), C.LILAC_LT, seed=S("M", "pearl", k), w=1.4)


def madame_uarm(svg, side="near"):
    arm = np.array([[-40, -26], [0, -40], [40, -26], [34, 80], [30, 150], [0, 166], [-30, 150], [-36, 80]])
    svg.shape(arm, C.LILAC if side == "near" else C.LILAC_SH, seed=S("M", "uarm", side), w=3.2,
              shades=[(half([16, -30], [10, 170], 1), C.LILAC_SH)])


def madame_farm(svg, side="near"):
    arm = np.array([[-32, -20], [0, -32], [32, -20], [26, 90], [24, 140], [-24, 140], [-28, 90]])
    svg.shape(arm, C.LILAC if side == "near" else C.LILAC_SH, seed=S("M", "farm", side), w=3.2,
              shades=[(half([14, -26], [10, 144], 1), C.LILAC_SH)])
    svg.shape(np.array([[-26, 130], [26, 130], [26, 150], [-26, 150]]), C.RED, seed=S("M", "cuff", side), w=2.4)


MADAME_HAND = dict(scale=0.8, finger_w=13.0, palm_w=52, long=1.05, ring="ring")


def madame_hand(svg, pose="open", side="near"):
    return draw_hand(svg, pose=pose, lit=side == "near", seed=S("M", "hand", side), flip=False, **MADAME_HAND)


def lustig_collar(svg):
    """Wing collar + red bow tie, drawn over the head's neck.  Pivot = neck."""
    collar = np.array([[-50, 40], [-64, -10], [-34, -24], [0, -2], [34, -24], [64, -10], [50, 40], [0, 34]])
    svg.shape(collar, C.LILAC, seed=S("L", "collar2"), w=3.0,
              shades=[(np.array([[10, -2], [60, -12], [48, 34], [10, 30]]), C.LILAC_SH)])
    svg.shape(np.array([[-4, 12], [-44, -12], [-50, 30], [-4, 20]]), C.RED, seed=S("L", "bowL2"), w=2.6)
    svg.shape(np.array([[4, 12], [46, -12], [50, 28], [4, 20]]), C.RED, seed=S("L", "bowR2"), w=2.6,
              shades=[(half([4, -4], [50, 28], 1), C.RED_SH)])
    svg.shape(K.ellipse(0, 15, 10, 12, n=10), C.RED_SH, seed=S("L", "knot2"), w=2.4)
    svg.shape(K.ellipse(0, 40, 6, 6, n=8), C.GOLD, seed=S("L", "pin"), w=1.6)


# ======================================================================
#                                EXTRAS
# ======================================================================
EXTRA_LOOKS = {
    # name: (head w, head h, hat, facial hair, suit, glasses, nose)
    "bowler": dict(w=190, h=230, hat="bowler", hair="black_mo", suit=C.COBALT_SH, glasses=False, nose="hook"),
    "cap":    dict(w=210, h=210, hat="cap", hair="pale_beard", suit=C.RED_SH, glasses=False, nose="bulb"),
    "specs":  dict(w=170, h=250, hat=None, hair="none", suit=C.LILAC_SH, glasses=True, nose="long"),
    "homburg": dict(w=230, h=220, hat="homburg", hair="pale_mo", suit=C.COBALT, glasses=False, nose="bulb"),
    "thin":   dict(w=150, h=260, hat="bowler", hair="pencil", suit=C.NOIR, glasses=True, nose="long"),
}


def extra_head(svg, look, state="neutral", sd=0, face_dir=1):
    """Simplified head (fewer marks).  Neck pivot (0,0)."""
    L = EXTRA_LOOKS[look]
    w, h = L["w"], L["h"]
    f = face_dir
    jaw = {"neutral": 0, "shock": 40, "talk": 14, "shout": 40}[state]
    W = K.jaw_warp(mouth_y=-h * 0.32, drop=jaw, x_c=f * w * 0.15, half_w=w * 0.4, chin_y=0, soft=12)
    head = W(np.array([[-w * 0.3, 0], [-w * 0.5, -h * 0.3], [-w * 0.52, -h * 0.65], [-w * 0.4, -h * 0.92],
                       [0, -h], [w * 0.42, -h * 0.9], [w * 0.52, -h * 0.6], [w * 0.5, -h * 0.28],
                       [w * 0.3, 0], [0, h * 0.05]]))
    svg.shape(head, C.SKIN, seed=S("X", look, "head"), w=3.6,
              shades=[(half([-f * w * 0.1, 40], [-f * w * 0.4, -h], -f), C.SKIN_SH)])
    pal = SKINPAL
    ey = -h * 0.55
    disc = state in ("shock",)
    FC.eye(svg, f * w * 0.02, ey, 15, 9, seed=S("X", look, "e1"), pal=pal, look=(f * 0.6, 0), disc=disc,
           bags=1, lash=3.6, inner=f)
    FC.eye(svg, f * w * 0.3, ey - 2, 12, 8, seed=S("X", look, "e2"), pal=pal, look=(f * 0.6, 0), disc=disc,
           bags=0, lash=3.2, inner=-f)
    up = 16 if disc else 0
    svg.line([[f * -w * 0.06, ey - 22 - up], [f * w * 0.04, ey - 30 - up], [f * w * 0.12, ey - 24 - up]], 4,
             seed=S("X", look, "b1"), taper=(3, 6))
    svg.line([[f * w * 0.24, ey - 26 - up], [f * w * 0.34, ey - 30 - up], [f * w * 0.42, ey - 22 - up]], 3.6,
             seed=S("X", look, "b2"), taper=(3, 6))
    nz = L["nose"]
    nx = f * w * 0.2
    if nz == "bulb":
        nose = K.ellipse(nx + f * 22, -h * 0.4, 30, 26, n=14)
    elif nz == "hook":
        nose = np.array([[nx - f * 4, ey + 4], [nx + f * 40, -h * 0.36], [nx + f * 36, -h * 0.3], [nx, -h * 0.32]])
    else:
        nose = np.array([[nx - f * 2, ey + 4], [nx + f * 52, -h * 0.34], [nx + f * 40, -h * 0.3], [nx - f * 2, -h * 0.33]])
    svg.shape(nose, C.SKIN, seed=S("X", look, "nose"), w=3.0,
              shades=[(half([nx, -h * 0.3], [nx + f * 60, -h * 0.3], -1), C.SKIN_SH)])
    my = -h * 0.24
    if state == "neutral":
        FC.mouth(svg, "line", f * w * 0.18, my, 50, seed=S("X", look, "m"), pal=pal, curve=-2, lip=False)
    elif state in ("shock", "shout"):
        FC.mouth(svg, "gape", f * w * 0.18, my, 46, seed=S("X", look, "m"), pal=pal, open_h=jaw, upper_n=5,
                 lower_n=5, tooth_h=7)
    else:
        FC.mouth(svg, "open", f * w * 0.18, my, 48, seed=S("X", look, "m"), pal=pal, open_h=jaw, upper_n=5,
                 lower_n=4, tooth_h=7)
    hair = L["hair"]
    if hair in ("black_mo", "pale_mo", "pencil"):
        col = C.NOIR if hair != "pale_mo" else C.LILAC
        th = 8 if hair == "pencil" else 18
        mo = np.array([[f * w * 0.02, my - 6], [f * w * 0.18, my - 16], [f * w * 0.36, my - 6],
                       [f * w * 0.34, my - 6 + th * 0.4], [f * w * 0.18, my - 16 + th], [f * w * 0.04, my - 6 + th * 0.4]])
        svg.shape(K.barbed(mo, seed=S("X", look, "mob"), barb=4, spacing=5, frac=(0.5, 1.0)), col,
                  seed=S("X", look, "mo"), w=2.0, smooth=False)
    elif hair == "pale_beard":
        bd = W(np.array([[-w * 0.36, -h * 0.32], [f * w * 0.36, -h * 0.34], [f * w * 0.4, -h * 0.12],
                         [f * w * 0.2, h * 0.12], [0, h * 0.16], [-f * w * 0.2, h * 0.04]]))
        svg.shape(K.barbed(bd, seed=S("X", look, "bdb"), barb=6, spacing=6), C.LILAC, seed=S("X", look, "bd"),
                  w=2.4, smooth=False, shades=[(half([0, 0], [0, -h], -f), C.LILAC_SH)])
        if state != "neutral":
            FC.mouth(svg, "gape" if state == "shock" else "open", f * w * 0.18, my, 40,
                     seed=S("X", look, "m2"), pal=pal, open_h=jaw, upper_n=4, lower_n=4, tooth_h=6)
    if L["glasses"]:
        for cx_, r in ((f * w * 0.02, 22), (f * w * 0.3, 17)):
            svg.ink(K.outline(K.ellipse(cx_, ey, r, r * 0.9, n=18), 2.6 * svg.lw, seed=S("X", look, "gl", r)))
            svg.poly(K.ellipse(cx_, ey, r, r * 0.9, n=18), C.LILAC_LT, op=0.18)
        svg.line([[f * w * 0.02 + f * 22, ey], [f * w * 0.3 - f * 17, ey - 2]], 2.4, seed=S("X", look, "glb"),
                 taper=(1, 1))
    hat = L["hat"]
    if hat == "bowler":
        crown = np.array([[-w * 0.46, -h * 0.82], [-w * 0.42, -h * 1.1], [0, -h * 1.22], [w * 0.42, -h * 1.1],
                          [w * 0.46, -h * 0.82]])
        svg.shape(crown, C.NOIR, seed=S("X", look, "hat"), w=3.0,
                  shades=[(np.array([[-w * 0.3, -h * 0.9], [-w * 0.2, -h * 1.15], [-w * 0.12, -h * 1.15],
                                     [-w * 0.2, -h * 0.9]]), C.NOIR_LT)])
        svg.shape(K.ellipse(0, -h * 0.82, w * 0.62, 16, n=20), C.NOIR, seed=S("X", look, "brim"), w=3.0)
    elif hat == "cap":
        cap = np.array([[-w * 0.52, -h * 0.72], [-w * 0.4, -h * 1.02], [w * 0.2, -h * 1.06], [w * 0.5, -h * 0.9],
                        [f * w * 0.78, -h * 0.76], [w * 0.4, -h * 0.72]])
        svg.shape(cap, C.COBALT_SH, seed=S("X", look, "cap"), w=3.0)
        svg.ink(K.dash_rows(-w * 0.5, -h * 1.05, w * 0.6, -h * 0.72, spacing=9, dash=6, gap=4, w=1.4 * svg.lw,
                            seed=S("X", look, "tweed")), K.INK, 0.45, clip=svg.clip(K.fill_poly(cap, seed=1, jitter=0)))
    elif hat == "homburg":
        crown = np.array([[-w * 0.4, -h * 0.84], [-w * 0.38, -h * 1.14], [0, -h * 1.08], [w * 0.38, -h * 1.16],
                          [w * 0.4, -h * 0.84]])
        svg.shape(crown, C.COBALT_SH, seed=S("X", look, "hat"), w=3.0)
        svg.shape(np.array([[-w * 0.4, -h * 0.84], [w * 0.4, -h * 0.84], [w * 0.4, -h * 0.92], [-w * 0.4, -h * 0.92]]),
                  C.NOIR, seed=S("X", look, "band"), w=2.0)
        svg.shape(K.ellipse(0, -h * 0.84, w * 0.64, 18, n=20), C.COBALT_SH, seed=S("X", look, "brim"), w=3.0)


def dealer(svg, look, state="neutral", face_dir=-1):
    """Seated extra: torso + head as one drawing (pivot = seat centre)."""
    L = EXTRA_LOOKS[look]
    w = L["w"]
    torso = np.array([[-w * 0.9, 0], [-w * 0.85, -260], [-w * 0.5, -330], [w * 0.5, -330], [w * 0.85, -260],
                      [w * 0.9, 0]])
    svg.shape(torso, L["suit"], seed=S("X", look, "torso"), w=3.6,
              shades=[(half([0, 0], [face_dir * -w * 0.3, -340], -face_dir), C.COBALT_DK, 0.35)])
    svg.shape(np.array([[-36, -330], [36, -330], [20, -230], [0, -200], [-20, -230]]), C.LILAC,
              seed=S("X", look, "shirt"), w=2.6)
    svg.shape(np.array([[-10, -320], [10, -320], [14, -250], [0, -236], [-14, -250]]),
              C.RED if look != "cap" else C.COBALT, seed=S("X", look, "tie"), w=2.2)
    svg.begin(transform=f"translate(0,{-310})")
    extra_head(svg, look, state, face_dir=face_dir)
    svg.end()
    svg._bounds(np.array([[-w, -310 - L["h"] * 1.3], [w, 10]]))
    # arms resting on the table
    for sgn in (-1, 1):
        arm = np.array([[sgn * w * 0.86, -250], [sgn * w * 0.98, -120], [sgn * w * 0.7, -40], [sgn * w * 0.5, -60],
                        [sgn * w * 0.7, -140], [sgn * w * 0.6, -240]])
        svg.shape(arm, L["suit"], seed=S("X", look, "arm", sgn), w=3.0)


def gendarme(svg, state="whistle"):
    """Paris policeman: kepi, cape, moustache, whistle.  Pivot = feet."""
    for i, x in enumerate((-60, 60)):
        leg = np.array([[x - 40, -420], [x + 40, -420], [x + 34, -40], [x - 34, -40]])
        svg.shape(leg, C.COBALT_SH, seed=S("G", "leg", i), w=3.2)
        svg.shape(np.array([[x - 50, -50], [x + 40, -50], [x + 60, 0], [x - 56, 0]]), C.NOIR, seed=S("G", "boot", i), w=3.0)
    cape = np.array([[-90, -900], [-220, -600], [-240, -380], [0, -360], [240, -380], [220, -600], [90, -900]])
    svg.shape(cape, C.COBALT, seed=S("G", "cape"), w=3.8, shades=[(half([0, -360], [80, -900], 1), C.COBALT_SH)])
    for k in range(4):
        svg.shape(K.ellipse(0, -820 + k * 90, 9, 9, n=10), C.GOLD, seed=S("G", "btn", k), w=1.8)
    svg.begin(transform="translate(0,-890)")
    w, h = 210, 240
    head = np.array([[-60, 0], [-104, -80], [-110, -160], [-80, -230], [0, -250], [90, -230], [110, -150],
                     [100, -70], [60, 0], [0, 12]])
    svg.shape(head, C.SKIN, seed=S("G", "head"), w=3.6, shades=[(half([40, 20], [90, -250], 1), C.SKIN_SH)])
    pal = SKINPAL
    shout = state != "whistle"
    FC.eye(svg, -40, -140, 16, 10, seed=S("G", "e1"), pal=pal, look=(-0.6, 0), disc=shout, bags=1, inner=1)
    FC.eye(svg, 30, -142, 14, 9, seed=S("G", "e2"), pal=pal, look=(-0.6, 0), disc=shout, bags=1, inner=-1)
    svg.line([[-70, -170], [-40, -186], [-10, -176]], 4.5, seed=S("G", "b1"), taper=(3, 6))
    svg.line([[10, -176], [40, -186], [64, -172]], 4.2, seed=S("G", "b2"), taper=(3, 6))
    svg.shape(np.array([[-10, -150], [-50, -100], [-40, -84], [0, -90]]), C.SKIN, seed=S("G", "nose"), w=3.0)
    if state == "whistle":
        svg.shape(K.ellipse(-50, -62, 34, 26, n=14), C.SKIN, seed=S("G", "cheek"), w=2.6)
        svg.shape(np.array([[-70, -66], [-150, -76], [-160, -44], [-80, -50]]), C.GOLD, seed=S("G", "whistle"), w=2.6,
                  shades=[(half([-70, -60], [-160, -60], 1), C.GOLD_SH)])
        svg.poly(K.sparkle(-120, -72, 14, rot=15), C.LILAC_LT)
    else:
        FC.mouth(svg, "gape", -30, -58, 60, seed=S("G", "m"), pal=pal, open_h=40, upper_n=6, lower_n=5, tooth_h=8)
    mo = np.array([[-80, -84], [-30, -96], [20, -84], [10, -66], [-30, -76], [-70, -64]])
    svg.shape(K.barbed(mo, seed=S("G", "mob"), barb=5, spacing=5, frac=(0.5, 1.0)), C.NOIR, seed=S("G", "mo"), w=2.2,
              smooth=False)
    kepi = np.array([[-96, -200], [-86, -320], [80, -330], [96, -206]])
    svg.shape(kepi, C.COBALT_SH, seed=S("G", "kepi"), w=3.4,
              shades=[(np.array([[-96, -290], [96, -300], [96, -330], [-96, -330]]), C.RED)])
    svg.shape(np.array([[-110, -206], [40, -214], [20, -184], [-120, -186]]), C.NOIR, seed=S("G", "visor"), w=3.0)
    svg.shape(K.ellipse(0, -250, 14, 16, n=10), C.GOLD, seed=S("G", "badge"), w=2.0)
    svg.end()
    svg._bounds(np.array([[-260, -1260], [260, 10]]))
    # arm
    if state == "point":
        arm = np.array([[-150, -820], [-420, -900], [-430, -860], [-160, -760]])
        svg.shape(arm, C.COBALT, seed=S("G", "arm"), w=3.4)
        svg.shape(K.ellipse(-450, -880, 30, 26, n=12), C.SKIN, seed=S("G", "fist"), w=3.0)
        svg.shape(np.array([[-470, -890], [-540, -900], [-540, -884], [-470, -874]]), C.SKIN, seed=S("G", "finger"), w=2.6)


def buyer2(svg, state="shout"):
    """Second buyer: thin, spectacles, bowler, pointing.  Pivot = feet."""
    for i, (x, fx) in enumerate(((-40, -90), (40, 70))):
        leg = np.array([[x - 30, -440], [x + 30, -440], [fx + 26, -30], [fx - 26, -30]])
        svg.shape(leg, C.COBALT_SH, seed=S("B", "leg", i), w=3.0)
        svg.shape(np.array([[fx - 40, -40], [fx + 40, -40], [fx + 54, 0], [fx - 46, 0]]), C.NOIR, seed=S("B", "shoe", i),
                  w=2.8)
    coat = np.array([[-110, -820], [-130, -600], [-120, -400], [120, -400], [130, -600], [110, -820]])
    svg.shape(coat, C.GOLD_SH, seed=S("B", "coat"), w=3.6, shades=[(half([0, -400], [60, -820], 1), C.RED_SH, 0.6)])
    arm = np.array([[-90, -790], [-330, -870], [-340, -830], [-100, -730]])
    svg.shape(arm, C.GOLD_SH, seed=S("B", "arm"), w=3.2)
    svg.shape(K.ellipse(-360, -850, 26, 22, n=12), C.SKIN, seed=S("B", "fist"), w=2.8)
    svg.shape(np.array([[-380, -858], [-440, -870], [-440, -852], [-380, -842]]), C.SKIN, seed=S("B", "finger"), w=2.4)
    svg.begin(transform="translate(0,-820)")
    extra_head(svg, "specs", "shout", face_dir=-1)
    svg.end()
    svg._bounds(np.array([[-460, -1120], [140, 10]]))

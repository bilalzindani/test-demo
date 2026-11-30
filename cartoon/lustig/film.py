"""'He Sold the Eiffel Tower for Scrap' — sets, life, shots."""
from __future__ import annotations

import math
import re

import numpy as np
from PIL import ImageDraw

from kit import ink as K
from kit.engine import Actor, Camera, Glint, Layer, Prop, SetDef, Shot, Track, FPS, W, H
from kit.rig import Sc, T, R, apply, draw_part, part
from . import cast as CS
from . import palette as C
from . import props as PR
from . import sets as ST
from .rigs import rig

# ------------------------------------------------------------------ script
CHUNKS = [
    ("A man", 1), ("is selling", 1), ("the Eiffel Tower.", 2), ("For scrap.", 2),
    ("Paris,", 3), ("1925.", 3), ("His name is", 4), ("Victor Lustig.", 4), ("Con man.", 5),
    ("He reads that", 6), ("the tower", 6), ("is rusting,", 7), ("and repairs", 7), ("cost a fortune.", 7),
    ("So he forges", 8), ("government papers.", 9),
    ("He invites", 10), ("the city's top", 10), ("scrap dealers", 10), ("to the", 11), ("Hôtel de Crillon.", 11),
    ("Top secret,", 12), ("he whispers.", 12), ("The city", 13), ("must sell.", 13),
    ("One dealer", 14), ("bites.", 14), ("André Poisson.", 15), ("Rich,", 16), ("and desperate", 17), ("to matter.", 17),
    ("But Madame Poisson", 18), ("smells a rat.", 19),
    ("So Lustig", 20), ("confesses.", 20), ("He is", 21), ("a poor official.", 21), ("He needs...", 22), ("a bribe.", 22),
    ("That does it.", 23), ("Only a real", 24), ("bureaucrat", 24), ("would ask", 25), ("for a bribe.", 25),
    ("Poisson pays", 26), ("for the tower,", 26), ("and the bribe.", 27),
    ("Lustig takes", 28), ("a train", 28), ("to Vienna", 28), ("with a suitcase", 29), ("of cash.", 29),
    ("Poisson never", 30), ("calls the police.", 30), ("Too ashamed.", 31),
    ("So Lustig", 32), ("comes back", 32), ("and tries", 33), ("to sell it", 33), ("again.", 33),
    ("This buyer", 34), ("calls the police.", 34), ("Lustig", 35), ("slips away.", 35),
    ("He dies", 36), ("in prison", 36), ("in 1947.", 36), ("His death", 37), ("certificate reads:", 37),
    ("apprentice", 38), ("salesman.", 38),
]


def chunk_dur(text):
    n = len(text.split())
    d = 0.62 + 0.24 * n
    if re.search(r"[.,:]$|\.\.\.$", text):
        d += 0.1
    return d


def timeline():
    """-> {shot_id: (t0, dur, [(c0, c1, text)])} with times relative to shot start."""
    out = {}
    t = 0.0
    for text, sid in CHUNKS:
        d = chunk_dur(text)
        if sid not in out:
            out[sid] = [t, 0.0, []]
        out[sid][2].append((t - out[sid][0], t - out[sid][0] + d, text))
        t += d
    for sid, v in out.items():
        v[1] = v[2][-1][1]
    out[max(out)][1] += 1.6     # hold the last image
    return {k: tuple(v) for k, v in out.items()}


# ------------------------------------------------------------------ life
def _sprite(key, fn, scale=1.6, lw=1.0):
    return part(key, fn, lw=lw, scale=scale)


def smoke(canvas, t, M, srcs, *, every=0.7, life=3.0, rise=380, drift=140, s0=0.35, s1=1.4, op=0.85, seed=0):
    for i, (x, y) in enumerate(srcs):
        ph = ((seed + i * 37) % 100) / 100 * every
        k0 = math.floor((t - life - ph) / every)
        for k in range(k0, k0 + int(life / every) + 2):
            born = k * every + ph
            a = t - born
            if a < 0 or a > life:
                continue
            u = a / life
            pp = (x + drift * u + 12 * math.sin(a * 2 + i), y - rise * u)
            sc = s0 + (s1 - s0) * u
            prt = _sprite(("puff", (k + i) % 4), lambda svg, kk=(k + i) % 4: PR.smoke_puff(svg, kk))
            draw_part(canvas, prt, M @ T(*pp) @ R(30 * u + k * 17) @ Sc(sc), op * (1 - u) ** 1.2)


def birds(canvas, t, M, *, path, period=9.0, n=3, scale=0.7, offset=0.0):
    u = ((t + offset) % period) / period
    (x0, y0), (x1, y1) = path
    for i in range(n):
        uu = u - i * 0.015
        x = x0 + (x1 - x0) * uu + i * 50
        y = y0 + (y1 - y0) * uu + (i % 2) * 40 + 25 * math.sin(uu * 30 + i)
        fr = int((t * 8 + i * 3)) % 2
        prt = _sprite(("bird", fr), lambda svg, f=fr: PR.bird(svg, f), scale=1.6)
        draw_part(canvas, prt, M @ T(x, y) @ Sc(scale), 0.95)


def dust(canvas, t, M, region, n=40, seed=0, color=(255, 236, 190, 150), r=2.4):
    rng = np.random.default_rng(seed)
    pts = K.scatter(np.array(region, float), n, rng)
    d = ImageDraw.Draw(canvas, "RGBA")
    lo, hi = np.array(region).min(0), np.array(region).max(0)
    for k, p in enumerate(pts):
        ph = k * 1.7
        q = p + np.array([30 * math.sin(t * 0.4 + ph), -18 * t % (hi[1] - lo[1]) * 0.0 + 22 * math.sin(t * 0.3 + ph * 2)])
        sp = apply(M, [q])[0]
        a = int(color[3] * (0.5 + 0.5 * math.sin(t * 1.3 + ph)))
        d.ellipse([sp[0] - r, sp[1] - r, sp[0] + r, sp[1] + r], fill=color[:3] + (a,))


def glow(canvas, t, M, pos, radius, color, op):
    key = ("glowspr", radius, color)
    prt = part(key, lambda svg: svg.radial(0, 0, radius, color, 0.7, 0.0), scale=0.5)
    draw_part(canvas, prt, M @ T(*pos), op)


def life_paris(canvas, t, L, M, shot):
    key = L.key
    light = "day" if key[1] == "day" else "night"
    lk = key[0]
    if lk == "sky":
        if light == "night":
            birds(canvas, t, M, path=((-900, -2300), (1500, -1900)), period=7.5, n=3, scale=0.9)
        else:
            birds(canvas, t, M, path=((1500, -2000), (-1500, -1500)), period=6.0, n=4, scale=0.9)
    elif lk == "far":
        fr = int(t * 10) % 8
        prt = _sprite(("flag", fr), lambda svg, f=fr: PR.flag(svg, f), scale=1.4)
        draw_part(canvas, prt, M @ T(140, -2160) @ Sc(0.9), 1.0)
        if light == "night":
            glow(canvas, t, M, (140, -2082), 90, C.GOLD_LT, 0.5 + 0.5 * (math.sin(t * 5) > 0.6))
    elif lk == "mid":
        chims = L.prt().meta.get("chimneys", [])
        smoke(canvas, t, M, chims[::2], every=0.8, op=0.5, seed=3, s0=0.18, s1=0.85, rise=320, drift=110)
    elif lk == "front":
        if light == "night":
            glow(canvas, t, M, (-760, -1220), 300, C.GOLD_LT, 0.55 + 0.1 * math.sin(t * 13) + 0.06 * math.sin(t * 29))
        ph = (t % 2.6)
        if ph < 0.45:
            s = math.sin(math.pi * ph / 0.45) * 0.9
            prt = _sprite(("glint",), PR.glint, scale=2.0)
            draw_part(canvas, prt, M @ T(-730, -1240) @ R(ph * 160) @ Sc(max(s, 0.01)), 1.0)


def life_salon(canvas, t, L, M, shot):
    lk = L.key[0]
    if lk == "sshaft":
        ph = t % 2.3
        if ph < 0.45:
            s = math.sin(math.pi * ph / 0.45)
            prt = _sprite(("glint",), PR.glint, scale=2.0)
            draw_part(canvas, prt, M @ T(-390, -2020) @ R(ph * 160) @ Sc(max(s * 1.2, 0.01)), 1.0)
        dust(canvas, t, M, [[330, -2200], [900, -2200], [700, -320], [-300, -320]], n=46, seed=5)
    elif lk == "stable":
        smoke(canvas, t, M, [(1080, -190)], every=0.6, life=2.6, rise=420, drift=-60, s0=0.15, s1=0.7, op=0.6)


def life_train(canvas, t, L, M, shot):
    lk = L.key[0]
    if lk == "tout":
        per = 1.15
        u = (t % per) / per
        x = 1600 - 3600 * u
        prt = _sprite(("pole",), PR.pole, scale=1.0)
        draw_part(canvas, prt, M @ T(x, 300), 1.0)
        smoke(canvas, t, M, [(1200, -1150)], every=0.25, life=0.9, rise=60, drift=-2600, s0=0.6, s1=1.5, op=0.8, seed=9)
    elif lk == "twall":
        ph = t % 1.9
        if ph < 0.4:
            s = math.sin(math.pi * ph / 0.4)
            prt = _sprite(("glint",), PR.glint, scale=2.0)
            draw_part(canvas, prt, M @ T(782, -1290) @ R(ph * 160) @ Sc(max(s, 0.01)), 1.0)


def life_cell(canvas, t, L, M, shot):
    lk = L.key[0]
    if lk == "cwall":
        dust(canvas, t, M, [[120, -1700], [620, -2050], [420, -320], [-650, -320]], n=50, seed=8)
        u = (t % 5.0) / 5.0
        if u < 0.4:
            prt = _sprite(("bird", int(t * 8) % 2), lambda svg, f=int(t * 8) % 2: PR.bird(svg, f), scale=1.6)
            draw_part(canvas, prt, M @ T(-700 + 1400 * u / 0.4, -1100 + 200 * u) @ Sc(1.6), 0.22)


def life_plain(canvas, t, L, M, shot):
    key = L.key
    if key[0] == "girder":
        birds(canvas, t, M, path=((-1300, -1500), (1400, -1900)), period=4.0, n=3, scale=1.4)
    if key[0] == "plaque":
        ph = t % 1.6
        if ph < 0.5:
            s = math.sin(math.pi * ph / 0.5) * 1.5
            prt = _sprite(("glint",), PR.glint, scale=2.0)
            draw_part(canvas, prt, M @ T(380, -250) @ R(ph * 160) @ Sc(max(s, 0.01)), 1.0)
        smoke(canvas, t, M, [(-1000, 1400)], every=1.0, life=3.5, rise=900, drift=300, s0=0.6, s1=2.5, op=0.35)
    if key[0] in ("tabletop", "tabletop_pine"):
        dust(canvas, t, M, [[-1400, -2000], [1400, -2000], [1400, 2000], [-1400, 2000]], n=26, seed=2,
             color=(255, 240, 200, 110))


# ------------------------------------------------------------------ sets
def _paris(light):
    return SetDef(f"paris_{light}", [
        Layer(("sky", light), lambda s: ST.paris_sky(s, light), p=0.06, scale=0.5),
        Layer(("far", light), lambda s: ST.paris_far(s, light), p=0.3, scale=0.85),
        Layer(("mid", light), lambda s: ST.paris_mid(s, light), p=0.62, scale=0.85),
        Layer(("near", light), lambda s: ST.paris_near(s, light), p=1.0, scale=0.85),
        Layer(("front", light), lambda s: ST.paris_front(s, light), p=1.3, scale=0.85, front=True),
    ], cam_ref=(0, -900), z_ref=0.55, bounds=(-1900, -4200, 1900, 1300), life=life_paris)


SETS = {
    "paris_night": _paris("night"),
    "paris_day": _paris("day"),
    "salon": SetDef("salon", [
        Layer(("swall",), ST.salon_wall, p=0.78, scale=0.85),
        Layer(("sfloor",), ST.salon_floor, p=1.0, scale=0.85),
        Layer(("sshaft",), ST.salon_shaft, p=0.9, scale=0.85),
        Layer(("stable",), ST.salon_table, p=1.0, scale=0.85, front=True),
    ], cam_ref=(100, -900), z_ref=0.55, bounds=(-1650, -2700, 1650, 1300), life=life_salon),
    "train": SetDef("train", [
        Layer(("tout",), ST.train_outside, p=0.15, scale=0.7, tile=(3000, 600)),
        Layer(("twall",), ST.train_wall, p=1.0, scale=0.8),
    ], cam_ref=(0, -800), z_ref=0.7, bounds=(-1380, -2280, 1380, 880), life=life_train),
    "cell": SetDef("cell", [
        Layer(("cwall",), ST.cell_wall, p=0.82, scale=0.85),
        Layer(("cfloor",), ST.cell_floor, p=1.0, scale=0.85),
    ], cam_ref=(0, -900), z_ref=0.6, bounds=(-1580, -2580, 1580, 1380), life=life_cell),
    "girder": SetDef("girder", [Layer(("girder",), PR.girder, p=1.0, scale=0.6)], cam_ref=(0, 0), z_ref=1.0,
                     bounds=(-1400, -2200, 1400, 2200), life=life_plain),
    "plaque": SetDef("plaque", [Layer(("plaque",), PR.hotel_plaque, p=1.0, scale=0.7)], cam_ref=(0, 0), z_ref=1.0,
                     bounds=(-1300, -2100, 1300, 2100), life=life_plain),
    "tabletop": SetDef("tabletop", [Layer(("tabletop",), lambda s: PR.tabletop(s, "mahogany"), p=1.0, scale=0.6)],
                       cam_ref=(0, 0), z_ref=1.0, bounds=(-1500, -2200, 1500, 2200), life=life_plain),
    "tabletop_pine": SetDef("tabletop_pine", [Layer(("tabletop_pine",), lambda s: PR.tabletop(s, "pine"), p=1.0, scale=0.6)],
                            cam_ref=(0, 0), z_ref=1.0, bounds=(-1500, -2200, 1500, 2200), life=life_plain),
    "under": SetDef("under", [Layer(("under",), PR.under_table, p=1.0, scale=0.6)], cam_ref=(0, 0), z_ref=1.0,
                    bounds=(-1500, -2200, 1500, 2200)),
}

# ------------------------------------------------------------------ casting
REST_L = {"uarm_n.rot": 8, "farm_n.rot": -10, "hand_n.v": "flat", "hand_n.rot": 0, "uarm_f.rot": -8,
          "farm_f.rot": 8, "hand_f.v": "flat", "head.v": "neutral", "head.rot": 0, "body.v": "stand"}
REST_P = {"uarm_n.rot": 26, "farm_n.rot": 52, "hand_n.v": "flat", "hand_n.rot": 10, "uarm_f.rot": -26,
          "farm_f.rot": -52, "hand_f.v": "flat", "head.v": "neutral", "head.rot": 0, "body.v": "stand"}
REST_M = {"uarm_n.rot": 10, "farm_n.rot": 40, "hand_n.v": "flat", "uarm_f.rot": -10, "farm_f.rot": -30,
          "hand_f.v": "flat", "head.v": "neutral", "body.v": "stand"}


def LUS(x, y, s, lw=1.0, **kw):
    a = Actor("lustig", rig=rig("lustig", lw), x=x, y=y, s=s, seed=101, **kw)
    a.key(0, REST_L, mode="set")
    return a


def POI(x, y, s, lw=1.0, **kw):
    a = Actor("poisson", rig=rig("poisson", lw), x=x, y=y, s=s, seed=202,
              talk_cycle=("talk", "neutral", "talk2", "talk", "talk2", "neutral"), **kw)
    a.key(0, REST_P, mode="set")
    return a


def MAD(x, y, s, lw=1.0, **kw):
    a = Actor("madame", rig=rig("madame", lw), x=x, y=y, s=s, seed=303,
              talk_cycle=("talk", "neutral", "talk", "neutral"), **kw)
    a.key(0, REST_M, mode="set")
    return a


def DEALER(look, x, y, s, flip=False, z=0, state="neutral", lw=1.0):
    a = Actor(f"dealer_{look}", single=(("dealer", look, flip), lambda svg, v, lk=look: CS.dealer(svg, lk, v)),
              x=x, y=y, s=s, flip=flip, z=z, seed=K.seed_of(look) % 1000, breath=0.012, lw=lw)
    a.key(0, {"v": state}, mode="set")
    return a


def PROP(name, key, fn, **kw):
    p = Prop(name, key, fn, **kw)
    p.key(0, {"v": "x"}, mode="set")
    return p


def head_tooth(actor, expr):
    """Local position of the gold tooth on Lustig's head for a given expression."""
    return {"smug": (95, -150), "joy": (95, -140), "wink": (95, -150), "talk": (96, -146)}.get(expr, (95, -150))


# ------------------------------------------------------------------ shots
def build(vo=None):
    """vo: dict from out/vo_timing.json -> re-time every shot to the voiceover."""
    if vo is None:
        import json
        import os
        jp = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "vo_timing.json")
        if os.path.exists(jp) and not os.environ.get("NO_VO"):
            with open(jp) as f:
                vo = json.load(f)
    TL = timeline()
    shots = []

    def mk(sid, setname, cam, kind, desc):
        t0, dur, caps = TL[sid]
        sh = Shot(f"S{sid:02d}", dur, SETS[setname], cam, kind=kind, desc=desc, t0=t0)
        sh.captions = caps
        sh.setname = setname
        shots.append(sh)
        return sh

    def cap(sh, i):
        return sh.captions[i][0]

    # S01 ---------------------------------------------------------------
    cam = Camera(60, -380, 0.64)
    sh = mk(1, "paris_night", cam, "WIDE", "Rooftop at night. Lustig presents the Eiffel Tower to Poisson like a salesman.")
    cam.key(0, x=40, y=-400, z=0.62, mode="set").key(0.1, z=0.7, y=-330, mode="inout", dur=sh.dur)
    sh.cap_y = 1700
    L = sh.add(LUS(-300, 700, 0.66, lw=1.3, z=2))
    L.key(0, {"head.v": "smug", "uarm_f.rot": -30, "farm_f.rot": -20, "uarm_n.rot": 20, "farm_n.rot": -70,
              "hand_n.v": "flat"}, mode="set")
    L.key(0.35, {"uarm_f.rot": -135, "farm_f.rot": -20, "hand_f.v": "palm", "head.rot": -6,
                 "head.v": "talk"}).key(1.1, {"head.v": "smug", "head.rot": -10}).key(1.7, {"head.v": "wink"})
    L.talk(0.35, 1.05)
    P = sh.add(POI(320, 760, 0.6, lw=1.35, z=1))
    P.key(0, {"head.v": "neutral", "head.rot": 0}, mode="set").key(0.6, {"head.v": "greedy", "head.rot": 8, "sq": 0.02})
    P.key(1.3, {"uarm_n.rot": 70, "farm_n.rot": 50, "hand_n.v": "open"}).key(1.4, {"head.v": "joy"})
    sh.sfx += [(0.35, "swish"), (1.35, "chime")]

    # S02 ---------------------------------------------------------------
    cam = Camera(0, 300, 0.9)
    sh = mk(2, "girder", cam, "INSERT", "Close on a rusty girder: an 'À VENDRE — FERRAILLE' tag swings into frame.")
    cam.key(0, x=-60, y=600, z=0.85, mode="set").key(0.0, y=-80, x=40, mode="inout", dur=1.3)
    cam.key(cap(sh, 1), z=1.15, mode="snap")
    tag = sh.add(PROP("tag", ("tag",), PR.sale_tag, x=-80, y=-520, s=1.25, z=5))
    tag.key(0, {"rot": 70, "op": 0.0}, mode="set").key(0.25, {"op": 1.0}, mode="set").key(0.25, {"rot": -14}, mode="snap")
    tag.key(cap(sh, 1), {"rot": 12, "sq": 0.04}, mode="snap").key(cap(sh, 1) + 0.35, {"rot": -4, "sq": 0}, mode="soft")
    sh.add(Glint(cap(sh, 1) + 0.1, pos=(-70, -238), size=1.4))
    sh.sfx += [(0.25, "whoosh"), (cap(sh, 1), "hit"), (cap(sh, 1) + 0.1, "chime")]

    # S03 ---------------------------------------------------------------
    cam = Camera(300, -2300, 0.42)
    sh = mk(3, "paris_night", cam, "WIDE", "Establishing: Paris skyline, moon and tower; camera cranes down to the rooftops.")
    cam.key(0, x=300, y=-2400, z=0.42, mode="set").key(0.0, y=-1050, x=0, z=0.5, mode="inout", dur=sh.dur)
    sh.sfx += [(0.05, "whoosh"), (sh.captions[1][0], "chime")]

    # S04 ---------------------------------------------------------------
    cam = Camera(-60, -1080, 1.25)
    sh = mk(4, "paris_night", cam, "CLOSE-UP", "Lustig close-up: tips his fingers to his hat brim, grin, gold tooth glint.")
    cam.key(0, x=-40, y=-1060, z=1.22, mode="set").key(0.0, z=1.38, mode="inout", dur=sh.dur)
    sh.dof.key(0, 9.0, "set")
    L = sh.add(LUS(-180, -380, 1.0, lw=0.85, z=2))
    L.key(0, {"head.v": "neutral", "uarm_n.rot": -10, "farm_n.rot": -20}, mode="set")
    L.key(0.4, {"uarm_n.rot": 150, "farm_n.rot": 42, "hand_n.v": "pinch", "hand_n.rot": 0, "head.rot": -4})
    L.key(0.75, {"head.v": "smug"}).key(1.4, {"head.v": "wink", "head.rot": -8}).key(1.9, {"head.v": "smug"})
    sh.add(Glint(0.85, actor=L, part_name="head", local=(95, -150), size=1.0))
    sh.sfx += [(0.4, "swish"), (0.85, "chime")]

    # S05 ---------------------------------------------------------------
    cam = Camera(80, -300, 1.0, rot=0)
    sh = mk(5, "paris_night", cam, "INSERT", "His calling cards fan out: Comte, Baron, Directeur, Capitaine.")
    sh.dof.key(0, 14.0, "set")
    cam.key(0, x=0, y=-1100, z=0.9, mode="set").key(0, z=1.0, rot=-4, mode="inout", dur=sh.dur)
    for k in range(4):
        c = sh.add(PROP(f"card{k}", ("card", k), lambda svg, v, kk=k: PR.calling_card(svg, kk), x=-260, y=-760,
                        s=0.9, z=3 + k))
        c.key(0, {"rot": -4, "op": 1.0 if k == 0 else 0.0}, mode="set")
        c.key(0.12 + 0.18 * k, {"op": 1.0}, mode="set").key(0.12 + 0.18 * k, {"rot": -4 - 14 * k}, mode="snap")
    hand = sh.add(PROP("lhand", ("lhand_pinch",), lambda svg, v: CS.lustig_hand(svg, "pinch", "near"), x=-250, y=-560,
                       s=1.9, rot=-150, z=10))
    sh.sfx += [(0.12 + 0.18 * k, "flick") for k in range(4)]

    # S06 ---------------------------------------------------------------
    cam = Camera(40, -1010, 1.05)
    sh = mk(6, "salon", cam, "CLOSE-UP", "Lustig reads a newspaper; eyes peek over the top; brows climb.")
    sh.dof.key(0, 10.0, "set")
    cam.key(0, z=1.0, mode="set").key(0, z=1.12, y=-1040, mode="inout", dur=sh.dur)
    L = sh.add(LUS(-40, -250, 1.0, lw=0.9, z=1))
    L.key(0, {"head.v": "neutral", "head.rot": 4}, mode="set").key(0.5, {"head.v": "smug", "head.rot": -2})
    L.key(1.1, {"head.v": "talk2"}).key(1.4, {"head.v": "smug"})
    paper = sh.add(PROP("paper", ("news",), PR.newspaper, x=20, y=-610, s=0.62, z=5, rot=-3))
    paper.key(0, {"y": -560}, mode="set").key(0.45, {"y": -610, "rot": 2}, mode="snap")
    for k, (hx, hr) in enumerate(((-260, -10), (300, 10))):
        hp = sh.add(PROP(f"ph{k}", ("lhand_grip", k), lambda svg, v, kk=k: CS.lustig_hand(svg, "grip", "near" if kk else "far"),
                         x=hx, y=-830, s=1.0, rot=180 + hr, z=6))
        hp.key(0.45, {"y": -880}, mode="snap")
    sh.sfx += [(0.0, "paper"), (0.45, "paper")]

    # S07 ---------------------------------------------------------------
    cam = Camera(0, -260, 1.05)
    sh = mk(7, "salon", cam, "INSERT", "Newspaper close: 'LA TOUR ROUILLE !' — rust flakes — then 'Réparations: une fortune!' as coins drop in.")
    sh.dof.key(0, 18.0, "set")
    sh.hide = {("stable",)}
    cam.key(0, x=-40, y=-760, z=1.35, mode="set").key(0.2, y=-470, mode="inout", dur=1.1)
    cam.key(cap(sh, 1), x=40, y=-150, z=1.25, mode="inout", dur=0.7).key(cap(sh, 2), z=1.45, x=120, y=-120, mode="snap")
    sh.add(PROP("paper", ("news",), PR.newspaper, x=0, y=-400, s=0.95, z=2))
    for k in range(5):
        cn = sh.add(PROP(f"coin{k}", ("coin", k % 3), lambda svg, v, kk=k % 3: PR.coin_sprite(svg, kk),
                         x=150 + k * 70, y=-900, s=0.9, z=4))
        tk = cap(sh, 2) - 0.1 + k * 0.12
        cn.key(0, {"op": 0.0}, mode="set").key(tk, {"op": 1.0, "y": -700}, mode="set")
        cn.key(tk, {"y": -80 - (k % 2) * 40, "rot": 30 * k}, mode="snap")
        sh.sfx.append((tk + 0.05, "coin"))
    sh.sfx += [(0.0, "whoosh")]

    # S08 ---------------------------------------------------------------
    cam = Camera(-60, -1080, 1.15)
    sh = mk(8, "salon", cam, "REACTION", "Lustig lowers the paper; a slow, sly grin spreads; eyebrow up.")
    sh.dof.key(0, 10.0, "set")
    cam.key(0, z=1.1, mode="set").key(0.3, z=1.3, mode="snap")
    L = sh.add(LUS(-80, -280, 1.0, lw=0.9, z=1))
    L.key(0, {"head.v": "neutral", "head.rot": 0}, mode="set").key(0.25, {"head.v": "smug", "head.rot": -7})
    L.key(0.7, {"head.v": "wink"})
    paper = sh.add(PROP("paper", ("news",), PR.newspaper, x=-20, y=-560, s=0.62, z=5, rot=-3))
    paper.key(0, {"y": -600}, mode="set").key(0.15, {"y": -180, "rot": -8}, mode="snap")
    sh.add(Glint(0.45, actor=L, part_name="head", local=(95, -150), size=0.9))
    sh.sfx += [(0.15, "paper"), (0.45, "chime")]

    # S09 ---------------------------------------------------------------
    cam = Camera(0, -100, 0.95)
    sh = mk(9, "tabletop", cam, "INSERT", "Forged letterhead; a rubber stamp slams down: OFFICIEL.")
    cam.key(0, z=0.9, mode="set").key(0.45, z=1.08, mode="snap")
    sh.add(PROP("lh", ("letterhead",), PR.letterhead, x=0, y=0, s=0.95, z=1, rot=-4))
    mark = sh.add(PROP("mark", ("stampmark",), PR.stamp_mark, x=60, y=330, s=1.0, z=2, rot=-9))
    mark.key(0, {"op": 0.0}, mode="set").key(0.45, {"op": 1.0}, mode="set")
    st = sh.add(PROP("stamp", ("rstamp",), PR.rubber_stamp, x=60, y=-300, s=1.0, z=3, rot=-9))
    st.key(0, {"y": -420}, mode="set").key(0.42, {"y": 380, "sq": -0.08}, mode="snap").key(0.75, {"y": -200, "sq": 0}, mode="snap")
    hp = sh.add(PROP("sthand", ("lhand_fist_s",), lambda svg, v: CS.lustig_hand(svg, "fist", "near"), x=70, y=-760,
                     s=1.6, rot=180, z=4))
    hp.key(0, {"y": -880}, mode="set").key(0.42, {"y": -100}, mode="snap").key(0.75, {"y": -680}, mode="snap")
    sh.sfx += [(0.42, "hit")]

    # S10 ---------------------------------------------------------------
    cam = Camera(-300, -760, 0.5)
    sh = mk(10, "salon", cam, "WIDE", "The salon: scrap dealers round the table; Lustig sweeps in, arms wide.")
    cam.key(0, x=-420, y=-470, z=0.54, mode="set").key(0, x=260, y=-500, z=0.58, mode="inout", dur=sh.dur)
    sh.cap_y = 1640
    looks = [("bowler", 260), ("cap", 560), ("specs", 860), ("homburg", 1160), ("thin", 1460)]
    for i, (lk, x) in enumerate(looks):
        d = sh.add(DEALER(lk, x, -190, 0.62, flip=False, z=1, lw=1.5))
        d.key(0.4 + i * 0.25, {"dy": -12}, mode="snap").key(0.6 + i * 0.25, {"dy": 0}, mode="soft")
    P = sh.add(POI(-20, 120, 0.42, lw=1.6, z=1))
    P.key(0, {"head.v": "neutral"}, mode="set").key(1.2, {"head.v": "greedy"}).key(2.2, {"head.v": "talk"})
    L = sh.add(LUS(-1000, 420, 0.58, lw=1.5, z=3))
    L.key(0, {"x": -1250, "head.v": "smug"}, mode="set").key(0.0, {"x": -700}, mode="inout", dur=0.9)
    L.key(0.9, {"uarm_n.rot": 105, "farm_n.rot": 20, "uarm_f.rot": -105, "farm_f.rot": -20, "hand_n.v": "palm",
                "hand_f.v": "palm", "head.v": "talk"}).key(1.9, {"head.v": "smug"})
    L.talk(0.9, 1.8)
    sh.sfx += [(0.0, "whoosh"), (0.9, "swish")]

    # S11 ---------------------------------------------------------------
    cam = Camera(0, 0, 0.62)
    sh = mk(11, "plaque", cam, "INSERT", "Brass plaque: HÔTEL DE CRILLON; a glint runs across it.")
    cam.key(0, x=-200, y=200, z=0.55, mode="set").key(0, x=0, y=-20, z=0.8, mode="inout", dur=sh.dur)
    sh.sfx += [(0.2, "chime")]

    # S12 ---------------------------------------------------------------
    cam = Camera(-80, -1080, 1.3)
    sh = mk(12, "salon", cam, "CLOSE-UP", "Lustig whispers behind a CONFIDENTIEL folder; Poisson's bald dome leans in (foreground).")
    sh.dof.key(0, 10.0, "set")
    cam.key(0, z=1.28, mode="set").key(0, z=1.4, x=-40, mode="inout", dur=sh.dur)
    L = sh.add(LUS(-260, -320, 1.0, lw=0.85, z=1))
    L.key(0, {"head.v": "whisper", "head.rot": 6, "uarm_n.rot": 8, "farm_n.rot": -162, "hand_n.v": "flat",
              "hand_n.rot": 10}, mode="set")
    L.key(0.5, {"head.v": "smug"}).key(0.8, {"head.v": "whisper", "head.rot": 9}).key(1.5, {"head.v": "smug"})
    fold = sh.add(PROP("folder", ("folder",), PR.folder, x=-560, y=-560, s=0.7, z=0, rot=-10))
    P = sh.add(POI(620, -10, 1.15, lw=0.8, z=4))
    P.key(0, {"head.v": "neutral", "rot": -6}, mode="set").key(0.6, {"x": 560, "head.rot": -6})
    sh.sfx += [(0.1, "shh")]

    # S13 ---------------------------------------------------------------
    cam = Camera(-200, -760, 0.52)
    sh = mk(13, "salon", cam, "WIDE", "Lustig taps the tower drawing on an easel: 'The city must sell.' The dealers gasp.")
    cam.key(0, x=-260, y=-470, z=0.56, mode="set").key(cap(sh, 1), z=0.7, x=-200, y=-520, mode="snap")
    sh.cap_y = 1640
    sh.add(PROP("easel", ("easel",), PR.easel, x=-400, y=420, s=0.6, z=2))
    for i, (lk, x) in enumerate(looks):
        d = sh.add(DEALER(lk, x, -190, 0.62, z=1, lw=1.5))
        d.key(cap(sh, 1) + 0.05 * i, {"v": "shock"}, mode="set").key(cap(sh, 1) + 0.05 * i, {"dy": -30}, mode="snap")
    P = sh.add(POI(-20, 120, 0.42, lw=1.6, z=1))
    P.key(0, {"head.v": "neutral"}, mode="set").key(cap(sh, 1), {"head.v": "shock"})
    P.shake(cap(sh, 1), cap(sh, 1) + 0.5)
    L = sh.add(LUS(-830, 440, 0.58, lw=1.5, z=3))
    L.key(0, {"head.v": "talk", "uarm_f.rot": -100, "farm_f.rot": -20, "hand_f.v": "point"}, mode="set")
    L.key(cap(sh, 1), {"uarm_f.rot": -125, "head.v": "anger"}).key(cap(sh, 1) + 0.5, {"head.v": "smug"})
    L.talk(0.0, cap(sh, 1))
    sh.sfx += [(cap(sh, 1), "sting")]

    # S14 ---------------------------------------------------------------
    cam = Camera(40, -1000, 1.25)
    sh = mk(14, "salon", cam, "CLOSE-UP", "Poisson close-up: licks his lips — then CHOMPS his cigar clean through.")
    sh.dof.key(0, 10.0, "set")
    cam.key(0, z=1.2, mode="set").key(cap(sh, 1), z=1.45, mode="snap")
    P = sh.add(POI(80, -150, 1.0, lw=0.85, z=1))
    P.key(0, {"head.v": "greedy"}, mode="set").key(0.45, {"head.v": "smug"}).key(cap(sh, 1), {"head.v": "chomp", "head.rot": 4})
    cig = sh.add(PROP("cigar", ("cigar", "w"), lambda svg, v: PR.cigar(svg, "whole"), attach=(P, "head", (-150, -134)),
                      s=1.0, rot=172, z=5))
    cig.key(0, {"rot": 168}, mode="set").key(cap(sh, 1), {"op": 0.0}, mode="set")
    bit = sh.add(PROP("cigbit", ("cigar", "b"), lambda svg, v: PR.cigar(svg, "bit"), x=0, y=0, s=1.0, z=6))
    bit.key(0, {"op": 0.0, "x": -250, "y": -840}, mode="set").key(cap(sh, 1), {"op": 1.0}, mode="set")
    bit.key(cap(sh, 1), {"y": -150, "x": -330, "rot": -160}, mode="smooth", dur=0.7)
    sh.sfx += [(cap(sh, 1), "crunch")]

    # S15 ---------------------------------------------------------------
    cam = Camera(80, -760, 0.82)
    sh = mk(15, "salon", cam, "MEDIUM", "André Poisson, huge in red plaid, puffs up with pride; dealers blurred behind.")
    sh.dof.key(0, 6.0, "set")
    sh.hide = {("stable",)}
    cam.key(0, x=140, y=-130, z=0.8, mode="set").key(0, x=40, y=-110, z=0.9, rot=2, mode="inout", dur=sh.dur)
    P = sh.add(POI(60, 300, 1.0, lw=0.95, z=1))
    P.key(0, {"head.v": "neutral"}, mode="set").key(0.25, {"head.v": "smug", "sq": 0.04, "head.rot": -8,
                                                            "uarm_n.rot": 40, "farm_n.rot": 70, "uarm_f.rot": -40,
                                                            "farm_f.rot": -70})
    P.chuckle(0.4, 1.0)
    sh.sfx += [(0.25, "boing")]

    # S16 ---------------------------------------------------------------
    cam = Camera(0, -300, 1.0)
    sh = mk(16, "salon", cam, "INSERT", "Rich: his ringed fist dangles a gold watch that flashes.")
    sh.dof.key(0, 16.0, "set")
    sh.hide = {("stable",)}
    cam.key(0, y=-330, z=0.95, mode="set").key(0, z=1.1, mode="inout", dur=sh.dur)
    hp = sh.add(PROP("phand", ("phand_fist",), lambda svg, v: CS.poisson_hand(svg, "fist", "near"), x=40, y=-860, s=2.7,
                     rot=180, z=3))
    w = sh.add(PROP("watch", ("watch",), PR.pocket_watch, x=40, y=-700, s=1.3, z=2))
    w.key(0, {"rot": 25}, mode="set").key(0.05, {"rot": -12}, mode="snap").key(0.6, {"rot": 6}, mode="soft")
    sh.add(Glint(0.35, pos=(-25, -230), size=1.6))
    sh.sfx += [(0.35, "chime")]

    # S17 ---------------------------------------------------------------
    cam = Camera(-60, -820, 0.62)
    sh = mk(17, "salon", cam, "REACTION", "Poisson's hand shoots up like a schoolboy's; Lustig watches him, smug.")
    sh.dof.key(0, 4.0, "set")
    sh.hide = {("stable",)}
    cam.key(0, x=-80, y=230, z=0.68, mode="set").key(0, z=0.76, x=0, y=250, mode="inout", dur=sh.dur)
    L = sh.add(LUS(-500, 620, 0.75, lw=1.15, z=2))
    L.key(0, {"head.v": "neutral"}, mode="set").key(0.5, {"head.v": "smug", "head.rot": -6}).key(1.4, {"head.v": "wink"})
    P = sh.add(POI(330, 520, 0.8, lw=1.1, z=1))
    P.key(0, {"head.v": "talk"}, mode="set").key(0.15, {"uarm_n.rot": 175, "farm_n.rot": 8, "hand_n.v": "open",
                                                         "hand_n.rot": 0, "head.v": "greedy", "rot": 4})
    P.key(0.9, {"uarm_n.rot": 160}).key(1.3, {"uarm_n.rot": 178, "head.v": "talk"})
    P.talk(1.3, 2.2)
    sh.sfx += [(0.15, "swish")]

    # S18 ---------------------------------------------------------------
    cam = Camera(40, -900, 1.4)
    sh = mk(18, "salon", cam, "CLOSE-UP", "Madame Poisson raises her gold lorgnette; one huge magnified eye narrows.")
    sh.dof.key(0, 11.0, "set")
    cam.key(0, z=1.35, mode="set").key(0, z=1.5, mode="inout", dur=sh.dur)
    M = sh.add(MAD(60, -260, 1.6, lw=0.75, z=1))
    M.key(0, {"head.v": "neutral", "uarm_n.rot": 60, "farm_n.rot": 120}, mode="set")
    M.key(0.3, {"head.v": "suspect+lorg", "uarm_n.rot": 150, "farm_n.rot": 70, "hand_n.v": "pinch", "head.rot": -6})
    M.noblink.append((0, 10))
    sh.sfx += [(0.3, "sting_small")]

    # S19 ---------------------------------------------------------------
    cam = Camera(-200, 200, 0.95)
    sh = mk(19, "salon", cam, "INSERT", "A rat peeks out from behind a table leg and sniffs.")
    sh.dof.key(0, 3.0, "set")
    cam.key(0, x=-200, y=260, z=0.95, mode="set").key(0, z=1.08, mode="inout", dur=sh.dur)
    rt = sh.add(PROP("rat", ("rat",), PR.rat, x=-80, y=420, s=1.1, z=5))
    rt.key(0, {"x": -330, "op": 1.0}, mode="set").key(0.1, {"x": -90}, mode="snap").key(0.55, {"rot": -6, "sq": 0.06}, mode="snap")
    rt.key(0.8, {"rot": 2, "sq": 0}, mode="snap")
    sh.sfx += [(0.1, "squeak"), (0.15, "sting")]

    # S20 ---------------------------------------------------------------
    cam = Camera(-120, -900, 0.8)
    sh = mk(20, "salon", cam, "MEDIUM", "Lustig, hand on heart, 'confesses' with a sorrowful face; Madame watches from the right.")
    sh.dof.key(0, 6.0, "set")
    sh.hide = {("stable",)}
    cam.key(0, x=80, y=330, z=0.76, mode="set").key(0, z=0.86, x=-60, y=300, mode="inout", dur=sh.dur)
    L = sh.add(LUS(-200, 720, 0.95, lw=0.95, z=2))
    L.key(0, {"head.v": "neutral"}, mode="set").key(0.25, {"head.v": "sorrow", "head.rot": 10, "uarm_n.rot": -20,
                                                           "farm_n.rot": -150, "hand_n.v": "flat", "hand_n.rot": 0})
    L.key(1.2, {"head.rot": 14, "head.v": "sorrow"})
    M = sh.add(MAD(500, 760, 0.95, lw=0.95, z=1))
    M.key(0, {"head.v": "suspect"}, mode="set").key(1.0, {"head.v": "glare"})
    sh.sfx += [(0.25, "swish")]

    # S21 ---------------------------------------------------------------
    cam = Camera(0, -200, 0.75)
    sh = mk(21, "salon", cam, "INSERT", "His pockets turn out empty; a moth flutters free.")
    sh.dof.key(0, 14.0, "set")
    sh.hide = {("stable",)}
    cam.key(0, y=-160, z=0.8, mode="set").key(0, z=0.9, mode="inout", dur=sh.dur)
    pk = sh.add(PROP("pockets", ("pockets",), PR.pockets, x=0, y=-560, s=1.45, z=1))
    pk.key(0, {"sq": -0.06}, mode="set").key(0.15, {"sq": 0.0}, mode="snap")
    mo = sh.add(PROP("moth", ("moth", 0), lambda svg, v: PR.moth(svg, 0), x=330, y=-450, s=1.0, z=3))
    mo.key(0, {"op": 0.0, "x": 480, "y": -200}, mode="set").key(0.4, {"op": 1.0}, mode="set").key(0.4, {"x": -150, "y": -1150}, mode="linear",
                                                                               dur=sh.dur)
    sh.sfx += [(0.15, "flap"), (0.45, "flutter")]

    # S22 ---------------------------------------------------------------
    cam = Camera(-60, -1060, 1.25)
    sh = mk(22, "salon", cam, "CLOSE-UP", "Lustig leans in, rubbing finger and thumb; on 'a bribe' — punch-in, gold-tooth grin.")
    sh.dof.key(0, 10.0, "set")
    cam.key(0, z=1.22, mode="set").key(cap(sh, 1), z=1.55, mode="snap")
    L = sh.add(LUS(-120, -330, 1.0, lw=0.85, z=1))
    L.key(0, {"head.v": "whisper", "head.rot": 8, "uarm_n.rot": 10, "farm_n.rot": -168, "hand_n.v": "rub",
              "hand_n.rot": 0}, mode="set")
    L.key(cap(sh, 1), {"head.v": "smug", "head.rot": -4})
    for k in range(6):
        L.key(0.1 + k * 0.16, {"hand_n.rot": -6 + 12 * (k % 2)}, mode="snap")
    sh.add(Glint(cap(sh, 1) + 0.12, actor=L, part_name="head", local=(95, -150), size=1.1))
    sh.sfx += [(cap(sh, 1), "chime")]

    # S23 ---------------------------------------------------------------
    cam = Camera(160, -900, 0.75)
    sh = mk(23, "salon", cam, "REACTION", "Poisson bursts out laughing, relieved; Madame lowers her lorgnette, satisfied.")
    sh.dof.key(0, 5.0, "set")
    sh.hide = {("stable",)}
    cam.key(0, x=220, y=180, z=0.76, mode="set").key(0.1, z=0.88, mode="snap")
    M = sh.add(MAD(600, 620, 0.9, lw=0.95, z=0))
    M.key(0, {"head.v": "suspect+lorg", "uarm_n.rot": 150, "farm_n.rot": 70, "hand_n.v": "pinch"}, mode="set")
    M.key(0.45, {"head.v": "smug", "uarm_n.rot": 20, "farm_n.rot": 40})
    P = sh.add(POI(60, 640, 0.95, lw=0.95, z=1))
    P.key(0, {"head.v": "neutral"}, mode="set").key(0.1, {"head.v": "joy", "head.rot": -10, "rot": -3})
    P.chuckle(0.15, sh.dur)
    sh.sfx += [(0.1, "laugh")]

    # S24 ---------------------------------------------------------------
    cam = Camera(-100, -780, 0.55)
    sh = mk(24, "salon", cam, "WIDE", "Wide: Poisson wags a knowing finger at Madame; Lustig stands by, all innocence.")
    cam.key(0, z=0.6, x=-120, y=-470, mode="set").key(0, z=0.66, x=-180, y=-490, mode="inout", dur=sh.dur)
    sh.cap_y = 1640
    L = sh.add(LUS(-760, 420, 0.58, lw=1.5, z=3))
    L.key(0, {"head.v": "sorrow"}, mode="set").key(1.0, {"head.v": "smug"})
    P = sh.add(POI(-20, 120, 0.42, lw=1.6, z=1))
    P.key(0, {"head.v": "talk", "uarm_n.rot": 150, "farm_n.rot": 30, "hand_n.v": "point", "hand_n.rot": 0}, mode="set")
    for k in range(5):
        P.key(0.2 + k * 0.22, {"hand_n.rot": -14 + 28 * (k % 2)}, mode="snap")
    P.talk(0.0, 1.4)
    M = sh.add(MAD(330, 210, 0.42, lw=1.6, z=1))
    M.key(0, {"head.v": "smug"}, mode="set").key(0.8, {"head.v": "talk"}).key(1.3, {"head.v": "smug"})
    sh.sfx += [(0.2, "swish")]

    # S25 ---------------------------------------------------------------
    cam = Camera(40, -1000, 1.25)
    sh = mk(25, "salon", cam, "CLOSE-UP", "Poisson taps his nose — only a real bureaucrat would ask for a bribe — and winks.")
    sh.dof.key(0, 10.0, "set")
    cam.key(0, z=1.2, mode="set").key(0, z=1.35, mode="inout", dur=sh.dur)
    P = sh.add(POI(80, -160, 1.0, lw=0.85, z=1))
    P.key(0, {"head.v": "smug", "uarm_n.rot": 150, "farm_n.rot": 30, "hand_n.v": "point", "hand_n.rot": 0}, mode="set")
    P.key(0.5, {"hand_n.rot": -12}).key(0.7, {"hand_n.rot": 8}).key(0.9, {"head.v": "talk"}).key(1.4, {"head.v": "smug"})
    P.talk(0.9, 1.4)
    sh.sfx += [(0.5, "tap"), (0.7, "tap")]

    # S26 ---------------------------------------------------------------
    cam = Camera(60, -820, 0.72)
    sh = mk(26, "salon", cam, "MEDIUM", "Across the table Poisson shoves a fat stack of francs to Lustig.")
    sh.dof.key(0, 4.0, "set")
    cam.key(0, x=0, y=-140, z=0.82, mode="set").key(0, x=-160, y=-150, z=0.9, mode="inout", dur=sh.dur)
    P = sh.add(POI(420, 170, 0.6, lw=1.3, z=1))
    P.key(0, {"head.v": "smug", "uarm_n.rot": 60, "farm_n.rot": 30, "hand_n.v": "flat"}, mode="set")
    P.key(0.3, {"uarm_n.rot": 85, "farm_n.rot": 10, "head.v": "talk"}).key(1.1, {"head.v": "smug"})
    L = sh.add(LUS(-620, 300, 0.6, lw=1.3, z=2))
    L.key(0, {"head.v": "neutral", "uarm_f.rot": -70, "farm_f.rot": -30, "hand_f.v": "palm"}, mode="set")
    L.key(0.9, {"head.v": "smug"})
    stack = sh.add(PROP("stack", ("notestack",), PR.note_stack, x=230, y=-200, s=0.45, z=8, front=True))
    stack.key(0, {"x": 230}, mode="set").key(0.3, {"x": -150}, mode="inout", dur=0.6)
    sh.sfx += [(0.35, "slide")]

    # S27 ---------------------------------------------------------------
    cam = Camera(0, -200, 0.85)
    sh = mk(27, "under", cam, "INSERT", "Under the table: an envelope passes from a fat hand to a thin one; gold ring flashes.")
    cam.key(0, z=0.85, mode="set").key(0, z=0.95, x=-60, mode="inout", dur=sh.dur)
    hp = sh.add(PROP("ph", ("phand_grip",), lambda svg, v: CS.poisson_hand(svg, "grip", "near"), x=700, y=-60, s=2.6, rot=95,
                     z=3))
    hp.key(0, {"x": 700}, mode="set").key(0.1, {"x": 260}, mode="inout", dur=0.45)
    env = sh.add(PROP("env", ("envelope",), PR.envelope, x=640, y=0, s=0.9, z=2))
    env.key(0, {"x": 640}, mode="set").key(0.1, {"x": 160}, mode="inout", dur=0.45).key(0.75, {"x": -300}, mode="inout", dur=0.4)
    lh = sh.add(PROP("lh", ("lhand_palm",), lambda svg, v: CS.lustig_hand(svg, "palm", "near"), x=-700, y=60, s=2.6, rot=-90,
                     z=4))
    lh.key(0, {"x": -700}, mode="set").key(0.2, {"x": -100}, mode="inout", dur=0.45).key(0.75, {"x": -520}, mode="inout", dur=0.4)
    sh.add(Glint(0.6, pos=(-80, 40), size=1.0))
    sh.sfx += [(0.55, "chime")]

    # S28 ---------------------------------------------------------------
    cam = Camera(-60, -800, 0.66)
    sh = mk(28, "train", cam, "WIDE", "Night train to Vienna: Lustig lounges by the window, poles whipping past; PARIS — WIEN plaque.")
    cam.key(0, x=-120, y=-700, z=0.8, mode="set").key(0, z=0.9, x=-180, y=-680, mode="inout", dur=sh.dur)
    cam.key(0, shake=6.0, mode="set")
    L = sh.add(LUS(-380, 60, 0.75, lw=1.1, z=1))
    L.key(0, {"body.v": "sit", "head.v": "smug", "uarm_n.rot": -60, "farm_n.rot": -60, "hand_n.v": "flat",
              "uarm_f.rot": -20, "farm_f.rot": 20}, mode="set")
    L.key(1.2, {"head.v": "joy"}).key(1.9, {"head.v": "smug", "head.rot": -6}).key(2.6, {"head.v": "wink"})
    L.chuckle(1.2, 1.9)
    case = sh.add(PROP("case", ("case", "c"), lambda svg, v: PR.suitcase(svg, "closed"), x=260, y=130, s=0.62, z=2))
    sh.sfx += [(0.0, "train")]

    # S29 ---------------------------------------------------------------
    cam = Camera(0, -760, 1.0)
    sh = mk(29, "train", cam, "INSERT", "The suitcase snaps open: bundles of francs; gold light on his grin.")
    sh.dof.key(0, 9.0, "set")
    cam.key(0, z=0.98, shake=4.0, mode="set").key(0.35, z=1.18, mode="snap")
    L = sh.add(LUS(-120, -170, 0.9, lw=0.95, z=0))
    L.key(0, {"head.v": "smug", "body.v": "sit", "uarm_n.rot": -80, "farm_n.rot": -30}, mode="set")
    L.key(0.35, {"head.v": "joy", "head.rot": -6})
    case = sh.add(PROP("case", ("case", "o"), lambda svg, v: PR.suitcase(svg, v), x=40, y=-60, s=0.95, z=3))
    case.key(0, {"v": "closed"}, mode="set").key(0.35, {"v": "open"}, mode="set").key(0.35, {"sq": 0.05}, mode="snap")
    case.key(0.6, {"sq": 0.0}, mode="soft")
    sh.add(Glint(0.55, actor=L, part_name="head", local=(95, -140), size=1.0))
    sh.add(Glint(0.45, pos=(-240, -390), size=1.2))
    sh.sfx += [(0.35, "clasp"), (0.4, "chime")]

    # S30 ---------------------------------------------------------------
    cam = Camera(60, -820, 0.8)
    sh = mk(30, "salon", cam, "MEDIUM", "Poisson reaches for the telephone... and pulls his hand back.")
    sh.dof.key(0, 7.0, "set")
    cam.key(0, x=60, y=-220, z=0.82, mode="set").key(0, z=0.9, x=0, y=-230, mode="inout", dur=sh.dur)
    tel = sh.add(PROP("tel", ("telephone",), PR.telephone, x=-300, y=-150, s=0.9, z=9, front=True))
    P = sh.add(POI(260, 150, 0.85, lw=1.0, z=1))
    P.key(0, {"head.v": "neutral", "uarm_n.rot": 30}, mode="set")
    P.key(0.3, {"uarm_n.rot": 95, "farm_n.rot": 10, "hand_n.v": "open", "head.v": "anger"})
    P.key(1.1, {"uarm_n.rot": 40, "farm_n.rot": 70, "head.v": "grief", "head.rot": 8})
    sh.sfx += [(0.3, "swish"), (1.1, "bonk")]

    # S31 ---------------------------------------------------------------
    cam = Camera(100, -980, 1.15)
    sh = mk(31, "salon", cam, "CLOSE-UP", "Too ashamed: Poisson's head sinks, hand over his eyes; Madame glares behind him.")
    sh.dof.key(0, 9.0, "set")
    cam.key(0, z=1.12, mode="set").key(0, z=1.22, y=-940, mode="inout", dur=sh.dur)
    M = sh.add(MAD(560, -150, 1.25, lw=0.85, z=0))
    M.key(0, {"head.v": "glare"}, mode="set")
    P = sh.add(POI(60, -120, 1.0, lw=0.85, z=1))
    P.key(0, {"head.v": "grief", "head.rot": 6}, mode="set")
    P.key(0.15, {"head.rot": 12, "head.dy": 22, "uarm_n.rot": 120, "farm_n.rot": 52, "hand_n.v": "flat",
                 "hand_n.rot": 0}, mode="smooth", dur=0.7)
    P.key(0, {"sq": 0}, mode="set").key(0.2, {"sq": -0.03}, mode="smooth", dur=0.8)
    sh.sfx += [(0.15, "sad")]

    # S32 ---------------------------------------------------------------
    cam = Camera(-200, -700, 0.6)
    sh = mk(32, "paris_night", cam, "WIDE", "Back in Paris by night: Lustig strides onto the rooftop and greets the tower.")
    cam.key(0, x=-320, y=-320, z=0.64, mode="set").key(0, x=-80, y=-290, z=0.7, mode="inout", dur=sh.dur)
    sh.cap_y = 1700
    L = sh.add(LUS(-900, 660, 0.7, lw=1.25, z=2))
    L.key(0, {"x": -1300, "body.v": "sneakA", "head.v": "smug"}, mode="set")
    L.key(0.0, {"x": -420}, mode="inout", dur=1.0)
    for k in range(6):
        L.key(0.16 * k, {"body.v": "sneakA" if k % 2 == 0 else "sneakB"}, mode="set")
    L.key(1.0, {"body.v": "stand", "uarm_f.rot": -130, "farm_f.rot": -20, "hand_f.v": "palm", "head.v": "joy"})
    sh.sfx += [(0.0, "steps"), (1.0, "chime")]

    # S33 ---------------------------------------------------------------
    cam = Camera(40, -780, 0.7)
    sh = mk(33, "paris_night", cam, "MEDIUM", "He pitches the tower again to a nervous new buyer; on 'again', a wink.")
    cam.key(0, x=40, y=-250, z=0.72, mode="set").key(cap(sh, 2), z=1.0, x=-300, y=-300, mode="snap")
    sh.cap_y = 1680
    B = sh.add(Actor("buyer2", single=(("buyer2",), lambda svg, v: CS.buyer2(svg, v)), x=420, y=660, s=0.75, flip=False,
                     z=1, seed=77, breath=0.012, lw=1.3))
    B.key(0, {"v": "shout"}, mode="set")
    L = sh.add(LUS(-380, 660, 0.72, lw=1.2, z=2))
    L.key(0, {"head.v": "talk", "uarm_f.rot": -100, "farm_f.rot": -10, "hand_f.v": "palm"}, mode="set")
    L.talk(0, cap(sh, 2))
    L.key(cap(sh, 2), {"head.v": "wink", "head.rot": -8})
    sh.add(Glint(cap(sh, 2) + 0.1, actor=L, part_name="head", local=(95, -150), size=1.0))
    sh.sfx += [(cap(sh, 2), "chime")]

    # S34 ---------------------------------------------------------------
    cam = Camera(80, -760, 0.66)
    sh = mk(34, "paris_day", cam, "REACTION", "By day: the buyer runs to a gendarme, pointing; the gendarme blows his whistle.")
    cam.key(0, x=0, y=-200, z=0.72, mode="set").key(cap(sh, 1), z=0.84, mode="snap")
    sh.cap_y = 1680
    B = sh.add(Actor("buyer2", single=(("buyer2",), lambda svg, v: CS.buyer2(svg, v)), x=420, y=660, s=0.75, flip=False,
                     z=1, seed=78, breath=0.012, lw=1.3))
    B.key(0, {"v": "shout", "x": 640}, mode="set").key(0, {"x": 240}, mode="inout", dur=0.6)
    G = sh.add(Actor("gendarme", single=(("gendarme",), lambda svg, v: CS.gendarme(svg, v)), x=-260, y=660, s=0.8,
                     flip=True, z=2, seed=79, breath=0.012, lw=1.2))
    G.key(0, {"v": "point"}, mode="set").key(cap(sh, 1), {"v": "whistle", "sq": 0.04}, mode="set")
    sh.sfx += [(cap(sh, 1), "whistle")]

    # S35 ---------------------------------------------------------------
    cam = Camera(-200, -820, 0.78)
    sh = mk(35, "paris_day", cam, "MEDIUM", "Lustig tiptoes away along the balustrade, hat low; the gendarme looks the wrong way.")
    cam.key(0, x=160, y=-250, z=0.8, mode="set").key(0, x=-420, mode="inout", dur=sh.dur)
    sh.cap_y = 1700
    G = sh.add(Actor("gendarme", single=(("gendarme",), lambda svg, v: CS.gendarme(svg, v)), x=700, y=560, s=0.55,
                     flip=True, z=0, seed=80, breath=0.012, lw=1.6))
    G.key(0, {"v": "whistle"}, mode="set")
    L = sh.add(LUS(300, 660, 0.75, lw=1.15, z=2, flip=True))
    L.key(0, {"x": 300, "head.v": "anger", "head.rot": 12, "uarm_n.rot": 150, "farm_n.rot": 42, "hand_n.v": "pinch",
              "uarm_f.rot": 30, "farm_f.rot": 30}, mode="set")
    L.key(0, {"x": -640}, mode="linear", dur=sh.dur)
    for k in range(int(sh.dur / 0.2) + 1):
        L.key(0.2 * k, {"body.v": "sneakA" if k % 2 == 0 else "sneakB", "dy": -14 * (k % 2)}, mode="set")
    L.key(0.7, {"head.v": "smug"})
    sh.sfx += [(0.1, "tiptoe"), (0.5, "tiptoe"), (0.9, "tiptoe")]

    # S36 ---------------------------------------------------------------
    cam = Camera(-200, -1100, 0.5)
    sh = mk(36, "cell", cam, "WIDE", "1947, a prison cell: light through the bars, dust in the beam, his top hat alone on the cot.")
    cam.key(0, x=-100, y=-1200, z=0.5, mode="set").key(0, x=-420, y=-700, z=0.68, mode="inout", dur=sh.dur)
    hat = sh.add(PROP("hat", ("tophat",), PR.top_hat, x=-560, y=-280, s=0.9, z=2, rot=-6))
    sh.add(Glint(1.2, pos=(-650, -500), size=1.2))
    sh.sfx += [(0.0, "toll"), (1.2, "chime_soft")]

    # S37 ---------------------------------------------------------------
    cam = Camera(0, -500, 0.62)
    sh = mk(37, "tabletop_pine", cam, "MEDIUM", "On the cell table: his death certificate; the camera slides down the page.")
    cam.key(0, x=0, y=-700, z=0.62, mode="set").key(0, y=150, z=0.78, mode="inout", dur=sh.dur)
    sh.add(PROP("cert", ("cert",), PR.certificate, x=0, y=0, s=1.0, z=1, rot=-2))
    sh.add(PROP("hat2", ("tophat",), PR.top_hat, x=-700, y=-650, s=0.9, z=2, rot=-12))
    sh.sfx += [(0.0, "paper")]

    # S38 ---------------------------------------------------------------
    cam = Camera(0, 520, 1.1)
    sh = mk(38, "tabletop_pine", cam, "INSERT", "Punch-in on the handwriting: 'Apprentice salesman'. Hold. Fade.")
    cam.key(0, x=0, y=540, z=1.0, mode="set").key(sh.captions[1][0], z=1.3, mode="snap").key(sh.captions[1][0] + 0.2, z=1.42,
                                                                                               mode="inout", dur=2.0)
    sh.add(PROP("cert", ("cert",), PR.certificate, x=0, y=0, s=1.0, z=1, rot=-2))
    sh.add(Glint(sh.captions[1][0] + 0.05, pos=(150, 560), size=1.3))
    sh.fade_out = 0.6
    sh.cap_y = 1640
    sh.sfx += [(sh.captions[1][0], "sting_end")]

    # re-time to the voiceover: warp each shot's authored time through its caption starts
    if vo:
        for sh in shots:
            v = vo["shots"][str(int(sh.id[1:]))]
            old_caps, new_caps = sh.captions, [tuple(c) for c in v["caps"]]
            src, dst = [0.0], [0.0]
            for (oa, _, _), (na, _, _) in zip(old_caps[1:], new_caps[1:]):
                src.append(oa)
                dst.append(na)
            src.append(sh.dur)
            dst.append(v["dur"])
            sh.warp = (np.array(dst), np.array(src))
            sh.adur = sh.dur
            sh.t0, sh.dur, sh.captions = v["t0"], v["dur"], new_caps
            sh.sfx = [(sh.to_new(t), n) for t, n in sh.sfx]

    # whips between shots: zoom-whips at location changes, blur-whips otherwise
    dirs = [(1, 0), (-1, 0), (0, 1), (0, -1)]
    for i in range(len(shots) - 1):
        a, b = shots[i], shots[i + 1]
        loc_change = a.setname != b.setname
        if loc_change:
            a.whip_out, b.whip_in = ("zoom", None, 3), ("zoom", None, 3)
        else:
            d = dirs[i % 4]
            a.whip_out, b.whip_in = ("blur", d, 3), ("blur", d, 2)
        a.sfx.append((a.dur - 0.05, "whoosh" if loc_change else "swish"))
    return shots

#!/usr/bin/env python3
"""Turn a spec and its aligned voice take into the film's timeline, cue list and cut voice track.

Reads  projects/<slug>/spec.json          the beats (scene, line, content), brand, palette
       projects/<slug>/build/align.json   word times in the take (tools/align.py)
Writes projects/<slug>/build/timeline.json  everything the picture and the soundtrack need
       src/data/current.json                the same, as the studio's default props (not with --style)
       public/projects/<slug>/vo.wav        the take, cut into phrases and re-placed on the grid

The rules are the ones that made the Penny explainer work and that the library's best reels share
(see LEARNINGS.md):
  · 120 BPM. Bar lines at 0.5 + 2k s, beats every 0.5 s, eighth notes every 0.25 s.
  · Phrases are cut from the take at the silences around them and re-placed: the first word at 0.4 s,
    then each phrase after a gap (0.45 s after . ? !, 0.2 s after a comma, else 0.35 s), snapped up to
    the eighth-note grid, + 0.05 s. A scene cuts in on the beat 0.2–0.65 s before its first word (on the
    eighth 0.3 s before, where the beat would clip the previous line), so cuts land on the kick.
  · Drops land on bar lines: the reveal (first word + 0.08), the dashboard after the breakdown
    (+ 0.1), the end card (logo on the bar, voice + 0.5).
  · "Until now." gets a bar of its own: a hard cut to black on a bar line, the voice 0.55 s later,
    the music silent; the pickup (riser) starts on the next bar and drops on the bar after its line.
  · Contrast ("Stop X. Start Y."): sentence 1 on a bar, sentence 2 on the next bar + 0.2, the music
    muffled under sentence 1. Triple: three words on three beats after a bar line.
  · A scene stays up long enough for its animation (min_len) even when its line is short.
  · Every moment a scene animates on is named (ev), and the sound effects are cued on the same names.
  · Holds of 3 s or more get a punch-in on their strongest sound (or a beat), so the picture changes
    every ~3 s and the change is heard too.

    python3 tools/plan.py <slug>
"""
from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))
from align import SR, load, norm, script_words  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FPS = 30
BPM = 120
BAR, BEAT, EIGHTH, GRID0 = 2.0, 0.5, 0.25, 0.5

# default gain (dB) per sound kind, from the Penny mix (library samples are loudness-matched first)
GAIN = {
    "bloop": -6, "boom": -5, "chime": -10, "click": -4, "deflate": -10, "ding": -11, "drawUp": -13, "impact": -7,
    "lift": -11, "notif": -12, "paper": -10, "pop": -15, "riser": -12, "scan": -12, "scratch": -11, "send": -8,
    "shimmerWhoosh": -7, "shutter": -6, "sparkle": -11, "swish": -10, "thud": -10, "tick": -11, "tickRoll": -14,
    "twinkle": -12, "typing": -13, "whoosh": -9, "whooshSoft": -9, "zip": -13,
}
PRODUCT = {"list", "rows", "transform", "match", "progress", "button"}
PUNCHABLE = PRODUCT | {"dashboard", "chat", "statement", "payoff"}
SIDE_BY_SIDE = {"list", "rows", "progress"}  # a line in a left column beside a card


# ───────────────────────────── grid ─────────────────────────────

def snap_up(x: float, g: float = EIGHTH) -> float:
    return math.ceil(x / g - 1e-6) * g


def bar_ceil(x: float) -> float:
    return GRID0 + math.ceil((x - GRID0) / BAR - 1e-6) * BAR


def half_ceil(x: float) -> float:
    """The next bar line or mid-bar (beat 3): for sections that may start half a bar early."""
    return GRID0 + math.ceil((x - GRID0) / (BAR / 2) - 1e-6) * (BAR / 2)


def bar_floor(x: float) -> float:
    return GRID0 + math.floor((x - GRID0) / BAR + 1e-6) * BAR


def gap_after(word: str) -> float:
    if re.search(r"[.?!][\"'’”]?$", word):
        return 0.45
    if word.endswith(","):
        return 0.2
    return 0.35


def r3(x: float) -> float:
    return round(float(x), 3)


# ───────────────────────────── spec helpers ─────────────────────────────

def palette_of(spec: dict) -> dict:
    presets = json.loads((ROOT / "tools/palettes.json").read_text())
    p = spec.get("palette", "ember")
    if isinstance(p, str):
        return presets[p]
    base = presets.get(p.get("base", "ember"), presets["ember"])
    return {**base, **{k: v for k, v in p.items() if k != "base"}}


# ───────────────────────────── looks: the film's style ─────────────────────────────

def look_of(spec: dict) -> dict:
    """The spec's look (tools/looks.json), by name or as {"look": name, ...overrides}; aurora by default."""
    looks = {k: v for k, v in json.loads((ROOT / "tools/looks.json").read_text()).items() if not k.startswith("_")}
    st = spec.get("style", "aurora")
    if isinstance(st, str):
        st = {"look": st}
    name = st.get("look", "aurora")
    if name not in looks:
        sys.exit(f"unknown look {name!r}: one of {', '.join(looks)}")
    base = json.loads(json.dumps(looks[name]))
    for k, v in st.items():
        if k == "look":
            continue
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            base[k] = {**base[k], **v}
        else:
            base[k] = v
    base["name"] = name
    return base


def _rgb(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float) / 255


def _hex(c) -> str:
    c = np.clip(np.asarray(c, float), 0, 1)
    return "#" + "".join(f"{int(round(x * 255)):02X}" for x in c)


def mix(a: str, b: str, t: float) -> str:
    return _hex(_rgb(a) * (1 - t) + _rgb(b) * t)


def lum(h: str) -> float:
    c = _rgb(h)
    c = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return float(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])


def hue(h: str) -> float:
    r, g, b = _rgb(h)
    mx, mn = max(r, g, b), min(r, g, b)
    if mx == mn:
        return 0.0
    d = mx - mn
    if mx == r:
        x = ((g - b) / d) % 6
    elif mx == g:
        x = (b - r) / d + 2
    else:
        x = (r - g) / d + 4
    return 60 * x


# Risograph spot inks and the partner each overprints best with
RISO = {"pink": "#FF48B0", "blue": "#0078BF", "yellow": "#FFE800", "green": "#00A95C", "orange": "#FF6C2F",
        "purple": "#765BA7", "teal": "#00838A", "red": "#FF665E", "federal": "#3D5588"}
RISO_PAIR = {"pink": "blue", "blue": "pink", "yellow": "teal", "green": "pink", "orange": "federal",
             "purple": "yellow", "teal": "orange", "red": "teal", "federal": "orange"}


def look_palette(look: dict, p: dict) -> dict:
    """Turn the brand palette into the look's colours (looks.json palette.mode)."""
    cfg = look.get("palette", {})
    mode = cfg.get("mode", "brand")
    q = dict(p)
    if mode == "stage":
        q.update(ink=cfg.get("ink", "#07080B"), card=cfg.get("card", "#121419"), text=cfg.get("text", "#ECEEF2"),
                 a2=mix(p["a1"], "#FFFFFF", 0.35), a3=p["a1"], tint=mix(p["a1"], "#FFFFFF", 0.6), deep=mix(p["a1"], "#07080B", 0.75))
    elif mode == "signal":
        # one signal colour: the bright brand colour on dark floors; on paper the deeper ink when the look asks
        sig = p["a1"]
        on_paper = p["inkAccent"][0] if cfg.get("signal") == "deep" else sig
        paper, ink = cfg.get("paper", "#EEECE7"), cfg.get("ink", "#111111")
        q.update(a1=sig, a2=sig, a3=sig, inkAccent=[on_paper, on_paper, on_paper], floor=paper, floorDeep=paper, ink=ink,
                 card=cfg.get("card", "#161616"), text=cfg.get("text", "#F4F2EE"), inkText=ink,
                 tint=mix(sig, paper, 0.55), deep=ink, extra=[mix(sig, ink, 0.35)], accentFloor=on_paper)
    elif mode == "riso":
        name = min(RISO, key=lambda k: min(abs(hue(RISO[k]) - hue(p["a1"])), 360 - abs(hue(RISO[k]) - hue(p["a1"]))))
        i1, i2 = RISO[name], RISO[RISO_PAIR[name]]
        light, dark = (i1, i2) if lum(i1) >= lum(i2) else (i2, i1)
        paper = cfg.get("paper", "#F4EEE2")
        # dark floors are the dark ink pushed towards black, so the brand ink still reads on them as a colour; the
        # accent is the light ink on dark floors and the dark ink on paper; the accent floor is the brand's own ink
        deep = mix(dark, "#141220", 0.62)
        q.update(a1=light, a2=dark, a3=light, inkAccent=[mix(dark, "#1D1A2A", 0.1), light, dark], floor=paper,
                 floorDeep=mix(paper, "#C9BBA0", 0.25), ink=deep, card=mix(dark, "#1D1A2A", 0.7), text=paper,
                 inkText="#1D1A2A", tint=mix(light, paper, 0.5), deep=deep, extra=[i1], accentFloor=i1)
    elif mode == "hud":
        cold = [c for c in (p["a2"], p["a1"], p["a3"], p["good"]) if 150 <= hue(c) <= 260]
        h = cold[0] if cold else "#5CF2D6"
        warm = next((c for c in (p["a1"], p["a3"], p["a2"]) if hue(c) < 60 or hue(c) > 320), "#FF9F43")
        ink = mix("#020405", h, 0.06)
        q.update(a1=warm, a2=h, a3=h, good=h, goodDeep=mix(h, ink, 0.4), ink=ink, card=mix(ink, h, 0.07),
                 text=mix("#FFFFFF", h, 0.18), tint=warm, deep=mix(h, ink, 0.8), inkAccent=[warm, warm, warm], extra=[warm])
    elif mode == "blocks":
        cand = [p["a1"], p["a3"], p["a2"], *(p.get("extra") or []), p["good"], p["inkAccent"][0]]
        blocks: list[str] = []
        for c in cand:
            if all(abs(hue(c) - hue(b)) % 360 > 25 for b in blocks):
                blocks.append(c)
        q.update(blocks=blocks[:5], card=mix(p["ink"], "#000000", 0.2))
    q.setdefault("accentFloor", q["a1"])
    return q


def word_index(words: list[dict], want, after: int = 0) -> int:
    if isinstance(want, int):
        return want
    w = norm(want)
    for i in range(after, len(words)):
        if norm(words[i]["text"]) == w:
            return i
    return -1


def min_len(b: dict) -> float:
    """Seconds from the scene's cut that its animation needs before the next scene may cut in."""
    s, d = b["scene"], b.get("data") or {}
    n = lambda k: len(d.get(k) or [])  # noqa: E731
    return {
        "list": 0.7 + 0.25 * n("items") + 0.7,
        "rows": 0.6 + 0.14 * n("items") + 0.9,
        "transform": 0.2 + 0.16 * max(1, n("sources")) + 0.55 + 0.55 + 0.12 * n("fields") + 0.7,
        "match": 0.5 + 0.35 * n("pairs") + 0.8,
        "progress": 0.3 + 1.35 + (0.45 if d.get("strike") else 0) + 0.7,
        "button": 1.7,
        "dashboard": 0.45 + 0.6 + 1.6 + (1.8 if d.get("proof") else 0) + 0.7,
        "chat": 0.25 + min(1.4, len(d.get("question", "")) * 0.035) + 0.15 + 0.25 + 0.9 + 0.8 + 0.6,
        "triple": 2.3,
        "reveal": 1.6,
    }.get(s, 0.0)


# ───────────────────────────── placement ─────────────────────────────

class Placer:
    """Places each part (sentence, or single word in a triple) of the take on the film's clock."""

    def __init__(self, align: dict):
        self.align = {b["id"]: b for b in align["beats"]}
        self.clips: list[dict] = []  # take [a, b] → film offset
        self.end = 0.0  # last placed word ends
        self.last = "."  # last placed word (for the gap rule)

    def next_start(self, floor: float = 0.0) -> float:
        """After the gap the last word asks for (and not before `floor`), on the next eighth note + 0.05."""
        return snap_up(max(self.end + gap_after(self.last), floor - 0.05)) + 0.05

    def place(self, part: dict, at: float) -> dict:
        off = at - part["words"][0]["start"]
        words = [{"text": w["text"], "start": r3(w["start"] + off), "end": r3(w["end"] + off)} for w in part["words"]]
        self.clips.append({"from": part["cut"][0], "to": part["cut"][1], "off": off})
        self.end = words[-1]["end"]
        self.last = words[-1]["text"]
        return {"start": words[0]["start"], "end": words[-1]["end"], "words": words}

    def place_seq(self, parts: list[dict], first_at: float) -> list[dict]:
        out = []
        for i, p in enumerate(parts):
            out.append(self.place(p, first_at if i == 0 else self.next_start()))
        return out


def plan(spec: dict, align: dict) -> dict:
    P = Placer(align)
    beats_in = spec["beats"]
    out: list[dict] = []
    mk: dict = {}  # music markers
    pin = None  # the next scene's cut, when a rule fixes it to a bar line
    win_in, win_min = 0.0, 0.0
    for i, sb in enumerate(beats_in):
        scene, style = sb["scene"], sb.get("style") or (sb.get("data") or {}).get("style")
        parts = [p for p in P.align[sb["id"]]["parts"] if p["words"]]
        if not parts:
            sys.exit(f"beat {sb['id']}: none of its words were found in the take")
        floor_t = win_in + win_min + 0.3 if scene != "same" else 0.0
        cut = "hard"
        if scene != "same":
            pin, use = None, pin  # a bar line the previous beat fixed for this one's cut
        else:
            use = None
        if i == 0:
            cin, placed = 0.0, P.place_seq(parts, 0.4)
        elif scene == "same":
            placed = P.place_seq(parts, P.next_start())
            cin, cut = placed[0]["start"], "soft"
        elif scene == "statement" and style == "until":
            cin = bar_ceil(max(P.end + 0.15, floor_t))
            placed = P.place_seq(parts, cin + 0.55)
            mk["until"] = (cin, cin + BAR)
            pin = cin + BAR
        elif scene == "statement" and style == "riser":
            cin = use if use is not None else bar_ceil(max(P.end + 0.15, floor_t))
            placed = P.place_seq(parts, cin + 0.15)
            drop = bar_ceil(P.end + 0.3)
            mk["pickup"] = (cin, drop)
            pin = drop
        elif scene == "statement" and style == "breakdown":
            cin = half_ceil(max(P.next_start() - 0.1, floor_t))
            placed = P.place_seq(parts, cin + 0.1)
            drop = bar_ceil(max(P.end + 0.2, cin + 1.9))
            mk["breakdown"] = (cin, drop)
            pin = drop
        elif scene in ("reveal", "dashboard") and use is not None:
            cin = use
            placed = P.place_seq(parts, cin + (0.08 if scene == "reveal" else 0.1))
        elif scene in ("reveal", "dashboard"):
            lead = 0.08 if scene == "reveal" else 0.1
            cin = bar_ceil(max(P.next_start() - lead, floor_t))
            placed = P.place_seq(parts, cin + lead)
        elif scene == "contrast":
            B = half_ceil(max(P.next_start(), floor_t + 0.5))
            s1 = P.place(parts[0], B)
            B2 = bar_ceil(P.end + 0.1)
            placed = [s1] + P.place_seq(parts[1:], B2 + 0.2) if len(parts) > 1 else [s1]
            cin = B - 0.5 if B - 0.5 >= out[-1]["end"] + 0.1 else B - 0.25
            mk["muffle"] = (B - 0.08, B2 - 0.03)
        elif scene == "triple":
            B = bar_ceil(max(P.next_start() - 0.5, floor_t))
            placed = [P.place(p, B + 0.5 * (k + 1)) for k, p in enumerate(parts)]
            cin = B
        elif scene == "cta":
            B = bar_ceil(max(P.next_start() - 0.5, P.end + 0.3, floor_t))
            placed = P.place_seq(parts, B + 0.5)
            cin = B
            mk["cta"] = B
        else:
            prev_end = P.end
            start = (use + 0.3) if use is not None else P.next_start(floor_t)
            placed = P.place_seq(parts, start)
            if use is not None:
                cin = use
            else:
                # cut on the beat (the kick) 0.2–0.65 s before the voice; on the eighth if that would clip a word
                cin = math.floor((start - 0.2) / BEAT + 1e-6) * BEAT
                if cin < prev_end + 0.02:
                    cin = start - 0.3
        if scene != "same":
            win_in, win_min = cin, min_len(sb)
        words = [w for p in placed for w in p["words"]]
        out.append({
            "id": sb["id"], "scene": scene, "line": " ".join(script_words(sb["line"])),
            "start": words[0]["start"], "end": words[-1]["end"], "words": words, "parts": placed,
            "in": r3(cin), "out": 0.0, "cut": cut, "floor": "dark", "accent": [], "dim": [], "ev": {},
            "data": {**(sb.get("data") or {}), **({"style": style} if style else {})},
            "_spec": sb,
        })
    # outs: the next window's cut
    for i, b in enumerate(out):
        nxt = next((x for x in out[i + 1:] if x["scene"] != "same"), None)
        b["out"] = nxt["in"] if nxt else None
    cta = next((b for b in out if b["scene"] == "cta"), out[-1])
    duration = math.ceil((cta["end"] + 2.4) / 0.5) * 0.5
    for b in out:
        if b["out"] is None:
            b["out"] = duration
    return {"beats": out, "duration": duration, "markers": mk, "clips": P.clips}


# ───────────────────────────── looks: floors and accents ─────────────────────────────

FLOOR_SCHEMES = {
    # Penny v3: dark for the problem and the promise, light for the walkthrough with its last step dark,
    # dark for the breakdown, light for the insights, dark for the close
    "penny": dict(problem="dark", until="black", riser="dark", walk="light", walk_last="dark", breakdown="dark",
                  proof="light", contrast="dark", other="dark"),
    # one dark stage throughout (keynote, HUD): the picture changes through light, cuts and the UI, not floors
    "stage": dict(problem="dark", until="black", riser="dark", walk="dark", walk_last="dark", breakdown="black",
                  proof="dark", contrast="dark", other="dark"),
    # paper with ink for the turns and the signal colour as a full-bleed floor at the two peaks
    "paper": dict(problem="light", until="black", riser="dark", walk="light", walk_last="dark", breakdown="dark",
                  proof="light", contrast="accent", other="light"),
    # print: paper, and the inks as full fields
    "print": dict(problem="light", until="dark", riser="accent", walk="light", walk_last="dark", breakdown="accent",
                  proof="light", contrast="dark", other="light"),
}


def looks(beats: list[dict], spec: dict, look: dict) -> None:
    """Floors by the look's scheme (FLOOR_SCHEMES; "blocks" gives every scene the next colour), accent words,
    and the reveal's exit floor. A beat's "floor" in the spec wins."""
    scheme = look.get("floors", "penny")
    sch = FLOOR_SCHEMES.get(scheme, FLOOR_SCHEMES["penny"])
    seen_reveal, seen_breakdown = False, False
    prev = "dark"
    feats = [i for i, b in enumerate(beats) if b["scene"] in PRODUCT]
    bd = next((i for i, b in enumerate(beats) if b["scene"] == "statement" and b["data"].get("style") == "breakdown"), len(beats))
    before = [i for i in feats if i < bd]
    last_dark = before[-1] if len(before) >= 3 else None
    n_blocks = max(1, len(look.get("_blocks") or [None] * 5))
    k_block = 0
    for i, b in enumerate(beats):
        sb, s, style = b["_spec"], b["scene"], b["data"].get("style")
        if s == "reveal":
            seen_reveal = True
        if s == "statement" and style == "breakdown":
            seen_breakdown = True
        if s == "same":
            role = None
        elif s in ("reveal", "triple", "payoff", "cta"):
            role = "own"
        elif s == "statement" and style in ("until", "riser", "breakdown"):
            role = style
        elif s == "problem":
            role = "problem"
        elif s == "contrast":
            role = "contrast"
        elif s in PRODUCT and seen_reveal and not seen_breakdown:
            role = "walk_last" if i == last_dark else "walk"
        elif s in ("dashboard", "chat") or (s in PRODUCT and seen_breakdown):
            role = "proof"
        elif s == "statement" and seen_reveal:
            role = "plain"
        else:
            role = "other"
        if role is None:
            f = prev
        elif role == "own":
            f = "own"
        elif scheme == "blocks":
            f = "black" if role == "until" else f"c{k_block % n_blocks}"
            if role != "until":
                k_block += 1
        elif role == "plain":
            f = prev if prev not in ("own", "black") else sch["walk"]
        else:
            f = sch[role]
        # a floor the spec names is kept when the look has that kind of floor (a "light" written for aurora means
        # nothing on keynote's all-dark stage, so the look's own floor stands)
        own = sb.get("floor")
        has = set(sch.values()) | {"own"} if scheme != "blocks" else {"black", "own", *(f"c{j}" for j in range(n_blocks))}
        b["floor"] = own if own and own in has else f
        prev = b["floor"]
        # accent words: the spec's, else the last word of a statement / problem / payoff, the name in the reveal
        ws = b["words"]
        if "accent" in sb:
            b["accent"] = [i for i in (word_index(ws, a) for a in sb["accent"]) if i >= 0]
        elif s in ("statement", "problem", "payoff"):
            b["accent"] = [len(ws) - 1]
        elif s == "reveal":
            i = word_index(ws, spec["product"])
            b["accent"] = [i] if i >= 0 else []
        if "dim" in sb:
            b["dim"] = [i for i in (word_index(ws, a) for a in sb["dim"]) if i >= 0]
    # the reveal zooms out into the next scene's floor
    for i, b in enumerate(beats):
        if b["scene"] == "reveal":
            nxt = next((x for x in beats[i + 1:] if x["scene"] != "same"), None)
            b["data"].setdefault("next", nxt["floor"] if nxt else "dark")


# ───────────────────────────── moments and sound cues ─────────────────────────────

class Cues:
    def __init__(self):
        self.items: list[dict] = []

    def add(self, name: str, t: float, kind: str, gain: float | None = None, **kw) -> None:
        c = {"name": name, "t": r3(t), "sfx": kind, "gain": GAIN[kind] if gain is None else gain}
        c.update({k: v for k, v in kw.items() if v is not None})
        self.items.append(c)


ENTRANCES = [("whoosh", -9, 0.5, None), ("swish", -10, None, "swipe_fast"), ("whoosh", -9, 0.45, "whoosh_transition"), ("swish", -10, None, None)]
NOTIF_SAMPLES = ["notif_message4", "notif_message_pop", "notif_sound3", "notif_1_2", "notif_task_pop"]


def moments(beats: list[dict], duration: float, spec: dict) -> list[dict]:
    C = Cues()
    ent = 0
    for i, b in enumerate(beats):
        s, d, ev, sb = b["scene"], b["data"], b["ev"], b["_spec"]
        style = d.get("style")
        tin, tout, id_ = b["in"], b["out"], b["id"]
        follow = []
        for x in beats[i + 1:]:
            if x["scene"] != "same":
                break
            follow.append(x)
        anchors = [p["start"] for p in b["parts"]] + [x["start"] for x in follow]

        def entrance():
            nonlocal ent
            kind, g, dur, sample = ENTRANCES[ent % len(ENTRANCES)]
            ent += 1
            C.add(f"{id_}.in", tin, kind, g, dur=dur, sample=sample)

        if s == "problem":
            frags = d.get("frags") or [{}]
            hit_i = b["accent"][0] if b["accent"] else len(b["words"]) - 1
            hit = b["words"][hit_i]["start"]
            step = min(0.28, max(0.12, (hit - tin - 0.1) / max(1, len(frags))))
            for k in range(len(frags)):
                t = tin + 0.05 + k * step
                ev[f"pop{k}"] = t - 0.05
                C.add(f"{id_}.pop{k}", t, "notif", -9 - min(6, k), pan=[-0.6, 0.55, -0.2, 0.75, -0.75, 0.35, -0.45][k % 7],
                      pitch=[0, 3, -2, 5, 1, 7, 4][k % 7], sample=NOTIF_SAMPLES[k % len(NOTIF_SAMPLES)], max=0.6 if k % 5 == 3 else None)
            ev["messHit"] = hit
            C.add(f"{id_}.hit", hit, "thud", -10)
            ev["out"] = tout - 0.33
            C.add(f"{id_}.out", tout - 0.33, "whoosh", -8, dur=0.55)
        elif s == "statement" and style == "until":
            C.add(f"{id_}.cut", tin, "boom", -9)
            acc = b["words"][b["accent"][0]] if b["accent"] else b["words"][-1]
            C.add(f"{id_}.shine", acc["start"] + 0.08, "sparkle", -18, pan=0.2, pitch=-2)
        elif s == "statement" and style == "riser":
            drop = tout
            ev["drop"] = drop
            acc = b["words"][b["accent"][0]] if b["accent"] else b["words"][-1]
            ev["shine"] = acc["start"] + 0.1
            C.add(f"{id_}.riser", drop - min(2.0, drop - tin), "riser", -12, dur=min(2.0, drop - tin))
            C.add(f"{id_}.shine", ev["shine"], "sparkle", -9)
            C.add(f"{id_}.drop", drop, "impact", -7)
        elif s == "statement" and style == "breakdown":
            C.add(f"{id_}.in", tin, "whooshSoft", -11, dur=0.5)
            C.add(f"{id_}.riser", tout - 1.9, "riser", -12, dur=1.9, sample="riser_subtle")
        elif s == "statement":
            entrance()
        elif s == "reveal":
            ev["drop"] = tin
            C.add(f"{id_}.pop", tin, "bloop", -6)
            k = word_index(b["words"], "your")
            if k > 0:
                ev["swap"] = b["words"][k]["start"] - 0.18
                C.add(f"{id_}.swap", ev["swap"], "whooshSoft", -10, dur=0.5)
            ev["zoom"] = tout - 0.3
            C.add(f"{id_}.zoom", ev["zoom"], "whoosh", -7, dur=0.5, sample="whoosh_woosh")
        elif s == "list":
            items = d.get("items") or []
            ev["card"] = tin + 0.05
            C.add(f"{id_}.card", ev["card"], "swish", -9)
            on0 = snap_up(ev["card"] + 0.55)
            for k in range(len(items)):
                ev[f"row{k}"] = ev["card"] + 0.15 + k * 0.08
                ev[f"on{k}"] = on0 + k * 0.25
                if k == 0:
                    C.add(f"{id_}.on0", ev["on0"], "click", -4)
                else:
                    C.add(f"{id_}.on{k}", ev[f"on{k}"], "tick", -10, pitch=[0, 2, 4, 5, 7, 9, 11][k % 7])
            ev["done"] = (ev[f"on{len(items) - 1}"] if items else on0) + 0.2
            C.add(f"{id_}.done", ev["done"], "chime", -12)
        elif s == "rows":
            items = d.get("items") or []
            ev["rows"] = tin + 0.05
            C.add(f"{id_}.in", tin, "whoosh", -9, dur=0.45)
            for k in range(len(items)):
                ev[f"chip{k}"] = ev["rows"] + 0.5 + k * 0.14
                C.add(f"{id_}.chip{k}", ev[f"chip{k}"], "tick", -11, pitch=[0, 2, 4, 5, 7, 9, 11][k % 7], sample="kenney_glass_006")
        elif s == "transform":
            srcs = d.get("sources") or [{}]
            fields = d.get("fields") or []
            C.add(f"{id_}.in", tin - 0.02, "whoosh", -9, dur=0.35, sample="remotion_whip")
            C.add(f"{id_}.shutter", tin + 0.2, "shutter", -6)
            for k in range(len(srcs)):
                ev[f"paper{k}"] = tin - 0.04 + k * 0.15
                C.add(f"{id_}.paper{k}", ev[f"paper{k}"] + 0.05, "paper", -9 - (k > 0), pan=[0.3, 0.1, -0.1, -0.3][k % 4],
                      sample="paper_on_paper" if k % 2 else None)
            ev["snap"] = ev[f"paper{len(srcs) - 1}"] + 0.45
            ev["scan"] = ev["snap"] + 0.15
            C.add(f"{id_}.scan", ev["scan"], "scan", -12, dur=0.55)
            for k in range(len(fields)):
                ev[f"field{k}"] = ev["scan"] + 0.55 + k * 0.12
                C.add(f"{id_}.field{k}", ev[f"field{k}"], "tick", -15, pitch=[0, 2, 4, 7, 9][k % 5], sample="kenney_glass_006")
        elif s == "match":
            pairs = d.get("pairs") or []
            C.add(f"{id_}.in", tin, "swish", -10)
            for k in range(len(pairs)):
                ev[f"pair{k}"] = tin + 0.5 + k * 0.35
                C.add(f"{id_}.line{k}", ev[f"pair{k}"], "zip", -13, pan=[-0.2, 0.0, 0.2, 0.1][k % 4])
                C.add(f"{id_}.badge{k}", ev[f"pair{k}"] + 0.26, "ding", -12, pitch=[0, 4, 7, 12][k % 4])
        elif s == "progress":
            entrance()
            ev["sweep"] = tin + 0.3
            ev["done"] = ev["sweep"] + 1.35
            C.add(f"{id_}.sweep", ev["sweep"], "tickRoll", -14, dur=1.35)
            C.add(f"{id_}.done", ev["done"], "chime", -10, sample="chime_notification")
            if d.get("strike"):
                ev["strike"] = ev["done"] + 0.45
                C.add(f"{id_}.strike", ev["strike"], "scratch", -11)
        elif s == "button":
            C.add(f"{id_}.in", tin, "swish", -11)
            ev["click"] = max(tin + 0.9, b["end"] - 0.2)
            C.add(f"{id_}.click", ev["click"], "click", -4)
            C.add(f"{id_}.burst", ev["click"] + 0.04, "shimmerWhoosh", -7)
        elif s == "dashboard":
            kpis = d.get("kpis") or []
            if not any(c["t"] == tin for c in C.items):
                C.add(f"{id_}.drop", tin, "impact", -7)
            k0 = tin + 0.45
            for k in range(len(kpis)):
                ev[f"kpi{k}"] = k0 + k * 0.18
            C.add(f"{id_}.kpis", k0 + 0.05, "swish", -13, sample="swipe_fast")
            if kpis:
                C.add(f"{id_}.count", k0 + 0.25, "tickRoll", -15, dur=0.5)
            ev["chart"] = max(k0 + 0.8, anchors[1] - 0.1) if len(anchors) > 1 else k0 + 0.8
            C.add(f"{id_}.chart", ev["chart"], "drawUp", -13, dur=0.9)
            ev["toast"] = max(ev["chart"] + 1.1, anchors[2] - 0.1) if len(anchors) > 2 else ev["chart"] + 1.6
            C.add(f"{id_}.toast", ev["toast"], "chime", -10, pitch=7, sample="chime_toast")
            if d.get("proof"):
                ev["proof"] = max(ev["toast"] + 0.9, anchors[3] - 0.1) if len(anchors) > 3 else ev["toast"] + 1.0
                ev["proofDone"] = ev["proof"] + 0.95
                C.add(f"{id_}.proof", ev["proof"], "swish", -13)
                C.add(f"{id_}.proofCount", ev["proof"] + 0.2, "tickRoll", -15, dur=0.75)
                C.add(f"{id_}.proofDone", ev["proofDone"], "ding", -12, pitch=2)
        elif s == "chat":
            q = d.get("question", "")
            ev["type"] = tin + 0.25
            typing = min(1.4, max(0.5, len(q) * 0.035))
            ev["send"] = ev["type"] + typing + 0.15
            ev["think"] = ev["send"] + 0.25
            ev["answer"] = ev["think"] + 0.9
            ev["pill"] = ev["answer"] + 0.8
            C.add(f"{id_}.in", tin, "whoosh", -9, dur=0.45, sample="whoosh_transition")
            C.add(f"{id_}.focus", ev["type"] - 0.15, "click", -6)
            C.add(f"{id_}.typing", ev["type"], "typing", -13, dur=typing)
            C.add(f"{id_}.send", ev["send"], "send", -8)
            C.add(f"{id_}.think", ev["think"], "sparkle", -15, sample="sparkle_item")
            C.add(f"{id_}.answer", ev["answer"], "pop", -8, sample="pop_best_bubble")
            for k in range(len((d.get("answer") or {}).get("bars") or [])):
                C.add(f"{id_}.bar{k}", ev["answer"] + 0.17 + k * 0.1, "tick", -14, pitch=[0, 2, 4, 7, 9, 12][k % 6], sample="kenney_glass_006")
            C.add(f"{id_}.pill", ev["pill"], "ding", -14, pitch=4)
        elif s == "contrast":
            C.add(f"{id_}.in", tin, "whoosh", -9, dur=0.5)
            s1 = b["parts"][0]
            C.add(f"{id_}.sink", s1["words"][-1]["start"], "deflate", -10)
            if len(b["parts"]) > 1:
                s2 = b["parts"][1]
                ev["flip"] = s2["start"] - 0.08
                C.add(f"{id_}.lift", s2["start"] - 0.25, "lift", -11, dur=0.3)
                for k in range(6):
                    C.add(f"{id_}.bubble{k}", ev["flip"] + 0.35 + k * 0.15, "pop", -15, pitch=[0, 2, 4, 7, 9, 12][k], pan=[-0.6, 0.5, -0.3, 0.7, -0.7, 0.2][k])
                last = s2["words"][-1]["start"]
                C.add(f"{id_}.hot", last, "ding", -8, pitch=7)
                C.add(f"{id_}.hotSparkle", last + 0.02, "sparkle", -11, sample="sparkle_item")
        elif s == "triple":
            C.add(f"{id_}.in", tin, "click", -6)
            kinds = d.get("sfx") or ["shutter", "zip", "thud"]
            gains = {"shutter": -3, "zip": -5, "thud": -2, "click": -4, "pop": -6, "ding": -8, "impact": -8}
            for k, p in enumerate(b["parts"]):
                ev[f"w{k}"] = p["start"] - 0.02
                kind = kinds[k % len(kinds)]
                C.add(f"{id_}.w{k}", p["start"], kind, gains.get(kind, GAIN[kind]), pan=[-0.2, 0.2, 0.0][k % 3])
        elif s == "payoff":
            C.add(f"{id_}.in", tin, "whooshSoft", -9, dur=0.5)
            C.add(f"{id_}.moon", tin + 0.45, "bloop", -10, pitch=5)
            acc = b["words"][b["accent"][0]] if b["accent"] else b["words"][-1]
            C.add(f"{id_}.twinkle", acc["start"], "twinkle", -12)
        elif s == "cta":
            ev["logo"] = tin
            C.add(f"{id_}.logo", tin, "boom", -5)
            k = word_index(b["words"], spec.get("wordmark") or spec["product"])
            if k < 0:
                k = word_index(b["words"], spec["product"])
            ev["brand"] = b["words"][k]["start"] - 0.05 if k >= 0 else tin + 0.8
            ev["brand"] = max(ev["brand"], tin + 0.45)
            sh = b["parts"][1]["start"] - 0.05 if len(b["parts"]) > 1 else ev["brand"] + 0.9
            ev["shimmer"] = max(sh, ev["brand"] + 0.6)
            C.add(f"{id_}.shimmer", ev["shimmer"], "sparkle", -12)
            ev["click"] = min(ev["shimmer"] + 1.0, duration - 1.0)
            C.add(f"{id_}.click", ev["click"], "click", -6)
            ev["fadeOut"] = duration - 0.7
        elif s == "same":
            pass
        # spec overrides: "at": { moment: "word" | seconds after the cut }
        for name, v in (sb.get("at") or {}).items():
            if isinstance(v, (int, float)):
                ev[name] = tin + v
            else:
                for x in [b] + follow:
                    k = word_index(x["words"], v)
                    if k >= 0:
                        ev[name] = x["words"][k]["start"] - 0.05
                        break
        b["ev"] = {k: r3(v) for k, v in ev.items()}
    C.items.sort(key=lambda c: c["t"])
    return C.items


# ───────────────────────────── music sections and punch-ins ─────────────────────────────

def music(beats: list[dict], mk: dict, duration: float) -> dict:
    first = beats[0]
    reveal = next((b for b in beats if b["scene"] == "reveal"), None)
    payoff = next((b for b in beats if b["scene"] == "payoff"), None)
    cta = mk.get("cta", duration)
    if "until" in mk:
        intro_end = mk["until"][0]
    elif "pickup" in mk:
        intro_end = mk["pickup"][0]
    elif reveal:
        intro_end = reveal["in"]
    else:
        intro_end = bar_ceil(first["end"] + 0.15)
    secs = [{"kind": "tension", "from": 0.0, "to": intro_end}]
    t = intro_end
    if "until" in mk:
        secs.append({"kind": "silence", "from": mk["until"][0], "to": mk["until"][1]})
        t = mk["until"][1]
    if "pickup" in mk:
        secs.append({"kind": "pickup", "from": mk["pickup"][0], "to": mk["pickup"][1]})
        t = mk["pickup"][1]
    drops = [t]
    dream = None
    if payoff:
        dream = max(bar_floor(payoff["in"] + 0.3), t + BAR)
        if dream >= cta:
            dream = None
    end_a = mk["breakdown"][0] if "breakdown" in mk else (dream or cta)
    secs.append({"kind": "groove", "from": t, "to": end_a, "energy": "A"})
    if "breakdown" in mk:
        a, b = mk["breakdown"]
        secs.append({"kind": "breakdown", "from": a, "to": b})
        secs.append({"kind": "groove", "from": b, "to": dream or cta, "energy": "B"})
        drops.append(b)
    if dream:
        secs.append({"kind": "dream", "from": dream, "to": cta})
    secs.append({"kind": "final", "from": cta, "to": duration})
    drops.append(cta)
    gates = [[r3(d - 0.06), r3(d)] for d in drops if d > 0.5]
    if "until" in mk:
        gates.insert(0, [r3(mk["until"][0] - 0.14), r3(mk["until"][0])])
    return {
        "bpm": BPM, "grid0": GRID0,
        "sections": [{**s, "from": r3(s["from"]), "to": r3(s["to"])} for s in secs if s["to"] - s["from"] > 0.01],
        "drops": [r3(d) for d in drops],
        "gates": gates,
        "muffle": [r3(x) for x in mk["muffle"]] if "muffle" in mk else None,
    }


STRONG = {"click", "chime", "ding", "pop", "impact", "thud", "bloop", "shutter", "send", "boom", "zip"}


def punch_ins(beats: list[dict], duration: float, cues: list[dict], scale: float = 1.08) -> list[dict]:
    """A 1.08× reframe inside every hold of 3 s or more, landing on the strongest nearby sound (a click,
    a chime, a pop) so the change is heard as well as seen; on a beat when there is none."""
    punches = []
    for k, b in enumerate(x for x in beats if x["scene"] != "same"):
        a, z = b["in"], b["out"]
        if b["scene"] not in PUNCHABLE or z - a < 3.0:
            continue
        if b["scene"] == "statement" and b["data"].get("style") in ("until", "riser"):
            continue
        mid = (a + z) / 2
        hits = [c["t"] for c in cues if c["sfx"] in STRONG and a + 0.8 <= c["t"] <= z - 0.9]
        at = min(hits, key=lambda t: abs(t - mid)) if hits else snap_up(max(a + 1.4, mid - 0.25), BEAT)
        if at > z - 0.8:
            continue
        x = 960 + (-90 if k % 2 else 90)
        # on a UI with its line at the top, push in from the line so it stays in frame
        y = 240 if b["scene"] in ("dashboard", "chat", "transform") else 540
        s = scale
        if b["scene"] in SIDE_BY_SIDE:
            # the line on the left and the card on the right fill the width: a hard punch pushes one of them out of
            # frame, so push in gently, from the middle
            s, x = min(scale, 1.05), 960
        punches.append({"at": r3(at), "until": r3(z), "s": s, "x": x, "y": y})
    return punches


# ───────────────────────────── the voice track ─────────────────────────────

def cut_vo(take: Path, clips: list[dict], duration: float, dst: Path) -> None:
    y = load(take)
    out = np.zeros(int(duration * SR) + SR)
    prev_end = 0
    for c in clips:
        a, b = int(c["from"] * SR), int(c["to"] * SR)
        at = int(round((c["from"] + c["off"]) * SR))
        if at < prev_end:  # never overlap the previous phrase: drop the head of this one
            a += prev_end - at
            at = prev_end
        seg = y[a:b].copy()
        if not len(seg):
            continue
        fi, fo = min(len(seg), int(0.004 * SR)), min(len(seg), int(0.012 * SR))
        seg[:fi] *= np.linspace(0, 1, fi)
        seg[-fo:] *= np.linspace(1, 0, fo)
        out[at: at + len(seg)] += seg[: max(0, len(out) - at)]
        prev_end = at + len(seg)
    dst.parent.mkdir(parents=True, exist_ok=True)
    sf.write(dst, out[: int(duration * SR)].astype(np.float32), SR, subtype="FLOAT")


# ───────────────────────────── main ─────────────────────────────

def main():
    slug = sys.argv[1]
    proj = ROOT / "projects" / slug
    spec = json.loads((proj / "spec.json").read_text())
    if "--style" in sys.argv:  # try another look without touching the spec: --style swiss | '{"look": "swiss", ...}'
        v = sys.argv[sys.argv.index("--style") + 1]
        spec["style"] = json.loads(v) if v.lstrip().startswith("{") else v
    align = json.loads((proj / "build" / "align.json").read_text())
    p = plan(spec, align)
    beats, duration = p["beats"], p["duration"]
    look = look_of(spec)
    palette = look_palette(look, palette_of(spec))
    look["_blocks"] = palette.get("blocks")
    looks(beats, spec, look)
    look.pop("_blocks", None)
    cues = moments(beats, duration, spec)
    tl = {
        "slug": slug,
        "product": spec["product"],
        "wordmark": spec.get("wordmark", spec["product"].lower()),
        "tagline": spec.get("tagline", ""),
        "cta": spec.get("cta", f"Try {spec['product']}"),
        "url": spec.get("url"),
        "duration": duration,
        "fps": FPS,
        "bpm": BPM,
        "palette": palette,
        "look": {k: v for k, v in look.items() if k not in ("about", "best_for", "sfx", "fit", "reels", "remix")},
        "audio": f"projects/{slug}/mix.wav",
        "beats": [{k: v for k, v in b.items() if not k.startswith("_")} for b in beats],
        "punches": punch_ins(beats, duration, cues, float(look.get("punch", 1.08))) if look.get("punch", 1.08) > 1 else [],
        "music": {**music(beats, p["markers"], duration), "score": look.get("score", "bright"),
                  **({"transpose": spec["transpose"]} if "transpose" in spec else {})},
        "sfx": look.get("sfx", {}),
        "cues": cues,
        "vo": {"take": align["source"], "clips": [{k: r3(v) for k, v in c.items()} for c in p["clips"]]},
    }
    if tl["url"] is None:
        del tl["url"]
    (proj / "build").mkdir(exist_ok=True)
    (proj / "build" / "timeline.json").write_text(json.dumps(tl, indent=1))
    if "--style" not in sys.argv:  # a look being tried leaves the studio on the project's own style
        (ROOT / "src/data/current.json").write_text(json.dumps(tl))
    vo = ROOT / "public/projects" / slug / "vo.wav"
    if align["source"]:
        cut_vo(proj / align["source"], p["clips"], duration, vo)
    else:  # an estimate: no voice yet, a silent track keeps the render and the mix working
        vo.parent.mkdir(parents=True, exist_ok=True)
        sf.write(vo, np.zeros(int(duration * SR), np.float32), SR, subtype="FLOAT")
    wins = [b for b in beats if b["scene"] != "same"]
    print(f"{slug}: look {look['name']} · {duration:.1f} s · {len(wins)} scenes · {len(tl['punches'])} punch-ins · {len(cues)} sound cues")
    for b in beats:
        print(f"  {b['in']:6.2f} → {b['out']:6.2f}  {b['scene']:<10} {b['floor']:<6} {b['start']:6.2f}–{b['end']:6.2f}  {b['line'][:60]}")
    print("  music:", " · ".join(f"{s['kind']} {s['from']:.2f}" for s in tl["music"]["sections"]))


if __name__ == "__main__":
    main()

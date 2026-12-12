#!/usr/bin/env python3
"""Match cuts: a chain of pictures that hold one shape in one place while the world around it changes.

Learned from @benkaluza.os's "Afterimage" (edit-inspiration/breakdowns/Dg2RWyjoS0K.md): 44 match cuts in 30 s, eyes
→ wings → circles → a horse through art → planets → back to the first frame. Every picture is a *plate* (a still,
or a short clip) with an *anchor*: the circle that matches (an eye, a planet, the centre of a spiral), its size and
its angle. The renderer holds the anchor on one circle in the frame, so each cut matches by construction, and the
camera (push, pull, spin) runs on across the cuts.

    python3 tools/matchcut.py fetch   <slug>      download the plates that have a "url" (plates.json) into footage/plates/
    python3 tools/matchcut.py auto    <slug>      propose anchors for plates without one (circles, eyes, else the centre)
    python3 tools/matchcut.py anchors <slug>      draw every plate with its anchor on a 0–1 grid → render/<slug>/anchors_NN.jpg
    python3 tools/matchcut.py plan    <slug>      edit.json + plates + the music grid → build/timeline.json
    python3 tools/matchcut.py check   <slug>      every cut: A's last frame | A and B overlaid | B's first frame → cuts_NN.jpg
    python3 tools/matchcut.py render  <slug> [--draft] [--from S --to S]

(studio.py runs plan/draft/render/sheets/measure/listen/post on a matchcut project the same way as on any other;
`studio.py match <fetch|auto|anchors|check> <slug>` runs the rest.)

Anchors are written in plates.json in the picture's own units: x and y from 0 to 1 across the width and height, r
as a share of the shorter side, angle in degrees clockwise from 3 o'clock (where the feature "points": the line
between two eyes, the tip of a spiral arm). Two points work too: {"a": [x, y], "b": [x, y]} (the two eyes): the
centre is between them, r is half the distance, the angle is the line from a to b.

The five kinds of match cut from the reel, and four more (each shot's "in"):

    seam      A on one side of a hard line through the anchor, B on the other, held a few frames (default 5), then B
    cut       a hard cut; only the anchor carries over
    mix       a short cross-fade between aligned pictures: reads as a morph (default 4 frames)
    through   (a shot field, not a cut) push from the plate's anchor into its "out" anchor, a smaller feature inside
              (the pupil, a spiral's core), which becomes the next plate's whole anchor
    overlay   (an edit field) a constant subject (a silhouette, a line, a golden spiral) that stays while the
              worlds change under it; "color": "auto" flips it dark or light to contrast with each world
    iris      B opens inside a circle on the anchor        luma   B shows through A's darks first
    wipe      the seam sweeps across                       spin   a fast turn with rotational blur through the cut
    zoom      a radial-blur punch through the cut          flash, glitch
"""
from __future__ import annotations

import argparse
import glob
import json
import math
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import soundfile as sf

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))
import dsp  # noqa: E402
import grade  # noqa: E402
import text as tx  # noqa: E402

SR = dsp.SR
SIZES = {"9:16": (1080, 1920), "4:5": (1080, 1350), "1:1": (1080, 1080), "4:3": (1440, 1080), "16:9": (1920, 1080)}
TRANS_FRAMES = {"seam": 5, "wipe": 6, "mix": 4, "iris": 7, "luma": 8, "spin": 8, "zoom": 6, "flash": 5, "glitch": 4, "cut": 0}
GOLDEN_B = math.log((1 + 5 ** 0.5) / 2) / (math.pi / 2)  # the golden spiral: r grows by φ every quarter turn


def proj_dir(slug: str) -> Path:
    p = ROOT / "projects" / slug
    if not (p / "edit.json").exists():
        sys.exit(f"no project {slug}")
    return p


def load_spec(slug: str) -> tuple[Path, dict, dict]:
    p = proj_dir(slug)
    spec = json.loads((p / "edit.json").read_text())
    plates = json.loads((p / spec.get("plates", "plates.json")).read_text())
    return p, spec, plates


def style_of(spec: dict) -> dict:
    styles = json.loads((TOOLS / "styles.json").read_text())
    st = json.loads(json.dumps(styles[spec.get("style", "matchcut")]))
    for k, v in (spec.get("style_overrides") or {}).items():
        if isinstance(v, dict) and isinstance(st.get(k), dict):
            st[k].update(v)
        else:
            st[k] = v
    for k in ("grade", "grain", "vignette", "accent"):
        if k in spec:
            st[k] = spec[k]
    return st


# ---------------------------------------------------------------- plates

def plate_path(proj: Path, name: str, pl: dict) -> Path:
    f = pl.get("file") or f"footage/plates/{name}.jpg"
    return (proj / f) if not Path(f).is_absolute() else Path(f)


def read_image(path: Path) -> np.ndarray:
    im = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if im is None:
        sys.exit(f"cannot read {path}")
    return cv2.cvtColor(im, cv2.COLOR_BGR2RGB)


def anchor_px(pl: dict, key: str, w: int, h: int) -> tuple[float, float, float, float] | None:
    """(cx, cy, r, angle) in pixels of the (flipped, if asked) picture."""
    a = pl.get(key)
    if a is None:
        return None
    short = min(w, h)
    if "a" in a and "b" in a:
        (x1, y1), (x2, y2) = a["a"], a["b"]
        x1, x2 = (1 - x1, 1 - x2) if pl.get("flip") else (x1, x2)
        p1, p2 = np.array([x1 * w, y1 * h]), np.array([x2 * w, y2 * h])
        c = (p1 + p2) / 2
        d = p2 - p1
        r = float(np.hypot(*d)) / 2 * a.get("scale", 1.0)
        ang = math.degrees(math.atan2(d[1], d[0]))
        return float(c[0]), float(c[1]), r, ang + a.get("angle", 0.0)
    x = 1 - a["x"] if pl.get("flip") else a["x"]
    ang = a.get("angle", 0.0)
    if pl.get("flip"):
        ang = 180 - ang
    return x * w, a["y"] * h, a["r"] * short, ang


class Plate:
    """A still (or a clip's frames) with a mip pyramid, so a big zoom out does not alias."""

    def __init__(self, path: Path, pl: dict, max_side: int = 4800):
        self.pl = pl
        img = read_image(path)
        s = max_side / max(img.shape[:2])
        if s < 1:
            img = cv2.resize(img, (int(img.shape[1] * s), int(img.shape[0] * s)), interpolation=cv2.INTER_AREA)
        if pl.get("flip"):
            img = np.ascontiguousarray(img[:, ::-1])
        if pl.get("adjust"):  # per-plate exposure / saturation, so a chain of sources sits together
            img = adjust(img, pl["adjust"])
        self.levels = [img]
        while min(self.levels[-1].shape[:2]) > 300:
            self.levels.append(cv2.pyrDown(self.levels[-1]))
        self.h, self.w = img.shape[:2]

    def warp(self, M: np.ndarray, W: int, H: int, border: str) -> np.ndarray:
        s = math.hypot(M[0, 0], M[1, 0])
        lv = int(np.clip(math.floor(math.log2(1 / s)) if s < 1 else 0, 0, len(self.levels) - 1))
        M2 = M.copy()
        M2[:, :2] *= 2 ** lv
        bm = {"black": cv2.BORDER_CONSTANT, "reflect": cv2.BORDER_REFLECT_101, "replicate": cv2.BORDER_REPLICATE}[border]
        return cv2.warpAffine(self.levels[lv], M2, (W, H), flags=cv2.INTER_LINEAR, borderMode=bm, borderValue=(0, 0, 0))


def adjust(img: np.ndarray, a: dict) -> np.ndarray:
    f = img.astype(np.float32) / 255
    if a.get("exposure"):
        f = f * 2 ** a["exposure"]
    if a.get("gamma"):
        f = np.clip(f, 0, 1) ** a["gamma"]
    if a.get("saturation") is not None:
        g = f.mean(2, keepdims=True)
        f = g + (f - g) * a["saturation"]
    return (np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8)


# ---------------------------------------------------------------- timing

def beat_time(grid: dict, b: float) -> float:
    beats = grid["beats"]
    bl = grid.get("beat") or (60 / grid["bpm"])
    if b <= 0:
        return beats[0] + b * bl
    k = int(math.floor(b))
    if k + 1 < len(beats):
        return beats[k] + (b - k) * (beats[k + 1] - beats[k])
    return beats[-1] + (b - (len(beats) - 1)) * bl


def time_of(x, grid: dict, shots: list[dict] | None = None, end: float | None = None) -> float:
    if isinstance(x, (int, float)):
        return float(x)
    if x == "drop":
        return float(grid["drop"])
    if x == "end":
        return float(end)
    if x == "stop":
        return float(grid["stops"][0]["at"])
    kind, _, v = str(x).partition(":")
    if kind == "beat":
        return beat_time(grid, float(v))
    if kind == "shot" and shots is not None:
        return shots[int(v)]["start"]
    if kind == "bar":
        return beat_time(grid, float(v) * 4)
    raise ValueError(f"unknown time {x!r}")


def music(spec: dict, proj: Path, st: dict) -> tuple[dict, dict]:
    import plan as planner  # the studio's music grid (a generated bed or a song's read)

    return planner.music_grid(spec, proj, st)


def shepard(dur: float, rate: float = 0.1, base: float = 55.0, octaves: int = 8, seed: int = 3,
            curve: list[list[float]] | None = None) -> np.ndarray:
    """A Shepard–Risset glissando: octave-spaced tones that glide up forever. `rate` is octaves per second; `curve`
    ([[t, rate], ...]) changes it over time. The sound of an infinite zoom."""
    n = dsp.N(dur)
    t = np.arange(n) / SR
    r = np.interp(t, [c[0] for c in curve], [c[1] for c in curve]) if curve else np.full(n, rate)
    pos = np.cumsum(r) / SR  # octaves travelled
    out = np.zeros(n)
    rng = np.random.default_rng(seed)
    for k in range(octaves):
        o = (k + pos) % octaves  # this voice's octave, wrapping
        f = base * 2 ** o
        amp = np.exp(-0.5 * ((o - octaves / 2) / (octaves / 6)) ** 2)  # loud in the middle, silent at both ends
        ph = 2 * np.pi * np.cumsum(f) / SR + rng.uniform(0, 2 * np.pi)
        out += amp * (np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.1 * np.sin(3 * ph))
    out /= np.abs(out).max() + 1e-9
    st = np.stack([out, np.roll(out, dsp.N(0.011))], 1)  # a little width
    return st


# ---------------------------------------------------------------- the plan

def ease(kind: str, u: float) -> float:
    if kind == "inout":
        if u <= 0 or u >= 1:
            return 0.0 if u <= 0 else 1.0
        return u * u * (3 - 2 * u)
    if kind == "out":
        return 1 - (1 - min(max(u, 0), 1)) ** 2 if 0 <= u <= 1 else (0.0 if u < 0 else 1.0)
    return u  # linear, and it extrapolates past the cut (a seam shows A a few frames after its shot)


def plan(slug: str) -> dict:
    proj, spec, plates = load_spec(slug)
    st = style_of(spec)
    W, H = SIZES[spec.get("format", st.get("format", "9:16"))]
    fps = spec.get("fps", 30)
    grid, mus = music(spec, proj, st)
    cam = {**st.get("camera", {}), **(spec.get("camera") or {})}
    R = cam.get("radius", 0.42) * H
    C = (cam.get("center", [0.5, 0.5])[0] * W, cam.get("center", [0.5, 0.5])[1] * H)
    P = plates.get("plates", plates)
    sizes = {}
    from PIL import Image

    for name, pl in P.items():
        path = plate_path(proj, name, pl)
        if not path.exists():
            sys.exit(f"plate {name}: no file at {path} (matchcut.py fetch {slug})")
        with Image.open(path) as pim:
            ww, hh = pim.size
        s = min(1.0, 4800 / max(ww, hh))  # Plate() caps the long side at 4800 px
        sizes[name] = (int(ww * s), int(hh * s))

    # shots
    shots, beat = [], float(spec.get("start_beat", 0))
    t_cursor = time_of(beat_time(grid, beat), grid)
    prev_to = cam.get("from", 1.0)
    trans = []
    for i, it in enumerate(spec["sequence"]):
        if "dur" in it:
            a, b = t_cursor, t_cursor + it["dur"]
            beat_a = None
        else:
            a, b = beat_time(grid, beat), beat_time(grid, beat + it.get("beats", 1))
            beat_a = beat
            beat += it.get("beats", 1)
        t_cursor = b
        sh = {"i": i, "start": round(a, 4), "end": round(b, 4), "beat": beat_a, "kind": it.get("kind", "plate")}
        if sh["kind"] == "plate":
            name = it["plate"]
            pl = P[name]
            w, h = sizes[name]
            an = anchor_px(pl, "anchor", w, h)
            if an is None:
                sys.exit(f"plate {name} has no anchor: matchcut.py auto {slug}, then look at anchors_NN.jpg")
            through = it.get("through")
            if through:  # this shot pushes into the anchor's centre by `through`
                out = (an[0], an[1], an[2] / through, an[3])
            elif pl.get("out"):  # a smaller feature inside (the pupil, a spiral's core) that becomes the next plate
                out = anchor_px(pl, "out", w, h)
            elif pl.get("through"):
                out = (an[0], an[1], an[2] / pl["through"], an[3])
            else:
                out = None
            same = out is None
            out = an if same else out
            f0 = it.get("from", prev_to if cam.get("chain", True) else 1.0)
            # a plate without an out anchor is pushed by the camera's (or the shot's) push factor; one with an out
            # anchor arrives at the same size it left, so the next plate starts where this one ends
            f1 = it.get("to", f0 * it.get("push", cam.get("push", 1.0)) if same else f0)
            sh.update(plate=name, a0=an, a1=out, R0=R * f0, R1=R * f1, ease=it.get("ease", cam.get("ease", "linear")),
                      turn=it.get("turn", 0.0), border=it.get("border", pl.get("border", cam.get("border", "reflect"))),
                      label=it.get("label", pl.get("label")))
            prev_to = f1
        else:
            sh["color"] = it.get("color", "#000000")
        tr = it.get("in", st.get("transition", "cut") if i else "cut")
        if isinstance(tr, str):
            tr = {"kind": tr}
        tr = {**tr}
        tr.setdefault("frames", TRANS_FRAMES.get(tr["kind"], 0))
        if i and tr["kind"] != "cut":
            tr["at"] = sh["start"]
            tr["dur"] = round(tr["frames"] / fps, 4)
            trans.append(tr)
        elif i:
            trans.append({"kind": "cut", "at": sh["start"], "frames": 0, "dur": 0})
        sh["in"] = tr
        shots.append(sh)
    duration = shots[-1]["end"] + float(spec.get("tail", 0.0))
    shots[-1]["end"] = round(duration, 4)

    # the camera's spin, integrated: deg/s keyframes at any cue time
    spin = cam.get("spin", 0.0)
    keys = [[0.0, float(spin)]] if isinstance(spin, (int, float)) else [[time_of(k[0], grid, shots, duration), float(k[1])] for k in spin]
    keys.sort()
    tt = np.arange(0, duration + 1, 1 / (fps * 4))
    rate = np.interp(tt, [k[0] for k in keys], [k[1] for k in keys])
    ang = np.r_[0, np.cumsum(rate[:-1]) / (fps * 4)]
    # each shot's own turn, accumulated
    turn_before = 0.0
    for sh in shots:
        sh["turn_before"] = turn_before
        turn_before += sh.get("turn", 0.0)

    # the log zoom, accumulated (the overlay spiral streams with it)
    z = 0.0
    for sh in shots:
        sh["zlog_before"] = z
        if sh["kind"] == "plate":
            s0, s1 = sh["R0"] / sh["a0"][2], sh["R1"] / sh["a1"][2]
            z += math.log(s1 / s0)

    # text cues
    ts = {**st.get("text", {}), **(spec.get("text_style") or {})}
    texts = []
    for c in spec.get("text", []):
        a = time_of(c["at"], grid, shots, duration)
        if "beats" in c:
            b = a + c["beats"] * (grid.get("beat") or 60 / grid["bpm"])
        else:
            b = a + c.get("dur", 1.0)
        texts.append({"start": round(a, 4), "end": round(min(b, duration), 4), "words": c["words"], "kind": c.get("kind", ts.get("kind", "slam")),
                      "accent": c.get("accent", []), "y": c.get("y"), "size": c.get("size"), "color": c.get("color")})
    labels = {**st.get("labels", {}), **(spec.get("labels") or {})}

    # fx
    fx = []
    for f in spec.get("fx", []):
        fx.append({"kind": f["kind"], "at": round(time_of(f["at"], grid, shots, duration), 4), "dur": f.get("dur", 0.25),
                   "amount": f.get("amount", 1.0)})
    if st.get("flash_on_drop") and grid.get("drop") and grid["drop"] < duration:
        fx.append({"kind": "flash", "at": grid["drop"], "dur": 0.18, "amount": 1.0})
    if st.get("shake_on_drop") and grid.get("drop") and grid["drop"] < duration:
        fx.append({"kind": "shake", "at": grid["drop"], "dur": 0.45, "amount": 1.0})

    # overlays
    overlays = []
    for o in spec.get("overlay", []):
        o = {**o}
        o["start"] = round(time_of(o.get("from", 0.0), grid, shots, duration), 4)
        o["end"] = round(time_of(o.get("to", "end"), grid, shots, duration), 4)
        if o.get("kind", "image") == "image":
            fs = sorted(glob.glob(str(proj / o["files"]))) if "files" in o else [str(proj / o["file"])]
            if not fs:
                sys.exit(f"overlay: no files for {o.get('files') or o.get('file')}")
            o["paths"] = fs
        overlays.append(o)

    # sound cues: the style's sound for each kind of cut, the drop, and any written in edit.json
    sfx = []
    smap = st.get("sfx", {})
    min_gap = spec.get("sfx_min_gap", st.get("sfx_min_gap", 0.2))
    last_t = -9.0
    for tr in trans:
        key = tr.get("sfx", smap.get(tr["kind"]))
        if not key or tr["at"] - last_t < min_gap:
            continue
        sfx.append({"t": tr["at"], "key": key, "align": "peak" if "whoosh" in key or "swipe" in key or "whip" in key else "onset",
                    "over": tr.get("over", spec.get("sfx_over", smap.get("over", -4))), "why": f"{tr['kind']} into shot at {tr['at']:.2f}"})
        last_t = tr["at"]
    if grid.get("drop") and grid["drop"] < duration:
        for k in (smap.get("drop") or []):
            sfx = [c for c in sfx if abs(c["t"] - grid["drop"]) > 0.15]
            sfx.append({"t": grid["drop"], "key": k, "align": "onset", "over": 2, "why": "the drop"})
    for c in spec.get("sfx", []):
        sfx.append({"t": round(time_of(c["at"], grid, shots, duration) + c.get("offset", 0.0), 4), "key": c["key"],
                    "align": c.get("align", "onset"), "over": c.get("over", 0), "why": c.get("why", "edit.json")})
    sfx.sort(key=lambda c: c["t"])

    # the music, with an optional Shepard riser under it
    build = proj / "build"
    build.mkdir(exist_ok=True)
    music_file = mus["file"]
    sp = spec.get("shepard")
    if sp:
        y, _ = sf.read(mus["file"], always_2d=True)
        y = y[dsp.N(mus.get("from", 0.0)):]
        n = max(len(y), dsp.N(duration + 0.5))
        y = np.vstack([y, np.zeros((n - len(y), y.shape[1]))]) if len(y) < n else y
        curve = [[time_of(k[0], grid, shots, duration), k[1]] for k in sp["curve"]] if sp.get("curve") else None
        s = shepard(n / SR, sp.get("rate", 0.1), sp.get("base", 55.0), curve=curve)
        for g in sp.get("mute", []):  # silence it where the music stops
            a, b = time_of(g[0], grid, shots, duration), time_of(g[1], grid, shots, duration)
            k = dsp.N(0.03)
            env = np.ones(n)
            env[dsp.N(a):dsp.N(b)] = 0
            env = np.convolve(env, np.ones(k) / k, mode="same")
            s *= env[:, None]
        # `gain` is relative to the music's own level (RMS): -10 = ten dB under the bed
        rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-9)  # noqa: E731
        y[:, :2] = y[:, :2] + s * (rms(y[:, :2]) / rms(s)) * dsp.db(sp.get("gain", -10))
        music_file = str(build / "music_shepard.wav")
        sf.write(music_file, y.astype(np.float32), SR, subtype="PCM_24")
        mus = {**mus, "file": music_file, "from": 0.0}

    tl = {"slug": slug, "style": spec.get("style", "matchcut"), "size": [W, H], "fps": fps, "duration": round(duration, 4),
          "bpm": grid.get("bpm"), "grid": {"beats": grid["beats"], "drop": grid.get("drop"), "stops": grid.get("stops", [])},
          "center": C, "radius": R, "spin_t": tt[:: 4].round(4).tolist(), "spin_deg": ang[:: 4].round(3).tolist(),
          "shots": shots, "transitions": trans, "text": texts, "text_style": ts, "labels": labels, "fx": fx, "overlays": overlays,
          "sfx": sfx, "music": {"file": music_file, "from": mus.get("from", 0.0), "gain": mus.get("gain", 0.0)},
          "grade": st.get("grade", "neutral"), "grain": st.get("grain", 0.0), "vignette": st.get("vignette", 0.0),
          "accent": st.get("accent", "#FFFFFF"), "watermark": spec.get("watermark"), "letterbox": 0,
          "duck": [], "plates": {n: {"path": str(plate_path(proj, n, p)), **{k: v for k, v in p.items() if k in ("flip", "adjust")}}
                                 for n, p in P.items()}}
    (build / "timeline.json").write_text(json.dumps(tl, indent=1))
    warn = coverage(tl, sizes)
    print(summary(tl))
    for w_ in warn:
        print("  ! " + w_)
    return tl


def coverage(tl: dict, sizes: dict) -> list[str]:
    """Warn when a plate is pushed past its resolution, or leaves frame corners to the border fill."""
    W, H = tl["size"]
    half_diag = math.hypot(W, H) / 2
    out = []
    for sh in tl["shots"]:
        if sh["kind"] != "plate":
            continue
        w, h = sizes[sh["plate"]]
        for key, R_ in (("a0", sh["R0"]), ("a1", sh["R1"])):
            cx, cy, r, _ = sh[key]
            s = R_ / r
            if s > 2.6:
                out.append(f"shot {sh['i']} ({sh['plate']}): {s:.1f}× upscale at its {'start' if key == 'a0' else 'end'}: soft. A bigger source or a larger anchor")
            reach = min(cx, cy, w - cx, h - cy) * s
            if reach < half_diag * 0.92 and sh["border"] == "black":
                out.append(f"shot {sh['i']} ({sh['plate']}): the picture covers {reach / half_diag:.0%} of the way to the corners: black shows")
    return out


def summary(tl: dict) -> str:
    n = sum(1 for s in tl["shots"] if s["kind"] == "plate")
    lens = sorted(s["end"] - s["start"] for s in tl["shots"])
    kinds = {}
    for t in tl["transitions"]:
        kinds[t["kind"]] = kinds.get(t["kind"], 0) + 1
    return (f"{tl['slug']}: {tl['duration']:.1f} s, {n} plates in {len(tl['shots'])} shots, a change every "
            f"{tl['duration'] / len(tl['shots']):.2f} s (median {lens[len(lens) // 2]:.2f} s); cuts: "
            + ", ".join(f"{k} {v}" for k, v in sorted(kinds.items(), key=lambda x: -x[1]))
            + f"; {len(tl['sfx'])} sound cues; {tl['bpm']} BPM")


# ---------------------------------------------------------------- the picture

class Picture:
    def __init__(self, tl: dict, scale: float):
        self.tl = tl
        self.scale = scale
        self.W, self.H = int(tl["size"][0] * scale) // 2 * 2, int(tl["size"][1] * scale) // 2 * 2
        self.fps = tl["fps"]
        self.C = (tl["center"][0] * scale, tl["center"][1] * scale)
        self.plates: dict[str, Plate] = {}
        self.vig = grade.vignette_mask(self.W, self.H, tl["vignette"]) if tl["vignette"] > 0 else None
        self.grain = grade.grain_frames(self.W, self.H, tl["grain"]) if tl["grain"] > 0 else None
        self.ov_cache: dict[str, np.ndarray] = {}
        self.spin_t = np.array(tl["spin_t"])
        self.spin_d = np.array(tl["spin_deg"])

    def plate(self, name: str) -> Plate:
        if name not in self.plates:
            info = self.tl["plates"][name]
            self.plates[name] = Plate(Path(info["path"]), info)
        return self.plates[name]

    def release(self, t: float):
        live = {s.get("plate") for s in self.tl["shots"] if s["start"] - 1.0 <= t <= s["end"] + 1.0}
        for k in list(self.plates):
            if k not in live:
                del self.plates[k]

    def spin(self, t: float) -> float:
        return float(np.interp(t, self.spin_t, self.spin_d))

    def matrix(self, sh: dict, t: float, extra_rot: float = 0.0, extra_zoom: float = 1.0) -> np.ndarray:
        """2×3: picture px → frame px, for shot `sh` at time t (u may run past 0..1 around a cut)."""
        d = max(sh["end"] - sh["start"], 1e-6)
        u = (t - sh["start"]) / d
        e = ease(sh["ease"], u)
        c0, c1 = np.array(sh["a0"][:2]), np.array(sh["a1"][:2])
        s0 = sh["R0"] / sh["a0"][2] * self.scale
        s1 = sh["R1"] / sh["a1"][2] * self.scale
        s = math.exp(math.log(s0) + (math.log(s1) - math.log(s0)) * e)
        if abs(s1 - s0) > 1e-9 * s0:
            w = (1 - s0 / s) * s1 / (s1 - s0)  # zoom about the one fixed point that takes c0 to c1
        else:
            w = e
        c = c0 + (c1 - c0) * w
        a_feat = sh["a0"][3] + (sh["a1"][3] - sh["a0"][3]) * e
        phi = self.spin(t) + sh["turn_before"] + sh.get("turn", 0.0) * min(max(u, 0), 1) + extra_rot
        rot = math.radians(phi - a_feat)
        s *= extra_zoom
        cr, sr = math.cos(rot) * s, math.sin(rot) * s
        M = np.array([[cr, -sr, 0.0], [sr, cr, 0.0]])
        M[:, 2] = np.array(self.C) - M[:, :2] @ c
        return M

    def zlog(self, sh: dict, t: float) -> float:
        if sh["kind"] != "plate":
            return sh["zlog_before"]
        d = max(sh["end"] - sh["start"], 1e-6)
        e = ease(sh["ease"], min(max((t - sh["start"]) / d, 0), 1))
        s0, s1 = sh["R0"] / sh["a0"][2], sh["R1"] / sh["a1"][2]
        return sh["zlog_before"] + math.log(s1 / s0) * e

    def shot_img(self, sh: dict, t: float, extra_rot: float = 0.0, extra_zoom: float = 1.0) -> np.ndarray:
        if sh["kind"] != "plate":
            img = np.zeros((self.H, self.W, 3), np.uint8)
            img[:] = tx.hex_rgb(sh.get("color", "#000000"))
            return img
        dx, dy, dr = self.shake(t)
        M = self.matrix(sh, t, extra_rot + dr, extra_zoom)
        M[0, 2] += dx
        M[1, 2] += dy
        return self.plate(sh["plate"]).warp(M, self.W, self.H, sh["border"])

    def shake(self, t: float) -> tuple[float, float, float]:
        for f in self.tl["fx"]:
            if f["kind"] == "shake" and f["at"] <= t < f["at"] + f["dur"]:
                q = (t - f["at"]) / f["dur"]
                a = (1 - q) ** 2 * f["amount"]
                k = t * 61.0
                return (math.sin(k * 1.7) * 0.022 * self.H * a, math.cos(k * 2.3) * 0.018 * self.H * a, math.sin(k * 1.1) * 2.5 * a)
        return 0.0, 0.0, 0.0

    def seam_mask(self, angle_deg: float, offset: float = 0.0) -> np.ndarray:
        """Boolean: True on B's side of a line through the centre at `angle_deg` (90 = vertical), shifted by `offset` px."""
        y, x = np.ogrid[0:self.H, 0:self.W]
        a = math.radians(angle_deg)
        nx, ny = math.sin(a), -math.cos(a)  # the normal: for a vertical line, +x (B on the right)
        return ((x - self.C[0]) * nx + (y - self.C[1]) * ny) > offset

    def transition(self, t: float) -> np.ndarray | None:
        shots = self.tl["shots"]
        for tr in self.tl["transitions"]:
            k, at, d = tr["kind"], tr["at"], tr.get("dur", 0)
            if k == "cut" or d <= 0:
                continue
            centred = k in ("mix", "luma", "spin", "zoom", "wipe")
            a0, a1 = (at - d / 2, at + d / 2) if centred else (at, at + d)
            if not (a0 - 1e-6 <= t < a1 - 1e-6):
                continue
            j = next(i for i, s in enumerate(shots) if abs(s["start"] - at) < 1e-4)
            A, B = shots[j - 1], shots[j]
            q = (t - a0) / max(d, 1e-6)
            if k == "seam":
                ang = tr.get("angle", 90) + (self.spin(t) if tr.get("turns") else 0)
                m = self.seam_mask(ang)
                img = self.shot_img(A, t)
                img[m] = self.shot_img(B, t)[m]
                if tr.get("line"):
                    self.draw_seam(img, ang, tr["line"], tr.get("line_color", "#FFFFFF"))
                return img
            if k == "wipe":
                ang = tr.get("angle", 90)
                reach = math.hypot(self.W, self.H) / 2
                m = self.seam_mask(ang, (0.5 - q) * 2 * reach * (1 if tr.get("dir", 1) > 0 else -1))
                img = self.shot_img(A, t)
                img[m] = self.shot_img(B, t)[m]
                return img
            if k == "mix":
                return cv2.addWeighted(self.shot_img(A, t), 1 - q, self.shot_img(B, t), q, 0)
            if k == "iris":
                r0 = (A["R1"] if A["kind"] == "plate" else 0) * self.scale * tr.get("from", 0.0)
                r1 = math.hypot(self.W, self.H) / 2 * 1.05
                r = r0 + (r1 - r0) * (q ** 1.6)
                y, x = np.ogrid[0:self.H, 0:self.W]
                dist = np.sqrt((x - self.C[0]) ** 2 + (y - self.C[1]) ** 2)
                soft = max(2.0, 0.01 * self.H)
                al = np.clip((r - dist) / soft, 0, 1)[..., None]
                return (self.shot_img(A, t) * (1 - al) + self.shot_img(B, t) * al).astype(np.uint8)
            if k == "luma":
                a_ = self.shot_img(A, t)
                lum = cv2.cvtColor(a_, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
                lum = cv2.GaussianBlur(lum, (0, 0), 0.006 * self.H)
                thr = q * 1.15
                al = np.clip((thr - (1 - lum if tr.get("bright") else lum)) / 0.12, 0, 1)[..., None]
                return (a_ * (1 - al) + self.shot_img(B, t) * al).astype(np.uint8)
            if k == "spin":
                total = tr.get("angle", 120)
                # A spins up into the cut, B spins down out of it: an ease-in / ease-out on the extra rotation
                if t < at:
                    p = (t - a0) / (d / 2)
                    rot, src = total / 2 * p * p, A
                    vel = total * p / d
                else:
                    p = (t - at) / (d / 2)
                    rot, src = -total / 2 * (1 - p) ** 2, B
                    vel = total * (1 - p) / d
                return self.spin_blur(src, t, rot, vel / self.fps)
            if k == "zoom":
                if t < at:
                    p = (t - a0) / (d / 2)
                    z, src = 1 + 0.6 * p * p, A
                else:
                    p = (t - at) / (d / 2)
                    z, src = 1 / (1 + 0.6 * (1 - p) ** 2), B
                return self.zoom_blur(src, t, z, 0.08 * (1 - abs(2 * q - 1)))
        return None

    def spin_blur(self, sh: dict, t: float, rot: float, step_deg: float) -> np.ndarray:
        n = int(np.clip(abs(step_deg) / 1.5, 1, 9))
        acc = np.zeros((self.H, self.W, 3), np.float32)
        for k in range(n):
            acc += self.shot_img(sh, t, rot - step_deg * k / max(n - 1, 1) * 0.5)
        return (acc / n).astype(np.uint8)

    def zoom_blur(self, sh: dict, t: float, z: float, spread: float) -> np.ndarray:
        n = int(np.clip(spread * 80, 1, 8))
        acc = np.zeros((self.H, self.W, 3), np.float32)
        for k in range(n):
            acc += self.shot_img(sh, t, 0.0, z * (1 + spread * k / max(n, 1)))
        return (acc / n).astype(np.uint8)

    def draw_seam(self, img, ang, width, color):
        a = math.radians(ang)
        L = math.hypot(self.W, self.H)
        dx, dy = math.cos(a) * L, math.sin(a) * L
        p1 = (int(self.C[0] - dx), int(self.C[1] - dy))
        p2 = (int(self.C[0] + dx), int(self.C[1] + dy))
        cv2.line(img, p1, p2, tx.hex_rgb(color), max(1, int(width * self.H)), cv2.LINE_AA)

    # ---- overlays: the constant subject

    def overlay(self, img: np.ndarray, o: dict, t: float, cur: dict) -> None:
        kind = o.get("kind", "image")
        p = (t - o["start"]) / max(o["end"] - o["start"], 1e-6)
        col = o.get("color", "#FFFFFF")
        if col == "auto":
            lum = float(cv2.cvtColor(img[int(self.H * 0.25):int(self.H * 0.75), int(self.W * 0.15):int(self.W * 0.85)],
                                     cv2.COLOR_RGB2GRAY).mean())
            col = o.get("dark", "#111111") if lum > o.get("threshold", 140) else o.get("light", "#F5F0E6")
        rgb = np.array(tx.hex_rgb(col), np.float32)
        alpha = o.get("opacity", 1.0) * min(1.0, (t - o["start"]) / max(o.get("fade", 0.0), 1e-6) if o.get("fade") else 1.0)
        alpha *= min(1.0, (o["end"] - t) / max(o.get("fade_out", 0.0), 1e-6) if o.get("fade_out") else 1.0)
        if kind == "spiral":
            layer = np.zeros((self.H, self.W), np.float32)
            b = o.get("b", GOLDEN_B)
            rot = math.radians(self.spin(t) + o.get("angle", 0.0)) - (self.zlog(cur, t) / b if o.get("stream", True) else 0.0) * o.get("stream_k", 1.0)
            rmax = math.hypot(self.W, self.H) * 0.62
            rmin = 0.004 * self.H
            th_max = math.log(rmax / rmin) / b
            draw = o.get("draw", 0.0)
            frac = min(1.0, (t - o["start"]) / draw) if draw else 1.0
            th = np.linspace(0, th_max * frac, int(900 * frac) + 2)
            r = rmin * np.exp(b * th)
            sgn = -1 if o.get("ccw") else 1
            pts = np.stack([self.C[0] + r * np.cos(sgn * th + rot), self.C[1] + r * np.sin(sgn * th + rot)], 1)
            w = max(1, int(o.get("width", 0.004) * self.H))
            cv2.polylines(layer, [np.round(pts * 4).astype(np.int32)], False, 1.0, w, cv2.LINE_AA, shift=2)
            if o.get("glow"):
                g = cv2.GaussianBlur(layer, (0, 0), w * 3)
                layer = np.clip(layer + g * o["glow"] * 2.5, 0, 1)
            a = (layer * alpha)[..., None]
            img[:] = (img * (1 - a) + rgb * a).astype(np.uint8)
            return
        # a picture (or a looping sequence of them) with alpha, at a fixed place in the frame
        paths = o["paths"]
        k = int((t - o["start"]) * o.get("fps", 12)) % len(paths)
        key = f"{paths[k]}|{self.H}|{o.get('size', 0.4)}"
        if key not in self.ov_cache:
            im = cv2.imread(paths[k], cv2.IMREAD_UNCHANGED)
            if im.shape[2] == 3:
                im = np.dstack([im, np.full(im.shape[:2], 255, np.uint8)])
            im = cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA)
            s = o.get("size", 0.4) * self.H / im.shape[0]
            self.ov_cache[key] = cv2.resize(im, (max(1, int(im.shape[1] * s)), max(1, int(im.shape[0] * s))), interpolation=cv2.INTER_AREA)
        patch = self.ov_cache[key].copy()
        if o.get("color"):
            patch[..., :3] = rgb.astype(np.uint8)
        tx.composite(img, patch, o.get("x", 0.5) * self.W, o.get("y", 0.5) * self.H, 1.0, alpha)

    # ---- one frame

    def frame(self, t: float) -> np.ndarray:
        tl, W, H = self.tl, self.W, self.H
        shots = tl["shots"]
        cur = next((s for s in shots if s["start"] - 1e-6 <= t < s["end"] - 1e-6), shots[-1])
        img = self.transition(t)
        if img is None:
            img = self.shot_img(cur, t)
        for f in tl["fx"]:
            if f["kind"] in ("glitch", "rgb") and f["at"] <= t < f["at"] + f["dur"]:
                img = rgb_split(img, (t - f["at"]) / f["dur"], t, f.get("amount", 1.0))
        for tr in tl["transitions"]:
            if tr["kind"] == "glitch" and tr["at"] <= t < tr["at"] + tr["dur"]:
                img = rgb_split(img, (t - tr["at"]) / tr["dur"], t, 1.0)
        img = grade.apply(np.ascontiguousarray(img), tl["grade"])
        if self.vig is not None:
            img = ((img.astype(np.uint16) * self.vig) >> 8).astype(np.uint8)
        for o in tl["overlays"]:
            if o["start"] <= t < o["end"]:
                self.overlay(img, o, t, cur)
        if self.grain is not None:
            g = self.grain[int(t * self.fps) % len(self.grain)]
            img = np.clip(img.astype(np.int16) + g, 0, 255).astype(np.uint8)
        # flashes: the style's flash on the drop, and flash cuts
        for f in tl["fx"] + [tr for tr in tl["transitions"] if tr["kind"] == "flash"]:
            if f["kind"] != "flash":
                continue
            q = t - f["at"]
            a = 0.0
            if -1.0 / self.fps <= q < 0:
                a = 0.45
            elif 0 <= q < f["dur"]:
                a = (1 - q / f["dur"]) ** 1.6
            if a > 0:
                img = cv2.addWeighted(img, 1 - a, np.full_like(img, 255), a, 0)
        img = np.ascontiguousarray(img)
        self.words(img, t, cur)
        return img

    def words(self, img: np.ndarray, t: float, cur: dict) -> None:
        tl, W, H = self.tl, self.W, self.H
        lb = tl["labels"]
        if cur.get("label") and lb.get("show", True):
            patch = tx.render(cur["label"], "label", W, H, lb.get("size", 0.022), lb.get("color", "#FFFFFF"), tl["accent"], (),
                              lb.get("font", "geist-mono"), lb.get("weight", 500), lb.get("case", "upper"))
            tx.composite(img, patch, lb.get("x", 0.5) * W, lb.get("y", 0.9) * H, 1.0, lb.get("opacity", 0.92))
        ts = tl["text_style"]
        for c in tl["text"]:
            if not (c["start"] - 1e-6 <= t < c["end"] - 1e-6):
                continue
            kind = c["kind"]
            font_name = ts.get("font", tx.DEFAULT_FONT.get(kind)) if kind == ts.get("kind") else tx.DEFAULT_FONT.get(kind)
            size = c.get("size") or (ts.get("size", 0.13) if kind == ts.get("kind") else
                                     {"slam": 0.15, "caption": 0.045, "serif": 0.055, "sticker": 0.07, "title": 0.05, "label": 0.022}[kind])
            patch = tx.render(c["words"], kind, W, H, size, c.get("color") or ts.get("color", "#FFFFFF"), tl["accent"], tuple(c.get("accent") or []),
                              font_name, ts.get("weight") if kind == ts.get("kind") else None,
                              ts.get("case", "upper") if kind == ts.get("kind") else ("upper" if kind in ("slam", "label") else "as-is"))
            s, a, ddx, ddy = tx.animate(kind, t - c["start"], c["end"] - t, self.fps)
            y = c.get("y") if c.get("y") is not None else ts.get("y", 0.5)
            tx.composite(img, patch, W / 2 + ddx * self.scale, y * H + ddy * self.scale, s, a)
        if tl.get("watermark"):
            patch = tx.render(str(tl["watermark"]).upper(), "label", W, H, 0.02, "#FFFFFF", "#FFFFFF", (), "inter-tight", 800, "upper")
            tx.composite(img, patch, 0.06 * W + patch.shape[1] / 2, 0.05 * H, 1.0, 0.92)


def rgb_split(img: np.ndarray, p: float, t: float, amount: float) -> np.ndarray:
    H, W = img.shape[:2]
    s = int(0.02 * W * (1 - p) * amount) + 2
    img = img.copy()
    img[:, s:, 0] = img[:, :-s, 0]
    img[:, :-s, 2] = img[:, s:, 2]
    r = np.random.default_rng(int(t * 100))
    for _ in range(4):
        y0 = int(r.integers(0, H - 20))
        hh = int(r.integers(8, max(9, H // 14)))
        img[y0:y0 + hh] = np.roll(img[y0:y0 + hh], int(r.integers(-W // 12, W // 12)), axis=1)
    return img


# ---------------------------------------------------------------- render, checks

def render(slug: str, draft: bool, t_from: float | None = None, t_to: float | None = None) -> Path:
    import render as rnd  # the studio's mix (cues ridden against the bed, −14 LUFS) and contact sheets

    proj = proj_dir(slug)
    tl = json.loads((proj / "build" / "timeline.json").read_text())
    out_dir = ROOT / "render" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    wav = out_dir / "mix.wav"
    lv = rnd.mix(tl, wav)
    print(f"mix: {lv['lufs']} LUFS, limiter {lv['limiter_db']} dB", flush=True)
    quiet = [c for c in lv["cues"] if c["over"] < -6]
    if quiet:
        print("  buried sound cues: " + ", ".join(f"{c['key']} @{c['t']} ({c['over']:+.0f} dB)" for c in quiet), flush=True)
    pic = Picture(tl, 0.5 if draft else 1.0)
    fps = tl["fps"]
    a = t_from or 0.0
    b = min(tl["duration"], t_to or tl["duration"])
    out = out_dir / (f"{slug}_draft.mp4" if draft else f"{slug}.mp4")
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{pic.W}x{pic.H}", "-r", str(fps),
                            "-i", "-", "-ss", f"{a:.3f}", "-t", f"{b - a:.3f}", "-i", str(wav),
                            "-c:v", "libx264", "-preset", "veryfast" if draft else "slow", "-crf", "24" if draft else "18",
                            "-maxrate", "6M" if draft else "18M", "-bufsize", "12M" if draft else "36M",
                            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k" if draft else "320k", "-movflags", "+faststart",
                            "-shortest", str(out)], stdin=subprocess.PIPE)
    nfr = int(round((b - a) * fps))
    t0 = time.time()
    for k in range(nfr):
        t = a + k / fps
        enc.stdin.write(pic.frame(t).tobytes())
        if k % 15 == 0:
            pic.release(t)
            print(f"\r{t:6.1f} / {b:.1f} s  ({(time.time() - t0) / (k + 1):.2f} s/frame)", end="", flush=True)
    enc.stdin.close()
    enc.wait()
    print(f"\n→ {out.relative_to(ROOT)}")
    return out


def check(slug: str) -> list[Path]:
    """Every cut: A's last frame | A and B at 50% | B's first frame, so a mismatch shows before a render does."""
    from PIL import Image, ImageDraw, ImageFont

    proj = proj_dir(slug)
    tl = json.loads((proj / "build" / "timeline.json").read_text())
    pic = Picture(tl, 0.25)
    shots = tl["shots"]
    f_b = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)
    cells = []
    for j in range(1, len(shots)):
        A, B = shots[j - 1], shots[j]
        at = B["start"]
        if A["kind"] != "plate" or B["kind"] != "plate":
            continue
        ta, tb = at - 0.5 / tl["fps"], at + 0.5 / tl["fps"]
        a_ = pic.shot_img(A, ta)
        b_ = pic.shot_img(B, tb)
        mid = cv2.addWeighted(a_, 0.5, b_, 0.5, 0)
        cv2.circle(mid, (int(pic.C[0]), int(pic.C[1])), int(B["R0"] * pic.scale), (255, 220, 60), 1, cv2.LINE_AA)
        row = np.concatenate([a_, np.full((pic.H, 3, 3), 255, np.uint8), mid, np.full((pic.H, 3, 3), 255, np.uint8), b_], 1)
        im = Image.fromarray(row)
        d = ImageDraw.Draw(im)
        d.text((4, 4), f"#{j} {at:.2f}s {B['in']['kind']}: {A['plate']} → {B['plate']}", font=f_b, fill=(255, 230, 120))
        cells.append(im)
    out_dir = ROOT / "render" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("cuts_*.jpg"):
        old.unlink()
    paths, per = [], 8
    for p in range(0, len(cells), per):
        chunk = cells[p:p + per]
        cw, ch = chunk[0].size
        cols = 2
        rows = (len(chunk) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * (cw + 8), rows * (ch + 8)), (14, 14, 18))
        for k, c in enumerate(chunk):
            sheet.paste(c, ((k % cols) * (cw + 8), (k // cols) * (ch + 8)))
        path = out_dir / f"cuts_{p // per + 1:02d}.jpg"
        sheet.save(path, quality=85)
        paths.append(path)
    return paths


def anchors_sheet(slug: str, names: list[str] | None = None) -> list[Path]:
    """Each plate on a 0–1 grid with its anchor (green), its out anchor (orange) and the angle tick, to read and fix."""
    from PIL import Image, ImageDraw, ImageFont

    proj, spec, plates = load_spec(slug)
    P = plates.get("plates", plates)
    f_b = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 14)
    f_s = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 11)
    cells = []
    for name in names or list(P):
        pl = P[name]
        path = plate_path(proj, name, pl)
        if not path.exists():
            continue
        img = read_image(path)  # the file as it is: anchors are written in its coordinates, even for a flipped plate
        h, w = img.shape[:2]
        tw = 460
        s = tw / w
        th = int(h * s)
        im = Image.fromarray(cv2.resize(img, (tw, th), interpolation=cv2.INTER_AREA)).convert("RGB")
        d = ImageDraw.Draw(im, "RGBA")
        for k in range(1, 10):
            x, y = int(tw * k / 10), int(th * k / 10)
            d.line([(x, 0), (x, th)], fill=(255, 255, 255, 70 if k != 5 else 140), width=1)
            d.line([(0, y), (tw, y)], fill=(255, 255, 255, 70 if k != 5 else 140), width=1)
            d.text((x + 2, 2), f".{k}", font=f_s, fill=(255, 255, 0, 230))
            d.text((2, y + 1), f".{k}", font=f_s, fill=(255, 255, 0, 230))
        pl_draw = {**pl, "flip": False}
        for key, colr in (("anchor", (60, 255, 120, 255)), ("out", (255, 150, 40, 255))):
            a = anchor_px(pl_draw, key, w, h)
            if a is None:
                continue
            cx, cy, r, ang = a[0] * s, a[1] * s, a[2] * s, a[3]
            d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=colr, width=2)
            d.line([(cx - 6, cy), (cx + 6, cy)], fill=colr, width=2)
            d.line([(cx, cy - 6), (cx, cy + 6)], fill=colr, width=2)
            d.line([(cx, cy), (cx + math.cos(math.radians(ang)) * r, cy + math.sin(math.radians(ang)) * r)], fill=colr, width=2)
        src = pl.get("anchor_src", "manual" if pl.get("anchor") else "none")
        d.rectangle([0, th - 20, tw, th], fill=(0, 0, 0, 170))
        d.text((4, th - 18), f"{name}  {w}×{h}  {'flipped ' if pl.get('flip') else ''}anchor: {src}", font=f_b, fill=(255, 230, 120))
        cells.append(im)
    out_dir = ROOT / "render" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("anchors_*.jpg"):
        old.unlink()
    paths, per, cols = [], 6, 3
    for p in range(0, len(cells), per):
        chunk = cells[p:p + per]
        ch = max(c.size[1] for c in chunk)
        rows = (len(chunk) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 468, rows * (ch + 8)), (14, 14, 18))
        for k, c in enumerate(chunk):
            sheet.paste(c, ((k % cols) * 468, (k // cols) * (ch + 8)))
        path = out_dir / f"anchors_{p // per + 1:02d}.jpg"
        sheet.save(path, quality=86)
        paths.append(path)
    return paths


def auto_anchor(img: np.ndarray) -> tuple[dict, str]:
    """A first guess: two eyes, else the strongest large circle, else the middle. Always look before trusting it."""
    h, w = img.shape[:2]
    s = 900 / max(h, w)
    small = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    sh, sw = gray.shape
    try:
        faces = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml").detectMultiScale(gray, 1.1, 5, minSize=(sw // 8, sw // 8))
        eyes_det = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_eye.xml")
    except (AttributeError, cv2.error):
        faces, eyes_det = [], None
    if len(faces) and eyes_det is not None:
        fx, fy, fw, fh = max(faces, key=lambda f: f[2] * f[3])
        eyes = eyes_det.detectMultiScale(gray[fy:fy + fh // 2 + fh // 8, fx:fx + fw], 1.1, 6)
        if len(eyes) >= 2:
            e = sorted(eyes, key=lambda e: -e[2])[:2]
            e = sorted(e, key=lambda e: e[0])
            pa = [(fx + e[0][0] + e[0][2] / 2) / sw, (fy + e[0][1] + e[0][3] / 2) / sh]
            pb = [(fx + e[1][0] + e[1][2] / 2) / sw, (fy + e[1][1] + e[1][3] / 2) / sh]
            return {"a": [round(v, 3) for v in pa], "b": [round(v, 3) for v in pb]}, "auto: eyes"
    blur = cv2.medianBlur(gray, 5)
    circles = cv2.HoughCircles(blur, cv2.HOUGH_GRADIENT, dp=1.5, minDist=min(sh, sw) / 4, param1=120, param2=60,
                               minRadius=int(min(sh, sw) * 0.12), maxRadius=int(min(sh, sw) * 0.6))
    if circles is not None:
        cs = circles[0]
        # big and near the middle
        best = max(cs, key=lambda c: c[2] - 0.5 * math.hypot(c[0] - sw / 2, c[1] - sh / 2))
        return {"x": round(float(best[0] / sw), 3), "y": round(float(best[1] / sh), 3), "r": round(float(best[2] / min(sh, sw)), 3), "angle": 0}, "auto: circle"
    return {"x": 0.5, "y": 0.5, "r": 0.4, "angle": 0}, "auto: centre (no circle found)"


def cmd_auto(slug: str):
    proj, spec, plates = load_spec(slug)
    P = plates.get("plates", plates)
    changed = 0
    for name, pl in P.items():
        if pl.get("anchor"):
            continue
        path = plate_path(proj, name, pl)
        if not path.exists():
            print(f"{name}: no file yet")
            continue
        a, src = auto_anchor(read_image(path))
        pl["anchor"], pl["anchor_src"] = a, src
        changed += 1
        print(f"{name}: {src} {a}")
    (proj / spec.get("plates", "plates.json")).write_text(json.dumps(plates, indent=1, ensure_ascii=False) + "\n")
    print(f"{changed} anchors proposed. Look at the sheet (matchcut.py anchors {slug}) and correct them by hand.")


def fetch(slug: str):
    """Download every plate with a "url" whose file is missing. Honours Retry-After (Wikimedia rate-limits)."""
    proj, spec, plates = load_spec(slug)
    P = plates.get("plates", plates)
    for name, pl in P.items():
        path = plate_path(proj, name, pl)
        if path.exists() or not pl.get("url"):
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(pl["url"], headers={"User-Agent": "matchcut-studio/0.1 (video editing kit)"})
        for k in range(8):
            try:
                data = urllib.request.urlopen(req, timeout=120).read()
                break
            except urllib.error.HTTPError as e:
                if e.code == 429 and k < 7:
                    time.sleep(int(e.headers.get("retry-after") or 15) + 1)
                    continue
                print(f"{name}: {e}")
                data = None
                break
        if data:
            path.write_bytes(data)
            if pl.get("crop"):  # [x0, y0, x1, y1] from 0 to 1: cut away a print's margin, a caption, a watermark
                import io

                from PIL import Image

                im = Image.open(io.BytesIO(data)).convert("RGB")
                x0, y0, x1, y1 = pl["crop"]
                im = im.crop((round(x0 * im.width), round(y0 * im.height), round(x1 * im.width), round(y1 * im.height)))
                im.save(path, "JPEG", quality=95)
            print(f"{name}: {len(data) / 1e6:.1f} MB → {path.relative_to(proj)}{' (cropped)' if pl.get('crop') else ''}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["fetch", "auto", "anchors", "plan", "check", "render"])
    ap.add_argument("slug")
    ap.add_argument("names", nargs="*", help="anchors: only these plates")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--from", dest="t_from", type=float)
    ap.add_argument("--to", dest="t_to", type=float)
    ap.add_argument("--sheets", action="store_true")
    a = ap.parse_args()
    if a.cmd == "fetch":
        fetch(a.slug)
    elif a.cmd == "auto":
        cmd_auto(a.slug)
    elif a.cmd == "anchors":
        for p in anchors_sheet(a.slug, a.names or None):
            print(p.relative_to(ROOT))
    elif a.cmd == "plan":
        plan(a.slug)
    elif a.cmd == "check":
        plan(a.slug)
        for p in check(a.slug):
            print(p.relative_to(ROOT))
    elif a.cmd == "render":
        plan(a.slug)
        v = render(a.slug, a.draft, a.t_from, a.t_to)
        if a.draft or a.sheets:
            import render as rnd

            for p in rnd.sheets(a.slug, v):
                print(p.relative_to(ROOT))


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Render a planned edit: build/timeline.json → the mixed soundtrack and the picture, frame by frame.

    python3 tools/render.py <slug> [--draft] [--from S --to S] [--sheets]

Picture, per output frame:
  1. the source frame for the shot's time-remapped position (speed ramps: frames blended in slow motion)
  2. one affine warp: cover-fit to the format, the shot's reframe (x, y), zoom curve, beat bounce, shake, whip offset
  3. transitions: whip (both shots slide with motion blur), zoom (scale through with blur), flash, glitch (RGB split
     and slice offsets), dissolve; black and colour cards
  4. the grade (a lookup table, tools/grade.py), a colour flip (tint), the vignette, the grain, the letterbox bars
  5. white pops and silhouettes (masks from tools/masks.py, warped with the picture)
  6. the words (tools/text.py), drawn only on the classes a cue names ("on") or behind them ("behind"); the
     sparkles, the watermark
Sound: the music (ducked under the voice and any kept clip sound), the voiceover, the clip sound, every sound effect
cue placed by its alignment (onset, peak on the cut, or end on the hit), then −14 LUFS and a −1 dBTP limiter.

--draft renders at half size, fast, and writes contact sheets (one frame every 0.5 s with the shot, the cut,
the words and the sound cues of each half second) to render/<slug>/sheet_NN.jpg. Without --draft it renders the
final at full size to render/<slug>/<slug>.mp4.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
import soundfile as sf

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))
import collage as cg  # noqa: E402
import dsp  # noqa: E402
import grade  # noqa: E402
import masks as mk  # noqa: E402
import room as rm  # noqa: E402
import tabletop as tt  # noqa: E402
import text as tx  # noqa: E402

SR = dsp.SR


# ---------------------------------------------------------------- sources

class Reader:
    """Sequential frames of one clip from a start time; get(t) returns the frame at t, blended between neighbours."""

    def __init__(self, path: str, start: float, fps: float, max_h: int):
        self.fps = fps
        self.start = max(0.0, start)
        pr = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                                        "-of", "json", path], capture_output=True, text=True).stdout)["streams"][0]
        w, h = pr["width"], pr["height"]
        k = min(1.0, max_h / max(1, min(w, h)) * 1.0) if max(w, h) > 2 * max_h else 1.0
        self.w, self.h = int(w * k) // 2 * 2, int(h * k) // 2 * 2
        self.p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", f"{self.start:.3f}", "-i", path, "-an", "-vf",
                                   f"scale={self.w}:{self.h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=self.w * self.h * 3 * 4)
        self.idx = -1
        self.cur = None
        self.prev = None

    def _read(self) -> bool:
        b = self.p.stdout.read(self.w * self.h * 3)
        if len(b) < self.w * self.h * 3:
            return False
        self.prev = self.cur
        self.cur = np.frombuffer(b, np.uint8).reshape(self.h, self.w, 3)
        self.idx += 1
        return True

    def get(self, t: float, blend: bool) -> np.ndarray:
        x = max(0.0, (t - self.start) * self.fps)
        want = int(np.floor(x)) + 1
        while self.idx < want:
            if not self._read():
                break
        if self.cur is None:
            return np.zeros((self.h, self.w, 3), np.uint8)
        if blend and self.prev is not None and self.idx == want:
            w = x - np.floor(x)
            if 0.12 < w < 0.88:
                return cv2.addWeighted(self.prev, 1 - w, self.cur, w, 0)
            return self.prev if w <= 0.12 else self.cur
        return self.cur

    def close(self):
        try:
            self.p.stdout.close()
            self.p.kill()
        except Exception:  # noqa: BLE001
            pass


def interp(kf: list[list[float]], u: float) -> float:
    return float(np.interp(u, [p[0] for p in kf], [p[1] for p in kf]))


def src_times(sh: dict, fps: float, pre: float = 0.0, post: float = 0.0) -> tuple[np.ndarray, float]:
    """Source time for every output frame from (start - pre) to (end + post)."""
    a, b = sh["start"] - pre, sh["end"] + post
    n = int(np.ceil((b - a) * fps)) + 1
    t = a + np.arange(n) / fps
    dur = sh["end"] - sh["start"]
    u = np.clip((t - sh["start"]) / max(dur, 1e-6), 0, 1)
    sp = np.interp(u, [p[0] for p in sh["speed"]], [p[1] for p in sh["speed"]])
    step = np.where(t >= sh["start"], sp / fps, 0.0)
    cum = np.cumsum(step) - step[0]
    st = sh["src_in"] + cum
    return np.minimum(st, sh["src_end"] - 1.0 / sh["src_fps"]), a


# ---------------------------------------------------------------- picture

def motion_blur(img: np.ndarray, length: int, horizontal: bool = True) -> np.ndarray:
    if length < 3:
        return img
    length = min(length, 151) | 1
    k = np.zeros((length, length), np.float32)
    if horizontal:
        k[length // 2, :] = 1.0 / length
    else:
        k[:, length // 2] = 1.0 / length
    return cv2.filter2D(img, -1, k)


def shake_at(fx: list[dict], t: float, H: int) -> tuple[float, float, float]:
    dx = dy = rot = 0.0
    for f in fx:
        if f["kind"] == "shake" and f["at"] <= t < f["at"] + f["dur"]:
            p = (t - f["at"]) / f["dur"]
            amp = f.get("amp", 0.02) * H * (1 - p) ** 2
            k = int(t * 60)
            r = np.random.default_rng(k)
            dx += r.uniform(-1, 1) * amp
            dy += r.uniform(-1, 1) * amp
            rot += r.uniform(-1, 1) * 1.2 * (1 - p) ** 2
    return dx, dy, rot


def place(src: np.ndarray, W: int, H: int, zoom: float, cx: float, cy: float, dx: float, dy: float, rot: float, mode: str,
          nearest: bool = False, border: int = 0) -> np.ndarray:
    sh, sw = src.shape[:2]
    if mode == "fit":
        s = min(W / sw, H / sh) * zoom
    else:
        s = max(W / sw, H / sh) * zoom
    # keep the crop inside the source when it covers the frame
    vis_w, vis_h = W / s, H / s
    px = cx * sw
    py = cy * sh
    if mode != "fit":
        px = float(np.clip(px, vis_w / 2, sw - vis_w / 2)) if vis_w < sw else sw / 2
        py = float(np.clip(py, vis_h / 2, sh - vis_h / 2)) if vis_h < sh else sh / 2
    else:
        px, py = sw / 2, sh / 2
    M = cv2.getRotationMatrix2D((px, py), rot, s)
    M[0, 2] += W / 2 - px + dx
    M[1, 2] += H / 2 - py + dy
    return cv2.warpAffine(src, M, (W, H), flags=cv2.INTER_NEAREST if nearest else cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT,
                          borderValue=(border, border, border))


def tint(img: np.ndarray, color: str) -> np.ndarray:
    """The whole frame in one colour: shadows to black, mid-tones to the colour, highlights toward white."""
    c = np.array(tx.hex_rgb(color), np.float32) / 255
    y = (img.astype(np.float32) @ np.array([0.2126, 0.7152, 0.0722], np.float32) / 255)[..., None]
    y = np.clip((y - 0.04) / 0.86, 0, 1)
    lo = c * np.clip(y / 0.7, 0, 1)
    hi = c + (1 - c) * np.clip((y - 0.7) / 0.3, 0, 1) * 0.8
    return (np.where(y < 0.7, lo, hi) * 255).astype(np.uint8)


def fill_flat(img: np.ndarray, mask: np.ndarray, color: str, feather: int) -> np.ndarray:
    """The mask's pixels filled flat with the colour. The mask comes up from the model's resolution in steps of a few
    pixels: a blur over `feather` px, then a steep ramp, rounds the steps into a clean edge."""
    a = mask.astype(np.float32)
    if feather >= 1:
        k = feather * 2 + 1
        a = np.clip((cv2.GaussianBlur(a, (k, k), 0) - 0.5) * 3 + 0.5, 0, 1)
    a = a[..., None]
    return (img * (1 - a) + np.array(tx.hex_rgb(color), np.float32) * a).astype(np.uint8)


ROOM_KINDS = ("room", "swap", "ring", "card")  # tools/room.py draws these


class Picture:
    def __init__(self, tl: dict, scale: float, build: Path | None = None):
        self.tl = tl
        self.proj = build.parent if build is not None else Path(".")
        self.masks = mk.Masks(build) if build is not None and mk.needs_masks(tl) else None
        self.W, self.H = int(tl["size"][0] * scale) // 2 * 2, int(tl["size"][1] * scale) // 2 * 2
        self.scale = scale
        self.fps = tl["fps"]
        self.readers: dict[int, Reader] = {}
        self.scenes: dict[int, cg.Scene] = {}
        self.tables = tt.prepare(tl, build, scale < 1) if build is not None and any(s["kind"] == "table" for s in tl["shots"]) else {}
        self.maps: dict[int, tuple[np.ndarray, float]] = {}
        self.trans = {round(t["at"], 4): t for t in tl["transitions"]}
        self.vig = grade.vignette_mask(self.W, self.H, tl["vignette"]) if tl["vignette"] > 0 else None
        self.grain = grade.grain_frames(self.W, self.H, tl["grain"]) if tl["grain"] > 0 else None
        self.sparkle = tx.sparkle(int(0.09 * self.H))

    def window(self, sh: dict) -> tuple[float, float]:
        pre = post = 0.0
        for t in self.tl["transitions"]:
            d = t.get("dur", 0)
            if t["kind"] in ("whip", "dissolve", "zoom") and abs(t["at"] - sh["start"]) < 1e-3:
                pre = max(pre, d / 2 if t["kind"] != "dissolve" else d)
            if t["kind"] in ("whip", "dissolve", "zoom") and abs(t["at"] - sh["end"]) < 1e-3:
                post = max(post, d / 2)
            if t["kind"] in cg.COVERS and abs(t["at"] - sh["end"]) < 1e-3:  # it is still there while the page comes over it
                post = max(post, d)
        return pre, post

    def src_time(self, sh: dict, t: float) -> float:
        i = sh["i"]
        if i not in self.maps:
            pre, post = self.window(sh)
            self.maps[i] = src_times(sh, self.fps, pre, post)
        st, a = self.maps[i]
        k = min(max(int(round((t - a) * self.fps)), 0), len(st) - 1)
        return float(st[k])

    def shot_labels(self, sh: dict, t: float, extra_zoom: float = 1.0, dx: float = 0.0) -> np.ndarray | None:
        """The shot's label map (masks.py) at output time t, warped exactly as the picture is: 255 = no class."""
        if self.masks is None or sh["kind"] != "clip":
            return None
        lab = self.masks.labels(sh["path"], self.src_time(sh, t))
        r = self.readers.get(sh["i"])
        if r is not None:
            size = (r.w, r.h)
        else:  # not opened yet (the silhouette looks one shot ahead): the clip's own aspect, at the mask's height
            w, h = mk.dims(sh["path"])
            size = (int(round(lab.shape[0] * w / h)), lab.shape[0])
        lab = cv2.resize(lab, size, interpolation=cv2.INTER_NEAREST)
        if sh.get("flip"):
            lab = lab[:, ::-1]
        u = np.clip((t - sh["start"]) / max(sh["end"] - sh["start"], 1e-6), 0, 1)
        z = interp(sh["zoom"], u) * extra_zoom
        for pt in sh.get("pulses", []):
            q = (t - sh["start"]) - pt
            if 0 <= q < 0.35:
                z *= 1 + 0.06 * np.exp(-q / 0.09)
        sdx, sdy, rot = shake_at(self.tl["fx"], t, self.H)
        return place(np.ascontiguousarray(lab), self.W, self.H, z, sh.get("x", 0.5), sh.get("y", 0.5), dx + sdx, sdy, rot,
                     sh.get("frame", "fill"), nearest=True, border=255)

    def scene(self, sh: dict) -> "cg.Scene":
        if sh["i"] not in self.scenes:
            self.scenes[sh["i"]] = cg.Scene(sh, self.W, self.H, self.fps, self.proj / "build" / "cutouts")
        return self.scenes[sh["i"]]

    def shot_frame(self, sh: dict, t: float, extra_zoom: float = 1.0, dx: float = 0.0) -> np.ndarray:
        W, H = self.W, self.H
        if sh["kind"] == "scene":
            img = self.scene(sh).frame(t - sh["start"])
            sdx, sdy, rot = shake_at(self.tl["fx"], t, H)
            if extra_zoom == 1.0 and not (dx or sdx or sdy or rot):
                return img
            return place(img, W, H, extra_zoom * (1.05 if sdx or sdy or rot else 1.0), 0.5, 0.5, dx + sdx, sdy, rot)
        if sh["kind"] == "table":  # the camera's shake is in the set already
            img = self.tables[sh["i"]].read(t - sh["start"], (W, H))
            return img if extra_zoom == 1.0 and not dx else place(img, W, H, extra_zoom, 0.5, 0.5, dx, 0, 0, "fill")
        if sh["kind"] != "clip":
            img = np.zeros((H, W, 3), np.uint8)
            img[:] = tx.hex_rgb(sh.get("color", "#000000"))
            return img
        i = sh["i"]
        if i not in self.readers:
            pre, post = self.window(sh)
            self.maps[i] = src_times(sh, self.fps, pre, post)
            st, _ = self.maps[i]
            self.readers[i] = Reader(sh["path"], float(st[0]) - 0.02, sh["src_fps"], max(H, W))
        st, a = self.maps[i]
        k = int(round((t - a) * self.fps))
        k = min(max(k, 0), len(st) - 1)
        u = np.clip((t - sh["start"]) / max(sh["end"] - sh["start"], 1e-6), 0, 1)
        slow = interp(sh["speed"], u) < 0.8
        src = self.readers[i].get(float(st[k]), blend=slow)
        if sh.get("flip"):
            src = src[:, ::-1]
        z = interp(sh["zoom"], u) * extra_zoom
        for pt in sh.get("pulses", []):
            q = (t - sh["start"]) - pt
            if 0 <= q < 0.35:
                z *= 1 + 0.06 * np.exp(-q / 0.09)
        sdx, sdy, rot = shake_at(self.tl["fx"], t, H)
        return place(src, W, H, z, sh.get("x", 0.5), sh.get("y", 0.5), dx + sdx, sdy, rot, sh.get("frame", "fill"))

    def release(self, t: float):
        for i in list(self.readers):
            sh = self.tl["shots"][i]
            if sh["end"] + 0.5 < t:
                self.readers.pop(i).close()
        for i in list(self.scenes):
            if self.tl["shots"][i]["end"] + 0.8 < t:
                self.scenes.pop(i)

    def frame(self, t: float) -> np.ndarray:
        tl, W, H = self.tl, self.W, self.H
        shots = tl["shots"]
        cur = next((s for s in shots if s["start"] - 1e-6 <= t < s["end"] - 1e-6), shots[-1])
        img = None
        fit_mask = cur.get("frame") == "fit" and cur["kind"] == "clip"
        # transitions around a cut
        for at, tr in self.trans.items():
            d = tr.get("dur", 0)
            if tr["kind"] in cg.COVERS and at - 1e-6 <= t < at + d:
                nxt = next((s for s in shots if abs(s["start"] - at) < 1e-3), None)
                prv = next((s for s in shots if abs(s["end"] - at) < 1e-3), None)
                if nxt and prv:
                    u = np.floor((t - at) * self.fps / cg.STEP + 1e-6) * cg.STEP / self.fps / d
                    img = cg.cover(tr["kind"], self.shot_frame(prv, t), self.shot_frame(nxt, t), float(u), nxt["i"])
                    break
            if tr["kind"] not in ("whip", "zoom", "dissolve") or not (at - d / 2 - 1e-6 <= t < at + d / 2 + (d / 2 if tr["kind"] == "dissolve" else 0)):
                continue
            nxt = next((s for s in shots if abs(s["start"] - at) < 1e-3), None)
            prv = next((s for s in shots if abs(s["end"] - at) < 1e-3), None)
            if not (nxt and prv):
                continue
            if tr["kind"] == "whip":
                q = (t - (at - d / 2)) / d
                e = q * q * (3 - 2 * q)
                dirn = tr.get("dir", 1)
                vel = int(abs(6 * q * (1 - q)) * W / (d * self.fps) * 0.9)
                a_ = self.shot_frame(prv, t, 1.0, -dirn * W * e)
                b_ = self.shot_frame(nxt, t, 1.0, dirn * W * (1 - e))
                xcut = int(W * (1 - e)) if dirn > 0 else int(W * e)
                img = a_.copy()
                if dirn > 0:
                    img[:, xcut:] = b_[:, xcut:]
                else:
                    img[:, :xcut] = b_[:, :xcut]
                img = motion_blur(img, vel)
            elif tr["kind"] == "zoom":
                if t < at:
                    q = (t - (at - d / 2)) / (d / 2)
                    img = self.shot_frame(prv, t, 1 + 0.9 * q * q)
                else:
                    q = (t - at) / (d / 2)
                    img = self.shot_frame(nxt, t, 1 + 0.5 * (1 - q) ** 2)
                    q = 1 - q
                k = int(1 + q * 0.02 * H) | 1
                img = cv2.GaussianBlur(img, (k, k), 0) if k > 2 else img
            elif tr["kind"] == "dissolve":
                q = np.clip((t - (at - d / 2)) / d, 0, 1)
                img = cv2.addWeighted(self.shot_frame(prv, t), 1 - q, self.shot_frame(nxt, t), q, 0)
            break
        if img is None:
            img = self.shot_frame(cur, t)
            if cur["kind"] == "clip":  # a clip swings in and out with the collage camera too
                a_, b_ = self.trans.get(round(cur["start"], 4)), self.trans.get(round(cur["end"], 4))
                img = cg.swing(img, t - cur["start"] if a_ and a_["kind"] == "swing" else None,
                               cur["end"] - t if b_ and b_["kind"] == "swing" else None, cur["i"], self.fps)
        # glitch: RGB split and slices
        for f in tl["fx"]:
            if f["kind"] == "rgb" and f["at"] <= t < f["at"] + f["dur"]:
                p = (t - f["at"]) / f["dur"]
                s = int(0.025 * W * (1 - p)) + 2
                img = img.copy()
                img[:, s:, 0] = img[:, :-s, 0]
                img[:, :-s, 2] = img[:, s:, 2]
                r = np.random.default_rng(int(t * 100))
                for _ in range(5):
                    y0 = r.integers(0, H - 20)
                    hh = r.integers(8, max(9, H // 12))
                    img[y0:y0 + hh] = np.roll(img[y0:y0 + hh], int(r.integers(-W // 10, W // 10)), axis=1)
        # grade, vignette, grain
        if cur["kind"] == "clip" or img is not None:
            if cur["kind"] == "clip":
                img = grade.apply(img, tl["grade"])
        if tl.get("finish") and cur["kind"] in ("clip", "table"):
            img = grade.finish(img, tl["finish"], t)
        for f in tl["fx"]:
            if f["kind"] == "tint" and f["at"] - 1e-6 <= t < f["at"] + f["dur"] - 1e-6:
                img = tint(img, f["color"])
        if fit_mask:  # keep the bars around a fitted (letterboxed) clip pure black
            sw, sh_ = self.readers[cur["i"]].w, self.readers[cur["i"]].h
            s = min(W / sw, H / sh_)
            bh = int((H - sh_ * s) / 2)
            if bh > 0:
                img[:bh] = 0
                img[H - bh:] = 0
        if self.vig is not None and cur["kind"] in ("clip", "scene", "table"):
            img = ((img.astype(np.uint16) * self.vig) >> 8).astype(np.uint8)
        if self.grain is not None and cur["kind"] in ("clip", "scene", "table"):
            g = self.grain[int(t * self.fps / (cg.STEP if cur["kind"] == "scene" else 1)) % len(self.grain)]
            img = np.clip(img.astype(np.int16) + g, 0, 255).astype(np.uint8)
        lb = tl.get("letterbox") or 0
        if lb > 0:
            b = int(lb * H)
            img[:b] = 0
            img[H - b:] = 0
        # the room style: the background in black and white with the person in colour, and the person flashing white
        for f in tl["fx"]:
            if f["kind"] in ("mono", "ghost") and f["at"] - 1e-6 <= t < f["at"] + f["dur"] - 1e-6 and cur["kind"] == "clip":
                lab = self.shot_labels(cur, t)
                if lab is None:
                    continue
                k = max(1, int(0.003 * H)) * 2 + 1
                m = np.isin(lab, mk.class_ids(f.get("target", "person"))).astype(np.float32)
                if f["kind"] == "mono":  # pull the edge in, or the mask's rim keeps the room's colour as a halo
                    e = max(1, int(0.004 * H)) * 2 + 1
                    m = cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (e, e)))
                m = cv2.GaussianBlur(m, (k, k), 0)[..., None]
                q = t - f["at"]
                if f["kind"] == "mono":
                    fade_in = 1.0 if f["at"] < 1.5 / self.fps else q / 0.1  # from the first frame: grey at once
                    ramp = float(min(1.0, fade_in, (f["at"] + f["dur"] - t) / 0.1)) * f.get("amount", 1.0)
                    g = cv2.cvtColor(cv2.cvtColor(img, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB).astype(np.float32)
                    bgc = img * (1 - ramp) + g * ramp
                    img = (img * m + bgc * (1 - m)).astype(np.uint8)
                else:  # two frames of white, then it drains away over the rest of the span
                    hold = 2 / self.fps
                    a = 0.8 if q < hold else 0.8 * max(0.0, 1 - (q - hold) / max(f["dur"] - hold, 1e-3)) ** 1.5
                    img = (img * (1 - m * a) + 255 * m * a).astype(np.uint8)
        # white pops: one object of the class (or a window) filled flat for a few frames
        for f in tl["fx"]:
            if f["kind"] == "pop" and f["at"] - 1e-6 <= t < f["at"] + f["dur"] - 1e-6 and cur["kind"] == "clip":
                lab = self.shot_labels(cur, t)
                m = mk.pick(lab, img, f["target"], f.get("index")) if lab is not None else None
                if m is not None:
                    img = fill_flat(img, m, f.get("color", "#FFFFFF"), max(2, int(0.004 * H)))
            elif f["kind"] == "silhouette" and f["at"] - 1e-6 <= t < f["at"] + f["dur"] - 1e-6:
                nxt = next((s for s in shots if abs(s["start"] - (f["at"] + f["dur"])) < 1e-3), None)
                lab = self.shot_labels(nxt, nxt["start"]) if nxt else None
                if lab is not None:
                    m = np.isin(lab, mk.class_ids(f.get("target", "person")))
                    if m.any():
                        img = fill_flat(img, m, f.get("color", "#FFFFFF"), max(2, int(0.004 * H)))
        # flashes
        for f in tl["fx"]:
            if f["kind"] == "neg" and f["at"] - 1e-6 <= t < f["at"] + f["dur"] - 1e-6:
                img = 255 - img
            if f["kind"] == "flash":
                q = t - f["at"]
                a = 0.0
                if -1.0 / self.fps <= q < 0:
                    a = 0.45
                elif 0 <= q < f["dur"]:
                    a = (1 - q / f["dur"]) ** 1.6
                if a > 0:
                    img = cv2.addWeighted(img, 1 - a, np.full_like(img, 255), a, 0)
        img = np.ascontiguousarray(img)
        # words
        ts = tl["text_style"]
        for c in tl["text"]:
            if c["start"] - 1e-6 <= t < c["end"] - 1e-6 and c["kind"] in ("place", "lyric"):
                img = self.device_words(img, c, t, cur)
                continue
            if c["start"] - 1e-6 <= t < c["end"] - 1e-6 and c["kind"] in ROOM_KINDS:
                img = self.room_cue(img, c, t, cur)
                continue
            if c["start"] - 1e-6 <= t < c["end"] - 1e-6 and c["kind"] in ("decode", "tower", "invert"):
                mine = ts["kind"] == c["kind"]
                if c["kind"] == "decode":
                    tx.draw_decode(img, c, t, self.fps, c.get("size") or (ts["size"] if mine else 0.026), c.get("color") or (ts.get("color", "#FFFFFF") if mine else "#FFFFFF"),
                                   c["y"] if c.get("y") is not None else ts.get("y", 0.8) if mine else 0.8, ts.get("weight", 500) if mine else 500)
                elif c["kind"] == "tower":
                    tx.draw_tower(img, c, t, self.fps, c.get("color") or tl["accent"], c.get("size") or 0.66, c.get("font") or "anton")
                else:
                    tx.draw_invert(img, c, t, c.get("size") or 0.055)
                continue
            if c["start"] - 1e-6 <= t < c["end"] - 1e-6:
                kind = c["kind"]
                font_name = c.get("font") or (tx.DEFAULT_FONT.get(kind) if kind != ts["kind"] else ts.get("font", tx.DEFAULT_FONT.get(kind)))
                size = c.get("size") or (ts["size"] if kind == ts["kind"] else {"slam": 0.15, "caption": 0.045, "serif": 0.055,
                                                                                "sticker": 0.07, "title": 0.05, "label": 0.022}.get(kind, 0.045))
                pal = tl.get("palette") or [tl["accent"]]
                fill = pal[int(c["start"] * 7) % len(pal)] if kind == "sticker" else None
                fg = "#141414" if kind == "sticker" and fill in ("#FFD23F", "#7CE577", "#FFFFFF", "#2EC4F1") else (
                    ts.get("color", "#FFFFFF") if kind == ts["kind"] else ts.get("other_color", ts.get("color", "#FFFFFF")))
                if kind == "sticker" and fg != "#141414":
                    fg = "#FFFFFF"
                fg = c.get("color") or fg
                patch = tx.render(c["words"], kind, W, H, size, fg, tl["accent"] if kind != "sticker" else fg, tuple(c.get("accent") or []),
                                  font_name, ts.get("weight") if kind == ts["kind"] else (800 if kind == "sticker" else (700 if kind == "caption" else None)),
                                  ts.get("case", "as-is") if kind == ts["kind"] else ("upper" if kind in ("slam", "label") else "as-is"), fill)
                if kind == "caption" and ts.get("pill"):
                    patch = tx.pill(patch, ts["pill"])
                s, a, ddx, ddy = tx.animate(kind, t - c["start"], c["end"] - t, self.fps)
                if c.get("snap"):  # one word at a time on the voice: there, then gone
                    s, a, ddx, ddy = 1.0, 1.0, 0, 0
                y = c.get("y") if c.get("y") is not None else (ts.get("y", 0.5) if kind == ts["kind"] else {"label": 0.1, "sticker": 0.22}.get(kind, 0.5))
                tx.composite(img, patch, (c.get("x") or 0.5) * W + ddx * self.scale, y * H + ddy * self.scale, s, a)
        for f in tl["fx"]:
            if f["kind"] == "sparkles" and f["at"] <= t < f["at"] + f["dur"]:
                p = (t - f["at"]) / f["dur"]
                r = np.random.default_rng(int(f["at"] * 1000))
                for _ in range(5):
                    x, y = r.uniform(0.1, 0.9) * W, r.choice([r.uniform(0.08, 0.3), r.uniform(0.7, 0.92)]) * H
                    s = float(np.sin(np.pi * min(1, p * 1.4))) * r.uniform(0.5, 1.1)
                    tx.composite(img, self.sparkle, x, y, s, 1.0)
        if tl.get("watermark"):
            patch = tx.render(str(tl["watermark"]).upper(), "label", W, H, 0.02, "#FFFFFF", "#FFFFFF", (), "inter-tight", 800, "upper")
            tx.composite(img, patch, 0.06 * W + patch.shape[1] / 2, 0.05 * H, 1.0, 0.92)
        return img

    def visible(self, c: dict, cur: dict, t: float) -> np.ndarray | None:
        """Where a cue's words may show (0–1, soft edged): only on the classes in "on", or not on those in "behind"."""
        if not (c.get("on") or c.get("behind")):
            return None
        lab = self.shot_labels(cur, t)
        if lab is None:
            return None
        if c.get("on"):
            v = np.isin(lab, mk.class_ids(c["on"]))
        else:
            v = ~np.isin(lab, mk.class_ids(c["behind"])) & (lab != 255)
        k = max(1, int(0.003 * self.H)) * 2 + 1
        return cv2.GaussianBlur(v.astype(np.float32), (k, k), 0)[..., None]

    def room_cue(self, img: np.ndarray, c: dict, t: float, cur: dict) -> np.ndarray:
        """The room style's words and cards (tools/room.py), cut by the person where the cue says "behind"."""
        W, H = self.W, self.H
        rs = self.tl.get("room") or {}
        layer = img.copy()
        if c["kind"] == "ring":  # the far half behind the person, the near half in front
            rm.draw_ring(layer, c, t, W, H, "back")
            v = self.visible(c, cur, t)
            out = layer if v is None else (img * (1 - v) + layer * v).astype(np.uint8)
            rm.draw_ring(out, c, t, W, H, "front")
            return out
        if c["kind"] == "room":
            rm.draw_room(layer, img, c, t, W, H, (c.get("size") or rs.get("big", 0.2), rs.get("small", 0.034)), self.fps)
        elif c["kind"] == "swap":
            rm.draw_swap(layer, img, c, t, W, H, self.fps)
        else:
            if c.get("card") == "photo":
                c = dict(c, image=rm.photo_path(self.proj, c["image"]))
            rm.draw_card(layer, img, c, t, W, H)
        v = self.visible(c, cur, t)
        return layer if v is None else (img * (1 - v) + layer * v).astype(np.uint8)

    def device_words(self, img: np.ndarray, c: dict, t: float, cur: dict) -> np.ndarray:
        """The place title and the lyric line, drawn on a layer that the masks cut where the foreground is."""
        tl, W, H = self.tl, self.W, self.H
        ts = tl["text_style"]
        layer = img.copy()
        tau = t - c["start"]
        if c["kind"] == "place":
            size = c.get("size") or (ts["size"] if ts["kind"] == "place" else 0.13)
            col = ts.get("color", tl["accent"]) if ts["kind"] == "place" else tl["accent"]
            white = -1
            if c.get("flash_at") is not None:
                k = int(np.floor((t - c["flash_at"]) * self.fps / c.get("letter_frames", 2) + 1e-6))
                white = k if 0 <= k < len(c["words"]) else -1
            patch = tx.render_place(c["words"], c.get("over", ""), W, H, size, col, "#FFFFFF", white)
            dy, blur = tx.place_drop(tau, H)
            patch = tx.blur_v(patch, int(blur * self.scale)) if blur else patch
            y = (c.get("y") if c.get("y") is not None else ts.get("y", 0.3) if ts["kind"] == "place" else 0.3) * H
            tx.composite(layer, patch, (c.get("x") or 0.5) * W, y + dy)
        else:
            lc = tl.get("lyric") or {}
            sizes = (lc.get("small", 0.045), lc.get("script", 0.17), lc.get("bold", 0.12))
            if c.get("size"):
                sizes = tuple(x * c["size"] / sizes[0] for x in sizes)
            bx = (c.get("x") if c.get("x") is not None else lc.get("x", 0.68)) * W
            by = (c.get("y") if c.get("y") is not None else lc.get("y", 0.45)) * H
            times = c.get("times") or [c["start"]]
            for (wd, look, dx, dy), ta in zip(tx.lyric_layout(c["words"], W, H, sizes), times):
                if t < ta - 1e-6:
                    continue
                p, s_, a_ = tx.blur_in(tx.lyric_word(wd, look, H, sizes), (t - ta) / 0.1, H)
                tx.composite(layer, p, bx + dx, by + dy, s_, a_)
        v = self.visible(c, cur, t)
        if v is None:
            return layer
        return (img * (1 - v) + layer * v).astype(np.uint8)


# ---------------------------------------------------------------- sound

def compress(x: np.ndarray, thr_db: float, ratio: float, att: float = 0.005, rel: float = 0.12) -> np.ndarray:
    """A plain feed-forward compressor for the voice (mono), with makeup to the threshold."""
    from scipy.ndimage import maximum_filter1d, uniform_filter1d

    env = uniform_filter1d(maximum_filter1d(np.abs(x), dsp.N(att) * 2 + 1), dsp.N(rel) + 1)
    lvl = 20 * np.log10(np.maximum(env, 1e-6))
    over = np.maximum(0.0, lvl - thr_db)
    g = 10 ** (-(over - over / ratio) / 20)
    return x * g


def load_audio(path: str, start: float, dur: float) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0, start):.3f}", "-i", path, "-t", f"{dur:.3f}", "-vn", "-ac", "2",
                          "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    y = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    out = np.zeros((dsp.N(dur), 2))
    out[: min(len(y), len(out))] = y[: len(out)]
    return out


def envelope(regions: list[list[float]], n: int, depth_db: float, att: float = 0.06, rel: float = 0.3) -> np.ndarray:
    g = np.ones(n)
    for a, b in regions:
        g[max(0, dsp.N(a - att)): min(n, dsp.N(b + rel / 2))] = dsp.db(depth_db)
    k = dsp.N(0.08)
    return np.convolve(g, np.ones(k) / k, mode="same")


def short_levels(x: np.ndarray, win: float = 0.4, hop: float = 0.1) -> tuple[np.ndarray, np.ndarray]:
    """(times, dB) of the mean power in sliding windows."""
    p = (x ** 2).mean(1) if x.ndim == 2 else x ** 2
    w, h = dsp.N(win), dsp.N(hop)
    c = np.r_[0.0, np.cumsum(p)]
    starts = np.arange(0, max(1, len(p) - w), h)
    pw = (c[np.minimum(starts + w, len(p))] - c[starts]) / w
    return (starts + w / 2) / SR, 10 * np.log10(pw + 1e-12)


def level(x: np.ndarray, ratio: float = 2.0, max_boost: float = 8.0, gate: float = 35.0) -> np.ndarray:
    """Bring the quiet parts of the music up toward the loud part (upward compression on 0.4 s levels).
    Reels stay loud the whole way (the library's loudness range is 1–4 LU), but the music is a mastered recording
    with a drop in it: 2:1 closes half the gap, so a drop keeps half its rise (Chillin Hard's +9.4 dB drop stays
    +5.1 dB; at 4:1 it fell to +2.7 and the drop went flat). Silence (a stop before the drop) is gated and stays silent."""
    t, L = short_levels(x)
    ref = np.percentile(L, 95)
    boost = np.where(L > ref - gate, np.minimum(max_boost, np.maximum(0.0, (ref - L) * (1 - 1 / ratio))), 0.0)
    k = 3
    boost = np.convolve(np.r_[np.full(k, boost[0]), boost, np.full(k, boost[-1])], np.ones(2 * k + 1) / (2 * k + 1), mode="same")[k:-k]
    g = dsp.db(1.0) ** np.interp(np.arange(len(x)) / SR, t, boost)
    return x * g[:, None]


VOICE_DUCK_DB = -3.0  # the library's story reels barely duck: the music is 0-2 dB louder between phrases than under them
SFX_UNDER_VOICE_DB = 6.0  # voice-safe: an effect that overlaps speech peaks at least this far under the voice
SFX_PEAK_OVER_BED_DB = 0.0  # an effect's sample peak at most this far over the bed's peak around it


def mix(tl: dict, out: Path) -> dict:
    dur = tl["duration"] + 0.05
    n = dsp.N(dur)
    m = tl["music"]
    mus = load_audio(m["file"], m.get("from", 0.0), dur) * dsp.db(m.get("gain", 0.0))
    mus = level(mus)
    fade = dsp.N(0.5)
    mus[-fade:] *= np.linspace(1, 0, fade)[:, None]
    voice = np.zeros((n, 2))
    duck_regions = list(tl.get("duck") or [])
    if tl.get("voice"):
        v = load_audio(tl["voice"]["file"], 0.0, dur)
        v = compress(v.mean(1), -22, 3.0)
        voice = np.stack([v, v], 1) * dsp.db(tl["voice"].get("gain", 0.0))
        # set the music against the voice, not by a fixed cut: under the words it sits music_under_voice_db below the
        # voice's speaking level, and between phrases the duck lets it back up by -VOICE_DUCK_DB
        _, vl = short_levels(voice)
        _, ml = short_levels(mus)
        v_lvl = float(np.percentile(vl[vl > vl.max() - 30], 50)) if len(vl) else -20.0
        m_lvl = float(np.percentile(ml[ml > ml.max() - 30], 50)) if len(ml) else -20.0
        mus *= dsp.db(v_lvl + tl.get("music_under_voice_db", -10) - VOICE_DUCK_DB - m_lvl)
    clip = np.zeros((n, 2))
    for sh in tl["shots"]:
        if sh.get("kind") == "clip" and sh.get("audio") == "keep":
            if any(abs(p[1] - 1) > 1e-6 for p in sh["speed"]):
                continue
            a = load_audio(sh["path"], sh["src_in"], sh["end"] - sh["start"]) * dsp.db(sh.get("audio_gain", 0.0))
            k = dsp.N(0.012)
            a[:k] *= np.linspace(0, 1, k)[:, None]
            a[-k:] *= np.linspace(1, 0, k)[:, None]
            i = dsp.N(sh["start"])
            clip[i:i + len(a)] += a[: n - i]
            duck_regions.append([sh["start"], sh["end"]])
    if duck_regions:
        mus *= envelope(duck_regions, n, VOICE_DUCK_DB if tl.get("voice") else -9)[:, None]
    for x, y in tl.get("hush") or []:  # the music drops out: gone within 60 ms, back at once on the word that matters
        g = np.ones(n)
        i, j, k = dsp.N(x), min(n, dsp.N(y)), dsp.N(0.06)
        g[i:j] = 0.0
        g[max(0, i - k):i] = np.linspace(1, 0, k)[-len(g[max(0, i - k):i]):] if i > 0 else 1
        mus *= g[:, None]
    bed = mus + voice + clip
    bt, bl = short_levels(bed, 0.05, 0.01)
    floor = float(np.percentile(bl, 60)) - 6  # a cue in the silence of a stop is set against the usual bed, not the silence
    fx = np.zeros((n, 2))
    v_on = None
    if tl.get("voice") and np.abs(voice).max() > 1e-6:
        vt, vl = short_levels(voice, 0.05, 0.01)
        v_on = float(np.percentile(vl[vl > vl.max() - 30], 50)) - 15  # speaking: within 15 dB of the usual speech level
    for k, c in enumerate(tl["sfx"]):
        key = "impact_design" if c["key"] == "impact" else c["key"]  # every effect is a recording from assets/sfx
        y, t0 = dsp.library_cue(key, {"t": c["t"], "dur": 0.0}, {"sample": key, "align": c.get("align", "onset"), "lead": 0.0}, k)
        y = y if y.ndim == 2 else np.stack([y, y], 1)
        if "over" in c:  # ride the cue to sit `over` dB against the bed around it
            m = (bt >= c["t"] - 0.25) & (bt <= c["t"] + 0.35)
            b_lvl = max(float(bl[m].max()) if m.any() else floor, floor)
            own = float(short_levels(y, 0.05, 0.01)[1].max())
            y = y * dsp.db(float(np.clip(b_lvl + c["over"] - own, -40, 12)))
        else:
            y = y * dsp.db(c.get("gain", -10))
        # a click is loud for a millisecond: its spike may not top the bed's own peak around it, or the limiter
        # pulls the whole mix down on every click
        a_, b_ = max(0, dsp.N(c["t"] - 0.3)), min(n, dsp.N(c["t"] + 0.3))
        bed_pk = float(np.abs(bed[a_:b_]).max()) if b_ > a_ else 0.0
        own_pk = float(np.abs(y).max())
        if bed_pk > 1e-4 and own_pk > bed_pk * dsp.db(SFX_PEAK_OVER_BED_DB):
            y = y * (bed_pk * dsp.db(SFX_PEAK_OVER_BED_DB) / own_pk)
            c["_peak_capped"] = True
        if v_on is not None and c.get("voice_safe", True):
            y, c["_under_voice"] = voice_safe(y, t0, vt, vl, v_on, tl.get("sfx_under_voice_db", SFX_UNDER_VOICE_DB))
        i = dsp.N(t0)
        if i < 0:
            y, i = y[-i:], 0
        j = min(n, i + len(y))
        if j > i:
            fx[i:j] += y[: j - i]
    raw_mix = mus + voice + clip + fx
    gain = dsp.db(-14 - dsp.lufs(raw_mix))
    full, gr = dsp.limiter(raw_mix * gain, -1.5)
    gain *= dsp.db(-14 - dsp.lufs(full))  # the limiter took some level away: a second pass lands on -14
    full, gr = dsp.limiter(raw_mix * gain, -1.5)
    sf.write(out, full.astype(np.float32), SR, subtype="PCM_24")
    # the buses, at the gain they have in the mix, to listen to (or measure) one layer at a time
    for name, bus in (("music", mus), ("voice", voice), ("clip", clip), ("sfx", fx)):
        if np.abs(bus).max() > 1e-6:
            sf.write(out.with_name(f"bus_{name}.wav"), (bus * gain).astype(np.float32), SR, subtype="PCM_24")
    res = {"lufs": round(dsp.lufs(full), 1), "limiter_db": round(gr, 1), "cues": cue_levels(tl, mus * gain, fx * gain)}
    res["peak_capped"] = sum(1 for c in tl["sfx"] if c.pop("_peak_capped", False))
    under = [c.pop("_under_voice") for c in tl["sfx"] if c.get("_under_voice") is not None]
    if under:
        res["sfx_under_voice_db"] = round(float(np.median(under)), 1)
        res["sfx_over_speech"] = len(under)
    if tl.get("voice") and tl.get("duck"):
        res["voice_over_music_db"] = voice_over_music(tl, voice, mus)
    return res


def voice_safe(y: np.ndarray, t0: float, vt: np.ndarray, vl: np.ndarray, v_on: float, margin: float) -> tuple[np.ndarray, float | None]:
    """Keep an effect `margin` dB under the voice wherever the two overlap and the voice is speaking (50 ms levels).
    Returns the effect, turned down if it had to be, and how far under the voice it peaks (None: no speech under it)."""
    yt, yl = short_levels(y if y.ndim == 2 else np.stack([y, y], 1), 0.05, 0.01)
    at = np.searchsorted(vt, yt + t0).clip(0, len(vt) - 1)
    speaking = (vl[at] > v_on) & (yl > yl.max() - 20)
    if not speaking.any():
        return y, None
    # the effect's loudest point over speech against the voice's usual level there (not its quietest syllable)
    gap = float(yl[speaking].max() - np.median(vl[at][speaking]))
    if gap > -margin:
        y = y * dsp.db(-margin - gap)
        gap = -margin
    return y, -gap


def voice_over_music(tl: dict, voice: np.ndarray, mus: np.ndarray) -> float:
    """How far the voice sits over the music while it speaks (median of 0.5 s windows that are mostly words), the
    number tools/listen.py measures on the library's reels from their stems."""
    mask = np.zeros(len(voice), bool)
    for a, b in tl["duck"]:
        mask[dsp.N(a):dsp.N(b)] = True
    w, out = dsp.N(0.5), []
    for i in range(0, len(voice) - w, w):
        m = mask[i:i + w]
        if m.mean() > 0.6:
            pv = (voice[i:i + w][m] ** 2).mean()
            pm = (mus[i:i + w][m] ** 2).mean()
            out.append(10 * np.log10((pv + 1e-12) / (pm + 1e-12)))
    return round(float(np.median(out)), 1) if out else None


def cue_levels(tl: dict, mus: np.ndarray, fx: np.ndarray) -> list[dict]:
    """How far each sound cue sits above (or under) the music around it: peak short-term level, 50 ms windows."""
    def lvl(x, a, b):
        x = x[max(0, dsp.N(a)): dsp.N(b)]
        if not len(x):
            return -120.0
        w = dsp.N(0.05)
        e = np.convolve((x ** 2).mean(1), np.ones(w) / w, mode="valid") if len(x) > w else (x ** 2).mean(1)
        return float(10 * np.log10(e.max() + 1e-12))
    out = []
    for c in tl["sfx"]:
        a, b = c["t"] - 0.25, c["t"] + 0.35
        f, m = lvl(fx, a, b), lvl(mus, a, b)
        out.append({"t": round(c["t"], 2), "key": c["key"], "sfx_db": round(f, 1), "music_db": round(m, 1), "over": round(f - m, 1),
                    "under_voice": c.get("_under_voice"), "peak_capped": bool(c.get("_peak_capped"))})
    return out


# ---------------------------------------------------------------- output

def render(slug: str, draft: bool, t_from: float | None = None, t_to: float | None = None) -> Path:
    proj = ROOT / "projects" / slug
    tl = json.loads((proj / "build" / "timeline.json").read_text())
    out_dir = ROOT / "render" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    wav = out_dir / "mix.wav"
    lv = mix(tl, wav)
    print(f"mix: {lv['lufs']} LUFS, limiter {lv['limiter_db']} dB"
          + (f", voice {lv['voice_over_music_db']} dB over the music while it speaks" if lv.get("voice_over_music_db") is not None else "")
          + (f"; {lv['sfx_over_speech']} effects over speech peak {lv['sfx_under_voice_db']} dB under the voice (median)"
             if lv.get("sfx_under_voice_db") is not None else "")
          + (f"; {lv['peak_capped']} effects with a sharp spike held to the music's peak" if lv.get("peak_capped") else ""), flush=True)
    # a capped click is quiet on a 50 ms meter but its spike meets the music's peak: it is heard
    quiet = [c for c in lv["cues"] if c["over"] < -6 and not c.get("peak_capped")]
    if quiet:
        print("  buried sound cues (more than 6 dB under the music around them): "
              + ", ".join(f"{c['key']} @{c['t']} ({c['over']:+.0f} dB{', held under the voice' if c.get('under_voice') is not None else ''})"
                          for c in quiet), flush=True)
        if any(c.get("under_voice") is not None for c in quiet):
            print("  a cue held under the voice: move it into a pause, or give it \"voice_safe\": false", flush=True)
    pic = Picture(tl, 0.5 if draft else 1.0, proj / "build")
    fps = tl["fps"]
    a = t_from or 0.0
    b = min(tl["duration"], t_to or tl["duration"])
    out = out_dir / (f"{slug}_draft.mp4" if draft else f"{slug}.mp4")
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{pic.W}x{pic.H}", "-r", str(fps),
                            "-i", "-", "-ss", f"{a:.3f}", "-t", f"{b - a:.3f}", "-i", str(wav),
                            "-c:v", "libx264", "-preset", "veryfast" if draft else "slow", "-crf", "24" if draft else "18",
                            # grain is noise to the encoder: cap the bitrate near what Instagram keeps (it re-encodes anyway)
                            "-maxrate", "6M" if draft else "18M", "-bufsize", "12M" if draft else "36M",
                            "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k" if draft else "320k", "-movflags", "+faststart",
                            "-shortest", str(out)], stdin=subprocess.PIPE)
    nfr = int(round((b - a) * fps))
    for k in range(nfr):
        t = a + k / fps
        enc.stdin.write(pic.frame(t).tobytes())
        if k % 30 == 0:
            pic.release(t)
            print(f"\r{t:6.1f} / {b:.1f} s", end="", flush=True)
    enc.stdin.close()
    enc.wait()
    for r in pic.readers.values():
        r.close()
    print(f"\n→ {out.relative_to(ROOT)}")
    return out


def sheets(slug: str, video: Path, step: float = 0.5, per: int = 24) -> list[Path]:
    from PIL import Image, ImageDraw, ImageFont

    proj = ROOT / "projects" / slug
    tl = json.loads((proj / "build" / "timeline.json").read_text())
    out_dir = ROOT / "render" / slug
    for old in out_dir.glob("sheet_*.jpg"):
        old.unlink()
    tw = 180
    th = int(tw * tl["size"][1] / tl["size"][0])
    every = max(1, int(round(step * tl["fps"])))  # exact frames (an fps filter would round them up to half a step late)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"select='not(mod(n\\,{every}))',scale={tw}:{th}",
                          "-fps_mode", "vfr", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, th, tw, 3)
    f_b = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)
    f_r = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 11)
    cols, cap = 8, 46
    paths = []
    for p in range(0, len(frames), per):
        chunk = frames[p:p + per]
        rows = (len(chunk) + cols - 1) // cols
        img = Image.new("RGB", (cols * (tw + 4) + 4, 30 + rows * (th + cap + 4)), (14, 14, 18))
        d = ImageDraw.Draw(img)
        d.text((6, 7), f"{slug} · {tl['style']} · {p * step:.1f}–{(p + len(chunk)) * step:.1f} s · red edge = cut, ✦ = sound cue",
               font=f_b, fill=(240, 240, 240))
        for i, fr in enumerate(chunk):
            t = (p + i) * step
            x, y = 4 + (i % cols) * (tw + 4), 30 + (i // cols) * (th + cap + 4)
            img.paste(Image.fromarray(fr), (x, y))
            cuts = [tr for tr in tl["transitions"] if t - step / 2 <= tr["at"] < t + step / 2]
            if cuts:
                d.rectangle([x, y, x + 3, y + th], fill=(255, 80, 70))
            sh = next((s for s in tl["shots"] if s["start"] <= t < s["end"]), None)
            cues = [c["key"].split("_")[0] for c in tl["sfx"] if t - step / 2 <= c["t"] < t + step / 2]
            d.text((x + 2, y + th + 1), f"{t:.1f}s #{sh['i'] if sh else '-'} {cuts[0]['kind'] if cuts else ''}", font=f_b, fill=(255, 230, 120))
            words = " ".join(c["words"] for c in tl["text"] if c["start"] <= t < c["end"])
            if words:
                d.text((x + 2, y + th + 17), words[:28], font=f_r, fill=(200, 200, 210))
            if cues:
                d.text((x + 2, y + th + 31), "✦ " + " ".join(cues)[:26], font=f_r, fill=(140, 220, 255))
        path = out_dir / f"sheet_{p // per + 1:02d}.jpg"
        img.save(path, quality=86)
        paths.append(path)
    return paths


def reframe_sheet(slug: str) -> Path:
    """Every clip shot's source frame (at the middle of what it uses) with the crop the format takes, to check the reframing."""
    from PIL import Image, ImageDraw, ImageFont

    proj = ROOT / "projects" / slug
    tl = json.loads((proj / "build" / "timeline.json").read_text())
    W, H = tl["size"]
    tw, cols = 300, 6
    f_b = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)
    cells = []
    for sh in tl["shots"]:
        if sh["kind"] != "clip":
            continue
        st, _ = src_times(sh, tl["fps"])
        t = float(st[len(st) // 2])
        pr = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", sh["path"], "-frames:v", "1", "-vf", f"scale={tw}:-2",
                             "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True).stdout
        im = Image.open(__import__("io").BytesIO(pr)).convert("RGB")
        sw, sh_ = im.size
        z = interp(sh["zoom"], 0.5)
        if sh.get("frame") == "fit":
            box = (0, 0, sw - 1, sh_ - 1)
        else:
            s = max(W / sw, H / sh_) * z
            vw, vh = W / s, H / s
            px = float(np.clip(sh.get("x", 0.5) * sw, vw / 2, sw - vw / 2)) if vw < sw else sw / 2
            py = float(np.clip(sh.get("y", 0.5) * sh_, vh / 2, sh_ - vh / 2)) if vh < sh_ else sh_ / 2
            box = (px - vw / 2, py - vh / 2, px + vw / 2, py + vh / 2)
        dim = Image.eval(im, lambda v: v // 3)
        dim.paste(im.crop(tuple(int(b) for b in box)), (int(box[0]), int(box[1])))
        d = ImageDraw.Draw(dim)
        d.rectangle(box, outline=(255, 70, 60), width=2)
        d.text((4, 3), f"#{sh['i']} x={sh.get('x', 0.5):.2f}", font=f_b, fill=(255, 230, 120))
        cells.append(dim)
    th = max(c.size[1] for c in cells)
    rows = (len(cells) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + 4) + 4, rows * (th + 4) + 4), (14, 14, 18))
    for k, c in enumerate(cells):
        sheet.paste(c, (4 + (k % cols) * (tw + 4), 4 + (k // cols) * (th + 4)))
    out = ROOT / "render" / slug / "reframe.jpg"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, quality=85)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--from", dest="t_from", type=float)
    ap.add_argument("--to", dest="t_to", type=float)
    ap.add_argument("--sheets", action="store_true")
    ap.add_argument("--reframe", action="store_true", help="only draw the reframing check (render/<slug>/reframe.jpg)")
    a = ap.parse_args()
    if a.reframe:
        print(reframe_sheet(a.slug).relative_to(ROOT))
        return
    v = render(a.slug, a.draft, a.t_from, a.t_to)
    if a.draft or a.sheets:
        for p in sheets(a.slug, v):
            print(p.relative_to(ROOT))


if __name__ == "__main__":
    main()

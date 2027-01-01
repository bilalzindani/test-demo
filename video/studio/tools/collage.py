"""The collage style: layered scenes of paper, cut-outs and type under one moving camera (@earn.edits, read at every frame).

A shot with "kind": "scene" is a small stage instead of a clip: a backdrop, a list of layers, and a camera that
starts tilted, swings in, never stops drifting and swings out into the next scene. What makes it look like their work:

  on twos       the picture changes every second frame (15 a second), the words and the camera with it: stop-motion
  the camera    enters tilted about 14° and off to the side, settles in 0.8 s, drifts, and leaves tilted the other way
  cut-outs      people and products cut out of the footage (BiRefNet, MIT), with a shadow or a white sticker edge
  the turn      on one frame the world goes black and white and the one thing that matters goes red
  negative      two frames of the complementary colour, one of the negative, on the hit of a title or a date
  paper         every flat colour is photographed paper, cloth or wood (assets/collage, CC0)

Layers: cutout · photo · title · mark · tag · calendar · news · scatter · flip · count · bars · pin · map · tv. The fields of each
are in README.md ("The collage style"). Times are seconds from the start of the scene; the planner (tools/plan.py) has
already turned beats and spoken phrases into them.
"""
from __future__ import annotations

import hashlib
import json
import math
import subprocess
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import text as tx

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "collage"
MODELS = ROOT / "cache" / "models"
MATTE_URL = ("https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/"
             "de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model.onnx")
NAMED = {"red": "plain:#B3121F", "yellow": "plain:#E9C22B", "green": "curtain:#12915A", "velvet": "curtain:#A3162A",
         "navy": "curtain:#1D2F86", "emerald": "plain:#0E6B49", "sky": "plain:#4C9BE8", "orange": "plain:#D9742B"}
STEP = 2            # output frames per picture
TILT = 14.0         # degrees the camera is tilted when a scene comes in
SETTLE = 0.85       # seconds it takes to come level
LEAVE = 0.27        # seconds of the swing out


# ---------------------------------------------------------------- curves

def clamp(x: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if x < a else b if x > b else x


def ease_out(u: float, n: float = 4) -> float:
    return 1 - (1 - clamp(u)) ** n


def ease_in(u: float, n: float = 3) -> float:
    return clamp(u) ** n


def smooth(u: float) -> float:
    u = clamp(u)
    return u * u * (3 - 2 * u)


def back_out(u: float, s: float = 1.6) -> float:
    u = clamp(u) - 1
    return 1 + (s + 1) * u ** 3 + s * u ** 2


def rgb(h) -> np.ndarray:
    return np.array(tx.hex_rgb(h), np.float32)


def seeded(*a) -> np.random.Generator:
    return np.random.default_rng(int(hashlib.md5(repr(a).encode()).hexdigest()[:8], 16))


# ---------------------------------------------------------------- cut-outs

_sess = None


def matte(img: np.ndarray, key: str, cache: Path) -> np.ndarray:
    """0–255 alpha of whatever stands out in the picture (BiRefNet lite, MIT), cached by the frame it came from."""
    global _sess
    f = cache / f"{hashlib.md5(key.encode()).hexdigest()[:16]}.png"
    if f.exists():
        m = cv2.imread(str(f), 0)
        if m is not None and m.shape == img.shape[:2]:
            return m
    if _sess is None:
        import onnxruntime as ort
        p = MODELS / "birefnet_lite.onnx"
        if not p.exists():
            p.parent.mkdir(parents=True, exist_ok=True)
            print("downloading the cut-out model (BiRefNet lite, MIT, 224 MB, once)", flush=True)
            tmp = p.with_suffix(".part")
            subprocess.run(["curl", "-sSfL", "-o", str(tmp), MATTE_URL], check=True)
            tmp.rename(p)
        so = ort.SessionOptions()
        so.intra_op_num_threads = 3
        _sess = ort.InferenceSession(str(p), so, providers=["CPUExecutionProvider"])
    x = cv2.resize(img, (1024, 1024), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    x = ((x - np.array([.485, .456, .406], np.float32)) / np.array([.229, .224, .225], np.float32)).transpose(2, 0, 1)[None]
    y = _sess.run(None, {_sess.get_inputs()[0].name: x.astype(np.float32)})[0][0, 0]
    m = 1 / (1 + np.exp(-np.clip(y, -30, 30)))
    m = (cv2.resize(m, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_CUBIC).clip(0, 1) * 255).astype(np.uint8)
    cache.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(f), m)
    return m


@lru_cache(maxsize=400)
def grab(path: str, t: float) -> np.ndarray:
    """One frame of a clip (or a picture) as RGB."""
    if path.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
        im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
        if im is None:
            raise FileNotFoundError(path)
        if im.ndim == 2:
            im = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
        return cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA if im.shape[2] == 4 else cv2.COLOR_BGR2RGB)
    pr = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                                    "-of", "json", path], capture_output=True, text=True).stdout)["streams"][0]
    w, h = pr["width"], pr["height"]
    for back in (0, 0.05, 0.15, 0.4):  # the last frame of a clip may not decode at its very end
        b = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0, t - back):.3f}", "-i", path, "-frames:v", "1", "-f", "rawvideo",
                            "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        if len(b) >= w * h * 3:
            return np.frombuffer(b[:w * h * 3], np.uint8).reshape(h, w, 3).copy()
    raise ValueError(f"no frame at {t:.2f} s in {path}")


def look(img: np.ndarray, spec: dict) -> np.ndarray:
    """A source's own treatment: mono, a flat tint, more contrast."""
    im = img[..., :3].astype(np.float32)
    if spec.get("contrast"):
        im = np.clip((im - 128) * float(spec["contrast"]) + 128, 0, 255)
    if spec.get("bright"):
        im = np.clip(im * float(spec["bright"]), 0, 255)
    if spec.get("mono") or spec.get("tint"):
        im = np.repeat((im @ np.array([.299, .587, .114], np.float32))[..., None], 3, 2)
    if spec.get("tint"):
        im = tinted(im, rgb(spec["tint"]))
    return im.clip(0, 255).astype(np.uint8)


def tinted(gray3: np.ndarray, color: np.ndarray) -> np.ndarray:
    """One ink over a black and white picture: shadows stay black, mids take the colour, highlights keep some white."""
    g = np.clip(gray3 / 255.0, 0, 1)
    return np.clip(color * np.clip(g * 1.75, 0, 1) + (255 - color) * np.clip(g - 0.62, 0, 1) * 1.1, 0, 255)


# ---------------------------------------------------------------- putting a patch on the frame

class Patch:
    """RGBA, straight alpha, uint8, with its shadow ready."""

    def __init__(self, rgba: np.ndarray, shadow: float = 0.0, blur: float = 0.03, off: tuple = (0.018, 0.026)):
        self.im = np.ascontiguousarray(rgba)
        self.h, self.w = rgba.shape[:2]
        self.sh = None
        if shadow:
            r = max(2, int(blur * max(self.w, self.h) / 4))
            pad = r * 3
            a = cv2.resize(self.im[..., 3], (max(1, self.w // 4), max(1, self.h // 4)), interpolation=cv2.INTER_AREA)
            a = cv2.copyMakeBorder(a, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=0)
            self.sh = (cv2.GaussianBlur(a, (0, 0), r) * shadow).astype(np.uint8)
            self.pad, self.off = pad * 4, off


def paste(dst: np.ndarray, a8: np.ndarray, col, M: np.ndarray, opacity: float = 1.0):
    """Warp a patch (RGBA, or an alpha with a flat colour) by M (2×3, patch px → frame px) onto dst, in place."""
    H, W = dst.shape[:2]
    h, w = a8.shape[:2]
    c = (M @ np.array([[0, w, w, 0], [0, 0, h, h], [1, 1, 1, 1]], np.float64))
    x0, y0 = int(max(0, math.floor(c[0].min()))), int(max(0, math.floor(c[1].min())))
    x1, y1 = int(min(W, math.ceil(c[0].max()) + 1)), int(min(H, math.ceil(c[1].max()) + 1))
    if x1 <= x0 or y1 <= y0 or opacity <= 0.003:
        return
    m = M.copy()
    m[0, 2] -= x0
    m[1, 2] -= y0
    sc = math.hypot(M[0, 0], M[1, 0])
    src = a8
    if sc < 0.5:  # shrink first, or the picture sparkles
        k = max(sc * 1.5, 0.02)
        src = cv2.resize(a8, (max(1, int(w * k)), max(1, int(h * k))), interpolation=cv2.INTER_AREA)
        m = m @ np.array([[w / src.shape[1], 0, 0], [0, h / src.shape[0], 0], [0, 0, 1]])
    out = cv2.warpAffine(src, m, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    roi = dst[y0:y1, x0:x1]
    if out.ndim == 2:
        a = out.astype(np.float32)[..., None] * (opacity / 255)
        roi[:] = (roi * (1 - a) + np.asarray(col, np.float32) * a).astype(np.uint8)
    else:
        a = out[..., 3:].astype(np.float32) * (opacity / 255)
        roi[:] = (roi * (1 - a) + out[..., :3] * a).astype(np.uint8)


def smear(img: np.ndarray, dx: float, dy: float) -> np.ndarray:
    """Motion blur along (dx, dy) pixels."""
    L = math.hypot(dx, dy)
    if L < 3:
        return img
    L = min(L, 90)
    n = int(L) | 1
    k = np.zeros((n, n), np.float32)
    a = math.atan2(dy, dx)
    c = n // 2
    cv2.line(k, (int(round(c - c * math.cos(a))), int(round(c - c * math.sin(a)))),
             (int(round(c + c * math.cos(a))), int(round(c + c * math.sin(a)))), 1, 1, cv2.LINE_AA)
    return cv2.filter2D(img, -1, k / k.sum(), borderType=cv2.BORDER_REPLICATE)


def soft(img: np.ndarray, r: float) -> np.ndarray:
    """Lens blur, done small (it is a blur: nobody sees the size)."""
    if r < 0.6:
        return img
    k = 2 if r > 3 else 1
    if r > 12:
        k = 4
    s = cv2.resize(img, (img.shape[1] // k, img.shape[0] // k), interpolation=cv2.INTER_AREA) if k > 1 else img
    s = cv2.GaussianBlur(s, (0, 0), r / k)
    return cv2.resize(s, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_LINEAR) if k > 1 else s


# ---------------------------------------------------------------- from one scene into the next

COVERS = ("sheet", "iris", "peel")


def cover(kind: str, a: np.ndarray, b: np.ndarray, u: float, i: int) -> np.ndarray:
    """Scene b comes over scene a as a page ("sheet"), through a circle ("iris"), or from under a page that falls ("peel")."""
    H, W = a.shape[:2]
    yy, xx = np.mgrid[0:H:4, 0:W:4].astype(np.float32)
    big = lambda m: cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]  # noqa: E731
    if kind == "sheet":  # up from below, its top edge bowed, level by the time it arrives
        e = ease_out(u, 3.4)
        edge = H * 1.08 * (1 - e) - 0.10 * H * math.sin(math.pi * min(1, u * 1.1)) * (1 - ((xx / W - 0.5) * 2) ** 2)
        edge += (xx - W / 2) * math.tan(math.radians(5 * (1 - e) * (1 if i % 2 else -1)))
        m = np.clip((yy - edge) / 4 + 0.5, 0, 1)
        sh = np.clip(1 - (edge - yy) / (0.05 * H), 0, 1) * (yy < edge) * 0.45 * (1 - e * 0.6)
        M = np.float32([[1, 0, 0], [0, 1, 0.35 * H * (1 - e)]])
        b = cv2.warpAffine(b, M, (W, H), borderMode=cv2.BORDER_REFLECT_101)
        m, sh = big(m.astype(np.float32)), big(sh.astype(np.float32))
        return (a * (1 - sh) * (1 - m) + b * m).astype(np.uint8)
    if kind == "iris":  # a disc of the next scene drops in from the top, turning, and opens
        e = ease_out(u, 2.6)
        cx, cy = W * (0.5 + 0.06 * (1 - e)), H * (-0.12 + 0.62 * e)
        r = W * (0.16 + 1.25 * ease_in(u, 1.5))
        M = cv2.getRotationMatrix2D((W / 2, H / 2), 28 * (1 - e) * (1 if i % 2 else -1), 1 + 0.25 * (1 - e))
        b = cv2.warpAffine(b, M, (W, H), borderMode=cv2.BORDER_REFLECT_101)
        d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
        m = np.clip((r - d) / 4 + 0.5, 0, 1)
        sh = np.exp(-np.maximum(0, d - r) / (0.03 * W)) * 0.5 * (d > r)
        m, sh = big(m.astype(np.float32)), big(sh.astype(np.float32))
        return (a * (1 - sh) * (1 - m) + b * m).astype(np.uint8)
    e = ease_in(u, 2.4)  # peel: the old page swings off by one corner and drops
    s = 1 if i % 2 else -1
    M = cv2.getRotationMatrix2D((W * (0.5 - 0.5 * s), 0), -38 * s * e, 1 - 0.06 * e)
    M[0, 2] += 0.35 * W * s * e
    M[1, 2] += 1.15 * H * e
    m = cv2.warpAffine(np.full((H, W), 255, np.uint8), M, (W, H))
    top = smear(cv2.warpAffine(a, M, (W, H), borderMode=cv2.BORDER_REPLICATE), 0, 60 * W / 1080 * e)
    sh = cv2.resize(cv2.GaussianBlur(cv2.resize(m, (W // 4, H // 4)), (0, 0), 0.008 * W), (W, H)).astype(np.float32)[..., None] / 255 * 0.5
    mm = m.astype(np.float32)[..., None] / 255
    return (b * (1 - sh) * (1 - mm) + top * mm).astype(np.uint8)


def swing(img: np.ndarray, t_in: float | None, t_left: float | None, i: int, fps: float) -> np.ndarray:
    """A plain clip under the same camera: in from the side and tilted, out the other way."""
    def cam(ti, tl):
        side = -1 if i % 2 else 1
        x = r = 0.0
        if ti is not None and ti < SETTLE:
            u = ease_out(ti / SETTLE, 4)
            x, r = -0.55 * side * (1 - u), TILT * side * (1 - u)
        if tl is not None and tl < LEAVE:
            e = ease_in(1 - tl / LEAVE, 2.6)
            x, r = x + 0.62 * side * e, r - 15 * side * e
        return x, r
    x, r = cam(t_in, t_left)
    if abs(x) < 1e-3 and abs(r) < 0.05:
        return img
    H, W = img.shape[:2]
    x0, _ = cam(t_in - 1 / fps if t_in is not None else None, t_left + 1 / fps if t_left is not None else None)
    M = cv2.getRotationMatrix2D((W / 2, H / 2), -r, 1 + 0.02 * abs(r))
    M[0, 2] -= x * W
    return smear(cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101), (x - x0) * W * 0.8, 0)


# ---------------------------------------------------------------- type

def fnt(name: str, px: int) -> ImageFont.FreeTypeFont:
    return tx.font(name, max(6, px), 800 if name in ("inter-tight", "bricolage") else None)


FACES = {"slab": "bowlby-one", "tall": "anton", "serif": "dm-serif-italic", "italic": "instrument-serif-italic", "type": "courier-prime-italic",
         "sans": "inter-tight", "news": "playfair-black", "elite": "special-elite", "script": "great-vibes", "block": "archivo-black"}


def face(name: str) -> str:
    return FACES.get(name, name)


def glyphs(line: str, font: ImageFont.FreeTypeFont, track: float = 0.0) -> tuple[list[tuple[str, float, float]], float]:
    """Every character with its x and width, and the line's width."""
    out, x = [], 0.0
    for i, ch in enumerate(line):
        nx = font.getlength(line[:i + 1]) + track * (i + 1)
        out.append((ch, x, nx - x))
        x = nx
    return out, x


class Lockup:
    """Lines of type set to one width, each letter able to arrive on its own."""

    def __init__(self, c: dict, W: int, H: int, seed: int):
        raw = [ln.strip() for ln in str(c["words"]).split("|")]
        self.reveal = c.get("reveal", "words")
        cols = c.get("colors") or ["#FFFFFF", "#E11B2C"]
        bars = c.get("bars")
        width = c.get("w", 0.72) * W
        cap = c.get("max_h", 0.085) * H
        fn = face(c.get("face", "slab"))
        self.items, y, self.bars = [], 0.0, []
        gap = c.get("leading", 0.10)
        sizes = c.get("sizes")
        rows = []
        for i, ln in enumerate(raw):
            f0 = fnt(fn, 200)
            tr = c.get("track", -0.012) * 200
            _, w0 = glyphs(ln, f0, tr)
            box = f0.getbbox(ln)
            k = width / max(1, w0) if c.get("fit", True) else c.get("size", 0.06) * H / 200
            k *= (sizes[i % len(sizes)] if sizes else 1.0)
            hh = (box[3] - box[1]) * k
            if hh > cap:
                k *= cap / hh
            px = int(200 * k)
            f = fnt(fn, px)
            gl, w = glyphs(ln, f, c.get("track", -0.012) * px)
            b = f.getbbox(ln)
            rows.append((ln, f, px, gl, w, b))
        self.w = int(max(r[4] for r in rows) * (1.16 if bars else 1.06)) + 24
        words_seen, chars = 0, []
        for i, (ln, f, px, gl, w, b) in enumerate(rows):
            hh = b[3] - b[1]
            padv = hh * 0.22 if bars else 0
            align = c.get("align", "center")
            x0 = (self.w - w) / 2 if align == "center" else 12
            if bars:
                self.bars.append((x0 - hh * 0.3, y, w + hh * 0.6, hh + 2 * padv, bars[i % len(bars)], i))
            wi, prev = words_seen, " "
            for ch, gx, gw in gl:
                if ch == " ":
                    prev = ch
                    continue
                if prev == " ":
                    wi += 1
                chars.append({"ch": ch, "x": x0 + gx, "y": y + padv - b[1], "w": gw, "px": px, "font": f, "color": cols[min(i, len(cols) - 1)],
                              "line": i, "word": wi - 1, "h": hh})
                prev = ch
            words_seen = wi
            y += hh + 2 * padv + (0 if bars else hh * gap + 0.004 * H)
        self.h = int(y + 24)
        self.chars, self.n_words = chars, words_seen
        r = seeded("letters", seed, c["words"])
        self.order = np.argsort(r.permutation(len(chars)))
        self.jit = r.uniform(-1, 1, (len(chars), 3))
        for g in chars:  # draw each letter once, with room for its blur
            p = max(6, int(g["px"] * 0.16))
            im = Image.new("RGBA", (int(g["w"] + 2 * p + g["px"] * 0.1), int(g["px"] * 1.5 + 2 * p)), tx.hex_rgb(g["color"]) + (0,))
            ImageDraw.Draw(im).text((p, p), g["ch"], font=g["font"], fill=tx.hex_rgb(g["color"]) + (255,))
            g["im"], g["p"] = np.asarray(im), p
        self.times = c.get("times")
        self.every = c.get("every", 0.0)
        self.glow = c.get("glow")
        self.done: np.ndarray | None = None

    def length(self) -> float:
        if self.reveal == "none":
            return 0.0
        if self.reveal == "letters":
            return 0.95
        if self.reveal == "type":
            return len(self.chars) * 0.045
        ts = self.word_times()
        return (ts[-1] if ts else 0) + 0.4

    def word_times(self) -> list[float]:
        return self.times or [j * (self.every or 0.16) for j in range(self.n_words)]

    def draw(self, q: float) -> np.ndarray:
        """The lockup q seconds after it starts, RGBA."""
        if self.done is not None and q >= self.length():
            return self.done
        cv = np.zeros((self.h, self.w, 4), np.float32)  # premultiplied
        wt = self.word_times()
        for bx, by, bw, bh, col, li in self.bars:
            first = next((g["word"] for g in self.chars if g["line"] == li), 0)
            u = 1.0 if self.reveal == "none" else ease_out((q - (wt[min(first, len(wt) - 1)] if wt else 0) + 0.1) / 0.35, 3)
            if u <= 0:
                continue
            x0, x1 = int(bx + bw / 2 * (1 - u)), int(bx + bw / 2 * (1 + u))
            cv[int(by):int(by + bh), max(0, x0):x1] = (*(rgb(col)), 255)
        for j, g in enumerate(self.chars):
            a, sc, blur, dy, dx, tilt = 1.0, 1.0, 0.0, 0.0, 0.0, 0.0
            if self.reveal == "letters":  # one by one in a random order, each from a big blur
                u = (q - self.order[j] / max(1, len(self.chars)) * 0.6) / 0.32
                if u <= 0:
                    continue
                e = ease_out(u, 3)
                a, sc, blur = min(1, u * 1.8), 1 + 0.9 * (1 - e), 0.16 * (1 - e) * g["px"]
                dx, dy = self.jit[j, 0] * 0.5 * g["px"] * (1 - e), self.jit[j, 1] * 0.35 * g["px"] * (1 - e)
            elif self.reveal == "type":
                if q < j * 0.045:
                    continue
            elif self.reveal == "words":  # a word drops in tilted and grey, and comes level as it lights up
                u = (q - wt[min(g["word"], len(wt) - 1)]) / 0.34
                if u <= 0:
                    continue
                e = ease_out(u, 3)
                a, dy, tilt = 0.25 + 0.75 * smooth(u * 1.3), (1 - e) * 0.28 * g["h"], (1 - e) * 7
            self._put(cv, g, a, sc, blur, dx, dy, tilt)
        out = np.zeros_like(cv, np.uint8)
        al = cv[..., 3:]
        out[..., :3] = np.clip(cv[..., :3] * (255 / np.maximum(al, 1)), 0, 255)
        out[..., 3] = np.clip(al[..., 0], 0, 255)
        if q >= self.length():
            self.done = out
        return out

    @staticmethod
    def _put(cv, g, a, sc, blur, dx, dy, tilt):
        im = g["im"]
        if blur > 0.8:
            r = int(blur * 2)
            im = cv2.copyMakeBorder(im, r, r, r, r, cv2.BORDER_CONSTANT, value=(int(im[0, 0, 0]), int(im[0, 0, 1]), int(im[0, 0, 2]), 0))
            al = cv2.GaussianBlur(im[..., 3], (0, 0), blur)
            im = np.dstack([np.broadcast_to(np.uint8(tx.hex_rgb(g["color"])), im.shape[:2] + (3,)), al])
        else:
            r = 0
        h, w = im.shape[:2]
        cx, cy = g["x"] + g["w"] / 2 + dx, g["y"] + g["px"] * 0.6 + dy
        M = cv2.getRotationMatrix2D((w / 2, r + g["p"] + g["px"] * 0.6), -tilt, sc)
        M[0, 2] += cx - w / 2
        M[1, 2] += cy - (r + g["p"] + g["px"] * 0.6)
        x0, y0 = max(0, int(cx - w * sc * 0.7)), max(0, int(cy - h * sc))
        x1, y1 = min(cv.shape[1], int(cx + w * sc * 0.7) + 2), min(cv.shape[0], int(cy + h * sc) + 2)
        if x1 <= x0 or y1 <= y0:
            return
        M[0, 2] -= x0
        M[1, 2] -= y0
        al = cv2.warpAffine(im[..., 3], M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR).astype(np.float32)[..., None] * a
        roi = cv[y0:y1, x0:x1]
        roi *= 1 - al / 255
        roi[..., :3] += rgb(g["color"]) * al / 255
        roi[..., 3:] += al


# ---------------------------------------------------------------- drawn by hand

def wobble(pts: np.ndarray, amp: float, seed) -> np.ndarray:
    r = seeded("wobble", seed)
    n = len(pts)
    t = np.linspace(0, 1, n)
    off = sum(r.normal(size=(1, 2)) * np.sin(2 * np.pi * (k * t[:, None] + r.uniform(size=(1, 2)))) / k for k in (1, 2, 3, 5))
    return pts + off * amp


def mark_path(c: dict, W: int, H: int) -> np.ndarray:
    """Frame-pixel points of a drawn mark: a circle that overshoots its start, an underline, an arrow's curve."""
    x, y, w, h = c.get("x", 0.5) * W, c.get("y", 0.5) * H, c.get("w", 0.4) * W, c.get("h", c.get("w", 0.4) * 0.3) * W
    shape = c.get("shape", "circle")
    if shape == "circle":
        a = np.linspace(-2.5, -2.5 + 2 * np.pi * (1.1 + c.get("loops", 1) - 1), 120)
        grow = np.linspace(1.0, 1.05, 120)
        p = np.stack([x + w / 2 * np.cos(a) * grow, y + h / 2 * np.sin(a) * grow], 1)
        return wobble(p, 0.012 * w, (x, y))
    if shape == "underline":
        t = np.linspace(0, 1, 60)
        return wobble(np.stack([x - w / 2 + w * t, y + 0.01 * w * np.sin(3 * t) - 0.02 * w * t], 1), 0.006 * w, (x, y))
    if shape == "cross":
        t = np.linspace(-1, 1, 40)[:, None]
        a = np.array([x, y]) + t * np.array([w / 2, h / 2])
        b = np.array([x, y]) + t * np.array([-w / 2, h / 2])
        return np.concatenate([wobble(a, 0.01 * w, (x, 1)), [[np.nan, np.nan]], wobble(b, 0.01 * w, (x, 2))])
    fx, fy = c.get("from", [0.8, 0.3])
    a, b = np.array([fx * W, fy * H]), np.array([x, y])
    d = b - a
    mid = (a + b) / 2 + np.array([d[1], -d[0]]) * c.get("bend", 0.28)
    t = np.linspace(0, 1, 60)[:, None]
    p = (1 - t) ** 2 * a + 2 * (1 - t) * t * mid + t ** 2 * b
    v = p[-1] - p[-6]
    v /= np.linalg.norm(v) + 1e-6
    L = 0.045 * W * c.get("head", 1)
    rot = lambda q: np.array([v[0] * math.cos(q) - v[1] * math.sin(q), v[0] * math.sin(q) + v[1] * math.cos(q)])  # noqa: E731
    return np.concatenate([p, [[np.nan, np.nan]], [p[-1] - rot(0.55) * L, p[-1], p[-1] - rot(-0.55) * L]])


# ---------------------------------------------------------------- the scene

class Scene:
    def __init__(self, sh: dict, W: int, H: int, fps: float, cache: Path):
        self.sh, self.W, self.H, self.fps, self.cache = sh, W, H, fps, cache
        self.dur = sh["end"] - sh["start"]
        self.cam = {"enter": "swing", "exit": "swing", "drift": "push", **(sh.get("camera") or {})}
        self.turn = sh.get("turn")
        self.neg = sh.get("neg") or []
        self.layers = [dict(c, _i=i) for i, c in enumerate(sh.get("layers", []))]
        self.side = -1 if (sh["i"] % 2) else 1  # the swing alternates sides
        if self.cam.get("side") in ("left", "right"):
            self.side = -1 if self.cam["side"] == "left" else 1
        self.bg = self._backdrop(sh.get("bg", "paper"))
        self.store: dict = {}
        self.last: tuple | None = None
        self.finish_tex = None

    # ---- the backdrop
    def _backdrop(self, spec) -> dict:
        W, H = self.W, self.H
        if isinstance(spec, dict) and ("path" in spec or "map" in spec):
            return spec
        spec = spec if isinstance(spec, str) else spec.get("paper", "paper")
        spec = NAMED.get(spec, spec)
        if spec.startswith("#"):
            spec = "plain:" + spec
        name, _, col = spec.partition(":")
        f = ASSETS / f"{name}.jpg"
        if not f.exists():
            raise SystemExit(f"no backdrop “{name}” (assets/collage has {', '.join(sorted(p.stem for p in ASSETS.glob('*.jpg')))})")
        im = cv2.cvtColor(cv2.imread(str(f)), cv2.COLOR_BGR2RGB)
        im = cv2.resize(im, (int(W * 1.2), int(H * 1.2)), interpolation=cv2.INTER_AREA if W < 1000 else cv2.INTER_LINEAR)
        if col:
            g = im[..., :1].astype(np.float32) / 255
            c = rgb(col)
            if name == "curtain":
                im = np.clip(c * (0.16 + 1.25 * g) + 26 * np.clip(g - 0.55, 0, 1), 0, 255).astype(np.uint8)
            else:
                yy, xx = np.mgrid[0:im.shape[0], 0:im.shape[1]].astype(np.float32)
                v = 1.12 - 0.42 * (((xx / im.shape[1] - .5) / .62) ** 2 + ((yy / im.shape[0] - .42) / .68) ** 2)
                im = np.clip(c * np.clip(g / 0.82, 0, 1.25) * np.clip(v, 0.35, 1.15)[..., None], 0, 255).astype(np.uint8)
        return {"im": im, "p": 0.82}

    def source(self, c: dict, t: float) -> tuple[np.ndarray, str]:
        """The RGB of a layer's picture at scene time t (live clips run on twos), and a key for the caches."""
        s = c
        for sw in c.get("swap") or []:
            if t >= sw["at"] - 1e-6:
                s = {**{k: v for k, v in c.items() if k not in ("path", "in", "quad", "matte")}, **sw}
        tt = float(s.get("in", 0.0))
        if s.get("live"):
            tt += max(0.0, t - float(c.get("at", 0.0))) * float(s.get("speed", 1.0))
            tt = round(tt * 15) / 15
        st = Path(s["path"]).stat()
        return grab(s["path"], tt), f"{s['path']}|{st.st_size}|{tt:.3f}|{json.dumps(s.get('quad'))}", s

    def cut(self, c: dict, t: float, width: float) -> Patch:
        """A cut-out (or a flat rectified object, with "quad"), at the size it is shown."""
        img, key, s = self.source(c, t)
        k = (key, int(width), json.dumps({a: c.get(a) for a in ("mono", "tint", "outline", "contrast", "bright", "matte")}),
             bool(c.get("hot") and self.turned(t)), bool(self.turned(t) and not c.get("hot")))
        if k in self.store:
            return self.store[k]
        if s.get("quad"):  # four corners in the picture (0–1): the object laid flat
            h, w = img.shape[:2]
            q = np.float32([[x * w, y * h] for x, y in s["quad"]])
            ow = max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3]))
            oh = max(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1]))
            M = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [ow, 0], [ow, oh], [0, oh]]))
            img = cv2.warpPerspective(img, M, (int(ow), int(oh)), flags=cv2.INTER_CUBIC)
            r = int(min(ow, oh) * s.get("round", 0.01))
            a = np.zeros(img.shape[:2], np.uint8)
            cv2.rectangle(a, (r, 0), (a.shape[1] - r, a.shape[0]), 255, -1)
            cv2.rectangle(a, (0, r), (a.shape[1], a.shape[0] - r), 255, -1)
            for cx, cy in ((r, r), (a.shape[1] - r - 1, r), (r, a.shape[0] - r - 1), (a.shape[1] - r - 1, a.shape[0] - r - 1)):
                cv2.circle(a, (cx, cy), r, 255, -1, cv2.LINE_AA)
        elif img.shape[2] == 4:
            a, img = img[..., 3], img[..., :3]
        elif s.get("matte", True) is False:
            a = np.full(img.shape[:2], 255, np.uint8)
        else:
            a = matte(img, key, self.cache)
            if (a > 40).mean() < 0.004:  # nothing stands out: better the whole picture than an empty stage
                print(f"  ! scene {self.sh['i']}: nothing to cut out at {Path(c.get('path', '')).name} {c.get('in', 0):.2f} s; showing the whole picture. "
                      "Pick another moment, or use a photo layer", flush=True)
                a = np.full(img.shape[:2], 255, np.uint8)
        if s.get("keep"):  # only part of the picture (x0, y0, x1, y1, 0–1): one object of several
            x0, y0, x1, y1 = [int(v * n) for v, n in zip(s["keep"], (a.shape[1], a.shape[0]) * 2)]
            b = np.zeros_like(a)
            b[y0:y1, x0:x1] = a[y0:y1, x0:x1]
            a = b
        if not c.get("aligned"):  # cropped to the object, so x, y and w describe the object itself
            ys, xs = np.where(a > 40)
            if len(ys):
                x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
                img, a = img[y0:y1, x0:x1], a[y0:y1, x0:x1]
        kk = width * 1.15 / img.shape[1]
        img = cv2.resize(img, None, fx=kk, fy=kk, interpolation=cv2.INTER_AREA if kk < 1 else cv2.INTER_CUBIC)
        a = cv2.resize(a, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_LINEAR)
        if kk > 1.2:  # small footage blown up: put an edge back
            b = cv2.GaussianBlur(img, (0, 0), 1.6 * kk)
            img = cv2.addWeighted(img, 1.55, b, -0.55, 0)
        spec = {k_: c.get(k_) for k_ in ("mono", "tint", "contrast", "bright")}
        if c.get("hot") and self.turned(t):
            spec["tint"] = self.turn.get("color", "#E11B2C")
        elif self.turned(t) and self.turn.get("all", False):
            spec["mono"] = True
        img = look(img, spec)
        if not s.get("quad") and a.min() < 250:
            a = cv2.erode(a, np.ones((3, 3), np.uint8))  # the rim keeps the old background's colour
        if c.get("outline"):  # the sticker: a white edge cut by hand
            r = max(2, int(float(c["outline"] if not isinstance(c["outline"], bool) else 0.012) * self.W))
            p = r + 4
            a2 = cv2.copyMakeBorder(a, p, p, p, p, cv2.BORDER_CONSTANT, value=0)
            im2 = cv2.copyMakeBorder(img, p, p, p, p, cv2.BORDER_REPLICATE)
            ed = cv2.dilate(a2, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
            ed = np.clip((cv2.GaussianBlur(ed, (0, 0), r * 0.7).astype(np.float32) - 105) * 6, 0, 255)
            m = a2[..., None].astype(np.float32) / 255
            img = (im2 * m + rgb(c.get("outline_color", "#F6F3EC")) * (1 - m)).astype(np.uint8)
            a = np.maximum(ed, a2).astype(np.uint8)
        pt = Patch(np.dstack([img, a]), c.get("shadow", 0.55), 0.035)
        if len(self.store) > 60:
            self.store.pop(next(iter(self.store)))
        self.store[k] = pt
        return pt

    def turned(self, t: float) -> bool:
        return bool(self.turn) and t >= self.turn["at"] - 1e-6

    # ---- the camera
    def camera(self, t: float) -> tuple[float, float, float, float]:
        """(x, y, zoom, tilt°): where the camera looks, in frame widths and heights from the centre."""
        c, d = self.cam, self.dur
        u = ease_out(t / SETTLE, 4)
        x = y = r = 0.0
        z = 1.0
        ent = c["enter"]
        if ent == "swing":
            x, r, z = -0.55 * self.side * (1 - u), TILT * self.side * (1 - u), 1 + 0.16 * (1 - u)
        elif ent == "drop":  # starts high, tilted, and comes down to the subject
            v = smooth((t - 0.12) / 0.8) ** 0.8
            y, r, z = -0.95 * (1 - v), -12 * self.side * (1 - v), 1 + 0.12 * (1 - v)
        elif ent == "rise":
            y, r = 0.5 * (1 - u), -6 * self.side * (1 - u)
        elif ent == "zoom":
            z = 1 + 0.9 * (1 - u)
        k = {"push": 1.0, "pull": -1.0, "none": 0.0}.get(c["drift"], 1.0) * c.get("amount", 0.07)
        z *= 1 + k * (t / max(d, 1e-3)) + (0.07 if k < 0 else 0)
        x += 0.006 * math.sin(t * 1.7 + self.sh["i"])
        r += 0.5 * math.sin(t * 1.1 + 2 * self.sh["i"])
        for j in c.get("jump") or []:  # refocus on a detail: a fast push to (x, y)
            v = ease_out((t - j["at"]) / 0.4, 3)
            if v > 0:
                z += (z * j.get("zoom", 1.5) - z) * v
                x += (j.get("x", 0.5) - 0.5 - x) * v
                y += (j.get("y", 0.5) - 0.5 - y) * v
        if c["exit"] == "swing":
            e = ease_in((t - (d - LEAVE)) / LEAVE, 2.6)
            x, r = x + 0.62 * self.side * e, r - 15 * self.side * e
        elif c["exit"] == "fall":
            e = ease_in((t - (d - LEAVE)) / LEAVE, 2.6)
            y, r = y + 0.5 * e, r + 5 * e
        return x, y, z, r

    def place(self, cam, x: float, y: float, p: float, pw: float, ph: float, width: float, rot: float = 0.0,
              dx: float = 0.0, dy: float = 0.0, sc: float = 1.0) -> np.ndarray:
        """The matrix that puts a patch (pw × ph px, shown `width` px wide) at x, y of the stage under the camera."""
        cx, cy, z, r = cam
        zz = 1 + (z - 1) * p
        a = math.radians(r)
        px, py = ((x - 0.5) - cx * p) * self.W + dx, ((y - 0.5) - cy * p) * self.H + dy
        sx = self.W / 2 + zz * (px * math.cos(a) - py * math.sin(a))
        sy = self.H / 2 + zz * (px * math.sin(a) + py * math.cos(a))
        b, k = math.radians(r + rot), zz * sc * width / pw
        M = np.array([[k * math.cos(b), -k * math.sin(b), 0], [k * math.sin(b), k * math.cos(b), 0]])
        M[:, 2] = [sx - (M[0, 0] * pw / 2 + M[0, 1] * ph / 2), sy - (M[1, 0] * pw / 2 + M[1, 1] * ph / 2)]
        return M

    def put(self, img, pt: Patch, cam, c: dict, t: float, width: float, op: float = 1.0, sc: float = 1.0, dx: float = 0.0, dy: float = 0.0,
            rot: float = 0.0, x=None, y=None):
        p = c.get("p", 1.0)
        M = self.place(cam, c.get("x", 0.5) if x is None else x, c.get("y", 0.5) if y is None else y, p, pt.w, pt.h, width,
                       c.get("rot", 0.0) + rot, dx, dy, sc)
        if pt.sh is not None:
            k = math.hypot(M[0, 0], M[1, 0])
            S = M @ np.array([[4, 0, -pt.pad], [0, 4, -pt.pad], [0, 0, 1]], np.float64)
            S[0, 2] += pt.off[0] * pt.w * k
            S[1, 2] += pt.off[1] * pt.w * k
            paste(img, pt.sh, (8, 6, 4), S, op)
        paste(img, pt.im, None, M, op)
        return M

    @staticmethod
    def arrive(c: dict, t: float, W: int, H: int, default: str = "right") -> tuple[float, float, float, float, float]:
        """(dx, dy, rot, scale, opacity) of a layer on its way in and out."""
        q = t - c.get("at", 0.0)
        how = c.get("enter", default)
        if q < -1e-6:
            return 0, 0, 0, 1, 0.0
        d = c.get("enter_s", 0.55)
        e = ease_out(q / d, 4)
        out = (0.0, 0.0, 0.0, 1.0, 1.0)
        if how == "right":
            out = (0.95 * W * (1 - e), 0.05 * H * (1 - e), 18 * (1 - e), 1, 1)
        elif how == "left":
            out = (-0.95 * W * (1 - e), 0.05 * H * (1 - e), -18 * (1 - e), 1, 1)
        elif how == "top":
            out = (0, -0.9 * H * (1 - e), -9 * (1 - e), 1, 1)
        elif how == "bottom":
            out = (0, 0.8 * H * (1 - e), 7 * (1 - e), 1, 1)
        elif how == "pop":
            s = back_out(q / 0.3)
            out = (0, 0, -6 * (1 - ease_out(q / 0.3)), max(0.02, s), min(1, q / 0.06 + 0.3))
        elif how == "slam":  # from too big, down onto the paper
            e = ease_in(q / 0.16, 2) if q < 0.16 else 1.0
            out = (0, 0, 5 * (1 - e), 1 + 1.3 * (1 - e), min(1, q / 0.06 + 0.2))
        elif how == "fade":
            out = (0, 0, 0, 1, clamp(q / 0.25))
        if c.get("until") is not None and t > c["until"] - 0.25:
            v = ease_in((t - (c["until"] - 0.25)) / 0.25, 2)
            if t >= c["until"]:
                return 0, 0, 0, 1, 0.0
            if c.get("leave", "fade") == "fade":
                out = (*out[:4], out[4] * (1 - v))
            else:
                s = {"left": -1, "right": 1}.get(c["leave"], 0)
                out = (out[0] + s * W * v, out[1] + (0 if s else (1 if c["leave"] == "bottom" else -1) * H * v), out[2] + 10 * s * v, out[3], out[4])
        return out

    # ---- one picture
    def frame(self, t: float) -> np.ndarray:
        """t: seconds from the scene's start (the transitions may ask a little before or after it)."""
        n = math.floor(t * self.fps / STEP + 1e-6)
        if self.last and self.last[0] == n:
            return self.last[1]
        img = self._draw(n * STEP / self.fps, n)
        self.last = (n, img)
        return img

    def _draw(self, t: float, n: int) -> np.ndarray:
        W, H = self.W, self.H
        cam, before = self.camera(t), self.camera(t - STEP / self.fps)
        img = self._bg(t, cam)
        on_turn = self.turned(t)
        if on_turn and (self.bg.get("path") or self.bg.get("im") is not None) and self.turn.get("bg", True):
            g = (img.astype(np.float32) @ np.array([.299, .587, .114], np.float32))[..., None]
            img = np.repeat(np.clip((g - 128) * 1.15 + 118, 0, 255), 3, 2).astype(np.uint8)
        for c in self.layers:
            if t < c.get("at", 0.0) - (0.01 if c["kind"] != "cutout" else 0) or (c.get("until") is not None and t >= c["until"]):
                continue
            getattr(self, "_" + c["kind"])(img, c, t, cam)
        # the camera's own blur, from how far the picture moved since the last one
        vx = (cam[0] - before[0]) * W * 0.55
        vy = (cam[1] - before[1]) * H * 0.55
        img = smear(img, vx, vy)
        rack = 0.0
        for j in self.cam.get("jump") or []:
            q = t - j["at"]
            if -0.14 <= q < 0.3:
                rack = max(rack, 0.007 * W * (1 - abs(q - 0.02) / 0.28))
        if on_turn:
            q = t - self.turn["at"]
            rack = max(rack, 0.011 * W * (1 - q / 0.22)) if q < 0.22 else rack
        img = soft(img, rack)
        if on_turn:
            q = t - self.turn["at"]
            a = max(0.0, 0.62 * (1 - q / 0.16))
            if a > 0.01:
                img = cv2.addWeighted(img, 1 - a, np.full_like(img, 255), a, 0)
        return self._print(img, n, t)

    def _print(self, img: np.ndarray, n: int, t: float) -> np.ndarray:
        """Everything lands on the same paper: creases, a hair of misregistered ink, and the negative frames."""
        W, H = self.W, self.H
        if self.finish_tex is None:
            tex = cv2.imread(str(ASSETS / "plain.jpg"), 0)
            tex = cv2.resize(tex, (int(W * 1.3), int(H * 1.3)), interpolation=cv2.INTER_AREA).astype(np.float32)
            self.finish_tex = np.clip(1 + (tex / tex.mean() - 1) * self.sh.get("print", 0.55), 0.6, 1.25)
        r = seeded("print", n // 3)
        oy, ox = int(r.integers(0, int(H * 0.28))), int(r.integers(0, int(W * 0.28)))
        tx_ = self.finish_tex[oy:oy + H, ox:ox + W]
        if r.random() < 0.5:
            tx_ = tx_[:, ::-1]
        out = np.clip(img.astype(np.float32) * tx_[..., None], 0, 255).astype(np.uint8)
        s = max(1, int(round(W / 720)))
        out[:, s:, 0] = out[:, :-s, 0].copy()
        for at in self.neg:
            k = int(round((t - at) * self.fps / STEP))
            if k in (0, 1, 2):
                lum = float(out[::16, ::16].mean())
                if k == 2 or (k == 1 and lum > 110):
                    out = 255 - out
                elif lum > 110:  # a light picture: cyan, as if the red plate were missing
                    g = out.astype(np.float32).mean(2)
                    out = np.dstack([g * 0.12, np.clip(g * 1.05, 0, 255), np.clip(g, 0, 255)]).astype(np.uint8)
                    out[g < 90] = (200, 24, 24)
                else:  # a dark one: red ink on pink paper
                    g = 255 - out.astype(np.float32).mean(2)
                    out = np.dstack([np.clip(225 + g * 0.1, 0, 255), np.clip((g - 90) * 1.35, 0, 235), np.clip((g - 90) * 1.35, 0, 232)]).astype(np.uint8)
        return out

    def _bg(self, t: float, cam) -> np.ndarray:
        W, H, b = self.W, self.H, self.bg
        if "map" in b:
            return self._mapbg(t, cam)
        if "path" in b:  # a clip or a picture as the stage, covering the frame with room for the camera
            src, key, _ = self.source({**b, "at": 0.0}, t)
            k = ("bg", key)
            if k not in self.store:
                im = look(src, b)
                sc = max(W * 1.16 / im.shape[1], H * 1.16 / im.shape[0]) * float(b.get("zoom", 1.0))
                im = cv2.resize(im, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA if sc < 1 else cv2.INTER_CUBIC)
                if sc > 1.3:
                    im = cv2.addWeighted(im, 1.45, cv2.GaussianBlur(im, (0, 0), 1.3 * sc), -0.45, 0)
                if b.get("dim"):
                    im = (im * (1 - float(b["dim"]))).astype(np.uint8)
                if b.get("blur"):
                    im = soft(im, float(b["blur"]) * W)
                self.store = {q: v for q, v in self.store.items() if q[0] != "bg"}
                self.store[k] = im
            im = self.store[k]
            x, y, p = 1 - b.get("x", 0.5), 1 - b.get("y", 0.5), 1.0
            x = 0.5 + (x - 0.5) * (im.shape[1] - W) / W
            y = 0.5 + (y - 0.5) * (im.shape[0] - H) / H
        else:
            im, x, y, p = b["im"], 0.5, 0.5, b["p"]
        M = self.place(cam, x, y, p, im.shape[1], im.shape[0], im.shape[1])
        return cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)

    # ---- layers
    def _cutout(self, img, c, t, cam):
        W, H = self.W, self.H
        w = c.get("w", 0.6) * W
        if c.get("aligned"):  # lies exactly on the backdrop it was cut from
            b = self.bg
            src, _, _ = self.source(c, t)
            w = src.shape[1] * max(W * 1.16 / src.shape[1], H * 1.16 / src.shape[0]) * float(b.get("zoom", 1.0))
            hh = w * src.shape[0] / src.shape[1]
            c = {**c, "x": 0.5 + (0.5 - b.get("x", 0.5)) * (w - W) / W, "y": 0.5 + (0.5 - b.get("y", 0.5)) * (hh - H) / H, "enter": c.get("enter", "none"),
                 "shadow": c.get("shadow", 0)}
        dx, dy, rot, sc, op = self.arrive(c, t, W, H, "bottom")
        if op <= 0:
            return
        pt = self.cut(c, t, w)
        q = t - c.get("at", 0.0)
        for sw in c.get("swap") or []:  # the hit: shaken and smeared for four pictures
            k = (t - sw["at"]) * 15
            if -2.01 <= k < 4:
                r = seeded("hit", self.sh["i"], round(k))
                amp = 0.03 * W * (1 - abs(k) / 5)
                dx, dy, rot = dx + r.uniform(-1, 1) * amp, dy + r.uniform(-1, 1) * amp, rot + r.uniform(-3.5, 3.5) * (1 - abs(k) / 5)
                pt = Patch(smear(pt.im, r.uniform(0.5, 1) * 0.07 * w * (1 - abs(k) / 5), 0.02 * w), 0.4)
        if c.get("rings"):
            self._rings(img, pt, c, t, cam, w, dx, dy, rot, sc)
        if c.get("halo"):
            hl = c["halo"] if isinstance(c["halo"], dict) else {"color": c["halo"]}
            cw, ch = w / W, w * pt.h / pt.w / H  # a disc a little wider than the cut-out, behind its upper part: the head
            up = -0.5 * ch + min(0.34 * ch, 0.45 * cw * W / H)
            r = int(hl.get("r", 0.56 * cw) * W * (0.9 + 0.1 * math.sin(t * 9)) * ease_out(q / 0.4))
            if r > 3:
                pad = 4 + int(r * 0.16)  # room for the soft edge
                d = np.zeros((2 * (r + pad) + 1, 2 * (r + pad) + 1), np.uint8)
                cv2.circle(d, (r + pad, r + pad), r, 255, -1, cv2.LINE_AA)
                d = cv2.GaussianBlur(d, (0, 0), max(1, r * 0.05))
                M = self.place(cam, c.get("x", 0.5) + hl.get("dx", 0), c.get("y", 0.5) + hl.get("dy", up), c.get("p", 1.0), d.shape[1], d.shape[0], d.shape[1],
                               0, dx, dy)
                paste(img, d, rgb(hl.get("color", "#FF4D5E")), M, hl.get("opacity", 0.85) * op)
        if c.get("float"):
            dy += 0.006 * H * math.sin(t * 2.2 + c["_i"])
            rot += 1.2 * math.sin(t * 1.6 + c["_i"])
        self.put(img, pt, cam, c, t, w, op, sc, dx, dy, rot)

    def _rings(self, img, pt, c, t, cam, w, dx, dy, rot, sc):
        """Stripes that follow the cut-out's own outline and keep growing out of it, to the edges of the frame."""
        rg = c["rings"] if isinstance(c["rings"], dict) else {"colors": c["rings"] if isinstance(c["rings"], list) else ["#E3A01F", "#FFFFFF"]}
        W, H = self.W, self.H
        k = 3
        m = np.zeros((H // k, W // k, 3), np.uint8)
        M = self.place(cam, c.get("x", 0.5), c.get("y", 0.5), c.get("p", 1.0), pt.w, pt.h, w, c.get("rot", 0) + rot, dx, dy, sc) / k
        paste(m, pt.im[..., 3], (255, 255, 255), M)
        a = cv2.GaussianBlur(m[..., 0], (0, 0), 0.008 * W / k * 3) > 110
        d = cv2.distanceTransform((~a).astype(np.uint8), cv2.DIST_L2, 5)
        d = cv2.GaussianBlur(d, (0, 0), 0.006 * W) * k / W
        q = t - c.get("at", 0.0) - rg.get("after", 0.1)
        if q <= 0:
            return
        reach = 0.08 + 1.6 * ease_out(q / 0.7, 2)
        st = rg.get("step", 0.062) * (1 + 0.9 * d)  # wider as they go out
        ph = d / st - q * rg.get("speed", 0.9)
        cols = [rgb(x) for x in rg.get("colors", ["#E3A01F", "#FFFFFF"])]
        fr = ph % len(cols)
        k0 = np.floor(fr).astype(int) % len(cols)
        tb = np.array(cols, np.float32)
        mixw = np.clip((fr - np.floor(fr) - 0.95) / 0.05, 0, 1)[..., None]  # a hair of soft edge into the next stripe
        out = tb[k0] * (1 - mixw) + tb[(k0 + 1) % len(cols)] * mixw
        al = np.clip((reach - d) / 0.01, 0, 1)
        out = cv2.resize(out, (W, H), interpolation=cv2.INTER_LINEAR)
        al = cv2.resize(al.astype(np.float32), (W, H))[..., None]
        shade = 1 - 0.28 * np.exp(-cv2.resize(d, (W, H)) / 0.035)[..., None]
        img[:] = (img * (1 - al) + np.clip(out * shade, 0, 255) * al).astype(np.uint8)

    def _photo(self, img, c, t, cam):
        dx, dy, rot, sc, op = self.arrive(c, t, self.W, self.H, "right")
        if op <= 0:
            return
        w = c.get("w", 0.6) * self.W
        src, key, _ = self.source(c, t)
        k = ("photo", key, int(w), bool(self.turned(t)))
        if k not in self.store:
            asp = c.get("aspect") or src.shape[0] / src.shape[1]
            pw, ph = int(w * 1.1), int(w * 1.1 * asp)
            s = max(pw / src.shape[1], ph / src.shape[0])
            im = cv2.resize(src[..., :3], None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
            x0, y0 = int((im.shape[1] - pw) * c.get("fx", 0.5)), int((im.shape[0] - ph) * c.get("fy", 0.5))
            im = look(im[y0:y0 + ph, x0:x0 + pw], {**c, "mono": c.get("mono") or (self.turned(t) and not c.get("hot"))})
            b = int(c.get("border", 0.035) * pw)
            foot = int(c.get("foot", 1.0) * b)
            card = np.empty((im.shape[0] + b + foot, pw + 2 * b, 3), np.float32)
            g = cv2.resize(cv2.imread(str(ASSETS / "plain.jpg"), 0), (card.shape[1], card.shape[0])).astype(np.float32)
            card[:] = (rgb(c.get("paper", "#F7F4EC")) * np.clip(g / g.mean(), 0.9, 1.06)[..., None]).clip(0, 255)
            card[b:b + im.shape[0], b:b + pw] = im
            if c.get("caption"):
                pi = Image.fromarray(card.astype(np.uint8))
                f = fnt(face(c.get("face", "elite")), int(foot * c.get("caption_size", 0.56)))
                ImageDraw.Draw(pi).text((card.shape[1] / 2, b + im.shape[0] + foot / 2), c["caption"], font=f, fill=(34, 30, 28), anchor="mm")
                card = np.asarray(pi)
            rgba = np.dstack([card.astype(np.uint8), np.full(card.shape[:2], 255, np.uint8)])
            if c.get("tape"):
                rgba = tape_on(rgba, c["_i"])
            self.store = {q: v for q, v in self.store.items() if not (q[0] == "photo" and c.get("live") and q[1].split("|")[0] == key.split("|")[0])}
            self.store[k] = Patch(rgba, c.get("shadow", 0.5), 0.03)
        self.put(img, self.store[k], cam, c, t, w * (1 + 2 * c.get("border", 0.035)), op, sc, dx, dy, rot)

    def _title(self, img, c, t, cam):
        k = ("title", c["_i"])
        if k not in self.store:
            self.store[k] = Lockup(c, self.W, self.H, self.sh["i"] * 31 + c["_i"])
        L: Lockup = self.store[k]
        q = t - c.get("at", 0.0)
        if q < 0:
            return
        fin = ("titlep", c["_i"])
        if fin in self.store and L.done is not None:
            pt = self.store[fin]
        else:
            pt = Patch(L.draw(q), c.get("shadow", 0.5), 0.016, (0.004, 0.012))
            if L.done is not None:
                self.store[fin] = pt
        if c.get("glow"):
            g = cv2.resize(pt.im[..., 3], (pt.w // 4, pt.h // 4))
            g = cv2.copyMakeBorder(g, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=0)
            g = cv2.GaussianBlur(g, (0, 0), 0.012 * self.W)
            M = self.place(cam, c.get("x", 0.5), c.get("y", 0.25), c.get("p", 1.08), g.shape[1] * 4, g.shape[0] * 4, g.shape[1] * 4, c.get("rot", 0))
            M = M @ np.array([[4, 0, 0], [0, 4, 0], [0, 0, 1]], np.float64)
            paste(img, np.clip(g * 1.6, 0, 255).astype(np.uint8), rgb(c["glow"]), M, 0.8)
        fade = self.arrive({**c, "enter": "none"}, t, self.W, self.H)
        pulse = 1 + 0.02 * q / max(0.5, self.dur)
        self.put(img, pt, cam, {"p": 1.08, "y": 0.25, **c, "rot": c.get("rot", 0)}, t, pt.w, fade[4], pulse, fade[0], fade[1])

    def _mark(self, img, c, t, cam):
        k = ("mark", c["_i"])
        if k not in self.store:
            self.store[k] = mark_path(c, self.W, self.H)
        pts = self.store[k]
        u = (t - c.get("at", 0.0)) / c.get("dur", 0.45)
        if u <= 0:
            return
        fade = self.arrive({**c, "enter": "none"}, t, self.W, self.H)[4]
        good = ~np.isnan(pts[:, 0])
        seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
        seg = np.where(np.isnan(seg), 0, seg)
        cum = np.concatenate([[0], np.cumsum(seg)])
        upto = cum[-1] * smooth(u)
        M = self.place(cam, 0.5, 0.5, c.get("p", 1.0), self.W, self.H, self.W)
        q = (M[:, :2] @ np.nan_to_num(pts).T + M[:, 2:]).T
        m = np.zeros(img.shape[:2], np.uint8)
        th = c.get("width", 0.009) * self.W
        r = seeded("pen", c["_i"])
        wv = 1 + 0.28 * np.interp(np.arange(len(pts)), np.linspace(0, len(pts), 14), r.normal(size=14))
        for i in range(len(pts) - 1):
            if cum[i] >= upto or not good[i] or not good[i + 1]:
                continue
            f = min(1.0, (upto - cum[i]) / max(seg[i], 1e-6))
            b = q[i] + (q[i + 1] - q[i]) * f
            cv2.line(m, tuple(int(v * 8) for v in q[i]), tuple(int(v * 8) for v in b), 255, max(1, int(round(th * wv[i]))), cv2.LINE_AA, 3)
        a = m.astype(np.float32)[..., None] / 255 * c.get("opacity", 0.94) * fade
        ys, xs = np.where(m > 0)
        if len(ys):
            y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            roi = img[y0:y1, x0:x1]
            aa = a[y0:y1, x0:x1]
            col = rgb(c.get("color", "#D3182B"))
            new = roi * col / 255 if c.get("marker") else col  # a highlighter lets the print through
            roi[:] = (roi * (1 - aa) + new * aa).astype(np.uint8)

    def _tag(self, img, c, t, cam):
        """A label: a block of flat colour for four frames, then the words in it; a thin line can tie it to a thing."""
        q = t - c.get("at", 0.0)
        if q < 0:
            return
        W, H = self.W, self.H
        x, y = c.get("x", 0.5), c.get("y", 0.5)
        if c.get("to"):
            a = self.place(cam, x, y, c.get("p", 1.1), 2, 2, 2)[:, 2]
            b = self.place(cam, *c["to"], c.get("p", 1.0), 2, 2, 2)[:, 2]
            e = a + (b - a) * ease_out(q / 0.25, 3)
            cv2.line(img, tuple(int(v) for v in a), tuple(int(v) for v in e), tuple(int(v) for v in rgb(c.get("line", "#FFFFFF"))), max(2, W // 360), cv2.LINE_AA)
            cv2.circle(img, tuple(int(v) for v in e), max(3, W // 150), tuple(int(v) for v in rgb(c.get("line", "#FFFFFF"))), -1, cv2.LINE_AA)
        k = ("tag", c["_i"], q >= 0.13)
        if k not in self.store:
            f = fnt(face(c.get("face", "sans")), int(c.get("size", 0.026) * H))
            w = f.getlength(c["words"])
            asc, desc = f.getmetrics()
            pw, ph = int(w + asc * 0.9), int((asc + desc) * 1.12)
            bd = max(2, int(ph * 0.05)) if c.get("edge") else 0
            im = Image.new("RGBA", (pw + 2 * bd, ph + 2 * bd), tx.hex_rgb(c.get("edge", "#FFFFFF")) + (255,))
            dr = ImageDraw.Draw(im)
            dr.rectangle([bd, bd, pw + bd - 1, ph + bd - 1], fill=tx.hex_rgb(c.get("fill", "#FFE14A")) + (255,))
            if q >= 0.13:
                dr.text((bd + pw / 2, bd + ph / 2), c["words"], font=f, fill=tx.hex_rgb(c.get("color", "#141414")) + (255,), anchor="mm")
            self.store[k] = Patch(np.asarray(im), 0.4, 0.05)
        pt = self.store[k]
        op = self.arrive({**c, "enter": "none"}, t, W, H)[4]
        u = ease_out(q / 0.14, 3)
        self.put(img, pt, cam, {"p": 1.1, **c}, t, pt.w, op, 0.35 + 0.65 * u, rot=5 * (1 - u))

    def _calendar(self, img, c, t, cam):
        """A wall calendar: last page torn off, the year of the story under it."""
        W, H = self.W, self.H
        w = c.get("w", 0.62) * W
        dx, dy, rot, sc, op = self.arrive(c, t, W, H, "none")
        if op <= 0:
            return
        ink = c.get("ink", "#0F2238")

        def page(word, board):
            pw = int(w)
            ph = int(w * 1.38)
            im = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
            d = ImageDraw.Draw(im)
            b = pw // 30
            if board:
                d.rounded_rectangle([0, 0, pw - 1, ph - 1], b, fill=tx.hex_rgb(ink) + (255,))
                d.rounded_rectangle([b, b, pw - b, int(ph * 0.235)], b // 2, outline=(244, 238, 222, 255), width=max(2, b // 4))
                f = fnt("playfair-black", 100)
                f = fnt("playfair-black", int(100 * min((pw - 5 * b) / f.getlength(c.get("head", "THE YEAR IS")), ph * 0.125 / 100)))
                d.text((pw / 2, ph * 0.122), c.get("head", "THE YEAR IS"), font=f, fill=(244, 238, 222, 255), anchor="mm")
                d.ellipse([pw / 2 - b * .4, b * .1, pw / 2 + b * .4, b * .9], fill=(190, 120, 90, 255))
            top = int(ph * 0.27)
            d.rectangle([b * 1.6, top, pw - b * 1.6, ph - b * 1.6], fill=(246, 241, 229, 255))
            f = fnt("playfair-black", 200)
            bb = f.getbbox(word)
            k_ = min((pw - 7 * b) / (bb[2] - bb[0]), ph * 0.42 / (bb[3] - bb[1]))
            f = fnt("playfair-black", int(200 * k_))
            d.text((pw / 2, top + (ph - top) * 0.47), word, font=f, fill=tx.hex_rgb(ink) + (255,), anchor="mm")
            for xx in (b * 3, pw - b * 3):
                d.ellipse([xx - b * .35, top + b * .6, xx + b * .35, top + b * 1.3], fill=(90, 90, 96, 255))
            a = np.asarray(im).copy()
            return a if board else np.concatenate([np.zeros((top, pw, 4), np.uint8), a[top:]], 0)

        for name, word, board in (("calb", c["to"], True), ("calp", c.get("from"), False)):
            if (name, c["_i"]) not in self.store and word:
                self.store[(name, c["_i"])] = Patch(page(str(word), board), 0.5, 0.03)
        self.put(img, self.store[("calb", c["_i"])], cam, c, t, w, op, sc, dx, dy, rot)
        q = t - c.get("at", 0.0) - c.get("tear", 0.15)
        if c.get("from"):
            e = ease_in(q / 0.45, 1.8)
            if q < 0.45:
                self.put(img, self.store[("calp", c["_i"])], cam, c, t, w, op, sc, dx - 0.05 * W * e, dy + 0.75 * H * e, rot - 16 * e)

    def _news(self, img, c, t, cam):
        """A front page: masthead, your headline, a picture, columns of print; the marker runs over the words you name."""
        W, H = self.W, self.H
        w = c.get("w", 0.86) * W
        k = ("news", c["_i"])
        if k not in self.store:
            src = None
            if c.get("path"):
                src = self.source(c, t)[0]
                if src.shape[2] == 4:  # a cut-out sits on grey, not on black
                    a = src[..., 3:].astype(np.float32) / 255
                    ys, xs = np.where(src[..., 3] > 40)
                    src = (src[..., :3] * a + 176 * (1 - a)).astype(np.uint8)
                    m = int(0.06 * src.shape[1])
                    src = src[max(0, ys.min() - m):ys.max() + m, max(0, xs.min() - m):xs.max() + m]
                src = look(src, {"mono": True, "contrast": 1.25, "bright": c.get("bright", 1.0)})
            page, rects = newspaper(c, int(w * 1.15), src)
            self.store[k] = (Patch(page, 0.6, 0.03), rects)
        pt, rects = self.store[k]
        dx, dy, rot, sc, op = self.arrive(c, t, W, H, "top")
        if op <= 0:
            return
        if c.get("stack", True):  # an older page under it
            self.put(img, pt, cam, {**c, "rot": c.get("rot", 0) - 5}, t, w, op, sc * 0.985, dx - 0.01 * W, dy, rot * 0.6)
        M = self.put(img, pt, cam, c, t, w, op, sc, dx, dy, rot)
        hl = c.get("mark_at", 0.7)
        q = t - c.get("at", 0.0) - hl
        if q > 0 and rects:
            tot = sum(r[2] for r in rects)
            upto = tot * smooth(q / max(0.25, c.get("mark_s", 0.22 * len(rects))))
            lay = np.zeros((pt.h, pt.w), np.uint8)
            run = 0.0
            for x, y, rw, rh in rects:
                f = clamp((upto - run) / rw)
                if f > 0:
                    lay[int(y - rh * .06):int(y + rh * 1.02), int(x - rh * .12):int(x - rh * .12 + (rw + rh * .24) * f)] = 255
                run += rw
            m = cv2.warpAffine(lay, M, (W, H), flags=cv2.INTER_LINEAR).astype(np.float32)[..., None] / 255
            if c.get("redact"):
                img[:] = (img * (1 - m) + rgb(c.get("marker", "#C4122A")) * m).astype(np.uint8)
            else:
                img[:] = (img * (1 - m) + img * (rgb(c.get("marker", "#FFEA17")) / 255) * m).astype(np.uint8)

    def _scatter(self, img, c, t, cam):
        """One sentence, its words hung at different depths, each arriving as it is said."""
        W, H = self.W, self.H
        ws = c["words"].split()
        n = len(ws)
        k = ("scatter", c["_i"])
        if k not in self.store:
            r = seeded("scatter", c["words"], c.get("seed", 1))
            per = 2 if n > 3 else 1
            rows = math.ceil(n / per)
            out = []
            for row in range(rows):  # read left to right, line by line, each line pushed to the other side
                made = []
                for wd in ws[row * per:(row + 1) * per]:
                    key_ = wd.startswith("*")
                    wd = wd.strip("*")
                    f = fnt(face(c.get("face", "serif")), int(c.get("size", 0.045) * H * (1.5 if key_ else r.uniform(0.9, 1.1))))
                    while f.getlength(wd) > 0.56 * W:
                        f = fnt(face(c.get("face", "serif")), int(f.size * 0.94))
                    col = c.get("accent", "#E11B2C") if key_ else c.get("color", "#FFFFFF")
                    p = int(f.size * 0.5)
                    im = Image.new("RGBA", (int(f.getlength(wd) + 2 * p), int(f.size * 1.5 + 2 * p)), tx.hex_rgb(col) + (0,))
                    ImageDraw.Draw(im).text((p, p), wd, font=f, fill=tx.hex_rgb(col) + (255,))
                    made.append((np.asarray(im), f.getlength(wd) / W, float(r.uniform(0.85, 1.25)), float(r.uniform(-8, 8))))
                gap = 0.045
                tot = sum(m[1] for m in made) + gap * (len(made) - 1)
                room_ = max(0.0, 0.92 - tot)
                x = 0.04 + room_ * ((0.22 if row % 2 == 0 else 0.78) if per == 2 else 0.5 + 0.3 * (-1) ** row)
                y = c.get("y", 0.5) + ((row + 0.5) / rows - 0.5) * c.get("h", 0.52)
                for j, (im, ww, p_, rot) in enumerate(made):
                    out.append((im, x + ww / 2, y + (0.022 if j % 2 else -0.022), p_, rot))
                    x += ww + gap
            self.store[k] = out
        times = c.get("times") or [c.get("at", 0.0) + j * c.get("every", 0.3) for j in range(n)]
        for (im, x, y, p, rot), ta in zip(self.store[k], times):
            q = t - ta
            if q < 0:
                continue
            e = ease_out(q / 0.4, 3)
            a = im
            if e < 0.97:
                al = cv2.GaussianBlur(im[..., 3], (0, 0), max(0.5, 0.014 * W * (1 - e)))
                a = np.dstack([im[..., :3], al])
            pt = Patch(a, 0.55, 0.05, (0.01, 0.10))
            self.put(img, pt, cam, {"x": x, "y": y, "p": p, "rot": rot * (1 - 0.5 * clamp(q / 2))}, t, im.shape[1], clamp(q / 0.12 + 0.2), 1 + 0.35 * (1 - e),
                     dy=0.02 * H * (1 - e))

    def _flip(self, img, c, t, cam):
        """One word at a time, the whole room changing colour with each."""
        W, H = self.W, self.H
        ws = [w for w in c["words"].split()]
        times = c.get("times") or [c.get("at", 0.0) + j * c.get("every", 0.3) for j in range(len(ws))]
        j = sum(1 for x in times if t >= x - 1e-6) - 1
        if j < 0:
            return
        bgs = c.get("bgs", ["board", "yellow"])
        name = bgs[j % len(bgs)]
        kb = ("flipbg", name)
        if kb not in self.store:
            self.store[kb] = self._backdrop(name)["im"]
        im = self.store[kb]
        M = self.place(cam, 0.5, 0.5, 0.82, im.shape[1], im.shape[0], im.shape[1])
        img[:] = cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
        light = im[::40, ::40].mean() > 110
        wd = ws[j].strip("*")
        cols = c.get("colors", ["#FFE62B", "#121212"])
        col = cols[1] if light else cols[0]
        k = ("flip", c["_i"], j)
        if k not in self.store:
            f = fnt(face(c.get("face", "serif")), 300)
            px = int(300 * min(c.get("w", 0.66) * W / f.getlength(wd), c.get("size", 0.1) * H / 300))
            f = fnt(face(c.get("face", "serif")), px)
            p = int(px * 0.5)
            a = Image.new("RGBA", (int(f.getlength(wd) + 2 * p), int(px * 1.5 + 2 * p)), tx.hex_rgb(col) + (0,))
            ImageDraw.Draw(a).text((p, p), wd, font=f, fill=tx.hex_rgb(col) + (255,))
            self.store[k] = np.asarray(a)
        a = self.store[k]
        q = t - times[j]
        e = ease_out(q / 0.16, 2)
        if e < 1:
            a = np.dstack([a[..., :3], smear(a[..., 3], 0, 0.06 * H * (1 - e))])
        self.put(img, Patch(a, 0.35, 0.05, (0.004, 0.06)), cam, {"x": 0.5, "y": c.get("y", 0.5)}, t, a.shape[1], 1, 1 + 0.03 * q, dy=-0.02 * H * (1 - e))

    def _count(self, img, c, t, cam):
        """A number running up; with a picture, that many copies of the thing pop in under it."""
        W, H = self.W, self.H
        q = t - c.get("at", 0.0)
        a, b = float(c.get("from", 0)), float(c["to"])
        u = ease_out(q / c.get("dur", 1.1), 3)
        v = a + (b - a) * u
        if c.get("path"):
            n = int(c.get("copies", b))
            cols = c.get("cols") or max(1, int(math.ceil(math.sqrt(n * 0.62))))
            rows = math.ceil(n / cols)
            gw = c.get("grid_w", 0.84)
            cw = gw / cols
            pt = self.cut({**c, "shadow": 0.4}, t, cw * W * 0.84)
            chh = cw * W * 0.84 * pt.h / pt.w * 1.14 / H
            show = n * u
            for i in range(n):
                s = clamp((show - i) * 1.2)
                if s <= 0:
                    break
                x = 0.5 + ((i % cols) - (cols - 1) / 2) * cw
                y = c.get("grid_y", 0.62) + ((i // cols) - (rows - 1) / 2) * chh
                self.put(img, pt, cam, {"x": x, "y": y, "p": 1.0}, t, cw * W * 0.84, s, 0.5 + 0.5 * back_out(s), rot=(1 - s) * 12)
        if c.get("number") is False:
            return
        word = f"{c.get('prefix', '')}{v:,.{int(c.get('decimals', 0))}f}{c.get('suffix', '')}"
        f = fnt(face(c.get("face", "slab")), 300)
        full = f"{c.get('prefix', '')}{b:,.{int(c.get('decimals', 0))}f}{c.get('suffix', '')}"
        px = int(300 * min(c.get("w", 0.6) * W / f.getlength(full), c.get("size", 0.12) * H / 300))
        f = fnt(face(c.get("face", "slab")), px)
        im = Image.new("RGBA", (int(f.getlength(full) + px), int(px * 1.6)), tx.hex_rgb(c.get("color", "#E11B2C")) + (0,))
        ImageDraw.Draw(im).text((im.width / 2, im.height / 2), word, font=f, fill=tx.hex_rgb(c.get("color", "#E11B2C")) + (255,), anchor="mm")
        self.put(img, Patch(np.asarray(im), 0.45, 0.03, (0.004, 0.02)), cam, {"x": c.get("x", 0.5), "y": c.get("y", 0.2), "p": 1.08}, t, im.width, clamp(q / 0.1 + 0.2))
        for txt, oy in ((c.get("over"), -0.62), (c.get("under"), 0.62)):
            if txt:
                f2 = fnt(face(c.get("small_face", "sans")), int(px * 0.28))
                i2 = Image.new("RGBA", (int(f2.getlength(txt) + f2.size), int(f2.size * 1.6)), tx.hex_rgb(c.get("small", "#FFFFFF")) + (0,))
                ImageDraw.Draw(i2).text((i2.width / 2, i2.height / 2), txt, font=f2, fill=tx.hex_rgb(c.get("small", "#FFFFFF")) + (255,), anchor="mm")
                self.put(img, Patch(np.asarray(i2), 0.35, 0.03), cam, {"x": c.get("x", 0.5), "y": c.get("y", 0.2) + oy * px / H, "p": 1.08}, t, i2.width, clamp((q - 0.1) / 0.2))

    def _bars(self, img, c, t, cam):
        """Two to five cut-paper bars growing, each with its flag."""
        W, H = self.W, self.H
        vals = c["values"]
        top = max(v[1] for v in vals)
        base = c.get("base", 0.78)
        n = len(vals)
        bw = c.get("bar_w", min(0.17, 0.62 / n))
        q = t - c.get("at", 0.0)
        for i, v in enumerate(vals):
            u = ease_out((q - 0.12 * i) / c.get("dur", 1.2), 3)
            if u <= 0:
                continue
            h = max(0.004, c.get("h", 0.46) * v[1] / top * u)
            k = ("bar", c["_i"], i)
            if k not in self.store:
                g = cv2.resize(cv2.imread(str(ASSETS / "plain.jpg"), 0), (int(bw * W), int(c.get("h", 0.46) * H))).astype(np.float32)
                col = rgb(v[2] if len(v) > 2 else ["#1F57D6", "#D3182B", "#E9B92B", "#1A8F5A"][i % 4])
                grad = np.linspace(1.12, 0.72, g.shape[0], dtype=np.float32)[:, None, None]
                im = np.clip(col * (g / g.mean())[..., None] ** 1.6 * grad, 0, 255).astype(np.uint8)
                self.store[k] = im
            im = self.store[k]
            vis = im[:max(2, int(im.shape[0] * h / c.get("h", 0.46)))]
            x = 0.5 + (i - (n - 1) / 2) * bw * c.get("gap", 1.45)
            pt = Patch(np.dstack([vis, np.full(vis.shape[:2], 255, np.uint8)]), 0.4, 0.03)
            self.put(img, pt, cam, {"x": x, "y": base - h / 2, "p": 1.0}, t, bw * W)
            fill = v[2] if len(v) > 2 else ["#1F57D6", "#D3182B", "#E9B92B", "#1A8F5A"][i % 4]
            name = f"{v[0]} {v[1]:g}{c['unit']}" if "unit" in c else v[0]
            self._tag(img, {"_i": 1000 * (c["_i"] + 1) + i, "words": name, "x": x, "y": base - h - 0.024, "fill": fill,
                            "color": "#141414" if float(rgb(fill) @ np.float32([0.3, 0.59, 0.11])) > 140 else "#FFFFFF", "edge": "#FFFFFF",
                            "size": 0.02, "at": c.get("at", 0.0) + 0.12 * i, "p": 1.0}, t, cam)

    # ---- the map
    def _mapbg(self, t, cam):
        b = self.bg["map"]
        k = ("mapbg",)
        if k not in self.store:
            self.store[k] = world_map(b, self.W, self.H)
        im, proj = self.store[k]
        M = self.place(cam, 0.5, 0.5, 1.0, im.shape[1], im.shape[0], im.shape[1] / 1.4)
        out = cv2.warpAffine(im, M, (self.W, self.H), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)
        self.store[("mapM",)] = (M, proj)
        return out

    def _pin(self, img, c, t, cam):
        """On a map backdrop: one place, a dot with a pulse and its name: {"place": ["Karachi", 67.0, 24.9]}."""
        if ("mapM",) not in self.store or t < c.get("at", 0.0):
            return
        M, proj = self.store[("mapM",)]
        nm, lon, lat = c["place"]
        x, y = M[:, :2] @ np.array(proj(lon, lat)) + M[:, 2]
        q = t - c.get("at", 0.0)
        r = max(6, int(self.W / 62 * (1 + 0.5 * max(0.0, 1 - q / 0.25))))
        col = tuple(int(v) for v in rgb(c.get("color", "#E11B2C")))
        for ph in (0.0, 0.5):
            pul = (q * 0.9 + ph) % 1.0
            cv2.circle(img, (int(x), int(y)), int(r * (1.3 + 4.5 * pul)), col, max(1, int(5 * (1 - pul) * self.W / 1080) + 1), cv2.LINE_AA)
        cv2.circle(img, (int(x), int(y)), r, col, -1, cv2.LINE_AA)
        cv2.circle(img, (int(x), int(y)), max(2, int(r * 0.42)), (255, 255, 255), -1, cv2.LINE_AA)
        if nm:
            self._tag(img, {"_i": 7000 + c["_i"], "words": nm, "x": x / self.W, "y": y / self.H - c.get("up", 0.055), "p": 1.0, "fill": c.get("fill", "#FFE14A"),
                            "size": c.get("size", 0.034), "at": c.get("at", 0.0) + 0.1}, t, (0, 0, 1, 0))

    def _map(self, img, c, t, cam):
        """On a map backdrop: a dashed route, the travelled part in red, and a thing riding along it. "to" can be a list of
        places: one route each, a little apart."""
        if ("mapM",) not in self.store:
            return
        if isinstance(c["to"][0], (list, tuple)):
            for j, place in enumerate(c["to"]):
                self._map(img, {**c, "to": place, "_i": c["_i"] * 40 + j, "at": c.get("at", 0.0) + j * c.get("every", 0.12),
                                "from": c["from"] if j == 0 else ["", *c["from"][1:]]}, t, cam)
            return
        M, proj = self.store[("mapM",)]
        W = self.W
        q = t - c.get("at", 0.0)
        a, b = np.array(proj(*c["from"][1:])), np.array(proj(*c["to"][1:]))
        d = b - a
        mid = (a + b) / 2 + np.array([d[1], -d[0]]) * c.get("bend", -0.22) * (1 if d[0] >= 0 else -1)
        s = np.linspace(0, 1, 90)[:, None]
        pts = (1 - s) ** 2 * a + 2 * (1 - s) * s * mid + s ** 2 * b
        pts = (M[:, :2] @ pts.T + M[:, 2:]).T
        show = ease_out(q / 0.5, 2)
        go = smooth((q - c.get("wait", 0.35)) / c.get("dur", 1.6))
        nd = int(len(pts) * show)
        for i in range(0, max(0, nd - 1)):
            if i % 3 != 2:
                cv2.line(img, tuple(int(v * 8) for v in pts[i]), tuple(int(v * 8) for v in pts[i + 1]), (240, 240, 240), max(2, W // 300), cv2.LINE_AA, 3)
        ng = int((len(pts) - 1) * go)
        if ng > 1:
            cv2.polylines(img, [(pts[:ng + 1] * 8).astype(np.int32)], False, tuple(int(v) for v in rgb(c.get("color", "#E11B2C"))), max(3, W // 170), cv2.LINE_AA, 3)
        for (nm, *_), pnt, show_at, up in ((c["from"], pts[0], 0.0, 1), (c["to"], pts[-1], c.get("wait", 0.35) + c.get("dur", 1.6) * 0.92, -1)):
            r = max(5, W // 90)
            ctr = tuple(int(v) for v in pnt)
            cv2.circle(img, ctr, r, (255, 255, 255), -1, cv2.LINE_AA)
            if q >= show_at:
                pul = ((q - show_at) * 1.3) % 1.0
                cv2.circle(img, ctr, int(r * (1.4 + 3.4 * pul)), tuple(int(v) for v in rgb(c.get("color", "#E11B2C"))), max(2, int(4 * (1 - pul)) * W // 1080 + 1), cv2.LINE_AA)
                if nm:
                    self._tag(img, {"_i": 5000 + c["_i"] * 10 + up, "words": nm, "x": pnt[0] / W, "y": pnt[1] / self.H - 0.045, "p": 1.0, "fill": c.get("tag", "#FFE14A"),
                                    "size": c.get("size", 0.024), "at": c.get("at", 0.0) + show_at}, t, (0, 0, 1, 0))
        i = min(len(pts) - 2, ng)
        ang = math.degrees(math.atan2(*(pts[min(i + 3, len(pts) - 1)] - pts[max(0, i - 2)])[::-1]))
        pos = pts[i]
        if c.get("path"):
            pt = self.cut(c, t, c.get("w", 0.2) * W)
            self.put(img, pt, (0, 0, 1, 0), {"x": pos[0] / W, "y": pos[1] / self.H, "p": 1.0}, t, c.get("w", 0.2) * W, clamp(q / 0.15), 1 + 0.35 * math.sin(math.pi * go),
                     rot=6 * math.sin(q * 5))
        else:
            pt = self.store.setdefault(("plane",), Patch(plane(int(0.22 * W)), 0.5, 0.05, (0.06, 0.1)))
            self.put(img, pt, (0, 0, 1, 0), {"x": pos[0] / W, "y": pos[1] / self.H, "p": 1.0}, t, c.get("w", 0.17) * W, clamp(q / 0.15), 1 + 0.3 * math.sin(math.pi * go), rot=ang)

    def _tv(self, img, c, t, cam):
        """An old television with your clip, or your words, on its screen."""
        W, H = self.W, self.H
        w = c.get("w", 0.92) * W
        q = t - c.get("at", 0.0)
        if ("tv",) not in self.store:
            a = cv2.cvtColor(cv2.imread(str(ASSETS / "tv.png"), cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA)
            a[..., :3] = np.clip(a[..., :3].astype(np.float32) * np.array([1.62, 1.38, 1.16]) + np.array([7, 4, 2]), 0, 255).astype(np.uint8)
            self.store[("tv",)] = Patch(a, 0.0)
        base = self.store[("tv",)]
        x0, y0, x1, y1 = 104, 117, 782, 631  # the glass, in tv.png's pixels
        gw, gh = x1 - x0, y1 - y0
        if c.get("path"):
            src, _, _ = self.source(c, t)
            s = max(gw / src.shape[1], gh / src.shape[0])
            im = cv2.resize(src[..., :3], None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
            oy, ox = int((im.shape[0] - gh) * c.get("fy", 0.5)), int((im.shape[1] - gw) * c.get("fx", 0.5))
            scr = im[oy:oy + gh, ox:ox + gw].astype(np.float32)
        else:
            scr = np.full((gh, gw, 3), rgb(c.get("screen", "#111214")), np.float32)
        if c.get("words"):
            k = ("tvwords", c["_i"])
            if k not in self.store:
                self.store[k] = Lockup({"w": 0.78 * gw / W, "max_h": 0.2 * gh / H, "shadow": 0, **{a: c[a] for a in ("words", "colors", "face", "reveal", "times", "sizes") if a in c}}, W, H, 5)
            L = self.store[k]
            tq = q - c.get("words_at", 0.5)
            if tq > 0:
                a = L.draw(tq)
                s = min(1.0, 0.84 * gh / a.shape[0], 0.9 * gw / a.shape[1])
                M = np.array([[s, 0, (gw - a.shape[1] * s) / 2], [0, s, (gh - a.shape[0] * s) / 2]], np.float64)
                u8 = scr.clip(0, 255).astype(np.uint8)
                paste(u8, a, None, M)
                scr = u8.astype(np.float32)
        on = q - c.get("on", 0.25)  # the set warms up: a line of light, then the picture
        if on < 0:
            scr *= 0.04
        elif on < 0.2:
            yy = np.abs(np.arange(gh) / gh - 0.5)[:, None, None]
            scr = np.where(yy < on / 0.2 * 0.5, scr * 0.5 + 150 * (1 - on / 0.2), 0)
        sl = (0.84 + 0.16 * np.sin(np.arange(gh) * 2 * np.pi / 4))[:, None, None]
        yy, xx = np.mgrid[-1:1:complex(0, gh), -1:1:complex(0, gw)].astype(np.float32)
        fall = np.clip(1.08 - 0.45 * (np.abs(xx) ** 2.6 + np.abs(yy) ** 2.6), 0, 1.1)[..., None]
        glare = np.exp(-(((xx + 0.45) / 0.5) ** 2 + ((yy + 0.62) / 0.28) ** 2))[..., None] * 20
        scr = np.clip(scr * sl * fall * (1 + 0.03 * math.sin(t * 47)) + glare, 0, 255)
        edge = np.clip(np.minimum(1 - np.abs(xx) ** 7, 1 - np.abs(yy) ** 7) * 9, 0, 1)[..., None]
        a = base.im.copy()
        a[y0:y1, x0:x1, :3] = (a[y0:y1, x0:x1, :3] * (1 - edge) * 0.5 + scr * edge).astype(np.uint8)
        dx, dy, rot, sc, op = self.arrive(c, t, W, H, "none")
        pt = Patch(a, c.get("shadow", 0.6), 0.03)
        self.put(img, pt, cam, c, t, w, op, sc, dx, dy, rot)


# ---------------------------------------------------------------- things made once

def tape_on(rgba: np.ndarray, seed: int) -> np.ndarray:
    """Two strips of masking tape over the top corners."""
    h, w = rgba.shape[:2]
    p = int(w * 0.09)
    out = cv2.copyMakeBorder(rgba, p, p, p, p, cv2.BORDER_CONSTANT, value=(0, 0, 0, 0))
    r = seeded("tape", seed)
    for cx, cy, a in ((p + w * 0.06, p + w * 0.03, -42 + r.uniform(-6, 6)), (p + w * 0.94, p + w * 0.03, 42 + r.uniform(-6, 6))):
        L, T = w * 0.24, w * 0.075
        box = cv2.boxPoints(((cx, cy), (L, T), a)).astype(np.int32)
        m = np.zeros(out.shape[:2], np.uint8)
        cv2.fillPoly(m, [box], 255, cv2.LINE_AA)
        al = m.astype(np.float32)[..., None] / 255 * 0.82
        out[..., :3] = (out[..., :3] * (1 - al) + np.array([222, 203, 158], np.float32) * al).astype(np.uint8)
        out[..., 3] = np.maximum(out[..., 3], (m * 0.9).astype(np.uint8))
    return out


LOREM = ("The story was on every table by the morning. People read it twice, folded the page and passed it on, and by noon "
         "nobody in the street spoke of anything else. Those who were there say it began quietly, with one small thing that "
         "was done well, and then done well again, until the whole trade took notice. Asked how it was possible, they gave "
         "the same plain answer: care, patience and a steady hand. ")


def newspaper(c: dict, w: int, photo: np.ndarray | None) -> tuple[np.ndarray, list[tuple[float, float, float, float]]]:
    """A page as RGBA and the boxes (x, y, w, h) of the headline words to mark, in reading order."""
    h = int(w * c.get("aspect", 1.28))
    g = cv2.resize(cv2.imread(str(ASSETS / "plain.jpg"), 0), (w, h)).astype(np.float32)
    im = np.clip(rgb(c.get("paper", "#E9DCC0")) * (np.clip(g / g.mean(), 0.7, 1.12) ** 1.5)[..., None], 0, 255)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    edge = np.minimum(np.minimum(xx, w - xx), np.minimum(yy, h - yy)) / w
    im *= (0.80 + 0.20 * np.clip(edge / 0.07, 0, 1))[..., None]
    pi = Image.fromarray(im.astype(np.uint8))
    d = ImageDraw.Draw(pi)
    ink = (30, 25, 22)
    m = int(w * 0.05)
    f = fnt("unifraktur", int(w * 0.088))
    d.text((w / 2, m + w * 0.045), c.get("paper_name", "The Daily Chronicle"), font=f, fill=ink, anchor="mm")
    y = int(m + w * 0.1)
    d.line([m, y, w - m, y], fill=ink, width=max(2, w // 330))
    fs = fnt("playfair-black", int(w * 0.02))
    d.text((m, y + w * 0.018), c.get("edition", "No. 1"), font=fs, fill=ink, anchor="lm")
    d.text((w - m, y + w * 0.018), c.get("price", "Morning edition"), font=fs, fill=ink, anchor="rm")
    y = int(y + w * 0.036)
    d.line([m, y, w - m, y], fill=ink, width=max(1, w // 600))
    # the headline, as big as it fits in at most four lines
    words = c["words"].split()
    nw, ph_ = [tx.norm(x) for x in words], [tx.norm(x) for x in str(c.get("mark", "")).split()]
    i0 = next((i for i in range(len(nw) - len(ph_) + 1) if nw[i:i + len(ph_)] == ph_), None) if ph_ else None
    mk = set(range(i0, i0 + len(ph_))) if i0 is not None else {i for i, x in enumerate(nw) if x in ph_}  # the phrase, or any of its words
    size = int(w * 0.16)
    while True:
        f = fnt("playfair-black", size)
        lines, cur = [], []
        for wd in words:
            if cur and f.getlength(" ".join(cur + [wd])) > w - 2 * m:
                lines.append(cur)
                cur = []
            cur.append(wd)
        lines.append(cur)
        if (len(lines) <= c.get("lines", 3) and all(f.getlength(" ".join(ln)) <= w - 2 * m for ln in lines)) or size < 24:
            break
        size = int(size * 0.95)
    y += int(w * 0.02)
    lh = int(size * 1.06)
    rects = []
    wi = -1
    for ln in lines:
        x = m
        for wd in ln:
            wi += 1
            d.text((x, y), wd, font=f, fill=(20, 16, 14))
            if wi in mk:
                rects.append((x, y + size * 0.16, f.getlength(wd) + f.getlength(" ") * 0.9, size * 0.98))
            x += f.getlength(wd + " ")
        y += lh
    if c.get("sub"):
        f2 = tx.font("instrument-serif-italic", int(w * 0.046))
        cur = ""
        for wd in c["sub"].split() + [None]:
            if wd is None or f2.getlength(cur + " " + wd) > w - 2 * m:
                d.text((m, y + w * 0.02), cur, font=f2, fill=(52, 44, 38))
                y += int(w * 0.05)
                cur = wd or ""
            else:
                cur = (cur + " " + wd).strip()
    y += int(w * 0.045)
    d.line([m, y, w - m, y], fill=ink, width=max(1, w // 600))
    y += int(w * 0.022)
    cols, gap = 3, int(w * 0.025)
    cw = (w - 2 * m - gap * (cols - 1)) / cols
    px = py = pw = ph = 0
    if photo is not None:
        pw, ph = int(cw * 2 + gap), int(min(h - y - m, (cw * 2 + gap) * 0.78))
        px, py = m + int(cw + gap) * (1 if c.get("photo_side", "right") == "right" else 0), y
        s = max(pw / photo.shape[1], ph / photo.shape[0])
        q = cv2.resize(photo, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
        oy, ox = int((q.shape[0] - ph) * c.get("fy", 0.5)), int((q.shape[1] - pw) * c.get("fx", 0.5))
        q = q[oy:oy + ph, ox:ox + pw].astype(np.float32).mean(2) / 255
        gy, gx = np.mgrid[0:ph, 0:pw].astype(np.float32)  # newsprint dots, turned 45°
        pitch = max(3.2, w / 300)
        dot = (np.cos((gx + gy) * np.pi / pitch / 1.414) * np.cos((gx - gy) * np.pi / pitch / 1.414) + 1) / 2
        q = np.clip(q * 0.62 + np.clip((q - dot) * 2.6 + 0.5, 0, 1) * 0.38, 0, 1)[..., None]
        pap = np.asarray(pi)[py:py + ph, px:px + pw].astype(np.float32)
        pi.paste(Image.fromarray((np.array([30, 25, 22]) * (1 - q) + pap * q).astype(np.uint8)), (px, py))
        d = ImageDraw.Draw(pi)
        d.rectangle([px, py, px + pw, py + ph], outline=ink, width=max(1, w // 500))
    fb = tx.font("instrument-serif", int(w * 0.0235))
    body = (c.get("body") or LOREM).strip() + " "
    toks = (body * 12).split()
    ti = 0
    for k in range(cols):
        cx, cy = m + k * (cw + gap), y
        while cy < h - m * 0.9:
            if photo is not None and px - gap < cx < px + pw and cy < py + ph + w * 0.02:
                cy = py + ph + w * 0.022
                continue
            ln = []
            while fb.getlength(" ".join(ln + [toks[ti % len(toks)]])) <= cw:
                ln.append(toks[ti % len(toks)])
                ti += 1
            if not ln:
                ti += 1
                continue
            extra = (cw - fb.getlength("".join(ln))) / max(1, len(ln) - 1)
            x = cx
            for wd in ln:
                d.text((x, cy), wd, font=fb, fill=(58, 50, 44))
                x += fb.getlength(wd) + extra
            cy += w * 0.0265
    out = np.asarray(pi)
    r = seeded("edge", c["words"])  # a cut that is not quite straight
    a = np.full((h, w), 255, np.uint8)
    for side in range(4):
        L = w if side % 2 == 0 else h
        jag = np.abs(np.convolve(r.normal(size=L), np.ones(9) / 9, "same")) * w * 0.006 + np.interp(np.arange(L), np.linspace(0, L, 9), r.uniform(0, w * 0.006, 9))
        idx = np.arange(w * 0 + (h if side % 2 == 0 else w))[:, None] < jag[None]
        if side == 0:
            a[idx] = 0
        elif side == 2:
            a[::-1][idx] = 0
        elif side == 1:
            a.T[idx] = 0
        else:
            a[:, ::-1].T[idx] = 0
    a = cv2.GaussianBlur(a, (3, 3), 0)
    return np.dstack([out, a]), rects


def plane(w: int) -> np.ndarray:
    """An airliner from above, nose to the right: drawn, white, with a little shading."""
    k = 4
    W = w * k
    im = np.zeros((W, W), np.uint8)
    c = W / 2

    def poly(p):
        cv2.fillPoly(im, [np.int32([[c + x * W, c + y * W] for x, y in p])], 255, cv2.LINE_AA)

    for s in (1, -1):
        poly([(0.13, 0.03 * s), (-0.10, 0.44 * s), (-0.17, 0.44 * s), (-0.07, 0.03 * s)])
        poly([(-0.33, 0.02 * s), (-0.42, 0.16 * s), (-0.47, 0.16 * s), (-0.43, 0.02 * s)])
        cv2.ellipse(im, (int(c + 0.05 * W), int(c + 0.19 * s * W)), (int(0.055 * W), int(0.022 * W)), 0, 0, 360, 255, -1, cv2.LINE_AA)
    body = np.zeros_like(im)
    cv2.ellipse(body, (int(c + 0.28 * W), int(c)), (int(0.19 * W), int(0.045 * W)), 0, 0, 360, 255, -1, cv2.LINE_AA)
    cv2.rectangle(body, (int(c - 0.34 * W), int(c - 0.045 * W)), (int(c + 0.28 * W), int(c + 0.045 * W)), 255, -1)
    cv2.fillPoly(body, [np.int32([[c - 0.34 * W, c - 0.045 * W], [c - 0.49 * W, c - 0.008 * W], [c - 0.49 * W, c + 0.008 * W], [c - 0.34 * W, c + 0.045 * W]])], 255, cv2.LINE_AA)
    yy = (np.arange(W) - c)[:, None] / W
    wing = np.where(im > 0, 205.0, 0)
    col = np.where(body > 0, 245 - 1500 * np.maximum(0, yy) ** 1.35, wing - 30 * (np.abs(yy) < 0.065))
    a = np.maximum(im, body)
    col = np.where(a > 0, np.clip(col, 120, 250), 225)
    col[int(c - 0.018 * W):int(c + 0.018 * W), int(c + 0.395 * W):int(c + 0.425 * W)] = 60  # the cockpit
    rgba = np.dstack([col, col, col, a]).astype(np.uint8)
    return cv2.resize(rgba, (w, w), interpolation=cv2.INTER_AREA)


@lru_cache(maxsize=1)
def countries() -> list[tuple[str, list[np.ndarray]]]:
    """Natural Earth's countries (public domain), as rings of lon, lat."""
    d = json.loads((ASSETS / "countries-50m.json").read_text())
    sx, sy = d["transform"]["scale"]
    ox, oy = d["transform"]["translate"]
    arcs = []
    for a in d["arcs"]:
        p = np.cumsum(np.array(a, np.float64), 0)
        arcs.append(p * [sx, sy] + [ox, oy])

    def ring(ids):
        out = [(arcs[i] if i >= 0 else arcs[~i][::-1]) for i in ids]
        return np.concatenate([out[0]] + [o[1:] for o in out[1:]])

    res = []
    for g in d["objects"]["countries"]["geometries"]:
        if g["type"] == "Polygon":
            rs = [ring(r) for r in g["arcs"][:1]]
        elif g["type"] == "MultiPolygon":
            rs = [ring(p[0]) for p in g["arcs"]]
        else:
            continue
        res.append((g["properties"]["name"], rs))
    return res


def world_map(b: dict, W: int, H: int):
    """A dark printed map (Mercator), 1.4 × the frame each way, with the named countries in colour."""
    k = 1.4
    w, h = int(W * k * 1.25), int(H * k * 1.25)
    lon0, lat0 = b["center"]
    span = float(b.get("span", 60)) * k  # degrees of longitude across the frame
    my = lambda lat: math.degrees(math.log(math.tan(math.pi / 4 + math.radians(max(-84, min(84, lat))) / 2)))  # noqa: E731
    s = w / span
    yc = my(lat0)

    def proj(lon, lat):
        return (w / 2 + ((lon - lon0 + 180) % 360 - 180) * s, h / 2 - (my(lat) - yc) * s)

    board = cv2.resize(cv2.imread(str(ASSETS / "plain.jpg"), 0), (w, h)).astype(np.float32)
    tex = np.clip(board / board.mean(), 0.7, 1.2)
    sea, land, line = b.get("sea", 0.085), b.get("land", 0.235), 0.34
    base = np.full((h, w, 3), sea * 255, np.float32)
    hi = b.get("highlight") or {}
    lm = np.zeros((h, w), np.uint8)
    edges = np.zeros((h, w), np.uint8)
    picks, labels = [], []
    for name, rings in countries():
        ps = []
        if name == "Antarctica" and lat0 > -40:
            continue
        for r in rings:
            lon = np.asarray(r)[:, 0]  # unrolled: a coast that crosses the date line stays in one piece
            step = np.diff(lon)
            lon = np.concatenate([[lon[0]], lon[0] + np.cumsum((step + 180) % 360 - 180)])
            lon += 360 * round((lon0 - lon.mean()) / 360)
            one = np.array([(w / 2 + (x - lon0) * s, h / 2 - (my(y) - yc) * s) for x, y in zip(lon, np.asarray(r)[:, 1])])
            for turn_ in (-1, 0, 1):
                xy = one + [turn_ * 360 * s, 0]
                if xy[:, 0].max() < -50 or xy[:, 0].min() > w + 50 or xy[:, 1].max() < -50 or xy[:, 1].min() > h + 50:
                    continue
                ps.append(xy)
        if not ps:
            continue
        ip = [np.int32(np.clip(p, -4000, 12000) * 8) for p in ps]
        for p in ip:
            cv2.fillPoly(lm, [p], 255, cv2.LINE_AA, 3)
            cv2.polylines(edges, [p], True, 255, max(1, w // 1100), cv2.LINE_AA, 3)
        if name in hi:
            picks.append((name, ps, ip, hi[name]))
        big = max(ps, key=lambda p: np.ptp(p[:, 0]) * np.ptp(p[:, 1]))
        labels.append((name, big))
    a = lm.astype(np.float32)[..., None] / 255
    base = base * (1 - a) + land * 255 * a
    e = edges.astype(np.float32)[..., None] / 255 * 0.55
    base = base * (1 - e) + line * 255 * e
    out = base * (tex ** 1.7)[..., None]
    for name, ps, ip, col in picks:
        m = np.zeros((h, w), np.uint8)
        for p in ip:
            cv2.fillPoly(m, [p], 255, cv2.LINE_AA, 3)
        dist = cv2.distanceTransform(m, cv2.DIST_L2, 5)
        g = np.clip(dist / max(1.0, dist.max()) * 1.6, 0, 1)[..., None]
        c = rgb(col)
        fill = (c * (0.72 + 0.28 * (1 - g)) + 46 * (1 - g)) * (tex ** 1.5)[..., None]
        aa = m.astype(np.float32)[..., None] / 255
        sh = cv2.GaussianBlur(m, (0, 0), w / 220).astype(np.float32)[..., None] / 255
        out = out * (1 - 0.55 * np.roll(sh, (w // 300, w // 300), (0, 1)) * (1 - aa))
        out = out * (1 - aa) + np.clip(fill, 0, 255) * aa
        for p in ps:
            n = len(p)
            stp = max(1, n // 1200)
            q = p[::stp]
            L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
            for i in range(len(q) - 1):
                if int(L[i] / (w / 260)) % 2 == 0:
                    cv2.line(out, tuple(int(v) for v in q[i]), tuple(int(v) for v in q[i + 1]), (245, 245, 245), max(1, w // 900), cv2.LINE_AA)
    pi = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pi)
    for name, p in labels:
        cw, chh = np.ptp(p[:, 0]), np.ptp(p[:, 1])
        if cw < w * 0.07 or chh < w * 0.03:
            continue
        m = cv2.moments(np.float32(p))
        if abs(m["m00"]) < 1:
            continue
        cx, cy = m["m10"] / m["m00"], m["m01"] / m["m00"]
        px = int(min(w * 0.024, cw * 0.10))
        if px < 9:
            continue
        f = tx.font("inter-tight", px, 600)
        txt = "  ".join(name.upper())
        if f.getlength(txt) > cw * 0.9:
            txt = name.upper()
        d.text((cx, cy), txt, font=f, fill=(24, 26, 40) if name in hi else (112, 112, 112), anchor="mm")
    return np.asarray(pi), proj

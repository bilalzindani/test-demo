"""Cut-out rigs: parts on their own transparent layers with pivots, posed per
frame and drawn straight to the output with one affine resample each."""
from __future__ import annotations

import math
from functools import lru_cache

import numpy as np
from PIL import Image

from .svg import Svg

PART_SCALE = 2.4


# ------------------------------------------------------------ matrices
def T(x, y):
    return np.array([[1, 0, x], [0, 1, y], [0, 0, 1]], float)


def R(deg):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], float)


def Sc(sx, sy=None):
    sy = sx if sy is None else sy
    return np.array([[sx, 0, 0], [0, sy, 0], [0, 0, 1]], float)


def apply(M, P):
    P = np.asarray(P, float)
    return (M[:2, :2] @ P.T).T + M[:2, 2]


# ------------------------------------------------------------- parts
class Part:
    """A rendered drawing.  Local units -> image px: (p - origin) * scale."""

    def __init__(self, path, box, scale, meta=None):
        im = Image.open(path).convert("RGBA")
        self.scale = scale
        self.x0, self.y0 = box[0], box[1]
        self.mips = [im.convert("RGBa")]
        while min(self.mips[-1].size) > 64 and len(self.mips) < 4:
            m = self.mips[-1]
            self.mips.append(m.resize((max(1, m.width // 2), max(1, m.height // 2)), Image.LANCZOS))
        self.meta = meta or {}

    @property
    def size(self):
        return self.mips[0].size

    def img2local(self):
        return T(self.x0, self.y0) @ Sc(1.0 / self.scale)


_PARTS: dict = {}


def part(key, draw_fn, *, lw=1.0, scale=PART_SCALE, box=None, pad=14.0):
    """Cached part: draw_fn(svg) draws in local units (pivot at 0,0)."""
    k = (key, round(lw, 3), scale)
    if k not in _PARTS:
        svg = Svg(lw=lw)
        meta = draw_fn(svg)
        path, b = svg.render(scale=scale, box=box, pad=pad, tag=str(key[0]) if isinstance(key, tuple) else "part")
        _PARTS[k] = Part(path, b, scale, meta if isinstance(meta, dict) else {"ret": meta})
    return _PARTS[k]


def clear_parts():
    _PARTS.clear()


# ---------------------------------------------------------- compositing
def draw_part(canvas: Image.Image, p: Part, M: np.ndarray, opacity=1.0, resample=Image.BICUBIC):
    """Draw part p with local->output matrix M onto canvas (RGBA)."""
    A = M @ p.img2local()
    s = math.sqrt(abs(np.linalg.det(A[:2, :2])))
    lvl = 0
    while lvl + 1 < len(p.mips) and s * (2 ** (lvl + 1)) < 0.75:
        lvl += 1
    img = p.mips[lvl]
    A = A @ Sc(2 ** lvl)
    w, h = img.size
    corners = apply(A, [[0, 0], [w, 0], [0, h], [w, h]])
    W, H = canvas.size
    bx0 = int(max(0, math.floor(corners[:, 0].min()) - 1))
    by0 = int(max(0, math.floor(corners[:, 1].min()) - 1))
    bx1 = int(min(W, math.ceil(corners[:, 0].max()) + 1))
    by1 = int(min(H, math.ceil(corners[:, 1].max()) + 1))
    if bx1 <= bx0 or by1 <= by0:
        return
    Ai = np.linalg.inv(A) @ T(bx0, by0)
    data = (Ai[0, 0], Ai[0, 1], Ai[0, 2], Ai[1, 0], Ai[1, 1], Ai[1, 2])
    out = img.transform((bx1 - bx0, by1 - by0), Image.AFFINE, data, resample=resample).convert("RGBA")
    if opacity < 0.999:
        a = out.getchannel("A").point(lambda v: int(v * opacity))
        out.putalpha(a)
    canvas.alpha_composite(out, (bx0, by0))


# ----------------------------------------------------------------- rigs
class Rig:
    """spec: dict(parts={name: dict(fn=callable(svg, variant), parent, at=(x,y),
    default=variant)}, order=[names], arms=dict(n=(u,f,h), f=(u,f,h)))"""

    def __init__(self, name, spec, lw=1.0):
        self.name = name
        self.spec = spec
        self.lw = lw

    def get(self, pname, variant):
        ps = self.spec["parts"][pname]
        fn = ps["fn"]
        return part((self.name, pname, variant), lambda svg: fn(svg, variant), lw=self.lw,
                    scale=ps.get("scale", PART_SCALE))

    def matrices(self, pose):
        """pose keys: x, y, s, flip, rot, sq (breath), parts: {name: dict(rot, dx, dy, v)}"""
        sp = self.spec["parts"]
        fl = -1.0 if pose.get("flip") else 1.0
        M0 = T(pose.get("x", 0), pose.get("y", 0)) @ Sc(pose.get("s", 1.0) * fl, pose.get("s", 1.0))
        Ms = {}
        pp = pose.get("parts", {})

        def mat(name):
            if name in Ms:
                return Ms[name]
            ps = sp[name]
            q = pp.get(name, {})
            par = ps.get("parent")
            base = M0 if par is None else mat(par)
            at = ps.get("at", (0, 0))
            M = base @ T(at[0] + q.get("dx", 0.0), at[1] + q.get("dy", 0.0)) @ R(q.get("rot", 0.0))
            if par is None:
                M = M @ R(pose.get("rot", 0.0)) @ Sc(1.0 + pose.get("sx", 0.0), 1.0 + pose.get("sq", 0.0))
            if "sx" in q or "sy" in q:
                M = M @ Sc(q.get("sx", 1.0), q.get("sy", 1.0))
            Ms[name] = M
            return M

        for n in sp:
            mat(n)
        return Ms

    def draw(self, canvas, pose, cam=np.eye(3), opacity=1.0):
        Ms = self.matrices(pose)
        pp = pose.get("parts", {})
        hidden = set(pose.get("hide", []))
        for name in self.spec["order"]:
            if name in hidden:
                continue
            ps = self.spec["parts"][name]
            v = pp.get(name, {}).get("v", ps.get("default"))
            if v is None:
                continue
            p = self.get(name, v)
            draw_part(canvas, p, cam @ Ms[name], opacity)
        return Ms

    def point(self, pose, pname, local=(0, 0)):
        Ms = self.matrices(pose)
        return apply(Ms[pname], [local])[0]

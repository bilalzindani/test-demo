"""Tiny SVG builder + rsvg-convert renderer with an on-disk cache."""
from __future__ import annotations

import hashlib
import os
import subprocess
import tempfile

import numpy as np

from . import ink as K

CACHE = os.environ.get("CARTOON_CACHE", "/tmp/cartoon_cache")
os.makedirs(CACHE, exist_ok=True)


class Svg:
    def __init__(self, lw: float = 1.0):
        self.body: list[str] = []
        self.defs: list[str] = []
        self.n = 0
        self.lw = lw                      # line-weight multiplier
        self.lo = np.array([np.inf, np.inf])
        self.hi = np.array([-np.inf, -np.inf])

    # ------------------------------------------------------------ basics
    def _bounds(self, P):
        P = np.asarray(P, float)
        if len(P):
            self.lo = np.minimum(self.lo, P.min(0))
            self.hi = np.maximum(self.hi, P.max(0))

    def uid(self, p="c"):
        self.n += 1
        return f"{p}{self.n}"

    @staticmethod
    def _attrs(op=1.0, clip=None, extra=""):
        a = ""
        if op is not None and op < 0.999:
            a += f' fill-opacity="{op:.3f}"'
        if clip:
            a += f' clip-path="url(#{clip})"'
        return a + extra

    def poly(self, P, fill, op=1.0, clip=None, track=True):
        if P is None or len(P) < 3:
            return
        if track and clip is None:
            self._bounds(P)
        self.body.append(f'<path d="{K.path_d(P)}" fill="{fill}"{self._attrs(op, clip)}/>')

    def polys(self, Ps, fill, op=1.0, clip=None, track=True):
        Ps = [P for P in Ps if P is not None and len(P) >= 3]
        if not Ps:
            return
        if track and clip is None:
            for P in Ps:
                self._bounds(P)
        d = "".join(K.path_d(P) for P in Ps)
        self.body.append(f'<path d="{d}" fill="{fill}"{self._attrs(op, clip)}/>')

    def ink(self, Ps, color=K.INK, op=1.0, clip=None):
        if isinstance(Ps, np.ndarray):
            Ps = [Ps]
        self.polys(Ps, color, op, clip)

    def fine(self, Ps, clip=None):
        self.ink(Ps, K.FINE, K.FINE_OP, clip)

    def clip(self, P):
        cid = self.uid("k")
        if isinstance(P, list):
            d = "".join(K.path_d(p) for p in P)
        else:
            d = K.path_d(P)
        self.defs.append(f'<clipPath id="{cid}"><path d="{d}"/></clipPath>')
        return cid

    def begin(self, clip=None, op=None, transform=None):
        a = ""
        if clip:
            a += f' clip-path="url(#{clip})"'
        if op is not None:
            a += f' opacity="{op:.3f}"'
        if transform:
            a += f' transform="{transform}"'
        self.body.append(f"<g{a}>")

    def end(self):
        self.body.append("</g>")

    def raw(self, s, defs=False):
        (self.defs if defs else self.body).append(s)

    def text(self, x, y, s, size, *, family="DejaVu Serif", fill=K.INK, anchor="middle",
             weight="normal", rot=0.0, spacing=0.0, op=1.0, style="normal", clip=None):
        s = (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
        tr = f' transform="rotate({rot:.2f} {x:.1f} {y:.1f})"' if rot else ""
        cl = f' clip-path="url(#{clip})"' if clip else ""
        self.body.append(
            f'<text x="{x:.1f}" y="{y:.1f}" font-family="{family}" font-size="{size:.1f}" '
            f'font-weight="{weight}" font-style="{style}" text-anchor="{anchor}" '
            f'letter-spacing="{spacing:.2f}" fill="{fill}" fill-opacity="{op:.3f}"{tr}{cl}>{s}</text>')
        self._bounds(np.array([[x - size * len(s) * 0.3, y - size], [x + size * len(s) * 0.3, y + size * 0.3]]))

    def radial(self, cx, cy, r, color, op_in=0.6, op_out=0.0):
        gid = self.uid("g")
        self.defs.append(
            f'<radialGradient id="{gid}" cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" '
            f'gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="{color}" '
            f'stop-opacity="{op_in}"/><stop offset="1" stop-color="{color}" '
            f'stop-opacity="{op_out}"/></radialGradient>')
        self.body.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="url(#{gid})"/>')
        self._bounds(np.array([[cx - r, cy - r], [cx + r, cy + r]]))

    # ------------------------------------------------------- composites
    def shape(self, pts, fill, *, seed, w=3.6, ink=K.INK, jitter=0.7, smooth=True,
              shades=None, no_ink=False, seg_len=300.0, ink_op=1.0, closed=True):
        """Flat fill (hand-cut jitter) + clip-shaded tones + inked contour.
        `shades` is a list of (polygon, colour[, opacity]) drawn clipped to the fill."""
        F = K.fill_poly(pts, seed=seed, jitter=jitter, smooth=smooth, closed=closed)
        self.poly(F, fill)
        if shades:
            cid = self.clip(F)
            for sh in shades:
                P, col = sh[0], sh[1]
                op = sh[2] if len(sh) > 2 else 1.0
                self.poly(np.asarray(P), col, op, clip=cid)
        if not no_ink:
            self.ink(K.outline(pts, w * self.lw, seed=seed + 1, smooth=smooth, seg_len=seg_len),
                     ink, ink_op)
        return F

    def line(self, pts, w=3.0, *, seed, color=K.INK, op=1.0, taper=(12, 12), smooth=True,
             pressure=0.28, wobble=0.5, clip=None, swell=0.2):
        P = K.stroke(pts, w * self.lw, seed=seed, taper=taper, smooth=smooth,
                     pressure=pressure, wobble=wobble, swell=swell)
        self.poly(P, color, op, clip=clip)
        return P

    def fline(self, pts, w=1.8, *, seed, taper=(8, 8), clip=None, smooth=True):
        """Finest strokes: dark red, slightly see-through."""
        return self.line(pts, w, seed=seed, color=K.FINE, op=K.FINE_OP, taper=taper,
                         clip=clip, smooth=smooth, wobble=0.3)

    def ticks_in(self, region, n, *, seed, length=10, angle=0, spread=25, w=1.6, fine=True,
                 min_dist=0.0, margin=4):
        rng = np.random.default_rng(seed)
        pts = K.scatter(region, n, rng, margin=margin, min_dist=min_dist)
        out = [K.tick(p, angle + rng.uniform(-spread, spread), length * rng.uniform(0.7, 1.2),
                      w * self.lw, seed=int(rng.integers(1e9))) for p in pts]
        if fine:
            self.fine(out)
        else:
            self.ink(out)

    def dots_in(self, region, n, *, seed, r=1.6, fine=True, min_dist=0.0, margin=4):
        rng = np.random.default_rng(seed)
        pts = K.scatter(region, n, rng, margin=margin, min_dist=min_dist)
        out = [K.blob(p[0], p[1], r * self.lw * rng.uniform(0.7, 1.3), seed=int(rng.integers(1e9)),
                      lump=0.3, n=6) for p in pts]
        if fine:
            self.fine(out)
        else:
            self.ink(out)

    # ------------------------------------------------------------ output
    def tostring(self, x0, y0, w, h):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w:.1f}" height="{h:.1f}" '
                f'viewBox="{x0:.1f} {y0:.1f} {w:.1f} {h:.1f}">'
                f'<defs>\n{chr(10).join(self.defs)}\n</defs>\n{chr(10).join(self.body)}\n</svg>')

    def bbox(self, pad=12.0):
        lo, hi = self.lo - pad, self.hi + pad
        return float(lo[0]), float(lo[1]), float(hi[0] - lo[0]), float(hi[1] - lo[1])

    def render(self, scale=2.0, box=None, pad=12.0, tag="part"):
        """Render to PNG (cached). Returns (path, (x0, y0, w, h)) in local units."""
        x0, y0, w, h = box if box is not None else self.bbox(pad)
        s = self.tostring(x0, y0, w, h)
        key = hashlib.md5((s + f"|{scale}").encode()).hexdigest()[:20]
        out = os.path.join(CACHE, f"{tag}_{key}.png")
        if not os.path.exists(out):
            fd, tmp = tempfile.mkstemp(suffix=".svg", dir=CACHE)
            with os.fdopen(fd, "w") as f:
                f.write(s)
            tmp_png = f"{out}.{os.getpid()}.tmp"
            subprocess.run(["rsvg-convert", "-z", f"{scale}", "-f", "png", "-o", tmp_png, tmp], check=True)
            os.replace(tmp_png, out)
            os.remove(tmp)
        return out, (x0, y0, w, h)

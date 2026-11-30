"""Shot engine: keyframed rigs + props + camera over layered sets, whips,
focus blur, finish pass, captions, per-shot mp4 encode."""
from __future__ import annotations

import math
import subprocess

import numpy as np
from PIL import Image, ImageFilter

from . import captions
from .finish import Finisher
from .rig import Sc, T, R, apply, draw_part, part

FPS = 30
W, H = 1080, 1920

SNAP_A, SNAP_F, SNAP_TD = 0.26, 3.0, 0.12


def smooth01(u):
    u = min(max(u, 0.0), 1.0)
    return u * u * (3 - 2 * u)


def inout(u):
    u = min(max(u, 0.0), 1.0)
    return 4 * u ** 3 if u < 0.5 else 1 - (-2 * u + 2) ** 3 / 2


# --------------------------------------------------------------- tracks
class Track:
    def __init__(self, v0):
        self.keys = [(-1e9, v0, "set", 0.0)]

    def key(self, t, v, mode="snap", dur=0.3):
        self.keys.append((t, v, mode, dur))
        self.keys.sort(key=lambda k: k[0])

    @staticmethod
    def _blend(a, b, tau, mode, dur):
        if isinstance(b, str) or isinstance(a, str) or isinstance(b, bool) or mode == "set":
            return b
        if mode == "snap":
            if tau <= 0:
                return a
            r = -SNAP_A * math.exp(-tau / SNAP_TD) * math.cos(2 * math.pi * SNAP_F * tau)
            return b + (a - b) * r
        if mode == "soft":   # gentler snap: 2-frame rise then small overshoot
            u = min(tau / 0.08, 1.0)
            base = a + (b - a) * smooth01(u)
            if tau > 0.08:
                tt = tau - 0.08
                base = b + (b - a) * 0.12 * math.exp(-tt / 0.12) * math.cos(2 * math.pi * 2.6 * tt)
            return base
        if mode == "smooth":
            return a + (b - a) * smooth01(tau / max(dur, 1e-6))
        if mode == "inout":
            return a + (b - a) * inout(tau / max(dur, 1e-6))
        if mode == "linear":
            return a + (b - a) * min(max(tau / max(dur, 1e-6), 0), 1)
        return b

    def at(self, t):
        ks = self.keys
        cur_a, cur = ks[0][1], ks[0]
        for i in range(1, len(ks)):
            tk = ks[i][0]
            if tk > t:
                break
            prev_val = self._blend(cur_a, cur[1], tk - cur[0], cur[2], cur[3])
            cur_a, cur = prev_val, ks[i]
        return self._blend(cur_a, cur[1], t - cur[0], cur[2], cur[3])


class Keyed:
    def __init__(self, defaults):
        self.tr = {k: Track(v) for k, v in defaults.items()}

    def key(self, t, d=None, mode="snap", dur=0.3, **kw):
        d = dict(d or {})
        d.update(kw)
        for k, v in d.items():
            if k not in self.tr:
                self.tr[k] = Track(v)
            self.tr[k].key(t, v, mode, dur)
        return self

    def v(self, k, t, default=0.0):
        tr = self.tr.get(k)
        return tr.at(t) if tr else default


# --------------------------------------------------------------- actors
class Actor(Keyed):
    """A rigged character (rig=Rig) or a single drawing (single=(key, fn))."""

    def __init__(self, name, *, rig=None, single=None, x=0, y=0, s=1.0, flip=False, z=0, seed=0, rot=0.0,
                 blinkable=("neutral", "talk", "talk2", "smug", "anger", "sorrow", "whisper", "greedy",
                            "suspect", "glare", "chomp", "grief"),
                 talk_cycle=("talk", "neutral", "talk2", "talk", "talk2", "neutral"), breath=0.007,
                 single_scale=2.0, lw=1.0, front=False):
        super().__init__(dict(x=x, y=y, s=s, flip=flip, rot=rot, sq=0.0, sx=0.0, op=1.0, dy=0.0, dx=0.0))
        self.name = name
        self.rig = rig
        self.single = single
        self.z = z
        self.front = front
        self.seed = seed
        self.blinkable = set(blinkable)
        self.talk_cycle = talk_cycle
        self.breath = breath
        self.talks, self.chuckles, self.heaves, self.shakes, self.noblink = [], [], [], [], []
        self.single_scale = single_scale
        self.lw = lw
        rng = np.random.default_rng(seed + 11)
        t, self.blinks = rng.uniform(0.4, 1.6), []
        while t < 60:
            self.blinks.append(t)
            t += rng.uniform(1.8, 3.6)
        self.hidden = []

    # behaviour helpers ------------------------------------------------
    def talk(self, t0, t1):
        self.talks.append((t0, t1))
        return self

    def chuckle(self, t0, t1):
        self.chuckles.append((t0, t1))
        return self

    def heave(self, t0, t1):
        self.heaves.append((t0, t1))
        return self

    def shake(self, t0, t1):
        self.shakes.append((t0, t1))
        return self

    @staticmethod
    def _in(iv, t):
        return any(a <= t < b for a, b in iv)

    def pose(self, t):
        p = dict(x=self.v("x", t) + self.v("dx", t), y=self.v("y", t) + self.v("dy", t), s=self.v("s", t),
                 flip=bool(self.v("flip", t)), rot=self.v("rot", t), sx=self.v("sx", t))
        ph = (self.seed % 97) / 97 * 6.28
        sq = self.v("sq", t) + self.breath * math.sin(2 * math.pi * t / 3.1 + ph)
        bob = 0.0
        if self._in(self.heaves, t):
            sq += 0.022 * math.sin(2 * math.pi * t / 0.55)
        if self._in(self.chuckles, t):
            bob = abs(math.sin(2 * math.pi * 4.5 * t)) * 0.012
            sq += bob
        p["sq"] = sq
        parts = {}
        for k, tr in self.tr.items():
            if "." in k:
                pn, attr = k.split(".", 1)
                parts.setdefault(pn, {})[attr] = tr.at(t)
        if self.rig is not None:
            hv = parts.get("head", {}).get("v")
            if hv is not None:
                if self._in(self.talks, t) and hv in ("neutral", "talk", "smug", "whisper", "suspect", "greedy",
                                                       "anger", "glare"):
                    k = int((t * 7.0 + (self.seed % 5)) % len(self.talk_cycle))
                    base_alt = {"smug": "talk", "anger": "talk", "glare": "talk"}.get(hv, None)
                    v = self.talk_cycle[k]
                    if v == "neutral" and hv != "talk":
                        v = hv
                    hv = v if base_alt is None or v != "talk" else base_alt
                if hv in self.blinkable and not self._in(self.noblink, t):
                    for b in self.blinks:
                        if b <= t < b + 0.12:
                            hv = "blink"
                            break
                parts.setdefault("head", {})["v"] = hv
            if self._in(self.chuckles, t):
                parts.setdefault("head", {})
                parts["head"]["rot"] = parts["head"].get("rot", 0.0) + 2.0 * math.sin(2 * math.pi * 4.5 * t)
            if self._in(self.shakes, t):
                rng = np.random.default_rng(int(t * 1000) + self.seed)
                parts.setdefault("head", {})
                parts["head"]["dx"] = parts["head"].get("dx", 0.0) + rng.uniform(-4, 4)
                p["x"] += rng.uniform(-3, 3)
        p["parts"] = parts
        p["hide"] = self.hidden
        return p

    def draw(self, canvas, t, cam):
        op = self.v("op", t)
        if op <= 0.01:
            return None
        pose = self.pose(t)
        if self.rig is not None:
            return self.rig.draw(canvas, pose, cam, op)
        key, fn = self.single
        variant = pose["parts"].get("self", {}).get("v", self.tr["v"].at(t) if "v" in self.tr else "x")
        prt = part((key, variant), lambda svg: fn(svg, variant), lw=self.lw, scale=self.single_scale)
        fl = -1.0 if pose["flip"] else 1.0
        M = (cam @ T(pose["x"], pose["y"]) @ R(pose["rot"]) @
             Sc(pose["s"] * fl * (1 + pose["sx"]), pose["s"] * (1 + pose["sq"])))
        draw_part(canvas, prt, M, op)
        return {"self": M}

    def matrices(self, t):
        pose = self.pose(t)
        if self.rig is not None:
            return self.rig.matrices(pose)
        fl = -1.0 if pose["flip"] else 1.0
        return {"self": T(pose["x"], pose["y"]) @ R(pose["rot"]) @
                Sc(pose["s"] * fl * (1 + pose["sx"]), pose["s"] * (1 + pose["sq"]))}


class Prop(Actor):
    """A single drawing that may ride on an actor's part."""

    def __init__(self, name, key, fn, *, attach=None, **kw):
        kw.setdefault("breath", 0.0)
        super().__init__(name, single=(key, fn), **kw)
        self.attach = attach   # (actor, part_name, (lx, ly))

    def base(self, t):
        if self.attach is None:
            return np.eye(3)
        actor, pn, loc = self.attach
        Ms = actor.matrices(t)
        return Ms[pn] @ T(*loc)

    def draw(self, canvas, t, cam):
        op = self.v("op", t)
        if op <= 0.01:
            return None
        key, fn = self.single
        variant = self.tr["v"].at(t) if "v" in self.tr else "x"
        prt = part((key, variant), lambda svg: fn(svg, variant), lw=self.lw, scale=self.single_scale)
        fl = -1.0 if bool(self.v("flip", t)) else 1.0
        s = self.v("s", t)
        M = (cam @ self.base(t) @ T(self.v("x", t) + self.v("dx", t), self.v("y", t) + self.v("dy", t)) @
             R(self.v("rot", t)) @ Sc(s * fl, s * (1 + self.v("sq", t))))
        draw_part(canvas, prt, M, op)
        return {"self": M}


class Glint:
    """Twinkle sprite on a point (world, or an actor part's local point)."""

    def __init__(self, t, *, pos=None, actor=None, part_name=None, local=(0, 0), size=1.0, dur=0.5, z=99):
        self.t, self.pos, self.actor, self.pn, self.local = t, pos, actor, part_name, local
        self.size, self.dur, self.z, self.front = size, dur, z, True

    def draw(self, canvas, t, cam):
        tau = t - self.t
        if tau < 0 or tau > self.dur:
            return
        from lustig.props import glint as glint_fn   # sprite lives with the story kit
        u = tau / self.dur
        s = math.sin(math.pi * u) * self.size
        if self.actor is not None:
            Ms = self.actor.matrices(t)
            p = apply(Ms[self.pn], [self.local])[0]
        else:
            p = np.array(self.pos, float)
        sp = apply(cam, [p])[0]
        prt = part(("glint",), glint_fn, scale=2.0)
        draw_part(canvas, prt, T(sp[0], sp[1]) @ R(80 * u) @ Sc(max(s, 0.01)), 1.0)


# --------------------------------------------------------------- camera
class Camera(Keyed):
    def __init__(self, x, y, z, rot=0.0, drift=(10.0, 0.15)):
        super().__init__(dict(x=x, y=y, z=z, rot=rot, shake=0.0))
        self.drift = drift

    def at(self, t):
        x, y, z, r = self.v("x", t), self.v("y", t), self.v("z", t), self.v("rot", t)
        a, f = self.drift
        x += a * math.sin(2 * math.pi * f * t + 0.7) / max(z, 0.2)
        y += a * 0.6 * math.sin(2 * math.pi * f * 0.73 * t + 2.1) / max(z, 0.2)
        r += 0.25 * math.sin(2 * math.pi * 0.09 * t)
        sh = self.v("shake", t)
        if sh > 0:
            x += sh * math.sin(t * 71.3) / z
            y += sh * math.sin(t * 53.9 + 1.0) / z
        return x, y, z, r


# --------------------------------------------------------------- sets
class Layer:
    def __init__(self, key, fn, p=1.0, scale=1.0, front=False, lw=1.6, tile=None, blur=True):
        self.key, self.fn, self.p, self.scale, self.front = key, fn, p, scale, front
        self.lw, self.tile, self.blur = lw, tile, blur

    def prt(self):
        return part(self.key, self.fn, lw=self.lw, scale=self.scale)


class SetDef:
    def __init__(self, name, layers, cam_ref, z_ref, bounds=None, life=None):
        self.name, self.layers, self.cam_ref, self.z_ref = name, layers, cam_ref, z_ref
        self.bounds = bounds      # (x0, y0, x1, y1) of the p=1 world the camera may show
        self.life = life

    def layer_matrix(self, L, cam):
        cx, cy, z, r = cam
        rx, ry = self.cam_ref
        k = z / self.z_ref
        zp = self.z_ref * k ** (0.35 + 0.65 * L.p)
        cxp = rx + L.p * (cx - rx)
        cyp = ry + L.p * (cy - ry)
        return T(W / 2, H / 2) @ R(r) @ Sc(zp) @ T(-cxp, -cyp)

    def clamp(self, cam):
        if not self.bounds:
            return cam
        cx, cy, z, r = cam
        x0, y0, x1, y1 = self.bounds
        hw, hh = W / 2 / z * 1.04, H / 2 / z * 1.04
        if x1 - x0 < 2 * hw:
            cx = (x0 + x1) / 2
        else:
            cx = min(max(cx, x0 + hw), x1 - hw)
        if y1 - y0 < 2 * hh:
            cy = (y0 + y1) / 2
        else:
            cy = min(max(cy, y0 + hh), y1 - hh)
        return cx, cy, z, r


def actor_matrix(cam):
    cx, cy, z, r = cam
    return T(W / 2, H / 2) @ R(r) @ Sc(z) @ T(-cx, -cy)


# --------------------------------------------------------------- shots
class Shot:
    def __init__(self, sid, dur, setdef, cam, *, kind="WIDE", desc="", t0=0.0):
        self.id, self.dur, self.set, self.cam = sid, dur, setdef, cam
        self.kind, self.desc, self.t0 = kind, desc, t0
        self.items = []
        self.captions = []      # (t0, t1, text) relative
        self.cap_y = 1540
        self.whip_in = None     # ("blur", (dx,dy), n) | ("zoom", None, n)
        self.whip_out = None
        self.dof = Track(0.0)
        self.fg_blur = 0.0
        self.sfx = []
        self.life_args = {}
        self.fade_out = 0.0
        self.notes = {}
        self.hide = set()       # set-layer keys to skip in this shot
        self.warp = None        # (new_times, authored_times): re-timed to a voiceover

    def ta(self, t):
        """Shot time -> authored time (identity unless re-timed to a voiceover)."""
        if self.warp is None:
            return t
        return float(np.interp(t, self.warp[0], self.warp[1]))

    def to_new(self, t_authored):
        if self.warp is None:
            return t_authored
        return float(np.interp(t_authored, self.warp[1], self.warp[0]))

    @property
    def nframes(self):
        return int(round(self.dur * FPS))

    def add(self, item):
        self.items.append(item)
        return item

    def cam_at(self, f):
        t = self.ta(f / FPS)
        x, y, z, r = self.cam.at(t)
        N = self.nframes
        blur = None
        if self.whip_out and f >= N - self.whip_out[2]:
            kind, d, n = self.whip_out
            u = (f - (N - n) + 1) / n
            if kind == "blur":
                off = 700 * u * u
                x += d[0] * off / z
                y += d[1] * off / z
                blur = ("dir", d, 60 + 420 * u)
            else:
                z *= 1 + 1.3 * u * u
                blur = ("zoom", None, 0.05 + 0.22 * u)
        if self.whip_in and f < self.whip_in[2]:
            kind, d, n = self.whip_in
            u = 1 - f / n
            if kind == "blur":
                off = 700 * u * u
                x -= d[0] * off / z
                y -= d[1] * off / z
                blur = ("dir", d, 40 + 420 * u)
            else:
                z /= 1 + 1.0 * u * u
                blur = ("zoom", None, 0.04 + 0.2 * u)
        cam = self.set.clamp((x, y, z, r))
        return cam, blur


def _dir_blur(img, d, L):
    a = np.asarray(img, np.float32)
    k = max(2, int(L))
    axis = 1 if abs(d[0]) >= abs(d[1]) else 0
    pad = [(0, 0), (0, 0), (0, 0)]
    pad[axis] = (k // 2 + 1, k - k // 2)
    p = np.pad(a, pad, mode="edge")
    c = np.cumsum(p, axis=axis, dtype=np.float32)
    if axis == 1:
        out = (c[:, k:k + a.shape[1]] - c[:, 0:a.shape[1]]) / k
    else:
        out = (c[k:k + a.shape[0]] - c[0:a.shape[0]]) / k
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def _zoom_blur(img, s):
    acc = np.asarray(img, np.float32).copy()
    n = 7
    for i in range(1, n):
        f = 1 + s * i / n
        w2, h2 = int(W * f), int(H * f)
        im = img.resize((w2, h2), Image.BILINEAR).crop(((w2 - W) // 2, (h2 - H) // 2, (w2 - W) // 2 + W, (h2 - H) // 2 + H))
        acc += np.asarray(im, np.float32)
    return Image.fromarray(np.clip(acc / n, 0, 255).astype(np.uint8))


def render_frame(shot: Shot, f: int, fin: Finisher | None, *, caption=True):
    t = f / FPS
    cam, blur = shot.cam_at(f)
    S = shot.set
    bg = Image.new("RGBA", (W, H), (30, 17, 12, 255))
    for L in S.layers:
        if L.front or L.key in shot.hide:
            continue
        M = S.layer_matrix(L, cam)
        if L.tile:
            off = (t * L.tile[1]) % L.tile[0]
            for k in (-1, 0, 1):
                draw_part(bg, L.prt(), M @ T(-off + k * L.tile[0], 0))
        else:
            draw_part(bg, L.prt(), M)
        if S.life:
            S.life(bg, t + shot.t0, L, M, shot)
    ta = shot.ta(t)
    r = shot.dof.at(ta)
    if r > 0.5:
        small = bg.resize((W // 2, H // 2), Image.BILINEAR).filter(ImageFilter.GaussianBlur(r / 2))
        bg = small.resize((W, H), Image.BILINEAR)
    AM = actor_matrix(cam)
    back = sorted([it for it in shot.items if not getattr(it, "front", False)], key=lambda it: it.z)
    front = sorted([it for it in shot.items if getattr(it, "front", False)], key=lambda it: it.z)
    for it in back:
        it.draw(bg, ta, AM)
    fronts = [L for L in S.layers if L.front and L.key not in shot.hide]
    if fronts:
        fg = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for L in fronts:
            M = S.layer_matrix(L, cam)
            draw_part(fg, L.prt(), M)
            if S.life:
                S.life(fg, t + shot.t0, L, M, shot)
        if shot.fg_blur > 0.5:
            fg = fg.filter(ImageFilter.GaussianBlur(shot.fg_blur))
        bg.alpha_composite(fg)
    for it in front:
        it.draw(bg, ta, AM)
    img = bg.convert("RGB")
    if blur is not None:
        if blur[0] == "dir":
            img = _dir_blur(img, blur[1], blur[2])
        else:
            img = _zoom_blur(img, blur[2])
    if shot.fade_out and t > shot.dur - shot.fade_out:
        u = (t - (shot.dur - shot.fade_out)) / shot.fade_out
        img = Image.blend(img, Image.new("RGB", (W, H), (30, 17, 12)), min(u, 1.0))
    if fin is not None:
        img = fin(img, t + shot.t0, int((t + shot.t0) * FPS))
    if caption:
        for (c0, c1, text) in shot.captions:
            if c0 <= t < c1:
                img = captions.burn(img, text, age_frames=f - int(round(c0 * FPS)), y=shot.cap_y)
    return img


def encode_shot(shot: Shot, out_path: str, fin: Finisher, *, stills: dict | None = None, crf=17):
    N = shot.nframes
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", str(crf),
           "-pix_fmt", "yuv420p", "-r", str(FPS), "-movflags", "+faststart", out_path]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for f in range(N):
        img = render_frame(shot, f, fin)
        if stills is not None and f in stills:
            img.save(stills[f])
        proc.stdin.write(img.tobytes())
    proc.stdin.close()
    proc.wait()
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed for {shot.id}")

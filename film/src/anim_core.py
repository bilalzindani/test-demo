"""Animation toolkit: tracks, easing, procedural layers, springs, F-curve baking."""
import math
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline

FPS = 24.0


class Track:
    """Shape-preserving cubic track through (frame, value) keys.

    Extremes get zero slope (natural slow-in/slow-out), intermediate keys flow
    through. Values may be scalars or vectors. Outside the key range the
    track holds its end values."""

    def __init__(self, keys):
        keys = sorted(keys, key=lambda k: k[0])
        self.f = np.array([k[0] for k in keys], dtype=float)
        self.v = np.array([np.atleast_1d(np.asarray(k[1], dtype=float)) for k in keys])
        self.scalar = np.ndim(keys[0][1]) == 0
        if len(self.f) == 1:
            self.interp = None
        else:
            self.interp = PchipInterpolator(self.f, self.v, axis=0, extrapolate=False)

    def __call__(self, fr):
        fr = np.asarray(fr, dtype=float)
        if self.interp is None:
            out = np.broadcast_to(self.v[0], fr.shape + self.v[0].shape).copy()
        else:
            out = self.interp(np.clip(fr, self.f[0], self.f[-1]))
        return out[..., 0] if self.scalar else out


class Spline:
    """C2 spline through timed 3D points (for flight paths / camera moves)."""

    def __init__(self, keys, bc='clamped'):
        keys = sorted(keys, key=lambda k: k[0])
        self.f = np.array([k[0] for k in keys], dtype=float)
        self.v = np.array([k[1] for k in keys], dtype=float)
        self.cs = CubicSpline(self.f, self.v, axis=0, bc_type=bc)

    def __call__(self, fr):
        return self.cs(np.clip(np.asarray(fr, dtype=float), self.f[0], self.f[-1]))

    def vel(self, fr):
        return self.cs(np.clip(np.asarray(fr, dtype=float), self.f[0], self.f[-1]), 1)


def smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, dtype=float) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def pulse(fr, start, attack, hold, release):
    """Smooth 0->1->0 envelope."""
    fr = np.asarray(fr, dtype=float)
    up = smoothstep(start, start + attack, fr)
    down = 1 - smoothstep(start + attack + hold, start + attack + hold + release, fr)
    return up * down


def blink(fr, at, close=2.0, hold=1.0, open_=3.5):
    """Blink curve 0..1 (1 = closed). Fast close, slower open."""
    return pulse(fr, at, close, hold, open_)


def decaying_osc(fr, start, freq_hz, amp, decay_s, phase=0.0):
    fr = np.asarray(fr, dtype=float)
    t = (fr - start) / FPS
    env = np.where(t >= 0, np.exp(-np.clip(t, 0, None) / decay_s), 0.0)
    ramp = smoothstep(0, 0.06, t)
    return amp * env * ramp * np.sin(2 * np.pi * freq_hz * t + phase)


def window(fr, a, b, edge=4.0):
    return smoothstep(a - edge, a + edge, fr) * (1 - smoothstep(b - edge, b + edge, fr))


def value_noise(fr, seed, rate_hz, octaves=2):
    """Smooth 1D noise in [-1,1] (sum of cosine-interpolated random values)."""
    rng = np.random.default_rng(seed)
    fr = np.asarray(fr, dtype=float)
    out = np.zeros_like(fr); amp = 1.0; norm = 0.0
    for o in range(octaves):
        r = rate_hz * (2 ** o) / FPS
        vals = rng.uniform(-1, 1, int(np.max(fr) * r) + 8)
        x = fr * r
        i = np.floor(x).astype(int); t = x - i
        t = t * t * (3 - 2 * t)
        out += amp * (vals[i] * (1 - t) + vals[i + 1] * t)
        norm += amp; amp *= 0.5
    return out / norm


class Spring:
    """Damped 2nd-order follower: x'' = w^2 (target - x) - 2 z w x' + force."""

    def __init__(self, hz, zeta):
        self.w = 2 * math.pi * hz; self.z = zeta

    def run(self, target, force=None, x0=None, sub=8):
        n = len(target)
        force = np.zeros(n) if force is None else np.asarray(force, dtype=float)
        x = target[0] if x0 is None else x0
        v = 0.0
        out = np.zeros(n)
        dt = 1.0 / FPS / sub
        for i in range(n):
            for s in range(sub):
                a = self.w ** 2 * (target[i] - x) - 2 * self.z * self.w * v + force[i]
                v += a * dt
                x += v * dt
            out[i] = x
        return out


# ------------------------------------------------------------------ baking
def fcurve(id_data, data_path, index=0, group=None):
    import bpy
    from bpy_extras import anim_utils
    ad = id_data.animation_data or id_data.animation_data_create()
    if ad.action is None:
        ad.action = bpy.data.actions.new(f'{id_data.name}_act')
    act = ad.action
    if ad.action_slot is None:
        try:
            slot = act.slots.new(id_type=id_data.id_type, name=id_data.name)
        except TypeError:
            slot = act.slots.new(id_data.id_type, id_data.name)
        ad.action_slot = slot
    cb = anim_utils.action_ensure_channelbag_for_slot(act, ad.action_slot)
    fc = cb.fcurves.find(data_path, index=index)
    if fc is None:
        fc = cb.fcurves.new(data_path, index=index)
    return fc


def bake(id_data, data_path, frames, values, index=0, interp='BEZIER'):
    """Write per-frame values into an F-curve in one go."""
    fc = fcurve(id_data, data_path, index)
    fc.keyframe_points.clear()
    n = len(frames)
    fc.keyframe_points.add(n)
    co = np.empty(2 * n, dtype=np.float32)
    co[0::2] = frames; co[1::2] = values
    fc.keyframe_points.foreach_set('co', co)
    for kp in fc.keyframe_points:
        kp.interpolation = interp
        kp.handle_left_type = 'AUTO_CLAMPED'; kp.handle_right_type = 'AUTO_CLAMPED'
    fc.update()
    return fc


def bake_vec(id_data, data_path, frames, values, interp='BEZIER'):
    values = np.asarray(values)
    for k in range(values.shape[1]):
        bake(id_data, data_path, frames, values[:, k], k, interp)

"""Layered ground-mist definition shared by the fog render pass and the compositor."""
import numpy as np

HALF = 12.0
# (z_bottom, z_top, density per metre); boxes overlap so density adds
BOXES = [(-0.6, 0.8, 0.30), (-0.6, 1.8, 0.10), (-0.6, 4.0, 0.045)]


def bands():
    zs = sorted(set([b[0] for b in BOXES] + [b[1] for b in BOXES]))
    out = []
    for a, b in zip(zs[:-1], zs[1:]):
        m = 0.5 * (a + b)
        out.append((a, b, sum(d for z0, z1, d in BOXES if z0 <= m < z1)))
    return out


def optical_depth(h0, k, d):
    """Integral of density along z(s) = h0 + k*s for s in [0, d] (arrays)."""
    od = np.zeros(np.broadcast(h0, k, d).shape, np.float64)
    kk = np.where(np.abs(k) < 1e-6, 1e-6, k)
    for a, b, dens in bands():
        s_a = (a - h0) / kk; s_b = (b - h0) / kk
        lo = np.minimum(s_a, s_b); hi = np.maximum(s_a, s_b)
        lo = np.clip(lo, 0, d); hi = np.clip(hi, 0, d)
        od += dens * np.maximum(hi - lo, 0)
    return od

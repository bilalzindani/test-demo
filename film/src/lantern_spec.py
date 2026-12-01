"""Shared dimensions for the lantern character (metres, Z up, front = -Y).

Used by both the texture generator and the Blender builder so that rib
shadows, eye windows and UVs line up exactly.
"""
import numpy as np

# Paper body extents (tucked into the caps at both ends)
Z0 = 0.0050          # paper bottom (inside bottom cap)
Z1 = 0.0655          # paper top (inside top cap)
R_BOT = 0.0185       # paper radius where it enters the bottom cap
R_TOP = 0.0160       # paper radius where it enters the top cap
R_MAX = 0.0345       # widest radius
T_MAX = 0.46         # normalised height of widest point
N_RIBS = 9           # ribs strictly between the caps
RIDGE_A = 0.00070    # ridge amplitude over each rib
RIDGE_SHARP = 5.0    # ridge sharpness exponent

# Eyes
EYE_R = 0.0094           # eyeball radius
EYE_T = 0.555            # normalised height of eye centre
EYE_AZ = np.radians(22)  # azimuth offset from the front for each eye
EYE_INSET = 0.0045       # eyeball centre sits this far inside the paper
EYE_SCALE_Z = 1.10       # eyes are slightly taller than wide
LID_R = 1.075            # lid shell radius (x EYE_R)
LID_T = 0.07             # lid thickness (x EYE_R)
RING_TUBE = 0.00088      # bamboo ring tube radius
RIDGE_FADE_R = 1.30      # ridges fade out within this many eye radii (just around the ring)

# Caps
BOT_CAP_R = 0.0205
BOT_CAP_H = 0.0068
TOP_CAP_R = 0.0182
TOP_CAP_Z = 0.0630
TOP_CAP_H = 0.0058
TOP_HOLE_R = 0.0098


def base_radius(t):
    """Smooth silhouette radius as a function of normalised height t in [0,1]."""
    t = np.asarray(t, dtype=np.float64)
    # asymmetric bulge: piecewise superellipse around the widest point
    lo = t < T_MAX
    s = np.where(lo, (T_MAX - t) / T_MAX, (t - T_MAX) / (1 - T_MAX))
    s = np.clip(s, 0, 1)
    r_end = np.where(lo, R_BOT, R_TOP)
    p = np.where(lo, 2.3, 2.1)
    return r_end + (R_MAX - r_end) * np.power(1 - np.power(s, p), 1 / p)


def rib_ts():
    """Normalised heights of the ribs (evenly spaced, excluding cap ends)."""
    return (np.arange(N_RIBS) + 1) / (N_RIBS + 1)


def ridge(t):
    """Ridge offset profile: sharp rounded ridges over ribs, gentle sag between."""
    ph = (np.asarray(t) * (N_RIBS + 1)) % 1.0
    c = 0.5 + 0.5 * np.cos(2 * np.pi * ph)          # 1 at ribs, 0 between
    return RIDGE_A * (np.power(c, RIDGE_SHARP) - 0.22 * (1 - c))


def edge_fade(t):
    """Ridges fade out where the paper enters the caps."""
    return np.clip(np.minimum(t / 0.06, (1 - t) / 0.06), 0, 1) ** 2


def eye_centres():
    """Eye centres (L, R) in lantern space. Front is -Y; L is +X side? No:
    character's left is screen right when facing camera; we name by +X/-X."""
    t = EYE_T
    z = Z0 + t * (Z1 - Z0)
    r = float(base_radius(t)) - EYE_INSET
    out = []
    for sgn in (+1, -1):
        az = -np.pi / 2 + sgn * EYE_AZ
        out.append(np.array([r * np.cos(az), r * np.sin(az), z]))
    return out


def eye_axes(i):
    """Forward axis of eye i: outward surface normal direction (horizontal + slight up)."""
    sgn = (+1, -1)[i]
    az = -np.pi / 2 + sgn * EYE_AZ
    f = np.array([np.cos(az), np.sin(az), 0.10])
    return f / np.linalg.norm(f)

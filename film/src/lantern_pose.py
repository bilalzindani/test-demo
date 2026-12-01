"""High-level pose controls for the lantern rig.

Bone axes (all body bones): X = world X, Y = up, Z = forward(-Y world).
Eye/lid bones: Y = eye forward, Z = eye up, X = forward x up.
"""
import math
import numpy as np
from mathutils import Vector, Matrix, Euler, Quaternion
import lantern_spec as S

DEFAULT = dict(
    x=0.0, y=0.0, z=0.0,          # root world offset (m)
    yaw=0.0,                       # root turn about world Z (rad)
    squash=1.0,                    # <1 compress, >1 stretch (lower body accordion)
    bulge=0.0,                     # extra radial bulge of lower body
    hsquash=0.0,                   # small squash of the head block (+ = flatter)
    pitch=0.0,                     # lean forward(+)/back(-) (rad)
    roll=0.0,                      # lean to world +X side (+) (rad)
    tilt_head=0.0,                 # extra head-only roll
    look=(0.0, -0.4, 0.045),       # gaze target in lantern-root space (m)
    lid_u=0.0,                     # 0 open .. 1 closed (upper)
    lid_d=0.0,                     # 0 open .. 1 closed (lower), >1 = happy squint
    lid_tilt=0.0,                  # + = sad/worried (inner corners up), - = angry
    pupil=0.50,
    h_bend=(0.0, 0.0, 0.0, 0.0),   # handle in-plane bend per bone (rad)
    h_side=(0.0, 0.0, 0.0, 0.0),   # handle sideways bend per bone (rad)
)

UPPER_OPEN, UPPER_CLOSED = math.radians(40), math.radians(-6)
LOWER_OPEN, LOWER_CLOSED = math.radians(-50), math.radians(-10)
LOWER_HAPPY = math.radians(-7)     # lid_d = 2.0 gives this (edge centre ~ +9 deg)


def lerp(a, b, t):
    return a + (b - a) * t


def apply(arm, p, eye_target_world=None):
    """Set pose bones from control dict p (missing keys use DEFAULT)."""
    q = dict(DEFAULT); q.update(p)
    pb = arm.pose.bones
    # root: world offset -> bone space (x, z, -y)
    pb['root'].location = (q['x'], q['z'], -q['y'])
    pb['root'].rotation_mode = 'XYZ'
    pb['root'].rotation_euler = (0.0, q['yaw'], 0.0)
    s = max(0.35, q['squash'])
    rad = (1.0 + 0.5 * (1.0 / math.sqrt(s) - 1.0)) * (1 + q['bulge'])
    pb['mid'].scale = (rad, s, rad)
    pb['mid'].rotation_mode = 'XYZ'
    pb['mid'].rotation_euler = (q['pitch'] * 0.2, 0.0, -q['roll'] * 0.2)
    hs = q['hsquash']
    pb['head'].scale = (1 + 0.5 * hs, 1 - hs, 1 + 0.5 * hs)
    pb['head'].rotation_mode = 'XYZ'
    pb['head'].rotation_euler = (q['pitch'] * 0.8, 0.0, -(q['roll'] * 0.8 + q['tilt_head']))
    # lids
    for i in range(2):
        au = lerp(UPPER_OPEN, UPPER_CLOSED, np.clip(q['lid_u'], 0, 1))
        ld = q['lid_d']
        ad = lerp(LOWER_OPEN, LOWER_CLOSED, np.clip(ld, 0, 1)) if ld <= 1 else lerp(LOWER_CLOSED, LOWER_HAPPY, min(ld - 1, 1))
        # keep lids from crossing
        ad = min(ad, au - math.radians(4))
        sgn = -1.0 if i == 0 else 1.0
        tilt = sgn * q['lid_tilt']
        for nm, ang in ((f'lidU.{i}', au), (f'lidD.{i}', ad)):
            b = pb[nm]; b.rotation_mode = 'XYZ'
            # lower lid tilts less than the upper
            b.rotation_euler = (ang, tilt * (1.0 if nm.startswith('lidU') else -0.4), 0.0)
    # handle
    for k in range(4):
        b = pb[f'hdl.{k}']; b.rotation_mode = 'XYZ'
        b.rotation_euler = (q['h_side'][k], 0.0, q['h_bend'][k])
    return q


def aim_eyes(arm, q, depsgraph_update):
    """Point eye bones at q['look'] (lantern-root space). Call after body pose is set
    and the view layer updated, so socket matrices are current."""
    pb = arm.pose.bones
    root_m = arm.matrix_world @ pb['root'].matrix
    # look target is expressed relative to the root, in world-aligned axes
    tgt_world = arm.matrix_world @ (pb['root'].matrix.to_translation() + Vector(q['look']))
    if 'look_world' in q and q['look_world'] is not None:
        tgt_world = Vector(q['look_world'])
    out = []
    for i in range(2):
        sm = arm.matrix_world @ pb[f'socket.{i}'].matrix
        loc = sm.inverted() @ tgt_world
        d = Vector(loc).normalized()
        yaw = math.atan2(-d.x, d.y)          # rotation about bone Z (+ toward -X)
        pitch = math.atan2(d.z, math.hypot(d.x, d.y))
        # limit range so the iris never hides behind the ring
        yaw = max(-0.55, min(0.55, yaw)); pitch = max(-0.5, min(0.5, pitch))
        e = pb[f'eye.{i}']; e.rotation_mode = 'XZY'
        e.rotation_euler = (pitch, 0.0, yaw)
        out.append((yaw, pitch))
    return out


def set_material_values(q, glow=0.0, flicker=1.0, eye_glow=0.0, centre=0.40, spread=-5.0):
    import bpy
    pm = bpy.data.materials['Paper'].node_tree.nodes
    pm['Glow'].outputs[0].default_value = glow
    pm['GlowFlicker'].outputs[0].default_value = flicker
    pm['GlowCenter'].outputs[0].default_value = centre; pm['GlowSpread'].outputs[0].default_value = spread
    lm = bpy.data.materials['LidPaper'].node_tree.nodes
    lm['Glow'].outputs[0].default_value = glow
    lm['GlowFlicker'].outputs[0].default_value = flicker
    em = bpy.data.materials['Eye'].node_tree.nodes
    em['Pupil'].outputs[0].default_value = q['pupil']
    em['EyeGlow'].outputs[0].default_value = eye_glow

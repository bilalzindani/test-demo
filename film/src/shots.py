"""All animation for 'Little Light': acting, flight paths, cameras, light cues.

Global timeline: frames 1..480 at 24 fps.
  Shot 1   1- 96  wide establishing (alone)
  Shot 2  97-216  MCU (snap! scared; tries to glow, fails)
  Shot 3 217-288  over-the-shoulder (a light appears)
  Shot 4 289-384  CU (firefly visits, enters, the lantern kindles)
  Shot 5 385-480  wide crane (happy hop, fireflies rise)
"""
import math, json
import numpy as np
from anim_core import Track, Spline, smoothstep, pulse, blink, decaying_osc, window, value_noise, Spring, FPS

F = np.arange(1, 481, dtype=float)
SHOTS = [(1, 96), (97, 216), (217, 288), (289, 384), (385, 480)]
EVENTS = {}

YAW_TURN = -0.55      # lantern turns toward the firefly's approach (front-right)


def facing(yaw):
    return np.array([math.sin(yaw), -math.cos(yaw), 0.0])


def left_of(yaw):
    return np.array([math.cos(yaw), math.sin(yaw), 0.0])


# ======================================================================= firefly
def firefly_path():
    """Hero firefly world positions (frames 225..340) + flags."""
    fdir = facing(YAW_TURN)
    face = np.array([0, 0, 0.045]) + fdir * 0.034
    hover = face + fdir * 0.040 + left_of(YAW_TURN) * 0.030 + np.array([0, 0, 0.006])
    keys = [
        (222, (-1.55, -2.05, 0.30)),
        (240, (-1.12, -1.50, 0.20)),
        (256, (-0.78, -1.02, 0.16)),
        (272, (-0.48, -0.66, 0.115)),
        (286, (-0.25, -0.38, 0.085)),
        (292, tuple(face + fdir * 0.13 + left_of(YAW_TURN) * -0.13 + np.array([0, 0, 0.030]))),
        (302, tuple(hover + fdir * 0.025 + left_of(YAW_TURN) * 0.010 + np.array([0, 0, 0.004]))),
        (307, tuple(hover + left_of(YAW_TURN) * -0.003)),
        (312, tuple(hover + left_of(YAW_TURN) * 0.004 + np.array([0, 0, 0.003]))),
        (318, tuple(face + fdir * 0.020 + left_of(YAW_TURN) * 0.016 + np.array([0, 0, 0.036]))),
        (323, (0.016, 0.004, 0.103)),
        (327, (-0.008, 0.016, 0.106)),
        (331, (-0.016, -0.006, 0.090)),
        (335, (-0.0055, -0.0040, 0.078)),
        (338, (-0.0050, -0.0035, 0.066)),
        (342, (-0.0045, -0.0030, 0.050)),
    ]
    sp = Spline(keys)
    pos = sp(F)
    # bob + wander (less when close / hovering inside the loop)
    near = 1 - smoothstep(300, 316, F) * (1 - smoothstep(316, 320, F))
    bob = 0.0045 * np.sin(2 * np.pi * 1.6 * F / FPS) * (1 - smoothstep(328, 334, F))
    wx = 0.012 * value_noise(F, 3, 0.7) * (1 - smoothstep(290, 300, F))
    wy = 0.012 * value_noise(F, 4, 0.7) * (1 - smoothstep(290, 300, F))
    hov = 0.0018 * np.sin(2 * np.pi * 2.3 * F / FPS) * window(F, 300, 314, 3)
    pos[:, 2] += bob * (0.4 + 0.6 * near) + hov
    pos[:, 0] += wx; pos[:, 1] += wy
    vel = np.gradient(pos, axis=0)
    # heading: along velocity when fast, toward the lantern face when hovering
    spd = np.linalg.norm(vel[:, :2], axis=1)
    look_face = face[None, :] - pos
    head = np.where(spd[:, None] > 0.0025, vel, look_face)
    # smooth heading
    k = np.exp(-np.linspace(-2, 2, 9) ** 2); k /= k.sum()
    head = np.stack([np.convolve(np.pad(head[:, i], 4, mode='edge'), k, mode='valid') for i in range(3)], 1)
    yaw = np.unwrap(np.arctan2(-head[:, 0], head[:, 1]) + math.pi)   # body forward is -Y
    yaw = np.convolve(np.pad(yaw, 6, mode='edge'), np.ones(13) / 13, mode='valid')
    acc = np.gradient(vel, axis=0)
    lat = np.cross(np.c_[vel[:, :2], np.zeros(len(F))], np.c_[acc[:, :2], np.zeros(len(F))])[:, 2]
    bank = np.clip(-lat * 4000, -0.6, 0.6)
    pitch = np.clip(np.arctan2(vel[:, 2], spd + 1e-6) * 0.6, -0.5, 0.5)
    vis = (F >= 222) & (F <= 344)
    glow = smoothstep(225, 231, F) * (0.85 + 0.15 * np.sin(2 * np.pi * 0.8 * (F - 225) / FPS))
    glow *= 1 - smoothstep(337, 341, F)
    fold = smoothstep(331, 336, F)
    EVENTS['firefly_on'] = 225; EVENTS['firefly_enter'] = 338
    return dict(pos=pos, yaw=yaw, bank=bank, pitch=pitch, vis=vis, glow=glow, fold=fold, face=face)


# ======================================================================= lantern
def lantern_channels(ff):
    ch = {}
    # ---------------- yaw (turning)
    ch['yaw'] = Track([(1, 0.10), (40, 0.10), (58, -0.18), (80, -0.12), (96, 0.02),
                       (100, 0.05), (106, 0.14), (128, 0.20), (140, 0.04), (180, 0.04), (216, 0.02),
                       (230, 0.02), (238, -0.25), (252, YAW_TURN), (288, YAW_TURN),
                       (384, YAW_TURN), (404, YAW_TURN), (416, YAW_TURN + 0.32), (430, YAW_TURN + 0.26), (480, YAW_TURN + 0.26)])(F)
    # ---------------- vertical hops (z) and squash
    z = np.zeros_like(F)
    # startle hop at snap (f110)
    z += Track([(110, 0), (113, 0.0), (116, 0.0075), (119, 0.0095), (122, 0.0), (140, 0.0)])(F) * window(F, 108, 125, 0.5)
    # happy hop shot 5: anticipation 396-403, airborne 404-416, land 416
    t0, t1 = 404.0, 416.0
    hop = np.where((F > t0) & (F < t1), 4 * 0.034 * (F - t0) * (t1 - F) / (t1 - t0) ** 2, 0.0)
    z += hop
    # tiny second bounce 422-428
    t2, t3 = 421.0, 427.0
    z += np.where((F > t2) & (F < t3), 4 * 0.006 * (F - t2) * (t3 - F) / (t3 - t2) ** 2, 0.0)
    ch['z'] = z
    sq = Track([(1, 0.97), (96, 0.97),
                (97, 0.96), (110, 0.96), (112, 0.91), (114, 1.13), (118, 1.08), (122, 0.80), (125, 0.86), (128, 0.83), (150, 0.84),
                (158, 0.86), (163, 1.03), (168, 0.82), (190, 0.80), (196, 0.88), (204, 0.93), (216, 0.90),
                (222, 0.90), (236, 0.96), (246, 0.88), (256, 0.89), (268, 1.04), (288, 1.02),
                (300, 0.97), (316, 1.00), (334, 0.95), (342, 0.93), (352, 1.09), (358, 1.04), (364, 1.07), (372, 1.02), (384, 1.04),
                (392, 1.03), (397, 0.96), (403, 0.76), (405, 1.16), (410, 1.08), (414, 1.04), (416, 0.98), (418, 0.76), (421, 1.03),
                (424, 1.02), (427, 0.90), (431, 1.05), (436, 0.99), (442, 1.01), (480, 1.0)])(F)
    breath = 1 + 0.010 * np.sin(2 * np.pi * (F - 1) / 52.0) * (1 - window(F, 396, 440, 4))
    ch['squash'] = sq * breath
    ch['bulge'] = np.clip(1 - ch['squash'], 0, 1) * 0.15
    ch['hsquash'] = np.clip(1 - ch['squash'], -0.2, 0.3) * 0.12
    # ---------------- pitch (lean fwd +) and roll
    ch['pitch'] = Track([(1, 0.06), (50, 0.03), (96, 0.05),
                         (97, 0.04), (110, 0.04), (114, -0.16), (120, -0.10), (126, -0.06), (150, -0.05),
                         (158, -0.04), (166, 0.04), (190, 0.05), (198, 0.10), (210, 0.17), (216, 0.18),
                         (226, 0.18), (234, 0.02), (246, -0.10), (256, -0.08), (270, 0.10), (288, 0.09),
                         (298, -0.05), (312, -0.06), (320, -0.16), (330, -0.20), (338, -0.17), (346, -0.08), (356, -0.12), (370, -0.02), (384, 0.0),
                         (396, 0.0), (402, 0.08), (406, -0.10), (412, -0.04), (416, 0.06), (420, 0.04), (428, -0.02), (480, -0.03)])(F)
    roll = Track([(1, 0.0), (96, 0.0), (216, 0.0), (288, 0.0), (312, 0.0), (318, 0.07), (326, -0.06), (334, 0.0), (384, 0.0), (480, 0.0)])(F)
    # shivers / trembles (deliberate, smooth)
    roll += decaying_osc(F, 74, 6.5, 0.030, 0.30)
    roll += decaying_osc(F, 126, 7.0, 0.018, 0.55)
    roll += decaying_osc(F, 168, 9.0, 0.010, 0.9) * window(F, 166, 190, 2)
    # joy wiggle shot 4/5
    roll += 0.05 * np.sin(2 * np.pi * 2.0 * (F - 364) / FPS) * window(F, 366, 382, 3)
    roll += 0.045 * np.sin(2 * np.pi * 2.2 * (F - 432) / FPS) * window(F, 434, 470, 5)
    ch['roll'] = roll
    # ---------------- eyelids
    lid_u = Track([(1, 0.26), (96, 0.24), (97, 0.22), (110, 0.20), (113, -0.30), (120, -0.22), (150, -0.10),
                   (158, 0.05), (161, 1.0), (186, 1.0), (192, 0.30), (200, 0.44), (216, 0.48),
                   (230, 0.46), (236, 0.0), (248, -0.25), (262, -0.05), (288, 0.0),
                   (300, -0.10), (334, -0.05), (340, 0.10), (346, -0.30), (356, -0.30), (362, 0.05), (370, 0.10), (384, 0.08),
                   (398, 0.10), (404, 0.05), (480, 0.10)])(F)
    lid_d = Track([(1, 0.10), (158, 0.10), (161, 1.0), (186, 1.0), (192, 0.15), (288, 0.10), (356, 0.05),
                   (360, 1.6), (366, 1.95), (384, 1.9), (396, 1.6), (402, 1.0), (408, 1.9), (480, 1.85)])(F)
    # blinks
    for b in (30, 88, 140, 204, 266, 307, 341, 420, 455):
        bl = blink(F, b)
        lid_u = lid_u + (1.0 - lid_u) * bl
        lid_d = np.where(lid_d < 1.0, lid_d + (1.0 - lid_d) * bl, lid_d)
    ch['lid_u'] = lid_u; ch['lid_d'] = lid_d
    ch['lid_tilt'] = Track([(1, 0.16), (96, 0.18), (110, 0.15), (114, 0.40), (150, 0.38), (158, 0.20), (161, -0.15), (186, -0.15),
                            (194, 0.40), (216, 0.44), (230, 0.40), (240, 0.10), (250, 0.32), (264, 0.06), (288, 0.04),
                            (310, 0.10), (330, 0.18), (342, 0.20), (350, -0.05), (384, 0.0), (480, 0.0)])(F)
    ch['pupil'] = Track([(1, 0.50), (110, 0.50), (113, 0.32), (140, 0.36), (160, 0.45), (230, 0.48), (245, 0.40), (262, 0.58),
                         (300, 0.60), (340, 0.56), (346, 0.66), (360, 0.64), (384, 0.58), (480, 0.58)])(F)
    # ---------------- gaze targets (world space)
    look = np.zeros((len(F), 3))
    tr = Track([(1, (-0.25, -0.30, 0.02)), (36, (-0.25, -0.30, 0.03)), (39, (0.30, -0.32, 0.06)), (56, (0.30, -0.32, 0.06)),
                (59, (-0.10, -0.40, 0.00)), (96, (-0.12, -0.40, 0.00)),
                (97, (-0.30, -0.35, 0.03)), (100, (-0.30, -0.35, 0.03)), (102, (0.25, -0.35, 0.04)), (110, (0.25, -0.35, 0.04)),
                (113, (0.45, -0.20, 0.08)), (128, (0.45, -0.20, 0.07)), (131, (-0.40, -0.25, 0.04)), (142, (-0.40, -0.25, 0.04)),
                (145, (0.35, -0.30, 0.05)), (156, (0.35, -0.30, 0.04)), (160, (0.0, -0.40, 0.05)),
                (192, (0.0, -0.40, 0.03)), (200, (0.03, -0.22, -0.03)), (226, (0.03, -0.22, -0.03))])
    look[:] = tr(F)
    # shot 3+: follow the firefly once it appears; shot 4 cross-eyed; after entry look up into the top
    ffpos = ff['pos']
    follow = smoothstep(229, 236, F) * (1 - smoothstep(338, 341, F))
    look = look * (1 - follow[:, None]) + ffpos * follow[:, None]
    up_after = Track([(338, (-0.004, -0.010, 0.12)), (346, (-0.004, -0.010, 0.12)), (352, (-0.12, -0.35, 0.07)), (370, (-0.22, -0.40, 0.05)), (480, (-0.24, -0.40, 0.05))])(F)
    aft = smoothstep(337, 341, F)
    look = look * (1 - aft[:, None]) + up_after * aft[:, None]
    # shot 5: look around at the rising fireflies
    s5 = Track([(384, (-0.22, -0.40, 0.05)), (430, (-0.25, -0.42, 0.06)), (440, (-0.30, -0.35, 0.18)), (458, (0.10, -0.40, 0.20)), (480, (0.05, -0.45, 0.22))])(F)
    w5 = smoothstep(428, 440, F)
    look = look * (1 - w5[:, None]) + s5 * w5[:, None]
    ch['look'] = look
    # ---------------- glow (inner light)
    glow = np.zeros_like(F)
    # failed ember: weak sputtering 168-196
    ember = pulse(F, 168, 6, 14, 7) * (0.55 + 0.45 * np.clip(value_noise(F, 9, 5.0, 3) * 1.6, -1, 1))
    ember *= 1 - 0.75 * smoothstep(184, 190, F) * (0.5 + 0.5 * np.sin(F * 1.7))
    glow += 0.12 * np.clip(ember, 0, None)
    # kindled: bloom 342-362 then steady with gentle life
    kind = smoothstep(341, 360, F) ** 1.4
    glow += kind * (1.0 + 0.10 * smoothstep(358, 364, F) * np.exp(-np.clip(F - 360, 0, None) / 10.0))
    life = 1 + 0.035 * value_noise(F, 12, 1.6, 2)
    ch['glow'] = glow * np.where(F > 340, life, 1.0)
    EVENTS.update(snap=110, ember_start=168, ember_die=190, kindle=342, hop_takeoff=404, hop_land=416, bounce_land=427,
                  sigh=198, blink_frames=[30, 88, 140, 204, 266, 307, 341, 420, 455])
    # ---------------- handle base pose (in-plane bend; + = perk/back, - = droop)
    hb = Track([(1, -0.18), (96, -0.18), (110, -0.16), (114, 0.30), (124, 0.05), (150, -0.05), (161, 0.22), (186, 0.22),
                (196, -0.10), (212, -0.42), (226, -0.42), (240, -0.05), (262, 0.10), (288, 0.12),
                (300, 0.10), (340, 0.05), (350, 0.38), (366, 0.30), (384, 0.25), (480, 0.22)])(F)
    ch['h_base'] = hb
    return ch


def handle_dynamics(ch):
    """Spring follow-through on the handle from body accelerations."""
    z = ch['z']; sq = ch['squash']; pitch = ch['pitch']; roll = ch['roll']
    top_z = z + 0.069 * sq                       # approx height of handle root
    az = np.gradient(np.gradient(top_z)) * FPS * FPS          # m/s^2
    apitch = np.gradient(np.gradient(pitch)) * FPS * FPS      # rad/s^2
    aroll = np.gradient(np.gradient(roll)) * FPS * FPS
    out_b = []; out_s = []
    springs = [Spring(5.0, 0.28), Spring(4.2, 0.24), Spring(3.6, 0.22), Spring(3.2, 0.20)]
    gains = [0.9, 1.2, 1.4, 1.5]
    for k in range(4):
        tgt = ch['h_base'] * (0.5 if k < 2 else 0.35)
        force = -az * 0.020 * gains[k] * 40 - apitch * 0.10 * gains[k]
        b = springs[k].run(tgt, force)
        out_b.append(b)
        s = springs[k].run(np.zeros_like(tgt), -aroll * 0.12 * gains[k])
        out_s.append(s)
    return np.array(out_b).T, np.array(out_s).T


# ======================================================================= cameras
def cameras():
    cams = []
    # Shot 1: wide low push-in
    cams.append(dict(name='Cam1', frames=SHOTS[0], lens=Track([(1, 30.0), (96, 30.0)]), fstop=5.6,
                     pos=Track([(1, (0.25, -0.62, 0.052)), (96, (0.19, -0.47, 0.046))]),
                     tgt=Track([(1, (-0.13, 0.02, 0.075)), (96, (-0.11, 0.02, 0.068))]),
                     focus=('point', np.array([0.0, 0.0, 0.04]))))
    # Shot 2: MCU 85mm, slow push
    cams.append(dict(name='Cam2', frames=SHOTS[1], lens=Track([(97, 85.0), (216, 85.0)]), fstop=4.0,
                     pos=Track([(97, (-0.215, -0.585, 0.058)), (216, (-0.190, -0.520, 0.054))]),
                     tgt=Track([(97, (0.004, 0.0, 0.052)), (216, (0.004, 0.0, 0.050))]),
                     focus=('eyes', None)))
    # Shot 3: over-the-shoulder toward the approaching firefly, rack focus
    fdir = facing(YAW_TURN); lf = left_of(YAW_TURN)
    c3 = -fdir * 0.34 + lf * 0.08 + np.array([0, 0, 0.105])
    t3 = fdir * 1.0 + lf * 0.02 + np.array([0, 0, 0.060])
    cams.append(dict(name='Cam3', frames=SHOTS[2], lens=Track([(217, 40.0), (288, 40.0)]), fstop=5.6,
                     pos=Track([(217, tuple(c3)), (288, tuple(c3 + fdir * 0.04))]),
                     tgt=Track([(217, tuple(t3)), (288, tuple(t3 * np.array([0.85, 0.85, 1.0])))]),
                     focus=('rack', None)))
    # Shot 4: CU in front of the turned lantern
    c4 = fdir * 0.42 + lf * -0.10 + np.array([0, 0, 0.050])
    cams.append(dict(name='Cam4', frames=SHOTS[3], lens=Track([(289, 60.0), (384, 60.0)]), fstop=5.6,
                     pos=Track([(289, tuple(c4)), (384, tuple(c4 * np.array([0.93, 0.93, 1.0])))]),
                     tgt=Track([(289, (0.0, 0.0, 0.054)), (330, (0.0, 0.0, 0.060)), (384, (0.0, 0.0, 0.052))]),
                     focus=('eyes', None)))
    # Shot 5: crane up and back
    c5a = fdir * 0.30 + lf * -0.22 + np.array([0, 0, 0.045])
    c5b = fdir * 0.62 + lf * -0.36 + np.array([0, 0, 0.30])
    cams.append(dict(name='Cam5', frames=SHOTS[4], lens=Track([(385, 32.0), (480, 32.0)]), fstop=5.6,
                     pos=Track([(385, tuple(c5a)), (400, tuple(c5a + (c5b - c5a) * 0.04)), (480, tuple(c5b))]),
                     tgt=Track([(385, (0.0, 0.0, 0.05)), (420, (0.0, 0.0, 0.05)), (480, (0.0, -0.05, 0.08))]),
                     focus=('point', np.array([0.0, 0.0, 0.045]))))
    return cams


# ======================================================================= background fireflies (shot 5)
def swarm(n=34, seed=5):
    rng = np.random.default_rng(seed)
    out = []
    for i in range(n):
        for _ in range(100):
            r = 0.14 + 0.9 * rng.random() ** 0.8
            a = rng.uniform(-math.pi, math.pi)
            x, y = r * math.cos(a), r * math.sin(a)
            # keep away from the shot-5 crane path (front-right of the lantern)
            cx, cy = (facing(YAW_TURN) * 0.45 + left_of(YAW_TURN) * -0.28)[:2]
            if (x - cx) ** 2 + (y - cy) ** 2 > 0.30 ** 2:
                break
        start = rng.uniform(398, 462)
        rise = rng.uniform(0.0016, 0.0042)          # m per frame
        h0 = rng.uniform(0.01, 0.05)
        ph = rng.uniform(0, 6.28)
        tt = np.clip(F - start, 0, None)
        px = x + 0.02 * np.sin(tt * 0.07 + ph)
        py = y + 0.02 * np.cos(tt * 0.06 + ph)
        pz = h0 + rise * tt + 0.006 * np.sin(tt * 0.21 + ph)
        glow = smoothstep(start, start + 10, F) * (0.75 + 0.25 * np.sin(tt * 0.33 + ph))
        out.append(dict(pos=np.stack([px, py, pz], 1), glow=glow, size=rng.uniform(0.8, 1.3), light=(i % 3 == 0)))
    return out


def all_data():
    ff = firefly_path()
    ch = lantern_channels(ff)
    hb, hs = handle_dynamics(ch)
    return dict(ff=ff, ch=ch, hb=hb, hs=hs, cams=cameras(), swarm=swarm(), events=EVENTS)


if __name__ == '__main__':
    d = all_data()
    print({k: (v.shape if hasattr(v, 'shape') else type(v)) for k, v in d['ch'].items()})
    print(json.dumps(d['events']))

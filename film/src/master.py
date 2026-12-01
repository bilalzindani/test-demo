"""Build the complete animated master scene and save it.

usage: python master.py  [out.blend]
"""
import bpy, sys, os, math, time, json
import numpy as np
from mathutils import Vector, Matrix, Euler
sys.path.insert(0, os.path.dirname(__file__))
import common as C
import scene as SC
import lantern_pose as P
import lantern_spec as LS
import anim_core as A
import shots as SH

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/home/user/film-work/master.blend'
F = SH.F
FLAME_W = 0.12          # flame point light watts at glow = 1 (also shines through the paper)
GLOW_EMIT = 2.0         # paper emission strength at glow = 1 (carries rib shadows + fibres)
FF_W = 0.020            # firefly light watts


def bake_obj_transform(ob, frames, locs, rots, interp='BEZIER'):
    A.bake_vec(ob, 'location', frames, locs, interp)
    A.bake_vec(ob, 'rotation_euler', frames, rots, interp)


def bake_hide(ob, frames, visible):
    vals = (~np.asarray(visible, bool)).astype(float)
    A.bake(ob, 'hide_render', frames, vals, 0, 'CONSTANT')
    A.bake(ob, 'hide_viewport', frames, vals, 0, 'CONSTANT')


def main():
    t0 = time.time()
    S = SC.build_all()
    sc = S['sc']; arm = S['arm']
    sc.frame_start = 1; sc.frame_end = 480
    d = SH.all_data()
    ch, ff, hb, hs = d['ch'], d['ff'], d['hb'], d['hs']
    print('built set', time.time() - t0)

    # ------------------------------------------------ lantern rig bake
    bones = [pb.name for pb in arm.pose.bones]
    rec = {n: dict(loc=[], rot=[], scl=[]) for n in bones}
    eye_mid = []
    for i, fr in enumerate(F):
        q = dict(z=ch['z'][i], yaw=ch['yaw'][i], squash=ch['squash'][i], bulge=ch['bulge'][i], hsquash=ch['hsquash'][i],
                 pitch=ch['pitch'][i], roll=ch['roll'][i], lid_u=ch['lid_u'][i], lid_d=ch['lid_d'][i],
                 lid_tilt=ch['lid_tilt'][i], pupil=ch['pupil'][i],
                 h_bend=tuple(hb[i]), h_side=tuple(hs[i]), look_world=tuple(ch['look'][i]))
        qq = P.apply(arm, q)
        bpy.context.view_layer.update()
        P.aim_eyes(arm, qq, None)
        for n in bones:
            pb = arm.pose.bones[n]
            rec[n]['loc'].append(tuple(pb.location)); rec[n]['rot'].append(tuple(pb.rotation_euler)); rec[n]['scl'].append(tuple(pb.scale))
        m0 = arm.matrix_world @ arm.pose.bones['socket.0'].matrix.to_translation()
        m1 = arm.matrix_world @ arm.pose.bones['socket.1'].matrix.to_translation()
        eye_mid.append(tuple((m0 + m1) / 2))
    eye_mid = np.array(eye_mid)
    for n in bones:
        for key, path in (('loc', 'location'), ('rot', 'rotation_euler'), ('scl', 'scale')):
            vals = np.array(rec[n][key])
            if np.ptp(vals, axis=0).max() < 1e-7 and key != 'scl':
                continue
            A.bake_vec(arm, f'pose.bones["{n}"].{path}', F, vals)
    print('baked rig', time.time() - t0)

    # ------------------------------------------------ materials & flame
    ember_phase = F < 300
    for mname in ('Paper', 'LidPaper'):
        nt = bpy.data.materials[mname].node_tree
        A.bake(nt, 'nodes["Glow"].outputs[0].default_value', F, ch['glow'] * GLOW_EMIT)
        A.bake(nt, 'nodes["GlowCenter"].outputs[0].default_value', F, np.where(ember_phase, 0.17, 0.40), 0, 'CONSTANT')
        A.bake(nt, 'nodes["GlowSpread"].outputs[0].default_value', F, np.where(ember_phase, -26.0, -5.0), 0, 'CONSTANT')
    ent = bpy.data.materials['Eye'].node_tree
    A.bake(ent, 'nodes["Pupil"].outputs[0].default_value', F, ch['pupil'])
    A.bake(ent, 'nodes["EyeGlow"].outputs[0].default_value', F, ch['glow'] * 0.06)
    kindled = F >= 340
    A.bake(S['flame'].data, 'energy', F, np.where(kindled, ch['glow'] * FLAME_W, 0.0))
    # once lit from inside, the lantern's shell no longer blocks its own light
    # (bottom cap keeps casting, so nothing leaks under the base)
    for o in bpy.data.collections['Lantern'].objects:
        if o.type == 'MESH' and o.name != 'CapBottom':
            A.bake(o, 'visible_shadow', F, (~kindled).astype(float), 0, 'CONSTANT')

    # ------------------------------------------------ hero firefly
    root = S['ff_root']
    root.rotation_mode = 'ZYX'
    root.scale = (1.3, 1.3, 1.3)
    rots = np.stack([ff['pitch'], ff['bank'], ff['yaw']], 1)     # X=pitch, Y=bank, Z=yaw
    bake_obj_transform(root, F, ff['pos'], rots)
    for o in [root] + list(root.children_recursive):
        if o.type in ('MESH', 'LIGHT'):
            bake_hide(o, F, ff['vis'])
    near = A.smoothstep(286, 292, F)          # close-ups: a gentler tail so the bug itself reads
    tail = (30.0 * (1 - near) + 9.0 * near) * ff['glow']
    A.bake(bpy.data.materials['FireflyTail'].node_tree, 'nodes["TailGlow"].outputs[0].default_value', F, tail)
    A.bake(S['ff_light'].data, 'energy', F, FF_W * ff['glow'] * (1 - 0.55 * near))
    for w in S['ff_wings']:
        side = 1 if w.name.endswith('1') else -1
        A.bake(w, 'rotation_euler', F, side * 1.25 * ff['fold'], 2)
        # flap fades out as the wings fold (restricted range on the generator modifier)
        fc = A.fcurve(w, 'rotation_euler', 1)
        for m in fc.modifiers:
            m.use_restricted_range = True; m.frame_start = 200; m.frame_end = 336
            m.blend_in = 0; m.blend_out = 5
    print('baked firefly', time.time() - t0)

    # ------------------------------------------------ swarm (shot 5)
    sm, snt = C.new_mat('SwarmGlow')
    so = C.N(snt, 'ShaderNodeOutputMaterial', (600, 0))
    em = C.N(snt, 'ShaderNodeEmission', (300, 0)); em.inputs['Color'].default_value = (1.0, 0.70, 0.24, 1)
    at = C.N(snt, 'ShaderNodeAttribute', (0, 0)); at.attribute_type = 'OBJECT'; at.attribute_name = 'glow'
    mul = C.N(snt, 'ShaderNodeMath', (150, 0), prop_operation='MULTIPLY'); mul.inputs[1].default_value = 45.0
    C.L(snt, at, mul, 'Fac', 0); C.L(snt, mul, em, 0, 'Strength'); C.L(snt, em, so, 0, 'Surface')
    swc = C.collection('Swarm')
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0011, segments=16, ring_count=10)
    orb = bpy.context.object; orb.name = 'SwarmOrbMesh'; orb.data.materials.append(sm)
    orb_me = orb.data; bpy.data.objects.remove(orb)
    vis5 = F >= 396
    for k, s in enumerate(d['swarm']):
        o = bpy.data.objects.new(f'Swarm{k}', orb_me); swc.objects.link(o)
        o.scale = (s['size'],) * 3
        o['glow'] = 0.0
        A.bake_vec(o, 'location', F, s['pos'])
        A.bake(o, '["glow"]', F, s['glow'])
        bake_hide(o, F, vis5 & (s['glow'] > 0.001))
        o.visible_shadow = False
        if s['light']:
            ld = bpy.data.lights.new(f'SwarmL{k}', 'POINT'); ld.color = (1.0, 0.72, 0.28); ld.shadow_soft_size = 0.002
            lo = bpy.data.objects.new(f'SwarmL{k}', ld); swc.objects.link(lo); lo.parent = o
            A.bake(ld, 'energy', F, 0.010 * s['glow'])
            bake_hide(lo, F, vis5 & (s['glow'] > 0.001))
    print('baked swarm', time.time() - t0)

    # ------------------------------------------------ cameras + markers
    eye_objs = [bpy.data.objects['Eye.0'], bpy.data.objects['Eye.1']]
    lantern_objs = [o for o in bpy.data.collections['Lantern'].objects if o.type == 'MESH']
    cam_objs = []
    for c in d['cams']:
        cam = SC.make_camera(c['name'], 50, c['fstop'])
        cam.rotation_mode = 'XYZ'
        a, b = c['frames']
        fr = F[(F >= a - 2) & (F <= b + 2)]
        pos = c['pos'](fr); tgt = c['tgt'](fr)
        rots = []
        for p, t in zip(pos, tgt):
            dvec = Vector(t) - Vector(p)
            rots.append(tuple(dvec.to_track_quat('-Z', 'Y').to_euler()))
        rots = np.unwrap(np.array(rots), axis=0)
        bake_obj_transform(cam, fr, pos, rots)
        A.bake(cam.data, 'lens', fr, c['lens'](fr))
        kind, pt = c['focus']
        idx = (fr - 1).astype(int).clip(0, 479)
        if kind == 'point':
            fp = np.repeat(pt[None], len(fr), 0)
        elif kind == 'eyes':
            fp = eye_mid[idx]
        else:   # rack: lantern back -> firefly
            back = eye_mid[idx] - SH.facing(SH.YAW_TURN) * 0.03 + np.array([0, 0, 0.02])
            w = A.smoothstep(236, 252, fr)[:, None]
            fp = back * (1 - w) + ff['pos'][idx] * w
        fd = np.linalg.norm(fp - pos, axis=1)
        # distance along camera axis
        axis = (tgt - pos) / np.linalg.norm(tgt - pos, axis=1, keepdims=True)
        fd = np.sum((fp - pos) * axis, axis=1)
        A.bake(cam.data, 'dof.focus_distance', fr, fd)
        mk = sc.timeline_markers.new(c['name'], frame=a); mk.camera = cam
        cam_objs.append(cam)
    sc.camera = cam_objs[0]
    lens_pf = np.zeros(len(F))
    for c in d['cams']:
        a, b = c['frames']
        m = (F >= a) & (F <= b)
        lens_pf[m] = c['lens'](F[m])
    np.save('/home/user/film-work/lens.npy', lens_pf)
    cams_pf = np.zeros((len(F), 12))
    for c, cam in zip(d['cams'], cam_objs):
        a, b = c['frames']
        for fr_ in range(a, b + 1):
            sc.frame_set(fr_)
            mw = cam.matrix_world
            cams_pf[fr_ - 1, :9] = np.array(mw.to_3x3()).ravel()
            cams_pf[fr_ - 1, 9:] = tuple(mw.translation)
    np.save('/home/user/film-work/cams.npy', cams_pf)
    sc.frame_set(1)

    # ------------------------------------------------ per-shot light rigs
    def area(name, size, color):
        ld = bpy.data.lights.new(name, 'AREA'); ld.size = size; ld.color = color; ld.energy = 0.0
        ob = bpy.data.objects.new(name, ld); sc.collection.objects.link(ob); return ob
    rim = area('RimLight', 0.06, (0.62, 0.76, 1.0))
    eyel = area('EyeLight', 0.012, (0.85, 0.92, 1.0))
    # narrow beams instead of light linking: the rim is a soft 'moonbeam' kick on the
    # lantern, the eye light is tiny and dim (it exists for the catchlight reflection)
    rim.data.spread = math.radians(28)
    eyel.data.spread = math.radians(20)
    rim_e = np.zeros_like(F); eye_e = np.zeros_like(F)
    rim_pos = np.zeros((len(F), 3)); eye_pos = np.zeros((len(F), 3))
    shot_rim = {0: 0.04, 1: 0.06, 2: 0.03, 3: 0.05, 4: 0.03}
    shot_eye = {0: 0.015, 1: 0.035, 2: 0.0, 3: 0.03, 4: 0.012}
    for si, c in enumerate(d['cams']):
        a, b = c['frames']
        m = (F >= a) & (F <= b)
        cp = c['pos'](F[m])
        lan = np.array([0, 0, 0.045])
        v = cp - lan; v[:, 2] = 0; v /= np.linalg.norm(v, axis=1, keepdims=True)
        rim_pos[m] = lan - v * 0.16 + np.array([0, 0, 0.11]) + np.cross(v, [0, 0, 1]) * 0.05
        eye_pos[m] = cp + np.array([0, 0, 0.03]) - v * 0.05
        rim_e[m] = shot_rim[si]; eye_e[m] = shot_eye[si]
    for lo, pos, en in ((rim, rim_pos, rim_e), (eyel, eye_pos, eye_e)):
        rots = []
        for p in pos:
            dv = Vector((0, 0, 0.045)) - Vector(p)
            rots.append(tuple(dv.to_track_quat('-Z', 'Y').to_euler()))
        A.bake_vec(lo, 'location', F, pos, 'CONSTANT')
        A.bake_vec(lo, 'rotation_euler', F, np.unwrap(np.array(rots), axis=0), 'CONSTANT')
        A.bake(lo.data, 'energy', F, en, 0, 'CONSTANT')

    # per-shot moon direction (classic key-light cheat): always behind the subject
    moon = S['moon']; moon.rotation_mode = 'XYZ'
    moon_az = {0: 140, 1: 140, 2: 215, 3: 80, 4: 60}; moon_el = {0: 28, 1: 28, 2: 22, 3: 30, 4: 32}
    mrot = np.zeros((len(F), 3))
    for si, c in enumerate(d['cams']):
        a, b = c['frames']
        el, az = math.radians(moon_el[si]), math.radians(moon_az[si])
        dv = Vector((-math.cos(el) * math.cos(az), -math.cos(el) * math.sin(az), -math.sin(el)))
        mrot[(F >= a) & (F <= b)] = tuple(dv.to_track_quat('-Z', 'Y').to_euler())
    A.bake_vec(moon, 'rotation_euler', F, mrot, 'CONSTANT')
    flame_col = (1.0, 0.46, 0.15)
    S['flame'].data.color = flame_col

    # events for the sound team (me)
    os.makedirs('/home/user/film-work', exist_ok=True)
    with open('/home/user/film-work/events.json', 'w') as fh:
        json.dump(d['events'], fh)
    np.save('/home/user/film-work/glow.npy', ch['glow'])
    np.save('/home/user/film-work/ffpos.npy', ff['pos'])
    sc.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=False)
    print('saved', OUT, time.time() - t0)


if __name__ == '__main__':
    main()

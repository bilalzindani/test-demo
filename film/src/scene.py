"""Assemble the full set: environment, lantern, firefly, lights, cameras."""
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(__file__))
import common as C
import build_env as E
import build_lantern as BL
import build_firefly as BF
import lantern_pose as P


def look_at(ob, loc, tgt, roll=0.0):
    ob.location = Vector(loc)
    d = Vector(tgt) - Vector(loc)
    q = d.to_track_quat('-Z', 'Y')
    ob.rotation_euler = (q @ Matrix.Rotation(roll, 4, 'Z').to_quaternion()).to_euler() if roll else q.to_euler()


def make_camera(name, lens=50.0, fstop=4.0, sensor=36.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens; cd.sensor_width = sensor; cd.sensor_fit = 'HORIZONTAL'
    cd.clip_start = 0.003; cd.clip_end = 60.0
    cd.dof.use_dof = True; cd.dof.aperture_fstop = fstop; cd.dof.aperture_blades = 7; cd.dof.aperture_rotation = 0.3
    ob = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def exclude_from_light(light_ob, objects, name):
    """Shadow-link: listed objects do not block light_ob."""
    coll = bpy.data.collections.new(name)
    for o in objects:
        coll.objects.link(o)
    light_ob.light_linking.blocker_collection = coll
    for co in coll.collection_objects:
        co.light_linking.link_state = 'EXCLUDE'
    return coll


def receivers_exclude(light_ob, objects, name):
    coll = bpy.data.collections.new(name)
    for o in objects:
        coll.objects.link(o)
    light_ob.light_linking.receiver_collection = coll
    for co in coll.collection_objects:
        co.light_linking.link_state = 'EXCLUDE'
    return coll


def render_settings(sc, res=(1920, 804), spp=16, preview=False):
    sc.render.engine = 'CYCLES'
    cy = sc.cycles
    cy.device = 'CPU'
    cy.samples = spp
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.05
    cy.adaptive_min_samples = 4
    cy.use_denoising = True
    cy.denoiser = 'OPENIMAGEDENOISE'
    cy.denoising_prefilter = 'ACCURATE'
    try:
        cy.denoising_quality = 'BALANCED'
    except Exception:
        pass
    cy.max_bounces = 5; cy.diffuse_bounces = 2; cy.glossy_bounces = 2
    cy.transmission_bounces = 2; cy.volume_bounces = 0; cy.transparent_max_bounces = 4
    cy.sample_clamp_indirect = 4.0
    cy.sample_clamp_direct = 20.0
    cy.use_light_tree = True
    cy.seed = 7
    cy.use_animated_seed = False
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.use_motion_blur = not preview
    sc.render.motion_blur_shutter = 0.5
    sc.render.use_persistent_data = True
    sc.render.film_transparent = False
    sc.render.fps = 24
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0


def build_all():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    render_settings(sc)
    E.setup_world(sc)
    moon = E.add_moon(sc)
    env = E.build()
    arm = BL.build()
    ff_root, ff_parts, ff_wings, ff_light = BF.build()
    BF.set_wing_flap(ff_wings)
    for w in ff_wings:
        w.cycles.motion_steps = 4 if hasattr(w.cycles, 'motion_steps') else 1
    lantern_meshes = [o for o in bpy.data.collections['Lantern'].objects if o.type == 'MESH']
    # Burley SSS everywhere: visually equivalent at this scale, ~7% faster than random walk
    for m in bpy.data.materials:
        if m.node_tree:
            for n in m.node_tree.nodes:
                if n.bl_idname == 'ShaderNodeBsdfPrincipled':
                    n.subsurface_method = 'BURLEY'
    # inner flame light: lantern body must not block it, and it should not light the lantern itself
    fld = bpy.data.lights.new('Flame', 'POINT'); fld.energy = 0.0; fld.color = (1.0, 0.55, 0.20); fld.shadow_soft_size = 0.010
    flame = bpy.data.objects.new('Flame', fld); bpy.data.collections['Lantern'].objects.link(flame)
    flame.parent = arm; flame.parent_type = 'BONE'; flame.parent_bone = 'head'
    bpy.context.view_layer.update()
    flame.matrix_world = Matrix.Translation((0, 0, 0.030))
    # no light linking (it costs ~16% render time): the firefly is tiny, so its
    # parts simply do not cast shadows; the lantern's shadow casting is keyed per shot.
    for o in ff_parts:
        o.visible_shadow = False
    return dict(sc=sc, arm=arm, moon=moon, flame=flame, ff_root=ff_root, ff_light=ff_light, ff_wings=ff_wings)


if __name__ == '__main__':
    t0 = time.time()
    S = build_all()
    sc = S['sc']
    print('built in', time.time() - t0)
    q = P.apply(S['arm'], {})
    bpy.context.view_layer.update(); P.aim_eyes(S['arm'], q, None)
    cam = make_camera('TestCam', 35, 2.8)
    look_at(cam, (0.20, -0.52, 0.055), (-0.01, 0.0, 0.045))
    cam.data.dof.focus_distance = (Vector((0.20, -0.52, 0.055)) - Vector((0, 0, 0.04))).length
    sc.camera = cam
    S['ff_root'].location = (0.06, -0.12, 0.09)
    out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/home/user/film-work/review/env_test.png'
    sc.render.resolution_x, sc.render.resolution_y = 960, 402
    sc.cycles.samples = 24
    sc.view_settings.exposure = 3.0
    sc.render.filepath = out
    t = time.time(); bpy.ops.render.render(write_still=True); print('render', time.time() - t)
    bpy.ops.wm.save_as_mainfile(filepath='/home/user/film-work/env_test.blend')

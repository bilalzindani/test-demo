"""Character look-dev: studio turnaround + expression tests."""
import bpy, sys, os, math, time
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import common as C
import build_lantern as B
import lantern_pose as P
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/home/user/film-work/review'
SPP = int(sys.argv[sys.argv.index('--') + 2]) if '--' in sys.argv and len(sys.argv) > sys.argv.index('--') + 2 else 48
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 2; sc.cycles.glossy_bounces = 2; sc.cycles.transmission_bounces = 4
sc.render.resolution_x = 960; sc.render.resolution_y = 540
sc.view_settings.view_transform = 'AgX' if 'AgX' in [e.identifier for e in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
w = bpy.data.worlds.new('W'); sc.world = w
w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.022, 0.026, 1)
arm = B.build()
# backdrop
bpy.ops.mesh.primitive_plane_add(size=2.0, location=(0, 0.25, 0))
bd = bpy.context.object
mod = bd.modifiers.new('s', 'SUBSURF')
m, nt = C.new_mat('Backdrop')
b = C.N(nt, 'ShaderNodeBsdfPrincipled', (0, 0)); b.inputs['Base Color'].default_value = C.srgb(0.32, 0.33, 0.35); b.inputs['Roughness'].default_value = 0.8
o = C.N(nt, 'ShaderNodeOutputMaterial', (300, 0)); C.L(nt, b, o, 0, 'Surface')
bd.data.materials.append(m)
def area(name, loc, target, size, energy, color):
    ld = bpy.data.lights.new(name, 'AREA'); ld.size = size; ld.energy = energy; ld.color = color
    ob = bpy.data.objects.new(name, ld); sc.collection.objects.link(ob); ob.location = loc
    d = Vector(target) - Vector(loc); ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob
area('Key', (-0.18, -0.22, 0.20), (0, 0, 0.04), 0.10, 0.55, (1.0, 0.93, 0.85))
area('Rim', (0.16, 0.20, 0.16), (0, 0, 0.05), 0.08, 0.9, (0.75, 0.85, 1.0))
area('Fill', (0.25, -0.20, 0.05), (0, 0, 0.04), 0.15, 0.12, (0.9, 0.95, 1.0))
cam_d = bpy.data.cameras.new('Cam'); cam = bpy.data.objects.new('Cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
cam_d.lens = 85; cam_d.dof.use_dof = True; cam_d.dof.aperture_fstop = 8.0
def look(cam, loc, tgt):
    cam.location = loc; d = Vector(tgt) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); cam_d.dof.focus_distance = d.length
views = {
    'front': ((0.0, -0.42, 0.06), (0, 0, 0.047)),
    'three_q': ((-0.28, -0.32, 0.075), (0, 0, 0.047)),
    'side': ((0.42, -0.02, 0.06), (0, 0, 0.047)),
    'back': ((0.12, 0.40, 0.09), (0, 0, 0.05)),
}
which = os.environ.get('VIEWS', 'front,three_q,side,back').split(',')
expr = os.environ.get('EXPR', 'neutral')
EX = {
    'neutral': dict(),
    'scared': dict(squash=0.82, bulge=0.02, lid_u=-0.15, lid_tilt=0.30, pupil=0.32, pitch=-0.12, h_bend=(0.25, 0.25, 0.2, 0.1)),
    'sad': dict(lid_u=0.42, lid_tilt=0.38, pitch=0.18, look=(0.0, -0.2, -0.02), h_bend=(-0.35, -0.35, -0.25, -0.1)),
    'happy': dict(lid_d=1.9, lid_u=0.0, pupil=0.58, squash=1.06, pitch=-0.06, h_bend=(0.15, 0.1, 0.05, 0.0)),
    'closed': dict(lid_u=1.0, lid_d=1.0),
    'wonder': dict(lid_u=-0.1, pupil=0.66, squash=1.08, pitch=-0.10, look=(0.0, -0.15, 0.16)),
}
q = P.apply(arm, EX[expr])
bpy.context.view_layer.update()
P.aim_eyes(arm, q, None)
glow = float(os.environ.get('GLOW', '0'))
P.set_material_values(q, glow=glow, eye_glow=glow * 0.05)
if glow > 0:
    ld = bpy.data.lights.new('Flame', 'POINT'); ld.energy = 0.6 * glow; ld.color = (1.0, 0.55, 0.2); ld.shadow_soft_size = 0.008
    fl = bpy.data.objects.new('Flame', ld); sc.collection.objects.link(fl); fl.location = (0, 0, 0.03)
    for o in bpy.data.objects:
        if o.name.startswith(('Lantern', 'Cap', 'Eye', 'Lid', 'Handle', 'Grommet')):
            pass
    # the lantern's own parts should not block or receive this light
    lk = bpy.data.collections.new('LanternBlock')
    for o in bpy.data.collections['Lantern'].objects:
        if o.type == 'MESH': lk.objects.link(o)
    fl.light_linking.blocker_collection = lk
bpy.context.view_layer.update()
for v in which:
    look(cam, *views[v])
    sc.render.filepath = f'{OUT}/lantern_{expr}_{v}{"_lit" if glow else ""}.png'
    t = time.time(); bpy.ops.render.render(write_still=True); print('rendered', v, time.time() - t)

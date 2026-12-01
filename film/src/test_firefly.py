import bpy, sys, os, math, time
sys.path.insert(0, os.path.dirname(__file__))
import common as C, build_firefly as F
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True
sc.render.resolution_x = 960; sc.render.resolution_y = 540; sc.render.use_motion_blur = True
w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.01, 0.012, 0.02, 1)
root, parts, wings, light = F.build()
F.set_wing_flap(wings)
for wo in wings:
    wo.cycles.motion_steps = 4
root.rotation_euler = (0, 0, math.radians(-35))
def area(name, loc, target, size, energy, color):
    ld = bpy.data.lights.new(name, 'AREA'); ld.size = size; ld.energy = energy; ld.color = color
    ob = bpy.data.objects.new(name, ld); sc.collection.objects.link(ob); ob.location = loc
    d = Vector(target) - Vector(loc); ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
area('Key', (-0.05, -0.06, 0.06), (0, 0, 0), 0.03, 0.08, (1.0, 0.95, 0.9))
area('Rim', (0.05, 0.06, 0.04), (0, 0, 0), 0.03, 0.10, (0.7, 0.8, 1.0))
cam_d = bpy.data.cameras.new('Cam'); cam = bpy.data.objects.new('Cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
cam_d.lens = 100; cam_d.clip_start = 0.002; cam.location = (-0.03, -0.075, 0.025)
d = Vector((0, 0.001, 0)) - cam.location; cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
for f in (1, 5):
    sc.frame_set(f)
    sc.render.filepath = f'/home/user/film-work/review/firefly_{f}.png'
    t = time.time(); bpy.ops.render.render(write_still=True); print('rendered', f, time.time() - t)

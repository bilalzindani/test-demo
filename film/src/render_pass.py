"""Render a pass of the master scene.

usage: python render_pass.py -- MODE START END STEP OUTDIR [SPP] [SCALE]
MODE: preview | beauty | fog
"""
import bpy, sys, os, time, math
sys.path.insert(0, os.path.dirname(__file__))

args = sys.argv[sys.argv.index('--') + 1:]
mode, start, end, step, outdir = args[0], int(args[1]), int(args[2]), int(args[3]), args[4]
spp = int(args[5]) if len(args) > 5 else None
scale = float(args[6]) if len(args) > 6 else None
MASTER = os.environ.get('MASTER', '/home/user/film-work/master.blend')

FOG_DENSITY = 0.42
FOG_COLOR = (1.0, 1.0, 1.0)
FOG_ANISO = 0.55

bpy.ops.wm.open_mainfile(filepath=MASTER)
sc = bpy.context.scene
vl = sc.view_layers[0]
os.makedirs(outdir, exist_ok=True)
sc.frame_start, sc.frame_end, sc.frame_step = start, end, step
cy = sc.cycles
cy.device = 'CPU'
sc.render.use_persistent_data = True
thr = int(os.environ.get('THREADS', '0'))
if thr:
    sc.render.threads_mode = 'FIXED'; sc.render.threads = thr
else:
    sc.render.threads_mode = 'AUTO'


def multilayer_exr(depth=True):
    s = sc.render.image_settings
    s.media_type = 'MULTI_LAYER_IMAGE'
    s.file_format = 'OPEN_EXR_MULTILAYER'
    s.color_depth = '16' if not depth else '32'
    s.exr_codec = 'ZIP'
    vl.use_pass_z = depth


if mode == 'preview':
    sc.render.resolution_x, sc.render.resolution_y = int(1920 * (scale or 1 / 3)), int(804 * (scale or 1 / 3))
    cy.samples = spp or 6
    cy.adaptive_threshold = 0.08
    sc.render.use_motion_blur = False
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.exposure = 2.3
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = os.path.join(outdir, '####')
elif mode == 'beauty':
    sc.render.resolution_x, sc.render.resolution_y = int(1920 * (scale or 1)), int(804 * (scale or 1))
    cy.samples = spp or 16
    sc.render.use_motion_blur = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.exposure = 0.0
    multilayer_exr(True)
    sc.render.filepath = os.path.join(outdir, '####')
elif mode == 'fog':
    sc.render.resolution_x, sc.render.resolution_y = int(1920 * (scale or 0.25)), int(804 * (scale or 0.25))
    cy.samples = spp or 16
    cy.adaptive_threshold = 0.05
    sc.render.use_motion_blur = False
    cy.max_bounces = 1; cy.diffuse_bounces = 0; cy.glossy_bounces = 0; cy.transmission_bounces = 0
    cy.volume_bounces = 0; cy.transparent_max_bounces = 4
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.exposure = 0.0
    # every surface becomes black (still occludes camera rays and casts shadows);
    # only the canopy keeps its leaf cut-out so moonlight shafts form.
    black = bpy.data.materials.new('FogBlack')
    black.use_nodes = True
    bnt = black.node_tree
    for n in list(bnt.nodes):
        bnt.nodes.remove(n)
    o = bnt.nodes.new('ShaderNodeOutputMaterial'); d = bnt.nodes.new('ShaderNodeBsdfDiffuse')
    d.inputs['Color'].default_value = (0, 0, 0, 1)
    bnt.links.new(d.outputs[0], o.inputs['Surface'])
    for ob in bpy.data.objects:
        if ob.type != 'MESH' or ob.name == 'Canopy':
            continue
        for slot in ob.material_slots:
            slot.link = 'OBJECT'
            slot.material = black
        if not ob.material_slots:
            ob.data.materials.append(black)
    # the moss instancer: replace tuft materials too
    for m in bpy.data.materials:
        if m.name in ('Moss', 'SwarmGlow'):
            nt = m.node_tree
            out = [n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial'][0]
            d2 = nt.nodes.new('ShaderNodeBsdfDiffuse'); d2.inputs['Color'].default_value = (0, 0, 0, 1)
            nt.links.new(d2.outputs[0], out.inputs['Surface'])
    # cheat lights (rim / catchlight) must not light the atmosphere
    for nm in ('RimLight', 'EyeLight'):
        ob = bpy.data.objects.get(nm)
        if ob:
            ob.data.animation_data_clear(); ob.data.energy = 0.0; ob.hide_render = True
    # finite layered ground mist (an infinite world volume would extinguish the moon)
    w = sc.world; nt = w.node_tree
    for n in nt.nodes:
        if n.bl_idname == 'ShaderNodeBackground':
            n.inputs['Strength'].default_value = 0.0      # fog pass = in-scatter only
    import fog_layers as FL
    for k, (z0, z1, dens) in enumerate(FL.BOXES):
        me = bpy.data.meshes.new(f'FogBox{k}')
        X = FL.HALF
        vs = [(-X, -X, z0), (X, -X, z0), (X, X, z0), (-X, X, z0), (-X, -X, z1), (X, -X, z1), (X, X, z1), (-X, X, z1)]
        fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        me.from_pydata(vs, [], fs); me.update()
        ob = bpy.data.objects.new(f'FogBox{k}', me); sc.collection.objects.link(ob)
        mat = bpy.data.materials.new(f'FogMat{k}'); mat.use_nodes = True
        mnt = mat.node_tree
        for n in list(mnt.nodes):
            mnt.nodes.remove(n)
        mo = mnt.nodes.new('ShaderNodeOutputMaterial'); pv = mnt.nodes.new('ShaderNodeVolumePrincipled')
        pv.inputs['Density'].default_value = dens
        pv.inputs['Color'].default_value = (1, 1, 1, 1)
        pv.inputs['Anisotropy'].default_value = FOG_ANISO
        mnt.links.new(pv.outputs[0], mo.inputs['Volume'])
        me.materials.append(mat)
    multilayer_exr(True)
    sc.render.filepath = os.path.join(outdir, '####')

t = time.time()
flist = os.environ.get('FRAMES')
if flist:
    fr = [int(x) for x in flist.split(',')]
    base = sc.render.filepath
    for f_ in fr:
        sc.frame_set(f_)
        sc.render.filepath = base.replace('####', f'{f_:04d}')
        t1 = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'FRAME {f_} {time.time() - t1:.1f}s', flush=True)
    n = len(fr)
else:
    bpy.ops.render.render(animation=True)
    n = len(range(start, end + 1, step))
print(f'PASS {mode} frames={n} total={time.time() - t:.1f}s per_frame={(time.time() - t) / n:.2f}s')

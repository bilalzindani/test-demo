"""Hero firefly: stylised, ~13 mm long. Canonical frame: forward -Y, up +Z.
Root is an Empty 'Firefly' (animate its transform); wings flap via sine F-curve
modifiers so they are correct at sub-frame times for motion blur."""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(__file__))
import common as C


def ellipsoid(name, centre, radii, nu=48, nv=32, deform=None):
    th = np.linspace(0, np.pi, nv); ph = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    TH, PH = np.meshgrid(th, ph, indexing='ij')
    X = np.sin(TH) * np.cos(PH); Y = np.sin(TH) * np.sin(PH); Z = np.cos(TH)
    P = np.stack([X * radii[0], Y * radii[1], Z * radii[2]], -1)
    if deform is not None:
        P = deform(P, TH, PH)
    P = P + np.array(centre)
    faces = C.grid_faces(nv, nu, wrap_cols=True)
    uvs = []
    for i in range(nv - 1):
        for j in range(nu):
            uvs += [(j / nu, i / (nv - 1)), ((j + 1) / nu, i / (nv - 1)), ((j + 1) / nu, (i + 1) / (nv - 1)), (j / nu, (i + 1) / (nv - 1))]
    return C.mesh_from_arrays(name, P.reshape(-1, 3), faces, uvs)


def add_attr(me, name, vals):
    at = me.attributes.new(name, 'FLOAT', 'POINT')
    at.data.foreach_set('value', np.asarray(vals, dtype=np.float32))


# ---------------------------------------------------------------- materials
def mat_chitin(name='Chitin', col=(0.035, 0.028, 0.024)):
    m, nt = C.new_mat(name)
    o = C.N(nt, 'ShaderNodeOutputMaterial', (600, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (300, 0), Roughness=0.36)
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Coat Weight'].default_value = 0.5; b.inputs['Coat Roughness'].default_value = 0.12
    nz = C.N(nt, 'ShaderNodeTexNoise', (-200, -200), Scale=4000.0, Detail=4.0)
    bump = C.N(nt, 'ShaderNodeBump', (100, -200), Strength=0.25, Distance=0.00002)
    C.L(nt, nz, bump, 'Fac', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, o, 0, 'Surface')
    return m


def mat_pronotum():
    m, nt = C.new_mat('Pronotum')
    o = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0), Roughness=0.32)
    b.inputs['Coat Weight'].default_value = 0.6; b.inputs['Coat Roughness'].default_value = 0.08
    b.inputs['Subsurface Weight'].default_value = 0.15; b.inputs['Subsurface Scale'].default_value = 0.0003
    tc = C.N(nt, 'ShaderNodeTexCoord', (-700, 0))
    # dark spot: ellipse in object XY around pronotum centre
    mp = C.N(nt, 'ShaderNodeMapping', (-500, 0)); mp.inputs['Location'].default_value = (0, 0.0028, 0)
    mp.inputs['Scale'].default_value = (1 / 0.0010, 1 / 0.0016, 1.0)
    C.L(nt, tc, mp, 'Object', 0)
    sep = C.N(nt, 'ShaderNodeSeparateXYZ', (-300, 0)); C.L(nt, mp, sep, 0, 0)
    cx = C.N(nt, 'ShaderNodeCombineXYZ', (-150, 0)); C.L(nt, sep, cx, 'X', 'X'); C.L(nt, sep, cx, 'Y', 'Y')
    ln = C.N(nt, 'ShaderNodeVectorMath', (0, 0), prop_operation='LENGTH'); C.L(nt, cx, ln, 0, 0)
    mr = C.N(nt, 'ShaderNodeMapRange', (150, 0), From_Min=0.8, From_Max=1.1, To_Min=1.0, To_Max=0.0); C.L(nt, ln, mr, 'Value', 'Value')
    mix = C.N(nt, 'ShaderNodeMixRGB', (320, 100), prop_blend_type='MIX'); C.L(nt, mr, mix, 0, 'Fac')
    mix.inputs['Color1'].default_value = C.srgb(0.90, 0.50, 0.40); mix.inputs['Color2'].default_value = C.srgb(0.07, 0.04, 0.035)
    C.L(nt, mix, b, 0, 'Base Color'); C.L(nt, b, o, 0, 'Surface')
    return m


def mat_elytra():
    m, nt = C.new_mat('Elytra')
    o = C.N(nt, 'ShaderNodeOutputMaterial', (700, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (400, 0), Roughness=0.34)
    b.inputs['Coat Weight'].default_value = 0.6; b.inputs['Coat Roughness'].default_value = 0.1
    at = C.N(nt, 'ShaderNodeAttribute', (-200, 100)); at.attribute_name = 'margin'
    mix = C.N(nt, 'ShaderNodeMixRGB', (150, 100), prop_blend_type='MIX'); C.L(nt, at, mix, 'Fac', 'Fac')
    mix.inputs['Color1'].default_value = C.srgb(0.08, 0.06, 0.05); mix.inputs['Color2'].default_value = C.srgb(0.85, 0.70, 0.42)
    C.L(nt, mix, b, 0, 'Base Color')
    nz = C.N(nt, 'ShaderNodeTexNoise', (-200, -200), Scale=2500.0, Detail=3.0)
    bump = C.N(nt, 'ShaderNodeBump', (150, -200), Strength=0.3, Distance=0.00002)
    C.L(nt, nz, bump, 'Fac', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, o, 0, 'Surface')
    return m


def mat_abdomen():
    m, nt = C.new_mat('FireflyTail')
    o = C.N(nt, 'ShaderNodeOutputMaterial', (900, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (600, 0), Roughness=0.4)
    b.inputs['Subsurface Weight'].default_value = 0.3; b.inputs['Subsurface Scale'].default_value = 0.0005
    at = C.N(nt, 'ShaderNodeAttribute', (-300, 100)); at.attribute_name = 'lantern'
    mix = C.N(nt, 'ShaderNodeMixRGB', (100, 100), prop_blend_type='MIX'); C.L(nt, at, mix, 'Fac', 'Fac')
    mix.inputs['Color1'].default_value = C.srgb(0.10, 0.075, 0.06); mix.inputs['Color2'].default_value = C.srgb(0.96, 0.90, 0.62)
    C.L(nt, mix, b, 0, 'Base Color')
    gv = C.N(nt, 'ShaderNodeValue', (100, -200)); gv.name = 'TailGlow'; gv.outputs[0].default_value = 30.0
    st = C.N(nt, 'ShaderNodeMath', (300, -200), prop_operation='MULTIPLY'); C.L(nt, at, st, 'Fac', 0); C.L(nt, gv, st, 0, 1)
    b.inputs['Emission Color'].default_value = (1.0, 0.72, 0.26, 1)
    C.L(nt, st, b, 0, 'Emission Strength')
    C.L(nt, b, o, 0, 'Surface')
    return m


def mat_eye():
    m, nt = C.new_mat('FireflyEye')
    o = C.N(nt, 'ShaderNodeOutputMaterial', (500, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (200, 0), Roughness=0.25)
    b.inputs['Base Color'].default_value = (0.006, 0.006, 0.008, 1)
    b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = 0.015
    C.L(nt, b, o, 0, 'Surface')
    return m


def mat_wing():
    m, nt = C.new_mat('Wing')
    o = C.N(nt, 'ShaderNodeOutputMaterial', (700, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (400, 0), Roughness=0.12)
    tw = b.inputs['Thin Wall']; tw.default_value = True if tw.type == 'BOOLEAN' else 1.0
    b.inputs['Transmission Weight'].default_value = 0.92
    b.inputs['Base Color'].default_value = C.srgb(0.92, 0.94, 0.96)
    b.inputs['IOR'].default_value = 1.45
    b.inputs['Thin Film Thickness'].default_value = 420.0
    b.inputs['Thin Film IOR'].default_value = 1.5
    # veins: voronoi edges darken + reduce transmission
    tc = C.N(nt, 'ShaderNodeTexCoord', (-600, 0))
    vo = C.N(nt, 'ShaderNodeTexVoronoi', (-400, 0), Scale=900.0); vo.feature = 'DISTANCE_TO_EDGE'
    C.L(nt, tc, vo, 'Object', 'Vector')
    mr = C.N(nt, 'ShaderNodeMapRange', (-200, 0), From_Min=0.0, From_Max=0.035, To_Min=0.55, To_Max=0.94)
    C.L(nt, vo, mr, 'Distance', 'Value'); C.L(nt, mr, b, 0, 'Transmission Weight')
    C.L(nt, b, o, 0, 'Surface')
    return m


# ---------------------------------------------------------------- geometry
def wing_mesh(name, length=0.0090, width=0.0031, side=1):
    """Paddle-shaped membrane in the XY plane, hinge at origin, extending +X*side."""
    nu, nv = 40, 12
    u = np.linspace(0, 1, nu); v = np.linspace(-1, 1, nv)
    U, Vv = np.meshgrid(u, v, indexing='ij')
    half_w = width * 0.5 * np.sqrt(np.clip(np.sin(np.pi * np.clip(U * 0.92 + 0.04, 0, 1)), 0, 1)) * (0.6 + 0.4 * U)
    X = side * U * length
    Y = Vv * half_w + 0.0012 * U * U        # sweep slightly back
    Z = 0.0004 * np.sin(np.pi * U) * (1 - Vv * Vv)   # gentle camber
    P = np.stack([X, Y, Z], -1).reshape(-1, 3)
    faces = C.grid_faces(nu, nv)
    if side < 0:
        faces = [tuple(reversed(f)) for f in faces]
    return C.mesh_from_arrays(name, P, faces)


def build(coll=None, name='Firefly'):
    coll = coll or C.collection('Firefly')
    m_ch = mat_chitin(); m_pr = mat_pronotum(); m_el = mat_elytra(); m_ab = mat_abdomen()
    m_eye = mat_eye(); m_wing = mat_wing()
    root = bpy.data.objects.new(name, None); coll.objects.link(root)
    root.empty_display_size = 0.005
    parts = []
    def add(me, mat, nm):
        ob = C.obj_from_mesh(me, coll, nm); ob.data.materials.append(mat); ob.parent = root; parts.append(ob); return ob
    # head
    add(ellipsoid('ff_head', (0, -0.0040, 0.0001), (0.0018, 0.0016, 0.0016)), m_ch, 'ff_head')
    for sx in (-1, 1):
        add(ellipsoid(f'ff_eye{sx}', (sx * 0.00128, -0.0049, 0.00055), (0.00114, 0.00114, 0.00114), 32, 24), m_eye, f'ff_eye{sx}')
    # pronotum hood: flattened dome shell
    def hood_def(P, TH, PH):
        P = P.copy(); P[..., 2] = np.where(P[..., 2] < 0, P[..., 2] * 0.25, P[..., 2]); return P
    add(ellipsoid('ff_pron', (0, -0.0028, 0.0011), (0.0025, 0.0023, 0.0011), 48, 32, hood_def), m_pr, 'ff_pron')
    # thorax
    add(ellipsoid('ff_thorax', (0, -0.0006, 0.0002), (0.0017, 0.0026, 0.0014)), m_ch, 'ff_thorax')
    # abdomen: chubby segmented teardrop curving down
    nseg = 7
    th = np.linspace(0, np.pi, 40); ph = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    TH, PH = np.meshgrid(th, ph, indexing='ij')
    ys = 0.0012 + (1 - np.cos(TH)) / 2 * 0.0078
    tpar = (ys - 0.0012) / 0.0078
    rad = 0.0019 * np.sin(np.clip(TH, 0.0, np.pi)) ** 0.75 * (1 - 0.30 * tpar)
    rad *= 1 + 0.05 * np.cos(tpar * nseg * 2 * np.pi)      # segment ridges
    X = rad * np.cos(PH); Z = rad * np.sin(PH) * 0.92 - 0.0016 * tpar ** 2
    P = np.stack([X, ys, Z - 0.0002], -1)
    faces = C.grid_faces(40, 40, wrap_cols=True)
    abd = C.mesh_from_arrays('ff_abd', P.reshape(-1, 3), faces)
    lant = np.clip((tpar - 0.50) / 0.08, 0, 1)
    # lantern only on the underside/sides slightly more
    add_attr(abd, 'lantern', lant.ravel())
    add(abd, m_ab, 'ff_abdomen')
    # elytra (raised for flight), each a curved shell
    for sx in (-1, 1):
        nu, nv = 30, 16
        u = np.linspace(0, 1, nu); v = np.linspace(0, 1, nv)
        U, Vv = np.meshgrid(u, v, indexing='ij')
        L = 0.0068; Wd = 0.0019
        Xl = sx * (0.0003 + Vv * Wd * (1 - 0.35 * U ** 2))
        Yl = -0.0010 + U * L
        Zl = 0.0016 - 0.0010 * (Vv ** 2) - 0.0006 * U ** 2
        P = np.stack([Xl, Yl, Zl], -1).reshape(-1, 3)
        faces = C.grid_faces(nu, nv)
        if sx < 0:
            faces = [tuple(reversed(f)) for f in faces]
        me = C.mesh_from_arrays(f'ff_ely{sx}', P, faces)
        mg = np.clip((Vv - 0.78) / 0.12, 0, 1).ravel()
        add_attr(me, 'margin', mg)
        sol = add(me, m_el, f'ff_elytron{sx}')
        md = sol.modifiers.new('sol', 'SOLIDIFY'); md.thickness = 0.00018; md.offset = -1
        # raise and spread: rotate about hinge at front
        sol.matrix_parent_inverse = Matrix.Identity(4)
        hinge = Vector((sx * 0.0003, -0.0010, 0.0016))
        R = Matrix.Rotation(math.radians(-38), 4, 'X') @ Matrix.Rotation(math.radians(sx * 22), 4, 'Z')
        sol.matrix_basis = Matrix.Translation(hinge) @ R @ Matrix.Translation(-hinge)
    # antennae
    for sx in (-1, 1):
        pts = [(sx * 0.0006, -0.0052, 0.0011), (sx * 0.0012, -0.0068, 0.0022), (sx * 0.0024, -0.0080, 0.0036), (sx * 0.0036, -0.0084, 0.0050), (sx * 0.0044, -0.0080, 0.0058)]
        path = C.catmull_rom(pts, 60)
        s = np.linspace(0, 1, 60)
        r = 0.00016 * (1 - 0.35 * s) * (1 + 0.18 * np.maximum(0, np.sin(s * 22 * np.pi)))
        V, F, UV, _ = C.sweep_tube(path, r, ring=8)
        add(C.mesh_from_arrays(f'ff_ant{sx}', V, F, UV), m_ch, f'ff_antenna{sx}')
    # legs: three pairs dangling
    for sx in (-1, 1):
        for k, yy in enumerate((-0.0018, -0.0004, 0.0010)):
            a = np.array([sx * 0.0008, yy, -0.0006])
            b = a + np.array([sx * 0.0016, 0.0004 + 0.0004 * k, -0.0010])
            c = b + np.array([sx * 0.0004, 0.0010 + 0.0005 * k, -0.0016])
            path = C.catmull_rom([a, b, c], 30)
            V, F, UV, _ = C.sweep_tube(path, 0.00013, ring=6)
            add(C.mesh_from_arrays(f'ff_leg{sx}{k}', V, F, UV), m_ch, f'ff_leg{sx}{k}')
    # wings with flapping
    wings = []
    for sx in (-1, 1):
        wo = C.obj_from_mesh(wing_mesh(f'ff_wing{sx}', side=sx), coll, f'ff_wing{sx}')
        wo.data.materials.append(m_wing); wo.parent = root
        wo.location = (sx * 0.0007, -0.0002, 0.0013)
        wo.rotation_mode = 'XYZ'
        wo.rotation_euler = (0, 0, 0)
        # flap about local Y (wing chord axis); sine generator, additive to keyed base
        wings.append(wo)
        parts.append(wo)
    # glow light
    ld = bpy.data.lights.new(name + 'Light', 'POINT'); ld.energy = 0.004; ld.color = (1.0, 0.74, 0.30)
    ld.shadow_soft_size = 0.0025
    lo = bpy.data.objects.new(name + 'Light', ld); coll.objects.link(lo); lo.parent = root
    lo.location = (0, 0.0078, -0.0016)
    return root, parts, wings, lo


def set_wing_flap(wings, freq_hz=18.5, amp_deg=55.0, fps=24.0, base_deg=10.0):
    """Sine flapping with FModifier generator (valid at sub-frames)."""
    for wo in wings:
        side = 1 if wo.name.endswith('1') else -1
        wo.animation_data_clear()
        wo.rotation_euler = (0, 0, 0)
        wo.keyframe_insert('rotation_euler', index=1, frame=1)
        ad = wo.animation_data
        fcs = None
        act = ad.action
        # Blender 5.x layered actions: find fcurve through channelbag helper
        try:
            fc = act.fcurves.find('rotation_euler', index=1)
        except Exception:
            from bpy_extras import anim_utils
            cb = anim_utils.action_get_channelbag_for_slot(act, ad.action_slot)
            fc = cb.fcurves.find('rotation_euler', index=1)
        for kp in fc.keyframe_points:
            kp.co[1] = math.radians(base_deg) * side
        mod = fc.modifiers.new('FNGENERATOR')
        mod.function_type = 'SIN'
        mod.amplitude = math.radians(amp_deg) * side
        mod.phase_multiplier = 2 * math.pi * freq_hz / fps
        mod.phase_offset = 0.3 * side
        mod.use_additive = True

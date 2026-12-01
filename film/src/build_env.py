"""Forest-floor environment (run inside bpy)."""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Matrix, Euler
sys.path.insert(0, os.path.dirname(__file__))
import common as C
import texlib as T
from gen_tex_env import ground_height, moss_mask, PATCH

RNG = np.random.default_rng(42)


# ------------------------------------------------------------------ ground
def axis_positions(xmax=9.0, s0=0.0018, g=0.045):
    xs = [0.0]
    while xs[-1] < xmax:
        xs.append(xs[-1] + s0 + g * xs[-1])
    xs = np.array(xs)
    return np.concatenate([-xs[:0:-1], xs])


def ground_normal(x, y, e=0.002):
    hx = (ground_height(x + e, y) - ground_height(x - e, y)) / (2 * e)
    hy = (ground_height(x, y + e) - ground_height(x, y - e)) / (2 * e)
    n = np.stack([-hx, -hy, np.ones_like(hx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def mat_ground():
    m, nt = C.new_mat('Ground')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (1200, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (900, 0))
    b.inputs['Specular IOR Level'].default_value = 0.35
    tc = C.N(nt, 'ShaderNodeTexCoord', (-1200, 0))
    # hero UV from object XY
    mp = C.N(nt, 'ShaderNodeMapping', (-1000, 0))
    mp.inputs['Location'].default_value = (0.5, 0.5, 0); mp.inputs['Scale'].default_value = (1 / PATCH, 1 / PATCH, 1)
    mp.vector_type = 'POINT'
    # Mapping applies scale then location: (p*scale)+loc
    C.L(nt, tc, mp, 'Object', 0)
    alb = C.img_node(nt, 'ground_albedo.png', 'sRGB', (-750, 300), ext='EXTEND')
    hgt = C.img_node(nt, 'ground_height.png', 'Non-Color', (-750, -100), ext='EXTEND')
    rgh = C.img_node(nt, 'ground_rough.png', 'Non-Color', (-750, -400), ext='EXTEND')
    for n in (alb, hgt, rgh):
        C.L(nt, mp, n, 0, 'Vector')
    # edge fade from hero to procedural
    sep = C.N(nt, 'ShaderNodeSeparateXYZ', (-950, 600)); C.L(nt, tc, sep, 'Object', 0)
    ax = C.N(nt, 'ShaderNodeMath', (-780, 650), prop_operation='ABSOLUTE'); C.L(nt, sep, ax, 'X', 0)
    ay = C.N(nt, 'ShaderNodeMath', (-780, 550), prop_operation='ABSOLUTE'); C.L(nt, sep, ay, 'Y', 0)
    mx = C.N(nt, 'ShaderNodeMath', (-620, 600), prop_operation='MAXIMUM'); C.L(nt, ax, mx, 0, 0); C.L(nt, ay, mx, 0, 1)
    fade = C.N(nt, 'ShaderNodeMapRange', (-460, 600), From_Min=PATCH / 2 - 0.12, From_Max=PATCH / 2 - 0.01)
    C.L(nt, mx, fade, 0, 'Value')
    # procedural outer forest floor
    n1 = C.N(nt, 'ShaderNodeTexNoise', (-750, 900), Scale=9.0, Detail=2.0, Roughness=0.5)
    C.L(nt, tc, n1, 'Object', 'Vector')
    cr = C.N(nt, 'ShaderNodeValToRGB', (-500, 900))
    cr.color_ramp.elements[0].position = 0.35; cr.color_ramp.elements[0].color = C.srgb(0.15, 0.105, 0.07)
    cr.color_ramp.elements[1].position = 0.70; cr.color_ramp.elements[1].color = C.srgb(0.36, 0.26, 0.16)
    C.L(nt, n1, cr, 'Fac', 'Fac')
    mixc = C.N(nt, 'ShaderNodeMixRGB', (300, 300), prop_blend_type='MIX'); C.L(nt, fade, mixc, 0, 'Fac')
    C.L(nt, alb, mixc, 'Color', 'Color1'); C.L(nt, cr, mixc, 'Color', 'Color2')
    C.L(nt, mixc, b, 0, 'Base Color')
    mixh = C.N(nt, 'ShaderNodeMixRGB', (300, -100), prop_blend_type='MIX'); C.L(nt, fade, mixh, 0, 'Fac')
    C.L(nt, hgt, mixh, 'Color', 'Color1'); C.L(nt, n1, mixh, 'Fac', 'Color2')
    bump = C.N(nt, 'ShaderNodeBump', (600, -150), Strength=0.6, Distance=0.0012)
    C.L(nt, mixh, bump, 0, 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, rgh, b, 'Color', 'Roughness')
    C.L(nt, b, out, 0, 'Surface')
    return m


def build_ground(coll):
    xs = axis_positions()
    ys = axis_positions()
    X, Y = np.meshgrid(xs, ys, indexing='xy')
    Z = np.zeros_like(X)
    for r0 in range(0, X.shape[0], 64):
        Z[r0:r0 + 64] = ground_height(X[r0:r0 + 64], Y[r0:r0 + 64])
    V = np.stack([X, Y, Z], -1).reshape(-1, 3)
    rows, cols = X.shape
    faces = C.grid_faces(rows, cols)
    me = C.mesh_from_arrays('Ground', V, faces)
    mm = np.zeros(len(V), np.float32)
    inside = (np.abs(V[:, 0]) < 0.8) & (np.abs(V[:, 1]) < 0.8)
    mm[inside] = moss_mask(V[inside, 0], V[inside, 1])
    at = me.attributes.new('moss', 'FLOAT', 'POINT'); at.data.foreach_set('value', mm)
    ob = C.obj_from_mesh(me, coll, 'Ground')
    ob.data.materials.append(mat_ground())
    return ob


# ------------------------------------------------------------------ moss
def moss_tuft_mesh(name, seed, n_stalks=13, radius=0.0028):
    rng = np.random.default_rng(seed)
    Vs, Fs = [], []
    def add(V, F):
        off = sum(len(v) for v in Vs); Vs.append(np.asarray(V)); Fs.extend([tuple(i + off for i in f) for f in F])
    for k in range(n_stalks):
        a = rng.random() * 2 * np.pi; rr = radius * np.sqrt(rng.random())
        base = np.array([rr * np.cos(a), rr * np.sin(a), -0.0006])
        h = rng.uniform(0.0028, 0.0055)
        lean = np.array([np.cos(a), np.sin(a), 0]) * rng.uniform(0.1, 0.45)
        pts = [base + (lean * t * h * 0.6) + np.array([0, 0, t * h]) for t in np.linspace(0, 1, 5)]
        V, F, _, _ = C.sweep_tube(np.array(pts), np.linspace(0.00018, 0.00008, 5), ring=5, cap=False)
        add(V, F)
        # leaves along stalk: tiny lanceolate blades in a spiral
        nl = 9
        for j in range(nl):
            t = 0.25 + 0.75 * j / nl
            p = base + lean * t * h * 0.6 + np.array([0, 0, t * h])
            ang = j * 2.4 + a
            dirv = np.array([np.cos(ang), np.sin(ang), 0.0])
            up = 0.9 - 0.5 * t
            tip = p + (dirv * 0.0011 * (1.2 - 0.5 * t) + np.array([0, 0, 0.0011 * up]))
            side = np.cross(dirv, [0, 0, 1]); side = side / np.linalg.norm(side) * 0.00016
            mid = p + (tip - p) * 0.4
            add([p, mid + side, tip, mid - side], [(0, 1, 2, 3)])
    V = np.vstack(Vs)
    return C.mesh_from_arrays(name, V, Fs)


def mat_moss():
    m, nt = C.new_mat('Moss')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0), Roughness=0.55)
    tw = b.inputs['Thin Wall']; tw.default_value = True if tw.type == 'BOOLEAN' else 1.0
    b.inputs['Subsurface Weight'].default_value = 0.18
    b.inputs['Specular IOR Level'].default_value = 0.30
    b.inputs['Roughness'].default_value = 0.65
    oi = C.N(nt, 'ShaderNodeObjectInfo', (-500, 0))
    cr = C.N(nt, 'ShaderNodeValToRGB', (-250, 0))
    cr.color_ramp.elements[0].color = C.srgb(0.13, 0.22, 0.04); cr.color_ramp.elements[1].color = C.srgb(0.30, 0.40, 0.08)
    e = cr.color_ramp.elements.new(0.80); e.color = C.srgb(0.36, 0.36, 0.10)
    C.L(nt, oi, cr, 'Random', 'Fac')
    # darker toward the base (self shadowing proxy)
    tc = C.N(nt, 'ShaderNodeTexCoord', (-500, -300)); sep = C.N(nt, 'ShaderNodeSeparateXYZ', (-300, -300)); C.L(nt, tc, sep, 'Object', 0)
    mr = C.N(nt, 'ShaderNodeMapRange', (-100, -300), From_Min=-0.0005, From_Max=0.004, To_Min=0.35, To_Max=1.0); C.L(nt, sep, mr, 'Z', 'Value')
    mul = C.N(nt, 'ShaderNodeMixRGB', (150, 0), prop_blend_type='MULTIPLY', Fac=1.0)
    C.L(nt, cr, mul, 'Color', 'Color1')
    cc = C.N(nt, 'ShaderNodeCombineColor', (0, -300))
    for k in range(3):
        C.L(nt, mr, cc, 0, k)
    C.L(nt, cc, mul, 0, 'Color2')
    C.L(nt, mul, b, 0, 'Base Color')
    C.L(nt, b, out, 0, 'Surface')
    return m


def build_moss(coll, ground):
    tufts_coll = bpy.data.collections.new('MossTufts')
    bpy.context.scene.collection.children.link(tufts_coll)
    mm = mat_moss()
    for i in range(4):
        me = moss_tuft_mesh(f'MossTuft{i}', 900 + i)
        ob = C.obj_from_mesh(me, tufts_coll, f'MossTuft{i}'); ob.data.materials.append(mm)
    tufts_coll.hide_render = True
    lc = bpy.context.view_layer.layer_collection.children['MossTufts']; lc.exclude = True
    # geometry nodes scatter
    ng = bpy.data.node_groups.new('MossScatter', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    n = ng.nodes
    gi = n.new('NodeGroupInput'); go = n.new('NodeGroupOutput')
    def sk(sockets, name):
        for so in sockets:
            if so.name == name and so.enabled:
                return so
        raise KeyError(name)
    dist = n.new('GeometryNodeDistributePointsOnFaces'); dist.distribute_method = 'RANDOM'
    attr = n.new('GeometryNodeInputNamedAttribute'); attr.data_type = 'FLOAT'; attr.inputs['Name'].default_value = 'moss'
    pw = n.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 1.5
    dm = n.new('ShaderNodeMath'); dm.operation = 'MULTIPLY'; dm.inputs[1].default_value = 26000.0
    ng.links.new(sk(attr.outputs, 'Attribute'), pw.inputs[0])
    ng.links.new(pw.outputs[0], dm.inputs[0])
    ng.links.new(gi.outputs[0], dist.inputs['Mesh'])
    ng.links.new(dm.outputs[0], sk(dist.inputs, 'Density'))
    ci = n.new('GeometryNodeCollectionInfo'); ci.inputs['Collection'].default_value = tufts_coll
    ci.inputs['Separate Children'].default_value = True; ci.inputs['Reset Children'].default_value = True
    inst = n.new('GeometryNodeInstanceOnPoints'); inst.inputs['Pick Instance'].default_value = True
    rv = n.new('FunctionNodeRandomValue'); rv.data_type = 'INT'
    sk(rv.inputs, 'Min').default_value = 0; sk(rv.inputs, 'Max').default_value = 3
    ng.links.new(sk(rv.outputs, 'Value'), inst.inputs['Instance Index'])
    rrot = n.new('FunctionNodeRandomValue'); rrot.data_type = 'FLOAT_VECTOR'
    sk(rrot.inputs, 'Min').default_value = (-0.15, -0.15, 0.0); sk(rrot.inputs, 'Max').default_value = (0.15, 0.15, 6.283)
    rsc = n.new('FunctionNodeRandomValue'); rsc.data_type = 'FLOAT'
    sk(rsc.inputs, 'Min').default_value = 0.7; sk(rsc.inputs, 'Max').default_value = 1.35
    ng.links.new(sk(dist.outputs, 'Points'), inst.inputs['Points'])
    ng.links.new(ci.outputs[0], inst.inputs['Instance'])
    ng.links.new(sk(rrot.outputs, 'Value'), inst.inputs['Rotation'])
    ng.links.new(sk(rsc.outputs, 'Value'), inst.inputs['Scale'])
    join = n.new('GeometryNodeJoinGeometry')
    ng.links.new(gi.outputs[0], join.inputs[0])
    ng.links.new(inst.outputs[0], join.inputs[0])
    ng.links.new(join.outputs[0], go.inputs[0])
    mod = ground.modifiers.new('Moss', 'NODES'); mod.node_group = ng
    return tufts_coll


# ------------------------------------------------------------------ mushrooms
def mat_mush_cap():
    m, nt = C.new_mat('MushCap')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (900, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (600, 0), Roughness=0.42)
    b.inputs['Subsurface Weight'].default_value = 0.25; b.inputs['Subsurface Scale'].default_value = 0.004
    b.inputs['Subsurface Radius'].default_value = (1.0, 0.7, 0.45)
    b.inputs['Coat Weight'].default_value = 0.25; b.inputs['Coat Roughness'].default_value = 0.2
    uv = C.N(nt, 'ShaderNodeUVMap', (-700, 0))
    alb = C.img_node(nt, 'mush_cap_albedo.png', 'sRGB', (-450, 150))
    hgt = C.img_node(nt, 'mush_cap_height.png', 'Non-Color', (-450, -200))
    C.L(nt, uv, alb, 0, 'Vector'); C.L(nt, uv, hgt, 0, 'Vector')
    oi = C.N(nt, 'ShaderNodeObjectInfo', (-450, 400))
    hue = C.N(nt, 'ShaderNodeHueSaturation', (150, 200)); C.L(nt, alb, hue, 'Color', 'Color')
    mr = C.N(nt, 'ShaderNodeMapRange', (-200, 400), To_Min=0.85, To_Max=1.15); C.L(nt, oi, mr, 'Random', 'Value')
    C.L(nt, mr, hue, 0, 'Value')
    C.L(nt, hue, b, 0, 'Base Color')
    bump = C.N(nt, 'ShaderNodeBump', (300, -200), Strength=0.4, Distance=0.0004)
    C.L(nt, hgt, bump, 'Color', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, out, 0, 'Surface')
    return m


def mat_mush_flesh(name, col, rough=0.6):
    m, nt = C.new_mat(name)
    out = C.N(nt, 'ShaderNodeOutputMaterial', (900, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (600, 0), Roughness=rough)
    b.inputs['Subsurface Weight'].default_value = 0.35; b.inputs['Subsurface Scale'].default_value = 0.003
    b.inputs['Subsurface Radius'].default_value = (1.0, 0.8, 0.6)
    tc = C.N(nt, 'ShaderNodeTexCoord', (-700, 0))
    mp = C.N(nt, 'ShaderNodeMapping', (-500, 0)); mp.inputs['Scale'].default_value = (1.0, 1.0, 0.08)
    C.L(nt, tc, mp, 'Object', 0)
    nz = C.N(nt, 'ShaderNodeTexNoise', (-300, 0), Scale=700.0, Detail=5.0)
    C.L(nt, mp, nz, 0, 'Vector')
    cr = C.N(nt, 'ShaderNodeValToRGB', (-80, 0))
    cr.color_ramp.elements[0].color = C.srgb(*[c * 0.82 for c in col]); cr.color_ramp.elements[1].color = C.srgb(*col)
    C.L(nt, nz, cr, 'Fac', 'Fac'); C.L(nt, cr, b, 'Color', 'Base Color')
    bump = C.N(nt, 'ShaderNodeBump', (300, -200), Strength=0.3, Distance=0.0002)
    C.L(nt, nz, bump, 'Fac', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, out, 0, 'Surface')
    return m


def build_mushroom(coll, name, base, height, cap_r, stem_r, lean=(0, 0), seed=0, mats=None, cap_dome=0.55):
    rng = np.random.default_rng(seed)
    m_cap, m_gill, m_stem = mats
    # stem path with lean and slight S-curve
    lx, ly = lean
    ts = np.linspace(0, 1, 40)
    path = np.stack([base[0] + lx * height * ts ** 1.5 + 0.004 * np.sin(ts * 3 + seed),
                     base[1] + ly * height * ts ** 1.5 + 0.003 * np.cos(ts * 2.5 + seed),
                     base[2] - 0.004 + (height + 0.004) * ts], 1)
    rad = stem_r * (1.0 + 0.55 * np.exp(-ts / 0.08) - 0.12 * ts) * (1 + 0.03 * np.sin(ts * 23 + seed))
    V, F, UV, _ = C.sweep_tube(path, rad, ring=40, cap=False)
    so = C.obj_from_mesh(C.mesh_from_arrays(name + '_stem', V, F, UV), coll, name + '_stem'); so.data.materials.append(m_stem)
    top = path[-1]
    tang = path[-1] - path[-4]; tang /= np.linalg.norm(tang)
    # cap: revolve profile (r,z) from centre outward over the top, margin curls under
    nr = 70
    rr = np.linspace(0.0002, 1.0, nr)
    zt = cap_dome * cap_r * (1 - rr ** 2.2) ** 0.85
    prof = [(r * cap_r, z) for r, z in zip(rr, zt)]
    # margin roll
    for k in range(1, 10):
        a = np.pi / 2 * k / 9
        prof.append((cap_r + 0.035 * cap_r * np.sin(a), -0.06 * cap_r * (1 - np.cos(a)) - 0.0 * cap_r))
    segs = 160
    Vc, Fc, UVc = C.revolve(prof, segs)
    # gill underside: from margin inward to stem, radial ridges
    ng = 72
    gr = np.linspace(cap_r * 1.0, stem_r * 1.1, 34)
    ang = np.linspace(0, 2 * np.pi, ng * 10, endpoint=False)
    R_, A_ = np.meshgrid(gr, ang, indexing='ij')
    zbase = -0.06 * cap_r - 0.18 * cap_r * (1 - (R_ - stem_r) / (cap_r - stem_r)) ** 1.5 * 0.4
    ridge = np.maximum(0, np.cos(A_ * ng)) ** 6
    gh = 0.10 * cap_r * np.sin(np.pi * np.clip((cap_r - R_) / (cap_r - stem_r), 0, 1)) ** 0.6
    Zg = zbase - gh * ridge + 0.0
    Vg = np.stack([R_ * np.cos(A_), R_ * np.sin(A_), Zg], -1).reshape(-1, 3)
    Fg = C.grid_faces(len(gr), len(ang), wrap_cols=True)
    Fg = [tuple(reversed(f)) for f in Fg]
    cap_me = C.mesh_from_arrays(name + '_cap', Vc, Fc, UVc)
    gill_me = C.mesh_from_arrays(name + '_gills', Vg, Fg)
    R = Vector((0, 0, 1)).rotation_difference(Vector(tang)).to_matrix().to_4x4()
    Rz = Matrix.Rotation(rng.random() * 6.28, 4, 'Z')
    mw = Matrix.Translation(Vector(top) + Vector(tang) * 0.002) @ R @ Rz
    co = C.obj_from_mesh(cap_me, coll, name + '_cap'); co.data.materials.append(m_cap); co.matrix_world = mw
    go = C.obj_from_mesh(gill_me, coll, name + '_gills'); go.data.materials.append(m_gill); go.matrix_world = mw
    return so, co, go


# ------------------------------------------------------------------ leaves, pebbles, twigs, grass
def leaf_mesh(name, seed, length, width, curl=0.25):
    rng = np.random.default_rng(seed)
    ns, nw = 36, 14
    s = np.linspace(0, 1, ns); w = np.linspace(-1, 1, nw)
    S_, W_ = np.meshgrid(s, w, indexing='ij')
    wid = width * np.sin(np.pi * np.clip(S_, 0, 1) ** 0.75) ** 0.9 * (1 + 0.05 * np.sin(S_ * 17 + seed))
    wid = np.maximum(wid, width * 0.02)
    X = W_ * wid / 2
    Y = S_ * length - length * 0.5
    Z = curl * width * (np.abs(W_) ** 2) * 0.35 + 0.08 * length * (S_ - 0.5) ** 2 * rng.uniform(0.5, 1.5)
    Z += 0.012 * length * np.sin(S_ * 9 + seed) * np.abs(W_)
    V = np.stack([X, Y, Z], -1).reshape(-1, 3)
    F = C.grid_faces(ns, nw)
    UV = []
    for i in range(ns - 1):
        for j in range(nw - 1):
            UV += [(s[i], (w[j] + 1) / 2), (s[i], (w[j + 1] + 1) / 2), (s[i + 1], (w[j + 1] + 1) / 2), (s[i + 1], (w[j] + 1) / 2)]
    return C.mesh_from_arrays(name, V, F, UV)


def mat_leaf(i):
    m, nt = C.new_mat(f'Leaf{i}')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0), Roughness=0.6)
    tw = b.inputs['Thin Wall']; tw.default_value = True if tw.type == 'BOOLEAN' else 1.0
    b.inputs['Subsurface Weight'].default_value = 0.3
    uv = C.N(nt, 'ShaderNodeUVMap', (-600, 0))
    sw = C.N(nt, 'ShaderNodeSeparateXYZ', (-450, 0)); C.L(nt, uv, sw, 0, 0)
    cb = C.N(nt, 'ShaderNodeCombineXYZ', (-300, 0)); C.L(nt, sw, cb, 'Y', 'X'); C.L(nt, sw, cb, 'X', 'Y')
    alb = C.img_node(nt, f'leaf{i}_albedo.png', 'sRGB', (-100, 150))
    hgt = C.img_node(nt, f'leaf{i}_height.png', 'Non-Color', (-100, -200))
    C.L(nt, uv, alb, 0, 'Vector'); C.L(nt, uv, hgt, 0, 'Vector')
    oi = C.N(nt, 'ShaderNodeObjectInfo', (-100, 400))
    hue = C.N(nt, 'ShaderNodeHueSaturation', (200, 200)); C.L(nt, alb, hue, 'Color', 'Color')
    mr = C.N(nt, 'ShaderNodeMapRange', (100, 400), To_Min=0.7, To_Max=1.1); C.L(nt, oi, mr, 'Random', 'Value'); C.L(nt, mr, hue, 0, 'Value')
    C.L(nt, hue, b, 0, 'Base Color')
    bump = C.N(nt, 'ShaderNodeBump', (300, -200), Strength=0.35, Distance=0.0003)
    C.L(nt, hgt, bump, 'Color', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, out, 0, 'Surface')
    return m


def place_on_ground(x, y, lift=0.0005):
    z = float(ground_height(np.array([x]), np.array([y]))[0])
    n = ground_normal(np.array([x]), np.array([y]))[0]
    return Vector((x, y, z + lift)), Vector(n)


def build_leaves(coll, keepout):
    meshes, mats = [], []
    for i in range(4):
        mats.append(mat_leaf(i))
    for k in range(8):
        meshes.append(leaf_mesh(f'LeafMesh{k}', 500 + k, RNG.uniform(0.035, 0.06), RNG.uniform(0.018, 0.03)))
    placed = 0; tries = 0
    leaves = []
    while placed < 170 and tries < 5000:
        tries += 1
        r = 0.05 + 1.0 * RNG.random() ** 1.6
        a = RNG.random() * 2 * np.pi
        x, y = r * np.cos(a), r * np.sin(a)
        if any((x - kx) ** 2 + (y - ky) ** 2 < kr ** 2 for kx, ky, kr in keepout):
            continue
        if moss_mask(np.array([x]), np.array([y]))[0] > 0.5 and RNG.random() < 0.85:
            continue
        p, n = place_on_ground(x, y, 0.0012)
        k = RNG.integers(0, 8)
        ob = bpy.data.objects.new(f'Leaf{placed}', meshes[k]); coll.objects.link(ob)
        if not ob.data.materials:
            ob.data.materials.append(mats[k % 4])
        R = Vector((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4() @ Matrix.Rotation(RNG.random() * 6.28, 4, 'Z')
        sc = RNG.uniform(0.8, 1.3)
        ob.matrix_world = Matrix.Translation(p) @ R @ Matrix.Diagonal((sc, sc, sc, 1))
        leaves.append(ob); placed += 1
    return leaves


def mat_stone():
    m, nt = C.new_mat('Stone')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0), Roughness=0.7)
    tc = C.N(nt, 'ShaderNodeTexCoord', (-600, 0))
    nz = C.N(nt, 'ShaderNodeTexNoise', (-400, 0), Scale=180.0, Detail=8.0, Roughness=0.65); C.L(nt, tc, nz, 'Object', 'Vector')
    vo = C.N(nt, 'ShaderNodeTexVoronoi', (-400, -250), Scale=900.0); C.L(nt, tc, vo, 'Object', 'Vector')
    cr = C.N(nt, 'ShaderNodeValToRGB', (-150, 0))
    cr.color_ramp.elements[0].color = C.srgb(0.22, 0.21, 0.20); cr.color_ramp.elements[1].color = C.srgb(0.48, 0.46, 0.42)
    C.L(nt, nz, cr, 'Fac', 'Fac')
    oi = C.N(nt, 'ShaderNodeObjectInfo', (-150, 250))
    mix = C.N(nt, 'ShaderNodeMixRGB', (150, 100), prop_blend_type='MULTIPLY', Fac=0.35); C.L(nt, cr, mix, 'Color', 'Color1')
    C.L(nt, vo, mix, 'Color', 'Color2')
    C.L(nt, mix, b, 0, 'Base Color')
    bump = C.N(nt, 'ShaderNodeBump', (250, -200), Strength=0.5, Distance=0.0005)
    C.L(nt, nz, bump, 'Fac', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, out, 0, 'Surface')
    return m


def pebble_mesh(name, seed, size):
    rng = np.random.default_rng(seed)
    nz = T.Noise(seed)
    nu, nv = 48, 32
    th = np.linspace(0, np.pi, nv); ph = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    TH, PH = np.meshgrid(th, ph, indexing='ij')
    d = np.stack([np.sin(TH) * np.cos(PH), np.sin(TH) * np.sin(PH), np.cos(TH)], -1)
    n = nz.fbm3(d[..., 0] * 1.5, d[..., 1] * 1.5, d[..., 2] * 1.5, octaves=4)
    r = (size * (1 + 0.18 * n))[..., None] * np.array([1.0, rng.uniform(0.7, 1.0), rng.uniform(0.45, 0.7)])
    V = (d * r).reshape(-1, 3)
    F = C.grid_faces(nv, nu, wrap_cols=True)
    F = [tuple(reversed(f)) for f in F]
    return C.mesh_from_arrays(name, V, F)


def build_pebbles(coll, keepout):
    m = mat_stone(); out = []
    for k in range(18):
        for _ in range(100):
            r = 0.06 + 0.7 * RNG.random() ** 1.5; a = RNG.random() * 2 * np.pi
            x, y = r * np.cos(a), r * np.sin(a)
            if not any((x - kx) ** 2 + (y - ky) ** 2 < kr ** 2 for kx, ky, kr in keepout):
                break
        size = RNG.uniform(0.004, 0.012)
        me = pebble_mesh(f'Pebble{k}', 700 + k, size)
        ob = C.obj_from_mesh(me, coll, f'Pebble{k}'); ob.data.materials.append(m)
        p, n = place_on_ground(x, y, size * 0.15)
        ob.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(RNG.random() * 6.28, 4, 'Z')
        out.append(ob)
    return out


def mat_twig():
    m, nt = C.new_mat('Twig')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0), Roughness=0.75)
    tc = C.N(nt, 'ShaderNodeTexCoord', (-600, 0))
    mp = C.N(nt, 'ShaderNodeMapping', (-450, 0)); mp.inputs['Scale'].default_value = (40.0, 1.0, 1.0)
    C.L(nt, tc, mp, 'UV', 0)
    nz = C.N(nt, 'ShaderNodeTexNoise', (-250, 0), Scale=30.0, Detail=6.0); C.L(nt, mp, nz, 0, 'Vector')
    cr = C.N(nt, 'ShaderNodeValToRGB', (0, 0))
    cr.color_ramp.elements[0].color = C.srgb(0.13, 0.09, 0.06); cr.color_ramp.elements[1].color = C.srgb(0.35, 0.26, 0.18)
    C.L(nt, nz, cr, 'Fac', 'Fac'); C.L(nt, cr, b, 'Color', 'Base Color')
    bump = C.N(nt, 'ShaderNodeBump', (250, -200), Strength=0.6, Distance=0.0003); C.L(nt, nz, bump, 'Fac', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, out, 0, 'Surface')
    return m


def build_twigs(coll, keepout):
    m = mat_twig()
    specs = [((0.10, -0.12), 0.11, 0.0022, 0.6), ((-0.18, 0.05), 0.14, 0.0028, 2.1), ((0.22, 0.18), 0.18, 0.003, 4.0),
             ((-0.05, -0.25), 0.09, 0.0018, 1.2), ((0.30, -0.05), 0.12, 0.0024, 5.1), ((-0.30, -0.20), 0.16, 0.0026, 0.3)]
    for k, ((x, y), L, r, a) in enumerate(specs):
        d = np.array([np.cos(a), np.sin(a)])
        pts = []
        for t in np.linspace(-0.5, 0.5, 30):
            px, py = x + d[0] * L * t, y + d[1] * L * t
            pz = float(ground_height(np.array([px]), np.array([py]))[0]) + r * 0.8
            pts.append((px + 0.004 * np.sin(t * 9 + k), py + 0.004 * np.cos(t * 7 + k), pz))
        V, F, UV, _ = C.sweep_tube(np.array(pts), np.linspace(r, r * 0.6, 30), ring=10)
        ob = C.obj_from_mesh(C.mesh_from_arrays(f'Twig{k}', V, F, UV), coll, f'Twig{k}'); ob.data.materials.append(m)


def mat_plant(name, c0, c1):
    m, nt = C.new_mat(name)
    out = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0), Roughness=0.62)
    tw = b.inputs['Thin Wall']; tw.default_value = True if tw.type == 'BOOLEAN' else 1.0
    b.inputs['Subsurface Weight'].default_value = 0.22
    b.inputs['Specular IOR Level'].default_value = 0.3
    oi = C.N(nt, 'ShaderNodeObjectInfo', (-400, 0))
    uv = C.N(nt, 'ShaderNodeUVMap', (-600, -200))
    sep = C.N(nt, 'ShaderNodeSeparateXYZ', (-400, -200)); C.L(nt, uv, sep, 0, 0)
    mixf = C.N(nt, 'ShaderNodeMath', (-200, 0), prop_operation='MULTIPLY_ADD'); mixf.inputs[1].default_value = 0.5
    C.L(nt, oi, mixf, 'Random', 0); C.L(nt, sep, mixf, 'Y', 2)
    cr = C.N(nt, 'ShaderNodeValToRGB', (0, 0))
    cr.color_ramp.elements[0].color = C.srgb(*c0); cr.color_ramp.elements[1].color = C.srgb(*c1)
    C.L(nt, mixf, cr, 0, 'Fac'); C.L(nt, cr, b, 'Color', 'Base Color')
    C.L(nt, b, out, 0, 'Surface')
    return m


def blade(path, width, nw=3):
    """Tapered ribbon along path (N,3); returns verts, faces, uvs."""
    P = np.asarray(path); n = len(P)
    T_ = np.gradient(P, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True)
    side = np.cross(T_, [0, 0, 1.0]); side /= (np.linalg.norm(side, axis=1, keepdims=True) + 1e-9)
    s = np.linspace(0, 1, n)
    wid = np.asarray(width) * (1 - s ** 1.5)
    V = []
    for i in range(n):
        for j in np.linspace(-1, 1, nw):
            V.append(P[i] + side[i] * wid[i] * 0.5 * j + np.array([0, 0, 0.0004 * (1 - j * j)]))
    F = C.grid_faces(n, nw)
    UV = []
    for i in range(n - 1):
        for j in range(nw - 1):
            UV += [(j / (nw - 1), s[i]), ((j + 1) / (nw - 1), s[i]), ((j + 1) / (nw - 1), s[i + 1]), (j / (nw - 1), s[i + 1])]
    return np.array(V), F, UV


def build_grass(coll, spots):
    m = mat_plant('Grass', (0.20, 0.28, 0.08), (0.55, 0.55, 0.22))
    for c, (x, y, hscale) in enumerate(spots):
        Vs, Fs, UVs = [], [], []
        base_z = float(ground_height(np.array([x]), np.array([y]))[0]) - 0.002
        for k in range(RNG.integers(9, 16)):
            a = RNG.random() * 2 * np.pi; rr = 0.006 * RNG.random()
            h = RNG.uniform(0.08, 0.20) * hscale
            lean = RNG.uniform(0.15, 0.7)
            d = np.array([np.cos(a), np.sin(a)])
            ts = np.linspace(0, 1, 16)
            pts = np.stack([x + rr * d[0] + d[0] * lean * h * ts ** 2, y + rr * d[1] + d[1] * lean * h * ts ** 2, base_z + h * ts * (1 - 0.35 * lean * ts)], 1)
            V, F, UV = blade(pts, RNG.uniform(0.0025, 0.0045))
            off = sum(len(v) for v in Vs); Vs.append(V); Fs += [tuple(i + off for i in f) for f in F]; UVs += UV
        ob = C.obj_from_mesh(C.mesh_from_arrays(f'Grass{c}', np.vstack(Vs), Fs, UVs), coll, f'Grass{c}')
        ob.data.materials.append(m)


def build_fern(coll, name, base, scale, seed, m):
    rng = np.random.default_rng(seed)
    Vs, Fs, UVs = [], [], []
    def add(V, F, UV):
        off = sum(len(v) for v in Vs); Vs.append(V); Fs.extend([tuple(i + off for i in f) for f in F]); UVs.extend(UV)
    bz = float(ground_height(np.array([base[0]]), np.array([base[1]]))[0]) - 0.003
    for f in range(7):
        a = f / 7 * 2 * np.pi + rng.uniform(-0.3, 0.3)
        L = scale * rng.uniform(0.75, 1.1)
        d = np.array([np.cos(a), np.sin(a), 0])
        ts = np.linspace(0, 1, 40)
        rach = np.array(base[:2] + (0,)) + np.outer(ts, d * L * 0.8) + np.stack([0 * ts, 0 * ts, bz + L * (0.9 * ts - 0.75 * ts ** 2.2)], 1)
        V, F, _, _ = C.sweep_tube(rach, np.linspace(0.0012, 0.0004, 40) * scale / 0.25, ring=5)
        add(V, F, [(0, 0)] * len(F) * 4)
        side = np.cross(d, [0, 0, 1])
        for i in range(4, 38, 2):
            t = ts[i]
            pl = L * 0.22 * np.sin(np.pi * min(1, t * 1.15)) ** 0.8
            for sgn in (-1, 1):
                p0 = rach[i]
                dirp = side * sgn * 0.9 + d * 0.35
                dirp = dirp / np.linalg.norm(dirp)
                pts = np.array([p0 + dirp * pl * u + np.array([0, 0, -0.18 * pl * u * u]) for u in np.linspace(0, 1, 8)])
                V2, F2, UV2 = blade(pts, pl * 0.32, 3)
                add(V2, F2, UV2)
    ob = C.obj_from_mesh(C.mesh_from_arrays(name, np.vstack(Vs), Fs, UVs), coll, name)
    ob.data.materials.append(m)
    return ob


# ------------------------------------------------------------------ trees + canopy
def mat_bark():
    m, nt = C.new_mat('Bark')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    b = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0), Roughness=0.85)
    uv = C.N(nt, 'ShaderNodeUVMap', (-600, 0))
    mp = C.N(nt, 'ShaderNodeMapping', (-450, 0)); mp.inputs['Scale'].default_value = (1.0, 0.35, 1.0)
    C.L(nt, uv, mp, 0, 0)
    alb = C.img_node(nt, 'bark_albedo.png', 'sRGB', (-200, 150)); hgt = C.img_node(nt, 'bark_height.png', 'Non-Color', (-200, -200))
    C.L(nt, mp, alb, 0, 'Vector'); C.L(nt, mp, hgt, 0, 'Vector')
    C.L(nt, alb, b, 'Color', 'Base Color')
    bump = C.N(nt, 'ShaderNodeBump', (250, -200), Strength=0.9, Distance=0.02)
    C.L(nt, hgt, bump, 'Color', 'Height'); C.L(nt, bump, b, 'Normal', 'Normal')
    C.L(nt, b, out, 0, 'Surface')
    return m


def build_trees(coll):
    m = mat_bark()
    specs = []
    for k in range(46):
        for _ in range(400):
            r = RNG.uniform(0.95, 8.0) if k > 3 else RNG.uniform(0.9, 1.4); a = RNG.random() * 2 * np.pi
            x, y = r * np.cos(a), r * np.sin(a)
            ang = math.atan2(y, x)
            corridor = (abs(((ang - math.atan2(-0.852, -0.523)) + math.pi) % (2 * math.pi) - math.pi) < math.radians(24) and r < 5.0)
            cam1 = (abs(((ang - math.atan2(-0.92, 0.40)) + math.pi) % (2 * math.pi) - math.pi) < math.radians(12) and r < 2.5)
            if corridor or cam1:
                continue
            if all((x - sx) ** 2 + (y - sy) ** 2 > (0.75) ** 2 for sx, sy, _ in specs):
                break
        specs.append((x, y, RNG.uniform(0.10, 0.40)))
    for k, (x, y, rad) in enumerate(specs):
        ts = np.linspace(0, 1, 30)
        H = 9.0
        lean = RNG.normal(0, 0.03, 2)
        path = np.stack([x + lean[0] * H * ts, y + lean[1] * H * ts, -0.2 + H * ts], 1)
        rr = rad * (1 + 0.9 * np.exp(-ts * H / 0.35))
        V, F, UV, _ = C.sweep_tube(path, rr, ring=48, cap=False)
        ob = C.obj_from_mesh(C.mesh_from_arrays(f'Tree{k}', V, F, UV), coll, f'Tree{k}')
        ob.data.materials.append(m)
        md = ob.modifiers.new('disp', 'DISPLACE')
        tx = bpy.data.textures.new(f'TreeN{k}', 'CLOUDS'); tx.noise_scale = 0.25
        md.texture = tx; md.strength = rad * 0.12; md.mid_level = 0.5


def build_canopy(coll):
    """Shadow-only leafy canopy with gaps -> dappled moonlight and shafts."""
    me = C.mesh_from_arrays('Canopy', [(-15, -15, 6), (15, -15, 6), (15, 15, 6), (-15, 15, 6)], [(0, 1, 2, 3)],
                            [(0, 0), (1, 0), (1, 1), (0, 1)])
    ob = C.obj_from_mesh(me, coll, 'Canopy')
    m, nt = C.new_mat('CanopyMat')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (800, 0))
    uv = C.N(nt, 'ShaderNodeUVMap', (-700, 0))
    gap = C.img_node(nt, 'canopy_gap.png', 'Non-Color', (-450, 0), interp='Linear', ext='EXTEND')
    C.L(nt, uv, gap, 0, 'Vector')
    tr = C.N(nt, 'ShaderNodeBsdfTransparent', (100, 150)); df = C.N(nt, 'ShaderNodeBsdfDiffuse', (100, -100))
    df.inputs['Color'].default_value = (0.0, 0.0, 0.0, 1)
    mix = C.N(nt, 'ShaderNodeMixShader', (400, 0)); C.L(nt, gap, mix, 'Color', 'Fac'); C.L(nt, df, mix, 0, 1); C.L(nt, tr, mix, 0, 2)
    C.L(nt, mix, out, 0, 'Surface')
    ob.data.materials.append(m)
    ob.visible_camera = False; ob.visible_diffuse = False; ob.visible_glossy = False
    ob.visible_transmission = False; ob.visible_volume_scatter = False
    return ob


# ------------------------------------------------------------------ assemble
def build():
    coll = C.collection('Environment')
    ground = build_ground(coll)
    build_moss(coll, ground)
    mats = (mat_mush_cap(), mat_mush_flesh('MushGill', (0.80, 0.70, 0.56), 0.7), mat_mush_flesh('MushStem', (0.66, 0.58, 0.47), 0.6))
    mush = [
        ('MushA', (-0.085, 0.075), 0.132, 0.046, 0.0072, (0.08, 0.05), 1, 0.50),
        ('MushB', (-0.040, 0.105), 0.092, 0.031, 0.0055, (0.12, -0.10), 2, 0.58),
        ('MushC', (-0.125, 0.030), 0.060, 0.022, 0.0042, (-0.15, -0.05), 3, 0.62),
        ('MushD', (-0.105, 0.120), 0.040, 0.015, 0.0032, (-0.10, 0.10), 4, 0.65),
        ('MushE', (0.115, 0.085), 0.050, 0.018, 0.0036, (0.15, 0.08), 5, 0.6),
        ('MushF', (0.140, 0.060), 0.030, 0.011, 0.0025, (0.25, -0.1), 6, 0.62),
    ]
    keepout = [(0, 0, 0.045)]
    for nm, (x, y), h, cr, sr, lean, seed, dome in mush:
        z = float(ground_height(np.array([x]), np.array([y]))[0])
        build_mushroom(coll, nm, (x, y, z), h, cr, sr, lean, seed, mats, dome)
        keepout.append((x, y, sr * 2.5))
    build_leaves(coll, keepout)
    build_pebbles(coll, keepout)
    build_twigs(coll, keepout)
    build_grass(coll, [(-0.16, 0.16, 1.0), (0.20, 0.22, 1.1), (0.05, 0.30, 0.9), (-0.30, 0.05, 1.2), (0.32, -0.02, 1.0),
                       (-0.45, -0.05, 0.8), (0.24, -0.30, 0.9), (-0.45, 0.35, 1.3), (0.48, 0.40, 1.3), (0.0, 0.55, 1.4),
                       (-0.6, -0.1, 1.2), (0.62, -0.25, 1.2)])
    fm = mat_plant('Fern', (0.14, 0.24, 0.07), (0.34, 0.46, 0.14))
    build_fern(coll, 'FernA', (-0.34, 0.30), 0.28, 11, fm)
    build_fern(coll, 'FernB', (0.38, 0.32), 0.24, 12, fm)
    build_fern(coll, 'FernC', (0.55, -0.35), 0.30, 13, fm)
    build_trees(coll)
    build_canopy(coll)
    return coll


def setup_world(sc, sky=(0.0011, 0.0019, 0.0050)):
    w = bpy.data.worlds.get('NightWorld') or bpy.data.worlds.new('NightWorld')
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (*sky, 1); bg.inputs[1].default_value = 1.0
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    return w


def add_moon(sc, elev=32, azim=128, strength=2.2, color=(0.56, 0.70, 1.0)):
    ld = bpy.data.lights.new('Moon', 'SUN'); ld.energy = strength; ld.color = color; ld.angle = math.radians(0.8)
    ob = bpy.data.objects.new('Moon', ld); sc.collection.objects.link(ob)
    # direction light travels: from azim/elev toward origin
    el, az = math.radians(elev), math.radians(azim)
    d = Vector((-math.cos(el) * math.cos(az), -math.cos(el) * math.sin(az), -math.sin(el)))
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return ob

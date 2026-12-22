"""Blender: bring every firearm into one frame, model the shotgun, the submachine gun and the missing stock, bake worn steel and walnut, pack.
usage: python guns.py <mh equipment dir> <polyhaven dir> <work dir> <gun> [--nobake]     -> <work dir>/<gun>.npz, <gun>_a.png, <gun>_n.png, <gun>.jpg preview
frame: x right, y forward (muzzle), z up, origin = trigger blade, metres"""
import bpy, bmesh, sys, os, math, glob
import numpy as np, time
T0 = time.time()
def tick(w): print(f'{time.time() - T0:.1f}s {w}', flush=True)
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(__file__))
MH, PH, OUT, GUN = sys.argv[1:5]; BAKE = '--nobake' not in sys.argv; SIZE = int(os.environ.get('SIZE', 0)) or {'pistol': 1024, 'm1911': 1024}.get(GUN, 2048)
PARTS = ['body', 'mag', 'bolt', 'trigger', 'barrels', 'glass']; OB = []

# ------------------------------------------------------------------ materials: everything procedural reads object space, so wear follows the shape
def nodes(name):
    m = bpy.data.materials.get(name)
    if m: return m, None
    m = bpy.data.materials.new(name); m.use_nodes = True; return m, m.node_tree
class N:
    def __init__(s, t): s.t = t
    def n(s, k, **p):
        x = s.t.nodes.new('ShaderNode' + k)
        for a, v in p.items():
            if a.startswith('i_'): x.inputs[int(a[2:])].default_value = v
            else: setattr(x, a, v)
        return x
    def l(s, a, b): s.t.links.new(a, b)
    def math(s, op, a, b=None, c=None, clamp=False):
        x = s.n('Math', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: s.l(v, x.inputs[i])
        return x.outputs[0]
    def noise(s, vec, scale, detail=4, rough=0.55, dist=0): x = s.n('TexNoise'); s.l(vec, x.inputs['Vector']); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail; x.inputs['Roughness'].default_value = rough; x.inputs['Distortion'].default_value = dist; return x.outputs[0]
    def scaled(s, vec, v): x = s.n('Mapping'); s.l(vec, x.inputs[0]); x.inputs['Scale'].default_value = v; return x.outputs[0]
    def ramp(s, f, lo, hi): x = s.n('MapRange', clamp=True, interpolation_type='SMOOTHSTEP'); s.l(f, x.inputs[0]); x.inputs[1].default_value = lo; x.inputs[2].default_value = hi; return x.outputs[0]
    def mix(s, f, a, b):
        x = s.n('Mix', data_type='RGBA')
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            elif isinstance(v, tuple): x.inputs[i].default_value = (*v, 1)
            else: s.l(v, x.inputs[i])
        return x.outputs[2]
    def edge(s, r=0.0016): # 1 on worn outer edges
        b = s.n('Bevel', samples=3); b.inputs['Radius'].default_value = r; g = s.n('NewGeometry'); d = s.n('VectorMath', operation='DOT_PRODUCT'); s.l(b.outputs[0], d.inputs[0]); s.l(g.outputs['Normal'], d.inputs[1]); pt = s.ramp(g.outputs['Pointiness'], 0.5, 0.56); e = s.ramp(d.outputs['Value'], 0.995, 0.90); return s.math('MAXIMUM', e, s.math('MULTIPLY', pt, 0.5)), b.outputs[0]
def finish(N_, m, col, rough, metal, bump=None, nrm=None, amt=0.2, dist=0.0004):
    b = N_.t.nodes['Principled BSDF']
    for k, v in (('Base Color', col), ('Roughness', rough), ('Metallic', metal)):
        if isinstance(v, (int, float)): b.inputs[k].default_value = v
        else: N_.l(v, b.inputs[k])
    if bump is not None: x = N_.n('Bump'); x.inputs['Strength'].default_value = amt; x.inputs['Distance'].default_value = dist; N_.l(bump, x.inputs['Height']); (N_.l(nrm, x.inputs['Normal']) if nrm else None); N_.l(x.outputs[0], b.inputs['Normal'])
    elif nrm: N_.l(nrm, b.inputs['Normal'])
    return m
def steel(name='steel', base=(0.022, 0.025, 0.030), wear=1.0, rust=0.35, rough=0.40):
    m, t = nodes(name)
    if not t: return m
    n = N(t); v = n.n('TexCoord').outputs['Object']; e, bn = n.edge(); big = n.noise(v, 28, 5, 0.6); fine = n.noise(v, 260, 4, 0.6); scr = n.noise(n.scaled(v, (900, 60, 900)), 1, 3, 0.6)
    w = n.ramp(n.math('ADD', n.math('MULTIPLY', e, 0.75 * wear), n.math('MULTIPLY', fine, 0.55)), 0.62, 0.92); hold = n.ramp(big, 0.56, 0.78); r = n.math('MULTIPLY', n.ramp(n.math('ADD', n.noise(v, 75, 6, 0.7), n.math('MULTIPLY', big, 0.4)), 0.80, 0.98), rust)
    c = n.mix(big, base, tuple(x * 1.9 for x in base)); c = n.mix(n.math('MULTIPLY', hold, 0.35), c, (0.075, 0.070, 0.068)); c = n.mix(w, c, (0.33, 0.32, 0.30)); c = n.mix(r, c, (0.095, 0.040, 0.018))
    ro = n.math('ADD', n.math('MULTIPLY', scr, 0.16), rough - 0.10); ro = n.math('SUBTRACT', ro, n.math('MULTIPLY', w, 0.10)); ro = n.math('ADD', ro, n.math('MULTIPLY', r, 0.35), clamp=True)
    return finish(n, m, c, ro, n.math('SUBTRACT', 1.0, n.math('MULTIPLY', r, 0.85)), n.math('ADD', n.math('MULTIPLY', scr, 0.5), n.math('MULTIPLY', fine, 0.5)), bn, 0.10)
def wood(name='wood', a=(0.050, 0.020, 0.008), b=(0.185, 0.082, 0.030), rough=0.42):
    m, t = nodes(name)
    if not t: return m
    n = N(t); v = n.n('TexCoord').outputs['Object']; e, bn = n.edge(0.0025); g = n.noise(n.scaled(v, (52, 3.2, 52)), 1, 6, 0.62, 0.55); fig = n.noise(n.scaled(v, (16, 4, 16)), 1, 3, 0.5, 1.2); pore = n.noise(n.scaled(v, (1500, 55, 1500)), 1, 2, 0.5)
    rings = n.math('ABSOLUTE', n.math('SINE', n.math('ADD', n.math('MULTIPLY', g, 30.0), n.math('MULTIPLY', fig, 14.0)))); f = n.math('ADD', n.math('MULTIPLY', rings, 0.45), n.math('MULTIPLY', g, 0.62)); c = n.mix(n.ramp(f, 0.18, 0.92), a, b); po = n.ramp(pore, 0.60, 0.72); c = n.mix(n.math('MULTIPLY', po, 0.6), c, tuple(x * 0.35 for x in a))
    d = n.ramp(n.noise(v, 22, 5, 0.65), 0.52, 0.75); c = n.mix(n.math('MULTIPLY', d, 0.45), c, (0.022, 0.013, 0.008)); w = n.math('MULTIPLY', e, n.ramp(n.noise(v, 120, 3), 0.42, 0.62)); c = n.mix(n.math('MULTIPLY', w, 0.75), c, (0.30, 0.17, 0.085)); ding = n.noise(v, 85, 3, 0.6)
    return finish(n, m, c, n.math('ADD', n.math('ADD', rough, n.math('MULTIPLY', w, 0.25)), n.math('MULTIPLY', n.math('SUBTRACT', d, 0.4), 0.18), clamp=True), 0.0, n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', 1.0, po), 0.5), n.math('MULTIPLY', n.ramp(ding, 0.30, 0.42), 1.2)), bn, 0.22)
def plain(name, c, rough, metal):
    m, t = nodes(name)
    if not t: return m
    n = N(t); v = n.n('TexCoord').outputs['Object']; e, bn = n.edge(); return finish(n, m, n.mix(n.math('MULTIPLY', e, 0.4), c, tuple(min(1, x * 2.2 + 0.02) for x in c)), n.math('ADD', rough - 0.08, n.math('MULTIPLY', n.noise(v, 90, 4), 0.16)), metal, None, bn)

# ------------------------------------------------------------------ shapes
def add(name, P, F, mat, part='body', smooth=38, bevel=0):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in P], [], [tuple(f) for f in F]); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6], offset=bevel, segments=2, profile=0.6, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(me); bm.free(); return reg(name, me, mat, part, smooth)
def reg(name, me, mat, part, smooth=38):
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if mat: me.materials.clear(); me.materials.append(mat)
    a = me.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', np.full(len(me.polygons), PARTS.index(part), np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(smooth)); OB.append(ob); return ob
def lathe(name, prof, c, mat, part='body', seg=28, axis='y', smooth=35): # prof [(along, radius)]
    P, F = [], []
    for a, r in prof:
        for k in range(seg): t = 2 * math.pi * k / seg; u, w = math.cos(t) * r, math.sin(t) * r; P.append((c[0] + u, c[1] + a, c[2] + w) if axis == 'y' else (c[0] + a, c[1] + u, c[2] + w) if axis == 'x' else (c[0] + u, c[1] + w, c[2] + a))
    for i in range(len(prof) - 1):
        for k in range(seg): j = (k + 1) % seg; F.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
    if prof[0][1] > 1e-5: F.append(tuple(range(seg)))
    if prof[-1][1] > 1e-5: F.append(tuple((len(prof) - 1) * seg + k for k in range(seg)))
    return add(name, P, F, mat, part, smooth)
def plate(name, prof, x0, x1, mat, part='body', bevel=0.001, smooth=38): # side profile [(y, z)] extruded across x
    n = len(prof); P = [(x, y, z) for x in (x0, x1) for y, z in prof]; F = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]; return add(name, P, F, mat, part, smooth, bevel)
def box(name, x0, y0, z0, x1, y1, z1, mat, part='body', bevel=0.001): return plate(name, [(y0, z0), (y1, z0), (y1, z1), (y0, z1)], x0, x1, mat, part, bevel)
def loft(name, sec, mat, part='body', seg=28, p=2.5, top=None, axis='y', smooth=50): # sec [(along, centre across, half width x, half height)], superellipse
    P, F = [], []
    for a, c, hw, hh in sec:
        for k in range(seg):
            t = 2 * math.pi * k / seg; u = math.copysign(abs(math.cos(t)) ** (2 / p), math.cos(t)) * hw; w = math.copysign(abs(math.sin(t)) ** (2 / p), math.sin(t)) * hh + c
            if top is not None: w = min(w, top)
            P.append((u, a, w) if axis == 'y' else (u, w, a))
    n = len(sec)
    for i in range(n - 1):
        for k in range(seg): j = (k + 1) % seg; F.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
    F += [tuple(range(seg)), tuple((n - 1) * seg + k for k in range(seg))]; return add(name, P, F, mat, part, smooth, 0)
def spline(pts, n=6):
    P = [np.array(p, float) for p in pts]; P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        for t in np.linspace(0, 1, n, endpoint=False): a, b, c, d = P[i - 1:i + 3]; out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]
def tube(name, pts, r, mat, part='body', seg=12, flat=(1, 1), n=6): # pts through a spline, section r scaled by flat (across x, in plane)
    C = spline(pts, n) if n > 1 else [np.array(p, float) for p in pts]; P, F = [], []
    for i, c in enumerate(C):
        t = C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]; t /= np.linalg.norm(t); X = np.array([1.0, 0, 0]); X = X - t * X.dot(t); X = X / np.linalg.norm(X) if np.linalg.norm(X) > 1e-3 else np.array([0, 0, 1.0]); Y = np.cross(t, X)
        for k in range(seg): a = 2 * math.pi * k / seg; P.append(c + X * math.cos(a) * r * flat[0] + Y * math.sin(a) * r * flat[1])
    m = len(C)
    for i in range(m - 1):
        for k in range(seg): j = (k + 1) % seg; F.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
    F += [tuple(range(seg)), tuple((m - 1) * seg + k for k in range(seg))]; return add(name, P, F, mat, part, 50)

# ------------------------------------------------------------------ the makehuman-community guns: flat colours in, two materials and moving parts out
def mh(folder, obj, tex, fwd, up, rod, trig, parts, tris):
    from gunpieces import load, pieces
    P, F, UV, FT = load(f'{MH}/{folder}/{obj}'); K = pieces(P, F); c = P.mean(0); Vt = np.linalg.svd(P - c, full_matrices=False)[2]; Q = (P - c) @ Vt.T
    v = np.unique([i for f, q in zip(F, K) if q == rod for i in f]); A = np.linalg.svd(Q[v] - Q[v].mean(0), full_matrices=False)[2][0]; f = np.array([A[0], A[1], 0]); f /= np.linalg.norm(f); f *= np.sign(f[0]) * fwd; u = np.array([-f[1], f[0], 0]); u *= np.sign(u[1]) * up; r = np.cross(f, u)
    if np.linalg.det(Vt) < 0: r = -r # the svd basis is mirrored, so is its cross product
    z0 = 0.5 * (Q[:, 2].min() + Q[:, 2].max()) if folder != 'jaldmic_akm_base' else 0; R = np.column_stack([(Q - [*trig, z0]) @ r, (Q - [*trig, 0]) @ f, (Q - [*trig, 0]) @ u]); body = np.unique([i for q, k in zip(F, K) if k == 0 for i in q]); R[:, 0] -= 0.5 * (R[body, 0].min() + R[body, 0].max())
    from PIL import Image
    im = np.asarray(Image.open(f'{MH}/{folder}/{tex}').convert('RGB')).astype(int); H, W = im.shape[:2]; S = steel(); Wd = wood()
    lab = np.array([(lambda p: p[0] > p[2] + 25)(im[int((1 - np.mean([UV[t, 1] for t in ft]) % 1) * (H - 1)), int(np.mean([UV[t, 0] for t in ft]) % 1 * (W - 1))]) for ft in FT])
    where = {k: pn for pn, ks in parts.items() for k in ks}; pl = np.array([where.get(k, 'body') for k in K]); total = sum(len(f) - 2 for f in F)
    for pn in PARTS:
        for w in (False, True):
            s = [i for i in range(len(F)) if pl[i] == pn and lab[i] == w]
            if not s: continue
            vid, inv = np.unique([k for i in s for k in F[i]], return_inverse=True); fs = []; o = 0
            for i in s: fs.append(tuple(inv[o:o + len(F[i])])); o += len(F[i])
            ob = add(f'{pn}_{w}', R[vid], fs, Wd if w else S, pn, 34)
            if total > tris: m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / total; m.use_collapse_triangulate = True
def ph(folder, origin, parts, shift={}):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=glob.glob(f'{PH}/{folder}/*.gltf')[0]); new = [o for o in bpy.data.objects if o not in before]; T = Matrix(((0, -1, 0, 0), (1, 0, 0, -origin[0]), (0, 0, 1, -origin[2]), (0, 0, 0, 1)))
    for o in new:
        if o.type != 'MESH' or o.name not in parts: continue
        me = o.data.copy(); me.transform(Matrix.Translation(shift.get(o.name, (0, 0, 0))) @ T @ o.matrix_world); part = parts[o.name]
        ob = bpy.data.objects.new(o.name + '_x', me); bpy.context.collection.objects.link(ob); a = me.attributes.new('part', 'INT', 'FACE'); idx = np.zeros(len(me.polygons), int); me.polygons.foreach_get('material_index', idx); gl = np.array(['glass' in m.name for m in me.materials])[idx]; a.data.foreach_set('value', np.where(gl, PARTS.index('glass'), PARTS.index(part)).astype(np.int32)); OB.append(ob)
    for o in new: bpy.data.objects.remove(o)

bpy.ops.wm.read_factory_settings(use_empty=True)
if GUN == 'pistol': ph('service_pistol', (0.053, 0, 0.026), {'service_pistol_pistol_a': 'body', 'service_pistol_slide_a': 'bolt', 'service_pistol_hammer_a': 'body', 'service_pistol_trigger_a': 'trigger', 'service_pistol_magazine_loaded': 'mag'}, {'service_pistol_magazine_loaded': (0, 0.0925, 0.0012)})
if GUN == 'rifle': ph('bolt_action_rifle_7_62', (-0.288, 0, -0.010), {'bolt_action_rifle_7_62': 'body', 'bolt_action_rifle_7_62_bolt_a': 'bolt', 'bolt_action_rifle_7_62_bolt_b': 'body', 'bolt_action_rifle_7_62_scope': 'body', 'bolt_action_rifle_7_62_wrap': 'body', 'bolt_action_rifle_7_62_trigger': 'trigger'}, {'bolt_action_rifle_7_62_scope': (0.007, 0, 0)})
if GUN == 'm1911': mh('jaldmic_m1911a1', 'colt_m1911a1.obj', 'colt_m1911a1.png', -1, -1, 1, (-0.045, 0.022), {'bolt': [1, 5, 6, 12], 'trigger': [3, 4]}, 9000)
if GUN == 'l1a1': mh('jaldmic_l1a1', 'l1a1.obj', 'l1a1.png', 1, -1, 24, (-0.171, 0.052), {'mag': [23], 'trigger': [20], 'bolt': [15]}, 24000)
if GUN == 'akm':
    mh('jaldmic_akm_base', 'akm.obj', 'akm.png', -1, 1, 25, (0.178, 0.0), {'mag': [0], 'trigger': [7], 'bolt': [18, 24]}, 20000); S, Wd = steel(), wood()
    loft('stock', [(-0.088, 0.030, 0.0145, 0.0165), (-0.118, 0.026, 0.0135, 0.0165), (-0.165, 0.012, 0.0150, 0.0220), (-0.230, -0.008, 0.0175, 0.0340), (-0.300, -0.028, 0.0195, 0.0480), (-0.338, -0.038, 0.0200, 0.0560)], Wd, p=2.9); loft('butt', [(-0.3385, -0.038, 0.0203, 0.0565), (-0.3425, -0.039, 0.0203, 0.0565), (-0.3445, -0.039, 0.0185, 0.0545)], S, p=2.9); tube('sling', [(-0.0165, -0.235, -0.002), (-0.024, -0.236, 0.006), (-0.024, -0.262, 0.006), (-0.0165, -0.263, -0.002)], 0.0016, S, seg=8)
if GUN == 'shotgun':
    S = steel('steel', (0.030, 0.027, 0.026), 1.2, 0.5, 0.36); C = steel('case', (0.085, 0.075, 0.066), 1.3, 0.45, 0.42); Wd = wood('wood', (0.042, 0.016, 0.006), (0.165, 0.070, 0.024), 0.36); z = 0.049; L = 0.655; y0 = 0.052
    for s in (-1, 1): lathe('barrel', [(0, 0.0095), (0, 0.0136), (0.03, 0.0136), (0.06, 0.0129), (0.25, 0.0116), (L - 0.001, 0.0108), (L, 0.0104), (L, 0.0092), (L - 0.12, 0.0091), (L - 0.12, 0.0001)], (s * 0.0126, y0, z), S, 'barrels', 30); lathe('chamber', [(0.0, 0.0094), (0.07, 0.0092), (0.07, 0.0001)], (s * 0.0126, y0 - 0.0004, z), plain('dark', (0.006, 0.006, 0.007), 0.6, 0.6), 'barrels', 20)
    box('rib', -0.0042, y0, z + 0.004, 0.0042, y0 + L - 0.001, z + 0.0128, S, 'barrels', 0.0008); box('underrib', -0.0035, y0 + 0.02, z - 0.0115, 0.0035, y0 + L - 0.001, z - 0.004, S, 'barrels', 0.0006); lathe('bead', [(-0.0018, 0.0001), (-0.0013, 0.0013), (0, 0.0018), (0.0013, 0.0013), (0.0018, 0.0001)], (0, y0 + L - 0.012, z + 0.0142), plain('brass', (0.55, 0.36, 0.12), 0.3, 1.0), 'barrels', 12)
    plate('lump', [(y0, z - 0.012), (y0 + 0.045, z - 0.012), (y0 + 0.040, z - 0.028), (y0 + 0.012, z - 0.032), (y0, z - 0.026)], -0.006, 0.006, S, 'barrels', 0.0012); loft('fore', [(y0 + 0.052, 0.040, 0.0190, 0.0150), (y0 + 0.062, 0.038, 0.0218, 0.0180), (y0 + 0.13, 0.036, 0.0226, 0.0200), (y0 + 0.20, 0.037, 0.0212, 0.0188), (y0 + 0.235, 0.040, 0.0180, 0.0150), (y0 + 0.247, 0.043, 0.0130, 0.0095)], Wd, 'barrels', 32, 2.4, z + 0.001); loft('foreiron', [(y0 + 0.040, 0.041, 0.0188, 0.0150), (y0 + 0.0525, 0.040, 0.0194, 0.0156)], C, 'barrels', 32, 2.4, z + 0.001)
    plate('action', [(y0 - 0.0006, 0.0615), (y0 - 0.010, 0.0665), (y0 - 0.026, 0.0665), (y0 - 0.050, 0.060), (-0.050, 0.050), (-0.078, 0.041), (-0.080, 0.010), (-0.050, 0.006), (0.030, 0.006), (0.085, 0.009), (0.094, 0.016), (0.094, 0.0255), (y0, 0.0275)], -0.0232, 0.0232, C, 'body', 0.0042, 40); plate('sideplate', [(0.036, 0.024), (0.028, 0.052), (-0.030, 0.050), (-0.064, 0.036), (-0.066, 0.018), (-0.03, 0.012), (0.02, 0.012)], -0.0246, 0.0246, C, 'body', 0.0012)
    for s in (-1, 1):
        lathe('pin', [(0, 0.0046), (0.0012, 0.0044), (0.0018, 0.0036), (0.0018, 0.0001)], (s * 0.0245 if s > 0 else -0.0263, -0.012, 0.030), S, 'body', 16, 'x'); plate('hammer', [(0.004, 0.040), (0.010, 0.058), (0.016, 0.070), (0.012, 0.078), (0.003, 0.080), (-0.010, 0.086), (-0.013, 0.083), (-0.003, 0.074), (-0.001, 0.066), (-0.006, 0.048), (-0.006, 0.040)], s * 0.0155 - 0.0035, s * 0.0155 + 0.0035, S, 'body', 0.0011)
        tube('trigger', [(s * 0.0035, 0.004 + s * 0.009, 0.008), (s * 0.0035, 0.006 + s * 0.009, -0.004), (s * 0.0035, 0.002 + s * 0.009, -0.013), (s * 0.0035, 0.005 + s * 0.009, -0.019)], 0.0022, S, 'trigger', 10, (1.35, 0.7), 5)
    tube('guard', [(0, 0.048, 0.007), (0, 0.044, -0.010), (0, 0.026, -0.024), (0, -0.004, -0.028), (0, -0.034, -0.022), (0, -0.054, -0.006), (0, -0.092, 0.000), (0, -0.112, -0.001)], 0.0028, S, 'body', 12, (2.3, 0.55), 7); plate('lever', [(0.030, 0.0660), (0.022, 0.0705), (-0.020, 0.0640), (-0.030, 0.0610), (-0.028, 0.0575), (0.0, 0.0610)], -0.0062, 0.0062, S, 'body', 0.0014)
    loft('stock', [(-0.076, 0.0262, 0.0222, 0.0165), (-0.092, 0.0215, 0.0195, 0.0175), (-0.125, 0.0120, 0.0168, 0.0172), (-0.165, 0.0030, 0.0170, 0.0200), (-0.210, -0.0050, 0.0190, 0.0290), (-0.270, -0.0180, 0.0212, 0.0430), (-0.330, -0.0310, 0.0226, 0.0560), (-0.362, -0.0370, 0.0230, 0.0610)], Wd, 'body', 36, 2.35); loft('butt', [(-0.3625, -0.037, 0.0230, 0.0610), (-0.3675, -0.0375, 0.0230, 0.0612), (-0.3700, -0.0375, 0.0210, 0.0590)], plain('horn', (0.020, 0.016, 0.013), 0.45, 0.0), 'body', 36, 2.35)
if GUN == 'smg':
    S = steel('steel', (0.024, 0.026, 0.027), 1.15, 0.45, 0.44); D = plain('dark', (0.005, 0.005, 0.006), 0.6, 0.5); G = steel('green', (0.030, 0.036, 0.027), 1.2, 0.5, 0.52); Wd = wood(); z = 0.050
    lathe('tube', [(-0.128, 0.0001), (-0.128, 0.0125), (-0.1265, 0.0150), (-0.122, 0.0166), (-0.110, 0.0166), (-0.1095, 0.0188), (0.150, 0.0188), (0.151, 0.0196), (0.166, 0.0196), (0.167, 0.0165)], (0, 0, z), G, seg=36); [lathe('knurl', [(0, 0.0160), (0.0008, 0.0176), (0.0024, 0.0176), (0.0032, 0.0160)], (0, -0.1215 + k * 0.0042, z), S, seg=36) for k in range(3)]
    # perforated jacket: a grid with slots left out, then given thickness
    seg, P, F = 48, [], []; ys = [0.166]; hole = []
    for r in range(5): a = 0.176 + r * 0.028; ys += [a, a + 0.004, a + 0.014, a + 0.018]; hole.append(len(ys) - 4)
    ys.append(0.322)
    for y in ys: P += [(math.cos(2 * math.pi * k / seg) * 0.0165, y, z + math.sin(2 * math.pi * k / seg) * 0.0165) for k in range(seg)]
    for i in range(len(ys) - 1):
        for k in range(seg):
            q = k % 8; row = next((h for h in hole if h <= i < h + 3), None); slot = row is not None and ((i == row + 1 and q in (2, 3, 4, 5)) or (i != row + 1 and q in (3, 4)))
            if not slot: j = (k + 1) % seg; F.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
    ob = add('jacket', P, F, G, 'body', 35); m = ob.modifiers.new('s', 'SOLIDIFY'); m.thickness = 0.0016; m.offset = -1
    lathe('nose', [(0.320, 0.0110), (0.320, 0.0172), (0.327, 0.0172), (0.329, 0.0150), (0.329, 0.0098)], (0, 0, z), S, seg=36); lathe('inner', [(0.14, 0.0092), (0.342, 0.0092), (0.3435, 0.0080), (0.3435, 0.0050), (0.24, 0.0048), (0.24, 0.0001)], (0, 0, z), S, seg=24)
    plate('housing', [(0.050, 0.036), (0.050, 0.014), (0.030, 0.0095), (-0.062, 0.0095), (-0.078, 0.016), (-0.082, 0.036)], -0.0125, 0.0125, G, 'body', 0.0018); box('well', -0.0142, 0.054, -0.014, 0.0142, 0.098, 0.040, G, 'body', 0.0022); box('welllip', -0.0156, 0.0525, -0.0145, 0.0156, 0.0995, -0.0095, G, 'body', 0.0012); plate('catch', [(0.052, 0.004), (0.046, 0.000), (0.043, -0.014), (0.047, -0.016), (0.052, -0.006)], -0.006, 0.006, S, 'body', 0.0008)
    P, F = [], []; rows = 10 # magazine with pressed ribs, slightly curved
    for i in range(rows + 1):
        t = i / rows; zz = 0.030 - t * 0.215; yy = 0.076 + 0.016 * t * t
        P += [(x, yy + y, zz + y * 0.16 * t) for x, y in ((-0.0112, -0.0165), (0.0112, -0.0165), (0.0112, -0.006), (0.0098, -0.004), (0.0098, 0.004), (0.0112, 0.006), (0.0112, 0.0165), (-0.0112, 0.0165), (-0.0112, 0.006), (-0.0098, 0.004), (-0.0098, -0.004), (-0.0112, -0.006))]
    for i in range(rows):
        for k in range(12): j = (k + 1) % 12; F.append((i * 12 + k, i * 12 + j, (i + 1) * 12 + j, (i + 1) * 12 + k))
    F += [tuple(range(12)), tuple(rows * 12 + k for k in range(12))]; add('mag', P, F, S, 'mag', 30, 0.0007); plate('magfoot', [(0.073, -0.1835), (0.111, -0.1775), (0.1105, -0.1825), (0.073, -0.1885)], -0.0128, 0.0128, S, 'mag', 0.001)
    P, F = [], []; secs = [(0.012, -0.050, 0.0130, 0.0165), (0.000, -0.0535, 0.0150, 0.0185), (-0.030, -0.0620, 0.0158, 0.0180), (-0.062, -0.0715, 0.0155, 0.0188), (-0.088, -0.0800, 0.0160, 0.0200), (-0.096, -0.0825, 0.0148, 0.0186)]; loft('grip', secs, Wd, 'body', 28, 2.7, None, 'z')
    tube('guard', [(0, 0.047, 0.012), (0, 0.045, -0.012), (0, 0.030, -0.026), (0, 0.0, -0.028), (0, -0.026, -0.024), (0, -0.036, -0.006)], 0.0026, S, 'body', 12, (2.2, 0.6), 7); tube('trigger', [(0, 0.004, 0.012), (0, 0.006, 0.0), (0, 0.001, -0.010), (0, 0.004, -0.018)], 0.0026, S, 'trigger', 10, (1.5, 0.7), 5)
    box('slot', 0.0165, 0.010, z + 0.004, 0.0192, 0.135, z + 0.011, D, 'body', 0); lathe('handle', [(0, 0.0036), (0.012, 0.0036), (0.0125, 0.0052), (0.030, 0.0056), (0.032, 0.0042), (0.032, 0.0001)], (0.017, 0.112, z + 0.0075), S, 'bolt', 18, 'x'); box('port', 0.0150, 0.056, z - 0.004, 0.0190, 0.100, z + 0.010, D, 'body', 0)
    for s in (-1, 1): tube('stock', [(s * 0.0128, -0.075, 0.032), (s * 0.0145, -0.13, 0.031), (s * 0.0145, -0.30, 0.022), (s * 0.0140, -0.330, 0.012), (s * 0.0120, -0.338, -0.010), (s * 0.0100, -0.338, -0.055), (s * 0.0040, -0.337, -0.072), (0, -0.337, -0.074)], 0.0042, S, 'body', 12, (1, 1), 7)
    tube('stockx', [(-0.0142, -0.300, 0.022), (0.0142, -0.300, 0.022)], 0.0036, S, n=1); plate('rear', [(-0.098, z + 0.017), (-0.070, z + 0.017), (-0.074, z + 0.0275), (-0.094, z + 0.0275)], -0.0085, 0.0085, S, 'body', 0.001)
    for s in (-1, 1): box('rearleaf', s * 0.0036 - 0.0020, -0.090, z + 0.0265, s * 0.0036 + 0.0020, -0.0865, z + 0.0345, S, 'body', 0.0005); plate('ear', [(0.300, z + 0.014), (0.316, z + 0.014), (0.313, z + 0.036), (0.304, z + 0.036)], s * 0.0078 - 0.0011, s * 0.0078 + 0.0011, S, 'body', 0.0007)
    box('foot', -0.0092, 0.298, z + 0.0125, 0.0092, 0.318, z + 0.0185, S, 'body', 0.001); plate('post', [(0.3055, z + 0.017), (0.3115, z + 0.017), (0.3100, z + 0.0325), (0.3075, z + 0.0325)], -0.0010, 0.0010, S, 'body', 0.0003)

# ------------------------------------------------------------------ one object, one fresh unwrap, bake
dg = bpy.context.evaluated_depsgraph_get(); done = []
for ob in OB:
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg); o2 = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(o2); done.append(o2)
for o in OB: bpy.data.objects.remove(o)
for o in bpy.data.objects: o.select_set(False)
for o in done: o.select_set(True)
bpy.context.view_layer.objects.active = done[0]; bpy.ops.object.join(); G = bpy.context.view_layer.objects.active; me = G.data
me.materials.foreach_get if 0 else None
uv = me.uv_layers.new(name='bake'); me.uv_layers.active = uv; uv.active_render = False
tick('joined'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0035, area_weight=0.3, correct_aspect=True, scale_to_bounds=False); tick('unwrapped'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin=0.003); bpy.ops.object.mode_set(mode='OBJECT')
tick('packed'); P = np.array([v.co[:] for v in me.vertices]); print(GUN, 'verts', len(P), 'tris', len(me.polygons), 'min', P.min(0).round(3), 'max', P.max(0).round(3), flush=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.use_denoising = False; sc.render.bake.margin = 6; sc.render.bake.margin_type = 'EXTEND'
def bake(kind, color, samples, sock=None):
    img = bpy.data.images.new(kind + str(sock), SIZE, SIZE, alpha=False, float_buffer=False); img.colorspace_settings.name = 'sRGB' if color else 'Non-Color'; undo = []
    for m in me.materials:
        t = m.node_tree; x = t.nodes.new('ShaderNodeTexImage'); x.image = img; t.nodes.active = x; undo.append((t, x, None, None))
        if sock:
            b = next(q for q in t.nodes if q.type == 'BSDF_PRINCIPLED'); s = b.inputs[sock]; e = t.nodes.new('ShaderNodeEmission'); out = next(q for q in t.nodes if q.type == 'OUTPUT_MATERIAL'); old = out.inputs[0].links[0].from_socket
            if s.is_linked: t.links.new(s.links[0].from_socket, e.inputs[0])
            else: v = s.default_value; e.inputs[0].default_value = tuple(v) if hasattr(v, '__len__') else (v, v, v, 1)
            t.links.new(e.outputs[0], out.inputs[0]); undo[-1] = (t, x, e, (old, out))
    tick(kind + str(sock)); sc.cycles.samples = samples; bpy.ops.object.bake(type=kind, margin=6, use_clear=True); a = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(a)
    for t, x, e, o in undo:
        if o: t.links.new(o[0], o[1].inputs[0]); t.nodes.remove(e)
        t.nodes.remove(x)
    bpy.data.images.remove(img); return a.reshape(SIZE, SIZE, 4)[::-1, :, :3]
from PIL import Image
if BAKE:
    C = bake('EMIT', True, 4, 'Base Color'); R = bake('EMIT', False, 2, 'Roughness')[..., 0]; M = bake('EMIT', False, 2, 'Metallic')[..., 0]; NN = bake('NORMAL', False, 6); A = bake('AO', False, 12)[..., 0]
    Image.fromarray((np.dstack([C, A]) * 255 + 0.5).clip(0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/{GUN}_a.png'); Image.fromarray((np.dstack([NN[..., 0], NN[..., 1], R, 0.5 + 0.5 * M]) * 255 + 0.5).clip(0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/{GUN}_n.png')
def dump(me):
    nl = len(me.loops); nt = len(me.polygons); lv = np.zeros(nl, int); me.loops.foreach_get('vertex_index', lv); u = np.zeros(nl * 2, np.float32); me.uv_layers['bake'].data.foreach_get('uv', u); n = np.zeros(nl * 3, np.float32); me.corner_normals.foreach_get('vector', n); p = np.zeros(nt, np.int32); me.attributes['part'].data.foreach_get('value', p); co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)[lv]; n = n.reshape(-1, 3); u = u.reshape(-1, 2); pc = np.repeat(p, 3); key = np.column_stack([lv, np.round(u * 8192), np.round(n * 90), pc]); _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); return co[fi], n[fi], u[fi], pc[fi], inv.reshape(-1, 3)
out = {}
for l, tr in enumerate((None, 2600, 620)):
    if tr:
        m = G.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tr / len(me.polygons)); m.use_collapse_triangulate = True; dg = bpy.context.evaluated_depsgraph_get(); q = bpy.data.meshes.new_from_object(G.evaluated_get(dg), depsgraph=dg); G.modifiers.clear()
        if 'part' not in q.attributes: raise SystemExit('lost parts')
    else: q = me
    for k, v in zip('PNUKF', dump(q)): out[f'{k}{l}'] = v
np.savez_compressed(f'{OUT}/{GUN}.npz', **out); print(GUN, [out[f'F{l}'].shape[0] for l in range(3)], 'verts', out['P0'].shape[0], {PARTS[k]: int((out['K0'] == k).sum()) for k in np.unique(out['K0'])}, flush=True)
if BAKE: # look at what was baked
    m = bpy.data.materials.new('look'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; ia = t.nodes.new('ShaderNodeTexImage'); ia.image = bpy.data.images.load(f'{OUT}/{GUN}_a.png'); ia.image.alpha_mode = 'CHANNEL_PACKED'; i2 = t.nodes.new('ShaderNodeTexImage'); i2.image = bpy.data.images.load(f'{OUT}/{GUN}_n.png'); i2.image.colorspace_settings.name = 'Non-Color'; i2.image.alpha_mode = 'CHANNEL_PACKED'; n = N(t); sp = t.nodes.new('ShaderNodeSeparateColor'); n.l(i2.outputs[0], sp.inputs[0]); cb = t.nodes.new('ShaderNodeCombineColor'); n.l(sp.outputs[0], cb.inputs[0]); n.l(sp.outputs[1], cb.inputs[1]); cb.inputs[2].default_value = 1; nm = t.nodes.new('ShaderNodeNormalMap'); n.l(cb.outputs[0], nm.inputs['Color']); n.l(nm.outputs[0], b.inputs['Normal']); n.l(ia.outputs[0], b.inputs['Base Color']); n.l(sp.outputs[2], b.inputs['Roughness']); n.l(n.math('MULTIPLY', n.math('SUBTRACT', i2.outputs[1], 0.5), 2.0), b.inputs['Metallic'])
    me.uv_layers['bake'].active_render = True; me.materials.clear(); me.materials.append(m); w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.6, 0.68, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    for e, r in ((4, (0.7, 0.35, 0.3)), (2.0, (1.2, -0.6, 2.2))): s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = e; s.rotation_euler = r; bpy.context.collection.objects.link(s)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); bpy.context.collection.objects.link(c); sc.camera = c; c.data.type = 'ORTHO'; x0, x1 = P[:, 1].min(), P[:, 1].max(); c.data.ortho_scale = (x1 - x0) * 1.06; sc.render.resolution_x = 1500; sc.render.resolution_y = int(1500 * max(0.36, (P[:, 2].max() - P[:, 2].min()) / (x1 - x0) * 1.0)); sc.cycles.samples = 24; sc.view_settings.view_transform = 'Standard'
    c.location = (3, (x0 + x1) / 2, (P[:, 2].min() + P[:, 2].max()) / 2); c.rotation_euler = (math.pi / 2, 0, math.pi / 2); sc.render.image_settings.file_format = 'JPEG'; sc.render.filepath = f'{OUT}/{GUN}.jpg'; bpy.ops.render.render(write_still=True)

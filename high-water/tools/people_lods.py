"""Blender: decimate the assembled people into three detail levels and pack them for the page.
usage: python people_lods.py <people dir> <out dir> [--preview file.png]"""
import bpy, bmesh, sys, os, json, gzip, base64, glob
import numpy as np
SRC, OUT = sys.argv[1:3]; PREV = sys.argv[sys.argv.index('--preview') + 1] if '--preview' in sys.argv else None
ONLY = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
def budget(n):
    for k, v in {'skin': 5600, 'low-poly': 172, 'eyelash': 368, 'eyebrow': 192, 'coveralls': 6200, 'hooded': 6000, 'sweater': 3600, 'boots': 2600, 'helmet': 1900, 'shirt': 5200, 'trousers': 3000, 'jeans': 3000, 'cap': 1300, 'hat': 448, 'ponytail': 3600, 'bob': 4200, 'short': 2800}.items():
        if k in n: return v
    return 3000
def make(name, d, part, g=None):
    if g is not None: d = {k: d[f'g{g}_{k}'] for k in ('P', 'N', 'UV', 'W', 'F')}
    F = d['F'][d['K'] == part] if g is None else d['F']; vid, inv = np.unique(F, return_inverse=True); P = d['P'][vid]; key, w = np.unique(np.round(P, 5), axis=0, return_inverse=True); w = w.ravel()
    first = np.zeros(len(key), int); first[w[::-1]] = np.arange(len(vid))[::-1]; Fw = w[inv.reshape(-1, 3)]; ok = (Fw[:, 0] != Fw[:, 1]) & (Fw[:, 1] != Fw[:, 2]) & (Fw[:, 0] != Fw[:, 2])
    Fu = inv.reshape(-1, 3)[ok]; Fw = Fw[ok]; me = bpy.data.meshes.new(name); me.from_pydata(key.tolist(), [], Fw.tolist()); uvl = me.uv_layers.new(name='uv'); UV = d['UV'][vid]
    # blender may drop duplicate faces: match by loop vertex
    lv = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lv)
    if len(lv) == Fw.size: uvl.data.foreach_set('uv', UV[Fu.ravel()].astype(np.float32).ravel())
    else: raise RuntimeError('face count changed')
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); W = d['W'][vid][first]
    for b in range(W.shape[1]):
        ids = np.where(W[:, b] > 0.004)[0]
        if len(ids):
            g = ob.vertex_groups.new(name=str(b))
            for i in ids: g.add([int(i)], float(W[i, b]), 'REPLACE')
    return ob
def reduced(ob, tris):
    n = len(ob.data.polygons)
    if n > tris * 1.05:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True; m.use_symmetry = False
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); me = bpy.data.meshes.new_from_object(ev, depsgraph=dg); ob.modifiers.clear(); return me
def dump(me, nb, groups):
    me.calc_loop_triangles(); nv = len(me.vertices); P = np.zeros(nv * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); N = np.zeros(nv * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    W = np.zeros((nv, nb))
    for v in me.vertices:
        for g in v.groups: W[v.index, groups[g.group]] = g.weight
    nl = len(me.loops); lv = np.zeros(nl, int); me.loops.foreach_get('vertex_index', lv); uv = np.zeros(nl * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    T = np.array([t.loops[:] for t in me.loop_triangles]).reshape(-1, 3); key = np.column_stack([lv, np.round(uv * 4096)]); _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    return P[lv[fi]], N[lv[fi]], uv[fi], W[lv[fi]], inv[T]
blob = []; off = 0
def put(a):
    global off
    b = a.tobytes(); pad = (4 - off % 4) % 4; blob.append(b'\0' * pad); off += pad; o = off; blob.append(b); off += len(b); return o
bpy.ops.wm.read_factory_settings(use_empty=True); meta = {}; names = sorted(os.path.basename(f)[:-4] for f in glob.glob(SRC + '/*.npz'))
for k, name in enumerate(names):
    if ONLY and name not in ONLY: continue
    d = dict(np.load(f'{SRC}/{name}.npz')); parts = [str(x) for x in d['names']]; nb = d['W'].shape[1]; lods = [[], [], []]
    hats = set(int(h) for h in d['hats']); order = [i for i in range(len(parts)) if i not in hats] + sorted(hats); hat0 = [0, 0, 0]
    for pi in order:
        pn = parts[pi]
        if pi in hats and not hat0[0]: hat0 = [sum(int(q[4].size) for q in L) for L in lods]
        ob = make(f'{name}_{pn}', d, pi); groups = [int(g.name) for g in ob.vertex_groups]; b = budget(pn)
        for l, r in enumerate((1, 0.30, 0.085)):
            if l and 'eyelash' in pn: continue
            if l == 2 and ('eyebrow' in pn or 'low-poly' in pn): continue
            me = reduced(ob, max(24, int(b * r))); lods[l].append(dump(me, nb, groups)); bpy.data.meshes.remove(me)
        bpy.data.objects.remove(ob)
    for g, gn in enumerate(('vest', 'pack')):
        ob = make(f'{name}_{gn}', d, 0, g); groups = [int(q.name) for q in ob.vertex_groups]; L = []
        for r in (1, 0.3): L.append([dump(reduced(ob, int(len(d[f'g{g}_F']) * r)), nb, groups)])
        lods += L; hat0 += [0, 0]; bpy.data.objects.remove(ob)
    entry = dict(lods=[], joints=np.round(d['J'], 4).tolist(), h=float(d['P'][:, 1].max()))
    for li, L in enumerate(lods):
        n0 = 0; Ps, Ns, Us, Ws, Fs = [], [], [], [], []
        for P, N, U, W, F in L: Ps.append(P); Ns.append(N); Us.append(U); Ws.append(W); Fs.append(F + n0); n0 += len(P)
        P, N, U, W, F = map(np.concatenate, (Ps, Ns, Us, Ws, Fs)); I = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, I, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9); w8 = np.floor(w * 255 + 0.5).astype(int); w8[:, 0] += 255 - w8.sum(1)
        lo, hi = P.min(0), P.max(0); q = np.zeros((len(P), 4), np.uint16); q[:, :3] = np.round((P - lo) / (hi - lo) * 65535); nn = np.zeros((len(P), 4), np.int8); nn[:, :3] = np.round(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9) * 127)
        idx = F.astype(np.uint16 if len(P) < 65536 else np.uint32)
        entry['lods'].append(dict(hat=hat0[li], n=len(P), t=int(F.size), i32=int(len(P) >= 65536), lo=np.round(lo, 5).tolist(), hi=np.round(hi, 5).tolist(), p=put(q), nr=put(nn), uv=put(np.round(np.clip(U, 0, 1) * 65535).astype(np.uint16)), bi=put(I.astype(np.uint8)), bw=put(w8.astype(np.uint8)), ix=put(idx)))
    meta[name] = entry; print(name, [(l['n'], l['t'] // 3) for l in entry['lods']], flush=True)
os.makedirs(OUT, exist_ok=True); raw = b''.join(blob)
if not ONLY:
    open(f'{OUT}/people.b64.txt', 'w').write(base64.b64encode(gzip.compress(raw, 9)).decode()); json.dump(dict(bones=[str(b) for b in d['bones']], people=meta), open(f'{OUT}/people.json', 'w')); print('people', len(raw), os.path.getsize(f'{OUT}/people.b64.txt'))
if PREV:
    import mathutils
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    show = [n for n in names if n in meta]
    for k, name in enumerate(show):
        for l in (((0, 3, 5) if '--gear' in sys.argv else (0,)) if len(show) > 2 or '--gear' in sys.argv else (0, 1, 2)):
            e = meta[name]['lods'][l]; A = lambda o, t, c: np.frombuffer(raw, t, c, o); P = A(e['p'], np.uint16, e['n'] * 4).reshape(-1, 4)[:, :3] / 65535 * (np.array(e['hi']) - e['lo']) + e['lo']; UV = A(e['uv'], np.uint16, e['n'] * 2).reshape(-1, 2) / 65535; F = A(e['ix'], np.uint32 if e['i32'] else np.uint16, e['t']).reshape(-1, 3)
            me = bpy.data.meshes.new(name); me.from_pydata(np.column_stack([P[:, 0], -P[:, 2], P[:, 1]]).tolist(), [], F.tolist()); u = me.uv_layers.new(); lv = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); uv = UV[lv].copy(); uv[:, 1] = 1 - uv[:, 1]; u.data.foreach_set('uv', uv.astype(np.float32).ravel()); me.shade_smooth()
            ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); ob.location.x = k * 0.95 + (l * 0.95 if l < 3 else 0); ob.rotation_euler.z = float(sys.argv[sys.argv.index('--turn') + 1]) if '--turn' in sys.argv else 0; mat = bpy.data.materials.new(name); mat.use_nodes = True; nt = mat.node_tree; bs = nt.nodes['Principled BSDF']; ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(f'{SRC}/{name}_a.png') if l < 3 else bpy.data.images.new('c', 8, 8); nt.links.new(ti.outputs[0], bs.inputs['Base Color']); gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.45; nt.links.new(ti.outputs[1], gt.inputs[0]); nt.links.new(gt.outputs[0], bs.inputs['Alpha']); bs.inputs['Roughness'].default_value = 0.8; (nt.links.clear(), nt.links.new(bs.outputs[0], nt.nodes['Material Output'].inputs[0]), setattr(bs.inputs['Base Color'], 'default_value', (0.13, 0.14, 0.07, 1) if l == 3 else (0.16, 0.12, 0.06, 1))) if l >= 3 else None; me.materials.append(mat)
    n = max(1, len(show) if len(show) > 2 or '--gear' in sys.argv else len(show) + 2); sc = bpy.context.scene; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.58, 0.7, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3.2; s.rotation_euler = (0.9, 0.2, 0.5); bpy.context.collection.objects.link(s); c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); bpy.context.collection.objects.link(c); sc.camera = c; c.data.type = 'ORTHO'; zoom = '--face' in sys.argv; c.data.ortho_scale = max(n * 0.95, 2.1) if not zoom else n * 0.95 * 0.5; c.location = ((n - 1) * 0.95 / 2, -6, 0.98 if not zoom else 1.62); c.rotation_euler = (np.pi / 2, 0, 0)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.resolution_x = min(1900, 300 * n); sc.render.resolution_y = int(sc.render.resolution_x * 2.05 / c.data.ortho_scale) if not zoom else 600; sc.render.filepath = PREV; sc.view_settings.view_transform = 'Standard'; bpy.ops.render.render(write_still=True)

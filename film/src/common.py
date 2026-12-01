"""Blender helpers shared by all build scripts (run inside bpy)."""
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix

TEX = '/home/user/film-work/tex'


# ---------------------------------------------------------------- meshes
def mesh_from_arrays(name, verts, faces, uvs=None, smooth=True, uv_name='UVMap'):
    """verts (N,3); faces list of index tuples; uvs per-loop list aligned with faces."""
    me = bpy.data.meshes.new(name)
    verts = np.asarray(verts, dtype=np.float64)
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    sizes = np.array([len(f) for f in faces], dtype=np.int32)
    loops = np.concatenate([np.asarray(f, dtype=np.int32) for f in faces]) if len(faces) else np.zeros(0, np.int32)
    me.loops.add(len(loops))
    me.loops.foreach_set('vertex_index', loops)
    me.polygons.add(len(faces))
    starts = np.concatenate([[0], np.cumsum(sizes)[:-1]]).astype(np.int32)
    me.polygons.foreach_set('loop_start', starts)
    me.update(calc_edges=True)
    if uvs is not None:
        uvl = me.uv_layers.new(name=uv_name)
        uvl.data.foreach_set('uv', np.asarray(uvs, dtype=np.float32).ravel())
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(faces), dtype=bool))
    me.validate(clean_customdata=False)
    return me


def obj_from_mesh(me, coll=None, name=None):
    ob = bpy.data.objects.new(name or me.name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def grid_faces(rows, cols, wrap_cols=False, offset=0):
    """Quad faces for a rows x cols vertex grid (row-major)."""
    faces = []
    cmax = cols if wrap_cols else cols - 1
    for i in range(rows - 1):
        for j in range(cmax):
            j1 = (j + 1) % cols
            a = offset + i * cols + j; b = offset + i * cols + j1
            c = offset + (i + 1) * cols + j1; d = offset + (i + 1) * cols + j
            faces.append((a, b, c, d))
    return faces


def revolve(profile_rz, segs, close_bottom=False, close_top=False, uv_v=None):
    """Revolve (r,z) profile around Z. Returns verts, faces, per-loop uvs.
    Profile points with r==0 are not collapsed (keep small r>0 for poles)."""
    prof = np.asarray(profile_rz, dtype=np.float64)
    n = len(prof)
    ang = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    V = np.zeros((n, segs, 3))
    V[:, :, 0] = prof[:, 0:1] * np.cos(ang)[None]
    V[:, :, 1] = prof[:, 0:1] * np.sin(ang)[None]
    V[:, :, 2] = prof[:, 1:2]
    verts = V.reshape(-1, 3)
    faces = grid_faces(n, segs, wrap_cols=True)
    if uv_v is None:
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]
        uv_v = d / max(d[-1], 1e-9)
    uvs = []
    for i in range(n - 1):
        for j in range(segs):
            u0 = j / segs; u1 = (j + 1) / segs
            uvs += [(u0, uv_v[i]), (u1, uv_v[i]), (u1, uv_v[i + 1]), (u0, uv_v[i + 1])]
    return verts, faces, uvs


def sweep_tube(path, radius, ring=12, closed=False, cap=True):
    """Sweep a circle along a polyline (parallel transport frames).
    radius: float or array per path point. Returns verts, faces, uvs, s(param per vertex)."""
    P = np.asarray(path, dtype=np.float64)
    n = len(P)
    rad = np.broadcast_to(np.asarray(radius, dtype=np.float64), (n,))
    Tg = np.gradient(P, axis=0)
    if closed:
        Tg = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    Tg /= np.linalg.norm(Tg, axis=1, keepdims=True)
    # initial normal
    a = np.array([0, 0, 1.0]) if abs(Tg[0][2]) < 0.9 else np.array([1.0, 0, 0])
    N = np.cross(Tg[0], a); N /= np.linalg.norm(N)
    Ns = [N]
    for i in range(1, n):
        v = np.cross(Tg[i - 1], Tg[i]); s = np.linalg.norm(v)
        if s > 1e-9:
            v /= s
            ang = np.arccos(np.clip(np.dot(Tg[i - 1], Tg[i]), -1, 1))
            N = N * np.cos(ang) + np.cross(v, N) * np.sin(ang) + v * np.dot(v, N) * (1 - np.cos(ang))
        Ns.append(N / np.linalg.norm(N))
    Ns = np.array(Ns)
    if closed:
        # distribute twist mismatch along the loop
        Bn = np.cross(Tg[-1], Ns[-1])
        tw = np.arctan2(np.dot(Ns[0], Bn), np.dot(Ns[0], Ns[-1]))
        for i in range(n):
            th = tw * i / n
            B = np.cross(Tg[i], Ns[i])
            Ns[i] = Ns[i] * np.cos(th) + B * np.sin(th)
    Bs = np.cross(Tg, Ns)
    th = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    verts = (P[:, None, :] + rad[:, None, None] * (np.cos(th)[None, :, None] * Ns[:, None, :] + np.sin(th)[None, :, None] * Bs[:, None, :])).reshape(-1, 3)
    faces = grid_faces(n, ring, wrap_cols=True)
    if closed:
        for j in range(ring):
            j1 = (j + 1) % ring
            faces.append(((n - 1) * ring + j, (n - 1) * ring + j1, j1, j))
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    s = L / L[-1]
    uvs = []
    for i in range(n - 1):
        for j in range(ring):
            uvs += [(j / ring, s[i]), ((j + 1) / ring, s[i]), ((j + 1) / ring, s[i + 1]), (j / ring, s[i + 1])]
    if closed:
        for j in range(ring):
            uvs += [(j / ring, s[-1]), ((j + 1) / ring, s[-1]), ((j + 1) / ring, 1.0), (j / ring, 1.0)]
    verts = list(verts)
    if cap and not closed:
        # hemispherical caps at both ends
        for end, sign in ((0, -1), (n - 1, 1)):
            base_idx = end * ring
            r = rad[end]
            prev = [base_idx + j for j in range(ring)]
            steps = 4
            for k in range(1, steps + 1):
                phi = (np.pi / 2) * k / steps
                if k == steps:
                    tip = P[end] + sign * Tg[end] * r
                    ti = len(verts); verts.append(tip)
                    for j in range(ring):
                        j1 = (j + 1) % ring
                        f = (prev[j], prev[j1], ti) if sign > 0 else (prev[j1], prev[j], ti)
                        faces.append(f); uvs += [(0, 0)] * 3
                else:
                    cur = []
                    for j in range(ring):
                        dirv = np.cos(th[j]) * Ns[end] + np.sin(th[j]) * Bs[end]
                        p = P[end] + sign * Tg[end] * r * np.sin(phi) + dirv * r * np.cos(phi)
                        cur.append(len(verts)); verts.append(p)
                    for j in range(ring):
                        j1 = (j + 1) % ring
                        f = (prev[j], prev[j1], cur[j1], cur[j]) if sign > 0 else (prev[j1], prev[j], cur[j], cur[j1])
                        faces.append(f); uvs += [(0, 0)] * 4
                    prev = cur
    return np.array(verts), faces, uvs, np.repeat(s, ring)


def catmull_rom(points, n_out, closed=False):
    P = np.asarray(points, dtype=np.float64)
    if closed:
        P = np.vstack([P[-1], P, P[0], P[1]])
    else:
        P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    segs = len(P) - 3
    # centripetal parametrisation via dense sampling then arc-length resample
    dense = []
    for i in range(segs):
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        for t in np.linspace(0, 1, 60, endpoint=False):
            t2, t3 = t * t, t * t * t
            dense.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        dense.append(P[-2])
    dense = np.array(dense)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(dense, axis=0), axis=1))]
    tgt = np.linspace(0, L[-1], n_out, endpoint=not closed)
    return np.stack([np.interp(tgt, L, dense[:, k]) for k in range(3)], 1)


# ---------------------------------------------------------------- materials
def new_mat(name):
    m = bpy.data.materials.get(name)
    if m:
        bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    return m, nt


def N(nt, kind, loc=(0, 0), **inputs):
    """Create node of bl_idname kind; set inputs by name (or index)."""
    n = nt.nodes.new(kind)
    n.location = loc
    for k, v in inputs.items():
        if k.startswith('prop_'):
            setattr(n, k[5:], v)
            continue
        key = k.replace('_', ' ')
        sock = n.inputs.get(key)
        if sock is None:
            # try exact python-ish name
            for s in n.inputs:
                if s.name.replace(' ', '_') == k or s.identifier == k:
                    sock = s; break
        if sock is None:
            raise KeyError(f'{kind} has no input {k}: {[s.name for s in n.inputs]}')
        sock.default_value = v
    return n


def L(nt, a, b, ao=0, bi=0):
    """Link output ao of node a to input bi of node b (names or indices)."""
    out = a.outputs[ao] if isinstance(ao, int) else a.outputs[ao]
    inp = b.inputs[bi] if isinstance(bi, int) else b.inputs[bi]
    nt.links.new(out, inp)


def img_node(nt, fname, colorspace='sRGB', loc=(0, 0), interp='Cubic', ext='REPEAT'):
    path = fname if fname.startswith('/') else f'{TEX}/{fname}'
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        img.colorspace_settings.name = 'Non-Color' if colorspace != 'sRGB' else 'sRGB'
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = img
    n.interpolation = interp
    n.extension = ext
    n.location = loc
    return n


def srgb(r, g, b, a=1.0):
    def c(x):
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b), a)


def kelvin_rgb(K):
    """Approximate linear RGB of a black body (normalised so max = 1)."""
    t = K / 100.0
    if t <= 66:
        r = 255; g = 99.4708025861 * np.log(t) - 161.1195681661
        b = 0 if t <= 19 else 138.5177312231 * np.log(t - 10) - 305.0447927307
    else:
        r = 329.698727446 * (t - 60) ** -0.1332047592
        g = 288.1221695283 * (t - 60) ** -0.0755148492; b = 255
    c = np.clip(np.array([r, g, b]) / 255.0, 0, 1)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return tuple((lin / lin.max()).tolist())


def collection(name, parent=None):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(c)
    return c

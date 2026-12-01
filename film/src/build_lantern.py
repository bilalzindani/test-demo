"""Build the lantern character: geometry, materials and rig (run inside bpy)."""
import bpy, sys, os
import numpy as np
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(__file__))
import common as C
import lantern_spec as S
from gen_tex_lantern import v_to_t, t_to_v, arc_table

ROWS, COLS = 176, 208


# ------------------------------------------------------------------ surface
def face_fade(t, az):
    z = S.Z0 + np.asarray(t) * (S.Z1 - S.Z0)
    f = np.ones(np.broadcast(np.asarray(t), np.asarray(az)).shape)
    rb = S.base_radius(t)
    for c in S.eye_centres():
        azc = np.arctan2(c[1], c[0])
        dang = np.angle(np.exp(1j * (np.asarray(az) - azc)))
        d = np.sqrt((dang * rb) ** 2 + ((z - c[2]) / S.EYE_SCALE_Z) ** 2) / S.EYE_R
        x = np.clip((d - (S.RIDGE_FADE_R - 0.25)) / 0.60, 0, 1)
        f = f * (x * x * (3 - 2 * x))
    return f


def paper_r(t, az):
    t = np.clip(t, 0, 1)
    return S.base_radius(t) + S.ridge(t) * S.edge_fade(t) * face_fade(t, az)


def surf_signed(p):
    p = np.asarray(p, dtype=np.float64)
    t = (p[..., 2] - S.Z0) / (S.Z1 - S.Z0)
    az = np.arctan2(p[..., 1], p[..., 0])
    return np.hypot(p[..., 0], p[..., 1]) - paper_r(t, az)


def eye_frame(i):
    """3x3 matrix columns: X(right), Y(forward), Z(up*scale). Unscaled version too."""
    f = S.eye_axes(i)
    up = np.array([0, 0, 1.0]); up = up - f * np.dot(up, f); up /= np.linalg.norm(up)
    x = np.cross(f, up)
    M0 = np.stack([x, f, up], 1)
    M = M0 @ np.diag([1, 1, S.EYE_SCALE_Z])
    return M0, M


def local_dir(theta, psi):
    return np.stack([np.sin(theta) * np.cos(psi), np.cos(theta), np.sin(theta) * np.sin(psi)], -1)


def junction_theta(i, psis, R):
    c = S.eye_centres()[i]
    _, M = eye_frame(i)
    lo = np.full(len(psis), np.radians(10.0)); hi = np.full(len(psis), np.radians(89.0))
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        q = c + (local_dir(mid, psis) * R) @ M.T
        s = surf_signed(q)
        outside = s > 0
        lo = np.where(outside, mid, lo); hi = np.where(outside, hi, mid)
    return 0.5 * (lo + hi)


def ray_to_surface(origin, dirs):
    """Distance along each dir from origin to the paper surface (outward crossing)."""
    lo = np.zeros(len(dirs)); hi = np.full(len(dirs), 0.03)
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        s = surf_signed(origin + dirs * mid[:, None])
        inside = s < 0
        lo = np.where(inside, mid, lo); hi = np.where(inside, hi, mid)
    return 0.5 * (lo + hi)


# ------------------------------------------------------------------ paper
def build_paper():
    v = np.linspace(0, 1, ROWS)
    t = v_to_t(v)
    u = np.arange(COLS) / COLS
    az = 2 * np.pi * u
    TT, AA = np.meshgrid(t, az, indexing='ij')
    R = paper_r(TT, AA)
    Z = S.Z0 + TT * (S.Z1 - S.Z0)
    V = np.stack([R * np.cos(AA), R * np.sin(AA), Z], -1).reshape(-1, 3)
    vid = lambda i, j: i * COLS + (j % COLS)
    faces, uvs = [], []
    for i in range(ROWS - 1):
        for j in range(COLS):
            faces.append((vid(i, j), vid(i, j + 1), vid(i + 1, j + 1), vid(i + 1, j)))
            uvs.append([(u[j], v[i]), ((j + 1) / COLS, v[i]), ((j + 1) / COLS, v[i + 1]), (u[j], v[i + 1])])
    faces = np.array(faces); uvs = np.array(uvs)
    keep = np.ones(len(faces), bool)
    psis_tab = np.linspace(-np.pi, np.pi, 721)
    R_l = S.LID_R * S.EYE_R
    margin = np.radians(2.0)
    hole_info = []
    for i in range(2):
        c = S.eye_centres()[i]
        M0, M = eye_frame(i)
        th_tab = junction_theta(i, psis_tab, R_l)
        hole_info.append((c, M, th_tab))
        Minv = np.linalg.inv(M)
        cen = V[faces].mean(1)
        l = (cen - c) @ Minv.T
        ln = l / np.linalg.norm(l, axis=1, keepdims=True)
        th = np.arccos(np.clip(ln[:, 1], -1, 1))
        ps = np.arctan2(ln[:, 2], ln[:, 0])
        thj = np.interp(ps, psis_tab, th_tab)
        keep &= ~((th < thj + margin) & (ln[:, 1] > 0))
    kept = faces[keep]
    # snap boundary vertices onto the hole circle
    used_keep = np.zeros(len(V), bool); used_keep[kept.ravel()] = True
    used_del = np.zeros(len(V), bool); used_del[faces[~keep].ravel()] = True
    bnd = np.where(used_keep & used_del)[0]
    for (c, M, th_tab) in hole_info:
        Minv = np.linalg.inv(M)
        l = (V[bnd] - c) @ Minv.T
        ln = l / np.linalg.norm(l, axis=1, keepdims=True)
        mine = (ln[:, 1] > 0.2) & (np.linalg.norm(V[bnd] - c, axis=1) < 3 * S.EYE_R)
        if not mine.any():
            continue
        idx = bnd[mine]
        ps = np.arctan2(ln[mine, 2], ln[mine, 0])
        tht = np.interp(ps, psis_tab, th_tab) + margin
        dirs = local_dir(tht, ps) @ M.T
        dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
        dist = ray_to_surface(c, dirs)
        V[idx] = c + dirs * dist[:, None]
    me = C.mesh_from_arrays('LanternPaper', V, [tuple(f) for f in kept], uvs[keep].reshape(-1, 2))
    # vertex t for weights
    vt = np.repeat(t, COLS)
    return me, vt, hole_info


def ring_paths(hole_info):
    paths = []
    R_l = S.LID_R * S.EYE_R
    for (c, M, th_tab) in hole_info:
        ps = np.linspace(-np.pi, np.pi, 180, endpoint=False)
        tht = np.interp(ps, np.linspace(-np.pi, np.pi, 721), th_tab)
        q = c + (local_dir(tht, ps) * R_l) @ M.T
        # surface normal by finite differences of signed distance
        eps = 1e-5
        g = np.stack([(surf_signed(q + np.eye(3)[k] * eps) - surf_signed(q - np.eye(3)[k] * eps)) / (2 * eps) for k in range(3)], 1)
        n = g / np.linalg.norm(g, axis=1, keepdims=True)
        outv = q - c; outv -= n * np.sum(outv * n, 1, keepdims=True)
        outv /= np.linalg.norm(outv, axis=1, keepdims=True)
        path = q + n * (0.42 * S.RING_TUBE) + outv * (0.30 * S.RING_TUBE)
        paths.append(path)
    return paths


# ------------------------------------------------------------------ parts
def revolve_closed(cross_rz, segs):
    """Revolve a closed (r,z) loop around Z (no duplicate seam vertices)."""
    prof = np.asarray(cross_rz, dtype=np.float64)
    n = len(prof)
    ang = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    V = np.zeros((n, segs, 3))
    V[:, :, 0] = prof[:, 0:1] * np.cos(ang); V[:, :, 1] = prof[:, 0:1] * np.sin(ang); V[:, :, 2] = prof[:, 1:2]
    faces, uvs = [], []
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([prof, prof[:1]]), axis=0), axis=1))]
    vv = d / d[-1]
    for i in range(n):
        i1 = (i + 1) % n
        for j in range(segs):
            j1 = (j + 1) % segs
            faces.append((i * segs + j, i * segs + j1, i1 * segs + j1, i1 * segs + j))
            uvs += [(j / segs, vv[i]), ((j + 1) / segs, vv[i]), ((j + 1) / segs, vv[i + 1]), (j / segs, vv[i + 1])]
    return V.reshape(-1, 3), faces, uvs


def rounded_rect_loop(r0, r1, z0, z1, rad, n_corner=10, top_bulge=0.0):
    """Closed CCW loop in (r,z): rounded rectangle cross-section."""
    pts = []
    corners = [(r1 - rad, z0 + rad, -90), (r1 - rad, z1 - rad, 0), (r0 + rad, z1 - rad, 90), (r0 + rad, z0 + rad, 180)]
    for (cr, cz, a0) in corners:
        for k in range(n_corner + 1):
            a = np.radians(a0 + 90 * k / n_corner)
            pts.append((cr + rad * np.cos(a), cz + rad * np.sin(a)))
    pts = np.array(pts)
    if top_bulge:
        m = pts[:, 1] > (z1 - rad * 0.999)
        rr = (pts[:, 0] - r0) / (r1 - r0)
        pts[m, 1] += top_bulge * np.sin(np.pi * np.clip(rr[m], 0, 1))
    # densify straight runs
    out = []
    for i in range(len(pts)):
        a = pts[i]; b = pts[(i + 1) % len(pts)]
        L = np.linalg.norm(b - a)
        k = max(1, int(L / 0.0004))
        for s in range(k):
            out.append(a + (b - a) * s / k)
    return np.array(out)


def build_caps():
    # bottom cap: open-ended revolve (tiny hole at centre underneath is invisible)
    prof = []
    for r in np.linspace(0.0006, S.BOT_CAP_R - 0.0014, 16):
        prof.append((r, 0.0))
    rc = 0.0014
    for k in range(1, 12):
        a = np.radians(-90 + 90 * k / 11)
        prof.append((S.BOT_CAP_R - rc + rc * np.cos(a), rc + rc * np.sin(a)))
    for z in np.linspace(rc + 0.0004, S.BOT_CAP_H - 0.0010, 10):
        bul = 0.00025 * np.sin(np.pi * (z - rc) / (S.BOT_CAP_H - rc - 0.001))
        prof.append((S.BOT_CAP_R + bul, z))
    rt = 0.0010
    for k in range(1, 12):
        a = np.radians(90 * k / 11)
        prof.append((S.BOT_CAP_R - rt + rt * np.cos(a), S.BOT_CAP_H - rt + rt * np.sin(a)))
    for r in np.linspace(S.BOT_CAP_R - rt - 0.0004, 0.0172, 5):
        prof.append((r, S.BOT_CAP_H))
    prof += [(0.0168, S.BOT_CAP_H - 0.0004), (0.0166, S.BOT_CAP_H - 0.0008)]
    for r in np.linspace(0.0160, 0.0006, 14):
        prof.append((r, S.BOT_CAP_H - 0.0010))
    V, F, UV = C.revolve(prof, 160)
    bot = C.mesh_from_arrays('LanternCapBottom', V, F, UV)
    # wear attribute: convex edges
    prof = np.array(prof)
    wear = np.zeros(len(prof))
    for k in range(1, len(prof) - 1):
        a = prof[k] - prof[k - 1]; b = prof[k + 1] - prof[k]
        cr = a[0] * b[1] - a[1] * b[0]
        wear[k] = np.clip(abs(cr) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12) * 3, 0, 1)
    add_vertex_float(bot, 'wear', np.repeat(wear, 160))

    loop = rounded_rect_loop(S.TOP_HOLE_R, S.TOP_CAP_R, S.TOP_CAP_Z, S.TOP_CAP_Z + S.TOP_CAP_H, 0.0016, top_bulge=0.0007)
    V, F, UV = revolve_closed(loop, 160)
    top = C.mesh_from_arrays('LanternCapTop', V, F, UV)
    wear = np.zeros(len(loop))
    for k in range(len(loop)):
        a = loop[k] - loop[k - 1]; b = loop[(k + 1) % len(loop)] - loop[k]
        cr = a[0] * b[1] - a[1] * b[0]
        wear[k] = np.clip(abs(cr) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12) * 3, 0, 1)
    add_vertex_float(top, 'wear', np.repeat(wear, 160))
    # inner floor + wick pin (visible only through the top hole)
    return bot, top


def add_vertex_float(me, name, vals):
    at = me.attributes.new(name, 'FLOAT', 'POINT')
    at.data.foreach_set('value', np.asarray(vals, dtype=np.float32))


def build_eye_mesh():
    """Eyeball in canonical frame: forward = -Y, with a soft cornea bulge."""
    nu, nv = 96, 64
    th = np.linspace(0, np.pi, nv)            # from forward pole (-Y) to back
    ph = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    TH, PH = np.meshgrid(th, ph, indexing='ij')
    iris_ang = np.radians(40)
    bulge = 0.045 * np.clip(1 - (TH / iris_ang) ** 2, 0, 1) ** 1.5
    r = S.EYE_R * (1 + bulge)
    X = r * np.sin(TH) * np.cos(PH); Zc = r * np.sin(TH) * np.sin(PH); Y = -r * np.cos(TH)
    V = np.stack([X, Y, Zc], -1).reshape(-1, 3)
    faces = C.grid_faces(nv, nu, wrap_cols=True)
    # reverse winding so normals point outward
    faces = [tuple(reversed(f)) for f in faces]
    me = C.mesh_from_arrays('Eyeball', V, faces)
    return me


def build_lid_mesh(upper=True):
    """Lid shell around the eye centre in canonical frame (forward=-Y, up=+Z).
    Points: R*(sin b, -cos b cos a, cos b sin a); a = sweep angle (+ up).
    The edge is arched: it sits CURV higher at the centre than at the sides."""
    R0 = S.LID_R * S.EYE_R
    th = S.LID_T * S.EYE_R
    na, nb = 44, 80
    bmax = np.radians(78)
    curv = np.radians(12.0 if upper else 16.0)
    b = np.linspace(-bmax, bmax, nb)
    edge = curv * np.cos(b) ** 2
    span = np.radians(98.0)
    frac = np.linspace(0, 1, na)
    if upper:
        A = edge[None, :] + frac[:, None] * span
    else:
        A = edge[None, :] - frac[:, None] * span
    B = np.broadcast_to(b[None, :], A.shape)
    def shell(R, A_, B_):
        return np.stack([R * np.sin(B_), -R * np.cos(B_) * np.cos(A_), R * np.cos(B_) * np.sin(A_)], -1)
    inner = shell(R0, A, B); outer = shell(R0 + th, A, B)
    rim_n = 7
    rim = []
    sgn = -1 if upper else 1     # rim bulges toward the opening direction
    for k in range(1, rim_n):
        phi = np.pi * k / rim_n
        Rr = R0 + th * 0.5 - (th * 0.5) * np.cos(phi)
        da = sgn * (th * 0.5) * np.sin(phi) / R0
        rim.append(shell(Rr, edge + da, b))
    rim = np.array(rim)
    rows = [outer[i] for i in range(na - 1, -1, -1)] + [rim[k] for k in range(rim_n - 1)] + [inner[i] for i in range(na)]
    V = np.array(rows).reshape(-1, 3)
    nr = len(rows)
    faces = C.grid_faces(nr, nb, wrap_cols=False)
    if upper:
        faces = [tuple(reversed(f)) for f in faces]
    me = C.mesh_from_arrays('Lid' + ('U' if upper else 'D'), V, faces)
    ef = np.zeros((nr, nb))
    for i in range(nr):
        if i < na:
            ef[i] = np.exp(-(na - 1 - i) / 3.0)
        elif i < na + rim_n - 1:
            ef[i] = 1.0
        else:
            ef[i] = np.exp(-(i - (na + rim_n - 1)) / 3.0)
    add_vertex_float(me, 'margin', ef.ravel())
    return me


def build_handle():
    # cubic bezier stem then a log spiral curl in the Y-Z plane (x = 0)
    Cc = np.array([0.0, -0.0030, 0.0858])
    rho0 = 0.0058
    top = Cc + np.array([0, 0, rho0])
    p0 = np.array([0.0, 0.0128, 0.0678])
    b0, b1, b2, b3 = p0, p0 + np.array([0, 0.0012, 0.0115]), top + np.array([0, 0.0085, 0.0]), top
    tt = np.linspace(0, 1, 80)[:, None]
    stem = (1 - tt) ** 3 * b0 + 3 * (1 - tt) ** 2 * tt * b1 + 3 * (1 - tt) * tt ** 2 * b2 + tt ** 3 * b3
    al = np.radians(np.linspace(90, 500, 220))
    k = np.log(rho0 / 0.0017) / (al[-1] - al[0])
    rho = rho0 * np.exp(-k * (al - al[0]))
    spiral = np.stack([np.zeros_like(al), Cc[1] + rho * np.cos(al), Cc[2] + rho * np.sin(al)], 1)
    path = np.vstack([stem[:-1], spiral])
    # resample uniformly
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    tgt = np.linspace(0, L[-1], 260)
    path = np.stack([np.interp(tgt, L, path[:, j]) for j in range(3)], 1)
    ang = np.radians(28.0)
    Rz = np.array([[np.cos(ang), -np.sin(ang), 0], [np.sin(ang), np.cos(ang), 0], [0, 0, 1]])
    path = path @ Rz.T
    s = tgt / L[-1]
    rad = 0.00095 - 0.00028 * s
    V, F, UV, sv = C.sweep_tube(path, rad, ring=14, cap=True)
    me = C.mesh_from_arrays('Handle', V, F, UV)
    # per-vertex curve parameter for weights (caps get end values)
    svals = np.zeros(len(V)); svals[:len(sv)] = sv
    tip_from = len(sv)
    # cap vertices: nearest path point param
    if len(V) > len(sv):
        rest = V[tip_from:]
        d = np.linalg.norm(rest[:, None, :] - path[None, ::10, :], axis=2)
        svals[tip_from:] = s[::10][np.argmin(d, axis=1)]
    return me, path, s, svals


# ------------------------------------------------------------------ materials
def mat_paper():
    m, nt = C.new_mat('Paper')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (900, 0))
    bsdf = C.N(nt, 'ShaderNodeBsdfPrincipled', (500, 0))
    bsdf.inputs['Thin Wall'].default_value = True if bsdf.inputs['Thin Wall'].type == 'BOOLEAN' else 1.0
    uv = C.N(nt, 'ShaderNodeUVMap', (-900, 0)); uv.uv_map = 'UVMap'
    alb = C.img_node(nt, 'paper_albedo.png', 'sRGB', (-600, 300))
    rough = C.img_node(nt, 'paper_rough.png', 'Non-Color', (-600, 0))
    hgt = C.img_node(nt, 'paper_height.png', 'Non-Color', (-600, -300))
    trn = C.img_node(nt, 'paper_trans.png', 'Non-Color', (-600, -600))
    for n in (alb, rough, hgt, trn):
        C.L(nt, uv, n, 0, 'Vector')
    C.L(nt, alb, bsdf, 'Color', 'Base Color')
    C.L(nt, rough, bsdf, 'Color', 'Roughness')
    bump = C.N(nt, 'ShaderNodeBump', (200, -300), Strength=0.35, Distance=0.00012)
    C.L(nt, hgt, bump, 'Color', 'Height')
    C.L(nt, bump, bsdf, 'Normal', 'Normal')
    bsdf.inputs['Subsurface Weight'].default_value = 0.55
    bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.85, 0.6)
    bsdf.inputs['Subsurface Scale'].default_value = 0.0005
    bsdf.inputs['Specular IOR Level'].default_value = 0.28
    bsdf.inputs['Sheen Weight'].default_value = 0.25
    bsdf.inputs['Sheen Roughness'].default_value = 0.6
    # emission: glow from inside, modulated by transmittance and a vertical falloff
    sep = C.N(nt, 'ShaderNodeSeparateXYZ', (-600, -900))
    C.L(nt, uv, sep, 0, 0)
    # falloff peaked at v ~ 0.42 (flame height)
    gcen = C.N(nt, 'ShaderNodeValue', (-600, -1100)); gcen.name = 'GlowCenter'; gcen.outputs[0].default_value = 0.40
    sub = C.N(nt, 'ShaderNodeMath', (-400, -900), prop_operation='SUBTRACT')
    C.L(nt, sep, sub, 'Y', 0); C.L(nt, gcen, sub, 0, 1)
    sq = C.N(nt, 'ShaderNodeMath', (-250, -900), prop_operation='MULTIPLY'); C.L(nt, sub, sq, 0, 0); C.L(nt, sub, sq, 0, 1)
    gspr = C.N(nt, 'ShaderNodeValue', (-250, -1100)); gspr.name = 'GlowSpread'; gspr.outputs[0].default_value = -5.0
    fall = C.N(nt, 'ShaderNodeMath', (-100, -900), prop_operation='MULTIPLY')
    C.L(nt, sq, fall, 0, 0); C.L(nt, gspr, fall, 0, 1)
    ex = C.N(nt, 'ShaderNodeMath', (50, -900), prop_operation='EXPONENT'); C.L(nt, fall, ex, 0, 0)
    flick = C.N(nt, 'ShaderNodeValue', (50, -1050)); flick.name = 'GlowFlicker'; flick.label = 'GlowFlicker'
    flick.outputs[0].default_value = 1.0
    gmul = C.N(nt, 'ShaderNodeMath', (200, -900), prop_operation='MULTIPLY'); C.L(nt, ex, gmul, 0, 0); C.L(nt, trn, gmul, 'Color', 1)
    gcol = C.N(nt, 'ShaderNodeRGB', (200, -650)); gcol.name = 'GlowColor'
    gcol.outputs[0].default_value = (1.0, 0.34, 0.08, 1)
    em = C.N(nt, 'ShaderNodeMixRGB', (350, -650), prop_blend_type='MULTIPLY', Fac=1.0)
    C.L(nt, gcol, em, 0, 'Color1')
    gm3 = C.N(nt, 'ShaderNodeCombineColor', (350, -850));
    for k in range(3):
        C.L(nt, gmul, gm3, 0, k)
    C.L(nt, gm3, em, 0, 'Color2')
    C.L(nt, em, bsdf, 0, 'Emission Color')
    gval = C.N(nt, 'ShaderNodeValue', (350, -1050)); gval.name = 'Glow'; gval.label = 'Glow'; gval.outputs[0].default_value = 0.0
    gstr = C.N(nt, 'ShaderNodeMath', (450, -1050), prop_operation='MULTIPLY'); C.L(nt, gval, gstr, 0, 0); C.L(nt, flick, gstr, 0, 1)
    C.L(nt, gstr, bsdf, 0, 'Emission Strength')
    C.L(nt, bsdf, out, 0, 'Surface')
    return m


def mat_lacquer(name='Lacquer', base=(0.20, 0.075, 0.045), wood=(0.52, 0.34, 0.19)):
    m, nt = C.new_mat(name)
    out = C.N(nt, 'ShaderNodeOutputMaterial', (900, 0))
    bsdf = C.N(nt, 'ShaderNodeBsdfPrincipled', (550, 0))
    uv = C.N(nt, 'ShaderNodeUVMap', (-900, 0)); uv.uv_map = 'UVMap'
    mapn = C.N(nt, 'ShaderNodeMapping', (-700, 0)); mapn.inputs['Scale'].default_value = (3.0, 1.0, 1.0)
    C.L(nt, uv, mapn, 0, 0)
    det = C.img_node(nt, 'lacquer_detail.png', 'Non-Color', (-500, 0))
    C.L(nt, mapn, det, 0, 'Vector')
    sep = C.N(nt, 'ShaderNodeSeparateColor', (-250, 0)); C.L(nt, det, sep, 'Color', 0)
    attr = C.N(nt, 'ShaderNodeAttribute', (-500, 300)); attr.attribute_name = 'wear'
    # wear mask = edge wear * noise
    wm = C.N(nt, 'ShaderNodeMath', (-250, 300), prop_operation='MULTIPLY'); C.L(nt, attr, wm, 'Fac', 0); C.L(nt, sep, wm, 'Blue', 1)
    wm2 = C.N(nt, 'ShaderNodeMapRange', (-80, 300), From_Min=0.25, From_Max=0.55); C.L(nt, wm, wm2, 0, 'Value')
    col = C.N(nt, 'ShaderNodeMixRGB', (150, 200), prop_blend_type='MIX')
    col.inputs['Color1'].default_value = C.srgb(*base)
    col.inputs['Color2'].default_value = C.srgb(*wood)
    C.L(nt, wm2, col, 0, 'Fac')
    # grain modulates colour slightly
    gr = C.N(nt, 'ShaderNodeMixRGB', (320, 200), prop_blend_type='MULTIPLY', Fac=0.18)
    C.L(nt, col, gr, 0, 'Color1'); C.L(nt, sep, gr, 'Red', 'Color2')
    C.L(nt, gr, bsdf, 0, 'Base Color')
    rgh = C.N(nt, 'ShaderNodeMapRange', (150, -100), To_Min=0.28, To_Max=0.55); C.L(nt, sep, rgh, 'Green', 'Value')
    C.L(nt, rgh, bsdf, 0, 'Roughness')
    bsdf.inputs['Coat Weight'].default_value = 0.55
    bsdf.inputs['Coat Roughness'].default_value = 0.10
    bump = C.N(nt, 'ShaderNodeBump', (300, -300), Strength=0.25, Distance=0.00005)
    C.L(nt, sep, bump, 'Red', 'Height')
    C.L(nt, bump, bsdf, 'Normal', 'Normal')
    C.L(nt, bsdf, out, 0, 'Surface')
    return m


def mat_eye():
    m, nt = C.new_mat('Eye')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (1100, 0))
    bsdf = C.N(nt, 'ShaderNodeBsdfPrincipled', (800, 0))
    tc = C.N(nt, 'ShaderNodeTexCoord', (-1200, 0))
    sep = C.N(nt, 'ShaderNodeSeparateXYZ', (-1000, 0)); C.L(nt, tc, sep, 'Object', 0)
    # planar radius in units of iris radius (iris angular radius 40 deg)
    iris_r = S.EYE_R * np.sin(np.radians(40))
    comb = C.N(nt, 'ShaderNodeCombineXYZ', (-800, 0))
    C.L(nt, sep, comb, 'X', 'X'); C.L(nt, sep, comb, 'Z', 'Y')
    sc = C.N(nt, 'ShaderNodeVectorMath', (-650, 0), prop_operation='SCALE'); sc.inputs['Scale'].default_value = 1.0 / iris_r
    C.L(nt, comb, sc, 0, 0)
    ln = C.N(nt, 'ShaderNodeVectorMath', (-450, -200), prop_operation='LENGTH'); C.L(nt, sc, ln, 0, 0)
    uvm = C.N(nt, 'ShaderNodeVectorMath', (-450, 0), prop_operation='MULTIPLY_ADD')
    uvm.inputs[1].default_value = (0.5, 0.5, 0); uvm.inputs[2].default_value = (0.5, 0.5, 0)
    C.L(nt, sc, uvm, 0, 0)
    iris = C.img_node(nt, 'iris.png', 'sRGB', (-250, 0), ext='EXTEND')
    C.L(nt, uvm, iris, 0, 'Vector')
    front = C.N(nt, 'ShaderNodeMath', (-650, -350), prop_operation='LESS_THAN'); front.inputs[1].default_value = 0.0
    C.L(nt, sep, front, 'Y', 0)   # front hemisphere (-Y)
    # pupil
    pup = C.N(nt, 'ShaderNodeValue', (-450, -450)); pup.name = 'Pupil'; pup.outputs[0].default_value = 0.50
    pmask = C.N(nt, 'ShaderNodeMath', (-250, -350), prop_operation='SUBTRACT'); C.L(nt, ln, pmask, 'Value', 0); C.L(nt, pup, pmask, 0, 1)
    pm2 = C.N(nt, 'ShaderNodeMapRange', (-80, -350), From_Min=-0.015, From_Max=0.015, To_Min=1.0, To_Max=0.0); C.L(nt, pmask, pm2, 0, 'Value')
    # iris mask (soft limbus)
    im = C.N(nt, 'ShaderNodeMapRange', (-80, -150), From_Min=0.96, From_Max=1.04, To_Min=1.0, To_Max=0.0); C.L(nt, ln, im, 'Value', 'Value')
    im2 = C.N(nt, 'ShaderNodeMath', (80, -150), prop_operation='MULTIPLY'); C.L(nt, im, im2, 0, 0); C.L(nt, front, im2, 0, 1)
    pm3 = C.N(nt, 'ShaderNodeMath', (80, -350), prop_operation='MULTIPLY'); C.L(nt, pm2, pm3, 0, 0); C.L(nt, front, pm3, 0, 1)
    sclera = C.N(nt, 'ShaderNodeRGB', (-80, 200)); sclera.outputs[0].default_value = C.srgb(0.93, 0.92, 0.89)
    # sclera darkens slightly toward the back (inside the socket)
    shade = C.N(nt, 'ShaderNodeMapRange', (-250, 300), From_Min=-0.004, From_Max=-0.009, To_Min=1.0, To_Max=0.82); C.L(nt, sep, shade, 'Y', 'Value')
    scl = C.N(nt, 'ShaderNodeMixRGB', (80, 250), prop_blend_type='MULTIPLY', Fac=1.0); C.L(nt, sclera, scl, 0, 'Color1')
    shc = C.N(nt, 'ShaderNodeCombineColor', (-80, 380))
    for k in range(3):
        C.L(nt, shade, shc, 0, k)
    C.L(nt, shc, scl, 0, 'Color2')
    mix1 = C.N(nt, 'ShaderNodeMixRGB', (250, 100), prop_blend_type='MIX'); C.L(nt, im2, mix1, 0, 'Fac'); C.L(nt, scl, mix1, 0, 'Color1'); C.L(nt, iris, mix1, 'Color', 'Color2')
    mix2 = C.N(nt, 'ShaderNodeMixRGB', (420, 100), prop_blend_type='MIX'); C.L(nt, pm3, mix2, 0, 'Fac'); C.L(nt, mix1, mix2, 0, 'Color1')
    mix2.inputs['Color2'].default_value = (0.004, 0.003, 0.003, 1)
    C.L(nt, mix2, bsdf, 0, 'Base Color')
    bsdf.inputs['Roughness'].default_value = 0.30
    bsdf.inputs['Coat Weight'].default_value = 1.0
    bsdf.inputs['Coat Roughness'].default_value = 0.025
    bsdf.inputs['Coat IOR'].default_value = 1.38
    bsdf.inputs['Subsurface Weight'].default_value = 0.0
    # warm inner glow on sclera when lantern lit (driven by same Glow value via separate node)
    eg = C.N(nt, 'ShaderNodeValue', (420, -300)); eg.name = 'EyeGlow'; eg.outputs[0].default_value = 0.0
    egc = C.N(nt, 'ShaderNodeMixRGB', (600, -250), prop_blend_type='MULTIPLY', Fac=1.0)
    egc.inputs['Color1'].default_value = (1.0, 0.45, 0.15, 1)
    inv = C.N(nt, 'ShaderNodeMath', (420, -450), prop_operation='SUBTRACT'); inv.inputs[0].default_value = 1.0; C.L(nt, im2, inv, 0, 1)
    ic = C.N(nt, 'ShaderNodeCombineColor', (500, -450))
    for k in range(3):
        C.L(nt, inv, ic, 0, k)
    C.L(nt, ic, egc, 0, 'Color2')
    C.L(nt, egc, bsdf, 0, 'Emission Color'); C.L(nt, eg, bsdf, 0, 'Emission Strength')
    C.L(nt, bsdf, out, 0, 'Surface')
    return m


def mat_lid(paper):
    """Lids: paper with a slightly darker margin line (reads like a soft lash line)."""
    m = paper.copy(); m.name = 'LidPaper'
    nt = m.node_tree
    bsdf = [n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled'][0]
    src = bsdf.inputs['Base Color'].links[0].from_socket
    attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'margin'; attr.location = (100, 500)
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.location = (250, 500)
    mr.inputs['From Min'].default_value = 0.55; mr.inputs['From Max'].default_value = 0.95
    mr.inputs['To Max'].default_value = 0.75
    nt.links.new(attr.outputs['Fac'], mr.inputs['Value'])
    mix = nt.nodes.new('ShaderNodeMixRGB'); mix.location = (400, 450); mix.blend_type = 'MIX'
    mix.inputs['Color2'].default_value = C.srgb(0.20, 0.10, 0.07)
    nt.links.new(mr.outputs[0], mix.inputs['Fac']); nt.links.new(src, mix.inputs['Color1'])
    nt.links.new(mix.outputs[0], bsdf.inputs['Base Color'])
    return m


def mat_wire():
    m, nt = C.new_mat('Wire')
    out = C.N(nt, 'ShaderNodeOutputMaterial', (600, 0))
    bsdf = C.N(nt, 'ShaderNodeBsdfPrincipled', (300, 0), Metallic=1.0, Roughness=0.32)
    noise = C.N(nt, 'ShaderNodeTexNoise', (-300, 0), Scale=1800.0, Detail=3.0)
    tc = C.N(nt, 'ShaderNodeTexCoord', (-500, 0)); C.L(nt, tc, noise, 'Object', 'Vector')
    cr = C.N(nt, 'ShaderNodeValToRGB', (-100, 0))
    cr.color_ramp.elements[0].color = C.srgb(0.30, 0.19, 0.12); cr.color_ramp.elements[1].color = C.srgb(0.48, 0.33, 0.20)
    C.L(nt, noise, cr, 'Fac', 'Fac'); C.L(nt, cr, bsdf, 'Color', 'Base Color')
    C.L(nt, bsdf, out, 0, 'Surface')
    return m


# ------------------------------------------------------------------ rig
def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def build(coll=None):
    coll = coll or C.collection('Lantern')
    paper_m = mat_paper(); lac_m = mat_lacquer(); eye_m = mat_eye(); wire_m = mat_wire()
    lid_m = mat_lid(paper_m)

    arm_d = bpy.data.armatures.new('LanternRig')
    arm = bpy.data.objects.new('LanternRig', arm_d)
    coll.objects.link(arm)
    arm.show_in_front = True
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.selected_objects:
        o.select_set(False)
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_d.edit_bones
    def bone(name, h, t, parent=None, connect=False, roll_up=None):
        b = eb.new(name); b.head = Vector(h); b.tail = Vector(t)
        if roll_up is not None:
            b.align_roll(Vector(roll_up))
        if parent:
            b.parent = eb[parent]; b.use_connect = connect
        return b
    bone('root', (0, 0, 0), (0, 0, 0.012), roll_up=(0, -1, 0))
    bone('base', (0, 0, 0), (0, 0, 0.008), 'root', roll_up=(0, -1, 0))
    bone('mid', (0, 0, 0.008), (0, 0, 0.026), 'base', True, roll_up=(0, -1, 0))
    bone('head', (0, 0, 0.026), (0, 0, 0.069), 'mid', True, roll_up=(0, -1, 0))
    for i in range(2):
        c = S.eye_centres()[i]; f = S.eye_axes(i)
        M0, _ = eye_frame(i)
        up = M0[:, 2]
        bone(f'socket.{i}', c, c + f * 0.008, 'head', roll_up=up)
        bone(f'eye.{i}', c, c + f * 0.008, f'socket.{i}', roll_up=up)
        bone(f'lidU.{i}', c, c + f * 0.008, f'socket.{i}', roll_up=up)
        bone(f'lidD.{i}', c, c + f * 0.008, f'socket.{i}', roll_up=up)
    hme, hpath, hs, hsv = build_handle()
    idx = [0, 70, 130, 190, 259]
    for k in range(4):
        bone(f'hdl.{k}', hpath[idx[k]], hpath[idx[k + 1]], 'head' if k == 0 else f'hdl.{k-1}', k > 0, roll_up=(np.cos(np.radians(28.0)), np.sin(np.radians(28.0)), 0))
    eb['head'].inherit_scale = 'NONE'
    bpy.ops.object.mode_set(mode='OBJECT')

    # ---- paper
    pme, vt, hole_info = build_paper()
    paper = C.obj_from_mesh(pme, coll, 'LanternPaper')
    paper.data.materials.append(paper_m)
    w_base = 1 - smoothstep(0.01, 0.17, vt)
    w_head = smoothstep(0.15, 0.33, vt)
    w_mid = np.clip(1 - w_base - w_head, 0, 1)
    tot = w_base + w_mid + w_head
    for name, w in (('base', w_base / tot), ('mid', w_mid / tot), ('head', w_head / tot)):
        vg = paper.vertex_groups.new(name=name)
        for vi in range(len(w)):
            if w[vi] > 1e-4:
                vg.add([vi], float(w[vi]), 'REPLACE')
    mod = paper.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    paper.parent = arm

    # ---- rings
    rings = []
    for i, path in enumerate(ring_paths(hole_info)):
        V, F, UV, _ = C.sweep_tube(path, S.RING_TUBE, ring=16, closed=True, cap=False)
        me = C.mesh_from_arrays(f'EyeRing.{i}', V, F, UV)
        add_vertex_float(me, 'wear', np.full(len(V), 0.35))
        ob = C.obj_from_mesh(me, coll, f'EyeRing.{i}')
        ob.data.materials.append(lac_m)
        rings.append(ob)

    # ---- caps
    bot, top = build_caps()
    obot = C.obj_from_mesh(bot, coll, 'CapBottom'); obot.data.materials.append(lac_m)
    otop = C.obj_from_mesh(top, coll, 'CapTop'); otop.data.materials.append(lac_m)

    # ---- handle
    ohdl = C.obj_from_mesh(hme, coll, 'Handle'); ohdl.data.materials.append(wire_m)
    bnd = np.array([0, idx[1], idx[2], idx[3], 259]) / 259.0
    for k in range(4):
        vg = ohdl.vertex_groups.new(name=f'hdl.{k}')
    # smooth blend weights around joints
    for vi, s in enumerate(hsv):
        ws = np.zeros(4)
        for k in range(4):
            a, b = bnd[k], bnd[k + 1]
            ctr = 0.5 * (a + b); half = 0.5 * (b - a)
            ws[k] = max(0.0, 1.0 - max(0.0, abs(s - ctr) - half * 0.6) / (half * 0.8))
        ws /= ws.sum()
        for k in range(4):
            if ws[k] > 1e-4:
                ohdl.vertex_groups[f'hdl.{k}'].add([vi], float(ws[k]), 'REPLACE')
    hm = ohdl.modifiers.new('Armature', 'ARMATURE'); hm.object = arm
    ohdl.parent = arm
    # grommet where handle meets the cap
    gc = np.array([0.0128 * -np.sin(np.radians(28.0)), 0.0128 * np.cos(np.radians(28.0)), 0.0686])
    gV, gF, gUV, _ = C.sweep_tube(np.array([gc + np.array([0.0015 * np.cos(a), 0.0015 * np.sin(a), 0.0]) for a in np.linspace(0, 2 * np.pi, 40, endpoint=False)]), 0.00058, ring=10, closed=True, cap=False)
    ogr = C.obj_from_mesh(C.mesh_from_arrays('Grommet', gV, gF, gUV), coll, 'Grommet'); ogr.data.materials.append(wire_m)

    # ---- eyes and lids (canonical frame then placed)
    eyes, lids = [], []
    bpy.context.view_layer.update()
    for i in range(2):
        c = S.eye_centres()[i]
        M0, _ = eye_frame(i)
        # object frame: local -Y -> forward f, local Z -> up, local X = Y x Z
        f = M0[:, 1]; up = M0[:, 2]
        Yl = -f; Zl = up; Xl = np.cross(Yl, Zl)
        R3 = Matrix(np.stack([Xl, Yl, Zl], 1).tolist())
        mw = Matrix.Translation(Vector(c)) @ R3.to_4x4()
        e = C.obj_from_mesh(build_eye_mesh(), coll, f'Eye.{i}'); e.data.materials.append(eye_m)
        lu = C.obj_from_mesh(build_lid_mesh(True), coll, f'LidU.{i}'); lu.data.materials.append(lid_m)
        ld = C.obj_from_mesh(build_lid_mesh(False), coll, f'LidD.{i}'); ld.data.materials.append(lid_m)
        for ob, bn in ((e, f'eye.{i}'), (lu, f'lidU.{i}'), (ld, f'lidD.{i}')):
            ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bn
        eyes.append(e); lids += [lu, ld]
        bpy.context.view_layer.update()
        for ob in (e, lu, ld):
            ob.matrix_world = mw
    for ob, bn in [(rings[0], 'head'), (rings[1], 'head'), (otop, 'head'), (ogr, 'head'), (obot, 'base')]:
        mw = ob.matrix_world.copy()
        ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bn
        bpy.context.view_layer.update()
        ob.matrix_world = mw
    # socket scale for oval eyes
    for i in range(2):
        pb = arm.pose.bones[f'socket.{i}']
        pb.scale = (1.0, 1.0, S.EYE_SCALE_Z)
    for pb in arm.pose.bones:
        pb.rotation_mode = 'XYZ'
    bpy.context.view_layer.update()
    return arm


if __name__ == '__main__':
    build()

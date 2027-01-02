"""The tabletop sets, built and rendered in Blender's own Python. Not run by hand: tools/tabletop.py starts it.

    <python with bpy> tools/tabletop_scenes.py job.json

One job is one set for one shot: {"scene": {...}, "out": folder, "fps", "frames": [...], "res": [w, h], "spp"}. Every
time in the scene is in seconds from its start. One unit is 10 cm, so a playing card is 0.63 × 0.88 and the lens is a
macro lens. Every move is keyed on every frame, so the motion blur is the camera's own.

Sets (scene["set"]); README.md, "The tabletop style", lists what each one takes:
    cards     cards dealt onto felt, turned over on their words, swept away, one left
    dominoes  named dominoes falling toward the camera, each on its word; the last one stays up
    letters   words as solid letters standing on a dark table, lit up on their word; a row of pawns, or one hero behind
    sheet     a typed page under a moving camera; a stamp comes down on it
    board     a cork board: photos on pins, red string to the middle, the camera pulling out
    counter   a mechanical counter rolling from one number to another
    chips     poker chips landing one on the other
"""
import json
import math
import random
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

FONTS = Path(__file__).resolve().parent.parent / "assets" / "fonts"
TEX = Path(".")
FPS = 24
ASPECT = 9 / 16
RED = "#C8102E"
GOLD = (1.0, 0.62, 0.22)


# ---------------------------------------------------------------- helpers

def lin(h, a=1.0):
    """#RRGGBB → the renderer's linear colour."""
    if not isinstance(h, str):
        return tuple(h)[:3] + (a,)
    c = [int(h.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (a,)


def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def out(x, n=3):
    return 1 - (1 - min(1.0, max(0.0, x))) ** n


def far(width, lens=50):
    """How far back the camera stands to see `width` units across, in this format."""
    return width * lens / (36 * ASPECT)


def rad(*a):
    return tuple(math.radians(x) for x in a)


def font(name, px):
    return ImageFont.truetype(str(FONTS / name), px)


def fit(name, text, width, px):
    f = font(name, px)
    while max(f.getlength(x) for x in text.split("\n")) > width and px > 12:
        px = int(px * 0.95)
        f = font(name, px)
    return f


def reset(job):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    c = s.cycles
    c.device = "CPU"
    c.samples = job["spp"]
    c.use_adaptive_sampling = True
    c.adaptive_threshold, c.adaptive_min_samples = 0.06, 6
    c.use_denoising, c.denoiser, c.denoising_input_passes = True, "OPENIMAGEDENOISE", "RGB_ALBEDO_NORMAL"
    c.denoising_prefilter, c.denoising_quality = "FAST", "FAST"  # with the next line: half the time, the same picture
    c.use_light_tree = False
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 4, 2, 3, 2, 6
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 4
    s.render.resolution_x, s.render.resolution_y = job["res"]
    s.render.fps = FPS
    s.render.use_motion_blur, s.render.motion_blur_shutter = True, 0.5
    s.render.use_persistent_data = True
    s.render.threads_mode, s.render.threads = "FIXED", job.get("threads", 2)
    s.view_settings.view_transform, s.view_settings.look = "AgX", "AgX - Medium High Contrast"
    s.render.image_settings.file_format, s.render.image_settings.quality = "JPEG", 96
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.006, 0.007, 0.010, 1)
    return s


def mat(name, color=(0.5, 0.5, 0.5, 1), rough=0.5, metal=0.0, coat=0.0, glow=None, strength=0.0, image=None, bump=None, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.08
    b.inputs["Sheen Weight"].default_value = sheen
    if glow is not None:
        b.inputs["Emission Color"].default_value = glow
        b.inputs["Emission Strength"].default_value = strength
    if image:
        x = t.nodes.new("ShaderNodeTexImage")
        x.image = bpy.data.images.load(str(image), check_existing=True)
        x.extension = "EXTEND"
        t.links.new(x.outputs[0], b.inputs["Base Color"])
    if bump:
        scale, amount = bump
        n = t.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = 4
        co = t.nodes.new("ShaderNodeTexCoord")
        t.links.new(co.outputs["Object"], n.inputs["Vector"])
        u = t.nodes.new("ShaderNodeBump")
        u.inputs["Strength"].default_value = amount
        u.inputs["Distance"].default_value = 0.01
        t.links.new(n.outputs[0], u.inputs["Height"])
        t.links.new(u.outputs[0], b.inputs["Normal"])
    return m


def foil(mask, ground=(0.004, 0.004, 0.005, 1), glow=0.25, rough=0.10):
    """Black gloss with the white of a mask image as gold foil."""
    m = mat("foil", ground, rough, coat=1.0)
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    x = t.nodes.new("ShaderNodeTexImage")
    x.image = bpy.data.images.load(str(mask), check_existing=True)
    x.image.colorspace_settings.name = "Non-Color"
    x.extension = "EXTEND"
    for sock, a, c in (("Base Color", ground, GOLD + (1,)), ("Emission Color", (0, 0, 0, 1), (1, 0.55, 0.16, 1))):
        k = t.nodes.new("ShaderNodeMix")
        k.data_type = "RGBA"
        k.inputs[6].default_value, k.inputs[7].default_value = a, c
        t.links.new(x.outputs[0], k.inputs[0])
        t.links.new(k.outputs[2], b.inputs[sock])
    t.links.new(x.outputs[0], b.inputs["Metallic"])
    r = t.nodes.new("ShaderNodeMapRange")
    r.inputs[3].default_value, r.inputs[4].default_value = rough, 0.26
    t.links.new(x.outputs[0], r.inputs[0])
    t.links.new(r.outputs[0], b.inputs["Roughness"])
    b.inputs["Emission Strength"].default_value = glow
    return m


def obj(me, name="o", loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.location, o.rotation_euler, o.parent = loc, rot, parent
    return o


def quad(w, h, m, **k):
    me = bpy.data.meshes.new("quad")
    me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for li, p in zip(range(4), ((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[li].uv = p
    me.materials.append(m)
    return obj(me, "quad", **k)


def rrect(w, h, r, n=6):
    return [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cy + r * math.sin(math.radians(a0 + 90 * i / n)))
            for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270))
            for i in range(n + 1)]


def slab(w, h, t, r, front, side, back=None, bev=0.01):
    """A rounded slab lying flat, its face (+Z) and back carrying the whole picture. Origin at the centre."""
    V, F, M = [], [], []
    n = len(rrect(w, h, r))
    for z, ins in ((-t / 2, bev), (-t / 2 + bev, 0), (t / 2 - bev, 0), (t / 2, bev)):
        V += [(x, y, z) for x, y in rrect(w - 2 * ins, h - 2 * ins, max(r - ins, 0.001))]
    for k in range(3):
        for i in range(n):
            F.append((k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i))
            M.append(1)
    F += [tuple(3 * n + i for i in range(n)), tuple(reversed(range(n)))]
    M += [0, 2]
    me = bpy.data.meshes.new("slab")
    me.from_pydata(V, [], F)
    uv = me.uv_layers.new()
    for p in me.polygons:
        p.material_index = M[p.index]
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            x = v.x / w + 0.5
            uv.data[li].uv = (1 - x if p.index == len(F) - 1 else x, v.y / h + 0.5)
    for m in (front, side, back or side):
        me.materials.append(m)
    return me


def lathe(profile, m, n=40):
    """A turned piece from (radius, height) points, smooth."""
    V, F = [], []
    for r, z in profile:
        V += [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    for k in range(len(profile) - 1):
        F += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
    F.append(tuple(reversed(range(n))))
    F.append(tuple((len(profile) - 1) * n + i for i in range(n)))
    me = bpy.data.meshes.new("lathe")
    me.from_pydata(V, [], F)
    for p in me.polygons:
        p.use_smooth = len(p.vertices) == 4
    me.materials.append(m)
    return me


def text(s, size, m, fname="inter-tight-var.ttf", depth=0.0, bevel=0.0, align="CENTER", space=1.0, **k):
    c = bpy.data.curves.new("t", "FONT")
    c.body, c.size, c.align_x, c.extrude, c.bevel_depth, c.space_character = s, size, align, depth, bevel, space
    c.font = bpy.data.fonts.load(str(FONTS / fname), check_existing=True)
    c.materials.append(m)
    return obj(c, s, **k)


def area(loc, to, size, power, col=(1, 1, 1)):
    li = bpy.data.lights.new("a", "AREA")
    li.shape, li.size, li.size_y, li.energy, li.color = "RECTANGLE", size[0], size[1], power, col
    o = obj(li, "light", loc)
    o.rotation_euler = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False
    return o


def key(target, prop, t, v):
    setattr(target, prop, v)
    target.keyframe_insert(prop, frame=t * FPS)


def show(o, a, b=None):
    """Visible from a (to b) seconds."""
    for f, h in [(-10, True), (math.ceil(a * FPS - 1e-6), False)] + ([(math.ceil(b * FPS - 1e-6), True)] if b is not None else []):
        o.hide_render = h
        o.keyframe_insert("hide_render", frame=f)


def bake(o, frames, fn):
    """fn(seconds) → {location, rotation_euler | rotation_quaternion, scale}, keyed on every frame."""
    for f in range(min(frames) - 1, max(frames) + 2):
        for k, v in fn(f / FPS).items():
            setattr(o, k, v)
            o.keyframe_insert(k, frame=f)


def linear():
    """Straight lines between the keys (the moves are already eased)."""
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"


def camera(keys, frames, lens=50, f=0.30, drift=0.012, hits=()):
    """keys: [{"at", "from", "to", "lens"?, "f"?, "focus"?, "cut"?}]: eased between keys, a jump at "cut"; hits shake it."""
    c = bpy.data.cameras.new("c")
    c.lens, c.sensor_fit, c.sensor_height, c.clip_end, c.clip_start = lens, "VERTICAL", 36, 200, 0.01
    c.dof.use_dof = True
    o = obj(c, "cam")
    o.rotation_mode = "QUATERNION"
    bpy.context.scene.camera = o
    last = None
    for fr in range(min(frames) - 1, max(frames) + 2):
        t = fr / FPS
        i = max([0] + [j for j, k in enumerate(keys) if k["at"] <= t + 1e-6])
        a, b = keys[i], keys[min(i + 1, len(keys) - 1)]
        u = 0 if b is a or b.get("cut") else (t - a["at"]) / max(1e-6, b["at"] - a["at"])
        u = {"out": out(u), "line": min(1, max(0, u))}.get(b.get("ease"), smooth(u))

        def v(n, d=None):
            x, y = np.array(a.get(n, d), float), np.array(b.get(n, d), float)
            return x + (y - x) * u
        loc, to = v("from"), v("to")
        d_ = drift * float(np.linalg.norm(loc - to)) / 2
        loc = loc + d_ * np.array([math.sin(1.9 * t + 1), math.sin(1.3 * t + 2), 0.6 * math.sin(2.3 * t)])
        for h in hits:
            q = t - h["at"]
            if 0 <= q < 0.3:
                r = random.Random(int(fr) * 7)
                loc = loc + np.array([r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)]) * h.get("amp", 0.02) * math.exp(-q / 0.07)
        foc = np.array(a.get("focus", a["to"]), float)
        foc = foc + (np.array(b.get("focus", b["to"]), float) - foc) * u
        q_ = (Vector(to) - Vector(loc)).to_track_quat("-Z", "Y") @ Quaternion((0, 0, 1), math.radians(float(v("roll", 0))))
        if last is not None and last.dot(q_) < 0:
            q_ = -q_
        last = q_.copy()
        o.location, o.rotation_quaternion = loc, q_
        c.lens = float(v("lens", lens))
        c.dof.aperture_fstop = float(v("f", f))
        ax = q_ @ Vector((0, 0, -1))
        c.dof.focus_distance = max(0.05, (Vector(foc) - Vector(loc)).dot(ax))
        for p in ("location", "rotation_quaternion"):
            o.keyframe_insert(p, frame=fr)
        c.keyframe_insert("lens", frame=fr)
        c.dof.keyframe_insert("aperture_fstop", frame=fr)
        c.dof.keyframe_insert("focus_distance", frame=fr)
    return o


def table(kind):
    m = {"felt": lambda: mat("felt", (0.004, 0.075, 0.036, 1), 0.95, bump=(160, 0.5), sheen=0.12),
         "red-felt": lambda: mat("felt", (0.10, 0.006, 0.010, 1), 0.95, bump=(160, 0.5), sheen=0.35),
         "navy": lambda: mat("felt", (0.006, 0.012, 0.035, 1), 0.95, bump=(160, 0.5), sheen=0.10),
         "gloss": lambda: mat("gloss", (0.006, 0.006, 0.007, 1), 0.16, coat=0.4),
         "wood": wood, "cork": cork}[kind]()
    me = bpy.data.meshes.new("table")
    s = 30
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(m)
    return obj(me, "table")


def ramp(t, src, a, b, p0=0.3, p1=0.7):
    r = t.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].position, r.color_ramp.elements[0].color = p0, a
    r.color_ramp.elements[1].position, r.color_ramp.elements[1].color = p1, b
    t.links.new(src, r.inputs[0])
    return r.outputs[0]


def wood():
    m = mat("wood", rough=0.42, coat=0.15)
    t = m.node_tree
    co, mp, n = (t.nodes.new(x) for x in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeTexNoise"))
    mp.inputs["Scale"].default_value = (0.5, 7, 1)
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Distortion"].default_value = 1.6, 9, 0.6
    t.links.new(co.outputs["Object"], mp.inputs[0])
    t.links.new(mp.outputs[0], n.inputs["Vector"])
    b = t.nodes["Principled BSDF"]
    t.links.new(ramp(t, n.outputs[0], (0.010, 0.005, 0.003, 1), (0.055, 0.026, 0.013, 1)), b.inputs["Base Color"])
    return m


def cork():
    m = mat("cork", rough=0.9, bump=(60, 0.6))
    t = m.node_tree
    n = t.nodes.new("ShaderNodeTexNoise")
    co = t.nodes.new("ShaderNodeTexCoord")
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 48, 10
    t.links.new(co.outputs["Object"], n.inputs["Vector"])
    t.links.new(ramp(t, n.outputs[0], (0.17, 0.065, 0.022, 1), (0.42, 0.20, 0.085, 1), 0.25, 0.75), t.nodes["Principled BSDF"].inputs["Base Color"])
    return m


def lamp(at=(0, 0, 0), warm=1.0, power=60, rim=40, front=0):
    """One warm lamp over the left shoulder, a cool rim from behind, almost nothing else ("front": for things that stand)."""
    x, y, z = at
    k = area((x - 1.7, y - 0.3, z + 2.6), at, (0.9, 0.9), power, (1.0, 0.80 - 0.06 * (warm - 1), 0.56 - 0.1 * (warm - 1)))
    r = area((x + 2.4, y + 3.2, z + 1.8), at, (2.2, 0.9), rim, (0.62, 0.78, 1.0))
    if front:
        area((x - 1.5, y - 2.6, z + 1.5), at, (0.7, 1.0), front, (1.0, 0.82, 0.60))
    return k, r


# ---------------------------------------------------------------- printed things (drawn flat, then put on the props)

def grain_paper(size, color, seed=1, amount=7):
    w, h = size
    r = np.random.default_rng(seed)
    a = np.array(Image.new("RGB", size, color), np.float32)
    n = np.array(Image.fromarray(r.integers(0, 255, (h // 16 + 1, w // 16 + 1), np.uint8)).resize(size, Image.BICUBIC), np.float32) / 255 - 0.5
    a += (n * amount * 2 + r.normal(0, amount * 0.35, (h, w)))[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def icon(d, kind, box, ink, line, seed=3, frame="#17130F", paper="#EFE7D6"):
    """A phone outline with something on it: scratches, fingerprint, bubbles, crack, touch; or a suit.
    "no:scratches" strikes it out."""
    strike, kind = kind.startswith("no:"), kind.removeprefix("no:")
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    r = random.Random(seed)
    if kind in ("spade", "diamond", "heart", "club"):
        cx, cy, s = (x0 + x1) / 2, (y0 + y1) / 2, min(w, h) / 2
        if kind == "diamond":
            d.polygon([(cx, cy - s), (cx + s * 0.72, cy), (cx, cy + s), (cx - s * 0.72, cy)], fill=ink)
            return
        up = -1 if kind == "spade" else 1
        if kind == "club":
            for a, b in ((0, -0.45), (-0.45, 0.15), (0.45, 0.15)):
                d.ellipse([cx + (a - 0.4) * s, cy + (b - 0.4) * s, cx + (a + 0.4) * s, cy + (b + 0.4) * s], fill=ink)
        else:
            pts = [(16 * math.sin(a) ** 3, -(13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a))) for a in np.linspace(0, 2 * math.pi, 90)]
            d.polygon([(cx + p * s / 17, cy + up * q * s / 17) for p, q in pts], fill=ink)
        if kind != "heart":
            d.polygon([(cx, cy), (cx + s * 0.3, cy + s), (cx - s * 0.3, cy + s)], fill=ink)
        return
    d.rounded_rectangle(box, int(w * 0.14), outline=frame, width=line)
    d.rounded_rectangle([x0 + w * 0.38, y0 + h * 0.045, x1 - w * 0.38, y0 + h * 0.07], 8, fill=frame)
    i = (x0 + w * 0.12, y0 + h * 0.12, x1 - w * 0.12, y1 - h * 0.08)
    if kind == "scratches":
        for _ in range(9):
            x, y = r.uniform(i[0], i[2]), r.uniform(i[1], i[3])
            a, n = r.uniform(-1.1, -0.5), r.uniform(0.2, 0.7) * w
            p = [(x + n * math.cos(a) * u + r.uniform(-3, 3), y + n * math.sin(a) * u + r.uniform(-3, 3)) for u in (-0.5, -0.15, 0.2, 0.5)]
            d.line([(min(i[2], max(i[0], q[0])), min(i[3], max(i[1], q[1]))) for q in p], fill=ink, width=max(2, int(line * r.uniform(0.35, 0.9))))
    elif kind == "fingerprint":
        cx, cy = (i[0] + i[2]) / 2, (i[1] + i[3]) / 2
        for k in range(1, 9):
            a, b = k * w * 0.042, k * w * 0.058
            g = r.uniform(0, 360)
            for s0 in (0, 130, 250):
                d.arc([cx - a, cy - b, cx + a, cy + b], g + s0, g + s0 + r.uniform(85, 120), fill=ink, width=max(3, int(line * 0.75)))
    elif kind == "bubbles":
        got = []
        for _ in range(400):
            q = r.choice([0.04, 0.06, 0.09, 0.14]) * w
            x, y = r.uniform(i[0] + q, i[2] - q), r.uniform(i[1] + q, i[3] - q)
            if all((x - a) ** 2 + (y - b) ** 2 > (q + c + 8) ** 2 for a, b, c in got) and len(got) < 15:
                got.append((x, y, q))
                d.ellipse([x - q, y - q, x + q, y + q], outline=ink, width=max(3, int(line * 0.7)))
                d.arc([x - q * 0.6, y - q * 0.6, x + q * 0.6, y + q * 0.6], 190, 260, fill=ink, width=max(2, line // 2))
    elif kind == "crack":
        cx, cy = i[0] + 0.62 * (i[2] - i[0]), i[1] + 0.35 * (i[3] - i[1])
        for k in range(9):
            a, p = k * 0.7 + r.uniform(-0.2, 0.2), [(cx, cy)]
            for q in (0.12, 0.28, 0.5, 0.85):
                p.append((min(i[2], max(i[0], cx + q * w * math.cos(a) + r.uniform(-10, 10))), min(i[3], max(i[1], cy + q * w * math.sin(a) * 1.3 + r.uniform(-10, 10)))))
            d.line(p, fill=ink, width=max(2, int(line * 0.6)))
    elif kind == "touch":
        cx, cy = (i[0] + i[2]) / 2, (i[1] + i[3]) / 2
        d.ellipse([cx - w * 0.07, cy - w * 0.07, cx + w * 0.07, cy + w * 0.07], fill=ink)
        for q in (0.16, 0.25, 0.34):
            d.ellipse([cx - q * w, cy - q * w, cx + q * w, cy + q * w], outline=ink, width=max(3, int(line * (1.0 - q))))
    if strike:
        for c_, k in ((paper, 3.4), (ink, 1.25)):
            d.line([(x0 - w * 0.16, y1 - h * 0.17), (x1 + w * 0.16, y0 + h * 0.17)], fill=c_, width=int(line * k))


def gold_face(c, i):
    """A card in gold foil on black, as a mask: a frame, the icon, the word ("A|B" = two lines)."""
    W, H = 1008, 1408
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([46, 46, W - 46, H - 46], 46, outline=255, width=9)
    d.rounded_rectangle([72, 72, W - 72, H - 72], 32, outline=255, width=4)
    rows = c.get("word", "").split("|")
    px = min(fit("anton.ttf", w_, W * 0.74, 210).size for w_ in rows)
    f = font("anton.ttf", px)
    for j, w_ in enumerate(rows):
        d.text((W / 2, H * 0.765 + (j - (len(rows) - 1) / 2) * px * 1.12), w_, font=f, fill=255, anchor="mm")
    if c.get("icon"):
        h_ = H * 0.44
        icon(d, c["icon"], (W / 2 - h_ * 0.25, H * 0.12, W / 2 + h_ * 0.25, H * 0.12 + h_), 255, 14, 3 + i, 255, 0)
    f_ = TEX / f"gold_{i}.png"
    im.save(f_)
    return f_


def card_face(c, i):
    W, H = 1008, 1408
    if c.get("image"):
        im = Image.open(c["image"]).convert("RGB")
        k = max(W / im.width, H / im.height)
        im = im.resize((int(im.width * k) + 1, int(im.height * k) + 1)).crop((0, 0, W, H))
    else:
        ink = c.get("color", RED)
        im = grain_paper((W, H), "#EFE7D6", 11 + i, 5)
        d = ImageDraw.Draw(im)
        word = c.get("word", "")
        f = fit("anton.ttf", word, W * 0.80, 250)
        w_ = f.getlength(word)
        y = H * 0.705 if c.get("icon") else H * 0.5
        d.text(((W - w_) / 2, y), word, font=f, fill=ink, anchor="lm")
        if c.get("icon"):
            s = H * 0.50
            b = (W / 2 - s * 0.25, H * 0.10, W / 2 + s * 0.25, H * 0.10 + s) if c["icon"] not in ("spade", "diamond", "heart", "club") else (W * 0.3, H * 0.25, W * 0.7, H * 0.55)
            icon(d, c["icon"], b, ink, 15, 3 + i)
        pip = Image.new("RGBA", (170, 260), (0, 0, 0, 0))
        p = ImageDraw.Draw(pip)
        p.text((85, 70), c.get("pip", word[:1]), font=font("anton.ttf", 120), fill=ink, anchor="mm")
        icon(p, c.get("suit", "spade"), (50, 150, 120, 225), ink, 6)
        im.paste(pip, (28, 24), pip)
        pip = pip.rotate(180)
        im.paste(pip, (W - 198, H - 284), pip)
    f_ = TEX / f"card_{i}.png"
    im.save(f_)
    return f_


def card_back(emblem=None):
    """Black with a gold lattice and a frame; an emblem (a white-on-black mask) in the middle. White = foil."""
    W, H = 1008, 1408
    im = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(im)
    for k in range(-H, W, 56):
        d.line([(k, 0), (k + H, H)], fill=150, width=4)
        d.line([(k, H), (k + H, 0)], fill=150, width=4)
    for x in range(0, W + 56, 56):
        for y in range(0, H + 56, 56):
            d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=255)
    e = Image.new("L", (W, H), 0)
    ImageDraw.Draw(e).rounded_rectangle([84, 84, W - 84, H - 84], 30, fill=255)
    im = ImageChops.multiply(im, e)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([52, 52, W - 52, H - 52], 44, outline=255, width=9)
    d.rounded_rectangle([78, 78, W - 78, H - 78], 32, outline=255, width=4)
    if emblem:
        g = Image.open(emblem).convert("L")
        g = g.crop(g.getbbox())
        g.thumbnail((430, 430))
        R = 290
        d.ellipse([W / 2 - R, H / 2 - R, W / 2 + R, H / 2 + R], fill=0, outline=255, width=9)
        im.paste(g, ((W - g.width) // 2, (H - g.height) // 2))
    f = TEX / "card_back.png"
    im.save(f)
    return f


def domino_face(c, i):
    W, H = 700, 1400
    im = grain_paper((W, H), "#EDE6D6", 31 + i, 4)
    d = ImageDraw.Draw(im)
    word = c["word"].replace("|", "\n")
    f = fit("anton.ttf", word, W * 0.84, 300)
    d.multiline_text((W / 2, H * 0.24), word, font=f, fill=c.get("color", RED), anchor="mm", align="center", spacing=14)
    d.line([(W * 0.12, H * 0.5), (W * 0.88, H * 0.5)], fill="#1A1714", width=10)
    n = int(c.get("pips", 6 - i))
    grid = {1: [(1, 1)], 2: [(0, 0), (2, 2)], 3: [(0, 0), (1, 1), (2, 2)], 4: [(0, 0), (2, 0), (0, 2), (2, 2)], 5: [(0, 0), (2, 0), (1, 1), (0, 2), (2, 2)],
            6: [(0, 0), (2, 0), (0, 1), (2, 1), (0, 2), (2, 2)]}.get(n, [])
    for a, b in grid:
        x, y = W * (0.25 + 0.25 * a), H * (0.60 + 0.15 * b)
        d.ellipse([x - 46, y - 46, x + 46, y + 46], fill="#1A1714")
    f_ = TEX / f"domino_{i}.png"
    im.save(f_)
    return f_


def stamp_ink(word, i, outline=True):
    """A rubber stamp's print: letters in a frame, worn."""
    f = font("anton.ttf", 300)
    w = int(f.getlength(word)) + 190
    h = 470
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    if outline:
        d.rounded_rectangle([14, 14, w - 14, h - 14], 46, outline=255, width=24)
    d.text((w / 2, h / 2 + 6), word, font=f, fill=255, anchor="mm")
    r = np.random.default_rng(40 + i)
    n = np.array(Image.fromarray(r.integers(0, 255, (h // 5, w // 5), np.uint8)).resize((w, h), Image.BICUBIC), np.float32)
    big = np.array(Image.fromarray(r.integers(0, 255, (h // 60 + 2, w // 60 + 2), np.uint8)).resize((w, h), Image.BICUBIC), np.float32)
    a = np.array(im.filter(ImageFilter.GaussianBlur(1.2)), np.float32) * np.clip((n + 0.6 * big - 95) / 40, 0.0, 1)
    f_ = TEX / f"stamp_{i}.png"
    Image.fromarray(a.astype(np.uint8)).save(f_)
    return f_, w / h


def ink_mat(mask, color, metal=False):
    m = mat("ink", lin(color) if not metal else (1.0, 0.50, 0.10, 1), 0.55 if not metal else 0.24, 1.0 if metal else 0.0)
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    x = t.nodes.new("ShaderNodeTexImage")
    x.image = bpy.data.images.load(str(mask), check_existing=True)
    x.image.colorspace_settings.name = "Non-Color"
    t.links.new(x.outputs[0], b.inputs["Alpha"])
    if metal:
        b.inputs["Emission Color"].default_value = (1, 0.5, 0.12, 1)
        b.inputs["Emission Strength"].default_value = 0.16
    return m


# ---------------------------------------------------------------- the sets

def face_of(c, i, drawn):
    """The face of a card or a domino: gold foil from a mask, a picture, or one drawn here."""
    if c.get("foil") or c.get("gold"):
        return foil(c["foil"] if c.get("foil") else gold_face(c, i), glow=c.get("glow", 0.3))
    return mat("face", rough=0.38, coat=0.25, image=drawn(c, i))


def set_cards(s, frames):
    table(s.get("table", "felt"))
    lamp((0, 0, 0), power=70, rim=30)
    edge = mat("edge", (0.75, 0.70, 0.60, 1), 0.6)
    back = foil(card_back(s.get("emblem")), glow=0.15, rough=0.25)
    w, h = 0.63, 0.88
    cards = s["cards"]
    spots = s.get("spots") or {1: [(0, 0, 0)], 2: [(-0.36, 0, 5), (0.36, 0, -4)], 3: [(-0.37, 0.42, 6), (0.37, 0.47, -5), (0, -0.52, 2)],
                               4: [(-0.36, 0.50, 5), (0.37, 0.46, -4), (-0.37, -0.50, -3), (0.37, -0.52, 6)]}.get(
        len(cards)) or [((i - (len(cards) - 1) / 2) * 0.3, 0.12 * math.cos((i - (len(cards) - 1) / 2) * 0.6), -(i - (len(cards) - 1) / 2) * 7) for i in range(len(cards))]
    hits = []
    for i, c in enumerate(cards):
        x, y, a = c.get("spot") or spots[i]
        o = obj(slab(w, h, 0.007, 0.045, face_of(c, i, card_face), edge, back, bev=0.001), f"card{i}")
        t0, flip, sweep = c.get("at", -9), c.get("flip"), c.get("sweep")
        z0 = 0.006 + 0.004 * i
        side = 1 if c.get("from", "right") == "right" else -1
        up = c.get("up", False)  # already face up at the start
        big = float(c.get("rise", 0.55))

        def fn(t, x=x, y=y, a=a, t0=t0, flip=flip, sweep=sweep, z0=z0, side=side, up=up, i=i, big=big):
            u = out((t - t0) / 0.42, 4)
            p = Vector((x + side * 2.6 * (1 - u), y - 2.2 * (1 - u), z0 + 0.10 * (1 - u)))
            rz = math.radians(a) + side * 2.4 * (1 - u)
            f_ = 1.0 if up else 0.0
            if flip is not None:
                q = smooth((t - flip) / 0.36)
                f_ = q
                p.z += math.sin(math.pi * q) * big * w
                p.y += 0.04 * math.sin(math.pi * q)
            if sweep is not None and t > sweep:
                q = (t - sweep) / 0.30
                p.x -= 3.6 * q ** 2.2
                p.y += (0.8 - 0.5 * i) * q ** 2
                p.z += 0.02 * i + 0.05 * q
                rz += 1.3 * q * q
            # face down = the back up: turned half round its long side
            turn = Quaternion((0, 0, 1), rz) @ Quaternion((0, 1, 0), math.pi * (1 - f_))
            return dict(location=p, rotation_euler=turn.to_euler())
        bake(o, frames, fn)
        if flip is not None:
            hits.append({"at": flip + 0.33, "amp": 0.012})
            if c.get("light"):  # the turned card brings its own colour of light
                li = area((x, y + 0.60, 0.95), (x, y, 0), (0.5, 0.5), 0, lin(c["light"])[:3])
                for t_, e in ((flip, 0), (flip + 0.34, 9), (flip + 0.9, 1.6), (99, 1.6)):
                    key(li.data, "energy", t_, e)
    for a_, pw in [(g["at"], g.get("power", 60)) for g in s.get("glints", [])]:  # a narrow light that travels over the foil
        li = area((-3, 0.6, 1.9), (0, 0, 0), (0.25, 2.4), pw, (1, 0.86, 0.62))
        for k_ in range(0, 25):
            key(li, "location", a_ + k_ / 20, Vector((-2.6 + 5.2 * smooth(k_ / 24), 0.6, 1.9)))
    wide = max(abs((c.get("spot") or spots[i])[0]) for i, c in enumerate(cards)) * 2 + 0.95
    d = far(wide)
    return hits, [{"at": 0, "from": (-0.5, -1.7, 0.5), "to": (0, 0.1, 0)}, {"at": s["dur"] * 0.4, "from": (0.05, -d * 0.45, d * 0.9), "to": (0, -0.02, 0)},
                  {"at": s["dur"], "from": (0, -d * 0.3, d * 0.9), "to": (0, -0.02, 0)}]


def set_dominoes(s, frames):
    table(s.get("table", "wood"))
    lamp((0, 0.6, 0.5), power=55, rim=70, front=60)
    ivory = mat("ivory", (0.80, 0.74, 0.62, 1), 0.28, coat=0.4)
    W, H, T = 0.5, 1.0, 0.13
    gap = float(s.get("gap", 0.42))
    P = s["pieces"]
    rest, flat = [], math.pi / 2
    for i in range(len(P)):  # where each one comes to rest: on the table, then on the back edge of the one before
        rest.append(flat if i == 0 else math.atan2(gap - T * math.cos(rest[-1]), T * math.sin(rest[-1])))
    hits = []
    for i, c in enumerate(P):
        k = float(c.get("scale", 1.0))
        asp = float(c.get("aspect", 0.5))
        h, w = H * k, H * k * asp
        t_ = T if not c.get("foil") else T * 0.55
        side = ivory if not c.get("foil") else mat("rim", (0.10, 0.075, 0.03, 1), 0.2, metal=1.0)
        o = obj(slab(w, h, t_, 0.05 if not c.get("foil") else 0.07, face_of(c, i, domino_face), side, bev=0.016), f"domino{i}")
        x0 = float(c.get("x", 0)) + 0.012 * math.sin(i * 5)
        y0 = i * gap
        fall, dur = c.get("fall"), float(c.get("dur", 0.62))

        def fn(t, o=o, h=h, t_=t_, x0=x0, y0=y0, fall=fall, dur=dur, i=i):
            th = 0.0
            if fall is not None:
                u = (t - fall) / dur
                th = rest[i] * (min(1.0, max(0.0, u)) ** 2.6)
                if u > 1:
                    th -= 0.05 * abs(math.sin((u - 1) * 9)) * math.exp(-(u - 1) * 7)
            # standing: the face turned to the camera (-Y); it tips over its front bottom edge
            piv = Vector((x0, y0 - t_ / 2, 0))
            q = Quaternion((1, 0, 0), th) @ Quaternion((1, 0, 0), math.pi / 2)
            c_ = Quaternion((1, 0, 0), th) @ Vector((0, t_ / 2, h / 2))
            return dict(location=piv + c_, rotation_euler=q.to_euler())
        bake(o, frames, fn)
        if fall is not None:
            hits.append({"at": fall + dur, "amp": 0.022})
    last = P[-1]
    n = len(P) - 1
    if last.get("light_at") is not None:  # the one left standing gets a light of its own
        li = area((0.9, n * gap - 1.7, 1.9), (0, n * gap, 0.6), (0.5, 1.6), 0, (1, 0.80, 0.5))
        for t0, e in ((0, 0), (last["light_at"] - 0.02, 0), (last["light_at"] + 0.08, 190), (last["light_at"] + 0.6, 110), (99, 110)):
            key(li.data, "energy", t0, e)
    return hits, [{"at": 0, "from": (1.05, -2.5, 1.25), "to": (-0.02, 0.35, 0.50), "focus": (0, 0, 0.6), "lens": 52},
                  {"at": s["dur"] * 0.55, "from": (0.75, -2.35, 1.5), "to": (0, 0.7, 0.52), "focus": (0, gap * (n - 1), 0.5), "lens": 52},
                  {"at": s["dur"], "from": (0.35, -1.7, 1.15), "to": (0, n * gap, 0.55), "focus": (0, n * gap, 0.55), "lens": 52}]


PAWN = [(0.0, 0.0), (0.20, 0.0), (0.21, 0.03), (0.20, 0.07), (0.165, 0.10), (0.16, 0.13), (0.115, 0.18), (0.085, 0.28), (0.07, 0.38), (0.068, 0.44), (0.12, 0.455),
        (0.125, 0.475), (0.07, 0.49), (0.085, 0.51), (0.125, 0.56), (0.138, 0.62), (0.125, 0.68), (0.085, 0.73), (0.03, 0.755), (0.0, 0.757)]


def shades(parent, m):
    """Sunglasses for a pawn: two lenses and a bridge."""
    for sx in (-1, 1):
        me = slab(0.105, 0.075, 0.016, 0.03, m, m, bev=0.004)
        obj(me, "lens", (sx * 0.062, -0.128, 0.63), rad(84, 0, -sx * 14), parent)
        obj(slab(0.016, 0.13, 0.012, 0.005, m, m, bev=0.002), "arm", (sx * 0.125, -0.06, 0.645), rad(0, 0, sx * 4), parent)
    obj(slab(0.05, 0.016, 0.014, 0.005, m, m, bev=0.002), "bridge", (0, -0.143, 0.648), rad(84, 0, 0), parent)


def set_letters(s, frames):
    table(s.get("table", "gloss"))
    lamp((0, 0.3, 0.3), power=26, rim=60, front=16)
    hits = []
    for j, c in enumerate(s["words"]):
        size = float(c.get("size", 0.5))
        fname = c.get("font", "archivo-black.ttf")
        on, off, until = c.get("at", 0.0), c.get("off"), c.get("until")
        hue = lin(c.get("color", "#FFF1DC"))
        m = mat(f"lit{j}", (0.50, 0.44, 0.36, 1) if not c.get("gold") else GOLD + (1,), 0.45 if not c.get("gold") else 0.22, 1.0 if c.get("gold") else 0.0, glow=hue, strength=0)
        b = m.node_tree.nodes["Principled BSDF"].inputs
        power = float(c.get("power", 0.35 if c.get("gold") else 2.6))
        low = power * float(c.get("rest", 0.0 if off is None else 0.0))
        for t_, e in [(-1, 0), (on - 0.5 / FPS, 0), (on + 0.5 / FPS, power * 1.6), (on + 0.16, power)] + ([(off, power), (off + 0.35, low)] if off is not None else []):
            b["Emission Strength"].default_value = e
            b["Emission Strength"].keyframe_insert("default_value", frame=t_ * FPS)
        if c.get("turn") is not None:  # the word burns from white to its second colour
            for t_, col in ((-1, hue), (c["turn"], hue), (c["turn"] + 0.3, lin(c.get("turn_color", RED)))):
                b["Emission Color"].default_value = col
                b["Emission Color"].keyframe_insert("default_value", frame=t_ * FPS)
        o = text(c["word"], size, m, fname, depth=size * 0.10, bevel=size * 0.012, space=c.get("space", 1.0), loc=(float(c.get("x", 0)), float(c.get("y", 0.0)), float(c.get("z", 0)) + 0.012), rot=rad(90, 0, 0))
        bpy.context.view_layer.update()
        if o.dimensions.x > float(s.get("width", 1.2)):
            o.scale = (float(s.get("width", 1.2)) / o.dimensions.x,) * 3
        if c.get("show") is not None or until is not None:
            show(o, c.get("show", -1), until)
        hits.append({"at": on, "amp": 0.014})
    if any(c.get("gold") for c in s["words"]):  # metal shows what it reflects: a tall warm strip that travels past the faces
        on = min(c.get("at", 0.0) for c in s["words"] if c.get("gold"))
        li = area((-1.6, -2.2, 0.9), (0, -0.3, 0.15), (0.5, 1.6), 0.0, (1, 0.80, 0.50))
        for t_, e in ((-1, 0.0), (on - 0.5 / FPS, 0.0), (on + 0.5 / FPS, 90.0), (on + 0.2, 55.0)):
            li.data.energy = e
            li.data.keyframe_insert("energy", frame=t_ * FPS)
        for k_ in range(0, 31):
            key(li, "location", k_ / 30 * s["dur"], Vector((-1.9 + 3.4 * smooth(k_ / 30), -2.1, 0.95)))
    if s.get("row"):
        q = s["row"]
        n = int(q.get("n", 7))
        black = mat("piece", (0.012, 0.011, 0.010, 1), 0.22, coat=0.7)
        glass = mat("shades", (0.002, 0.002, 0.002, 1), 0.05, coat=1.0)
        pawn = lathe(PAWN, black)
        k = float(q.get("scale", 0.62))
        for i in range(n):
            x = (i - (n - 1) / 2) * float(q.get("gap", 0.29))
            e = obj(pawn, f"pawn{i}", (x, float(q.get("y", -0.5)), 0), (0, 0, 0.25 * math.sin(i * 3)))
            e.scale = (k, k, k)
            if q.get("shades"):
                shades(e, glass)
            if q.get("hop") is not None:
                h0 = q["hop"] + i * 0.06

                def fn(t, x=x, h0=h0):
                    u = min(1, max(0, (t - h0) / 0.22))
                    return dict(location=Vector((x, float(q.get("y", -0.5)), 0.16 * math.sin(math.pi * u))))
                bake(e, frames, fn)
    if s.get("hero"):
        c = s["hero"]
        asp = float(c.get("aspect", 0.4615))
        h = float(c.get("height", 1.45))
        o = obj(slab(h * asp, h, 0.06, 0.08, face_of(c, 90, card_face), mat("rim", (0.10, 0.075, 0.03, 1), 0.2, metal=1.0), bev=0.014), "hero")
        x, y = float(c.get("x", 0)), float(c.get("y", 0.55))
        a0, a1 = c.get("spin", [-26, 8])

        def fn(t):
            return dict(location=Vector((x, y, h / 2 + 0.002)), rotation_euler=rad(90, 0, a0 + (a1 - a0) * out(t / max(0.1, s["dur"]), 2)))
        bake(o, frames, fn)
        li = area((1.6, -1.6, 2.2), (x, y, h * 0.55), (0.6, 2.2), float(c.get("power", 130)), (1, 0.82, 0.55))
        for k_ in range(0, 31):
            u = k_ / 30
            key(li, "location", u * s["dur"], Vector((2.2 - 3.9 * smooth(u), -1.7, 2.1)))
    d = far(float(s.get("width", 1.2)) * 1.25)
    z = 0.62 if s.get("hero") else 0.36
    on_it = (0, float(s["words"][0].get("y", 0.0)) - 0.02, 0.10)  # sharp on the word; what stands behind it may be soft
    return hits, [{"at": 0, "from": (-0.35, -d - 0.3, 0.75), "to": (0, 0.1, z), "focus": on_it, "f": 0.55}, {"at": s["dur"], "from": (0.2, -d + 0.15, 0.5), "to": (0, 0.1, z), "focus": on_it, "f": 0.55, "ease": "out"}]


def set_sheet(s, frames):
    table(s.get("table", "wood"))
    lamp((0, 0.3, 0), power=70, rim=45)
    W, H = 2.1, 2.97
    a = rad(0, 0, float(s.get("rot", -5)))
    p = TEX / "paper.png"
    grain_paper((1050, 1485), s.get("paper", "#E4D6B4"), 5, 9).save(p)
    sheet = obj(slab(W, H, 0.01, 0.01, mat("paper", rough=0.85, image=p, bump=(7, 0.35)), mat("edge", (0.7, 0.6, 0.45, 1), 0.9), bev=0.002), "sheet", (0, 0, 0.006), a)
    hits = []
    ink = {}
    for c in s["lines"]:
        col = c.get("color", "#1B1612")
        m = ink.setdefault(col, mat("type", lin(col), 0.75))
        size = float(c.get("size", 0.16))
        f = c.get("font", "special-elite.ttf")
        x, y = float(c.get("x", -0.78)), float(c["y"])
        meas = font(f, 200)
        step = float(c.get("step", 0.045))
        if c.get("at") is None:
            text(c["words"], size, m, f, align="LEFT", loc=(x, y, 0.0062), parent=sheet, space=c.get("space", 1.0))
            continue
        n = 0
        for j, ch in enumerate(c["words"]):  # one key at a time, no two struck quite alike
            r = random.Random(j * 13 + int(y * 100))
            if ch != " ":
                o = text(ch, size, m, f, align="LEFT", loc=(x + r.uniform(-1, 1) * size * 0.012, y + r.uniform(-1, 1) * size * 0.022, 0.0062 + 0.001 * r.random()),
                         rot=(0, 0, r.uniform(-1, 1) * 0.014), parent=sheet)
                show(o, c["at"] + n * step)
                n += 1
            x += meas.getlength(ch) / 200 * size * 0.98 * float(c.get("space", 1.0))
    grip = mat("grip", (0.09, 0.022, 0.010, 1), 0.25, coat=0.8)
    brass = mat("brass", (0.75, 0.48, 0.16, 1), 0.25, metal=1.0)
    for i, c in enumerate(s.get("stamps", [])):
        f_, asp = stamp_ink(c["word"], i, c.get("frame", True))
        h = float(c.get("size", 0.42))
        x, y, rz = float(c.get("x", 0)), float(c["y"]), math.radians(float(c.get("rot", 4)))
        q = quad(h * asp, h, ink_mat(f_, c.get("color", RED), c.get("gold", False)), loc=(x, y, 0.0085 + 0.0006 * i), rot=(0, 0, rz), parent=sheet)
        t0 = c["at"]
        show(q, t0)
        hits.append({"at": t0, "amp": 0.05})
        block = obj(slab(h * asp, h, 0.16, 0.04, brass, brass, bev=0.02), "stamp", parent=sheet)
        handle = obj(lathe([(0.0, 0.0), (0.10, 0.0), (0.09, 0.08), (0.055, 0.2), (0.06, 0.32), (0.115, 0.44), (0.12, 0.52), (0.08, 0.6), (0.0, 0.62)], grip), "grip", (0, 0, 0.08), parent=block)
        assert handle

        def fn(t, t0=t0, x=x, y=y, rz=rz):
            d = 4 / FPS
            if t < t0:
                u = min(1, max(0, (t - t0 + d) / d))
                z = 1.9 * (1 - u ** 1.6)
            elif t < t0 + 1.5 / FPS:
                z = 0.0
            else:
                z = 2.4 * smooth((t - t0 - 1.5 / FPS) / 0.26)
            return dict(location=Vector((x + 0.5 * z, y - 0.15 * z, z + 0.095)), rotation_euler=(0, 0.16 * min(1, z), rz))
        bake(block, frames, fn)
        show(block, t0 - 5 / FPS, t0 + 0.42)
    for c in s.get("drops", []):  # a dark drop falling on a word
        r = random.Random(4)
        m = mat("drop", lin(c.get("color", "#5A0008")), 0.15, coat=0.8)
        for k in range(14):
            rr = 0.055 if k == 0 else r.uniform(0.004, 0.018)
            d_ = 0 if k == 0 else r.uniform(0.08, 0.3)
            an = r.uniform(0, 6.3)
            o = obj(lathe([(0, 0), (rr, 0), (rr * 0.9, rr * 0.18), (rr * 0.5, rr * 0.3), (0, rr * 0.33)], m, 18), "drop", (float(c["x"]) + d_ * math.cos(an), float(c["y"]) + d_ * math.sin(an), 0.007), parent=sheet)
            show(o, c["at"] + 0.02 * (k > 0))
    y0 = max(float(c["y"]) for c in s["lines"])
    y1 = min([float(c["y"]) for c in s["lines"]] + [float(c["y"]) for c in s.get("stamps", [])])
    d = far(1.85)
    return hits, [{"at": 0, "from": (0.3, y0 - d * 0.78, d * 0.6), "to": (0, y0 - 0.25, 0)}, {"at": s["dur"], "from": (-0.1, y1 - d * 0.45, d * 0.85), "to": (0, y1 + 0.45, 0)}]


def pin(loc, parent, m, steel):
    obj(lathe([(0, 0), (0.008, 0), (0.008, 0.06), (0.03, 0.07), (0.022, 0.1), (0.022, 0.13), (0.034, 0.145), (0.03, 0.16), (0, 0.162)], m, 20), "pin", loc, rad(12, -8, 0), parent)


def set_board(s, frames):
    table("cork")
    lamp((0, 0.4, 0), power=120, rim=35)
    red = mat("string", lin("#9A0B16"), 0.7)
    white = mat("white", (0.72, 0.67, 0.56, 1), 0.7)
    top = mat("pin", lin("#C3121F"), 0.2, coat=1.0)
    rng = random.Random(8)
    ends = []

    def photo(c, i, w, x, y, rz, t0):
        asp = float(c.get("aspect", 1.0))
        im = Image.open(c["image"]).convert("RGB")
        k = max(asp / (im.width / im.height), 1)
        cw = im.width if k > 1 else int(im.height * asp)
        ch = int(im.width / asp) if k > 1 else im.height
        x0 = int((im.width - cw) * float(c.get("fx", 0.5)))
        y0 = int((im.height - ch) * float(c.get("fy", 0.5)))
        f_ = TEX / f"photo_{i}.png"
        im = im.crop((x0, y0, x0 + cw, y0 + ch)).resize((700, int(700 / asp)))
        if not c.get("color"):
            im = Image.merge("RGB", [im.convert("L").point(lambda v, q=q: int(v * q)) for q in (1.0, 0.94, 0.80)])
        im.save(f_)
        h = w / asp
        e = obj(slab(w * 1.1, h + w * 0.28, 0.008, 0.008, white, white, bev=0.001), f"photo{i}", (x, y, 0.02 + 0.004 * i), (0, 0, rz))
        quad(w, h, mat("print", rough=0.3, coat=0.4, image=f_), loc=(0, w * 0.09, 0.0052), parent=e)
        if c.get("name"):
            text(c["name"], w * 0.10, mat("name", (0.03, 0.025, 0.02, 1), 0.9), "special-elite.ttf", loc=(0, -h / 2 - w * 0.02, 0.0055), parent=e)
        pin((0, h / 2 + w * 0.17, 0.0), e, top, white)
        if t0 is not None:
            bake(e, frames, lambda t: dict(location=Vector((x, y, 0.02 + 0.004 * i + 1.6 * (1 - out((t - t0) / 0.2)))), rotation_euler=(0.5 * (1 - out((t - t0) / 0.2)), 0, rz)))
            show(e, t0)
            for ch_ in e.children:
                show(ch_, t0)
        return (x - math.sin(rz) * (h / 2 + w * 0.17), y + math.cos(rz) * (h / 2 + w * 0.17))

    hits = []
    mid = (0.0, 0.0)
    if s.get("center"):
        c = s["center"]
        if c.get("image"):
            mid = photo(c, 0, float(c.get("w", 1.0)), 0, 0, math.radians(c.get("rot", -2)), c.get("at"))
        else:
            e = obj(slab(float(c.get("w", 0.95)), 0.42, 0.008, 0.006, white, white, bev=0.001), "note", (0, 0, 0.05), rad(0, 0, c.get("rot", 3)))
            t_ = text(c["word"], 0.17, mat("red", lin(c.get("color", RED)), 0.8), "anton.ttf", loc=(0, -0.06, 0.006), parent=e)
            bpy.context.view_layer.update()
            if t_.dimensions.x > float(c.get("w", 0.95)) * 0.86:
                t_.scale = (float(c.get("w", 0.95)) * 0.86 / t_.dimensions.x,) * 3
            pin((0, 0.15, 0), e, top, white)
            mid = (0, 0.15)
            if c.get("at") is not None:
                t0 = c["at"]
                bake(e, frames, lambda t: dict(location=Vector((0, 0, 0.05 + 2.0 * (1 - out((t - t0) / 0.18)))), rotation_euler=(0.6 * (1 - out((t - t0) / 0.18)), 0, math.radians(c.get("rot", 3)) + 1.2 * (1 - out((t - t0) / 0.18)))))
                for x in (e, *e.children):
                    show(x, t0)
        if c.get("at") is not None:
            hits.append({"at": c["at"] + 0.15, "amp": 0.03})
    ph = s.get("photos", [])
    for i, c in enumerate(ph):
        an = math.radians(float(c.get("angle", 90 - 360 * i / max(1, len(ph)) + (18 if len(ph) % 2 == 0 else 0))))
        rx, ry = s.get("ring", [0.72, 1.15])
        x, y = c.get("spot") or (rx * math.cos(an), ry * math.sin(an))
        q = photo(c, i + 1, float(c.get("w", 0.5)), x, y, rng.uniform(-0.16, 0.16), c.get("at"))
        ends.append((q, c.get("string", c.get("at"))))
        if c.get("at") is not None:
            hits.append({"at": c["at"] + 0.15, "amp": 0.02})
    n = int(s.get("notes", 0))  # numbered slips in rings, all tied to the middle
    if n:
        k, ring = 0, 0
        m = mat("no", (0.05, 0.04, 0.03, 1), 0.9)
        while k < n:
            m_ = 14 + ring * 9
            for j in range(min(m_, n - k)):
                an = 2 * math.pi * j / m_ + ring * 0.21 + rng.uniform(-0.05, 0.05)
                x, y = (1.05 + 0.42 * ring) * math.cos(an), (1.45 + 0.46 * ring) * math.sin(an)
                e = obj(slab(0.24, 0.17, 0.004, 0.004, white, white, bev=0.0005), "slip", (x, y, 0.012), (0, 0, rng.uniform(-0.25, 0.25)))
                text(str(k + 1), 0.09, m, "special-elite.ttf", loc=(0, -0.045, 0.003), parent=e)
                ends.append(((x, y + 0.06), None))
                k += 1
            ring += 1
    for (x, y), t0 in ends:
        c = bpy.data.curves.new("string", "CURVE")
        c.dimensions, c.bevel_depth = "3D", 0.0042
        sp = c.splines.new("POLY")
        sp.points.add(12)
        L = math.hypot(x - mid[0], y - mid[1])
        for j in range(13):
            u = j / 12
            sp.points[j].co = (mid[0] + (x - mid[0]) * u, mid[1] + (y - mid[1]) * u, 0.145 - 0.05 * L * math.sin(math.pi * u) * 0.5, 1)
        c.materials.append(red)
        o = obj(c, "string")
        if t0 is not None:
            for t_, v in ((t0 + 0.1, 0.0), (t0 + 0.35, 1.0)):
                c.bevel_factor_end = v
                c.keyframe_insert("bevel_factor_end", frame=t_ * FPS)
            show(o, t0 + 0.1)
    wide = 2.6 if not n else 2 * (1.05 + 0.42 * (ring - 1)) + 0.5
    d = far(wide)
    return hits, [{"at": 0, "from": (0.35, -1.5, 1.6), "to": (0, 0, 0), "f": 0.5}, {"at": s["dur"], "from": (0, -d * 0.25, d), "to": (0, 0, 0), "f": 1.0, "ease": "out"}]


def set_counter(s, frames):
    table("gloss")
    lamp((0, -0.2, 0.6), power=30, rim=30, front=95)
    a, b = int(s["from"]), int(s["to"])
    n = max(len(str(a)), len(str(b)), int(s.get("digits", 0)))
    t0, dur = float(s.get("at", 0.1)), float(s.get("roll", 1.0))
    strip = Image.new("RGB", (400, 4000), "#0E0D0C")
    d = ImageDraw.Draw(strip)
    f = font("archivo-black.ttf", 330)
    for k in range(10):
        d.text((200, 4000 - (k * 400 + 200)), str(k), font=f, fill="#E8DCC4", anchor="mm")
        d.line([(0, k * 400), (400, k * 400)], fill="#2A2622", width=5)
    p = TEX / "digits.png"
    strip.save(p)
    face = mat("drum", rough=0.35, coat=0.3, image=p)
    R, w = 0.55, 0.40
    me = bpy.data.meshes.new("drum")
    N = 80
    me.from_pydata([(x, R * math.cos(2 * math.pi * i / N), R * math.sin(2 * math.pi * i / N)) for i in range(N) for x in (-w / 2, w / 2)], [],
                   [(2 * i, 2 * i + 1, 2 * ((i + 1) % N) + 1, 2 * ((i + 1) % N)) for i in range(N)])
    uv = me.uv_layers.new()
    for q in me.polygons:
        i = q.index
        for li, (u_, v_) in zip(q.loop_indices, ((0, i), (1, i), (1, i + 1), (0, i + 1))):
            uv.data[li].uv = (u_, 1 - v_ / N)
        q.use_smooth = True
    me.materials.append(face)
    dark = mat("case", (0.016, 0.014, 0.012, 1), 0.3, metal=0.7)

    def value(t):
        return a + (b - a) * out((t - t0) / dur, 2.2)

    for k in range(n):  # k = 0: the units
        o = obj(me, f"drum{k}", ((n - 1) / 2 * 0.46 - k * 0.46, 0, 0.62))

        def fn(t, k=k):
            v = value(t) / 10 ** k
            v = math.floor(v) + max(0.0, (v % 1) - (0.9 if k else 0)) * (10 if k else 1)
            return dict(rotation_euler=(2 * math.pi * (v + 0.5) / 10 - math.pi, 0, 0))  # digit v faces the camera (-Y)
        bake(o, frames, fn)
    wide = n * 0.46 + 0.5
    for z, h in ((0.62 + 0.36, 0.34), (0.62 - 0.36, 0.34)):
        obj(slab(wide, h, 0.10, 0.03, dark, dark, bev=0.012), "bar", (0, -0.50, z), rad(90, 0, 0))
    for k in range(n + 1):
        obj(slab(0.055 if 0 < k < n else 0.25, 0.5, 0.08, 0.01, dark, dark, bev=0.008), "post", ((k - n / 2) * 0.46 * (1 if 0 < k < n else 1.06), -0.50, 0.62), rad(90, 0, 0))
    return [{"at": t0 + dur, "amp": 0.02}], [{"at": 0, "from": (0.6, -far(wide) - 0.5, 1.0), "to": (0, 0, 0.62), "f": 0.3, "focus": (0, -0.5, 0.62)}, {"at": s["dur"], "from": (0, -far(wide * 0.9) - 0.5, 0.8), "to": (0, 0, 0.62), "f": 0.3, "focus": (0, -0.5, 0.62), "ease": "out"}]


def set_chips(s, frames):
    table(s.get("table", "felt"))
    lamp((0, 0, 0.1), power=70, rim=45)
    hits = []
    for i, c in enumerate(s["chips"]):
        col = c.get("color", ["#14120F", RED, "#1E3A6E", "#1C5A36"][i % 4])
        im = Image.new("RGB", (900, 900), col)
        d = ImageDraw.Draw(im)
        for k in range(8):
            d.pieslice([0, 0, 900, 900], k * 45 - 8, k * 45 + 8, fill="#EEE6D4")
        d.ellipse([120, 120, 780, 780], fill=col, outline="#EEE6D4", width=10)
        d.ellipse([165, 165, 735, 735], fill="#EEE6D4")
        f = fit("anton.ttf", c["word"], 480, 190)
        d.text((450, 450), c["word"], font=f, fill=c.get("ink", "#17130F"), anchor="mm")
        p = TEX / f"chip_{i}.png"
        im.save(p)
        r, h = 0.40, 0.075
        me = lathe([(0, 0), (r - 0.012, 0), (r, 0.012), (r, h - 0.012), (r - 0.012, h), (0, h)], mat("clay", lin(col), 0.45, coat=0.3), 64)
        e = obj(me, f"chip{i}")
        obj(slab(2 * r - 0.03, 2 * r - 0.03, 0.002, r - 0.02, mat("top", rough=0.4, coat=0.3, image=p), mat("rim", lin(col), 0.45), bev=0.0005), "face", (0, 0, h + 0.0004), parent=e)
        m2 = mat("spot", (0.82, 0.76, 0.64, 1), 0.45)
        for k in range(8):
            an = math.radians(k * 45)
            obj(slab(0.11, h * 0.96, 0.008, 0.004, m2, m2, bev=0.001), "spot", (r * math.cos(an), r * math.sin(an), h / 2), (math.pi / 2, 0, an + math.pi / 2), e)
        t0 = c.get("at", -1)
        x, y = 0.02 * math.sin(i * 7), 0.02 * math.cos(i * 5)

        def fn(t, t0=t0, i=i, x=x, y=y, h=h):
            u = min(1, max(0, (t - t0 + 0.16) / 0.16))
            z = i * h + 1.7 * (1 - u * u)
            if t > t0:
                z += 0.05 * abs(math.sin((t - t0) * 24)) * math.exp(-(t - t0) * 14)
            return dict(location=Vector((x + 0.5 * (1 - u), y - 0.3 * (1 - u), z)), rotation_euler=(0.5 * (1 - u), 0.3 * (1 - u), 0.22 * math.sin(i * 2.4) + 2 * (1 - u)))
        bake(e, frames, fn)
        hits.append({"at": t0, "amp": 0.02})
    return hits, [{"at": 0, "from": (0.3, -far(1.2) * 0.9, far(1.2) * 0.4), "to": (0, 0, 0.1)}, {"at": s["dur"], "from": (-0.2, -far(1.0) * 0.8, far(1.0) * 0.6), "to": (0, 0, 0.16), "ease": "out"}]


SETS = {"cards": set_cards, "dominoes": set_dominoes, "letters": set_letters, "sheet": set_sheet, "board": set_board, "counter": set_counter, "chips": set_chips}


def main():
    global TEX, FPS, ASPECT
    job = json.loads(Path(sys.argv[-1]).read_text())
    FPS = job["fps"]
    ASPECT = job["res"][0] / job["res"][1]
    TEX = Path(job["tex"])
    TEX.mkdir(parents=True, exist_ok=True)
    frames = job["frames"]
    todo = [f for f in frames if not (Path(job["out"]) / f"{f:04d}.jpg").exists()]
    if not todo:
        return
    s = job["scene"]
    sc = reset(job)
    linear()
    hits, cam = SETS[s["set"]](s, frames)
    camera(s.get("camera") or cam, frames, float(s.get("lens", 50)), float(s.get("f", 0.30)), hits=hits if s.get("shake", True) else ())
    sc.frame_start, sc.frame_end = min(frames), max(frames)
    for f in todo:
        t = time.time()
        sc.frame_set(f)
        tmp = Path(job["out"]) / f"_{f:04d}.jpg"
        sc.render.filepath = str(tmp)
        bpy.ops.render.render(write_still=True)
        tmp.rename(Path(job["out"]) / f"{f:04d}.jpg")
        print("FRAME", f, round(time.time() - t, 2), flush=True)


if __name__ == "__main__":
    main()

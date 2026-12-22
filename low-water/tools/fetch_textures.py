#!/usr/bin/env python3
"""Download CC0 PBR surfaces from Poly Haven and pack them for the web.

For every surface two WebP files are written:
  <key>_a.webp  RGB albedo (sRGB) with a little baked AO, A = height
  <key>_n.webp  R,G = tangent-space normal XY (OpenGL convention), B = roughness
and the mean linear albedo goes to materials.json (used by the light baker).
"""
import io, json, os, sys, urllib.request, concurrent.futures as cf
from PIL import Image
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "tex")
CACHE = os.environ.get("TEX_CACHE", "/tmp/tex_cache")
UA = {"User-Agent": "asset-fetch"}

# key: (polyhaven id, output size, recolour)
MATS = {
    "paint":        ("peeling_painted_wall", 2048, "neutral_paint"),
    "plaster_dmg":  ("damaged_plaster", 2048, None),
    "plaster_moss": ("worn_mossy_plasterwall", 1024, None),
    "plaster_blue": ("blue_plaster_weathered", 1024, None),
    "render_old":   ("rough_plasterbrick_05", 1024, None),
    "brick":        ("factory_brick", 2048, None),
    "brick_old":    ("red_brick_plaster_patch_02", 1024, None),
    "concrete":     ("concrete_layers_02", 1024, None),
    "conc_floor":   ("concrete_floor_damaged_01", 2048, None),
    "conc_crack":   ("cracked_concrete_02", 1024, None),
    "rubble":       ("rubble", 1024, None),
    "debris":       ("concrete_debris", 1024, None),
    "rust":         ("rust_coarse_01", 1024, None),
    "rust_paint":   ("rusty_metal_02", 1024, None),
    "green_metal":  ("green_metal_rust", 1024, None),
    "painted_metal":("rusty_painted_metal", 512, None),
    "planks":       ("weathered_planks", 1024, None),
    "wood_peel":    ("wood_peeling_paint_weathered", 1024, None),
    "leaves":       ("forest_leaves_03", 1024, None),
    "asphalt":      ("worn_asphalt", 1024, None),
    "lawn":         ("leafy_grass", 1024, None),
    "mud":          ("brown_mud_leaves_01", 1024, None),
    "moss":         ("concrete_moss", 1024, None),
    "fabric":       ("dirty_carpet", 512, None),
}

def raw(url):
    os.makedirs(CACHE, exist_ok=True)
    fn = os.path.join(CACHE, url.split("/")[-1])
    if not os.path.exists(fn):
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180).read()
        open(fn, "wb").write(data)
    return Image.open(fn)

def js(url): return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60))
def to_lin(c): c = c / 255.0; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def to_srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055) * 255

def neutral_paint(rgb):
    """turn the red paint film into neutral off-white, keep the bare plaster under it"""
    lin = to_lin(rgb.astype(np.float64)); L = lin @ np.array([0.2126, 0.7152, 0.0722])
    red = lin[..., 0] / np.maximum(lin.mean(-1), 1e-4)
    m = np.clip((red - 1.18) / 0.22, 0, 1)[..., None]
    med = np.median(L[red > 1.35])
    paint = (0.62 * (L / med) ** 1.15)[..., None] * np.array([1.0, 0.985, 0.94])
    return to_srgb(np.clip(paint * m + lin * 1.05 * (1 - m), 0, 0.95)).astype(np.uint8)

def one(key):
    pid, size, rec = MATS[key]
    f = js("https://api.polyhaven.com/files/" + pid)
    res = "2k" if size > 1024 else "1k"
    def im(name, mode):
        n = next(k for k in (name if isinstance(name, tuple) else (name,)) if k in f)
        x = raw(f[n][res]["jpg" if "jpg" in f[n][res] else "png"]["url"])
        if x.mode.startswith("I"): x = Image.fromarray((np.asarray(x).astype(np.float64) / 257).astype(np.uint8))
        return np.asarray(x.convert(mode).resize((size, size), Image.LANCZOS)).copy()
    diff, nor, rough = im("Diffuse", "RGB"), im("nor_gl", "RGB"), im("Rough", "L")
    h = im(("Displacement", "displacement"), "L").astype(np.float64)
    ao = im("AO", "L").astype(np.float64) / 255 if "AO" in f else np.ones((size, size))
    if rec == "neutral_paint": diff = neutral_paint(diff)
    diff = np.clip(diff * (0.55 + 0.45 * ao)[..., None] ** (1 / 2.2), 0, 255).astype(np.uint8)
    lo, hi = np.percentile(h, 0.5), np.percentile(h, 99.5)
    h = np.clip((h - lo) / max(hi - lo, 1), 0, 1)
    a = np.dstack([diff, (40 + h * 215).astype(np.uint8)])
    Image.fromarray(a, "RGBA").save(os.path.join(OUT, key + "_a.webp"), quality=84, alpha_quality=70, method=5, exact=True)
    nor[..., 2] = rough
    Image.fromarray(nor).save(os.path.join(OUT, key + "_n.webp"), quality=86, method=5)
    lin = to_lin(diff.astype(np.float64)).reshape(-1, 3).mean(0)
    info = js("https://api.polyhaven.com/info/" + pid)
    return key, {"source": "https://polyhaven.com/a/" + pid, "license": "CC0", "authors": list(info.get("authors", {}).keys()),
                 "size_m": [round(x / 1000, 2) for x in info.get("dimensions", [0, 0])], "albedo": [round(float(x), 4) for x in lin], "rough": round(float(rough.mean() / 255), 3)}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    keys = sys.argv[1:] or list(MATS)
    fn = os.path.join(OUT, "materials.json")
    meta = json.load(open(fn)) if os.path.exists(fn) and sys.argv[1:] else {}
    with cf.ProcessPoolExecutor(4) as ex:
        for k, m in ex.map(one, keys): meta[k] = m; print(k, m["albedo"], m["size_m"], m["rough"])
    json.dump(meta, open(fn, "w"), indent=1)

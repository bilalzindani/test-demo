#!/usr/bin/env python3
"""Download CC0 PBR textures from Poly Haven and pack them for the web.

For every material we ship two JPEGs:
  <key>_a.jpg  albedo (sRGB)
  <key>_n.jpg  R,G = tangent-space normal XY (OpenGL convention), B = roughness
and record the mean linear albedo in materials.json (used by the GI baker).
"""
import io, json, os, sys, urllib.request
from PIL import Image
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "tex")
CACHE = os.environ.get("TEX_CACHE", "/tmp/afterlight_tex_cache")

# key: (polyhaven id, download res, output size)
MATS = {
    "plaster":      ("worn_plaster_wall", "2k", 1024),
    "plaster_y":    ("rough_plaster_broken", "1k", 1024),
    "plaster_dmg":  ("damaged_plaster", "1k", 1024),
    "plaster_peel": ("peeling_painted_wall", "1k", 1024),
    "plaster_moss": ("worn_mossy_plasterwall", "1k", 1024),
    "plaster_blue": ("blue_plaster_weathered", "1k", 1024),
    "concrete":     ("dirty_concrete", "2k", 1024),
    "conc_floor":   ("concrete_floor_worn_001", "1k", 1024),
    "rubble":       ("rubble", "1k", 1024),
    "debris":       ("concrete_debris", "1k", 1024),
    "rust":         ("rust_coarse_01", "1k", 1024),
    "rust_paint":   ("rusty_metal_02", "1k", 1024),
    "green_metal":  ("green_metal_rust", "1k", 1024),
    "planks":       ("weathered_planks", "1k", 1024),
    "wood_peel":    ("wood_peeling_paint_weathered", "1k", 1024),
    "brick":        ("brick_wall_005", "1k", 1024),
    "grass":        ("leafy_grass", "1k", 1024),
    "leaves":       ("forest_leaves_02", "1k", 1024),
    "asphalt":      ("road_damaged", "1k", 1024),
    "bark":         ("bark_brown_01", "1k", 512),
    "fabric":       ("dirty_carpet", "1k", 512),
    "mud":          ("brown_mud_leaves_01", "1k", 1024),
    "painted_metal":("rusty_painted_metal", "1k", 512),
}

def get(url):
    os.makedirs(CACHE, exist_ok=True)
    fn = os.path.join(CACHE, url.split("/")[-1])
    if not os.path.exists(fn):
        req = urllib.request.Request(url, headers={"User-Agent": "afterlight-asset-fetch"})
        data = urllib.request.urlopen(req, timeout=120).read()
        open(fn, "wb").write(data)
    return Image.open(fn)

def files(pid):
    req = urllib.request.Request("https://api.polyhaven.com/files/" + pid, headers={"User-Agent": "afterlight-asset-fetch"})
    return json.load(urllib.request.urlopen(req, timeout=60))

def srgb_to_lin(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def main(keys):
    os.makedirs(OUT, exist_ok=True)
    meta_fn = os.path.join(OUT, "materials.json")
    meta = json.load(open(meta_fn)) if os.path.exists(meta_fn) else {}
    for key in keys:
        pid, res, size = MATS[key]
        f = files(pid)
        diff = get(f["Diffuse"][res]["jpg"]["url"]).convert("RGB").resize((size, size), Image.LANCZOS)
        nor = get(f["nor_gl"][res]["jpg"]["url"]).convert("RGB").resize((size, size), Image.LANCZOS)
        rough = get(f["Rough"][res]["jpg"]["url"]).convert("L").resize((size, size), Image.LANCZOS)
        diff.save(os.path.join(OUT, key + "_a.jpg"), quality=86, optimize=True, progressive=True)
        n = np.asarray(nor).copy()
        n[..., 2] = np.asarray(rough)
        Image.fromarray(n).save(os.path.join(OUT, key + "_n.jpg"), quality=90, optimize=True)
        lin = srgb_to_lin(np.asarray(diff).astype(np.float64)).reshape(-1, 3).mean(0)
        info = json.load(urllib.request.urlopen(urllib.request.Request("https://api.polyhaven.com/info/" + pid, headers={"User-Agent": "afterlight-asset-fetch"}), timeout=60))
        meta[key] = {
            "source": "https://polyhaven.com/a/" + pid,
            "license": "CC0",
            "authors": list(info.get("authors", {}).keys()),
            "size_cm": info.get("dimensions"),
            "albedo": [round(x, 4) for x in lin.tolist()],
            "rough": round(float(np.asarray(rough).mean() / 255.0), 3),
        }
        print(key, pid, meta[key]["albedo"], meta[key]["rough"], flush=True)
        json.dump(meta, open(meta_fn, "w"), indent=1)

if __name__ == "__main__":
    main(sys.argv[1:] or list(MATS))

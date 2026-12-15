#!/usr/bin/env python3
"""Pixel masks for the daylife devices: which pixels of a source frame are sky, a person, a building, a car...

    python3 tools/masks.py <slug>             compute the masks the planned timeline needs (plan.py runs this too)
    python3 tools/masks.py --test <image>...  label images and save a coloured preview next to each

What uses them (see README.md, "Picture devices"):
    text "on": ["sky"]        the words show only on those classes: the railing and the walkers pass in front
    text "behind": ["person"] the words hide behind those classes
    fx pop                    one object (a building, a window, a person) fills white for a few frames on a beat
    fx silhouette             the next shot's person, white, over the end of this shot: a match cut you see coming

Model: openmmlab/upernet-convnext-tiny (MIT; ADE20K, 150 classes), on the CPU, about 1–2 s a frame. Masks are
label maps cached per clip and source time (MASK_FPS a second of source) in projects/<slug>/build/masks/, so the
draft and the final share them and a re-plan computes only what changed.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import zlib
from pathlib import Path

import cv2
import numpy as np

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
MODEL = "openmmlab/upernet-convnext-tiny"
MASK_FPS = 12  # masks a second of source: a mask lags a moving edge by 40 ms at most
MASK_PX = 448  # the short side the model sees; the long side is capped at twice that

# groups of ADE20K classes, by the names in the model's id2label ("building, edifice" matches "building")
GROUPS = {
    "sky": ["sky"],
    "person": ["person"],
    "building": ["building", "house", "skyscraper", "tower"],
    "tower": ["tower", "skyscraper"],
    "car": ["car", "truck", "bus", "van", "minibike", "bicycle"],
    "tree": ["tree", "palm", "plant"],
    "water": ["water", "sea", "river", "lake"],
    "ground": ["road", "sidewalk", "floor", "earth", "ground", "grass", "field", "path", "sand"],
    "railing": ["railing", "fence", "bannister"],
    "bridge": ["bridge"],
}


def _labels_cfg() -> dict[int, str]:
    from transformers import AutoConfig

    return {int(k): v for k, v in AutoConfig.from_pretrained(MODEL).id2label.items()}


_ID2LABEL: dict[int, str] | None = None


def class_ids(names: list[str] | str) -> list[int]:
    """ADE20K ids for group names or raw class names."""
    global _ID2LABEL
    if _ID2LABEL is None:
        _ID2LABEL = _labels_cfg()
    names = [names] if isinstance(names, str) else names
    want = [w for n in names for w in GROUPS.get(n, [n])]
    return sorted({i for i, lab in _ID2LABEL.items() if any(lab.split(",")[0].strip() == w or lab.startswith(w + ",") for w in want)})


class Segmenter:
    def __init__(self):
        import torch
        from transformers import AutoImageProcessor, UperNetForSemanticSegmentation

        torch.set_num_threads(max(1, os.cpu_count() or 1))
        self.torch = torch
        self.proc = AutoImageProcessor.from_pretrained(MODEL)
        self.model = UperNetForSemanticSegmentation.from_pretrained(MODEL).eval()

    def __call__(self, rgb: np.ndarray) -> np.ndarray:
        """uint8 label map at the image's size."""
        from PIL import Image

        h, w = rgb.shape[:2]
        with self.torch.no_grad():
            out = self.model(**self.proc(images=Image.fromarray(rgb), return_tensors="pt", do_resize=False))
        return self.proc.post_process_semantic_segmentation(out, target_sizes=[(h, w)])[0].numpy().astype(np.uint8)


_DIMS: dict[str, tuple[int, int]] = {}


def dims(path: str) -> tuple[int, int]:
    """The clip's (width, height)."""
    if path not in _DIMS:
        pr = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                                        "-of", "json", path], capture_output=True, text=True).stdout)["streams"][0]
        _DIMS[path] = (pr["width"], pr["height"])
    return _DIMS[path]


def grab(path: str, t: float) -> np.ndarray:
    """One source frame at time t, scaled for the model (sides rounded to 32 px, so the aspect is near, not exact)."""
    w, h = dims(path)
    k = min(MASK_PX / min(w, h), 2 * MASK_PX / max(w, h))
    sw, sh = max(32, int(w * k) // 32 * 32), max(32, int(h * k) // 32 * 32)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", path, "-frames:v", "1", "-vf", f"scale={sw}:{sh}",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    if len(raw) < sw * sh * 3:
        return np.zeros((sh, sw, 3), np.uint8)
    return np.frombuffer(raw[: sw * sh * 3], np.uint8).reshape(sh, sw, 3)


def qtime(src_t: float) -> float:
    return round(src_t * MASK_FPS) / MASK_FPS


class Masks:
    """Label maps from the cache, computed on a miss."""

    def __init__(self, build: Path):
        self.dir = build / "masks"
        self.seg: Segmenter | None = None
        self.mem: dict[str, np.ndarray] = {}

    def file(self, path: str, src_t: float) -> Path:
        return self.dir / f"{zlib.crc32(str(path).encode()):08x}" / f"{int(round(qtime(src_t) * 1000)):09d}.png"

    def has(self, path: str, src_t: float) -> bool:
        return self.file(path, src_t).exists()

    def labels(self, path: str, src_t: float) -> np.ndarray:
        f = self.file(path, src_t)
        key = str(f)
        if key in self.mem:
            return self.mem[key]
        near = [self.file(path, src_t + d / MASK_FPS) for d in (-1, 1)]
        if not f.exists() and any(n.exists() for n in near):  # a frame off (a transition's handle): the neighbour will do
            f = next(n for n in near if n.exists())
        if f.exists():
            lab = cv2.imread(str(f), cv2.IMREAD_UNCHANGED)
        else:
            if self.seg is None:
                self.seg = Segmenter()
            lab = self.seg(grab(path, qtime(src_t)))
            f.parent.mkdir(parents=True, exist_ok=True)
            cv2.imwrite(str(f), lab)
        if len(self.mem) > 64:
            self.mem.pop(next(iter(self.mem)))
        self.mem[key] = lab
        return lab


# ---------------------------------------------------------------- what a timeline needs

def needs_masks(tl: dict) -> bool:
    return any(c.get("on") or c.get("behind") for c in tl["text"]) or any(f["kind"] in ("pop", "silhouette", "mono", "ghost") for f in tl["fx"])


def wanted(tl: dict) -> list[tuple[str, float]]:
    """(clip path, source time) of every mask the render will ask for."""
    sys.path.insert(0, str(TOOLS))
    from render import src_times  # noqa: E402

    fps = tl["fps"]
    shots = [s for s in tl["shots"] if s["kind"] == "clip"]
    spans: list[tuple[float, float]] = []
    for c in tl["text"]:
        if c.get("on") or c.get("behind"):
            spans.append((c["start"], c["end"]))
    for f in tl["fx"]:
        if f["kind"] in ("pop", "mono", "ghost"):
            spans.append((f["at"], f["at"] + f["dur"]))
    out: set[tuple[str, float]] = set()
    for sh in shots:
        st, a = src_times(sh, fps)
        for t0, t1 in spans:
            lo, hi = max(t0, sh["start"]), min(t1, sh["end"])
            if hi <= lo:
                continue
            for t in np.arange(lo, hi, 1 / fps):
                k = min(max(int(round((t - a) * fps)), 0), len(st) - 1)
                out.add((sh["path"], qtime(float(st[k]))))
    for f in tl["fx"]:
        if f["kind"] == "silhouette":
            nxt = next((s for s in tl["shots"] if abs(s["start"] - (f["at"] + f["dur"])) < 1e-3 and s["kind"] == "clip"), None)
            if nxt:
                st, a = src_times(nxt, fps)
                out.add((nxt["path"], qtime(float(st[0]))))
    return sorted(out)


def prepare(tl: dict, build: Path) -> int:
    """Compute the masks the timeline needs that are not cached yet. Returns how many were computed."""
    if not needs_masks(tl):
        return 0
    m = Masks(build)
    todo = [(p, t) for p, t in wanted(tl) if not m.has(p, t)]
    if not todo:
        return 0
    t0 = time.time()
    for k, (p, t) in enumerate(todo):
        m.labels(p, t)
        el = time.time() - t0
        print(f"\rmasks: {k + 1}/{len(todo)}  ({el / (k + 1):.1f} s each, {el / (k + 1) * (len(todo) - k - 1):.0f} s to go)  ",
              end="", flush=True)
    print(flush=True)
    return len(todo)


# ---------------------------------------------------------------- picking an object

def components(mask: np.ndarray, min_area: float = 0.002, max_area: float = 0.6) -> list[np.ndarray]:
    """The mask's connected regions between min_area and max_area of the frame, left to right."""
    n, lab, stats, cent = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    tot = mask.shape[0] * mask.shape[1]
    keep = [i for i in range(1, n) if min_area * tot <= stats[i, cv2.CC_STAT_AREA] <= max_area * tot]
    keep.sort(key=lambda i: (cent[i][0], cent[i][1]))
    return [lab == i for i in keep]


def windows(img: np.ndarray, building: np.ndarray, work_h: int = 540) -> list[np.ndarray]:
    """Windows in a facade, top row first, left to right: closed rectangular outlines (edges) on the building that
    line up with at least one other of their size, in a row or a column (or, when fewer than three do, every
    rectangle on the building). A pane inside a window is dropped.
    Found at a fixed working height, so the draft and the final pick the same windows."""
    H0, W0 = img.shape[:2]
    k = work_h / H0
    small = cv2.resize(img, (int(W0 * k), work_h), interpolation=cv2.INTER_AREA)
    building = cv2.resize(building.astype(np.uint8), (small.shape[1], work_h), interpolation=cv2.INTER_NEAREST).astype(bool)
    g = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    H, W = g.shape
    tot = H * W
    e = cv2.dilate(cv2.Canny(cv2.GaussianBlur(g, (5, 5), 0), 40, 120), np.ones((3, 3), np.uint8))
    cs, _ = cv2.findContours(e, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    cands = []
    for cnt in cs:
        a = cv2.contourArea(cnt)
        if not (0.0015 * tot <= a <= 0.03 * tot):
            continue
        x, y, w, h = cv2.boundingRect(cnt)
        if a < 0.7 * w * h or not (0.3 <= w / h <= 2.5):
            continue
        m = np.zeros((H, W), np.uint8)
        cv2.drawContours(m, [cnt], -1, 1, -1)
        m = m.astype(bool)
        if building[m].mean() >= 0.5:
            cands.append((x, y, w, h, m))
    cands.sort(key=lambda z: -z[2] * z[3])
    keep: list[tuple] = []
    for x, y, w, h, m in cands:  # largest first: a box inside one already kept is a pane of that window
        if any(x >= k[0] - 0.1 * k[2] and y >= k[1] - 0.1 * k[3] and x + w <= k[0] + 1.1 * k[2] and y + h <= k[1] + 1.1 * k[3]
               for k in keep):
            continue
        keep.append((x, y, w, h, m))
    out, loose = [], []
    for i, (x, y, w, h, m) in enumerate(keep):
        cx, cy = x + w / 2, y + h / 2
        loose.append((round(cy / (0.08 * H)), cx, m))
        if any(i != j and 0.6 < w2 / w < 1.65 and 0.6 < h2 / h < 1.65 and (abs(y2 + h2 / 2 - cy) < 0.35 * h or abs(x2 + w2 / 2 - cx) < 0.35 * w)
               for j, (x2, y2, w2, h2, _) in enumerate(keep)):
            out.append((round(cy / (0.08 * H)), cx, m))
    if len(out) < 3:  # too few in a grid (a moving camera, a busy street): take every rectangle on the building
        out = loose
    out.sort(key=lambda z: (z[0], z[1]))
    return [cv2.resize(m.astype(np.uint8), (W0, H0), interpolation=cv2.INTER_NEAREST).astype(bool) for _, _, m in out]


def peaks(mask: np.ndarray, min_prom: float = 0.05) -> list[tuple[int, np.ndarray]]:
    """A skyline split into the towers, domes and roofs that stick up from it, left to right: [(top row, mask)].
    For when the buildings touch and form one region, as a city skyline does."""
    from scipy.signal import find_peaks

    H, W = mask.shape
    top = np.where(mask.any(0), mask.argmax(0), H).astype(np.float32)
    k = max(3, W // 120) | 1
    top_s = np.convolve(np.pad(top, k // 2, mode="edge"), np.ones(k) / k, mode="valid")
    idx, pr = find_peaks(-top_s, prominence=min_prom * H, distance=max(3, W // 30))
    if not len(idx):
        return []
    big = pr["prominences"] >= 0.3 * pr["prominences"].max()  # the towers and domes, not every chimney
    out = []
    for i, p in enumerate(idx):
        if not big[i]:
            continue
        ref = min(top_s[pr["left_bases"][i]], top_s[pr["right_bases"][i]])  # the higher of the two valleys beside it
        above = top_s < (top_s[p] + ref) / 2  # the part of the skyline at least half as tall as this peak
        lo = p
        while lo > 0 and above[lo - 1]:
            lo -= 1
        hi = p
        while hi < W - 1 and above[hi + 1]:
            hi += 1
        if hi - lo < 0.035 * W:  # a mast or a crane, not a building
            continue
        m = np.zeros_like(mask)
        rows = int(min(H, ref))  # the part that stands above its neighbours
        m[:rows, lo:hi + 1] = mask[:rows, lo:hi + 1]
        if m.sum() > 0.001 * H * W:
            out.append((int(top_s[p]), m))
    return out


def pick(lab_out: np.ndarray, img: np.ndarray, target: str, index: int | None) -> np.ndarray | None:
    """The region to light up: the index-th object of the class left to right (or the largest), a window, or for
    buildings that touch, the index-th tower of the skyline (the tallest for "tower")."""
    if target == "window":
        bld = np.isin(lab_out, class_ids("building"))
        ws = windows(img, bld)
        return ws[index % len(ws)] if ws else None
    m = np.isin(lab_out, class_ids(target))
    if target in ("building", "tower"):
        if target == "tower" and m.sum() < 0.005 * m.size:
            m = np.isin(lab_out, class_ids("building"))
        comps = components(m)
        if target == "tower" and comps:  # a building that stands alone in the frame is the tower
            big = max(comps, key=lambda c: int(c.sum()))
            cols = np.flatnonzero(big.any(0))
            if cols[-1] - cols[0] < 0.7 * m.shape[1]:
                return big
        if len(comps) <= 1 or target == "tower":
            ps = peaks(m)
            if ps:
                if index is None:
                    return min(ps, key=lambda z: z[0])[1]
                if len(ps) >= 2 or target == "tower":
                    return ps[index % len(ps)][1]
    if target in ("person",) and index is None:
        return m if m.any() else None
    comps = components(m)
    if not comps:
        return None
    if index is None:
        return max(comps, key=lambda c: int(c.sum()))
    return comps[index % len(comps)]


# ---------------------------------------------------------------- cli

def preview(paths: list[str]):
    seg = Segmenter()
    names = _labels_cfg()
    pal = np.random.default_rng(1).integers(0, 255, (256, 3)).astype(np.uint8)
    for p in paths:
        img = cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2RGB)
        k = min(MASK_PX / min(img.shape[:2]), 2 * MASK_PX / max(img.shape[:2]))
        small = cv2.resize(img, (int(img.shape[1] * k) // 2 * 2, int(img.shape[0] * k) // 2 * 2), interpolation=cv2.INTER_AREA)
        t0 = time.time()
        lab = seg(small)
        ids, n = np.unique(lab, return_counts=True)
        top = sorted(zip(n, ids), reverse=True)[:8]
        print(p, f"{time.time() - t0:.1f} s:", ", ".join(f"{names[i].split(',')[0]} {c / lab.size:.0%}" for c, i in top))
        out = np.concatenate([small, pal[lab]], 1)
        cv2.imwrite(str(Path(p).with_name(Path(p).stem + "_labels.jpg")), cv2.cvtColor(out, cv2.COLOR_RGB2BGR))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug", nargs="?")
    ap.add_argument("--test", nargs="+")
    a = ap.parse_args()
    if a.test:
        preview(a.test)
        return
    proj = ROOT / "projects" / a.slug
    tl = json.loads((proj / "build" / "timeline.json").read_text())
    n = prepare(tl, proj / "build")
    print(f"{n} masks computed" if n else "masks: all cached (or none needed)")


if __name__ == "__main__":
    main()

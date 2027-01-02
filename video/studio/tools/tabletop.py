#!/usr/bin/env python3
"""The tabletop style's shots: real-looking things on a table, one for each line of the script, rendered in Blender.

A shot with "kind": "table" names a set (cards, dominoes, letters, sheet, board, counter, chips: tools/tabletop_scenes.py
builds them) and the words each thing happens on. The planner turns the words into seconds; this module renders the
sets with Cycles on the CPU, a few processes side by side, and keeps the frames in build/table/<set>-<hash>/. The same
set is never rendered twice; change one and only that one is rendered again. A stopped render goes on where it was.

    python3 tools/tabletop.py <slug> [--draft] [--only 2,3] [--stills "2:0.5,2:1.9"]     after `studio.py plan`

Blender comes as a Python module: `python3 -m venv ~/b3d/venv && ~/b3d/venv/bin/pip install bpy pillow numpy` (bpy has
builds for one Python version each; 5.3 wants 3.13). STUDIO_BPY names another Python that has it.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import cv2
import numpy as np

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
SCENES = TOOLS / "tabletop_scenes.py"
QUALITY = {"draft": {"short": 288, "spp": 5, "step": 2}, "final": {"short": 720, "spp": 8, "step": 1}}


def python() -> str:
    for p in (os.environ.get("STUDIO_BPY"), os.path.expanduser("~/b3d/venv/bin/python")):
        if p and Path(p).exists():
            return p
    sys.exit("table shots need Blender's Python module: see tools/tabletop.py (or set STUDIO_BPY)")


def source_of(kind: str) -> str:
    """The code that draws one set: its own function and everything the sets share."""
    parts = re.split(r"\n(?=def set_)", SCENES.read_text())
    tail = re.split(r"\n\n\n(?!def set_)", parts[-1], maxsplit=1)
    parts = parts[:-1] + tail
    return "".join(p for p in parts if not p.startswith("def set_") or p.startswith(f"def set_{kind}("))


class Job:
    """One table shot at one quality: where its frames are, and which are missing."""

    def __init__(self, sh: dict, tl: dict, build: Path, quality: str):
        q = QUALITY[quality]
        W, H = tl["size"]
        k = q["short"] / min(W, H)
        self.scene, self.fps, self.step, self.spp = sh["scene"], tl["fps"], q["step"], q["spp"]
        self.res = [int(W * k) // 2 * 2, int(H * k) // 2 * 2]
        self.n = math.ceil((sh["end"] - sh["start"]) * self.fps) + 6  # a little over the cut, for a dissolve or a whip
        files = sorted(set(re.findall(r'"(/[^"]+\.(?:png|jpe?g|webp))"', json.dumps(self.scene))))
        h = hashlib.sha1(json.dumps([self.scene, self.fps, self.res, self.spp, [Path(f).stat().st_mtime for f in files]], sort_keys=True).encode()
                         + source_of(self.scene["set"]).encode()).hexdigest()[:10]
        self.dir = build / "table" / f"{self.scene['set']}-{h}"

    def missing(self) -> list[int]:
        return [f for f in range(0, self.n, self.step) if not (self.dir / f"{f:04d}.jpg").exists()]

    def read(self, t: float, size: tuple[int, int]) -> np.ndarray:
        f = min(max(int(round(t * self.fps)), 0), self.n - 1) // self.step * self.step
        while f > 0 and not (self.dir / f"{f:04d}.jpg").exists():
            f -= self.step
        im = cv2.imread(str(self.dir / f"{f:04d}.jpg"))
        if im is None:
            return np.zeros((size[1], size[0], 3), np.uint8)
        im = cv2.cvtColor(im, cv2.COLOR_BGR2RGB)
        return im if im.shape[1::-1] == tuple(size) else cv2.resize(im, size, interpolation=cv2.INTER_LANCZOS4)


def run(jobs: list[tuple[Job, list[int]]], workers: int | None = None, chunk: int = 36) -> None:
    """Render the frames asked for: a few Blender processes, each with its own run of neighbouring frames."""
    todo = []
    for j, frames in jobs:
        j.dir.mkdir(parents=True, exist_ok=True)
        for i in range(0, len(frames), chunk):
            todo.append((j, frames[i:i + chunk], len(todo)))
    total = sum(len(f) for _, f, _ in todo)
    if not total:
        return
    cpus = os.cpu_count() or 2
    workers = workers or max(1, cpus // 2)
    exe, live, done, t0 = python(), [], 0, time.time()
    print(f"table: {total} frames to render at {todo[0][0].res[0]}×{todo[0][0].res[1]}, {workers} at a time", flush=True)
    while todo or live:
        while todo and len(live) < workers:
            j, frames, n = todo.pop(0)
            spec = j.dir / f"job{n}.json"
            spec.write_text(json.dumps({"scene": j.scene, "out": str(j.dir), "tex": str(j.dir / f"tex{n}"), "fps": j.fps, "frames": frames,
                                        "res": j.res, "spp": j.spp, "threads": max(1, cpus // workers)}))
            log = open(j.dir / f"job{n}.log", "w")
            live.append((subprocess.Popen([exe, str(SCENES), str(spec)], stdout=log, stderr=subprocess.STDOUT), j, frames, log))
        time.sleep(0.5)
        for it in list(live):
            p, j, frames, log = it
            if p.poll() is None:
                continue
            live.remove(it)
            log.close()
            if p.returncode:
                for q in live:
                    q[0].terminate()
                sys.exit(f"table: {j.scene['set']} failed\n" + Path(log.name).read_text()[-1500:])
            done += len(frames)
            el = time.time() - t0
            print(f"table: {done}/{total} frames, {el / 60:.1f} min, about {el / done * (total - done) / 60:.1f} min left", flush=True)


def prepare(tl: dict, build: Path, draft: bool, only: set[int] | None = None) -> dict[int, Job]:
    """Every table shot of the timeline, rendered: {shot index: Job}."""
    jobs = {s["i"]: Job(s, tl, build, "draft" if draft else "final") for s in tl["shots"] if s["kind"] == "table"}
    run([(j, j.missing()) for i, j in jobs.items() if only is None or i in only])
    return jobs


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--only", help="shot numbers, e.g. 2,3")
    ap.add_argument("--stills", help='single frames to look at: "shot:seconds,…" → render/<slug>/table.jpg')
    a = ap.parse_args()
    build = ROOT / "projects" / a.slug / "build"
    tl = json.loads((build / "timeline.json").read_text())
    if not a.stills:
        prepare(tl, build, a.draft, {int(x) for x in a.only.split(",")} if a.only else None)
        return
    by = {s["i"]: Job(s, tl, build, "draft" if a.draft else "final") for s in tl["shots"] if s["kind"] == "table"}
    want = [(int(x.split(":")[0]), float(x.split(":")[1])) for x in a.stills.split(",")]
    per: dict[int, list[int]] = {}
    for i, t in want:
        f = min(int(round(t * tl["fps"])) // by[i].step * by[i].step, by[i].n - 1)
        if not (by[i].dir / f"{f:04d}.jpg").exists():
            per.setdefault(i, []).append(f)
    run([(by[i], sorted(set(f))) for i, f in per.items()])
    w = 360
    cells = [cv2.putText(cv2.resize(cv2.cvtColor(by[i].read(t, tuple(by[i].res)), cv2.COLOR_RGB2BGR), (w, int(w * tl["size"][1] / tl["size"][0])), interpolation=cv2.INTER_AREA),
                         f"#{i} {t:g}s", (8, 24), 0, 0.6, (255, 255, 255), 2) for i, t in want]
    cols = min(6, len(cells))
    cells += [np.zeros_like(cells[0])] * (-len(cells) % cols)
    out = ROOT / "render" / a.slug / "table.jpg"
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), np.vstack([np.hstack(cells[i:i + cols]) for i in range(0, len(cells), cols)]), [cv2.IMWRITE_JPEG_QUALITY, 88])
    print(out.relative_to(ROOT))


if __name__ == "__main__":
    main()

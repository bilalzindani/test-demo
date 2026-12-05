#!/usr/bin/env python3
"""One film told in several looks: a preview of the styles on a real script and voice.

The film is cut into parts at scene cuts; each part is planned, scored and rendered in the next look, and the parts
are joined over the one continuous voice, with the look's name in a corner.

    python3 tools/montage.py <slug> [--looks aurora,keynote,swiss,hud,block,riso,editorial] [--at 7.5,15,21.5,…] [--draft]

Without --at, the parts are cut at the scene cuts closest to equal shares of the film. Writes
render/<slug>/looks/montage.mp4 (and each part, its timeline and its mix next to it). The project is planned again
in its own style at the end.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
CHROME = "/opt/pw-browsers/chromium"
FPS = 30
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def run(cmd: list) -> None:
    print("$", " ".join(str(c) for c in cmd[:6]), "…" if len(cmd) > 6 else "")
    subprocess.run([str(c) for c in cmd], check=True, cwd=ROOT, stdout=subprocess.DEVNULL)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--looks", default="aurora,keynote,swiss,hud,block,riso,editorial")
    ap.add_argument("--at", help="comma-separated cut times between the parts")
    ap.add_argument("--draft", action="store_true", help="half size")
    a = ap.parse_args()
    looks = a.looks.split(",")
    out = ROOT / "render" / a.slug / "looks"
    out.mkdir(parents=True, exist_ok=True)
    tl_path = ROOT / "projects" / a.slug / "build/timeline.json"

    run(["python3", "tools/plan.py", a.slug])
    tl = json.loads(tl_path.read_text())
    dur = float(tl["duration"])
    if a.at:
        cuts = [float(x) for x in a.at.split(",")]
    else:
        scene_cuts = sorted({b["in"] for b in tl["beats"] if b["scene"] != "same" and b["in"] > 0})
        cuts = []
        for k in range(1, len(looks)):
            want = dur * k / len(looks)
            c = min(scene_cuts, key=lambda x: abs(x - want))
            if c not in cuts and (not cuts or c > cuts[-1]):
                cuts.append(c)
    edges = [0.0] + cuts + [dur]
    looks = looks[: len(edges) - 1]

    parts, mixes = [], []
    for i, look in enumerate(looks):
        t0, t1 = edges[i], edges[i + 1]
        run(["python3", "tools/plan.py", a.slug, "--style", look])
        run(["python3", "tools/audio.py", a.slug])
        shutil.copy(tl_path, out / f"{look}.json")
        shutil.copy(ROOT / "public/projects" / a.slug / "mix.wav", out / f"{look}.wav")
        f0, f1 = round(t0 * FPS), round(t1 * FPS) - 1
        part = out / f"{i:02d}-{look}.mp4"
        cmd = ["npx", "remotion", "render", "Launch", part, f"--props={out / f'{look}.json'}", f"--browser-executable={CHROME}",
               f"--frames={f0}-{f1}", "--muted", "--crf=18"]
        if a.draft:
            cmd.append("--scale=0.5")
        run(cmd)
        parts.append((part, look, t0, t1))
        mixes.append((out / f"{look}.wav", t0, t1))

    # the soundtrack: each look's mix in its part, 15 ms crossfades at the joins (the voice is the same in all)
    ys = [sf.read(p, always_2d=True) for p, _, _ in mixes]
    sr = ys[0][1]
    n = min(len(y) for y, _ in ys)
    track = np.zeros((n, 2))
    x = round(0.015 * sr)
    for (y, _), (_, t0, t1) in zip(ys, mixes):
        i0, i1 = round(t0 * sr), min(n, round(t1 * sr))
        w = np.zeros(n)
        w[i0:i1] = 1
        if i0 > 0:
            w[i0 - x: i0 + x] = np.linspace(0, 1, 2 * x)
        if i1 < n:
            w[i1 - x: i1 + x] = np.linspace(1, 0, 2 * x)
        track += y[:n] * w[:, None]
    sf.write(out / "montage.wav", track.astype(np.float32), sr, subtype="PCM_16")

    lst = out / "parts.txt"
    lst.write_text("".join(f"file '{p.name}'\n" for p, *_ in parts))
    size = 22 if a.draft else 40
    labels = ",".join(
        f"drawtext=fontfile={FONT}:text='{lk}':x=w-tw-{size}:y={size}:fontsize={size}:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw={size // 3}"
        f":enable='between(t,{t0},{t1 - 0.001})'" for _, lk, t0, t1 in parts)
    final = out / "montage.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-i", str(out / "montage.wav"),
                    "-vf", labels, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", str(final)], check=True, cwd=out)
    run(["python3", "tools/plan.py", a.slug])  # back to the project's own style
    run(["python3", "tools/audio.py", a.slug])
    print("parts:", ", ".join(f"{lk} {t0:.2f}–{t1:.2f}" for _, lk, t0, t1 in parts))
    print("wrote", final)


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""One command for each step of a launch video. Run from the launch-kit folder.

    python3 tools/kit.py <slug> script            the voice script to send to ElevenLabs (vo/script.txt)
    python3 tools/kit.py <slug> estimate          no voice yet: plan from guessed word times (silent draft)
    python3 tools/kit.py <slug> align             find the script's words in projects/<slug>/vo/take.mp3
    python3 tools/kit.py <slug> plan [--style S]  timeline, cues and the cut voice track (--style: try another look)
    python3 tools/kit.py <slug> audio             music, sound effects, mix and master
    python3 tools/kit.py <slug> stills T1 T2 …    half-size stills at those seconds, tiled into render/<slug>/stills/stills.jpg
    python3 tools/kit.py <slug> draft             half-size render + contact sheets to review
    python3 tools/kit.py <slug> render            the final 1080p render
    python3 tools/kit.py <slug> sheet [video]     contact sheets (a frame every 0.5 s) of a render
    python3 tools/kit.py <slug> measure [video]   pacing and sync against the library's benchmarks
    python3 tools/kit.py <slug> all               align → plan → audio → draft (the take must exist)

Outputs go to render/<slug>/ (draft.mp4, <slug>.mp4, sheets). Nothing there is committed.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
CHROME = "/opt/pw-browsers/chromium"


def run(cmd: list[str], **kw) -> None:
    print("$", " ".join(str(c) for c in cmd), flush=True)
    subprocess.run([str(c) for c in cmd], check=True, cwd=ROOT, **kw)


def script(slug: str) -> str:
    """The whole script as one ElevenLabs prompt: a tone tag up front, the beats in order, a [beat] before
    'Until now.'-style lines, per-beat tone tags where the spec gives them."""
    spec = json.loads((ROOT / "projects" / slug / "spec.json").read_text())
    tone = (spec.get("voice") or {}).get("tone", "[confident]")
    out = [tone] if tone else []
    for b in spec["beats"]:
        style = b.get("style") or (b.get("data") or {}).get("style")
        if style == "until":
            out.append("[beat]")
        if b.get("tone"):
            out.append(b["tone"])
        out.append(b["line"].strip())
    text = re.sub(r"\s+", " ", " ".join(out)).strip()
    dst = ROOT / "projects" / slug / "vo" / "script.txt"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(text + "\n")
    return text


def render(slug: str, draft: bool) -> Path:
    out = ROOT / "render" / slug / ("draft.mp4" if draft else f"{slug}.mp4")
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["npx", "remotion", "render", "Launch", out, f"--props=projects/{slug}/build/timeline.json", f"--browser-executable={CHROME}", "--audio-bitrate=320k"]
    cmd += ["--scale=0.5", "--crf=23"] if draft else ["--crf=18"]
    run(cmd)
    return out


def sheet(slug: str, video: Path, step: float = 0.5, per: int = 24) -> list[Path]:
    """Pages of 6×4 frames, one every `step` seconds, each stamped with its time."""
    out = ROOT / "render" / slug
    for old in out.glob("sheet_*.jpg"):
        old.unlink()
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)], capture_output=True, text=True, check=True).stdout)
    pages = int(dur / step / per) + 1
    font = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    paths = []
    for pg in range(pages):
        t0 = pg * per * step
        dst = out / f"sheet_{pg + 1:02d}.jpg"
        vf = (f"fps=1/{step},scale=480:-2,drawtext=fontfile={font}:text='%{{pts\\:hms}}':x=8:y=8:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6,"
              f"tile=6x4:padding=4:color=black")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t0}", "-t", f"{per * step}", "-i", str(video), "-vf", vf, "-frames:v", "1", "-copyts", str(dst)], check=True)
        paths.append(dst)
    print("sheets:", *[p.relative_to(ROOT) for p in paths], sep="\n  ")
    return paths


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    slug, step = sys.argv[1], sys.argv[2]
    extra = sys.argv[3:]
    py = sys.executable
    if step == "script":
        print(script(slug))
        print(f"\n(saved to projects/{slug}/vo/script.txt — generate it as ONE take and save it as projects/{slug}/vo/take.mp3)")
    elif step == "estimate":
        run([py, TOOLS / "align.py", slug, "--estimate"])
        run([py, TOOLS / "plan.py", slug] + extra)
    elif step == "align":
        run([py, TOOLS / "align.py", slug])
    elif step == "plan":
        run([py, TOOLS / "plan.py", slug] + extra)
    elif step == "audio":
        run([py, TOOLS / "audio.py", slug])
    elif step == "stills":  # quick look at chosen seconds, one bundle: kit.py <slug> stills 3 9.5 14 …
        run(["node", TOOLS / "stills.mjs", f"projects/{slug}/build/timeline.json", f"render/{slug}/stills", *extra, "--sheet"])
    elif step == "draft":
        sheet(slug, render(slug, True))
    elif step == "render":
        render(slug, False)
    elif step == "sheet":
        sheet(slug, Path(extra[0]) if extra else ROOT / "render" / slug / "draft.mp4")
    elif step == "measure":
        run([py, TOOLS / "measure.py", slug] + extra)
    elif step == "all":
        for s in ("align", "plan", "audio"):
            run([py, TOOLS / f"{s}.py", slug])
        sheet(slug, render(slug, True))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()

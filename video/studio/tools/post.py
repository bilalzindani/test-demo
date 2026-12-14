#!/usr/bin/env python3
"""Get a render ready to post: pick cover frames and check them against the profile grid's crop.

    python3 tools/post.py <slug> [--draft] [--n 8]

A cover is what the profile grid and the share sheet show, so it is chosen like a thumbnail:

  candidates   one frame inside every shot (40% in, past the cut and any transition), and the middle of every
               text cue (a cover with the hook's words on it is the library's most common choice)
  score        sharpness (no motion blur, no transition), contrast, a face (OpenCV's frontal-face detector),
               words on screen (a face counts only where the installed OpenCV has its
               cascade detector; without it the score is sharpness, contrast and words); frames in a flash, a whip, a black or a dissolve are skipped
  the grid     Instagram shows a reel as a 3:4 crop on the profile grid (the middle of the frame), so each
               candidate is drawn with that crop marked: the subject and the words have to sit inside it

Writes render/<slug>/covers.jpg (the best candidates, scored and labelled, the grid crop marked) and
render/<slug>/cover_1.jpg … cover_3.jpg (full size, ready to upload as the cover).
Then fill in projects/<slug>/post.md: the caption, the hook variants to re-post, and which cover goes with which.
A library track under CC BY needs its credit line in the caption: post.py prints it and writes it into post.md.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT_B = str(ROOT / "assets" / "fonts" / "inter-tight-var.ttf")


def grab(video: Path, t: float, w: int, h: int) -> np.ndarray | None:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(video), "-frames:v", "1",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3) if len(raw) == w * h * 3 else None


def probe(video: Path) -> tuple[int, int]:
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "json", str(video)], capture_output=True, text=True).stdout
    s = json.loads(out)["streams"][0]
    return s["width"], s["height"]


def busy(tl: dict, t: float) -> bool:
    """Inside a transition or a flash, or on a black / colour card."""
    for tr in tl["transitions"]:
        if tr["kind"] != "cut" and abs(t - tr["at"]) < tr.get("dur", 0.2) / 2 + 0.05:
            return True
    for f in tl["fx"]:
        if f["kind"] in ("flash", "rgb") and f["at"] - 0.05 <= t <= f["at"] + f["dur"] + 0.05:
            return True
    sh = next((s for s in tl["shots"] if s["start"] <= t < s["end"]), None)
    if sh is None:
        return True
    titled = any(c["start"] <= t < c["end"] and c["kind"] in ("title", "serif", "slam") for c in tl["text"])
    return sh["kind"] != "clip" and not titled  # a title card on black can be the cover


def score(fr: np.ndarray, faces_det, has_words: bool) -> tuple[float, dict]:
    g = cv2.cvtColor(fr, cv2.COLOR_RGB2GRAY)
    small = cv2.resize(g, (g.shape[1] // 2, g.shape[0] // 2))
    sharp = float(cv2.Laplacian(small, cv2.CV_64F).var())
    contrast = float(small.std())
    faces = faces_det.detectMultiScale(small, 1.15, 5, minSize=(small.shape[1] // 10,) * 2) if faces_det is not None else []
    s = min(sharp / 400, 1.5) + min(contrast / 60, 1.2) + (0.8 if len(faces) else 0) + (0.6 if has_words else 0)
    if g.mean() < 25 and not has_words:
        s -= 1.0  # a near-black frame is not a cover
    return s, {"sharp": round(sharp), "contrast": round(contrast), "faces": len(faces), "words": has_words}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--n", type=int, default=8)
    a = ap.parse_args()
    tl = json.loads((ROOT / "projects" / a.slug / "build" / "timeline.json").read_text())
    video = ROOT / "render" / a.slug / (f"{a.slug}_draft.mp4" if a.draft else f"{a.slug}.mp4")
    if not video.exists():
        sys.exit(f"no render at {video}")
    W, H = probe(video)
    cand = []
    for s in tl["shots"]:
        if s["kind"] == "clip":
            cand.append((s["start"] + 0.4 * (s["end"] - s["start"]), None))
    for c in tl["text"]:
        cand.append(((c["start"] + c["end"]) / 2, c["words"]))
    cand = [(t, w) for t, w in cand if not busy(tl, t) and t < tl["duration"] - 0.05]
    try:
        det = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    except AttributeError:
        det = None
        print("(this OpenCV build has no face detector: covers are scored on sharpness, contrast and words)")
    scored = []
    for t, w in cand:
        on_screen = w or next((c["words"] for c in tl["text"] if c["start"] <= t < c["end"]), None)
        fr = grab(video, t, W, H)
        if fr is None:
            continue
        # words help a cover when they say something: a lone "THE" from a slammed line does not
        sc, why = score(fr, det, bool(on_screen) and len(str(on_screen).replace(" ", "")) >= 4)
        scored.append((sc, t, on_screen, why, fr))
    scored.sort(key=lambda x: -x[0])
    # no two covers from the same second
    picked = []
    for x in scored:
        if all(abs(x[1] - p[1]) > 1.0 for p in picked):
            picked.append(x)
        if len(picked) == a.n:
            break
    out = ROOT / "render" / a.slug
    tw = 270
    th = int(tw * H / W)
    cap = 58
    cols = min(4, len(picked)) or 1
    rows = (len(picked) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + 8) + 8, 46 + rows * (th + cap + 8)), (14, 14, 18))
    d = ImageDraw.Draw(sheet)
    try:
        f1, f2 = ImageFont.truetype(FONT_B, 20), ImageFont.truetype(FONT_B, 14)
    except OSError:
        f1 = f2 = ImageFont.load_default()
    d.text((10, 12), f"{a.slug} · cover candidates, best first · dashed box = the profile grid's crop", font=f1, fill=(235, 235, 235))
    for i, (sc, t, words, why, fr) in enumerate(picked):
        x = 8 + (i % cols) * (tw + 8)
        y = 46 + (i // cols) * (th + cap + 8)
        sheet.paste(Image.fromarray(fr).resize((tw, th)), (x, y))
        # the profile grid shows the middle 3:4 of the reel: top and bottom go on a 9:16, the sides on a 4:5 or wider
        if th / tw > 4 / 3:
            ch = int(tw * 4 / 3)
            segs = [((x, y + (th - ch) // 2), (x + tw, y + (th - ch) // 2)), ((x, y + (th + ch) // 2), (x + tw, y + (th + ch) // 2))]
        else:
            cw = int(th * 3 / 4)
            segs = [((x + (tw - cw) // 2, y), (x + (tw - cw) // 2, y + th)), ((x + (tw + cw) // 2, y), (x + (tw + cw) // 2, y + th))]
        for (x0, y0), (x1, y1) in segs:
            L = max(x1 - x0, y1 - y0)
            for k in range(0, L, 12):
                a_, b_ = k / L, min(k + 6, L) / L
                d.line([x0 + (x1 - x0) * a_, y0 + (y1 - y0) * a_, x0 + (x1 - x0) * b_, y0 + (y1 - y0) * b_], fill=(255, 210, 63), width=2)
        d.text((x + 2, y + th + 4), f"#{i + 1} · {t:.2f} s · score {sc:.2f}", font=f2, fill=(235, 235, 235))
        d.text((x + 2, y + th + 24), (f"“{words}” · " if words else "") + f"faces {why['faces']} · sharp {why['sharp']}",
               font=f2, fill=(170, 170, 180))
        if i < 3:
            Image.fromarray(fr).save(out / f"cover_{i + 1}.jpg", quality=92)
    sheet.save(out / "covers.jpg", quality=88)
    for i, (sc, t, words, why, _) in enumerate(picked):
        print(f"#{i + 1}  {t:6.2f} s  score {sc:.2f}  {('“' + words + '”') if words else '':28s} {why}")
    print(f"→ render/{a.slug}/covers.jpg and cover_1..3.jpg")
    music_credit(a.slug, tl)


def music_credit(slug: str, tl: dict) -> None:
    """A library track's credit (CC BY needs it in the caption) goes on post.md's credit line, if that is still empty."""
    m = tl.get("music") or {}
    if not m.get("track"):
        return
    if m.get("license") == "CC0-1.0":
        print(f"music: {m['title']} ({m['artist']}), public domain: no credit needed (naming it is still kind)")
        return
    line = f"Music: {m['credit']}"
    print(f"music credit for the caption (required by {m['license']}):\n  {line}")
    post = ROOT / "projects" / slug / "post.md"
    if post.exists():
        txt = post.read_text()
        if "3. Credit line:\n" in txt:
            post.write_text(txt.replace("3. Credit line:\n", f"3. Credit line: {line}\n", 1))
            print("  written into post.md")


if __name__ == "__main__":
    main()

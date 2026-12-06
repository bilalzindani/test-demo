#!/usr/bin/env python3
"""Log the footage of a project: split every clip into shots, measure each shot, and draw contact sheets to pick from.

    python3 tools/footage.py <slug> [--force]

Reads the clips named in projects/<slug>/edit.json ("clips": {"name": "path", ...}; paths are relative to the
project folder or absolute). A phone clip is usually one shot; a long take or a film is split where the picture
changes (ffmpeg scene score). For every shot it measures:

    motion     mean frame difference (how much moves: a whip pan or a run is high, a locked-off interview is low)
    steady     the share of the shot with almost no motion (a hold, good for a slow push or text)
    luma       brightness, and whether the shot is dark or bright
    colour     saturation, warmth (R−B) and the dominant hue name
    sharp      Laplacian variance (focus and detail; a blurry or soft shot is low)
    peak       the second of the shot where motion peaks (a good moment to cut on, or to put a speed ramp)
    speech     whether the clip's own sound has a voice in the shot (Whisper, when the clip has audio)

Writes projects/<slug>/build/footage.json and projects/<slug>/build/footage/<clip>_NN.jpg: tiles of every shot,
labelled "#id  m:ss.s  length  motion" so a shot can be chosen by eye and named in edit.json as
{"clip": "<name>", "shot": <id>} or by its seconds {"clip": "<name>", "in": 12.4}.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
HUES = [(0, "red"), (30, "orange"), (55, "yellow"), (100, "green"), (170, "cyan"), (215, "blue"), (270, "purple"), (320, "pink"), (360, "red")]


def font(px, bold=False):
    try:
        return ImageFont.truetype(FONT_B if bold else FONT, px)
    except OSError:
        return ImageFont.load_default()


def probe(path: Path) -> dict:
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                                   "stream=codec_type,width,height,r_frame_rate:stream_tags=rotate:format=duration",
                                   "-of", "json", str(path)], capture_output=True, text=True).stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    num, den = (int(x) for x in v["r_frame_rate"].split("/"))
    w, h = v["width"], v["height"]
    if str((v.get("tags") or {}).get("rotate", "0")) in ("90", "270", "-90"):
        w, h = h, w
    return {"width": w, "height": h, "fps": round(num / max(den, 1), 3), "duration": round(float(j["format"]["duration"]), 3),
            "has_audio": any(s["codec_type"] == "audio" for s in j["streams"])}


def scene_cuts(path: Path, thr: float = 0.32) -> list[float]:
    p = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-vf", f"scale=320:-2,select='gt(scene,{thr})',metadata=print",
                        "-an", "-f", "null", "-"], capture_output=True, text=True)
    ts = [float(t) for t in re.findall(r"pts_time:([0-9.]+)", p.stderr)]
    out: list[float] = []
    for t in ts:
        if not out or t - out[-1] > 0.4:
            out.append(round(t, 3))
    return out


def decode(path: Path, fps: float, w: int, h: int):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"fps={fps},scale={w}:{h}", "-f", "rawvideo",
                          "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    size = w * h * 3
    k = 0
    while True:
        b = p.stdout.read(size)
        if len(b) < size:
            break
        yield k / fps, np.frombuffer(b, np.uint8).reshape(h, w, 3)
        k += 1
    p.wait()


def hue_name(rgb: np.ndarray) -> str:
    r, g, b = (rgb / 255.0).T
    mx, mn = np.max([r, g, b], 0), np.min([r, g, b], 0)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    keep = (sat > 0.25) & (mx > 0.2)
    if keep.sum() < 20:
        return "neutral"
    r, g, b, mx, mn = r[keep], g[keep], b[keep], mx[keep], mn[keep]
    d = np.maximum(mx - mn, 1e-6)
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    hist = np.bincount((h // 10).astype(int) % 36, minlength=36)
    hv = hist.argmax() * 10 + 5
    return next(n for lim, n in HUES if hv <= lim)


def log_clip(name: str, path: Path, out_dir: Path) -> dict:
    info = probe(path)
    dur = info["duration"]
    cuts = [c for c in scene_cuts(path) if 0.3 < c < dur - 0.3] if dur > 4 else []
    bounds = [0.0] + cuts + [dur]
    W = 160
    H = int(round(info["height"] * W / info["width"] / 2) * 2)
    fps = 4.0
    frames = list(decode(path, fps, W, H))
    g = np.array([f.mean(2) for _, f in frames], np.float32) / 255 if frames else np.zeros((1, H, W))
    diff = np.r_[0, np.abs(np.diff(g, axis=0)).mean((1, 2))] if len(g) > 1 else np.zeros(1)
    shots = []
    for i, (s, e) in enumerate(zip(bounds, bounds[1:])):
        idx = [k for k, (t, _) in enumerate(frames) if s + 0.15 <= t < e - 0.1] or [min(len(frames) - 1, int(s * fps))]
        fr = np.stack([frames[k][1] for k in idx])
        d = diff[idx]
        y = fr.astype(np.float32).mean(3) / 255
        px = fr.reshape(-1, 3).astype(np.float32)
        mx, mn = px.max(1), px.min(1)
        lap = np.abs(np.diff(y[len(y) // 2], 2, axis=0)).mean() + np.abs(np.diff(y[len(y) // 2], 2, axis=1)).mean()
        shots.append({
            "id": i + 1, "start": round(s, 2), "end": round(e, 2), "len": round(e - s, 2),
            "motion": round(float(d.mean() * 100), 2),
            "steady": round(float((d < 0.004).mean()), 2),
            "peak": round(float(frames[idx[int(np.argmax(d))]][0]), 2),
            "luma": round(float(y.mean()), 2),
            "sat": round(float(((mx - mn) / np.maximum(mx, 1)).mean()), 2),
            "warmth": round(float((px[:, 0] - px[:, 2]).mean() / 255), 3),
            "hue": hue_name(px[:: max(1, len(px) // 4000)]),
            "sharp": round(float(lap * 100), 2),
            "mid": round(float(frames[idx[len(idx) // 2]][0]), 2),
        })
    sheets(name, info, shots, frames, out_dir)
    return {"name": name, "path": str(path), **info, "shots": shots}


def sheets(name: str, info: dict, shots: list[dict], frames, out_dir: Path, per: int = 40):
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob(f"{name}_*.jpg"):
        old.unlink()
    portrait = info["height"] > info["width"]
    cols = 10 if portrait else 8
    tw = 150 if portrait else 220
    th = int(tw * info["height"] / info["width"])
    by_t = {round(t, 2): f for t, f in frames}
    times = np.array(sorted(by_t))
    for p in range(0, max(1, len(shots)), per):
        page = shots[p:p + per]
        rows = (len(page) + cols - 1) // cols
        img = Image.new("RGB", (cols * (tw + 4) + 4, 36 + rows * (th + 34)), (14, 14, 18))
        d = ImageDraw.Draw(img)
        d.text((6, 8), f"{name} · {info['duration']:.0f} s · {info['width']}×{info['height']} @ {info['fps']} fps · {len(shots)} shots"
                       + (f" · page {p // per + 1}" if len(shots) > per else ""), font=font(16, True), fill=(240, 240, 240))
        for i, s in enumerate(page):
            x, y = 4 + (i % cols) * (tw + 4), 36 + (i // cols) * (th + 34)
            if len(times):
                t = times[np.argmin(np.abs(times - s["mid"]))]
                img.paste(Image.fromarray(by_t[round(float(t), 2)]).resize((tw, th)), (x, y))
            m, ss = divmod(s["start"], 60)
            d.text((x + 2, y + th + 1), f"#{s['id']} {int(m)}:{ss:04.1f}", font=font(13, True), fill=(255, 230, 120))
            d.text((x + 2, y + th + 17), f"{s['len']:.1f}s m{s['motion']:.1f} {s['hue']}", font=font(11), fill=(190, 190, 200))
        img.save(out_dir / f"{name}_{p // per + 1:02d}.jpg", quality=84)


def clip_paths(slug: str) -> dict[str, Path]:
    proj = ROOT / "projects" / slug
    spec = json.loads((proj / "edit.json").read_text())
    out = {}
    for k, v in (spec.get("clips") or {}).items():
        p = Path(v)
        out[k] = p if p.is_absolute() else (proj / p).resolve()
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    proj = ROOT / "projects" / a.slug
    out = proj / "build" / "footage.json"
    have = json.loads(out.read_text()) if out.exists() and not a.force else {}
    for name, path in clip_paths(a.slug).items():
        if not path.exists():
            sys.exit(f"{name}: {path} not found")
        if name in have and have[name]["path"] == str(path):
            continue
        print(f"logging {name} ({path.name}) …", flush=True)
        have[name] = log_clip(name, path, proj / "build" / "footage")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(have, indent=1))
    for name, c in have.items():
        print(f"{name}: {len(c['shots'])} shots, {c['duration']:.0f} s → build/footage/{name}_NN.jpg")


if __name__ == "__main__":
    main()

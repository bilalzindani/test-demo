#!/usr/bin/env python3
"""The inspiration library's one entry point: add channels, study reels frame by frame, rebuild the index.

What lives where:

    cache/raw/<creator>.json      scrape exports (Apify) and stubs for videos you add yourself      local only
    cache/<creator>/<code>.mp4    the videos                                                         local only
    cache/metrics/<code>.json     measured numbers (tools/analyze_reels.py)                          local only
    cache/frames/<code>/          the frame-by-frame read of one reel:                               local only
        f/<t>.jpg                   one frame every 0.5 s (480 px wide), named by its time in seconds
        shots.jpg                   one tile per shot, labelled with its time, length, cut and the words spoken
        sheet_<n>.jpg               the flipbook: 24 half-second frames per sheet, with picture changes,
                                    sound hits and words marked on each tile
        words.json, shots.json      word timestamps and the shot list
        read.md                     the whole read as text (it quotes the voiceover in full, so it stays local)
    notes.yaml                    our notes on every reel                                            committed
    breakdowns/<code>.md          our shot-by-shot script read of the best reels                     committed
    catalog.json, INDEX.md, HOOKS.md, reels/<creator>.md   built from all of the above              committed
    cache/listen/<code>/          what tools/listen.py heard: stems, sound labels, soundmap.png      local only

The repo is public and the reels are other people's work: videos, frames and full transcripts stay in
cache/ (gitignored). Our own notes, numbers and shot-by-shot descriptions are committed.

Commands:

    add <creator> [export.json]    ingest a scrape export (Apify instagram-scraper or tiktok-scraper JSON):
                                   download, measure, cut the frames, rebuild, then list what needs notes
    add-files <creator> <video>... add videos you downloaded yourself (any site, any mp4/mov/webm)
    frames <code>... | --best N [--style S]
                                   cut the frame-by-frame read (the N most relevant reels with --best,
                                   only those teaching studio style S with --style)
    study <code>                   print the read (shots, timings, words, sound hits) and the sheets to look at
    fbf <code> [--from S] [--to E] [--fps F] [--crop w:h:x:y]
                                   frame by frame: EVERY frame of a window (native rate by default), tiled 12 a row
                                   with its time, the word that starts on it and the sound under it (onsets of the
                                   non-voice stems when tools/listen.py has split them, labelled where it named
                                   them). A word's fly-in is 5-6 frames: the half-second flipbook can't show it.
                                   --crop reads one panel of a packaged reel (a before/after showcase)
    todo                           what still needs notes or a breakdown
    restore                        after a fresh clone: which videos are missing and how to get them back
    build                          rebuild catalog.json, INDEX.md and reels/*.md
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import yaml
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache"
RAW = CACHE / "raw"
METRICS = CACHE / "metrics"
FRAMES = CACHE / "frames"
BREAKDOWNS = ROOT / "breakdowns"
TOOLS = Path(__file__).resolve().parent
STEP = 0.5  # seconds between flipbook frames (one beat at 120 BPM)
SKIP_DIRS = {"raw", "metrics", "frames", "sheets"}

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(px: int, bold: bool = False):
    try:
        return ImageFont.truetype(FONT_B if bold else FONT, px)
    except OSError:
        return ImageFont.load_default()


# ---------------------------------------------------------------- lookups

def notes() -> dict:
    return yaml.safe_load((ROOT / "notes.yaml").read_text()) or {}


def catalog() -> dict:
    p = ROOT / "catalog.json"
    return json.loads(p.read_text()) if p.exists() else {"reels": []}


def video_path(code: str) -> Path | None:
    for d in CACHE.iterdir():
        if d.is_dir() and d.name not in SKIP_DIRS:
            for ext in (".mp4", ".mov", ".webm", ".mkv"):
                p = d / f"{code}{ext}"
                if p.exists():
                    return p
    return None


def metrics(code: str) -> dict:
    p = METRICS / f"{code}.json"
    if not p.exists():
        v = video_path(code)
        if not v:
            sys.exit(f"{code}: no video in cache/ (see `library.py restore`)")
        subprocess.run([sys.executable, str(TOOLS / "analyze_reels.py"), code], check=True)
    return json.loads(p.read_text())


# ---------------------------------------------------------------- adding videos

def normalize(item: dict, creator: str) -> dict | None:
    """Map one item of a scrape export onto the instagram-scraper fields the rest of the library reads."""
    if item.get("shortCode"):  # apify/instagram-scraper
        item.setdefault("platform", "instagram")
        return item
    if item.get("webVideoUrl"):  # clockworks/tiktok-scraper
        vm = item.get("videoMeta") or {}
        return {
            "shortCode": str(item.get("id")),
            "platform": "tiktok",
            "url": item["webVideoUrl"],
            "videoUrl": (item.get("mediaUrls") or [None])[0] or vm.get("downloadAddr"),
            "caption": item.get("text"),
            "videoPlayCount": item.get("playCount"),
            "likesCount": item.get("diggCount"),
            "commentsCount": item.get("commentCount"),
            "ownerUsername": (item.get("authorMeta") or {}).get("name") or creator,
            "timestamp": item.get("createTimeISO"),
            "originalWidth": vm.get("width"),
            "originalHeight": vm.get("height"),
        }
    code = item.get("id") or item.get("code")
    if code and (item.get("videoUrl") or item.get("url")):  # anything else with an id and a link
        return {"shortCode": str(code), "platform": item.get("platform", "web"), "url": item.get("url"),
                "videoUrl": item.get("videoUrl"), "caption": item.get("caption") or item.get("title"),
                "videoPlayCount": item.get("plays") or item.get("viewCount"), "ownerUsername": creator,
                "timestamp": item.get("timestamp") or item.get("date")}
    return None


def merge_raw(creator: str, items: list[dict]) -> list[str]:
    RAW.mkdir(parents=True, exist_ok=True)
    p = RAW / f"{creator}.json"
    have = {x["shortCode"]: x for x in (json.loads(p.read_text()) if p.exists() else [])}
    new = []
    for it in items:
        if it["shortCode"] not in have:
            new.append(it["shortCode"])
        have[it["shortCode"]] = {**have.get(it["shortCode"], {}), **it}
    p.write_text(json.dumps(list(have.values()), indent=1, ensure_ascii=False))
    return new


def measure(codes: list[str], workers: int = 2):
    todo = [c for c in codes if not (METRICS / f"{c}.json").exists() and video_path(c)]
    if not todo:
        return
    procs = [subprocess.Popen([sys.executable, str(TOOLS / "analyze_reels.py"), *todo, "--shard", f"{i}/{workers}"]) for i in range(workers)]
    for pr in procs:
        pr.wait()


def cmd_add(a):
    creator = a.creator.lstrip("@")
    if a.export:
        data = json.loads(Path(a.export).read_text())
        items = [n for n in (normalize(x, creator) for x in (data if isinstance(data, list) else data.get("items", []))) if n]
        if not items:
            sys.exit("no videos found in that export")
        new = merge_raw(creator, items)
        print(f"{creator}: {len(items)} videos in the export, {len(new)} new")
    elif not (RAW / f"{creator}.json").exists():
        sys.exit(f"save the scrape export as {RAW / (creator + '.json')} or pass its path")
    subprocess.run([sys.executable, str(TOOLS / "fetch_reels.py"), creator], check=True)
    codes = [x["shortCode"] for x in json.loads((RAW / f"{creator}.json").read_text())]
    measure(codes)
    for c in codes:
        if video_path(c) and (METRICS / f"{c}.json").exists():
            cut_frames(c, asr=False, quiet=True)
    build()
    todo()


def cmd_add_files(a):
    creator = a.creator.lstrip("@")
    d = CACHE / creator
    d.mkdir(parents=True, exist_ok=True)
    items = []
    for f in a.files:
        src = Path(f).expanduser().resolve()
        code = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in src.stem)[:40]
        shutil.copy2(src, d / f"{code}{src.suffix.lower()}")
        items.append({"shortCode": code, "platform": "file", "url": a.url or None, "ownerUsername": creator, "caption": src.stem})
    merge_raw(creator, items)
    codes = [x["shortCode"] for x in items]
    measure(codes)
    for c in codes:
        cut_frames(c, asr=False, quiet=True)
    build()
    todo()


# ---------------------------------------------------------------- the frame-by-frame read

_asr = None


def words_of(v: Path, out: Path) -> list[dict]:
    if out.exists():
        return json.loads(out.read_text())
    global _asr
    from faster_whisper import WhisperModel

    if _asr is None:
        _asr = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(v), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    segs, _ = _asr.transcribe(np.frombuffer(raw, np.float32).copy(), vad_filter=True, word_timestamps=True, language="en")
    ws = []
    for s in segs:
        if s.no_speech_prob < 0.6 and s.avg_logprob > -1.0:
            ws += [{"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)} for w in (s.words or [])]
    out.write_text(json.dumps(ws))
    return ws


def decode(v: Path, w: int, h: int, fps: float):
    """Yield (time, RGB frame) at `fps`, scaled to w×h."""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(v), "-vf", f"fps={fps},scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         stdout=subprocess.PIPE)
    n, size = 0, w * h * 3
    while True:
        buf = p.stdout.read(size)
        if len(buf) < size:
            break
        yield n / fps, np.frombuffer(buf, np.uint8).reshape(h, w, 3)
        n += 1
    p.wait()


def shot_list(m: dict, ws: list[dict]) -> list[dict]:
    dur = m["duration"]
    v, au = m["video"], m.get("audio", {})
    cuts, hits = v.get("cuts", []), au.get("hits", [])
    bounds = [0.0] + [c for c in v.get("changes", []) if 0.05 < c < dur - 0.05] + [dur]
    shots = []
    for i, (s, e) in enumerate(zip(bounds, bounds[1:])):
        shots.append({
            "n": i + 1, "start": round(s, 2), "end": round(e, 2), "len": round(e - s, 2),
            "change": "open" if i == 0 else ("cut" if any(abs(c - s) < 0.06 for c in cuts) else "soft"),
            "on_hit": i > 0 and any(abs(hh - s) <= 0.1 for hh in hits),
            "hits": [round(hh, 2) for hh in hits if s <= hh < e],
            "words": " ".join(w["w"] for w in ws if s <= (w["s"] + w["e"]) / 2 < e),
        })
    return shots


def label(d: ImageDraw.ImageDraw, xy, text: str, f, fill=(235, 235, 235), width: int = 0, lines: int = 1):
    """Draw text, wrapped to `width` px and cut to `lines` lines."""
    x, y = xy
    if not width:
        d.text((x, y), text, font=f, fill=fill)
        return
    out, cur = [], ""
    for word in text.split():
        t = (cur + " " + word).strip()
        if d.textlength(t, font=f) <= width:
            cur = t
        else:
            out.append(cur)
            cur = word
            if len(out) == lines:
                break
    if len(out) < lines and cur:
        out.append(cur)
    if len(out) == lines and " ".join(out) != text.strip():
        out[-1] = out[-1].rstrip(" ,.") + "…"
    for i, ln in enumerate(out[:lines]):
        d.text((x, y + i * (f.size + 3)), ln, font=f, fill=fill)


def tile_size(m: dict, base: int) -> tuple[int, int]:
    r = m["width"] / m["height"]
    return (base, int(round(base / r / 2) * 2)) if r >= 1 else (int(round(base * r / 2) * 2), base)


def cut_frames(code: str, asr: bool = True, quiet: bool = False, force: bool = False) -> Path:
    out = FRAMES / code
    done = out / "shots.json"
    if done.exists() and not force and (not asr or (out / "words.json").exists()):
        return out
    v = video_path(code)
    if not v:
        sys.exit(f"{code}: no video in cache/ (see `library.py restore`)")
    m = metrics(code)
    (out / "f").mkdir(parents=True, exist_ok=True)
    has_vo = (m.get("speech") or {}).get("has_voiceover")
    ws = words_of(v, out / "words.json") if asr and has_vo and m.get("has_audio") else (
        json.loads((out / "words.json").read_text()) if (out / "words.json").exists() else [])
    shots = shot_list(m, ws)
    done.write_text(json.dumps(shots, indent=1))

    # frames: the 0.5 s grid, plus the shot tiles (35% into each shot, past most entrances)
    W, H = tile_size(m, 480)
    grid = {round(k * STEP, 2) for k in range(int(m["duration"] / STEP) + 1)}
    shot_t = {s["n"]: round(s["start"] + 0.35 * s["len"], 1) for s in shots}
    want = sorted(grid | set(shot_t.values()))
    got: dict[float, np.ndarray] = {}
    wi = 0
    for t, fr in decode(v, W, H, 10.0):
        while wi < len(want) and want[wi] <= t + 1e-6:
            got[want[wi]] = fr
            wi += 1
    for t in sorted(grid):
        if t in got:
            Image.fromarray(got[t]).save(out / "f" / f"{t:06.2f}.jpg", quality=82)

    portrait = W < H
    _shots_sheet(m, shots, {n: got.get(t) for n, t in shot_t.items()}, out / "shots.jpg", portrait)
    _flipbook(m, shots, ws, {t: got.get(t) for t in sorted(grid)}, out, portrait)
    (out / "read.md").write_text(read_text(code, m, shots, ws))
    if not quiet:
        print(f"{code}: {len(shots)} shots, {len(grid)} frames → {out.relative_to(ROOT)}")
    return out


def _shots_sheet(m, shots, frames, path: Path, portrait: bool, per: int = 25):
    """shots.jpg, then shots_2.jpg, … when a reel has more than `per` shots (so each sheet stays readable)."""
    cols = 8 if portrait else 5
    per = 24 if portrait else per
    tw = 230 if portrait else 384
    th = int(tw * m["height"] / m["width"])
    cap = 64
    head = 44
    for old in path.parent.glob("shots_*.jpg"):
        old.unlink()
    pages = [shots[k:k + per] for k in range(0, len(shots), per)] or [[]]
    for pi, page in enumerate(pages):
        rows = max(1, (len(page) + cols - 1) // cols)
        img = Image.new("RGB", (cols * tw + (cols + 1) * 6, head + rows * (th + cap + 6) + 6), (14, 14, 18))
        d = ImageDraw.Draw(img)
        more = f" · page {pi + 1}/{len(pages)}" if len(pages) > 1 else ""
        label(d, (8, 10), f"{m['shortCode']} · {m['creator']} · {m['duration']:.1f} s · {len(shots)} shots · one tile per shot{more}", font(20, True))
        for i, s in enumerate(page):
            x = 6 + (i % cols) * (tw + 6)
            y = head + (i // cols) * (th + cap + 6)
            fr = frames.get(s["n"])
            if fr is not None:
                img.paste(Image.fromarray(fr).resize((tw, th)), (x, y))
            col = (255, 90, 80) if s["change"] == "cut" else (120, 190, 255)
            d.rectangle([x, y, x + 3, y + th], fill=col)
            mark = ("✂ " if s["change"] == "cut" else "~ ") + ("♪" if s["on_hit"] else "")
            label(d, (x + 2, y + th + 3), f"#{s['n']} {s['start']:.2f}s · {s['len']:.1f}s {mark}", font(14, True))
            if s["words"]:
                label(d, (x + 2, y + th + 22), s["words"], font(12), fill=(190, 190, 200), width=tw - 4, lines=2)
        img.save(path if pi == 0 else path.with_name(f"shots_{pi + 1}.jpg"), quality=86)


def _flipbook(m, shots, ws, frames, out: Path, portrait: bool):
    for old in out.glob("sheet_*.jpg"):
        old.unlink()
    cols, per = (8, 24) if portrait else (6, 24)
    tw = 200 if portrait else 320
    th = int(tw * m["height"] / m["width"])
    cap = 38
    hits = (m.get("audio") or {}).get("hits", [])
    changes = [s["start"] for s in shots[1:]]
    cuts = {s["start"] for s in shots if s["change"] == "cut"}
    ts = sorted(frames)
    for k in range(0, len(ts), per):
        chunk = ts[k:k + per]
        rows = (len(chunk) + cols - 1) // cols
        head = 40
        img = Image.new("RGB", (cols * tw + (cols + 1) * 5, head + rows * (th + cap + 5) + 5), (14, 14, 18))
        d = ImageDraw.Draw(img)
        label(d, (8, 9), f"{m['shortCode']} · {chunk[0]:.1f}–{chunk[-1] + STEP:.1f} s · one frame every {STEP} s · "
                         f"red edge = hard cut, blue = softer change, ♪ = sound hit in the half-second", font(17, True))
        for i, t in enumerate(chunk):
            x = 5 + (i % cols) * (tw + 5)
            y = head + (i // cols) * (th + cap + 5)
            fr = frames[t]
            if fr is not None:
                img.paste(Image.fromarray(fr).resize((tw, th)), (x, y))
            ch = [c for c in changes if t - STEP / 2 <= c < t + STEP / 2]
            if ch:
                d.rectangle([x, y, x + 4, y + th], fill=(255, 90, 80) if any(c in cuts for c in ch) else (120, 190, 255))
            hit = any(t - STEP / 2 <= h < t + STEP / 2 for h in hits)
            label(d, (x + 2, y + th + 2), f"{t:.1f}s{'  ♪' if hit else ''}", font(13, True))
            said = " ".join(w["w"] for w in ws if t - STEP / 2 <= w["s"] < t + STEP / 2)
            if said:
                label(d, (x + 2, y + th + 19), said, font(12), fill=(190, 190, 200), width=tw - 4)
        img.save(out / f"sheet_{k // per + 1:02d}.jpg", quality=86)


def read_text(code: str, m: dict, shots: list[dict], ws: list[dict]) -> str:
    n = notes().get(code, {})
    v, au, sp = m["video"], m.get("audio", {}), m.get("speech", {})
    lines = [
        f"# {n.get('title', code)}: frame-by-frame read (local; quotes the voiceover)",
        "",
        f"{m['creator']} · {m['duration']:.1f} s · {m['width']}×{m['height']} · {len(shots)} shots (a change every {v.get('avg_change_s')} s) · "
        f"{au.get('tempo_bpm', '–')} BPM · changes on a hit {au.get('changes_on_hit', '–')} (chance {au.get('chance_on_hit', '–')}) · "
        f"dark {v.get('dark_share')} · VO {sp.get('wpm', '–')} wpm",
        "",
        "| # | at | len | change | hit | sound hits in the shot | said |",
        "|---|---|---|---|---|---|---|",
    ]
    for s in shots:
        lines.append(f"| {s['n']} | {s['start']:.2f} | {s['len']:.2f} | {s['change']} | {'♪' if s['on_hit'] else ''} | "
                     f"{' '.join(f'{h:.2f}' for h in s['hits'])} | {s['words']} |")
    lines += ["", f"Frames: f/<seconds>.jpg every {STEP} s. Sheets: shots.jpg (one tile per shot), sheet_NN.jpg (flipbook)."]
    return "\n".join(lines) + "\n"


def best(k: int, style: str | None = None) -> list[str]:
    """The k most useful reels to study: highest relevance first, originals before re-posts, clean (unframed)
    footage only, most played first. With `style`, only reels that teach that studio style."""
    rs = [r for r in catalog()["reels"] if r["notes"].get("metrics_ok", True) and r.get("metrics")]
    if style:
        rs = [r for r in rs if style in (r["notes"].get("styles") or [])]
    rs.sort(key=lambda r: (-(r["notes"].get("relevance") or 0), bool(r["notes"].get("repost_of")), -(r.get("plays") or 0)))
    return [r["code"] for r in rs[:k]]


def cmd_frames(a):
    codes = best(a.best, a.style) if a.best else a.codes
    for c in codes:
        cut_frames(c, asr=not a.no_asr, force=a.force)


def cmd_study(a):
    out = cut_frames(a.code)
    print((out / "read.md").read_text())
    print("Look at:")
    print(f"  {out / 'shots.jpg'}")
    for p in sorted(out.glob("shots_*.jpg")):
        print(f"  {p}")
    for p in sorted(out.glob("sheet_*.jpg")):
        print(f"  {p}")
    print(f"  single frames: {out / 'f'}/<seconds>.jpg")
    b = BREAKDOWNS / f"{a.code}.md"
    print(f"Our breakdown: {b}" if b.exists() else f"No breakdown yet: `library.py scaffold {a.code}` starts one in breakdowns/")


def sfx_layer(code: str, v: Path):
    """(signal, sr, labels) for the sound that is not the voice: drums + bass + other stems if listen.py has split
    the reel, else the whole mix. labels: [(time, name)] from listen.json, voice leaks left out."""
    import librosa

    d = CACHE / "listen" / code
    st = d / "stems"
    if all((st / f"{n}.wav").exists() for n in ("drums", "bass", "other")):
        y = None
        for n in ("drums", "bass", "other"):
            x, sr = librosa.load(str(st / f"{n}.wav"), sr=22050, mono=True)
            y = x if y is None else y[:len(x)] + x[:len(y)]
        src = "drums+bass+other stems"
    else:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(v), "-ac", "1", "-ar", "22050", "-f", "f32le", "-"], capture_output=True).stdout
        y, sr = np.frombuffer(raw, np.float32).copy(), 22050
        src = "the whole mix (run tools/listen.py first to hear the effects apart from the voice)"
    labels = []
    if (d / "listen.json").exists():
        for e in json.loads((d / "listen.json").read_text()).get("events", []):
            if not e.get("voice_leak"):
                labels.append((e["at"], e.get("label", e["kind"])))
    return y, sr, labels, src


def cmd_fbf(a):
    """Every frame of a window, tiled, with the time, the word and the sound under each."""
    import librosa

    v = video_path(a.code)
    if not v:
        sys.exit(f"no video for {a.code}")
    m = metrics(a.code)
    fps = a.fps or float(m.get("fps") or 30)
    dur = float(m.get("duration") or 0) or float(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(v)], capture_output=True, text=True).stdout)
    t0, t1 = a.start, min(a.end or dur, dur)
    probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(v)],
                           capture_output=True, text=True).stdout.split(",")
    sw, sh = (int(a.crop.split(":")[0]), int(a.crop.split(":")[1])) if a.crop else (int(probe[0]), int(probe[1]))
    w = a.width
    h = int(round(sh * w / sw / 2)) * 2
    vf = ([f"crop={a.crop}"] if a.crop else []) + [f"fps={fps}", f"scale={w}:{h}"]
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0}", "-t", f"{t1 - t0}", "-i", str(v), "-vf", ",".join(vf),
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    n = len(raw) // (w * h * 3)
    frames = np.frombuffer(raw[:n * w * h * 3], np.uint8).reshape(n, h, w, 3)
    y, sr, labels, src = sfx_layer(a.code, v)
    hop = 256
    env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    on = librosa.onset.onset_detect(onset_envelope=env, sr=sr, hop_length=hop, units="frames")
    thr = env.mean() + 0.5 * env.std()
    onsets = [(float(f * hop / sr), float(env[f] / (env.max() + 1e-9))) for f in on if env[f] > thr]
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    rms = rms / (rms.max() + 1e-9)
    ws = []
    wf = FRAMES / a.code / "words.json"
    if wf.exists():
        ws = json.loads(wf.read_text())
    out = FRAMES / a.code
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob(f"fbf_{t0:g}_*.jpg"):
        old.unlink()
    cols, band = a.cols, 30
    per = cols * a.rows
    f_s, f_b = font(13), font(13, True)
    paths = []
    for k in range(0, n, per):
        chunk = frames[k:k + per]
        rows = (len(chunk) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * w, rows * (h + band)), (14, 14, 16))
        d = ImageDraw.Draw(sheet)
        for i, fr in enumerate(chunk):
            t = t0 + (k + i) / fps
            x, yy = (i % cols) * w, (i // cols) * (h + band)
            sheet.paste(Image.fromarray(fr), (x, yy))
            d.rectangle([x, yy, x + 50, yy + 16], fill=(0, 0, 0))
            d.text((x + 3, yy + 1), f"{t:.2f}", font=f_s, fill=(255, 230, 0))
            by = yy + h
            # loudness of the non-voice sound across this frame, then its onsets as ticks
            a_, b_ = int(t * sr / hop), int((t + 1 / fps) * sr / hop) + 1
            lv = float(rms[a_:b_].max()) if b_ > a_ and a_ < len(rms) else 0.0
            d.rectangle([x, by + 2, x + int((w - 2) * lv), by + 6], fill=(70, 160, 200))
            for ot, st in onsets:
                if t <= ot < t + 1 / fps:
                    ox = x + int((ot - t) * fps * w)
                    d.rectangle([ox, by + 1, ox + 3, by + 9], fill=(255, 255, 255) if st > 0.4 else (170, 170, 170))
                    d.rectangle([x, yy + h - 4, x + w, yy + h], fill=(255, 255, 255) if st > 0.4 else (150, 150, 150))
            lab = [nm for lt, nm in labels if t - 0.02 <= lt < t + 1 / fps + 0.02]
            word = [wd["w"] for wd in ws if t <= wd["s"] < t + 1 / fps]
            txt = " ".join(([f"[{lab[0]}]"] if lab else []) + word)
            if txt:
                d.text((x + 3, by + 11), txt[:28], font=f_b if lab else f_s, fill=(120, 220, 255) if lab else (235, 235, 235))
        path = out / f"fbf_{t0:g}_{k // per}.jpg"
        sheet.save(path, quality=88)
        paths.append(path)
    print(f"{n} frames at {fps:g} fps, {t0:g}-{t1:g} s; sound from {src}")
    print("Each tile: the time; under it a blue bar for how loud the non-voice sound is on that frame, a white tick where "
          "a sound starts (grey = a soft one) and the frame's bottom edge lit; the word that starts there; [label] where listen.py named the sound.")
    for p_ in paths:
        print(f"  {p_}")


# ---------------------------------------------------------------- breakdowns (committed)

def scaffold(code: str) -> Path:
    """Start breakdowns/<code>.md with the measured shot timings; the descriptions are written by watching the sheets."""
    p = BREAKDOWNS / f"{code}.md"
    if p.exists():
        return p
    BREAKDOWNS.mkdir(exist_ok=True)
    out = cut_frames(code, quiet=True)
    shots = json.loads((out / "shots.json").read_text())
    m = metrics(code)
    r = next((x for x in catalog()["reels"] if x["code"] == code), {})
    n = notes().get(code, {})
    au = m.get("audio", {})
    rows = [f"| {s['n']} | {s['start']:.2f} | {s['len']:.1f} | {s['change']}{' ♪' if s['on_hit'] else ''} | TODO | TODO | TODO |" for s in shots]
    p.write_text("\n".join([
        f"# {n.get('title', code)}",
        "",
        f"[watch]({r.get('url', '')}) · @{m['creator']} · {m['duration']:.0f} s · {r.get('aspect', '')} · {au.get('tempo_bpm', '–')} BPM · "
        f"{len(shots)} shots, a change every {m['video'].get('avg_change_s')} s · {round((au.get('changes_on_hit') or 0) * 100)}% of changes on a sound hit",
        "",
        "**Why study it:** TODO",
        "",
        "## Shot by shot",
        "",
        "`at` is the second the shot starts. `change`: cut = hard cut, soft = dissolve, push or morph; ♪ = lands on a sound hit.",
        "",
        "| # | at | len | change | on screen | motion | sound / VO beat |",
        "|---|---|---|---|---|---|---|",
        *rows,
        "",
        "## Beat map",
        "",
        "TODO",
        "",
        "## Take this",
        "",
        "- TODO",
        "",
    ]))
    return p


def cmd_scaffold(a):
    for c in (best(a.best, a.style) if a.best else a.codes):
        print(scaffold(c).relative_to(ROOT))


# ---------------------------------------------------------------- housekeeping

def todo():
    cat, ns = catalog(), notes()
    no_notes = [r for r in cat["reels"] if r["code"] not in ns]
    pending = [p.stem for p in sorted(BREAKDOWNS.glob("*.md")) if "TODO" in p.read_text()] if BREAKDOWNS.exists() else []
    wanted = [r["code"] for r in cat["reels"] if (r["notes"].get("relevance") or 0) >= 5 and r["notes"].get("metrics_ok", True)
              and not (BREAKDOWNS / f"{r['code']}.md").exists()]
    if no_notes:
        print(f"{len(no_notes)} reels need notes in notes.yaml (look at cache/frames/<code>/shots.jpg, then write the entry):")
        for r in no_notes:
            print(f"  {r['code']:14s} @{r['creator']:16s} {r.get('plays') or '':>8} plays  {r.get('caption', '')[:70]}")
    if pending:
        print("Breakdowns with TODOs left: " + " ".join(pending))
    if wanted:
        print("Relevance-5 reels without a breakdown (library.py scaffold <code>): " + " ".join(wanted))
    if not (no_notes or pending or wanted):
        print("Nothing to do: every reel has notes and every relevance-5 reel has a breakdown.")


def cmd_restore(_a):
    cat = catalog()
    missing: dict[str, list[dict]] = {}
    for r in cat["reels"]:
        if not video_path(r["code"]):
            missing.setdefault(r["creator"], []).append(r)
    if not missing:
        print("Every video in the catalogue is in cache/.")
        return
    print("Videos are not in the repo (other people's work, kept local). To get them back:")
    for creator, rs in missing.items():
        ig = [r for r in rs if "instagram.com" in (r.get("url") or "")]
        print(f"\n@{creator}: {len(rs)} missing")
        if ig:
            print("  Run the Apify actor apify/instagram-scraper with")
            print("  " + json.dumps({"directUrls": [r["url"] for r in ig], "resultsType": "posts", "resultsLimit": 1}))
            print(f"  save its dataset as JSON and run: python3 tools/library.py add {creator} <dataset.json>")
        other = [r for r in rs if r not in ig]
        for r in other:
            print(f"  {r['code']}: {r.get('url') or 'a file added by hand'}: download it again and run library.py add-files {creator} <file>")


def build():
    subprocess.run([sys.executable, str(TOOLS / "build_catalog.py")], check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("add")
    p.add_argument("creator")
    p.add_argument("export", nargs="?")
    p.set_defaults(fn=cmd_add)
    p = sub.add_parser("add-files")
    p.add_argument("creator")
    p.add_argument("files", nargs="+")
    p.add_argument("--url", help="where the videos came from (shown in the index)")
    p.set_defaults(fn=cmd_add_files)
    for name, fn in (("frames", cmd_frames), ("scaffold", cmd_scaffold)):
        p = sub.add_parser(name)
        p.add_argument("codes", nargs="*")
        p.add_argument("--best", type=int, default=0)
        p.add_argument("--style", help="with --best: only reels that teach this studio style")
        p.add_argument("--force", action="store_true")
        p.add_argument("--no-asr", action="store_true")
        p.set_defaults(fn=fn)
    p = sub.add_parser("study")
    p.add_argument("code")
    p.set_defaults(fn=cmd_study)
    p = sub.add_parser("fbf", help="every frame of a window, with the sound under it")
    p.add_argument("code")
    p.add_argument("--from", dest="start", type=float, default=0.0)
    p.add_argument("--to", dest="end", type=float, default=0.0)
    p.add_argument("--fps", type=float, default=0.0, help="default: the reel's own rate")
    p.add_argument("--crop", help="w:h:x:y in source pixels, e.g. the AFTER panel of a showcase")
    p.add_argument("--width", type=int, default=180)
    p.add_argument("--cols", type=int, default=12)
    p.add_argument("--rows", type=int, default=5)
    p.set_defaults(fn=cmd_fbf)
    sub.add_parser("todo").set_defaults(fn=lambda a: todo())
    sub.add_parser("restore").set_defaults(fn=cmd_restore)
    sub.add_parser("build").set_defaults(fn=lambda a: build())
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()

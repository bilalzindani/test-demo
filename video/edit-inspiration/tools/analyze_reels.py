#!/usr/bin/env python3
"""Measure every cached reel and write cache/metrics/<shortCode>.json (+ a contact sheet for review).

Per reel:
  video   size, fps, duration; hard cuts (ffmpeg scene score) → shot lengths and cuts per 10 s;
          motion energy (mean frame difference) and the share of near-still "hold" time;
          brightness (dark / light / mixed) and a palette (dominant colours + saturated accents)
  edit    the editor's fingerprint (see edit_metrics): shot rhythm (short/long shots, whether the cutting
          speeds up), flash frames, dips to black, letterbox bars, the colour grade (saturation, contrast,
          black and white points, warmth, teal/orange split), whip/shake moments, speed-ramp candidates
  audio   integrated loudness and true peak (EBU R128), tempo, onset density (a proxy for SFX
          density), how many cuts land on a transient (SFX on the cut) and on a beat, the music drop and
          whether a cut lands on it, and silence gaps (the music cut out before a hit)
  voice   faster-whisper transcript, speech share and words per minute (voiceover vs music-only)

    python3 tools/analyze_reels.py [--force] [--no-asr] [shortCode ...]
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

import librosa
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache"
OUT = CACHE / "metrics"
SHEETS = CACHE / "sheets"
SR = 22050


def probe(path: Path) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", str(path)],
        capture_output=True, text=True,
    ).stdout
    j = json.loads(out)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    num, den = (int(x) for x in v["r_frame_rate"].split("/"))
    return {
        "width": v["width"], "height": v["height"], "fps": round(num / den, 2),
        "duration": round(float(j["format"]["duration"]), 2),
        "has_audio": any(s["codec_type"] == "audio" for s in j["streams"]),
    }


def scene_changes(path: Path, floor: float = 0.12) -> list[tuple[float, float]]:
    """(time, scene score) for every frame whose scene score is at least `floor`, in one decode."""
    p = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", str(path), "-vf", f"scale=320:-2,select='gte(scene,{floor})',metadata=print",
         "-an", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    pts = re.findall(r"pts_time:([0-9.]+)", p.stderr)
    sc = re.findall(r"lavfi\.scene_score=([0-9.]+)", p.stderr)
    return [(round(float(t), 3), float(v)) for t, v in zip(pts, sc)]


def merge(ts: list[float], gap: float) -> list[float]:
    """One event per transition: a dissolve or zoom-through scores on several consecutive frames."""
    out: list[float] = []
    for t in ts:
        if not out or t - out[-1] > gap:
            out.append(t)
    return out


def frames(path: Path, fps: float, w: int = 192) -> tuple[np.ndarray, int, int]:
    info = probe(path)
    h = int(round(info["height"] * w / info["width"] / 2) * 2)
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"fps={fps},scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True,
    ).stdout
    arr = np.frombuffer(raw, np.uint8)
    n = len(arr) // (w * h * 3)
    return arr[: n * w * h * 3].reshape(n, h, w, 3), w, h


def hexc(c) -> str:
    return "#%02X%02X%02X" % tuple(int(x) for x in c)


def palette(fr: np.ndarray) -> dict:
    px = fr[:, ::2, ::2].reshape(-1, 3).astype(np.float32) / 255
    mx, mn = px.max(1), px.min(1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    img = Image.fromarray((px.reshape(1, -1, 3) * 255).astype(np.uint8))
    q = img.quantize(colors=8, method=Image.Quantize.MEDIANCUT)
    pal = np.array(q.getpalette()[: 8 * 3]).reshape(-1, 3)
    counts = np.bincount(np.array(q).ravel(), minlength=8)
    order = np.argsort(-counts)
    dominant = [{"hex": hexc(pal[i]), "share": round(float(counts[i] / counts.sum()), 3)} for i in order if counts[i] > 0][:6]
    accents = []
    vivid = px[(sat > 0.45) & (mx > 0.35)]
    if len(vivid) > 200:
        qa = Image.fromarray((vivid.reshape(1, -1, 3) * 255).astype(np.uint8)).quantize(colors=5, method=Image.Quantize.MEDIANCUT)
        pa = np.array(qa.getpalette()[:15]).reshape(-1, 3)
        ca = np.bincount(np.array(qa).ravel(), minlength=5)
        accents = [{"hex": hexc(pa[i]), "share_of_frame": round(float(ca[i] / len(px)), 4)} for i in np.argsort(-ca) if ca[i] > 0]
    return {"dominant": dominant, "accents": accents, "vivid_share": round(float(len(vivid) / len(px)), 4)}


def video_metrics(path: Path, info: dict) -> dict:
    fr, w, h = frames(path, 10)
    g = fr.astype(np.float32).mean(3) / 255
    diff = np.abs(np.diff(g, axis=0)).mean((1, 2)) if len(g) > 1 else np.zeros(1)
    luma = g.mean((1, 2))
    sc = scene_changes(path)
    c = merge([t for t, v in sc if v > 0.3], 0.1)  # hard cuts
    soft = merge([t for t, v in sc], 0.25)  # also the soft transitions (blur, zoom-through, morph) motion design favours
    bounds = [0.0] + c + [info["duration"]]
    shots = np.diff(bounds)
    return {
        "cuts": c,
        "shots": len(shots),
        "avg_shot_s": round(float(shots.mean()), 2),
        "median_shot_s": round(float(np.median(shots)), 2),
        "cuts_per_10s": round(10 * len(c) / info["duration"], 2),
        "changes": soft,
        "changes_per_10s": round(10 * len(soft) / info["duration"], 2),
        "avg_change_s": round(float(info["duration"] / (len(soft) + 1)), 2),
        "motion_mean": round(float(diff.mean() * 100), 3),
        "motion_p90": round(float(np.percentile(diff, 90) * 100), 3),
        "hold_share": round(float((diff < 0.002).mean()), 3),
        "luma_mean": round(float(luma.mean()), 3),
        "dark_share": round(float((luma < 0.22).mean()), 3),
        "light_share": round(float((luma > 0.6).mean()), 3),
        "palette": palette(fr[::5]),
        "edit": edit_metrics(path, info, fr, c),
    }


def fine_luma(path: Path, info: dict) -> tuple[np.ndarray, np.ndarray, float]:
    """Every frame at native rate, 64 px wide: (mean luma per frame, the frames as greyscale, fps)."""
    w = 64
    h = max(2, int(round(info["height"] * w / info["width"] / 2) * 2))
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                         capture_output=True).stdout
    n = len(raw) // (w * h)
    g = np.frombuffer(raw[: n * w * h], np.uint8).reshape(n, h, w).astype(np.float32) / 255
    return g.mean((1, 2)), g, info["fps"] or 30.0


def events(mask: np.ndarray, fps: float, min_len: int = 1) -> list[float]:
    """Start times of runs of True at least `min_len` frames long."""
    out, run = [], 0
    for i, m in enumerate(np.append(mask, False)):
        if m:
            run += 1
        else:
            if run >= min_len:
                out.append(round((i - run) / fps, 2))
            run = 0
    return out


def edit_metrics(path: Path, info: dict, fr: np.ndarray, cuts: list[float]) -> dict:
    """What an editor did, as numbers. `fr` is the 10 fps RGB decode from video_metrics."""
    dur = info["duration"]
    bounds = [0.0] + cuts + [dur]
    shots = np.diff(bounds)
    half = [s for s, b in zip(shots, bounds) if b < dur / 2], [s for s, b in zip(shots, bounds) if b >= dur / 2]

    luma, g, fps = fine_luma(path, info)
    # flash frames: a jump to bright that is gone again within 0.3 s (white flash / light-leak hit)
    k = max(1, int(0.3 * fps))
    base = np.array([np.median(luma[max(0, i - k): i + k + 1]) for i in range(len(luma))])
    flashes = events((luma - base > 0.18) & (luma > 0.55), fps)
    flashes = [t for i, t in enumerate(flashes) if i == 0 or t - flashes[i - 1] > 0.25]
    # dips to black: near-black frames (fade or black beat), not a dark scene that stays dark
    blacks = events(luma < 0.025, fps)
    # letterbox: the top and bottom 7% near black while the middle is not
    h = g.shape[1]
    band = max(1, int(0.07 * h))
    top, bot, mid = g[:, :band].mean((1, 2)), g[:, -band:].mean((1, 2)), g[:, band:-band].mean((1, 2))
    letterbox = (top < 0.03) & (bot < 0.03) & (mid > 0.08)
    # whips and shakes: a burst of frame difference well above the shot's own motion, away from a cut
    d = np.abs(np.diff(g, axis=0)).mean((1, 2))
    win = max(3, int(fps))
    roll = np.array([np.median(d[max(0, i - win): i + win + 1]) for i in range(len(d))])
    spike = (d > np.maximum(3 * roll, 0.045))
    cut_f = np.array(cuts) * fps
    spikes = merge([t for t in events(spike, fps) if not len(cut_f) or np.min(np.abs(cut_f / fps - t)) > 0.15], 0.3)
    # speed-ramp candidates: inside one shot longer than 1.2 s, smoothed motion swings by 4x or more
    ramps = []
    for s, e in zip(bounds, bounds[1:]):
        if e - s < 1.2:
            continue
        seg = d[int(s * fps) + 2: int(e * fps) - 2]
        if len(seg) < int(fps):
            continue
        sm = np.convolve(seg, np.ones(5) / 5, mode="valid")
        lo, hi = np.percentile(sm, 10), np.percentile(sm, 95)
        if hi > 0.02 and hi > 4 * max(lo, 0.003):
            ramps.append(round(float(s), 2))

    # the grade, from the 10 fps RGB frames (letterbox bars cropped out)
    px = fr[:, band * fr.shape[1] // h if letterbox.mean() > 0.5 else 0:, :, :].reshape(-1, 3).astype(np.float32) / 255
    px = px[:: max(1, len(px) // 400_000)]
    mx, mn = px.max(1), px.min(1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    y = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    rb = px[:, 0] - px[:, 2]
    sh, hl = y < 0.25, y > 0.6
    warm_sh = float(rb[sh].mean()) if sh.any() else 0.0
    warm_hl = float(rb[hl].mean()) if hl.any() else 0.0
    return {
        "shot_p10_s": round(float(np.percentile(shots, 10)), 2),
        "shot_p90_s": round(float(np.percentile(shots, 90)), 2),
        "rapid_share": round(float((shots < 0.5).mean()), 3),      # shots under half a second
        "hold_shots": int((shots > 3).sum()),                      # shots over three seconds
        "first_half_shot_s": round(float(np.median(half[0])), 2) if half[0] else None,
        "second_half_shot_s": round(float(np.median(half[1])), 2) if half[1] else None,
        "flash_frames": flashes,
        "dips_to_black": blacks,
        "letterbox_share": round(float(letterbox.mean()), 3),
        "whips": spikes,
        "whips_per_10s": round(10 * len(spikes) / dur, 2),
        "ramp_candidates": ramps,
        "grade": {
            "saturation": round(float(sat.mean()), 3),
            "contrast": round(float(np.percentile(y, 95) - np.percentile(y, 5)), 3),
            "black_point": round(float(np.percentile(y, 2)), 3),
            "white_point": round(float(np.percentile(y, 98)), 3),
            "warmth": round(float(rb.mean()), 3),                  # R-B: >0 warm, <0 cool
            "shadow_warmth": round(warm_sh, 3),
            "highlight_warmth": round(warm_hl, 3),
            "teal_orange": bool(warm_sh < -0.01 and warm_hl > 0.03),
            "crushed_blacks": bool(np.percentile(y, 5) < 0.03),
        },
    }


def loudness(path: Path) -> dict:
    p = subprocess.run(["ffmpeg", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    i = re.findall(r"I:\s+(-?[0-9.]+) LUFS", p.stderr)
    tp = re.findall(r"Peak:\s+(-?[0-9.inf]+) dBFS", p.stderr)
    lra = re.findall(r"LRA:\s+([0-9.]+) LU", p.stderr)
    return {
        "lufs": float(i[-1]) if i else None,
        "true_peak_dbfs": float(tp[-1]) if tp and tp[-1] != "-inf" else None,
        "lra": float(lra[-1]) if lra else None,
    }


def audio_metrics(path: Path, cut_times: list[float], change_times: list[float]) -> dict:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    y = np.frombuffer(raw, np.float32)
    if len(y) < SR:
        return {"silent": True}
    tempo, beats = librosa.beat.beat_track(y=y, sr=SR, units="time")
    _, perc = librosa.effects.hpss(y)
    env = librosa.onset.onset_strength(y=perc, sr=SR)
    on = librosa.onset.onset_detect(onset_envelope=env, sr=SR, units="time", backtrack=False)
    dur = len(y) / SR
    density = len(on) / dur
    # "hits": the strong transients (whooshes landing, impacts, pops), not every hi-hat
    fr_on = librosa.time_to_frames(on, sr=SR)
    strong = env[fr_on] > env.mean() + 2.0 * env.std() if len(on) else np.zeros(0, bool)
    hits = on[strong]
    hit_density = len(hits) / dur

    def near(ts, ref, tol):
        ref = np.asarray(ref)
        if len(ts) == 0 or len(ref) == 0:
            return None
        return round(float(np.mean([np.min(np.abs(ref - t)) <= tol for t in ts])), 3)

    # the drop: the biggest rise in loudness over half a second (after the first second); does a cut land on it?
    hop = 512
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    db = librosa.amplitude_to_db(rms + 1e-9)
    lag = int(0.5 * SR / hop)
    rise = db[lag:] - db[:-lag] if len(db) > lag else np.zeros(1)
    rise[: int(1.0 * SR / hop)] = 0
    drop_i = int(np.argmax(rise)) + lag
    drop_at = round(float(drop_i * hop / SR), 2) if rise.max() > 6 else None
    # silence gaps: the music cut out for at least 0.12 s (a stop before a hit), not the tail
    quiet = db < max(db.max() - 40, -60)
    gaps = [g for g in [round(i * hop / SR, 2) for i in range(1, len(quiet)) if quiet[i] and not quiet[i - 1]]
            if g < dur - 1.0]
    gaps = [t for t in gaps if np.sum(quiet[int(t * SR / hop): int((t + 0.12) * SR / hop)]) >= int(0.12 * SR / hop) - 1]
    return {
        "drop_at": drop_at,
        "cut_on_drop": bool(drop_at is not None and len(change_times) and min(abs(np.array(change_times) - drop_at)) <= 0.15),
        "silence_gaps": gaps,
        "tempo_bpm": round(float(np.atleast_1d(tempo)[0]), 1),
        "onsets_per_s": round(float(density), 2),
        "hits_per_s": round(float(hit_density), 2),
        "hits": [round(float(h), 3) for h in hits],
        # share of visual changes with a strong hit within ±100 ms; "chance" is what random timing would give
        "changes_on_hit": near(change_times, hits, 0.1),
        "chance_on_hit": round(float(min(1.0, hit_density * 0.2)), 3),
        "cuts_on_beat": near(cut_times, beats, 0.08),
        **loudness(path),
    }


_asr = None


def speech(path: Path, dur: float) -> dict:
    global _asr
    from faster_whisper import WhisperModel

    if _asr is None:
        _asr = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2)
    # decode with ffmpeg: faster-whisper's own decoder (PyAV) is not always the version it expects
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    segs, _ = _asr.transcribe(np.frombuffer(raw, np.float32).copy(), vad_filter=True, word_timestamps=False, language="en")
    segs = [s for s in segs if s.no_speech_prob < 0.6 and s.avg_logprob > -1.0]
    text = " ".join(s.text.strip() for s in segs).strip()
    talk = sum(s.end - s.start for s in segs)
    words = len(text.split())
    return {
        "has_voiceover": words >= 12 and talk > 0.2 * dur,
        "speech_share": round(min(1.0, talk / dur), 3),
        "words": words,
        "wpm": round(words / (talk / 60), 1) if talk > 1 else None,
        "transcript": text,
    }


def sheet(path: Path, info: dict, out: Path, tiles: int = 30, cols: int = 6, tw: int = 320):
    th = int(round(info["height"] * tw / info["width"] / 2) * 2)
    dur = info["duration"]
    imgs = []
    for k in range(tiles):
        t = (k + 0.5) * dur / tiles
        raw = subprocess.run(
            ["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", str(path), "-frames:v", "1", "-vf", f"scale={tw}:{th}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
            capture_output=True,
        ).stdout
        if len(raw) == tw * th * 3:
            imgs.append(Image.frombytes("RGB", (tw, th), raw))
    rows = (len(imgs) + cols - 1) // cols
    s = Image.new("RGB", (cols * tw, rows * th))
    for i, im in enumerate(imgs):
        s.paste(im, ((i % cols) * tw, (i // cols) * th))
    s.save(out, quality=82)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("codes", nargs="*")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--no-asr", action="store_true")
    ap.add_argument("--shard", default="0/1", help="i/n: process every n-th video starting at i (run n in parallel)")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    SHEETS.mkdir(parents=True, exist_ok=True)
    vids = sorted(p for p in CACHE.glob("*/*.mp4"))
    if a.codes:
        vids = [v for v in vids if v.stem in a.codes]
    i, n = (int(x) for x in a.shard.split("/"))
    vids = vids[i::n]
    for v in vids:
        out = OUT / f"{v.stem}.json"
        if out.exists() and not a.force:
            continue
        info = probe(v)
        m = {"shortCode": v.stem, "creator": v.parent.name, **info}
        m["video"] = video_metrics(v, info)
        m["audio"] = audio_metrics(v, m["video"]["cuts"], m["video"]["changes"]) if info["has_audio"] else {"silent": True}
        if not a.no_asr and info["has_audio"]:
            m["speech"] = speech(v, info["duration"])
        sheet(v, info, SHEETS / f"{v.stem}.jpg")
        out.write_text(json.dumps(m, indent=1))
        vm, am = m["video"], m["audio"]
        print(f"{v.parent.name:14s} {v.stem:12s} {info['duration']:6.1f}s shot {vm['avg_shot_s']:5.2f}s "
              f"motion {vm['motion_mean']:5.2f} dark {vm['dark_share']:.2f} bpm {am.get('tempo_bpm')} "
              f"chg/10s {vm['changes_per_10s']} hits/s {am.get('hits_per_s')} chg∩hit {am.get('changes_on_hit')}/{am.get('chance_on_hit')} "
              f"vo {m.get('speech', {}).get('has_voiceover')} {am.get('lufs')} LUFS "
              f"| flash {len(vm['edit']['flash_frames'])} whip/10s {vm['edit']['whips_per_10s']} ramps {len(vm['edit']['ramp_candidates'])} "
              f"lbox {vm['edit']['letterbox_share']} sat {vm['edit']['grade']['saturation']} drop {am.get('drop_at')}", flush=True)


if __name__ == "__main__":
    main()

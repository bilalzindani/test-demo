#!/usr/bin/env python3
"""Read a song's structure so an edit can be cut to it: the beat grid, the bars, the energy of every bar,
the drop and the stops. The planner reads this grid for every library track (assets/music) and every song a
user brings.

    python3 tools/music.py <song.mp3|wav> [--from 12.0] [--length 30] [--out grid.json]

    beats       every beat (librosa's beat tracker on the percussive part)
    downbeats   the first beat of every bar: the beat phase whose beats carry the most low-end attack (the kick)
    sections    runs of bars with the same energy: low / mid / high, relative to the song's own range
    drop        the downbeat with the biggest rise in energy from the bar before it
    stops       places where the music cuts out for at least 0.12 s (an editor puts a black frame or a held
                word there, and the drop lands right after)

With --from/--length only that window of the song is read, and every time in the grid is relative to its start
(so 0.0 is the first frame of the edit).
"""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import librosa
import numpy as np

SR = 22050


def load(path: Path, start: float = 0.0, length: float | None = None) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-i", str(path)]
    if length:
        cmd += ["-t", f"{length:.3f}"]
    raw = subprocess.run(cmd + ["-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def analyse(path: Path, start: float = 0.0, length: float | None = None, bpm_hint: float | None = None) -> dict:
    """bpm_hint: the tempo the track's maker states, which keeps the tracker from locking on half or double time."""
    y = load(path, start, length)
    dur = len(y) / SR
    _, perc = librosa.effects.hpss(y)
    tempo, beats = librosa.beat.beat_track(y=perc, sr=SR, units="time", tightness=120,
                                         **({"start_bpm": float(bpm_hint)} if bpm_hint else {}))
    beats = np.asarray(beats, float)
    bpm = float(np.atleast_1d(tempo)[0])
    if len(beats) < 8:  # no clear beat (ambient, speech): a grid at the estimated tempo
        step = 60 / (bpm or 100)
        beats = np.arange(0, dur, step)
    # extend the grid to the start and end with the median beat
    step = float(np.median(np.diff(beats)))
    while beats[0] - step > -1e-3:
        beats = np.r_[beats[0] - step, beats]
    while beats[-1] + step < dur:
        beats = np.r_[beats, beats[-1] + step]
    beats = beats[beats >= 0]
    # downbeat phase: the kick lives under 150 Hz
    low = librosa.onset.onset_strength(y=perc, sr=SR, fmax=300, n_mels=12)
    lt = librosa.times_like(low, sr=SR)
    at = np.interp(beats, lt, low)
    phase = int(np.argmax([at[p::4].sum() for p in range(4)]))
    downbeats = beats[phase::4]
    if phase and downbeats[0] - 4 * step > -step:  # keep a pickup bar at the start
        downbeats = np.r_[max(0.0, downbeats[0] - 4 * step), downbeats]
    # energy per bar
    rms = librosa.feature.rms(y=y, hop_length=512)[0]
    rt = librosa.times_like(rms, sr=SR, hop_length=512)
    edges = list(downbeats) + [dur]
    bar_db = []
    for a, b in zip(edges, edges[1:]):
        seg = rms[(rt >= a) & (rt < b)]
        bar_db.append(float(20 * np.log10(seg.mean() + 1e-9)) if len(seg) else -80.0)
    bar_db = np.array(bar_db)
    lo, hi = np.percentile(bar_db, 15), np.percentile(bar_db, 90)
    lvl = (bar_db - lo) / max(hi - lo, 1e-6)
    energy = np.where(lvl > 0.66, "high", np.where(lvl > 0.33, "mid", "low"))
    sections = []
    for k, e in enumerate(energy):
        a, b = edges[k], edges[k + 1]
        if sections and sections[-1]["energy"] == e:
            sections[-1]["end"] = round(float(b), 3)
        else:
            sections.append({"name": e, "start": round(float(a), 3), "end": round(float(b), 3), "energy": str(e)})
    rise = np.r_[0, np.diff(bar_db)]
    drop_i = int(np.argmax(rise[1:])) + 1 if len(rise) > 1 else 0
    drop = round(float(downbeats[drop_i]), 3) if len(rise) > 1 and rise[drop_i] > 3 else None
    # stops
    db = 20 * np.log10(rms + 1e-9)
    quiet = db < db.max() - 28
    stops, i = [], 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]:
                j += 1
            if (rt[min(j, len(rt) - 1)] - rt[i]) >= 0.12 and 0.5 < rt[i] < dur - 1:
                stops.append({"at": round(float(rt[i]), 3), "len": round(float(rt[min(j, len(rt) - 1)] - rt[i]), 3)})
            i = j
        else:
            i += 1
    return {"bpm": round(bpm, 2), "beat": round(step, 5), "beats": [round(float(b), 4) for b in beats],
            "downbeats": [round(float(b), 4) for b in downbeats], "sections": sections, "drop": drop, "stops": stops,
            "duration": round(dur, 3), "source": f"{path.name} from {start:.2f} s"}


def retime(g: dict, factor: float) -> dict:
    """Count a grid in double time (factor 2: a beat between every two) or half time (0.5: every other beat, kept on
    the downbeats). The bars, sections, drop and stops stay where they are."""
    if factor == 1.0:
        return g
    b = np.asarray(g["beats"], float)
    if factor == 2.0:
        mid = (b[:-1] + b[1:]) / 2
        nb = np.sort(np.r_[b, mid, b[-1] + g["beat"] / 2])
    else:
        d0 = g["downbeats"][0] if g["downbeats"] else b[0]
        k0 = int(np.argmin(np.abs(b - d0))) % 2
        nb = b[k0::2]
    return {**g, "beats": [round(float(x), 4) for x in nb], "bpm": round(g["bpm"] * factor, 2),
            "beat": round(g["beat"] / factor, 5), "counted": f"{'double' if factor == 2 else 'half'} time"}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("song")
    ap.add_argument("--from", dest="start", type=float, default=0.0)
    ap.add_argument("--length", type=float)
    ap.add_argument("--out")
    a = ap.parse_args()
    g = analyse(Path(a.song), a.start, a.length)
    out = Path(a.out) if a.out else Path(a.song).with_suffix(".grid.json")
    out.write_text(json.dumps(g, indent=1))
    print(f"{g['bpm']} BPM · {len(g['downbeats'])} bars · drop {g['drop']} · stops {[s['at'] for s in g['stops']]}")
    print(" → ".join(f"{s['energy']} {s['start']:.1f}–{s['end']:.1f}" for s in g["sections"]))


if __name__ == "__main__":
    main()

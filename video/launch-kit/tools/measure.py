#!/usr/bin/env python3
"""Measure a render the way the inspiration library measures the reels, and compare it with them.

    python3 tools/measure.py <slug> [video]     default render/<slug>/<slug>.mp4, else draft.mp4

Prints each metric next to the library's SaaS-launch medians (inspiration/catalog.json,
"benchmarks_saas": the middle half of 28 launch videos) and Penny v3, says whether it is inside the
library's range, and writes render/<slug>/measure.json. The planner's own targets (LEARNINGS.md):
a picture change every 3–4 s, 40 %+ of the changes on a sound hit, 130–155 words a minute, -14 LUFS.

Scene detection under-counts motion design: a zoom inside one UI or a move on one gradient floor is
not a "change" to it. Read the contact sheets (kit.py <slug> sheet) next to these numbers.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT.parent / "inspiration"
sys.path.insert(0, str(LIB / "tools"))
from analyze_reels import audio_metrics, probe, speech, video_metrics  # noqa: E402

ROWS = [  # (label, key in benchmarks_saas, how to read ours, unit, which way is better)
    ("duration", "duration_s", lambda m: m["duration"], "s", None),
    ("seconds per picture change", "avg_change_s", lambda m: m["video"]["avg_change_s"], "s", "low"),
    ("picture changes per 10 s", "visual_changes_per_10s", lambda m: m["video"]["changes_per_10s"], "", "high"),
    ("motion", "motion_mean", lambda m: m["video"]["motion_mean"], "", "high"),
    ("dark share", "dark_share", lambda m: m["video"]["dark_share"], "", None),
    ("tempo", "tempo_bpm", lambda m: m["audio"].get("tempo_bpm"), "bpm", None),
    ("sound hits per s", "hits_per_s", lambda m: m["audio"].get("hits_per_s"), "", None),
    ("changes on a hit", "changes_on_hit", lambda m: m["audio"].get("changes_on_hit"), "", "high"),
    ("loudness", "lufs", lambda m: m["audio"].get("lufs"), "LUFS", None),
    ("voice words per minute", "vo_wpm", lambda m: (m.get("speech") or {}).get("wpm"), "", None),
    ("speech share", "speech_share", lambda m: (m.get("speech") or {}).get("speech_share"), "", None),
]


def main():
    slug = sys.argv[1]
    if len(sys.argv) > 2:
        video = Path(sys.argv[2])
    else:
        final = ROOT / "render" / slug / f"{slug}.mp4"
        video = final if final.exists() else ROOT / "render" / slug / "draft.mp4"
    info = probe(video)
    m = {"video_file": str(video), **info}
    m["video"] = video_metrics(video, info)
    m["audio"] = audio_metrics(video, m["video"]["cuts"], m["video"]["changes"]) if info["has_audio"] else {"silent": True}
    if info["has_audio"]:
        m["speech"] = speech(video, info["duration"])
    cat = json.loads((LIB / "catalog.json").read_text())
    bench = cat["benchmarks_saas"]
    penny = cat.get("penny", {}).get("penny_v3", {})
    pkey = {"duration_s": "duration_s", "avg_change_s": "avg_change_s", "visual_changes_per_10s": "visual_changes_per_10s",
            "vo_wpm": "vo_wpm"}
    print(f"{video.name}: {info['duration']:.1f} s, {info['width']}×{info['height']}\n")
    print(f"{'':28s} {'this':>9s} {'library p25–median–p75':>26s} {'Penny v3':>9s}")
    rows = []
    for label, key, get, unit, better in ROWS:
        try:
            v = get(m)
        except (KeyError, TypeError):
            v = None
        b = bench.get(key) or {}
        lo, md, hi = b.get("p25"), b.get("median"), b.get("p75")
        pv = penny.get(pkey.get(key, key))
        if v is None or md is None:
            verdict = ""
        elif lo <= v <= hi:
            verdict = "in range"
        elif better == "low":
            verdict = "better" if v < lo else "slower than most"
        elif better == "high":
            verdict = "better" if v > hi else "below most"
        else:
            verdict = "outside"
        fmt = lambda x: "—" if x is None else (f"{x:.2f}" if isinstance(x, float) else str(x))  # noqa: E731
        rng = f"{fmt(lo)} – {fmt(md)} – {fmt(hi)}" if md is not None else "—"
        print(f"{label:28s} {fmt(v):>9s} {rng:>26s} {fmt(pv):>9s}  {unit:4s} {verdict}")
        rows.append({"metric": label, "value": v, "p25": lo, "median": md, "p75": hi, "penny_v3": pv, "verdict": verdict})
    out = video.parent / "measure.json"
    out.write_text(json.dumps({"rows": rows, "raw": m}, indent=1))
    print(f"\nwrote {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Measure a render the way the library measures a reel, and hold it against the reels of the same style.

    python3 tools/measure.py <slug> [--draft] [--no-asr]

Runs ../edit-inspiration/tools/analyze_reels.py on render/<slug>/<slug>.mp4 (or the draft), so the numbers are the
same numbers the library has for every reel: shot lengths, how the cutting speeds up, whips, flashes, the grade,
tempo, how many cuts land on a sound, loudness and loudness range, words per minute. Then it puts each one next to
the median and the middle half (p25–p75) of the library's reels in the edit's style (catalog.json benchmarks):

    in range     between p25 and p75: reads like the library
    above/below  outside the middle half: fine if it is a choice, a flag if it is not

Writes the raw metrics to ../edit-inspiration/cache/metrics/studio_<slug>.json (build_catalog.py lists them under
"ours") and the comparison to render/<slug>/measure.md.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT.parent / "edit-inspiration"
sys.path.insert(0, str(LIB / "tools"))

import analyze_reels as ar  # noqa: E402
from build_catalog import metrics_summary  # noqa: E402

# what each number means, and which way is "more"
TOL = {"lufs": 1.0, "lra": 0.5, "tempo_bpm": 3.0}  # differences this small read as "in range" whatever the quartiles say

ROWS = [
    ("duration_s", "length", "s", "longer", "shorter"),
    ("avg_shot_s", "average shot", "s", "slower cutting", "faster cutting"),
    ("median_shot_s", "median shot", "s", "slower cutting", "faster cutting"),
    ("rapid_share", "share of shots under 0.5 s", "", "more rapid-fire", "fewer rapid cuts"),
    ("first_half_shot_s", "shot length, first half", "s", "", ""),
    ("second_half_shot_s", "shot length, second half", "s", "", ""),
    ("whips_per_10s", "whips per 10 s", "", "more whips", "fewer whips"),
    ("flashes_per_10s", "flashes per 10 s", "", "more flashes", "fewer flashes"),
    ("letterbox_share", "letterboxed share", "", "more letterbox", "less letterbox"),
    ("saturation", "saturation", "", "more colour", "more muted"),
    ("contrast", "contrast", "", "harder", "softer"),
    ("warmth", "warmth (R−B)", "", "warmer", "cooler"),
    ("tempo_bpm", "tempo", "BPM", "faster music", "slower music"),
    ("changes_on_hit", "cuts on a sound hit", "", "more cuts on hits", "fewer cuts on hits"),
    ("lufs", "loudness", "LUFS", "louder", "quieter"),
    ("lra", "loudness range", "LU", "more dynamic (quiet parts get skipped)", "flatter"),
    ("vo_wpm", "voiceover pace", "wpm", "faster talker", "slower talker"),
]


def analyse(video: Path, asr: bool) -> dict:
    info = ar.probe(video)
    m = {"shortCode": f"studio_{video.stem}", "creator": "studio", **info}
    m["video"] = ar.video_metrics(video, info)
    m["audio"] = ar.audio_metrics(video, m["video"]["cuts"], m["video"]["changes"]) if info["has_audio"] else {"silent": True}
    if asr and info["has_audio"]:
        m["speech"] = ar.speech(video, info["duration"])
    return m


def fmt(v, unit):
    if v is None:
        return "–"
    if isinstance(v, float):
        v = round(v, 2)
    return f"{v} {unit}".strip()


def compare(summary: dict, bench: dict, style: str) -> tuple[list[str], list[str]]:
    lines = [f"| | ours | {style} median | middle half (p25–p75) | reads as |", "|---|---|---|---|---|"]
    flags = []
    for key, name, unit, more, less in ROWS:
        ours, b = summary.get(key), bench.get(key)
        if ours is None or not b:
            continue
        lo, hi, med = b.get("p25"), b.get("p75"), b["median"]
        if lo is None or hi is None:
            verdict = "few reels to compare"
        elif abs(ours - med) <= TOL.get(key, 0) or (lo - TOL.get(key, 0) <= ours <= hi + TOL.get(key, 0) and key in TOL):
            verdict = "in range"
        elif ours > hi:
            verdict = f"above: {more}" if more else "above"
            flags.append(f"{name}: {fmt(ours, unit)} vs {fmt(med, unit)} ({more or 'above'})")
        elif ours < lo:
            verdict = f"below: {less}" if less else "below"
            flags.append(f"{name}: {fmt(ours, unit)} vs {fmt(med, unit)} ({less or 'below'})")
        else:
            verdict = "in range"
        span = f"{fmt(lo, unit)} – {fmt(hi, unit)}" if lo is not None else "–"
        lines.append(f"| {name} | {fmt(ours, unit)} | {fmt(med, unit)} | {span} | {verdict} |")
    return lines, flags


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--draft", action="store_true", help="measure the draft (half size) instead of the final")
    ap.add_argument("--no-asr", action="store_true")
    a = ap.parse_args()
    spec = json.loads((ROOT / "projects" / a.slug / "edit.json").read_text())
    style = spec.get("style", "kinetic")
    video = ROOT / "render" / a.slug / (f"{a.slug}_draft.mp4" if a.draft else f"{a.slug}.mp4")
    if not video.exists():
        sys.exit(f"no render at {video}: run studio.py render {a.slug}{' --draft' if a.draft else ''} first")

    m = analyse(video, not a.no_asr)
    out = LIB / "cache" / "metrics" / f"studio_{a.slug}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(m, indent=1))
    s = metrics_summary(m)

    cat = json.loads((LIB / "catalog.json").read_text())
    bench = cat.get("benchmarks", {}).get("by_style", {}).get(style, {})
    tl_p = ROOT / "projects" / a.slug / "build" / "timeline.json"
    tl = json.loads(tl_p.read_text()) if tl_p.exists() else {}
    if tl.get("bpm") and s.get("tempo_bpm") and abs(s["tempo_bpm"] - tl["bpm"]) > 3:
        # the beat tracker hears hat rolls and half-time drums as another tempo; the plan's grid is the truth
        s["tempo_heard_bpm"], s["tempo_bpm"] = s["tempo_bpm"], tl["bpm"]
    rows, flags = compare(s, bench, style)
    if "tempo_heard_bpm" in s:
        rows.append(f"| | (the tracker heard {s['tempo_heard_bpm']} BPM; the music grid says {tl['bpm']}) | | | |")
    if tl.get("grade"):
        rows.append(f"| | grade: {tl['grade']} | | | |")
    md = [f"# {a.slug}: measured against the library", "",
          f"{video.name} · style {style} · held against the {bench.get('n', 0)} library reels that teach {style} "
          "(relevance 3+, originals only, clean footage)", "", *rows, ""]
    if flags:
        md += ["Outside the middle half:", "", *[f"- {f}" for f in flags], ""]
    else:
        md += ["Every number sits in the middle half of the library's reels for this style.", ""]
    (ROOT / "render" / a.slug / "measure.md").write_text("\n".join(md))
    print("\n".join(md))
    print(f"metrics → {out.relative_to(ROOT.parent)} · comparison → render/{a.slug}/measure.md")


if __name__ == "__main__":
    main()

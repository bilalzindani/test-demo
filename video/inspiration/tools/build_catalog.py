#!/usr/bin/env python3
"""Merge scrape metadata + measured metrics + hand-written notes into the library.

Inputs:  cache/raw/<creator>.json  (apify/instagram-scraper export)
         cache/metrics/<code>.json (tools/analyze_reels.py)
         notes.yaml                (one entry per reel, written after watching it)
Outputs: catalog.json              (everything, machine-readable)
         reels/<creator>.md        (one section per reel, most useful first)
         INDEX.md                  (one table of every reel)

Nothing from the reels themselves (video, frames, full voiceover scripts) is written here:
the repo is public and those are other people's work. Only links, numbers, a short hook quote
and our own notes.

    python3 tools/build_catalog.py
"""
from __future__ import annotations

import json
import re
import statistics as st
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache"


def aspect(w: int, h: int) -> str:
    r = w / h
    for name, v in [("16:9", 16 / 9), ("4:3", 4 / 3), ("1:1", 1.0), ("4:5", 0.8), ("9:16", 9 / 16)]:
        if abs(r - v) < 0.06:
            return name
    return f"{w}:{h}"


def clean_caption(c: str | None, n: int = 240) -> str:
    c = re.sub(r"\s+", " ", c or "").strip()
    c = re.sub(r"(#\w+\s*)+$", "", c).strip()
    return c if len(c) <= n else c[: n - 1].rsplit(" ", 1)[0] + "…"


def hook(transcript: str | None, words: int = 22) -> str | None:
    if not transcript:
        return None
    first = re.split(r"(?<=[.!?])\s", transcript.strip())[0]
    w = first.split()
    return " ".join(w[:words]) + ("…" if len(w) > words else "")


def metrics_summary(m: dict) -> dict:
    v, a, s = m.get("video", {}), m.get("audio", {}), m.get("speech", {})
    pal = v.get("palette", {})
    return {
        "width": m["width"], "height": m["height"], "fps": m["fps"], "duration_s": m["duration"],
        "hard_cuts": len(v.get("cuts", [])),
        "avg_shot_s": v.get("avg_shot_s"),
        "visual_changes_per_10s": v.get("changes_per_10s"),
        "avg_change_s": v.get("avg_change_s"),
        "motion_mean": v.get("motion_mean"),
        "hold_share": v.get("hold_share"),
        "dark_share": v.get("dark_share"),
        "light_share": v.get("light_share"),
        "palette_dominant": [c["hex"] for c in pal.get("dominant", [])[:5]],
        "palette_accents": [c["hex"] for c in pal.get("accents", [])[:4]],
        "vivid_share": pal.get("vivid_share"),
        "tempo_bpm": a.get("tempo_bpm"),
        "onsets_per_s": a.get("onsets_per_s"),
        "hits_per_s": a.get("hits_per_s"),
        "changes_on_hit": a.get("changes_on_hit"),
        "chance_on_hit": a.get("chance_on_hit"),
        "cuts_on_beat": a.get("cuts_on_beat"),
        "audio_in_download": not a.get("silent", False),
        "lufs": a.get("lufs"),
        "true_peak_dbfs": a.get("true_peak_dbfs"),
        "lra": a.get("lra"),
        "voiceover": s.get("has_voiceover"),
        "speech_share": s.get("speech_share"),
        "vo_words": s.get("words"),
        "vo_wpm": s.get("wpm"),
        "hook": hook(s.get("transcript")) if s.get("has_voiceover") else None,
    }


def load():
    notes = yaml.safe_load((ROOT / "notes.yaml").read_text()) or {}
    # A fresh clone has no cache/: keep the committed entries for any reel whose scrape export is gone.
    prev = {}
    if (ROOT / "catalog.json").exists():
        prev = {r["code"]: r for r in json.loads((ROOT / "catalog.json").read_text()).get("reels", [])}
    reels, seen = [], set()
    for raw in sorted((CACHE / "raw").glob("*.json")):
        for x in json.loads(raw.read_text()):
            code = x["shortCode"]
            seen.add(code)
            mp = CACHE / "metrics" / f"{code}.json"
            m = metrics_summary(json.loads(mp.read_text())) if mp.exists() else prev.get(code, {}).get("metrics", {})
            mus = x.get("musicInfo") or {}
            reels.append({
                "code": code,
                "platform": x.get("platform", "instagram"),
                "url": f"https://www.instagram.com/reel/{code}/" if x.get("platform", "instagram") == "instagram" else x.get("url"),
                "creator": x.get("ownerUsername") or raw.stem,
                "date": (x.get("timestamp") or "")[:10],
                "aspect": aspect(x.get("originalWidth") or m.get("width", 16), x.get("originalHeight") or m.get("height", 9)),
                "plays": x.get("videoPlayCount") or x.get("videoViewCount"),
                "likes": x.get("likesCount"),
                "comments": x.get("commentsCount"),
                "music": "original audio" if mus.get("uses_original_audio") is not False else f"{mus.get('song_name')} – {mus.get('artist_name')}",
                "mentions": x.get("mentions") or [],
                "caption": clean_caption(x.get("caption")),
                "metrics": m,
            })
    reels += [dict(r) for c, r in prev.items() if c not in seen]
    for r in reels:
        note = notes.get(r["code"], {})
        m = r["metrics"]
        if m and "voiceover" in note:  # a listened-to correction beats the detector (e.g. song vocals heard as VO)
            m["voiceover"] = note["voiceover"]
            if not note["voiceover"]:
                m.update(hook=None, vo_wpm=None, vo_words=None)
        r["notes"] = note
        bd = ROOT / "breakdowns" / f"{r['code']}.md"
        r["breakdown"] = f"breakdowns/{r['code']}.md" if bd.exists() else None
    return reels


def fmt(v, unit="", nd=1):
    if v is None:
        return "–"
    if isinstance(v, float):
        return f"{v:.{nd}f}{unit}"
    return f"{v}{unit}"


def section(r: dict) -> str:
    n, m = r["notes"], r["metrics"]
    out = [f"### {n.get('title', r['code'])}", ""]
    out.append(f"[{r['code']}]({r['url']}) · {r['date']} · {r['aspect']} · {fmt(m.get('duration_s'), ' s')} · "
               f"{fmt(r['plays'])} plays · {fmt(r['likes'])} likes · relevance {n.get('relevance', '–')}/5"
               + (f" · **[frame-by-frame breakdown](../{r['breakdown']})**" if r.get("breakdown") else ""))
    out.append("")
    if n.get("summary"):
        out += [n["summary"], ""]
    rows = [
        ("Category", n.get("category")),
        ("Product", n.get("product")),
        ("Style", ", ".join(n.get("style", [])) if n.get("style") else None),
        ("Structure", n.get("structure")),
        ("Type", n.get("type")),
        ("Colour", n.get("colour")),
        ("Transitions", n.get("transitions")),
        ("Sound", n.get("sound")),
    ]
    rows = [(k, v) for k, v in rows if v]
    if rows:
        out += ["| | |", "|---|---|"] + [f"| {k} | {v} |" for k, v in rows] + [""]
    if n.get("steal"):
        out += ["**Worth taking:**", ""] + [f"- {s}" for s in n["steal"]] + [""]
    if m:
        out.append(
            f"<sub>Measured: {m.get('hard_cuts')} hard cuts, a visual change every {fmt(m.get('avg_change_s'), ' s', 2)}, "
            f"motion {fmt(m.get('motion_mean'), '', 2)}, dark {fmt((m.get('dark_share') or 0) * 100, '%', 0)} / light {fmt((m.get('light_share') or 0) * 100, '%', 0)}, "
            + (f"{fmt(m.get('tempo_bpm'), ' BPM', 0)}, {fmt(m.get('hits_per_s'), ' hits/s', 2)}, "
               f"changes on a hit {fmt((m.get('changes_on_hit') or 0) * 100, '%', 0)} (chance {fmt((m.get('chance_on_hit') or 0) * 100, '%', 0)}), "
               f"{fmt(m.get('lufs'), ' LUFS')}, "
               + (f"VO {fmt(m.get('vo_wpm'), ' wpm', 0)}" if m.get("voiceover") else "no VO")
               if m.get("audio_in_download") else "audio not in the download")
            + (f" · palette {' '.join(m.get('palette_dominant', [])[:4])} · accents {' '.join(m.get('palette_accents', [])[:3])}" if m.get("palette_dominant") else "")
            + "</sub>"
        )
        if m.get("hook"):
            out += ["", f"<sub>Opening line: “{m['hook']}”</sub>"]
        out.append("")
    return "\n".join(out)


def medians(rs: list[dict]) -> dict:
    keys = ["duration_s", "avg_change_s", "visual_changes_per_10s", "motion_mean", "dark_share", "tempo_bpm",
            "hits_per_s", "changes_on_hit", "chance_on_hit", "lufs", "vo_wpm", "speech_share"]
    out = {}
    for k in keys:
        vals = [r["metrics"][k] for r in rs if r["metrics"].get(k) is not None]
        if vals:
            out[k] = {"median": round(st.median(vals), 3), "p25": round(st.quantiles(vals, n=4)[0], 3) if len(vals) > 3 else None,
                      "p75": round(st.quantiles(vals, n=4)[2], 3) if len(vals) > 3 else None, "n": len(vals)}
    return out


def main():
    reels = load()
    by_code = {r["code"]: r for r in reels}
    penny = {}
    for p in sorted((CACHE / "metrics").glob("penny_*.json")):
        penny[p.stem] = metrics_summary(json.loads(p.read_text()))
    # Benchmarks use SaaS launch/explainer reels only, and skip framed or split-screen cuts
    # (breakdown posts, storyboard-vs-final) whose cut and motion numbers describe the frame, not the film.
    core = [r for r in reels if r["notes"].get("category") in ("saas-launch", "saas-explainer")
            and r["metrics"] and r["notes"].get("metrics_ok", True)]
    catalog = {
        "_doc": "Inspiration library of SaaS launch / explainer reels. Built by tools/build_catalog.py; see README.md.",
        "creators": sorted({r["creator"] for r in reels}),
        "count": len(reels),
        "benchmarks_saas": medians(core),
        "penny": penny,
        "reels": sorted(reels, key=lambda r: (-(r["notes"].get("relevance") or 0), -(r["plays"] or 0))),
    }
    (ROOT / "catalog.json").write_text(json.dumps(catalog, indent=1, ensure_ascii=False))

    (ROOT / "reels").mkdir(exist_ok=True)
    for creator in catalog["creators"]:
        rs = [r for r in catalog["reels"] if r["creator"] == creator]
        md = [f"# @{creator}", "", f"{len(rs)} reels, most useful first. Links open the original post.", ""]
        md += [section(r) for r in rs]
        (ROOT / "reels" / f"{creator}.md").write_text("\n".join(md))

    rows = ["# Index", "", "Every reel in the library, most useful first. `rel` is relevance to SaaS launch videos (5 = study this).", "",
            "| rel | reel | creator | what | category | s | change every | BPM | VO | plays | breakdown |", "|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in catalog["reels"]:
        n, m = r["notes"], r["metrics"]
        bd = f"[shots]({r['breakdown']})" if r.get("breakdown") else ""
        rows.append(f"| {n.get('relevance', '–')} | [{r['code']}]({r['url']}) | {r['creator']} | {n.get('title', '')} | {n.get('category', '')} | "
                    f"{fmt(m.get('duration_s'), '', 0)} | {fmt(m.get('avg_change_s'), ' s', 1)} | {fmt(m.get('tempo_bpm'), '', 0)} | "
                    f"{'yes' if m.get('voiceover') else 'no'} | {fmt(r['plays'])} | {bd} |")
    (ROOT / "INDEX.md").write_text("\n".join(rows) + "\n")
    missing = [r["code"] for r in reels if not r["notes"]]
    print(f"{len(reels)} reels, {len(core)} SaaS launch/explainers, {len(missing)} without notes{': ' + ' '.join(missing) if missing else ''}")


if __name__ == "__main__":
    main()

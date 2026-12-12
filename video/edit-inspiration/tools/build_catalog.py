#!/usr/bin/env python3
"""Merge scrape metadata + measured metrics + hand-written notes into the library.

Inputs:  cache/raw/<creator>.json  (apify/instagram-scraper export)
         cache/metrics/<code>.json (tools/analyze_reels.py)
         cache/listen/<code>/listen.json (tools/listen.py, optional)
         notes.yaml                (one entry per reel, written after watching it)
Outputs: catalog.json              (everything, machine-readable; benchmarks per creator and per studio style)
         reels/<creator>.md        (one section per reel, most useful first)
         INDEX.md                  (one table of every reel)
         HOOKS.md                  (every edit posted more than once: each version's first line and its plays)

Nothing from the reels themselves (video, frames, full voiceover scripts) is written here:
the repo is public and those are other people's work. Only links, numbers, a short opening-line quote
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
STYLES = ["kinetic", "essay", "joy", "archive", "founder", "cinematic", "matchcut"]  # the studio's styles (video/studio/tools/styles.json)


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
    e = v.get("edit") or {}
    g = e.get("grade") or {}
    pal = v.get("palette", {})
    dur = m["duration"] or 1
    return {
        "width": m["width"], "height": m["height"], "fps": m["fps"], "duration_s": m["duration"],
        "hard_cuts": len(v.get("cuts", [])),
        "avg_shot_s": v.get("avg_shot_s"),
        "median_shot_s": v.get("median_shot_s"),
        "shot_p10_s": e.get("shot_p10_s"),
        "shot_p90_s": e.get("shot_p90_s"),
        "rapid_share": e.get("rapid_share"),
        "first_half_shot_s": e.get("first_half_shot_s"),
        "second_half_shot_s": e.get("second_half_shot_s"),
        "visual_changes_per_10s": v.get("changes_per_10s"),
        "avg_change_s": v.get("avg_change_s"),
        "motion_mean": v.get("motion_mean"),
        "hold_share": v.get("hold_share"),
        "dark_share": v.get("dark_share"),
        "light_share": v.get("light_share"),
        "flashes_per_10s": round(10 * len(e.get("flash_frames") or []) / dur, 2) if e else None,
        "dips_to_black": len(e.get("dips_to_black") or []) if e else None,
        "whips_per_10s": e.get("whips_per_10s"),
        "ramps": len(e.get("ramp_candidates") or []) if e else None,
        "letterbox_share": e.get("letterbox_share"),
        "saturation": g.get("saturation"),
        "contrast": g.get("contrast"),
        "warmth": g.get("warmth"),
        "teal_orange": g.get("teal_orange"),
        "crushed_blacks": g.get("crushed_blacks"),
        "palette_dominant": [c["hex"] for c in pal.get("dominant", [])[:5]],
        "palette_accents": [c["hex"] for c in pal.get("accents", [])[:4]],
        "tempo_bpm": a.get("tempo_bpm"),
        "onsets_per_s": a.get("onsets_per_s"),
        "hits_per_s": a.get("hits_per_s"),
        "changes_on_hit": a.get("changes_on_hit"),
        "chance_on_hit": a.get("chance_on_hit"),
        "drop_at": a.get("drop_at"),
        "cut_on_drop": a.get("cut_on_drop"),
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


def listened(code: str) -> dict | None:
    p = CACHE / "listen" / code / "listen.json"
    if not p.exists():
        return None
    d = json.loads(p.read_text())
    mu = d.get("music", {})
    sfx = [e for e in d.get("events", []) if e.get("kind") != "music" and e.get("conf", 0) >= 0.35]
    kinds: dict[str, int] = {}
    for e in sfx:
        kinds[e["label"]] = kinds.get(e["label"], 0) + 1
    return {"genre": mu.get("genre"), "mood": mu.get("mood"), "key": mu.get("key"),
            "sfx_per_10s": round(10 * len(sfx) / max(d.get("duration", 1), 1), 2),
            "sfx_kinds": dict(sorted(kinds.items(), key=lambda kv: -kv[1])[:6])}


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
            if code in seen:
                continue
            seen.add(code)
            mp = CACHE / "metrics" / f"{code}.json"
            m = metrics_summary(json.loads(mp.read_text())) if mp.exists() else prev.get(code, {}).get("metrics", {})
            mus = x.get("musicInfo") or {}
            reels.append({
                "code": code,
                "platform": x.get("platform", "instagram"),
                "url": f"https://www.instagram.com/reel/{code}/" if x.get("platform", "instagram") == "instagram" else x.get("url"),
                "creator": raw.stem,  # the profile it was collected from; a collab post's owner can be the partner
                "owner": x.get("ownerUsername") or raw.stem,
                "date": (x.get("timestamp") or "")[:10],
                "aspect": aspect(m.get("width") or x.get("dimensionsWidth") or 9, m.get("height") or x.get("dimensionsHeight") or 16),
                "plays": x.get("videoPlayCount") or x.get("videoViewCount"),
                "likes": x.get("likesCount"),
                "comments": x.get("commentsCount"),
                "music": "original audio" if mus.get("uses_original_audio") is not False else f"{mus.get('song_name')} – {mus.get('artist_name')}",
                "mentions": x.get("mentions") or [],
                "caption": clean_caption(x.get("caption")),
                "metrics": m,
                "sound": listened(code) or prev.get(code, {}).get("sound"),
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
    if isinstance(v, bool):
        return "yes" if v else "no"
    if isinstance(v, float):
        return f"{v:.{nd}f}{unit}"
    if isinstance(v, int) and v >= 10000:
        return f"{v / 1e6:.1f}M" if v >= 1e6 else f"{v / 1e3:.0f}K"
    return f"{v}{unit}"


def section(r: dict) -> str:
    n, m = r["notes"], r["metrics"]
    out = [f"### {n.get('title', r['code'])}", ""]
    out.append(f"[{r['code']}]({r['url']}) · {r['date']} · {r['aspect']} · {fmt(m.get('duration_s'), ' s', 0)} · "
               f"{fmt(r['plays'])} plays · {fmt(r['likes'])} likes · relevance {n.get('relevance', '–')}/5"
               + (f" · **[shot-by-shot breakdown](../{r['breakdown']})**" if r.get("breakdown") else ""))
    out.append("")
    if n.get("repost_of"):
        out += [f"*Re-post of [{n['repost_of']}](https://www.instagram.com/reel/{n['repost_of']}/) - see [HOOKS.md](../HOOKS.md).*", ""]
    if n.get("summary"):
        out += [n["summary"], ""]
    rows = [
        ("Category", n.get("category")),
        ("Studio style", ", ".join(n.get("styles", [])) if n.get("styles") else None),
        ("Structure", n.get("structure")),
        ("Look", n.get("look")),
        ("Type", n.get("type")),
        ("Transitions", n.get("transitions")),
        ("Sound", n.get("sound")),
        ("Hooks", n.get("hook_note")),
        ("Note", n.get("note")),
    ]
    rows = [(k, v) for k, v in rows if v]
    if rows:
        out += ["| | |", "|---|---|"] + [f"| {k} | {v} |" for k, v in rows] + [""]
    if n.get("steal"):
        out += ["**Worth taking:**", ""] + [f"- {s}" for s in n["steal"]] + [""]
    if m:
        pic = (f"a cut every {fmt(m.get('avg_shot_s'), ' s', 2)} (p10 {fmt(m.get('shot_p10_s'), ' s', 2)}, p90 {fmt(m.get('shot_p90_s'), ' s', 2)}), "
               f"{fmt(m.get('whips_per_10s'), '', 1)} whips and {fmt(m.get('flashes_per_10s'), '', 1)} flashes per 10 s, "
               f"saturation {fmt(m.get('saturation'), '', 2)}, contrast {fmt(m.get('contrast'), '', 2)}"
               + (", crushed blacks" if m.get("crushed_blacks") else "") + (", teal and orange" if m.get("teal_orange") else ""))
        snd = (f"{fmt(m.get('tempo_bpm'), ' BPM', 0)}, {fmt(m.get('hits_per_s'), ' hits/s', 2)}, "
               f"{fmt((m.get('changes_on_hit') or 0) * 100, '%', 0)} of changes on a hit (chance {fmt((m.get('chance_on_hit') or 0) * 100, '%', 0)}), "
               + (f"drop at {fmt(m.get('drop_at'), ' s')}{' with a cut on it' if m.get('cut_on_drop') else ''}, " if m.get("drop_at") else "")
               + f"{fmt(m.get('lufs'), ' LUFS')} (range {fmt(m.get('lra'), ' LU')}), "
               + (f"VO {fmt(m.get('vo_wpm'), ' wpm', 0)}" if m.get("voiceover") else "no VO")
               if m.get("audio_in_download") else "audio not in the download")
        if n.get("metrics_ok") is False:  # the numbers describe a frame around the video, not the edit
            out.append(f"<sub>Measured, but not the edit (metrics_ok: false, left out of the benchmarks): {pic} · {snd}</sub>")
        else:
            out.append(f"<sub>Measured: {pic} · {snd}</sub>")
        s = r.get("sound")
        if s:
            out += ["", f"<sub>Heard (tools/listen.py): {s.get('genre')}, {s.get('mood')}, key {s.get('key')}; "
                        f"{s.get('sfx_per_10s')} sound effects per 10 s: {', '.join(f'{k} ×{v}' for k, v in (s.get('sfx_kinds') or {}).items())}</sub>"]
        if m.get("hook"):
            out += ["", f"<sub>Opening line: “{m['hook']}”</sub>"]
        out.append("")
    return "\n".join(out)


BENCH = ["duration_s", "avg_shot_s", "median_shot_s", "shot_p10_s", "shot_p90_s", "rapid_share", "first_half_shot_s",
         "second_half_shot_s", "whips_per_10s", "flashes_per_10s", "letterbox_share", "saturation", "contrast", "warmth",
         "tempo_bpm", "hits_per_s", "changes_on_hit", "chance_on_hit", "lufs", "lra", "vo_wpm", "speech_share"]


def medians(rs: list[dict]) -> dict:
    out = {"n": len(rs)}
    for k in BENCH:
        vals = [r["metrics"][k] for r in rs if isinstance(r["metrics"].get(k), (int, float)) and not isinstance(r["metrics"].get(k), bool)]
        if vals:
            out[k] = {"median": round(st.median(vals), 3), "p25": round(st.quantiles(vals, n=4)[0], 3) if len(vals) > 3 else None,
                      "p75": round(st.quantiles(vals, n=4)[2], 3) if len(vals) > 3 else None, "n": len(vals)}
    for k in ("crushed_blacks", "teal_orange", "cut_on_drop"):
        vals = [r["metrics"][k] for r in rs if isinstance(r["metrics"].get(k), bool)]
        if vals:
            out[k + "_share"] = round(sum(vals) / len(vals), 2)
    return out


def hooks_md(reels: list[dict]) -> str:
    by = {r["code"]: r for r in reels}
    groups: dict[str, list[dict]] = {}
    for r in reels:
        root = r["notes"].get("repost_of")
        if root and root in by:
            groups.setdefault(root, [by[root]]).append(r)
    L = ["# Hooks: the same edit, posted more than once", "",
         "The story channels post one edit several times with a different first line or caption. Same picture, same music, "
         "same length - so the difference in plays is the hook (and luck). Every group below is one edit; the first row is the "
         "version with the most plays. Opening lines are the first sentence of the voiceover (Whisper), captions are cut short.", ""]
    rows = []
    for root, rs in groups.items():
        rs = sorted({r["code"]: r for r in rs}.values(), key=lambda r: -(r["plays"] or 0))
        top, low = rs[0]["plays"] or 0, rs[-1]["plays"] or 1
        rows.append((top / max(low, 1), root, rs))
    for ratio, root, rs in sorted(rows, key=lambda x: -x[0]):
        n = by[root]["notes"]
        L += [f"## {n.get('title', root)}", "", f"@{rs[0]['creator']} · {len(rs)} versions · best/worst plays ×{ratio:.0f}", "",
              "| plays | reel | date | opening line | caption |", "|---|---|---|---|---|"]
        for r in rs:
            hk = (r["metrics"].get("hook") or "–").replace("|", "/")
            cap = (r["caption"][:90] + ("…" if len(r["caption"]) > 90 else "")).replace("|", "/")
            L.append(f"| {fmt(r['plays'])} | [{r['code']}]({r['url']}) | {r['date']} | {hk} | {cap} |")
        if n.get("hook_note"):
            L += ["", n["hook_note"]]
        L.append("")
    return "\n".join(L)


def main():
    reels = load()
    ours = {}
    for p in sorted((CACHE / "metrics").glob("studio_*.json")):
        ours[p.stem] = metrics_summary(json.loads(p.read_text()))
    # Benchmarks skip re-posts (they would count one edit several times) and reels whose numbers describe a frame
    # around the video (split screens, timelines, single held shots with a caption) rather than the edit.
    core = [r for r in reels if r["metrics"] and r["notes"].get("metrics_ok", True) and not r["notes"].get("repost_of")
            and (r["notes"].get("relevance") or 0) >= 3]
    creators = sorted({r["creator"] for r in reels})
    catalog = {
        "_doc": "Inspiration library of edited reels (video editing: cutting, pacing, grade, type, sound). Built by tools/build_catalog.py; see README.md.",
        "creators": creators,
        "count": len(reels),
        "benchmarks": {
            "all": medians(core),
            "by_creator": {c: medians([r for r in core if r["creator"] == c]) for c in creators},
            "by_style": {s: medians([r for r in core if s in (r["notes"].get("styles") or [])]) for s in STYLES},
        },
        "ours": ours,
        "reels": sorted(reels, key=lambda r: (-(r["notes"].get("relevance") or 0), -(r["plays"] or 0))),
    }
    (ROOT / "catalog.json").write_text(json.dumps(catalog, indent=1, ensure_ascii=False))

    (ROOT / "reels").mkdir(exist_ok=True)
    for stale in (ROOT / "reels").glob("*.md"):
        if stale.stem not in creators:
            stale.unlink()
    for creator in creators:
        rs = [r for r in catalog["reels"] if r["creator"] == creator]
        b = catalog["benchmarks"]["by_creator"][creator]
        g = lambda k, nd=2, u="": fmt((b.get(k) or {}).get("median"), u, nd)  # noqa: E731
        md = [f"# @{creator}", "", f"{len(rs)} reels, most useful first. Links open the original post.", "",
              f"Medians of the studied reels ({b['n']}): {g('duration_s', 0, ' s')} long, a cut every {g('avg_shot_s', 2, ' s')}, "
              f"{g('whips_per_10s', 1)} whips per 10 s, saturation {g('saturation')}, {g('tempo_bpm', 0, ' BPM')}, "
              f"VO {g('vo_wpm', 0, ' wpm')}, {g('lufs', 1, ' LUFS')} with a loudness range of {g('lra', 1, ' LU')}.", ""]
        md += [section(r) for r in rs]
        (ROOT / "reels" / f"{creator}.md").write_text("\n".join(md))

    rows = ["# Index", "", "Every reel in the library, most useful first. `rel` is relevance to video editing (5 = study this); "
            "`style` is the studio style it teaches (video/studio/tools/styles.json). Re-posts of one edit are marked ↻ and grouped in "
            "[HOOKS.md](HOOKS.md).", "",
            "| rel | reel | creator | what | style | s | cut every | BPM | VO wpm | plays | breakdown |", "|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in catalog["reels"]:
        n, m = r["notes"], r["metrics"]
        bd = f"[shots]({r['breakdown']})" if r.get("breakdown") else ""
        rows.append(f"| {n.get('relevance', '–')} | [{r['code']}]({r['url']}) | {r['creator']} | {'↻ ' if n.get('repost_of') else ''}{n.get('title', '')} | "
                    f"{', '.join(n.get('styles') or [])} | {fmt(m.get('duration_s'), '', 0)} | {fmt(m.get('avg_shot_s'), ' s', 2)} | "
                    f"{fmt(m.get('tempo_bpm'), '', 0)} | {fmt(m.get('vo_wpm'), '', 0) if m.get('voiceover') else '–'} | {fmt(r['plays'])} | {bd} |")
    (ROOT / "INDEX.md").write_text("\n".join(rows) + "\n")
    (ROOT / "HOOKS.md").write_text(hooks_md(reels))
    missing = [r["code"] for r in reels if not r["notes"]]
    print(f"{len(reels)} reels from {len(creators)} creators, {len(core)} in the benchmarks, "
          f"{sum(1 for r in reels if r['notes'].get('repost_of'))} re-posts, {len(missing)} without notes{': ' + ' '.join(missing) if missing else ''}")


if __name__ == "__main__":
    main()

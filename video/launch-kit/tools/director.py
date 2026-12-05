#!/usr/bin/env python3
"""The director: picks the film's style, so no two films in a row look or sound the same.

It chooses a look from tools/looks.json, varies it with one or two remixes (another accent, cut, score, entrance or
mark that still fits the look), and picks reels from the inspiration library to study for this film: reels whose
style tags suit the look, that recent films have not used, plus one wildcard from another kind of film to borrow a
single move from. It never repeats the look of the last film, and avoids the one before it.

    python3 tools/director.py <slug>                 # what it would choose (changes nothing)
    python3 tools/director.py <slug> --write         # write the choice into the spec as "style", record it
    python3 tools/director.py <slug> --look riso     # force a look (the remixes and reels are still chosen)
    python3 tools/director.py <slug> --seed 7        # another roll of the dice
    python3 tools/director.py --history              # the films so far and their styles

Choosing: every look gets a score from how well it fits the product (its "fit" words found in the spec's
description, product name and tagline), how fresh it is (never used: +2; used two films ago: −2; three films ago:
−1; the last film's look is out), and a seeded random jitter, so the same slug and seed always give the same answer.
The history lives in projects/history.json.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import zlib
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT.parent / "inspiration"
HISTORY = ROOT / "projects/history.json"
REMIXABLE = ("accent", "cut", "score", "enter", "mark")


def load_looks() -> dict:
    return {k: v for k, v in json.loads((ROOT / "tools/looks.json").read_text()).items() if not k.startswith("_")}


def load_history() -> list[dict]:
    return json.loads(HISTORY.read_text())["films"] if HISTORY.exists() else []


def words_of(spec: dict) -> set[str]:
    text = " ".join(str(spec.get(k, "")) for k in ("_doc", "product", "tagline", "description", "category"))
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def pick_look(spec: dict, looks: dict, past: list[dict], rng: random.Random, force: str | None) -> tuple[str, list[str]]:
    if force:
        if force not in looks:
            sys.exit(f"unknown look {force!r}: one of {', '.join(looks)}")
        return force, ["forced"]
    words = words_of(spec)
    recent = [f["look"] for f in past[-3:]][::-1]  # most recent first
    best, why_best, top = None, [], -1e9
    for name, lk in looks.items():
        if recent and name == recent[0]:
            continue  # never the same look twice in a row
        hits = sorted(w for w in lk.get("fit", []) if any(t.startswith(w) for t in words))  # "budgeting" fits "budget"
        s = min(3, len(hits))
        why = [f"fits: {', '.join(hits)}"] if hits else []
        if name not in [f["look"] for f in past]:
            s += 2
            why.append("not used yet")
        elif name in recent[1:2]:
            s -= 2
        elif name in recent[2:3]:
            s -= 1
        s += rng.random() * 1.5
        if s > top:
            best, why_best, top = name, why, s
    return best, why_best


def remix(name: str, lk: dict, past: list[dict], rng: random.Random) -> dict:
    """One or two departures from the look's defaults, preferring values the last film did not use."""
    options = {k: [v for v in vs if v != lk.get(k)] for k, vs in (lk.get("remix") or {}).items() if k in REMIXABLE}
    options = {k: v for k, v in options.items() if v}
    if not options:
        return {}
    last = past[-1] if past else {}
    last_vals = {**{k: last.get("defaults", {}).get(k) for k in REMIXABLE}, **(last.get("overrides") or {})}
    keys = sorted(options)
    rng.shuffle(keys)
    out = {}
    for k in keys[: rng.choice((1, 2))]:
        fresh = [v for v in options[k] if v != last_vals.get(k)] or options[k]
        out[k] = rng.choice(fresh)
    return out


def load_reels() -> list[dict]:
    try:
        import yaml
    except ImportError:
        return []
    notes_path, cat_path = LIB / "notes.yaml", LIB / "catalog.json"
    if not notes_path.exists():
        return []
    notes = yaml.safe_load(notes_path.read_text()) or {}
    plays = {}
    if cat_path.exists():
        plays = {r["code"]: r.get("plays") or 0 for r in json.loads(cat_path.read_text()).get("reels", [])}
    out = []
    for code, n in notes.items():
        out.append({"code": code, "plays": plays.get(code, 0), **n})
    return out


def pick_reels(lk: dict, reels: list[dict], past: list[dict], rng: random.Random) -> tuple[list[dict], dict | None]:
    used = {c for f in past[-3:] for c in f.get("reels", [])}
    keys = lk.get("reels", [])

    def match(r):
        return sum(1 for t in (r.get("style") or []) if any(k in t for k in keys))

    pool = [r for r in reels if r["code"] not in used and r.get("category") in ("saas-launch", "ui-showcase", "brand-promo")]
    scored = sorted(pool, key=lambda r: (-(match(r) * 2 + (r.get("relevance") or 0) + rng.random() * 1.5), -r["plays"]))
    picks = [r for r in scored if match(r) > 0][:3]
    for r in scored:  # fill up with the most relevant launch reels
        if len(picks) >= 3:
            break
        if r not in picks and r.get("category") == "saas-launch":
            picks.append(r)
    # a wildcard: a different kind of film (UI showcase, brand promo), to borrow one move from
    wild = [r for r in pool if r not in picks and r.get("category") != "saas-launch" and (r.get("relevance") or 0) >= 3]
    return picks, (rng.choice(wild) if wild else None)


def brief(slug: str, name: str, why: list[str], lk: dict, over: dict, picks: list[dict], wild: dict | None) -> str:
    lines = [f"Style for {slug}: {name}" + (f"  ({'; '.join(why)})" if why else "")]
    if over:
        lines.append("  remix: " + ", ".join(f"{k} {lk.get(k)} → {v}" for k, v in over.items()))
    lines.append(f"  {lk.get('about', '')}")
    lines.append("")
    lines.append("Study these reels (python3 video/inspiration/tools/library.py study <code>), take moves, not shots:")
    for r in picks + ([wild] if wild else []):
        tag = "  wildcard, borrow one move:" if r is wild else " "
        bd = LIB / "breakdowns" / f"{r['code']}.md"
        lines.append(f"{tag} {r['code']}  {r.get('title', '')}" + (f"  · breakdown: video/inspiration/breakdowns/{bd.name}" if bd.exists() else ""))
        for s in (r.get("steal") or [])[:2]:
            lines.append(f"      steal: {s}")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("slug", nargs="?")
    ap.add_argument("--write", action="store_true", help="write the choice into the spec and record it")
    ap.add_argument("--look", help="force this look")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--history", action="store_true")
    a = ap.parse_args()

    films = load_history()
    if a.history or not a.slug:
        for f in films:
            print(f"{f['date']}  {f['slug']:<16} {f['look']:<10} {json.dumps(f.get('overrides') or {})}  reels: {' '.join(f.get('reels', []))}")
        if not films:
            print("no films yet")
        return

    spec_path = ROOT / "projects" / a.slug / "spec.json"
    spec = json.loads(spec_path.read_text())
    looks = load_looks()
    past = [f for f in films if f["slug"] != a.slug]  # re-running a film replaces its own entry
    rng = random.Random(zlib.crc32(f"{a.slug}:{a.seed}".encode()))

    name, why = pick_look(spec, looks, past, rng, a.look)
    lk = looks[name]
    over = remix(name, lk, past, rng)
    picks, wild = pick_reels(lk, load_reels(), past, rng)
    print(brief(a.slug, name, why, lk, over, picks, wild))

    if a.write:
        spec["style"] = {"look": name, **over}
        spec_path.write_text(json.dumps(spec, indent=2, ensure_ascii=False) + "\n")
        entry = {"slug": a.slug, "date": date.today().isoformat(), "look": name, "overrides": over,
                 "defaults": {k: lk.get(k) for k in REMIXABLE}, "reels": [r["code"] for r in picks] + ([wild["code"]] if wild else [])}
        HISTORY.write_text(json.dumps({"_doc": "Films made with the kit and the style each got (tools/director.py reads it to avoid repeats).",
                                       "films": past + [entry]}, indent=2) + "\n")
        print(f"\nwrote \"style\" into {spec_path.relative_to(ROOT)} and recorded it in {HISTORY.relative_to(ROOT)}")
        print(f"next: python3 tools/kit.py {a.slug} estimate, then plan and stills to see it")


if __name__ == "__main__":
    main()

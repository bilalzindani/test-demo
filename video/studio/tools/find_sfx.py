#!/usr/bin/env python3
"""Find a sound effect, listen to the candidates, keep the best one.

The split follows the "sound engineer" tools in the library's reel Dg5miA1BVhn: one finds the sounds, one listens
to them, one puts them on the frame. Placing is the render's job (render.py); this tool does the first two.

    search   asks Openverse (api.openverse.org) for CC0 sounds only: Freesound, Wikimedia and others, millions of
             recordings. Every result's licence is checked again here; anything that is not CC0 is dropped.
    rank     CLAP, the model tools/listen.py uses, scores every candidate against your words. Our own assets/sfx
             are scored too, so you see whether the library already has the sound.
    take     copies a winner into assets/sfx/<key>.wav (48 kHz stereo, the silence before it trimmed, peak -1 dBFS),
             adds its credit row to assets/sfx/CREDITS.md and its alignment to assets/sfx/added.json, which
             plan.py reads. Then "key": "<key>" works in an edit's "sfx" list.

    python3 tools/find_sfx.py search "a short airy swipe whoosh" [--n 40] [--max 4] [--min 0.05] [--no-ours]
    python3 tools/find_sfx.py take 1 whoosh_airy          # 1 = rank in the last search (or an Openverse id)
    python3 tools/find_sfx.py rank "a soft click" a.wav b.mp3 ...

search writes cache/sfx_search/<words>/: the downloads, results.json, and audition.wav (the top five, one after
another with a gap) to listen to before you take one. CLAP has heard a lot of sound but it is not an ear: listen.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
SFX = ROOT / "assets/sfx"
CACHE = ROOT / "cache/sfx_search"
LAST = CACHE / "last.json"
ADDED = SFX / "added.json"
SR = 48000
API = "https://api.openverse.org/v1/audio/"
UA = {"User-Agent": "studio-find-sfx/1.0"}

sys.path.insert(0, str(ROOT.parent / "edit-inspiration/tools"))


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:60] or "sound"


def decode(path: Path, max_s: float | None = None) -> np.ndarray:
    """Any file ffmpeg reads -> float32 stereo at 48 kHz."""
    cmd = ["ffmpeg", "-v", "error", "-i", str(path)] + (["-t", str(max_s)] if max_s else []) + \
          ["-f", "f32le", "-ac", "2", "-ar", str(SR), "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def trim(y: np.ndarray, rel_db: float = -40.0, pre: float = 0.004) -> np.ndarray:
    """Cut the silence before the sound (keeping a few ms) and after it, then fade the tail."""
    if not len(y):
        return y
    m = np.abs(y).max(1)
    thr = m.max() * 10 ** (rel_db / 20)
    on = np.flatnonzero(m > thr)
    if not len(on):
        return y
    a = max(0, on[0] - int(pre * SR))
    tail = np.flatnonzero(m > m.max() * 10 ** (-50 / 20))
    b = min(len(y), tail[-1] + int(0.03 * SR))
    y = y[a:b].copy()
    f = min(len(y), int(0.02 * SR))
    y[-f:] *= np.linspace(1, 0, f)[:, None]
    return y


def peak_at(y: np.ndarray) -> float:
    w = int(0.02 * SR)
    e = np.convolve((y ** 2).mean(1), np.ones(w) / w, "same")
    return float(np.argmax(e) / SR)


def get_json(url: str) -> dict:
    """Openverse without a key allows a few requests a minute: on 429 wait what it asks (at most 60 s), up to 3 times."""
    import time
    import urllib.error
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 3:
                raise
            wait = min(60, int(e.headers.get("Retry-After") or 20))
            print(f"  openverse asks to wait {wait} s")
            time.sleep(wait)
    return {}


FILLER = {"a", "an", "the", "of", "and", "with", "short", "long", "soft", "hard", "quick", "fast", "slow", "small", "big",
          "little", "light", "heavy", "airy", "subtle", "clean", "nice", "good", "sound", "effect", "sfx"}


def keywords(words: str) -> str:
    """Openverse matches titles and tags: the nouns carry the search, the adjectives are for CLAP."""
    k = [w for w in re.findall(r"[a-z]+", words.lower()) if w not in FILLER]
    return " ".join(k[-2:]) or words


def openverse(q: str, n: int, lo: float, hi: float) -> list[dict]:
    out, page = [], 1
    while len(out) < n and page <= 4:
        url = API + "?" + urllib.parse.urlencode({"q": q, "license": "cc0", "page_size": 20, "page": page, "mature": "false"})
        try:
            res = get_json(url).get("results", [])
        except Exception as e:  # noqa: BLE001
            print(f"  openverse page {page}: {e}")
            break
        if not res:
            break
        for r in res:
            d = (r.get("duration") or 0) / 1000
            if r.get("license") != "cc0" or not r.get("url"):
                continue
            if d and not (lo <= d <= hi):
                continue
            out.append(r)
        page += 1
    return out[:n]


def fetch(url: str, dst: Path) -> bool:
    if dst.exists() and dst.stat().st_size > 1000:
        return True
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
            dst.write_bytes(r.read())
        return True
    except Exception as e:  # noqa: BLE001
        print(f"  skip {url[:70]}: {e}")
        return False


def score(words: str, clips: list[np.ndarray]) -> np.ndarray:
    """Cosine similarity between the words and each sound (CLAP, 48 kHz mono, at most 7 s of each)."""
    import listen  # edit-inspiration/tools/listen.py: the same CLAP model the library is labelled with
    t = listen.text_emb([words])
    a = listen.audio_emb([c.mean(1)[: 7 * SR].astype(np.float32) for c in clips])
    return (a @ t.T)[:, 0]


def table(rows: list[dict], k: int = 12) -> None:
    print(f"\n  {'#':>2}  {'score':>5}  {'z':>5}  {'sec':>4}  {'from':<10} title (creator)")
    for i, r in enumerate(rows[:k], 1):
        print(f"  {i:>2}  {r['score']:5.3f}  {r['z']:+5.2f}  {r['dur']:4.1f}  {r['from']:<10} {r['title'][:52]} ({r['creator'][:20]})")


def ranked(words: str, cands: list[dict]) -> list[dict]:
    s = score(words, [c.pop("_y") for c in cands])
    z = (s - s.mean()) / (s.std() + 1e-9)
    for c, si, zi in zip(cands, s, z):
        c["score"], c["z"] = round(float(si), 4), round(float(zi), 2)
    return sorted(cands, key=lambda c: -c["score"])


def audition(rows: list[dict], dst: Path, k: int = 5) -> None:
    gap = np.zeros((int(0.6 * SR), 2), np.float32)
    parts = []
    for r in rows[:k]:
        y = trim(decode(Path(r["file"]), 6))
        parts += [y / (np.abs(y).max() + 1e-9) * 0.7, gap]
    if parts:
        sf.write(dst, np.concatenate(parts), SR, subtype="PCM_16")


def cmd_search(a) -> None:
    words = a.words
    d = CACHE / slug(words)
    d.mkdir(parents=True, exist_ok=True)
    print(f"searching Openverse (CC0 only) for {words!r}")
    q = a.query or keywords(words)
    found = openverse(q, a.n, a.min, a.max)
    if len(found) < a.n // 2 and " " in q:
        more = openverse(q.split()[-1], a.n, a.min, a.max)
        found += [r for r in more if r["id"] not in {x["id"] for x in found}][: a.n - len(found)]
    print(f"  searched {q!r}: {len(found)} CC0 results between {a.min} and {a.max} s")
    cands = []
    for r in found:
        ext = (r.get("filetype") or Path(urllib.parse.urlsplit(r["url"]).path).suffix.lstrip(".") or "mp3")[:4]
        f = d / f"{r['id']}.{ext}"
        if not fetch(r["url"], f):
            continue
        try:
            y = trim(decode(f, 8))
        except subprocess.CalledProcessError:
            continue
        if len(y) < int(0.03 * SR):
            continue
        cands.append({"id": r["id"], "file": str(f), "title": r.get("title") or "untitled", "creator": r.get("creator") or "unknown",
                      "from": r.get("source") or r.get("provider") or "openverse", "landing": r.get("foreign_landing_url") or r["url"],
                      "license": "CC0-1.0", "dur": round(len(y) / SR, 2), "_y": y})
    if not a.no_ours:
        for p in sorted(SFX.glob("*.wav")):
            y = trim(sf.read(p, always_2d=True)[0].astype(np.float32))
            cands.append({"id": p.stem, "file": str(p), "title": p.stem, "creator": "assets/sfx", "from": "ours",
                          "landing": "", "license": "CC0-1.0", "dur": round(len(y) / SR, 2), "_y": y})
    if not cands:
        sys.exit("nothing to rank")
    rows = ranked(words, cands)
    table(rows, a.show)
    (d / "results.json").write_text(json.dumps({"words": words, "rows": rows}, indent=1))
    LAST.write_text(json.dumps({"words": words, "dir": str(d)}))
    audition([r for r in rows if r["from"] != "ours"], d / "audition.wav")
    best_ours = next((i for i, r in enumerate(rows, 1) if r["from"] == "ours"), None)
    print(f"\n  listen: {d / 'audition.wav'} (the top five found, in order)")
    if best_ours:
        print(f"  our library's closest: #{best_ours} {rows[best_ours - 1]['id']}")
    print("  keep one: python3 tools/find_sfx.py take <#> <key>")


def licence_on_page(url: str) -> bool | None:
    """Openverse's index can be stale: look for the CC0 deed on the sound's own page (Freesound, Wikimedia...)."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
            html = r.read().decode("utf-8", "replace")
    except Exception:  # noqa: BLE001
        return None
    return "publicdomain/zero" in html


def cmd_take(a) -> None:
    if not LAST.exists():
        sys.exit("search first")
    res = json.loads((Path(json.loads(LAST.read_text())["dir"]) / "results.json").read_text())
    rows = res["rows"]
    r = rows[int(a.which) - 1] if a.which.isdigit() and int(a.which) <= len(rows) else next((x for x in rows if x["id"] == a.which), None)
    if not r:
        sys.exit(f"{a.which}: not in the last search")
    if r["from"] == "ours":
        sys.exit(f"that is already ours: \"key\": \"{r['id']}\"")
    if r["license"] != "CC0-1.0":
        sys.exit("only CC0 sounds go into assets/sfx")
    ok = licence_on_page(r["landing"])
    if ok is False:
        sys.exit(f"the source page does not show CC0 any more: {r['landing']}")
    if ok is None:
        print(f"  could not open {r['landing']} to check the licence again; Openverse lists it as CC0")
    key = slug(a.key).replace("-", "_")
    dst = SFX / f"{key}.wav"
    if dst.exists() and not a.force:
        sys.exit(f"{dst.name} exists (--force to replace)")
    y = trim(decode(Path(r["file"]), a.max))
    y = y / (np.abs(y).max() + 1e-9) * 10 ** (-1 / 20)
    sf.write(dst, y, SR, subtype="PCM_16")
    pk = peak_at(y)
    align = "peak" if pk > 0.12 else "onset"
    meta = json.loads(ADDED.read_text()) if ADDED.exists() else {}
    meta[key] = {"align": align, "over": a.over, "words": res["words"], "title": r["title"], "creator": r["creator"],
                 "source": r["landing"], "license": r["license"]}
    ADDED.write_text(json.dumps(meta, indent=1, ensure_ascii=False) + "\n")
    credits = SFX / "CREDITS.md"
    row = f"| `{key}` | {r['title']} | {r['creator']} | {r['from'].capitalize()} via Openverse | [{urllib.parse.urlsplit(r['landing']).netloc}{urllib.parse.urlsplit(r['landing']).path}]({r['landing']}) | CC0-1.0 |"
    txt = credits.read_text()
    txt = "\n".join(l for l in txt.split("\n") if not l.startswith(f"| `{key}` |"))
    credits.write_text(txt.rstrip("\n") + "\n" + row + "\n")
    print(f"{dst.relative_to(ROOT)}: {len(y) / SR:.2f} s, loudest at {pk:.2f} s -> align \"{align}\", over {a.over} dB")
    print(f"credit added to assets/sfx/CREDITS.md. Use it: {{\"at\": ..., \"key\": \"{key}\"}}")


def cmd_rank(a) -> None:
    cands = [{"id": Path(f).name, "file": f, "title": Path(f).name, "creator": "", "from": "file", "landing": "",
              "license": "?", "dur": 0.0, "_y": trim(decode(Path(f), 8))} for f in a.files]
    for c in cands:
        c["dur"] = round(len(c["_y"]) / SR, 2)
    table(ranked(a.words, cands), len(cands))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("search")
    p.add_argument("words", help="what it should sound like, in plain words: CLAP ranks by these")
    p.add_argument("--query", help="the Openverse search words, if different (it matches titles and tags)")
    p.add_argument("--n", type=int, default=40, help="how many CC0 results to download and rank")
    p.add_argument("--min", type=float, default=0.05)
    p.add_argument("--max", type=float, default=4.0, help="longest sound to consider, seconds")
    p.add_argument("--show", type=int, default=12)
    p.add_argument("--no-ours", action="store_true", help="leave assets/sfx out of the ranking")
    p.set_defaults(fn=cmd_search)
    p = sub.add_parser("take")
    p.add_argument("which", help="the rank number in the last search, or an Openverse id")
    p.add_argument("key", help="the name it gets in assets/sfx")
    p.add_argument("--over", type=float, default=-2.0, help="where it sits against the bed by default, dB")
    p.add_argument("--max", type=float, default=6.0, help="keep at most this many seconds")
    p.add_argument("--force", action="store_true")
    p.set_defaults(fn=cmd_take)
    p = sub.add_parser("rank")
    p.add_argument("words")
    p.add_argument("files", nargs="+")
    p.set_defaults(fn=cmd_rank)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()

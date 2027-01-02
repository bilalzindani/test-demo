#!/usr/bin/env python3
"""Real music for the edits: find it, keep it in the library, pick the track and the window for a project.

The studio never generates music. Every bed is a recorded track from assets/music (public domain or CC BY), or a
song the user brings. This tool fills that library and chooses from it.

    fingerprint  what each style's music sounds like: CLAP embeddings of the music under the library's reels (their
                 music stems when a voice talks over them), averaged per style. Saved in assets/music/fingerprints.json.
                 Run it again after adding reels to the library, then `refit`.
    search       candidates from three sources, ranked by how close they sound to a style's fingerprint, times how much
                 of them CLAP hears as the style's genres (GENRES), and by your words if you give some:
                   incompetech  Kevin MacLeod's catalogue, ~1,400 tracks with genre, mood and BPM (CC BY 4.0)
                   freepd       the FreePD.com catalogue, mirrored on archive.org after the site closed (CC0)
                   openverse    Jamendo, Freesound, ccMixter and others through api.openverse.org: CC0 and CC BY only
                 Writes cache/music_search/<words>/results.json and audition.wav (the best 12 s of the top five).
    take         copies a candidate into assets/music/<key>.mp3 (160 kbps, or 128 if the source is), reads its beats, bars, energy, drops and
                 stops, scores it against every style and writes its credit line. Then "music": {"track": "<key>"}.
    rank         scores local files against a style (a song the user brings, say).
    list         the library, with each track's score per style and the genres CLAP hears in it.
    pick         the best track and window for a style and a length: what the planner does when edit.json names none.
                 Score: fingerprint fit × (0.5 + genre fit) × tempo fit (half or double time allowed), plus a bonus
                 for the size of the drop when the edit needs one on a set beat.
    refit        re-scores every library track against the current fingerprints (--analyse: and re-reads its grid).

    python3 tools/find_music.py fingerprint [--styles collage]
    python3 tools/find_music.py search --style kinetic ["dark trap beat"] [--source incompetech,freepd,openverse]
    python3 tools/find_music.py take 3 lewis-and-dekalb [--styles kinetic,archive]
    python3 tools/find_music.py list [--style joy]
    python3 tools/find_music.py pick daylife --beats 32 --drop-beat 24

Licences: CC0 needs nothing; CC BY needs the credit line (library.json "credit") in the post's caption or
description. post.py writes it for you. CC BY-SA, NC and ND tracks are never taken: a video cut to music is an
adaptation, so SA would bind the reel and NC or ND forbid it.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
INSP = ROOT.parent / "edit-inspiration"
LIB = ROOT / "assets/music"
LIBJSON = LIB / "library.json"
FPJSON = LIB / "fingerprints.json"
CREDITS = LIB / "CREDITS.md"
CACHE = ROOT / "cache/music_search"
EMB = CACHE / "emb"
LAST = CACHE / "last.json"
SR = 48000          # CLAP's rate
WIN, HOP = 10.0, 5.0  # CLAP windows
UA = {"User-Agent": "studio-find-music/1.0"}

sys.path.insert(0, str(INSP / "tools"))
sys.path.insert(0, str(TOOLS))

INCOMPETECH = "https://incompetech.com/music/royalty-free/"
FREEPD = "https://archive.org/metadata/freepd"
OPENVERSE = "https://api.openverse.org/v1/audio/"

# what each style asks of a track before CLAP listens: Incompetech feels and genres, FreePD folders, search words
HINTS = {
    "kinetic":   {"feel": ["Aggressive", "Driving", "Intense", "Action"], "genre": ["Electronica", "Urban", "Rock", "Unclassifiable", "Pop"],
                  "folders": ["electronic", "epic"], "words": "dark trap beat with heavy 808 bass, hard hitting"},
    "daylife":   {"feel": ["Bouncy", "Grooving", "Bright", "Driving"], "genre": ["Unclassifiable", "Urban", "Funk", "Electronica", "Pop"],
                  "folders": ["upbeat", "electronic"], "words": "bouncy hip hop beat, upbeat rap instrumental"},
    "joy":       {"feel": ["Bright", "Bouncy", "Uplifting", "Grooving"], "genre": ["Pop", "Funk", "Disco", "Electronica", "Latin"],
                  "folders": ["upbeat", "comedy"], "words": "happy bright upbeat pop groove"},
    "archive":   {"feel": ["Dark", "Mysterious", "Driving", "Suspenseful", "Grooving"], "genre": ["Unclassifiable", "Electronica", "Soundtrack", "Modern"],
                  "folders": ["scoring", "electronic", "misc"], "words": "dark lofi hip hop beat, tense documentary"},
    "founder":   {"feel": ["Driving", "Mysterious", "Dark", "Intense"], "genre": ["Unclassifiable", "Electronica", "Soundtrack"],
                  "folders": ["scoring", "electronic"], "words": "tense driving drill beat, dark and serious"},
    "essay":     {"feel": ["Grooving", "Relaxed", "Mysterious", "Dark"], "genre": ["Unclassifiable", "Electronica", "Jazz", "Funk"],
                  "folders": ["misc", "upbeat", "electronic"], "words": "lofi hip hop beat, chill and dark"},
    "cinematic": {"feel": ["Calming", "Somber", "Mysterious", "Epic", "Uplifting"], "genre": ["Soundtrack", "Contemporary", "Modern", "Electronica"],
                  "folders": ["epic", "romantic", "scoring"], "words": "cinematic ambient, emotional and spacious"},
    "room":      {"feel": ["Mysterious", "Grooving", "Relaxed", "Calming"], "genre": ["Urban", "Electronica", "Unclassifiable"],
                  "folders": ["electronic", "misc"], "words": "dreamy drill beat, soft and atmospheric, under a voice"},
    "collage":   {"feel": ["Driving", "Mysterious", "Dark", "Intense", "Suspenseful"], "genre": ["Urban", "Electronica", "Unclassifiable", "Soundtrack"],
                  "folders": ["scoring", "electronic"], "words": "tense drill beat, dark and mysterious, under a story"},
    "tabletop":  {"feel": ["Dark", "Mysterious", "Somber", "Suspenseful"], "genre": ["Unclassifiable", "Electronica", "Soundtrack", "Modern"],
                  "folders": ["scoring", "electronic", "misc"], "words": "dark slow lofi beat with a deep bass, sad and tense, under a story"},
    "manifesto": {"feel": ["Driving", "Dark", "Intense", "Mysterious"], "genre": ["Urban", "Electronica", "Unclassifiable", "Soundtrack"],
                  "folders": ["electronic", "scoring"], "words": "dark energetic lofi drill beat, under a speech"},
}

# the genres each style's music is, in listen.py's CLAP vocabulary, weighted: what the library reels run on (listen.py
# on each style's most played reels) and the styles.json "music" line. A track's genre fit is how much of it CLAP hears
# as these genres; the fingerprint alone heard dreamy lofi as close to drill, since both are dark beats under a voice.
GENRES = {
    "kinetic":   {"trap": 0.35, "phonk": 0.35, "drill": 0.3},
    "daylife":   {"hip hop": 0.4, "trap": 0.35, "drill": 0.25},
    "joy":       {"pop": 0.4, "house": 0.3, "edm": 0.15, "hip hop": 0.15},
    "archive":   {"lofi": 0.5, "jazz": 0.2, "drill": 0.2, "ambient": 0.1},
    "founder":   {"drill": 0.45, "trap": 0.15, "ambient": 0.2, "cinematic": 0.2},
    "essay":     {"lofi": 0.55, "drill": 0.2, "phonk": 0.15, "hip hop": 0.1},
    "cinematic": {"cinematic": 0.35, "ambient": 0.25, "piano": 0.2, "trailer": 0.2},
    "room":      {"drill": 0.5, "phonk": 0.3, "slowed reverb": 0.1, "rnb": 0.1},  # eightsenses: drill/phonk, mood dreamy
    "collage":   {"drill": 0.55, "trap": 0.15, "lofi": 0.15, "trailer": 0.15},  # earn.edits: drill .25-.91, mood tense
    "tabletop":  {"lofi": 0.6, "rnb": 0.1, "cinematic": 0.15, "trailer": 0.15},  # DhkwEIAPfDj: lofi .78, rnb .19, dark and sad
    "manifesto": {"lofi": 0.5, "drill": 0.35, "hip hop": 0.15},  # DhqMBV-yqkB: lofi .58, drill .26, energetic and dark
}


def genre_probs(e: np.ndarray) -> tuple[list[str], np.ndarray]:
    """Per window, CLAP's probability over listen.py's genre labels (as listen.describe_music reads a song)."""
    import listen
    keys = list(listen.MUSIC_GENRES)
    global _GT
    if "_GT" not in globals():
        _GT = listen.text_emb(list(listen.MUSIC_GENRES.values()))
    lg = 100 * e @ _GT.T
    p = np.exp(lg - lg.max(1, keepdims=True))
    return keys, p / p.sum(1, keepdims=True)


def genre_fit(keys: list[str], p: np.ndarray, style: str) -> np.ndarray:
    """Per window: the share of the track CLAP hears as the style's genres (0-1)."""
    w = GENRES.get(style, {})
    return sum(p[:, keys.index(g)] for g in w) if w else np.zeros(len(p))


# ---------------------------------------------------------------- small helpers

def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:48] or "track"


def get(url: str, timeout: int = 60) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def get_json(url: str, tries: int = 4) -> dict:
    """Openverse without a key allows about one search a minute: on 429 wait what it asks, then try again."""
    import urllib.error
    for k in range(tries):
        try:
            return json.loads(get(url, 40))
        except urllib.error.HTTPError as e:
            if e.code != 429 or k == tries - 1:
                raise
            m = re.search(r"(\d+) seconds", e.read().decode("utf-8", "replace"))
            wait = min(90, int(m.group(1)) + 2 if m else 30)
            print(f"  {urllib.parse.urlsplit(url).netloc} asks to wait {wait} s")
            time.sleep(wait)
    return {}


def cached_json(url: str, name: str, days: float = 7.0) -> dict | list:
    p = CACHE / name
    if not p.exists() or time.time() - p.stat().st_mtime > days * 86400:
        CACHE.mkdir(parents=True, exist_ok=True)
        p.write_bytes(get(url, 120))
    return json.loads(p.read_text())


def decode(path: Path, start: float = 0.0, length: float | None = None, sr: int = SR) -> np.ndarray:
    """Mono float32 at `sr` (ffmpeg reads mp3, wav, m4a, video)."""
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-i", str(path)] + (["-t", f"{length:.3f}"] if length else []) + \
          ["-vn", "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).copy()


def secs(hms: str) -> float:
    try:
        return float(sum(int(x) * 60 ** i for i, x in enumerate(reversed(hms.split(":")))))
    except ValueError:
        return 0.0


def load_lib() -> dict:
    return json.loads(LIBJSON.read_text()) if LIBJSON.exists() else {"_doc": "", "tracks": {}}


def save_lib(lib: dict) -> None:
    lib["_doc"] = ("Recorded music for the studio (public domain or CC BY). One entry per assets/music/<key>.mp3: where "
                   "it came from, its licence and credit line, its tempo, bars, energy, drops and stops, and how close each "
                   "10 s of it sounds to each style's music. Written by tools/find_music.py; do not edit by hand.")
    LIBJSON.write_text(json.dumps(lib, indent=1, ensure_ascii=False) + "\n")


# ---------------------------------------------------------------- listening

def windows_of(y: np.ndarray, win: float = WIN, hop: float = HOP) -> tuple[list[np.ndarray], list[float]]:
    n, h = int(win * SR), int(hop * SR)
    if len(y) <= n:
        return [y], [0.0]
    starts = list(range(0, len(y) - n + 1, h))
    return [y[s:s + n] for s in starts], [s / SR for s in starts]


def embed_file(path: Path, max_s: float | None = None) -> tuple[np.ndarray, list[float]]:
    """CLAP embeddings of every 10 s of a file (hop 5 s), cached by name, size and mtime."""
    st = path.stat()
    h = hashlib.sha1(f"{path.resolve()}|{st.st_size}|{st.st_mtime}|{max_s}".encode()).hexdigest()[:16]
    p = EMB / f"{h}.npz"
    if p.exists():
        z = np.load(p)
        return z["e"], list(z["t"])
    import listen
    y = decode(path, 0.0, max_s)
    clips, starts = windows_of(y)
    e = listen.audio_emb([c.astype(np.float32) for c in clips])
    EMB.mkdir(parents=True, exist_ok=True)
    np.savez(p, e=e, t=np.array(starts))
    return e, starts


def fingerprints() -> dict:
    if not FPJSON.exists():
        sys.exit("no fingerprints yet: python3 tools/find_music.py fingerprint")
    fp = json.loads(FPJSON.read_text())
    return {s: np.array(v["vector"], np.float32) for s, v in fp["styles"].items()}


def fits(e: np.ndarray, fp: dict) -> dict:
    """Per style: every window's cosine to the style's fingerprint."""
    return {s: (e @ v).round(4) for s, v in fp.items()}


def fit_score(sims: np.ndarray) -> float:
    """How well a track can serve a style: the mean of its three closest windows (any 20 s or so of it will do)."""
    s = np.sort(np.asarray(sims))[::-1]
    return float(s[: min(3, len(s))].mean())


# ---------------------------------------------------------------- fingerprint

def reel_music(code: str, creator: str, metrics: dict) -> np.ndarray | None:
    """The music under a library reel, mono 48 kHz, at most 60 s: its music stems when someone talks over it."""
    import listen
    media = next((INSP / "cache" / creator / f"{code}{x}" for x in (".mp4", ".mov", ".webm")
                  if (INSP / "cache" / creator / f"{code}{x}").exists()), None)
    if media is None:
        return None
    talky = bool(metrics.get("voiceover")) or float(metrics.get("speech_share") or 0) > 0.25
    if not talky:
        return decode(media, 0.0, 60.0)
    import librosa
    st = listen.stems(media, INSP / "cache/listen" / code)
    y = (st["drums"] + st["bass"] + st["other"])[: int(60 * listen.SR)]
    return librosa.resample(y.astype(np.float32), orig_sr=listen.SR, target_sr=SR)


def cmd_fingerprint(a) -> None:
    import listen
    cat = json.loads((INSP / "catalog.json").read_text())
    styles = [s for s in json.loads((TOOLS / "styles.json").read_text()) if not s.startswith("_")]
    out = {"_doc": ("What each style's music sounds like: the mean CLAP embedding (laion/larger_clap_general, 10 s windows) "
                    "of the music under the most played library reels of that style. Their music stems when a voice "
                    "talks over them. Numbers only: no audio of theirs is kept here. Written by tools/find_music.py fingerprint."),
           "model": listen.CLAP_MODEL, "styles": {}}
    if a.styles:  # only these: the others keep the fingerprint they have (their reels may not be in the cache)
        if FPJSON.exists():
            out["styles"] = json.loads(FPJSON.read_text())["styles"]
        styles = [s for s in styles if s in a.styles.split(",")]
    reel_vec: dict[str, np.ndarray] = {}
    for style in styles:
        reels = [r for r in cat["reels"] if style in ((r.get("notes") or {}).get("styles") or [])]
        reels.sort(key=lambda r: -(r.get("plays") or 0))
        used, vecs = [], []
        for r in reels:
            if len(used) >= a.per_style:
                break
            if r["code"] not in reel_vec:
                y = reel_music(r["code"], r["creator"], r.get("metrics") or {})
                if y is None or len(y) < 5 * SR:
                    continue
                clips, _ = windows_of(y)
                e = listen.audio_emb([c.astype(np.float32) for c in clips]).mean(0)
                reel_vec[r["code"]] = e / np.linalg.norm(e)
                print(f"  {style:<9} {r['code']} ({r['creator']}, {(r.get('plays') or 0):,} plays)")
            vecs.append(reel_vec[r["code"]])
            used.append(r["code"])
        if not vecs:
            print(f"  {style}: no cached reel to listen to")
            continue
        v = np.mean(vecs, 0)
        v /= np.linalg.norm(v)
        tempos = [float((r.get("metrics") or {}).get("tempo_bpm") or 0) for r in reels if r["code"] in used]
        tempos = [t for t in tempos if t > 0]
        out["styles"][style] = {"reels": used, "tempo_bpm": round(float(np.median(tempos)), 1) if tempos else None,
                                "vector": [round(float(x), 5) for x in v]}
    FPJSON.parent.mkdir(parents=True, exist_ok=True)
    FPJSON.write_text(json.dumps(out) + "\n")
    names = list(out["styles"])
    m = np.array([out["styles"][s]["vector"] for s in names])
    print(f"\n{FPJSON.relative_to(ROOT)}: {len(names)} styles. How alike they sound (cosine):")
    print("            " + " ".join(f"{s[:7]:>7}" for s in names))
    for i, s in enumerate(names):
        print(f"  {s:<9} " + " ".join(f"{x:7.2f}" for x in m[i] @ m.T))


# ---------------------------------------------------------------- sources

def words_of(s: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9]+", s.lower()) if len(w) > 2]


def src_incompetech(words: str, style: str | None, n: int, bpm: tuple[float, float] | None) -> list[dict]:
    pieces = cached_json(INCOMPETECH + "pieces.json", "incompetech_pieces.json")
    genres = {str(g["id"]): g["genre"] for g in cached_json(INCOMPETECH + "genre.json", "incompetech_genre.json")}
    h = HINTS.get(style or "", {})
    want = set(words_of(words))
    rows = []
    for p in pieces:
        dur = secs(p.get("length") or "0")
        if not 60 <= dur <= 420:
            continue
        try:
            b = float(p.get("bpm") or 0)
        except ValueError:
            b = 0.0
        if bpm and b and not any(bpm[0] <= b * k <= bpm[1] for k in (0.5, 1, 2)):
            continue
        g = genres.get(str(p.get("genre")), "")
        feel = [f.strip() for f in (p.get("feel") or "").split(",") if f.strip()]
        text = " ".join([p["title"], p.get("description") or "", g, " ".join(feel), p.get("instruments") or ""]).lower()
        s = sum(2 for w in want if w in text)
        s += sum(1 for f in feel if f in h.get("feel", []))
        s += 1 if g in h.get("genre", []) else 0
        s += 0.5 if (p.get("uploaded") or "") >= "2014" else 0
        if s <= 0:
            continue
        rows.append((s, p, g, feel, b, dur))
    rows.sort(key=lambda r: -r[0])
    out = []
    for s, p, g, feel, b, dur in rows[:n]:
        out.append({"id": f"incompetech:{p.get('isrc') or slug(p['title'])}", "title": p["title"], "artist": "Kevin MacLeod",
                    "source": "incompetech", "url": INCOMPETECH + "mp3-royaltyfree/" + urllib.parse.quote(p["filename"]),
                    "landing": INCOMPETECH + "index.html?isrc=" + (p.get("isrc") or ""), "license": "CC-BY-4.0",
                    "bpm": b or None, "dur": dur, "about": f"{g}; {', '.join(feel)}. {(p.get('description') or '')[:140]}",
                    "isrc": p.get("isrc")})
    return out


def src_freepd(words: str, style: str | None, n: int, bpm=None) -> list[dict]:
    meta = cached_json(FREEPD, "freepd_metadata.json", days=30)
    h = HINTS.get(style or "", {})
    want = set(words_of(words))
    rows = []
    for f in meta.get("files", []):
        name = f.get("name", "")
        if not name.lower().endswith(".mp3") or "/" not in name:  # the root holds uploads that are not FreePD's
            continue
        folder, title = name.split("/", 1)[0].lower(), Path(name).stem
        dur = float(f.get("length") or 0)
        if dur and not 45 <= dur <= 420:
            continue
        s = sum(2 for w in want if w in title.lower() or w == folder)
        s += 1.5 if folder in h.get("folders", []) else 0
        if s <= 0:
            continue
        rows.append((s, folder, title, name, dur))
    rows.sort(key=lambda r: -r[0])
    return [{"id": f"freepd:{slug(name)}", "title": title, "artist": "", "source": "freepd",
             "url": "https://archive.org/download/freepd/" + urllib.parse.quote(name),
             "landing": "https://archive.org/details/freepd", "license": "CC0-1.0", "bpm": None, "dur": dur,
             "about": f"FreePD {folder}"} for s, folder, title, name, dur in rows[:n]]


def src_openverse(words: str, style: str | None, n: int, bpm=None) -> list[dict]:
    q = words or HINTS.get(style or "", {}).get("words", "music")
    q = " ".join([w for w in words_of(q) if w not in {"with", "and", "the", "hard", "hitting"}][:3])
    out, page = [], 1
    while len(out) < n and page <= 3:
        url = OPENVERSE + "?" + urllib.parse.urlencode({"q": q, "license": "cc0,by", "length": "short,medium",
                                                         "page_size": 20, "page": page, "mature": "false"})
        try:
            res = get_json(url).get("results", [])
        except Exception as e:  # noqa: BLE001
            print(f"  openverse: {e}")
            break
        if not res:
            break
        for r in res:
            lic = (r.get("license") or "").lower()
            d = (r.get("duration") or 0) / 1000
            if lic not in ("cc0", "by") or not r.get("url") or (d and not 30 <= d <= 420):
                continue
            out.append({"id": f"openverse:{r['id']}", "title": r.get("title") or "?", "artist": r.get("creator") or "",
                        "source": f"openverse/{r.get('source')}", "url": r["url"], "landing": r.get("foreign_landing_url") or "",
                        "license": "CC0-1.0" if lic == "cc0" else f"CC-BY-{r.get('license_version') or '4.0'}",
                        "bpm": None, "dur": d, "about": ", ".join(g for g in (r.get("genres") or []) if g)})
        page += 1
    return out[:n]


SOURCES = {"incompetech": src_incompetech, "freepd": src_freepd, "openverse": src_openverse}


def fetch(c: dict, d: Path) -> Path | None:
    ext = Path(urllib.parse.urlsplit(c["url"]).path).suffix or ".mp3"
    p = d / f"{slug(c['id'])}{ext}"
    if p.exists() and p.stat().st_size > 50_000:
        return p
    try:
        p.write_bytes(get(c["url"], 180))
        return p
    except Exception as e:  # noqa: BLE001
        print(f"  skip {c['title'][:40]}: {e}")
        return None


# ---------------------------------------------------------------- ranking

def rank_files(rows: list[dict], style: str | None, words: str) -> list[dict]:
    """Score each candidate file: fit to the style's fingerprint (and to the words), best 12 s for the audition."""
    fp = fingerprints() if FPJSON.exists() else {}
    t = None
    if words:
        import listen
        t = listen.text_emb([words])[0]
    for r in rows:
        e, starts = embed_file(Path(r["file"]))
        f = fits(e, fp)
        r["fit"] = {s: round(fit_score(v), 3) for s, v in f.items()}
        r["text"] = round(fit_score(e @ t), 3) if t is not None else None
        sims = f.get(style) if style in f else (e @ t if t is not None else np.zeros(len(starts)))
        r["best_at"] = float(starts[int(np.argmax(sims))]) if len(starts) else 0.0
        gk, gp = genre_probs(e)
        r["genre"] = ", ".join(f"{gk[j]} {gp.mean(0)[j]:.2f}" for j in np.argsort(-gp.mean(0))[:2])
        r["genre_fit"] = {s: round(float(np.mean(genre_fit(gk, gp, s))), 3) for s in GENRES}
        r["score"] = ((r["fit"].get(style, 0.0) * (0.5 + r["genre_fit"].get(style, 0.0))) if style else 0.0) \
            + (0.5 * r["text"] if r["text"] is not None else 0.0)
    rows.sort(key=lambda r: -r["score"])
    return rows


def table(rows: list[dict], style: str | None, k: int = 15) -> None:
    hdr = f"fit {style}" if style else "score"
    print(f"\n  {'#':>2}  {hdr:>12}  {'genre':>5}  {'text':>5}  {'BPM':>4}  {'min':>4}  {'licence':<10} title (artist, source) · heard as")
    for i, r in enumerate(rows[:k], 1):
        fs = r["fit"].get(style) if style else r["score"]
        gf = r.get("genre_fit", {}).get(style) if style else None
        print(f"  {i:>2}  {fs if fs is not None else 0:12.3f}  {gf if gf is not None else '':>5}  {r['text'] if r['text'] is not None else '':>5}  "
              f"{int(r['bpm']) if r.get('bpm') else '':>4}  {r['dur'] / 60:4.1f}  {r['license']:<10} "
              f"{r['title'][:44]} ({(r['artist'] or '?')[:18]}, {r['source']}) · {r.get('genre', '')}")


def audition(rows: list[dict], dst: Path, k: int = 5) -> None:
    import soundfile as sf
    parts = []
    for r in rows[:k]:
        y = decode(Path(r["file"]), r["best_at"], 12.0, 44100)
        f = int(0.3 * 44100)
        y[:f] *= np.linspace(0, 1, f)
        y[-f:] *= np.linspace(1, 0, f)
        parts += [y / (np.abs(y).max() + 1e-9) * 0.8, np.zeros(int(1.0 * 44100), np.float32)]
    if parts:
        sf.write(dst, np.concatenate(parts), 44100)


def cmd_search(a) -> None:
    style, words = a.style, " ".join(a.words)
    if not style and not words:
        sys.exit("give a --style, some words, or both")
    bpm = tuple(float(x) for x in a.bpm.split("-")) if a.bpm else None
    d = CACHE / slug(f"{style or ''} {words}".strip())
    d.mkdir(parents=True, exist_ok=True)
    cands = []
    for s in a.source.split(","):
        got = SOURCES[s](words, style, a.n, bpm)
        print(f"  {s}: {len(got)} candidates")
        cands += got
    rows = []
    for c in cands:
        p = fetch(c, d)
        if p:
            rows.append({**c, "file": str(p)})
    if not rows:
        sys.exit("nothing to listen to")
    print(f"  listening to {len(rows)} tracks (CLAP, 10 s windows; a few seconds each the first time)")
    rows = rank_files(rows, style, words)
    (d / "results.json").write_text(json.dumps({"style": style, "words": words, "rows": rows}, indent=1))
    LAST.write_text(json.dumps({"dir": str(d)}))
    audition(rows, d / "audition.wav")
    table(rows, style, a.k)
    print(f"\n  listen: {(d / 'audition.wav').relative_to(ROOT)} (the best 12 s of the top five, in order)")
    print("  keep one: python3 tools/find_music.py take <#> <key>")


def cmd_rank(a) -> None:
    rows = [{"id": Path(f).name, "title": Path(f).name, "artist": "", "source": "file", "license": "?", "bpm": None,
             "dur": len(decode(Path(f), 0, None, 8000)) / 8000, "file": f} for f in a.files]
    table(rank_files(rows, a.style, " ".join(a.words or [])), a.style, len(rows))


# ---------------------------------------------------------------- the library

def licence_ok(c: dict, path: Path) -> str:
    """Check the licence again at the source, just before the track joins the library. Returns a note or exits."""
    if c["source"] == "incompetech":
        llms = get("https://incompetech.com/llms.txt", 40).decode("utf-8", "replace")
        if "creativecommons.org/licenses/by/4.0" not in llms:
            sys.exit("incompetech.com/llms.txt no longer states CC BY 4.0: check the licence by hand")
        pieces = cached_json(INCOMPETECH + "pieces.json", "incompetech_pieces.json")
        if c.get("isrc") and not any(p.get("isrc") == c["isrc"] for p in pieces):
            sys.exit("the track is no longer in Incompetech's catalogue")
        return "CC BY 4.0, per incompetech.com/llms.txt (checked on taking)"
    if c["source"] == "freepd":
        llms = get("https://incompetech.com/llms.txt", 40).decode("utf-8", "replace")
        if "FreePD" not in llms or "CC0" not in llms:
            sys.exit("could not confirm FreePD's CC0 statement on incompetech.com/llms.txt")
        tags = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format_tags=artist,title", "-of", "json", str(path)],
                              capture_output=True, text=True).stdout
        artist = (json.loads(tags or "{}").get("format", {}).get("tags", {}) or {}).get("artist", "")
        if not artist:
            sys.exit("this file in the mirror has no artist tag: not taken (the mirror is not curated)")
        c["artist"] = artist
        return "CC0, FreePD catalogue (per incompetech.com/llms.txt), from the archive.org mirror (checked on taking)"
    if c["source"].startswith("openverse"):
        try:
            html = get(c["landing"], 40).decode("utf-8", "replace") if c["landing"] else ""
        except Exception:  # noqa: BLE001
            html = ""
        need = "publicdomain/zero" if c["license"] == "CC0-1.0" else "licenses/by/"
        if html and need not in html:
            sys.exit(f"the source page does not show {c['license']} any more: {c['landing']}")
        return f"{c['license']}, per Openverse" + (" and the source page" if html else " (the source page did not open)")
    sys.exit("only tracks found by search can be taken (a user's own song stays in its project)")


def credit_line(t: dict) -> str:
    if t["license"] == "CC-BY-4.0" and t["source"] == "incompetech":
        return (f"\"{t['title']}\" Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 "
                f"License http://creativecommons.org/licenses/by/4.0/")
    if t["license"].startswith("CC-BY"):
        v = t["license"].split("-")[-1]
        return f"\"{t['title']}\" by {t['artist']} ({t['landing']}). Licensed under CC BY {v}"
    return f"\"{t['title']}\" by {t['artist'] or 'unknown'} (public domain, CC0)"


def analyse_track(path: Path, bpm_hint: float | None) -> dict:
    import music
    g = music.analyse(path, 0.0, None, bpm_hint=bpm_hint)
    import dsp
    y = decode(path, 0.0, None, dsp.SR)
    lufs = dsp.lufs(np.stack([y, y], 1))
    downs = g["downbeats"]
    # every bar's level, so a window can be chosen without decoding the track again
    import librosa
    yy = decode(path, 0.0, None, 22050)
    rms = librosa.feature.rms(y=yy, hop_length=512)[0]
    rt = librosa.times_like(rms, sr=22050, hop_length=512)
    edges = list(downs) + [g["duration"]]
    bar_db = [round(float(20 * np.log10(rms[(rt >= a) & (rt < b)].mean() + 1e-9)) if ((rt >= a) & (rt < b)).any() else -80.0, 1)
              for a, b in zip(edges, edges[1:])]
    # a drop: a bar at least 3 dB over the one before it that reaches the track's loud level (within 4 dB of its
    # 85th-percentile bar). Two within two bars are one drop: the bigger rise.
    loud = float(np.percentile(bar_db, 85)) if bar_db else 0.0
    rises = []
    for k in range(1, len(bar_db)):
        r = bar_db[k] - bar_db[k - 1]
        if r >= 3.0 and bar_db[k] >= loud - 4.0:
            if rises and downs[k] - rises[-1]["at"] <= 2.05 * 4 * g["beat"]:
                if r > rises[-1]["db"]:
                    rises[-1] = {"at": downs[k], "db": round(r, 1)}
                continue
            rises.append({"at": downs[k], "db": round(r, 1)})
    return {"bpm": g["bpm"], "beat": g["beat"], "duration": g["duration"], "lufs": round(float(lufs), 1),
            "downbeats": downs, "bar_db": bar_db, "drops": rises, "stops": g["stops"], "sections": g["sections"]}


def beat_times(a: dict, factor: float = 1.0) -> np.ndarray:
    """Every beat of a track, from its downbeats: four a bar (eight counted in double time, two in half time), so the
    beats always line up with the bars the drops and the window starts sit on."""
    downs = np.asarray(a["downbeats"], float)
    if len(downs) < 2:
        return np.arange(0.0, a["duration"], a["beat"] / factor)
    bar = float(np.median(np.diff(downs)))
    ext = np.r_[downs[0] - bar * np.arange(int(downs[0] // bar), 0, -1), downs, downs[-1] + bar]
    per = max(1, int(round(4 * factor)))
    b = np.concatenate([np.linspace(x, y, per, endpoint=False) for x, y in zip(ext, ext[1:])])
    return b[(b >= -1e-3) & (b < a["duration"])]


def grid(key: str, start: float, length: float, drop_in: float | None = None) -> dict:
    """The beat grid of `length` s of a library track from `start`, cut from the track's own analysis (the whole
    track, so the beat phase is the one the drops were found on): what plan.py cuts to, in music.analyse's shape."""
    t = load_lib()["tracks"][key]
    a = t["analysis"]
    end = start + length
    beats = beat_times(a)
    b = beats[(beats >= start - 1e-3) & (beats < end)] - start
    downs = np.asarray(a["downbeats"], float)
    bar_db = np.asarray(a["bar_db"], float)
    di = [i for i, d in enumerate(downs) if start - 1e-3 <= d < end]
    d = downs[di] - start
    db = bar_db[di] if len(di) else np.zeros(0)
    edges = list(d) + [length]
    sections = []
    if len(db):
        lo, hi = np.percentile(db, 15), np.percentile(db, 90)
        lvl = (db - lo) / max(hi - lo, 1e-6)
        for k, v in enumerate(lvl):
            e = "high" if v > 0.66 else "mid" if v > 0.33 else "low"
            if sections and sections[-1]["energy"] == e:
                sections[-1]["end"] = round(float(edges[k + 1]), 3)
            else:
                sections.append({"name": e, "start": round(float(edges[k]), 3), "end": round(float(edges[k + 1]), 3), "energy": e})
    drops = [x for x in a["drops"] if start + 0.5 < x["at"] < end - 0.5]
    drop = None
    if drop_in is not None:
        drop = min(drops, key=lambda x: abs(x["at"] - start - drop_in), default=None)
    elif drops:
        drop = max(drops, key=lambda x: x["db"])
    step = float(np.median(np.diff(b))) if len(b) > 1 else a["beat"]
    return {"bpm": round(60 / step, 2), "beat": round(step, 5), "beats": [round(float(x), 4) for x in b],
            "downbeats": [round(float(x), 4) for x in d], "sections": sections,
            "drop": round(drop["at"] - start, 3) if drop else None,
            "stops": [{"at": round(x["at"] - start, 3), "len": x["len"]} for x in a.get("stops", []) if start < x["at"] < end],
            "duration": round(length, 3), "source": f"{key}.mp3 from {start:.2f} s (library analysis)"}


def window(t: dict, length: float, style: str | None = None, drop_beat: float | None = None, want_drop: bool = True,
           factor: float = 1.0) -> dict:
    """Where to start a `length` s edit in this track. On a downbeat, past the intro, loud the whole way (reels are),
    in the part that sounds most like the style, and:
      drop_beat given   one of the track's drops lands exactly that many beats into the edit (the edit is built
                        around it: a burst, a stop, a slammed word)
      music-led         a drop at 20-60% of the edit, closest to a third
      voice-led         no drop wanted: a steady stretch with no quiet bars under the words"""
    a = t["analysis"]
    downs, bar_db, dur, beat = a["downbeats"], np.array(a["bar_db"]), a["duration"], a["beat"] / factor
    hi = np.percentile(bar_db, 85) if len(bar_db) else 0
    sims = np.array(t.get("windows", {}).get(style, [])) if style else np.array([])

    def body(s: float) -> tuple[float, int, float]:
        bars = [i for i, b in enumerate(downs) if s - 0.05 <= b < s + length]
        loud = float(np.mean(bar_db[bars] - hi)) if bars else -30.0
        quiet = int(np.sum(bar_db[bars] < hi - 12)) if bars else 0
        fit = 0.0
        if len(sims):
            ws = [i for i in range(len(sims)) if s - WIN / 2 <= i * HOP <= s + length - WIN / 2]
            fit = float(np.mean(sims[ws])) if ws else 0.0
        return loud, quiet, fit

    best = None
    if drop_beat is not None:
        bt = beat_times(a, factor)
        for d in a["drops"]:
            i = int(np.argmin(np.abs(bt - d["at"]))) - int(round(drop_beat))
            if i < 0:
                continue
            s = float(bt[i])  # counted on the track's own beats, so the start is a beat (a downbeat when the count is bars)
            if s + length > dur - 0.5:
                continue
            loud, quiet, fit = body(s)
            score = 1.0 + d["db"] / 10 + loud / 6 - 0.4 * quiet + 8 * fit
            if best is None or score > best["score"]:
                best = {"from": round(float(s), 3), "drop": round(d["at"] - s, 2), "drop_db": d["db"], "score": round(score, 3),
                        "loud_db": round(loud, 1)}
        if best:
            return best
    for s in downs:
        if s + length > dur - 1.0:
            break
        if s < 0.5 and length < dur * 0.8:
            continue
        loud, quiet, fit = body(s)
        drop = None
        if want_drop:
            in_ = [d for d in a["drops"] if s + 0.2 * length <= d["at"] <= s + 0.6 * length]
            drop = min(in_, key=lambda d: abs(d["at"] - s - length / 3) - d["db"] / 10) if in_ else None
            score = (1.0 + drop["db"] / 10 if drop else 0.0) + loud / 6 - 0.4 * quiet + 8 * fit
        else:
            score = loud / 4 - 1.0 * quiet + 8 * fit
        if best is None or score > best["score"]:
            best = {"from": round(float(s), 3), "drop": round(drop["at"] - s, 2) if drop else None,
                    "drop_db": drop["db"] if drop else None, "score": round(score, 3), "loud_db": round(loud, 1)}
    return best or {"from": 0.0, "drop": None, "score": 0.0, "loud_db": 0.0}


def cmd_take(a) -> None:
    if not LAST.exists():
        sys.exit("search first")
    res = json.loads((Path(json.loads(LAST.read_text())["dir"]) / "results.json").read_text())
    rows = res["rows"]
    c = rows[int(a.which) - 1] if a.which.isdigit() and int(a.which) <= len(rows) else next((r for r in rows if r["id"] == a.which), None)
    if not c:
        sys.exit(f"{a.which}: not in the last search")
    if c["license"] not in ("CC0-1.0",) and not c["license"].startswith("CC-BY-") or "SA" in c["license"]:
        sys.exit(f"{c['license']}: only CC0 and CC BY tracks join the library")
    src = Path(c["file"])
    note = licence_ok(c, src)
    key = slug(a.key)
    dst = LIB / f"{key}.mp3"
    lib = load_lib()
    if (dst.exists() or key in lib["tracks"]) and not a.force:
        sys.exit(f"{key} is in the library already (--force to replace)")
    LIB.mkdir(parents=True, exist_ok=True)
    br = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=bit_rate", "-of", "csv=p=0", str(src)],
                        capture_output=True, text=True).stdout.strip()
    kbps = 128 if br.isdigit() and int(br) <= 170_000 else 160  # a 128k preview stays 128k: padding it adds bytes, not sound
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vn", "-map_metadata", "-1", "-ac", "2", "-ar", "44100",
                    "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-metadata", f"title={c['title']}", "-metadata", f"artist={c['artist']}",
                    "-metadata", f"comment={c['license']} {c['landing']}", str(dst)], check=True)
    print(f"  {dst.relative_to(ROOT)}: {dst.stat().st_size / 1e6:.1f} MB · {note}")
    t = {"title": c["title"], "artist": c["artist"], "source": c["source"], "landing": c["landing"], "url": c["url"],
         "license": c["license"], "licence_check": note, "about": c.get("about", ""), "bpm_stated": c.get("bpm"),
         "styles": [s for s in (a.styles or "").split(",") if s], "added": time.strftime("%Y-%m-%d")}
    t["credit"] = credit_line(t)
    print("  reading its beats, bars, drops and stops")
    t["analysis"] = analyse_track(dst, c.get("bpm"))
    score_track(t, dst)
    for L in (15, 30, 45, 60):
        t.setdefault("best", {})[str(L)] = window(t, L, (t["styles"] or [None])[0])
    lib["tracks"][key] = t
    save_lib(lib)
    write_credits(lib)
    an = t["analysis"]
    print(f"  {an['bpm']} BPM · {an['duration']:.0f} s · {an['lufs']} LUFS · {len(an['drops'])} drops · {len(an['stops'])} stops")
    print("  fit: " + " ".join(f"{s} {v:.2f}" for s, v in sorted(t["fit"].items(), key=lambda x: -x[1])))
    print(f"  use it: \"music\": {{\"track\": \"{key}\"}}  (credit: {t['credit'][:80]}...)")


def score_track(t: dict, path: Path) -> None:
    if not FPJSON.exists():
        return
    e, starts = embed_file(path)
    f = fits(e, fingerprints())
    t["fit"] = {s: round(fit_score(v), 3) for s, v in f.items()}
    t["windows"] = {s: [round(float(x), 3) for x in v] for s, v in f.items()}
    gk, gp = genre_probs(e)
    m = gp.mean(0)
    t["genre"] = {gk[j]: round(float(m[j]), 2) for j in np.argsort(-m)[:3]}
    t["genre_fit"] = {s: round(float(np.mean(genre_fit(gk, gp, s))), 3) for s in GENRES}


def cmd_refit(a) -> None:
    lib = load_lib()
    for k, t in lib["tracks"].items():
        if a.analyse:
            t["analysis"] = analyse_track(LIB / f"{k}.mp3", t.get("bpm_stated"))
        score_track(t, LIB / f"{k}.mp3")
        for L in (15, 30, 45, 60):
            t.setdefault("best", {})[str(L)] = window(t, L, (t["styles"] or [None])[0])
        print(f"  {k}: heard as " + ", ".join(f"{g} {v:.2f}" for g, v in t.get("genre", {}).items()) + " · best for "
              + " ".join(f"{s} {v:.2f}" for s, v in sorted(t.get("genre_fit", {}).items(), key=lambda x: -x[1])[:3]))
    save_lib(lib)


def write_credits(lib: dict) -> None:
    rows = ["# Music credits", "",
            "Every track in `assets/music/` is a recording released for free use: **CC0** (public domain, nothing owed) or",
            "**CC BY** (free use, credit required). A post that uses a CC BY track must carry its credit line in the caption",
            "or description; `studio.py post` writes it into post.md. The files are re-encoded to MP3 (160 kbps, or 128",
            "where the source was 128), which changes nothing else. `tools/find_music.py take` checks each licence at the",
            "source before a track joins.",
            "", "| Key | Title | Artist | Source | Licence | Credit line |", "|---|---|---|---|---|---|"]
    for k, t in sorted(lib["tracks"].items()):
        src = f"[{t['source']}]({t['landing']})" if t.get("landing") else t["source"]
        cl = t["credit"] if t["license"] != "CC0-1.0" else "(none needed)"
        rows.append(f"| `{k}` | {t['title']} | {t['artist']} | {src} | {t['license']} | {cl} |")
    CREDITS.write_text("\n".join(rows) + "\n")


def tempo_factor(t: dict, target: float | None) -> float:
    """Half, single or double time: how to count this track's beats so its tempo sits nearest the style's."""
    if not target:
        return 1.0
    b = t["analysis"]["bpm"]
    return min((0.5, 1.0, 2.0), key=lambda k: abs(np.log2(b * k / target)))


def tempo_ok(t: dict, target: float | None) -> float:
    """1 when the track's tempo (or its half or double) sits within 12% of the target, falling off beyond."""
    if not target:
        return 1.0
    b = t["analysis"]["bpm"]
    r = min(abs(np.log2(b * k / target)) for k in (0.5, 1, 2))
    return float(np.clip(1 - (r - 0.17) * 3, 0.3, 1.0))


def choose(style: str | None, length: float | None = None, track: str | None = None, start: float | None = None,
           beats: float | None = None, drop_beat: float | None = None, lead: str = "music", exclude: tuple = ()) -> dict:
    """The track and the window for an edit. `beats`: the edit's length in beats (music-led shot lists), so its length
    in seconds follows each track's tempo. A named track keeps its own `from` if given."""
    lib = load_lib()["tracks"]
    if not lib:
        sys.exit("assets/music is empty: python3 tools/find_music.py search --style <style>")
    if track and track not in lib:
        sys.exit(f"{track}: not in assets/music (python3 tools/find_music.py list)")
    fpd = json.loads(FPJSON.read_text())["styles"] if FPJSON.exists() else {}
    target = (fpd.get(style) or {}).get("tempo_bpm")

    def plan_for(k: str) -> tuple[float, dict, float]:
        t = lib[k]
        f = tempo_factor(t, target) if lead == "music" else 1.0
        L = beats * t["analysis"]["beat"] / f if beats else float(length or 30.0)
        if start is not None:
            return L, {"from": float(start), "drop": None, "score": 0.0, "factor": f}, 0.0
        w = window(t, L, style, drop_beat, want_drop=(lead == "music"), factor=f)
        w["factor"] = f
        # sounds like the style's reels (fingerprint), is the style's kind of music (genre), at its tempo
        sc = (t.get("fit", {}).get(style, 0.0) * (0.5 + t.get("genre_fit", {}).get(style, 0.5)) * tempo_ok(t, target)
              + (0.05 if style in t.get("styles", []) else 0.0))
        if drop_beat is not None:
            # the edit is built around a drop: a track that cannot put one there loses, a big one wins
            sc += min(0.15, 0.02 * (w["drop_db"] - 3.0)) if w.get("drop_db") else -0.2
        return L, w, sc

    if track:
        key = track
    else:
        keys = [k for k in lib if k not in exclude] or list(lib)
        key = max(keys, key=lambda k: plan_for(k)[2])
    L, w, _ = plan_for(key)
    t = lib[key]
    return {"track": key, "file": str(LIB / f"{key}.mp3"), "from": w["from"], "drop_in": w.get("drop"), "length": round(L, 3),
            "tempo_factor": w.get("factor", 1.0),
            "title": t["title"], "artist": t["artist"], "license": t["license"], "credit": t["credit"],
            "bpm": t["analysis"]["bpm"]}


def cmd_list(a) -> None:
    lib = load_lib()["tracks"]
    def sc(t, s):  # what choose weighs, without the tempo and the window
        return t.get("fit", {}).get(s, 0.0) * (0.5 + t.get("genre_fit", {}).get(s, 0.5))
    rows = sorted(lib.items(), key=lambda kv: -(sc(kv[1], a.style) if a.style else 0))
    styles = [a.style] if a.style else sorted({s for t in lib.values() for s in t.get("fit", {})})
    print("  per style: fingerprint fit × (0.5 + genre fit), what the picker weighs before tempo and the window")
    print(f"  {'key':<20} {'BPM':>5} {'min':>4} {'licence':<10} " + " ".join(f"{s[:7]:>7}" for s in styles) + "  title · heard as")
    for k, t in rows:
        an = t["analysis"]
        print(f"  {k:<20} {an['bpm']:5.0f} {an['duration'] / 60:4.1f} {t['license']:<10} "
              + " ".join(f"{sc(t, s):7.2f}" for s in styles) + f"  {t['title']} ({t['artist']}) · "
              + ", ".join(f"{g} {v:.2f}" for g, v in t.get("genre", {}).items()))


def cmd_pick(a) -> None:
    c = choose(a.style, a.length, a.track, beats=a.beats, drop_beat=a.drop_beat, lead=a.lead)
    print(json.dumps(c, indent=1))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("fingerprint")
    p.add_argument("--per-style", type=int, default=8)
    p.add_argument("--styles", help="only these styles, comma separated; the others keep theirs")
    p.set_defaults(fn=cmd_fingerprint)
    p = sub.add_parser("search")
    p.add_argument("words", nargs="*")
    p.add_argument("--style")
    p.add_argument("--source", default="incompetech,freepd,openverse")
    p.add_argument("--n", type=int, default=12, help="candidates per source")
    p.add_argument("--bpm", help="e.g. 120-150 (half and double time count)")
    p.add_argument("--k", type=int, default=15)
    p.set_defaults(fn=cmd_search)
    p = sub.add_parser("rank")
    p.add_argument("files", nargs="+")
    p.add_argument("--style")
    p.add_argument("--words", nargs="*")
    p.set_defaults(fn=cmd_rank)
    p = sub.add_parser("take")
    p.add_argument("which")
    p.add_argument("key")
    p.add_argument("--styles", help="the styles it was chosen for, comma-separated")
    p.add_argument("--force", action="store_true")
    p.set_defaults(fn=cmd_take)
    p = sub.add_parser("list")
    p.add_argument("--style")
    p.set_defaults(fn=cmd_list)
    p = sub.add_parser("pick")
    p.add_argument("style")
    p.add_argument("--length", type=float, default=30.0)
    p.add_argument("--track")
    p.add_argument("--beats", type=float, help="the edit's length in beats (instead of --length)")
    p.add_argument("--drop-beat", type=float, help="the beat of the edit a drop must land on")
    p.add_argument("--lead", choices=["music", "voice"], default="music")
    p.set_defaults(fn=cmd_pick)
    p = sub.add_parser("refit")
    p.add_argument("--analyse", action="store_true", help="read every track's beats, bars and drops again too")
    p.set_defaults(fn=cmd_refit)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()

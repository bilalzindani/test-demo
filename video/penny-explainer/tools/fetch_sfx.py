#!/usr/bin/env python3
"""Download the library sound effects listed in assets/sfx/sources.json into assets/sfx/<key>.wav.

Sources (all CC0): Freesound (HQ previews; the CC0 license is checked on each sound's page),
Kenney audio packs, and Remotion's @remotion/sfx files. Each sound is resampled to 48 kHz,
trimmed to its audible part and given a short tail fade.

    python3 tools/fetch_sfx.py [--force]
"""
from __future__ import annotations

import argparse
import io
import json
import re
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
SFX = ROOT / "assets/sfx"
SR = 48000
UA = {"User-Agent": "Mozilla/5.0 (penny-explainer sfx fetch)"}


def get(url: str, headers: dict | None = None) -> bytes:
    req = urllib.request.Request(url, headers={**UA, **(headers or {})})
    for attempt in range(5):  # be polite: Freesound rate-limits bursts
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (403, 429, 503) or attempt == 4:
                raise
            time.sleep(15 * (attempt + 1))
    raise RuntimeError(url)


def freesound(meta) -> bytes:
    time.sleep(2.0)
    page = get(f"https://freesound.org/s/{meta['id']}/").decode("utf8", "replace")
    if "Creative Commons 0" not in page:
        raise SystemExit(f"freesound {meta['id']} is no longer CC0 — pick another sound")
    mp3 = re.search(r'data-mp3="([^"]+)"', page).group(1).replace("-lq.mp3", "-hq.mp3")
    return get(mp3)


_packs: dict[str, zipfile.ZipFile] = {}


def kenney(meta) -> bytes:
    pack = meta["pack"]
    if pack not in _packs:
        token = ("assets/" + pack).encode().hex()
        link = json.loads(get(f"https://kenney.nl/download-link/{token}", {"Referer": f"https://kenney.nl/assets/{pack}"}))["url"]
        _packs[pack] = zipfile.ZipFile(io.BytesIO(get(link)))
    return _packs[pack].read(meta["file"])


def remotion(meta) -> bytes:
    return get(f"https://remotion.media/{meta['file']}")


def process(raw: bytes, suffix: str) -> np.ndarray:
    with tempfile.NamedTemporaryFile(suffix=suffix) as f:
        f.write(raw)
        f.flush()
        y, _ = librosa.load(f.name, sr=SR, mono=False)
    y = np.atleast_2d(y).T  # (n, ch)
    env = np.abs(y).max(axis=1)
    peak = env.max() + 1e-12
    loud = np.where(env > peak * 10 ** (-40 / 20))[0]
    tail = np.where(env > peak * 10 ** (-60 / 20))[0]
    a = max(0, loud[0] - int(0.003 * SR))
    b = min(len(y), tail[-1] + int(0.01 * SR))
    y = y[a:b].copy()
    n = min(len(y), int(0.015 * SR))
    y[-n:] *= np.linspace(1, 0, n)[:, None]
    return y


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    sources = json.loads((SFX / "sources.json").read_text())["samples"]
    for key, meta in sources.items():
        out = SFX / f"{key}.wav"
        if out.exists() and not args.force:
            continue
        raw = {"freesound": freesound, "kenney": kenney, "remotion": remotion}[meta["source"]](meta)
        suffix = Path(meta.get("file", "x.mp3")).suffix if meta["source"] != "freesound" else ".mp3"
        y = process(raw, suffix)
        sf.write(out, y, SR, subtype="PCM_16")
        print(f"{key:22s} {len(y) / SR:5.2f}s  {meta['title'][:40]} · {meta['author']}")


if __name__ == "__main__":
    main()

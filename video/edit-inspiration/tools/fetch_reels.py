#!/usr/bin/env python3
"""Download the reels listed in Apify instagram-scraper datasets into cache/<creator>/<shortCode>.mp4.

The datasets are the JSON exports of `apify/instagram-scraper` runs (resultsType "reels") saved in
cache/raw/<creator>.json. Instagram's video links expire after a few hours, so run this soon after
scraping. Reels that download without sound get their separate audio track (audioUrl) muxed in.
Videos stay in cache/ (gitignored): they are other people's work and are kept only as
local reference for analysis, never committed.

    python3 tools/fetch_reels.py [creator ...]
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "cache/raw"
UA = {"User-Agent": "Mozilla/5.0"}


def mirrors(url: str) -> list[str]:
    """The link as given, then the same path on Instagram's main CDN host. A regional host
    (instagram.f<pop>.fna.fbcdn.net) is sometimes unreachable from here while the main one serves the file."""
    host = urllib.parse.urlsplit(url).hostname or ""
    alt = "scontent.cdninstagram.com"
    if host.endswith(".fbcdn.net") or (host.endswith(".cdninstagram.com") and host != alt):
        return [url, url.replace(host, alt, 1)]
    return [url]


def fetch(job):
    url, out = job
    if out.exists() and out.stat().st_size > 10_000:
        return out, "cached"
    for attempt in range(4):
        for u in mirrors(url):
            try:
                with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120) as r:
                    data = r.read()
                out.write_bytes(data)
                return out, f"{len(data) / 1e6:.1f} MB"
            except Exception as e:  # noqa: BLE001
                err = e
        time.sleep(3 * (attempt + 1))
    return out, f"FAILED {err}"


def has_audio(path: Path) -> bool:
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True).stdout
    return bool(out.strip())


def add_audio(job):
    """Some reels download as picture only; Instagram serves their sound separately (audioUrl). Mux it in."""
    url, out = job
    if not out.exists() or has_audio(out):
        return out, "has audio"
    tmp = out.with_suffix(".m4a")
    got, status = fetch((url, tmp))
    if not status.endswith("MB"):
        return out, f"audio {status}"
    muxed = out.with_suffix(".mux.mp4")
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(out), "-i", str(tmp), "-map", "0:v:0", "-map", "1:a:0", "-c", "copy",
                        "-shortest", str(muxed)], capture_output=True, text=True)
    tmp.unlink(missing_ok=True)
    if r.returncode or not muxed.exists():
        muxed.unlink(missing_ok=True)
        return out, f"mux failed {r.stderr[-200:]}"
    muxed.replace(out)
    return out, "audio muxed in"


def main():
    creators = sys.argv[1:] or sorted(p.stem for p in RAW.glob("*.json"))
    jobs, audio = [], []
    for c in creators:
        (ROOT / "cache" / c).mkdir(parents=True, exist_ok=True)
        for item in json.loads((RAW / f"{c}.json").read_text()):
            if item.get("videoUrl"):
                jobs.append((item["videoUrl"], ROOT / "cache" / c / f"{item['shortCode']}.mp4"))
                if item.get("audioUrl"):
                    audio.append((item["audioUrl"], ROOT / "cache" / c / f"{item['shortCode']}.mp4"))
    with ThreadPoolExecutor(6) as ex:
        for out, status in ex.map(fetch, jobs):
            print(f"{out.parent.name}/{out.name:20s} {status}")
        for out, status in ex.map(add_audio, audio):
            if status != "has audio":
                print(f"{out.parent.name}/{out.name:20s} {status}")


if __name__ == "__main__":
    main()

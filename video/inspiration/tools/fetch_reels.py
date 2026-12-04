#!/usr/bin/env python3
"""Download the reels listed in Apify instagram-scraper datasets into cache/<creator>/<shortCode>.mp4.

The datasets are the JSON exports of `apify/instagram-scraper` runs (resultsType "reels") saved in
cache/raw/<creator>.json. Instagram's video links expire after a few hours, so run this soon after
scraping. Videos stay in cache/ (gitignored): they are other people's work and are kept only as
local reference for analysis, never committed.

    python3 tools/fetch_reels.py [creator ...]
"""
from __future__ import annotations

import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "cache/raw"
UA = {"User-Agent": "Mozilla/5.0"}


def fetch(job):
    url, out = job
    if out.exists() and out.stat().st_size > 10_000:
        return out, "cached"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                data = r.read()
            out.write_bytes(data)
            return out, f"{len(data) / 1e6:.1f} MB"
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(3 * (attempt + 1))
    return out, f"FAILED {err}"


def main():
    creators = sys.argv[1:] or sorted(p.stem for p in RAW.glob("*.json"))
    jobs = []
    for c in creators:
        (ROOT / "cache" / c).mkdir(parents=True, exist_ok=True)
        for item in json.loads((RAW / f"{c}.json").read_text()):
            if item.get("videoUrl"):
                jobs.append((item["videoUrl"], ROOT / "cache" / c / f"{item['shortCode']}.mp4"))
    with ThreadPoolExecutor(6) as ex:
        for out, status in ex.map(fetch, jobs):
            print(f"{out.parent.name}/{out.name:20s} {status}")


if __name__ == "__main__":
    main()

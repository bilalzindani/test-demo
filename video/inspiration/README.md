# Inspiration library: SaaS launch videos

A reference library of 76 Instagram reels from two motion-design studios, built to guide the Penny
explainer (`../penny-explainer`) and any later launch video:

- [@kendel4204](https://www.instagram.com/kendel4204/), 39 reels, the source of the original "Evey" reference
- [@sultanmotions](https://www.instagram.com/sultanmotions/), 37 reels

| File | What it is |
|---|---|
| [`PLAYBOOK.md`](PLAYBOOK.md) | **Start here.** What the reels have in common (structure, copy, type, colour, motion, sound), the measured benchmarks, and how Penny compares |
| [`INDEX.md`](INDEX.md) | One table of every reel, most relevant first |
| [`reels/kendel4204.md`](reels/kendel4204.md), [`reels/sultanmotions.md`](reels/sultanmotions.md) | One write-up per reel: summary, structure, type, colour, transitions, sound, what is worth taking, and the measured numbers |
| [`catalog.json`](catalog.json) | All of the above in machine-readable form, plus the benchmark medians and Penny's own metrics |
| [`notes.yaml`](notes.yaml) | The hand-written notes for each reel (the source for the write-ups) |
| `tools/` | The scripts that fetch, measure and build everything |

## What is and isn't in the repo

This repo is public, and the reels belong to their creators. Only links, our own notes, measured
numbers and a short opening-line quote are committed. The videos, the frames, the contact sheets
and the full voiceover transcripts stay in `cache/`, which is gitignored. To look at a reel, follow its link.

## Rebuilding

The library is built in four steps. Each step can be re-run on its own.

1. **Scrape.** Run the Apify actor `apify/instagram-scraper` once per profile with
   `{"directUrls": ["https://www.instagram.com/<profile>/"], "resultsType": "reels", "resultsLimit": 40}`.
   Save each run's dataset as JSON to `cache/raw/<profile>.json`. A finished run's dataset can be downloaded from
   `https://api.apify.com/v2/datasets/<datasetId>/items?format=json&clean=1`.
2. **Download** the videos soon after scraping, because Instagram's links expire after a few hours:
   ```bash
   python3 tools/fetch_reels.py
   ```
3. **Measure** every video. Each takes about 20–40 s on 2 CPU cores. Use `--shard i/n` to run several workers, and
   `--no-asr` to skip speech:
   ```bash
   python3 tools/analyze_reels.py --shard 0/3 & python3 tools/analyze_reels.py --shard 1/3 & python3 tools/analyze_reels.py --shard 2/3 & wait
   ```
   To compare one of our own renders, link it into `cache/penny/` (for example
   `ln -s ../../../penny-explainer/render/penny_v2.mp4 cache/penny/penny_v2.mp4`) and run the script again.
   Files named `penny_*` are kept apart from the library and reported next to the benchmarks.
4. **Write notes and build.** Watch each new reel and add an entry to `notes.yaml`. The field list is at the top of
   that file. Then rebuild:
   ```bash
   python3 tools/build_catalog.py
   ```
   It reports any reel that has no notes yet.

Requirements: ffmpeg, plus the Python packages numpy, librosa, faster-whisper (the `base.en` model downloads on
first use), Pillow and PyYAML.

## What is measured

All measurements are made by `tools/analyze_reels.py`:

- **Picture**
  - hard cuts and softer compositional changes (ffmpeg scene scores, merged so that one transition counts once)
  - mean motion and the share of held frames
  - the share of dark and light frames
  - a dominant and accent colour palette
- **Sound**
  - tempo and onset density
  - strong percussive hits, and how many visual changes land within 0.1 s of one (compared with what chance would give)
  - integrated loudness, true peak and loudness range
- **Voice**
  - whether there is a voiceover
  - speech share and words per minute (faster-whisper)

Ten reels came down without their audio track; their sound fields are empty. Framed or split-screen
posts (breakdowns, storyboard vs final) are marked `metrics_ok: false` in the notes and left out of the benchmarks.

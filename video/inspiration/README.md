# Inspiration library: SaaS launch videos

A reference library of launch reels that Claude studies frame by frame before building a video
(see `../launch-kit`). It started with 76 Instagram reels from two motion-design studios, and new
channels can be added with one command (see **Adding a channel** below):

- [@kendel4204](https://www.instagram.com/kendel4204/), 39 reels, the source of the original "Evey" reference
- [@sultanmotions](https://www.instagram.com/sultanmotions/), 37 reels

| File | What it is |
|---|---|
| [`breakdowns/`](breakdowns/) | **Frame-by-frame script reads** of the best reels: every shot with its time, length, cut, what is on screen, how it moves, and the sound or VO beat, plus a beat map and the moves worth taking |
| [`PLAYBOOK.md`](PLAYBOOK.md) | **Start here.** What the reels have in common (structure, copy, type, colour, motion, sound), the measured benchmarks, and how Penny compares |
| [`INDEX.md`](INDEX.md) | One table of every reel, most relevant first |
| [`reels/kendel4204.md`](reels/kendel4204.md), [`reels/sultanmotions.md`](reels/sultanmotions.md) | One write-up per reel: summary, structure, type, colour, transitions, sound, what is worth taking, and the measured numbers |
| [`catalog.json`](catalog.json) | All of the above in machine-readable form, plus the benchmark medians and Penny's own metrics |
| [`notes.yaml`](notes.yaml) | The hand-written notes for each reel (the source for the write-ups) |
| `tools/library.py` | The one command for everything: add a channel, cut a reel's frames, study it, list what needs notes or a breakdown |
| `tools/` | The scripts behind it (fetch, measure, build) |

## What is and isn't in the repo

This repo is public, and the reels belong to their creators. Only links, our own notes and
shot-by-shot descriptions, measured numbers and short quotes are committed. The mp4s, the frames,
the sheets and the full voiceover transcripts stay in `cache/`, which is gitignored, so they live on the
machine that built the library. On a fresh clone, `python3 tools/library.py restore` lists the missing
videos and the exact scrape to run to get them back.

## Studying a reel frame by frame

```bash
python3 tools/library.py study DfZiBU0o2Cp
```

This cuts the reel's frame-by-frame read into `cache/frames/<code>/` the first time:

| File | What it is |
|---|---|
| `shots.jpg` | One tile per shot, labelled with its start time, length, cut type (✂ hard, ~ soft), ♪ if it lands on a sound hit, and the words spoken over it |
| `sheet_01.jpg`, `sheet_02.jpg`, … | The flipbook: a frame every 0.5 s (one beat at 120 BPM), 24 per sheet, with picture changes, sound hits and the words of each half-second marked |
| `f/<seconds>.jpg` | Every one of those frames on its own, to look closely at one moment |
| `read.md` | The whole read as a table: every shot with its timing, sound hits and full voiceover words |
| `words.json`, `shots.json` | Word timestamps (Whisper) and the shot list, for scripts |

Then it prints the table and the sheets to look at. Claude reads `shots.jpg` for the structure and the
flipbook sheets for what happens inside long shots (camera moves inside a UI often aren't detected as cuts).
What it sees goes into `breakdowns/<code>.md`: `python3 tools/library.py scaffold <code>` starts that file
with the measured timings filled in.

## Adding a channel

1. **Scrape it.** For Instagram, run the Apify actor `apify/instagram-scraper` with
   `{"directUrls": ["https://www.instagram.com/<profile>/"], "resultsType": "reels", "resultsLimit": 40}`;
   for TikTok, `clockworks/tiktok-scraper`. Save the run's dataset as JSON
   (`https://api.apify.com/v2/datasets/<datasetId>/items?format=json&clean=1`).
2. **Add it.** Do this soon after scraping, because the video links expire after a few hours:
   ```bash
   python3 tools/library.py add <profile> path/to/dataset.json
   ```
   This downloads the videos, measures them, cuts their frame-by-frame reads, rebuilds the index and lists
   the reels that need notes.
3. **Watch and write.** For each new reel, look at `cache/frames/<code>/shots.jpg` and add an entry to
   `notes.yaml` (fields at the top of that file), rating its relevance 1–5. For the best ones (relevance 5),
   run `python3 tools/library.py scaffold <code>`, read the flipbook sheets and fill in the breakdown.
   `python3 tools/library.py todo` lists whatever is left.

Videos from anywhere else (YouTube, Vimeo, a client's file): download them yourself, then run
`python3 tools/library.py add-files <channel> video1.mp4 video2.mp4 --url <where they came from>`.

## Rebuilding by hand

`library.py add` runs these steps for you. Each one can also be run on its own.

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

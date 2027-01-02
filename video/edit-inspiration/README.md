# Edit inspiration library

Reels from the Instagram channels whose editing we want to learn from, each one studied frame by frame, listened to
and measured. The numbers say how fast and how loud. The notes say what the editor did and why it works. The studio
(`../studio`) turns both into styles it can cut in.

| channel | why it is here | reels |
|---|---|---|
| [@lohitvisuals](https://www.instagram.com/lohitvisuals) | kinetic type, B&W with one red, sound design, cinematic mood pieces | 29 |
| [@_campstudios](https://www.instagram.com/_campstudios) | visual essays, 4:3, a new picture on every phrase; the most played reel here (10M) | 24 |
| [@daizyywho](https://www.instagram.com/daizyywho) | joyful, colourful lifestyle and brand edits: stickers, sparkles, the beat | 40 |
| [@versionzeromedia](https://www.instagram.com/versionzeromedia) | the best story scripts: business stories over archive, italic serif, red key word; and their new-year film for founders, one word at a time over pictures from everywhere | 41 |
| [@founded](https://www.instagram.com/founded) | founder money stories: moody B-roll, archive on black, red chapter cards | 40 |
| [@callumajreid](https://www.instagram.com/callumajreid) | two reels: day-in-a-city montages that pop objects white on the beat and put the title behind the foreground; a lyric edit in big script words | 2 |
| [@eightsenses.media](https://www.instagram.com/eightsenses.media) | the best teacher of single-take talking heads: huge words behind the speaker's head in a black-and-white room, the in-between words swapping in front, cards and photos around them, a sound on every move. Every reel is packaged as a before/after showcase opened on a hater's comment. Read at every frame | 40 |
| [@firsthourmedia](https://www.instagram.com/reel/DhnwY8cTmQj/) | one reel: an agency's launch film made of tinted archive footage. One circle carried through a dozen pictures, cuts that fly through a window or a letter, a second of black after the question. Read at every frame | 1 |
| [@earn.edits](https://www.instagram.com/earn.edits) | true stories in 40 s with almost no footage: every sentence is a stage of paper, cloth, wood or map under a camera that swings; also 26 promos for their After Effects scenes. The best openings and turns read at every frame | 40 |
| [@msmedia.production.team](https://www.instagram.com/reel/DhkwEIAPfDj/) | one reel: the traitorous eight told with real-looking 3D things on a table. Cards, dominoes, lit letters, a typed report, a pin board; the word is always an object. Read at every frame where it counts | 1 |
| [@artem.novitckii](https://www.instagram.com/reel/Dg5miA1BVhn/) | one reel, sent for the sound tools it shows (Openverse, Earshot, Real SFX); relevance 2, outside the benchmarks | 1 |

Start with:

- **[PLAYBOOK.md](PLAYBOOK.md)**: what the library teaches, per topic (hooks, structure, pace, look, frame, sound,
  posting), with the numbers and the reel each rule came from
- **[INDEX.md](INDEX.md)**: every reel, most useful first
- **[HOOKS.md](HOOKS.md)**: the same edit posted more than once with a different hook, and what each version got
- **reels/\<channel\>.md**: one section per reel: what it is, its structure, look, type, transitions, sound, what to
  steal, its numbers, and what it sounds like
- **breakdowns/\<code\>.md**: shot-by-shot reads of the best reels

## What is committed and what is not

The repository is public and the reels are other people's work. Videos, frames, stems and full transcripts stay in
`cache/` (gitignored), on the machine that studied them. Committed: links, our notes, the numbers, and short quotes
of a hook or a caption where the lesson needs them.

## Adding a channel

1. Scrape it with the Apify actor `apify/instagram-scraper`:
   `{"directUrls": ["https://www.instagram.com/<channel>/"], "resultsType": "reels", "resultsLimit": 40}`.
   Save the dataset as JSON. Instagram's video links expire within hours, so download soon after.
2. `python3 tools/library.py add <channel> <dataset.json>` does the rest: it downloads (adding the separate audio
   track where a reel has one), measures every reel, cuts the frame-by-frame read, rebuilds the index, and lists the
   reels that need notes.
3. Watch each reel through its sheets (`python3 tools/library.py study <code>`) and write its entry in `notes.yaml`.
   For a reel with no cuts, where everything moves inside one take, read every frame with the sound under it:
   `python3 tools/library.py fbf <code> --crop w:h:x:y` (one tile per frame with its time, the loudness of the
   non-voice stems, white ticks on the onsets, the word that starts there and listen.py's label; sheets of 60 frames
   in `cache/frames/<code>/fbf_*.jpg`). `--from/--to` pick a window, `--fps` a rate, `--crop` the part of a packaged
   frame that holds the edit.
   The fields are described at the top of that file. Mark re-posts with `repost_of` and say what the versions teach
   in `hook_note`.
4. `python3 tools/library.py build`, then update PLAYBOOK.md if the channel teaches something new.

Videos from anywhere else (TikTok, YouTube, files): `python3 tools/library.py add-files <channel> <video>...`.

## Tools

| tool | what it does |
|---|---|
| `tools/library.py` | the entry point: `add`, `add-files`, `frames`, `study`, `scaffold`, `todo`, `restore`, `build` (run it with `-h`) |
| `tools/fetch_reels.py` | downloads a scrape export's videos into `cache/<channel>/` |
| `tools/analyze_reels.py` | measures a reel: shots and cuts, how the cutting speeds up, whips, flashes, dips to black, letterbox, the grade (saturation, contrast, warmth, teal/orange, crushed blacks), tempo, the drop, sound hits against cuts, loudness and loudness range, the voiceover (Whisper) and its pace |
| `tools/listen.py` | listens to a reel or any file (below) |
| `tools/build_catalog.py` | builds `catalog.json`, `INDEX.md`, `HOOKS.md` and `reels/*.md` from the scrape exports, the metrics and the notes, with benchmarks per channel and per studio style |

## Listening: how Claude hears the music and the effects

`tools/listen.py` turns a soundtrack into something that can be read:

```bash
python3 tools/listen.py <code>                       # a library reel
python3 tools/listen.py some.mp4 --out DIR           # any video or audio file
python3 tools/listen.py ../studio/render/<slug>/<slug>.mp4 --out ../studio/render/<slug>/listen \
    --cuts ../studio/projects/<slug>/build/timeline.json   # our own edit, with its cuts
```

(`python3 ../studio/studio.py listen <slug>` runs the last one.)

- **Stems.** Open-Unmix splits the sound into vocals, drums, bass and other. Effects land mostly in "other" and
  "drums", the voice in "vocals".
- **The music.**
  - the BPM, the key, and the energy sections (intro, build, drop, outro)
  - the drop, and the stops (where the music cuts out for a beat)
  - the genre and mood, scored by CLAP against a vocabulary of editing music: phonk, drill, lofi, trailer, piano…
- **The effects.** Every strong transient and every swell, labelled by CLAP against a vocabulary of editing sounds:
  whoosh, impact, sub drop, riser, reverse swell, shutter, glitch, tape stop, pop, ding… Each hit says whether a
  picture cut lands on it.
- **soundmap.png.** One image on one time axis:
  - the waveform and the mel spectrogram
  - a lane per stem, the beat grid, the sections and the drop
  - every labelled effect, and the picture cuts
- **listen.md** says the same as text; **listen.json** has everything, for scripts.

Limits, measured on a control:
- **The voice leaks into the music stems.** A studio render with one known effect under a voice still came back with
  a dozen "record scratch" hits. These are consonants that leak into the music stems. Hits drowned by the voice
  (4 dB or more) are now left out.
- **CLAP still names some notes of the music bed** "ding", "cash" or "pop".
- **Quiet effects under a loud voice are invisible.** On Dg5miA1BVhn, whose card changes carry soft hits under the
  voice, it found none: the separation put them in the voice stem and the leak filter set the rest aside. "No
  effects" can mean well-mixed effects; check the cuts against the hits in `cache/frames/<code>/read.md`.
- **Genre words are a mood.** It heard a licensed Tame Impala song (lohit) as tense drill. The scrape's
  `musicInfo` names licensed songs.
- So read effect counts as an upper bound, and a label as "a short sound" unless the soundmap agrees. The music
  readings (tempo, sections, drop, stops, genre and mood) and the voice-over-music balance are the reliable part.

## Files

```
notes.yaml            our notes on every reel (hand-written)                 committed
breakdowns/<code>.md  shot-by-shot reads of the best reels                   committed
catalog.json, INDEX.md, HOOKS.md, reels/*.md   built                         committed
PLAYBOOK.md           the lessons                                            committed
cache/raw/            scrape exports                                         local
cache/<channel>/      the videos                                             local
cache/metrics/        measured numbers (studio_<slug>.json: our own renders) local
cache/frames/<code>/  frame-by-frame reads: frames, sheets, words, shots     local
cache/listen/<code>/  stems, soundmap.png, listen.md, listen.json            local
```

After a fresh clone, `python3 tools/library.py restore` says which videos are missing and how to fetch them again.
Requirements: ffmpeg, Python 3.11+, numpy, Pillow, PyYAML, librosa, faster-whisper; for listening also torch,
torchaudio, openunmix, transformers and soundfile.

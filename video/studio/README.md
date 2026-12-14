# Content studio: from an idea to a posted reel

A kit that covers the whole chain: idea → script → shot list → shooting → editing → posting. It cuts in the styles of
the channels in `../edit-inspiration`, measures every render against those channels, and listens to its own mix.
It edits real footage: beat-synced and phrase-synced cuts, speed ramps, whips, flashes, glitches, colour grades,
animated words, sound design and a loud, even mix. It can see what is in a frame (sky, people, buildings,
windows), so words sit behind the foreground and objects light up on the beat.

```bash
python3 studio.py new my-reel --style essay        # a project from the templates: brief, script, shot list, post, edit.json
python3 studio.py refs essay                       # the library reels to study for that style, and what to steal
# write brief.md → script.md → shotlist.md, film, put the clips (and voice.wav) in projects/my-reel/footage/
python3 studio.py footage my-reel                  # log the clips: shots, motion, light, colour; contact sheets to pick from
# name the shots in edit.json
python3 studio.py draft my-reel                    # plan + half-size render + contact sheets
python3 studio.py render my-reel                   # the final
python3 studio.py measure my-reel                  # our numbers against the library's reels of the same style
python3 studio.py listen my-reel                   # what the mix sounds like, with our cuts on the soundmap
python3 studio.py post my-reel                     # cover candidates with the profile grid's crop marked
```

`python3 studio.py -h` lists every command. The skill `.claude/skills/content-studio/SKILL.md` is how Claude runs
the chain.

## The chain

| step | what you write or run | what comes out |
|---|---|---|
| 1. idea | `brief.md`: one line, who it is for, three hooks of different kinds, the shape, the references | the hook to film first, and two to re-post |
| 2. script | `script.md`: voice-led = a line per shot at 180–200 wpm; music-led = a beat map | the words, and the picture for each line |
| 3. shot list | `shotlist.md`: every shot with framing, angle, lens, movement, fps, hold, light, sound, the edit move it serves, the reference reel | a list someone else could film from |
| 4. shooting | the clips in `footage/`, the voice in `footage/voice.wav`; `studio.py footage` | `build/footage.json` and contact sheets |
| 5. editing | `edit.json`; `studio.py plan / reframe / draft / render` | `render/<slug>/<slug>.mp4` |
| 6. checking | `studio.py measure / listen / sheets` | `measure.md`, `listen/soundmap.png`, sheets |
| 7. posting | `post.md`; `studio.py post` | cover, caption, hook variants to re-post |

No voice actor yet? A scratch voice times the edit before the real one is recorded. Use any offline TTS, e.g. Piper:
`pip install piper-tts`, `python3 -m piper.download_voices en_US-ryan-high`, then
`python3 -m piper -m en_US-ryan-high.onnx -i vo.txt -f footage/voice.wav --length-scale 0.88`.
Check the voice's licence before posting; that one is non-commercial. piper-tts itself is GPL-3.0 now: run it,
do not copy its code into this repo (`../REPOS.md` lists what the kit can fetch, with licences).

## Styles

Each style is one channel's editing turned into rules (`tools/styles.json`; any field can be overridden in edit.json
under `style_overrides`):

| style | from | lead | cut | moves | grade | words | sound | frame |
|---|---|---|---|---|---|---|---|---|
| **kinetic** | @lohitvisuals | music | 2 / 1 / ½ beat by energy | punch-in on the beat, whip on downbeats, black beat before the drop, flash + shake + ramp on it, glitch at a new section | `mono-accent` B&W with one red | slammed caps, one word per beat | phonk; whoosh, swipe, impact, sub drop, reverse swell, riser | 9:16 |
| **essay** | @_campstudios | voice | on every phrase | jump zoom on the talking head, soft whip at a new section | `warm-natural` | captions, 1–3 words, lower case | drill bed 8 dB under the voice; soft swoosh, pop on inserts | 4:3 |
| **joy** | @daizyywho | music | 2 / 1 / 1 beat | bounce on every beat, zoom on the drop, sparkles on the drop's downbeats | `pop` | stickers in colour pills | bounce; pops, bloops, sparkle | 9:16 |
| **archive** | @versionzeromedia | voice | on every phrase | slow pushes, black between chapters | `archive-film`: heavy grain, full colour, firm blacks | key words only, italic serif, the number in red | drill bed 8 dB under; boom on the black | 4:5 |
| **founder** | @founded | voice | on every phrase | pushes, red chapter cards, archive framed on black, a wordmark on every frame | `teal-amber` | key words, italic serif | drill bed 12 dB under; soft impact on each card | 9:16 |
| **cinematic** | @lohitvisuals' mood pieces | music | 4 / 2 / 1 beat | drift, letterbox, ramps into slow motion, dips to black, flash on the drop | `teal-orange` | a small serif title | epic; boom, sub drop, reverse swell | 9:16 |
| **daylife** | @callumajreid | music | 2 / 1 / 1 beat, a burst of 3-frame shots | hard cuts; white pops on the beat, the next shot's person as a white silhouette, a colour flip (see Picture devices) | `vivid` | a heavy red place name behind the foreground with a small script line; lyric words, small bold and huge script | bounce; whoosh + punch on the title, pops, a bloop, a click per burst frame, impact on the drop | 4:3 |

The numbers each style is held to (the library's medians and middle halves) are in
`../edit-inspiration/catalog.json` → `benchmarks.by_style`. `studio.py refs <style>` prints them.

## edit.json

```jsonc
{
  "slug": "my-reel", "title": "My reel",
  "format": "9:16",               // 9:16 · 4:5 · 1:1 · 4:3 · 16:9
  "fps": 30,
  "style": "kinetic",             // kinetic · essay · joy · archive · founder · cinematic · daylife
  "style_overrides": {},          // any field of the style, e.g. {"grade": "golden-night", "cuts": {"drop": "zoom"}}
  "clips": {"a": "footage/a.mp4"},// name → path (relative to the project, or absolute)
  "music": {"generate": "phonk", "seed": 1, "bpm": 140, "bars": [4, 4, 8, 2]},   // a generated bed, or
  "music": {"file": "song.mp3", "from": 31.5, "length": 30, "gain": 0},           // a song: its grid is read
  "music": {"file": "song.mp3", "lyrics": true},  // …and its sung words (Whisper), for say: cues and lyric captions
  "voice": {"file": "footage/voice.wav", "script": "the script, to help Whisper"},  // voice-led styles
  "captions": true,               // captions from the voiceover, grouped the style's way
  "accent_words": ["billion"],    // caption words in the accent colour
  "length": 30,                   // music-led: stop here; "tail": seconds after the last word (voice-led)
  "grade": "teal-orange", "letterbox": 0.12, "watermark": "MARK",   // style fields, set directly
  "shots": [
    {"clip": "a", "shot": 12, "beats": 2},            // music-led: a logged shot for 2 beats
    {"clip": "a", "in": 4.2, "say": "In 1975"},       // voice-led: from 4.2 s into the clip, starting on that phrase
    {"clip": "a", "shot": 3, "speed": "ramp", "x": 0.4, "y": 0.5, "zoom": "punch", "cut": "whip",
     "frame": "fit", "audio": "keep", "audio_gain": -6, "text": "GO", "text_kind": "slam", "accent": ["GO"], "fx": ["shake"]},
    {"kind": "black", "beats": 1},                    // black, or {"kind": "card", "color": "#E8202A"}
    // daylife devices (any style can use them):
    {"clip": "a", "shot": 5, "beats": 4, "pops": {"target": "window", "every": 0.5, "count": 4}, "silhouette": true},
    {"clip": "a", "shot": 6, "beats": 2, "tint": ["#D7263D", "#FF7EB6", "#3A5BFF"]},
    {"burst": [{"clip": "a", "shot": 7}, {"clip": "a", "shot": 9}], "beats": 2, "frames": 3}
  ],
  "text": [
    {"at": "beat:2", "words": "THE CITY FELL", "beats": 6, "accent": ["FELL"]},
    {"at": "drop", "words": "FIGHT BACK", "kind": "slam"},
    {"at": "say:two billion", "words": "$2 billion", "accent": ["$2"]},   // on screen while the phrase is said
    {"at": "shot:14", "words": "Tears of Steel", "kind": "title", "dur": 3, "y": 0.46, "size": 0.075},
    {"kind": "place", "words": "London", "over": "A day in", "at": 0.3, "dur": 3.1, "on": ["sky"], "flash": "beat:5"},
    {"kind": "lyric", "words": "the city *never* stops", "at": "drop", "x": 0.7}   // or "at": "say:the city never stops"
  ],
  "sfx": [{"at": "shot:14", "key": "boom_cinematic", "align": "onset", "over": 2, "offset": 0, "why": "the end card"}]
}
```

- **Shots.**
  - `speed`: a number, or `ramp` (fast, then slow motion, then out), `ramp-in`, `ramp-out`, `slow`, `fast`, `freeze`,
    or a curve `[[u, speed], …]` over the shot
  - `zoom`: `punch`, `jump`, `push`, `pull`, `drift`, `bounce`, a number, or a curve
  - `cut` (the transition into the shot): `cut`, `whip`, `zoom`, `flash`, `glitch`, `dissolve`
  - `x`, `y`: where the crop sits (0–1) when the clip is reframed to the format; `frame: "fit"` puts the whole
    clip on black instead
- **Cue times** (`at`): seconds, `drop`, `beat:N`, `shot:N` (the planned shot index), or `say:<phrase>`.
- **Text kinds:** `slam`, `caption`, `serif`, `sticker`, `title`, `label`, `place`, `lyric` (tools/text.py). Any cue
  can take `"on": ["sky"]` (drawn only there) or `"behind": ["person"]` (hidden there); see Picture devices.
- **Sound keys:** the files in `assets/sfx/`, plus `glitch` (synthesised). `align`: `onset`, `peak` (a whoosh
  peaks on the cut), `end` (a riser ends on the hit). `over`: where the cue sits against the bed around it, in dB.
  `"voice_safe": false` lets one cue stay loud over speech. `"sfx_under_voice_db"` at the top of edit.json (or in
  a style) sets how far under the voice effects stay while it speaks: 6 dB by default.
- **A sound the library does not have:** `python3 tools/find_sfx.py search "<what it sounds like>"` (see Finding a
  sound below).

## Picture devices

The daylife style (from @callumajreid's "A day in LONDON" and his lyric edit, both read at 10 frames a second in
the library) needs to know what is in the frame. `tools/masks.py` labels every pixel of the source frames it needs
with one of ADE20K's 150 classes, using `openmmlab/upernet-convnext-tiny` (MIT, about 2 s a frame on a CPU). The
planner computes the masks once and caches them in `build/masks/`, 12 per second of source; the renderer warps them
with the picture, so a reframe or a zoom keeps them in place.

| device | edit.json | what it does | sound (daylife) |
|---|---|---|---|
| text on the sky | a text cue's `"on": ["sky"]` or `"behind": ["person", "car"]` | the words show only on those classes, or hide behind them: the railing and the walkers pass in front of the title | – |
| place title | `{"kind": "place", "words": "London", "over": "A day in", "flash": "beat:5"}` | a heavy red word (Archivo Black) with a small script line (Great Vibes), dropped in from above in 0.2 s with vertical motion blur; `flash`: its letters go white one by one, 2 frames each | whoosh + soft punch as it lands; a pop on the flash |
| white pops | a shot's `"pops": {"target", "every", "count", "skip", "pick"}` | one object fills flat white for 3 frames on each beat (`every`: 0.5 for half beats) after the first; `pick: "each"` lights a new one each time, left to right, `"largest"` the biggest | a pop each |
| silhouette | a shot's `"silhouette": true` (or seconds) | the next shot's person (`silhouette_of`) appears white over the end of this shot, where they will stand after the cut | a bloop |
| colour flip | a shot's `"tint": ["#D7263D", "#FF7EB6", "#3A5BFF"]` (`tint_every`: 0.5 beat) | the whole frame in one colour per half beat: shadows black, highlights toward white | – |
| burst | `{"burst": [shots…], "beats": 2, "frames": 3}` | the window cut into 3-frame shots, cycling through the list, never across the drop | a click on every frame |
| lyric line | `{"kind": "lyric", "words": "the city *never* stops"}` | the words appear one by one, on the beats (`per: "half"`, `every`) or on the sung words (`at: "say:…"` with `music.lyrics`), small bold joining words and huge script (`*word*`) or heavy caps (`**word**`), each blurring in over 0.1 s, beside the subject (`x`, `y`); the cut clears them | – |

Pop targets: `building`, `tower`, `window`, `person`, `car`, `tree`, `water`, `bridge`, or any ADE20K class name.
- **Buildings that touch** (a skyline) are one region to the model, so `building` splits the skyline at its peaks:
  each tower or dome that stands above its neighbours is one object. Masts and cranes narrower than 3.5% of the
  frame are skipped. `tower` is the tallest peak, or a building standing alone in the frame.
- **Windows** are rectangles found in the picture (edges) on the building, kept when they line up with another of
  their size. It works on a facade filmed flat on; on a moving camera it finds fewer and some frames find none.
- **Check the frames of every pop**, not only the sheets (a pop lasts 0.1 s and a sheet frame comes every 0.5 s):
  the model can call scaffolding a building, and a pop on it is a white rectangle. In the demo, the domes shot lost
  its pops for that reason.
- **Shoot for it.** A locked-off wide with open sky for the title; a facade flat on; the person you cut to standing
  where the silhouette will be; ten details for the burst.

## How the edit is made

- **plan** (`tools/plan.py`): edit.json + the footage log + the music grid (+ the voice's word timings) →
  `build/timeline.json`. It makes every timing decision an editor makes and writes the reason next to each:
  - music-led styles cut on the beat grid, at the style's pace for the energy of each section, never across the
    drop, with a black beat at the stop
  - voice-led styles start each shot on the first word of its `say` phrase
  - it picks the part of the clip to play (around the motion peak for fast shots), slows a clip that is too short,
    and chooses each transition and its sound
- **render** (`tools/render.py`), the picture, per frame:
  - the source frame at the shot's remapped time (frames blended in slow motion)
  - one warp for the reframe, the zoom curve, beat pulses, shake and whip offsets
  - the transitions (a whip slides both shots with motion blur), the glitch
  - the grade as a lookup table (tools/grade.py), the colour flip, the vignette, the grain, the letterbox
  - white pops and silhouettes from the masks
  - the words (tools/text.py), cut by the masks where a cue says `on` or `behind`; sparkles, the watermark
- **render**, the sound:
  - the music is levelled upward, so a soft intro is not a dead intro
  - the voice is compressed and set against the music: under the words the music sits `music_under_voice_db` below
    the voice's speaking level, and between phrases it rises 3 dB. The render prints the measured gap.
  - kept clip sound ducks the music
  - every effect is placed by its alignment, then ridden to `over` dB against the bed (music + voice + clip) around
    it, so a whoosh is heard over a loud drop and does not jump out of a quiet intro
  - voice-safe: an effect that overlaps speech is turned down until it peaks at least `sfx_under_voice_db` (6 dB)
    under the voice there, measured on the voice track itself, word by word. The render prints the median gap. An
    effect that ends up buried this way is named, with the advice to move it into a pause
  - a sharp spike (a click) may not top the bed's own peak around it, or the limiter would pull the whole mix down
    on every click. The render prints how many effects it held; a held click is not called buried, because its spike
    still meets the music's peak
  - two-pass loudness to −14 LUFS with a −1.5 dBTP limiter (the AAC encode overshoots −1)
  - the render lists any cue that ends up buried
  - the buses are saved as `render/<slug>/bus_*.wav`
- **Encoding.** H.264, CRF 18, capped at 18 Mbit/s (grain is noise to an encoder; uncapped it doubles the file),
  AAC 320k. Drafts are half size, CRF 24.
- **Music without a song.** `tools/score.py` writes a royalty-free bed with an intro, a build, a stop and a drop
  (phonk 140 · drill 144 · pulse 104 · bounce 122 · epic 90 BPM) and its grid. The voice-led styles default to drill:
  the library's voice-led reels on their own audio run on dark lofi, drill or phonk beats at 118–152 BPM
  (PLAYBOOK.md → Sound).
  listen.py hears the drill bed as half-time lofi / hip hop, sad and nostalgic, and the bounce bed as trap / phonk,
  tense and energetic: usable, but not yet the bright joy a daizy-style reel wants. A real song is still better.
  A song: `studio.py music <slug> song.mp3 --from S` reads its beats, bars, sections, drop and stops
  (`tools/music.py`).

## Finding a sound

`tools/find_sfx.py` finds a sound the library does not have, listens to the candidates and keeps the best one:

```
python3 tools/find_sfx.py search "a quick vinyl record scratch" [--max 2.5]
python3 tools/find_sfx.py take 1 record_scratch
```

- **search** asks Openverse (api.openverse.org) for CC0 sounds only (Freesound, Wikimedia and others), downloads
  them into `cache/sfx_search/`, and ranks them with CLAP against your words, together with our own `assets/sfx`,
  so you see whether we already have it. It writes `audition.wav`, the top five one after another: listen before
  you take one. CLAP ranks by description; it is not an ear.
- **take** checks the licence again on the sound's own page, trims the silence before it, sets its peak to −1 dBFS,
  saves `assets/sfx/<key>.wav`, adds the credit row to `assets/sfx/CREDITS.md`, and records its alignment (a sound
  that peaks late is a whoosh: `peak`) in `assets/sfx/added.json`, which the planner reads.
- **rank** `"<words>" a.wav b.mp3 …` ranks any files you already have.
- Openverse allows a few anonymous requests a minute; the tool waits when it is asked to.

The split comes from a reel the user sent (library: Dg5miA1BVhn), which showed three tools: Openverse finds, Earshot
listens and ranks, Real SFX (Clipwing, MIT) places and ducks. find_sfx.py does the first two with our own CLAP.
The render's voice-safe levels and the mono check come from Real SFX's `--voice-safe` and `verify.py`.

## Checking a render

- **draft** writes contact sheets: one frame every 0.5 s, each labelled with the shot, the cut, the words and the
  ✦ sound cues.
- **reframe** draws each clip's crop on its source frame, to check that faces and words stay in.
- **measure** runs the library's analyser on the render and compares every number with the middle half of the
  library's reels in the same style: length, shot lengths, rapid cuts, whips, flashes, letterbox, saturation,
  contrast, warmth, tempo, cuts on hits, loudness, loudness range, VO pace. Outside the middle half is either a
  choice or a fix. It also folds the mix and every effect to mono, as a phone speaker plays it: an effect whose
  channels cancel is named.
- **listen** runs `../edit-inspiration/tools/listen.py` on the render with our cuts, so the soundmap shows whether
  each cut has its sound.
- **post** scores cover frames (sharpness, contrast, words; faces where OpenCV has its detector) and marks the
  profile grid's 3:4 crop.

## Demos

All three are cut from *Tears of Steel* (Blender Foundation, mango.blender.org), licensed CC-BY 3.0, with the
credit on screen (the end card, or a label on the last shot). The footage is not in the repo: download the 1080p
film from mango.blender.org into `cache/stock/tears_of_steel_1080p.mov`, then `python3 studio.py footage <slug>`
(or copy `projects/steel-demo/build/footage.json` into the other projects' `build/`: the same film, the same log)
and `python3 studio.py render <slug>`.

| project | what it tests | result |
|---|---|---|
| `steel-demo` | kinetic, 9:16, 32.6 s; a generated phonk bed, 59 shots on the beat grid, a black beat before the drop, a flash + shake + ramp on it, slammed words, a title card | −14.2 LUFS, LRA 4.7 LU, a cut every 0.54 s (faster than the library's kinetic reels, which measure says), B&W with one red |
| `steel-story` | archive, 4:5, 23.6 s; a voice-led story of the footage itself: every shot starts on its phrase (Whisper word timings), key words in red serif at `say:` cues | −14.0 LUFS, the voice 8.1 dB over the music, 194 wpm |
| `steel-daylife` | daylife, 4:3, 13.7 s, "A day in AMSTERDAM": the title on the sky behind the church tower, the tower and the windows popping white, the three walkers as white silhouettes before the cut to them, a 9-shot burst into the drop, a lyric line, a red-pink-blue flip; 51 masks | −14.0 LUFS; against callum's two reels: average shot 0.65 s (0.66), median shot 0.4 s (0.4), cuts on a hit 35% (35%), the same contrast and warmth; saturation 0.51 (0.44); the analyser counts the pops as flashes (1.5 per 10 s) |

The story's voice is a scratch voice (Piper, above) and is not committed; regenerate it from `projects/steel-story/vo.txt`.

## Files

```
studio.py                 the entry point
templates/                brief.md, script.md, shotlist.md, post.md, edit/<style>.json
tools/plan.py             edit.json → timeline.json            tools/render.py   timeline → mp4, mix, sheets
tools/footage.py          log the clips                        tools/grade.py    the looks (LUTs)
tools/music.py            a song's grid                        tools/text.py     the words on screen
tools/score.py, dsp.py    the generated beds                   tools/measure.py  against the library
tools/styles.json         the seven styles                     tools/post.py     covers
tools/find_sfx.py         find, rank and keep a CC0 sound      tools/masks.py    what is in a frame (sky, people, windows)
assets/fonts, assets/sfx  OFL fonts; CC0 sound effects (CREDITS.md; added.json: sounds kept with find_sfx)
projects/<slug>/          brief, script, shot list, post, edit.json; footage/ and build/ stay local
render/<slug>/            renders, sheets, measure.md, listen/ (local)
```

Requirements: ffmpeg, Python 3.11+, numpy, scipy, Pillow, opencv-python, librosa, soundfile, faster-whisper; for
the picture devices, torch and transformers (the model downloads on first use); for `listen`, the library's
listening requirements. See LEARNINGS.md for what the demos taught.

# Content studio: from an idea to a posted reel

A kit that covers the whole chain: idea → script → shot list → shooting → editing → posting. It cuts in the styles of
the channels in `../edit-inspiration`, measures every render against those channels, and listens to its own mix.
It edits real footage: beat-synced and phrase-synced cuts, speed ramps, whips, flashes, glitches, colour grades,
animated words, sound design and a loud, even mix.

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
Check the voice's licence before posting; that one is non-commercial.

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
| **matchcut** | @benkaluza.os | music | 2 / 1 / ½ beat, chapters of one rhyme | stills held on one shape in one place: seam, morph, iris, luma, spin, zoom; a push through a feature into the next world; one subject held over changing worlds; a loop | `neutral`, the plates' own colour | a serif title, scale labels in mono | pulse or phonk, a Shepard riser under it; tick on a seam, whoosh on a spin | 9:16 |

matchcut runs on stills, through `tools/matchcut.py`: see Match cuts below.

The numbers each style is held to (the library's medians and middle halves) are in
`../edit-inspiration/catalog.json` → `benchmarks.by_style`. `studio.py refs <style>` prints them.

## edit.json

```jsonc
{
  "slug": "my-reel", "title": "My reel",
  "format": "9:16",               // 9:16 · 4:5 · 1:1 · 4:3 · 16:9
  "fps": 30,
  "style": "kinetic",             // kinetic · essay · joy · archive · founder · cinematic
  "style_overrides": {},          // any field of the style, e.g. {"grade": "golden-night", "cuts": {"drop": "zoom"}}
  "clips": {"a": "footage/a.mp4"},// name → path (relative to the project, or absolute)
  "music": {"generate": "phonk", "seed": 1, "bpm": 140, "bars": [4, 4, 8, 2]},   // a generated bed, or
  "music": {"file": "song.mp3", "from": 31.5, "length": 30, "gain": 0},           // a song: its grid is read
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
  ],
  "text": [
    {"at": "beat:2", "words": "THE CITY FELL", "beats": 6, "accent": ["FELL"]},
    {"at": "drop", "words": "FIGHT BACK", "kind": "slam"},
    {"at": "say:two billion", "words": "$2 billion", "accent": ["$2"]},   // on screen while the phrase is said
    {"at": "shot:14", "words": "Tears of Steel", "kind": "title", "dur": 3, "y": 0.46, "size": 0.075}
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
- **Text kinds:** `slam`, `caption`, `serif`, `sticker`, `title`, `label` (tools/text.py).
- **Sound keys:** the files in `assets/sfx/`, plus `glitch` (synthesised). `align`: `onset`, `peak` (a whoosh
  peaks on the cut), `end` (a riser ends on the hit). `over`: where the cue sits against the bed around it, in dB.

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
  - the grade as a lookup table (tools/grade.py), the vignette, the grain, the letterbox
  - the words (tools/text.py), sparkles, the watermark
- **render**, the sound:
  - the music is levelled upward, so a soft intro is not a dead intro
  - the voice is compressed and set against the music: under the words the music sits `music_under_voice_db` below
    the voice's speaking level, and between phrases it rises 3 dB. The render prints the measured gap.
  - kept clip sound ducks the music
  - every effect is placed by its alignment, then ridden to `over` dB against the bed (music + voice + clip) around
    it, so a whoosh is heard over a loud drop and does not jump out of a quiet intro
  - two-pass loudness to −14 LUFS with a −1.5 dBTP limiter (the AAC encode overshoots −1)
  - the render lists any cue that ends up buried
  - the buses are saved as `render/<slug>/bus_*.wav`
- **Encoding.** H.264, CRF 18, capped at 18 Mbit/s (grain is noise to an encoder; uncapped it doubles the file),
  AAC 320k. Drafts are half size, CRF 24.
- **Music without a song.** `tools/score.py` writes a royalty-free bed with an intro, a build, a stop and a drop
  (phonk 140 · drill 144 · pulse 104 · bounce 122 · epic 90 BPM) and its grid. The voice-led styles default to drill:
  the library's voice-led reels run on dark lofi, drill or phonk beats at 118–162 BPM (PLAYBOOK.md → Sound).
  listen.py hears the drill bed as half-time lofi / hip hop, sad and nostalgic, and the bounce bed as trap / phonk,
  tense and energetic: usable, but not yet the bright joy a daizy-style reel wants. A real song is still better.
  A song: `studio.py music <slug> song.mp3 --from S` reads its beats, bars, sections, drop and stops
  (`tools/music.py`).

## Match cuts

A match cut holds one shape in one place while the world around it changes: an eye becomes a planet, a galaxy becomes
a snail shell. `tools/matchcut.py` makes them from stills (photos, scans, NASA and museum images), not footage. The
shape of it is in `../edit-inspiration/breakdowns/Dg2RWyjoS0K.md`; the skill `.claude/skills/match-cut/SKILL.md` is
how Claude runs it.

```bash
python3 studio.py new my-cut --style matchcut     # edit.json, plates.json, footage/plates/
# list the stills in plates.json: url, credit, license, page (and crop, to cut away a margin)
python3 studio.py match fetch my-cut              # download them (honours Retry-After)
python3 studio.py match auto my-cut               # guess each anchor: eyes, a circle, or the centre
python3 studio.py match anchors my-cut            # draw them on a 0–1 grid: LOOK, then fix every anchor by hand
# write the sequence in edit.json
python3 studio.py match check my-cut              # A | A+B with the anchor | B, for every cut
python3 studio.py draft my-cut                    # then render, measure, listen, post as for any project
```

**Plates** (`plates.json`). Each still has an `anchor`: the matched shape, in the picture's own coordinates. Either
`{"x", "y", "r", "angle"}` (centre from 0 to 1 across the width and height, `r` as a share of the shorter side,
`angle` in degrees clockwise from 3 o'clock) or two points `{"a": [x, y], "b": [x, y]}` (two eyes, a horizon).
`out` is a smaller feature inside it to push into (a pupil, a spiral's core); `through: 2` pushes 2× into the
anchor's centre instead. `flip` mirrors a still (a spiral that turns the other way), `border` is what fills where the
still ends (`reflect`, `black`, `replicate`), `adjust` is `{exposure, gamma, saturation}`, `label` is a line drawn
under that plate (the scale of the thing), and `crop` (`[x0, y0, x1, y1]`) is cut on download, after which the
anchor is in the cropped picture.

**The camera** (edit.json `camera`). Every anchor is drawn at the frame's `center` with radius `radius` × the frame's
height, so a cut lands shape on shape. `spin` is degrees a second, a number or keyframes `[[time, deg/s], …]`, and
it carries through every cut. `chain: true` (the default) starts each plate at the size the last one ended, so the
zoom never jumps; `push` zooms a plate with no `out` by that factor; `ease` is `linear | inout | out`.

**The sequence** (edit.json `sequence`). One item per shot: `plate`, `beats` (or `dur` in seconds), `in` (the
transition), `through` or `from`/`to`, `turn` (degrees added to this shot), `label` (`""` hides it), `border`.
`{"kind": "black", "beats": 1}` is a beat of black (the stop before a drop). Times anywhere in edit.json can be
seconds, `beat:N`, `bar:N`, `shot:N`, `drop`, `stop` or `end`.

| `in` | frames | what it is | from the reel |
|---|---|---|---|
| `seam` | 5 | a hard line through the centre: A on one side, B on the other, then B. `angle` (90 = vertical), `turns: true` turns the line with the spin, `line: 0.003` draws it (width as a share of the height) | the split face held 4–8 frames |
| `mix` | 4 | a dissolve: two shapes in one place read as a morph | the 2–6-frame morph |
| `wipe` | 6 | the seam moving across the frame | |
| `iris` | 7 | B opens from the centre (`from`: the radius it starts at, as a share of the anchor) | the eye opening into the next world |
| `luma` | 8 | B shows through A's darks first (`bright: true`: its lights) | |
| `spin` | 8 | a fast turn with rotational blur | |
| `zoom` | 6 | a punch with radial blur | the push through a feature |
| `flash`, `glitch`, `cut` | 5, 4, 0 | white, an RGB split, nothing | |

**Over it all.** `overlay`: `{"kind": "spiral"}` draws a golden spiral that turns with the camera and streams with
the zoom (`draw`: seconds to draw on, `color`, `width`, `glow`, `ccw`), or `{"kind": "image", "file" or "files"}` puts
a picture or a looping sequence over the plates (`color: "auto"` turns it dark or light against what is under it): a
constant subject. `text`, `fx` (`flash`, `shake`, `glitch` at a time), `sfx`, and `shepard`: a Shepard–Risset riser
(`rate` octaves a second or a `curve`, `gain` in dB against the music, `mute` ranges) that rises forever under an
infinite zoom. The style puts a sound on every kind of cut (`styles.json` → `matchcut.sfx`); `sfx_min_gap` and
`sfx_over` in edit.json thin them or set their level.

**Checks.** `plan` warns when a plate is pushed past 2.6× its pixels (soft) or leaves corners to a black border.
`check` draws every cut as A | A+B with the anchor circle | B: if the circles do not hold the same shape, fix the
anchor, not the cut.

## Checking a render

- **draft** writes contact sheets: one frame every 0.5 s, each labelled with the shot, the cut, the words and the
  ✦ sound cues.
- **reframe** draws each clip's crop on its source frame, to check that faces and words stay in.
- **measure** runs the library's analyser on the render and compares every number with the middle half of the
  library's reels in the same style: length, shot lengths, rapid cuts, whips, flashes, letterbox, saturation,
  contrast, warmth, tempo, cuts on hits, loudness, loudness range, VO pace. Outside the middle half is either a
  choice or a fix.
- **listen** runs `../edit-inspiration/tools/listen.py` on the render with our cuts, so the soundmap shows whether
  each cut has its sound.
- **post** scores cover frames (sharpness, contrast, words; faces where OpenCV has its detector) and marks the
  profile grid's 3:4 crop.

## Demos

The first two are cut from *Tears of Steel* (Blender Foundation, mango.blender.org), licensed CC-BY 3.0, with the credit on
the end card. The footage is not in the repo: download the 1080p film from mango.blender.org into
`cache/stock/tears_of_steel_1080p.mov`, then `python3 studio.py footage steel-demo` and
`python3 studio.py render <slug>`.

| project | what it tests | result |
|---|---|---|
| `steel-demo` | kinetic, 9:16, 32.6 s; a generated phonk bed, 59 shots on the beat grid, a black beat before the drop, a flash + shake + ramp on it, slammed words, a title card | −14.2 LUFS, LRA 4.7 LU, a cut every 0.54 s (faster than the library's kinetic reels, which measure says), B&W with one red |
| `steel-story` | archive, 4:5, 23.6 s; a voice-led story of the footage itself: every shot starts on its phrase (Whisper word timings), key words in red serif at `say:` cues | −14.0 LUFS, the voice 8.1 dB over the music, 194 wpm |
| `one-shape` | matchcut, 9:16, 24.0 s; 13 stills (NASA, ESA/Hubble, a Hiroshige print, iNaturalist) in one spin-zoom from a 170,000 light-year galaxy to a 2 cm snail shell, every cut on the spiral's centre: seams that turn with the spin, morphs, an iris, a stop beat, a golden spiral held over the drop, a Shepard riser, a loop | −14.1 LUFS, 52 plates, a change every 0.45 s, no plate past 2.6× |

The story's voice is a scratch voice (Piper, above) and is not committed; regenerate it from `projects/steel-story/vo.txt`.
`one-shape`'s stills are not committed either: `python3 studio.py match fetch one-shape` downloads them from the
sources in its plates.json, which also holds every credit and licence.

## Files

```
studio.py                 the entry point
templates/                brief.md, script.md, shotlist.md, post.md, edit/<style>.json, plates.json
tools/plan.py             edit.json → timeline.json            tools/render.py   timeline → mp4, mix, sheets
tools/footage.py          log the clips                        tools/grade.py    the looks (LUTs)
tools/music.py            a song's grid                        tools/text.py     the words on screen
tools/score.py, dsp.py    the generated beds                   tools/measure.py  against the library
tools/styles.json         the seven styles                     tools/post.py     covers
tools/matchcut.py         match cuts from stills: fetch, anchors, plan, check, render
assets/fonts, assets/sfx  OFL fonts; CC0 sound effects (CREDITS.md)
projects/<slug>/          brief, script, shot list, post, edit.json; footage/ and build/ stay local
render/<slug>/            renders, sheets, measure.md, listen/ (local)
```

Requirements: ffmpeg, Python 3.11+, numpy, Pillow, opencv-python, librosa, soundfile, faster-whisper; for
`listen`, the library's listening requirements. See LEARNINGS.md for what the demos taught.

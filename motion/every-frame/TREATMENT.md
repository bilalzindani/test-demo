# EVERY FRAME IS A DECISION — Study Nº 01

A 52-second kinetic manifesto about motion design, built entirely from code (Remotion, React, SVG).
Method: **lemo-opuscar** `DIRECTOR.md` (story, sound, rhythm, camera, review) +
**video-shotcraft** shot grammar (tuned recipe cards and demo parameters) +
a hand-made look built from lemo's **risograph**, **crayon book**, **marker on paper** and **iPad sketch** style
sheets: the film is an animator's **pencil test**, drawn on punched animation paper and printed in three riso inks.
(Version 1 was set in the Swiss Motion style; §10 says why it was redrawn.)

## 1. Three candidate structures

1. **A specimen sheet.** Twelve animation principles laid out like a type specimen, one per cell, the grid filling up.
   Elegant, but a list. No protagonist, no turn.
2. **Before / after.** The same 10-second sequence played twice: once "made by a machine", once "made by a designer".
   Clear, but the second half is predictable once the first has played.
3. **A dot learns to move (chosen).** A single keyframe dot interpolates linearly between two keys: correct and lifeless.
   Rewind. It is given a curve. From then on it is the one thing in the film that carries colour, and every
   principle that follows is something the dot *causes*. It ends as the dot on the "i" of "Mean it.", and the camera pulls
   back to show that frame as one sheet in a row of every drawing we have made, with blank sheets still to come.

Why 3: it has one subject (the dot), one goal (to stop *moving* and start *meaning*), one turn (rewind → bezier),
and an ending that echoes the opening (a dot on a line of frames → a sheet in a row of sheets).

## 2. Logline and arc

*A keyframe dot learns that motion isn't movement. Every frame is a decision.*

- **Setup** (0–7.4 s): linear interpolation. Even spacing, flat caption, a metronome. "This is movement."
- **Turn** (4.8–7.4 s): hard stop. Rewind. A graph-editor curve bends from linear to `cubic-bezier(.16,1,.3,1)`.
- **Development** (7.4–36.9 s): on the first downbeat the dot launches on that curve ("This is *motion*."), then
  performs seven principles: STAGGER, ANTICIPATE, OVERSHOOT, WEIGHT, MASK, TIMING, HOLD.
- **Breath** (36.9–38.8 s): HOLD. The music tape-stops. One bar of real silence. The dot does not move.
- **Peak** (38.8–46.2 s): RHYTHM. Every principle at once on a tilted wall of type, the dot bouncing across it on the beat.
- **Ending** (46.2–52 s): the wall collapses into the dot. "Don't just move it. *Mean it.*" The dot lands on the i.
  Pull back: this frame is one sheet of animation paper on the desk, in a row of every sheet we drew.

## 3. Benchmark

- **Learn from** the hand-drawn animator's desk (pencil tests, onion skins, x-sheets, timing charts pencilled on the
  drawing, punched paper on a peg bar); risograph prints (spot inks, misregistration, grain); 1970s soft-serif
  display type; title-sequence rhythm (a held silence before the biggest hit).
- **Do not take** any specific print, poster, film, character, melody, logo or typeface design.
  Fonts are OFL (Fraunces, Caveat).

## 4. Rules of this film (the system and the exception)

- Paper and three inks, nothing else: animation paper `#f3ead9`; **riso blue** `#2c43c6` is the key plate (type,
  floods); **sunflower** `#ffc93a` is the second plate (floods, highlighter, and the misregistered double hit printed a
  few px off under every big word); **fluorescent pink** `#ff4f9a` belongs to the dot and only to things the dot has
  touched (its onion skins, its curve, its trace). Pencil `#36323b` for the animator's notes. Grounds are cream paper,
  a blue flood or a yellow flood; pink is never a ground. The dot is the protagonist and the exception.
- Line first, colour second: in the prologue the dot is a pencil sketch; on the first downbeat it is inked (pink, with
  a cartoon shine) and comes alive.
- Two voices. **Fraunces** (variable: `opsz` 144, `SOFT` 100, `WONK` 1, `wght` 100–900, roman and italic) for the
  words the film is about. **Caveat** for everything the animator writes: captions, labels, numbers, notes. No mono,
  no timecode: data is handwritten, circled, crossed off, underlined, highlighted.
- Everything drawn boils: the whole drawing is displaced a hair differently every two frames (three drawings cycled);
  the paper under it does not. Riso grain (pinholes in the ink, toner dust on the paper) re-rolls on twos. Each sheet
  has its own paper. No vignette, no glow, no drop shadows except the paper's own.
- The margin: riso registration marks in the corners (three plates that never quite agree), the title and frame number
  in pencil, the scene on a strip of masking tape, the beat ticked off in four circles (the lit one coloured in pink).
- Chapter changes are **sheet pulls**: the next sheet of animation paper slides up onto the peg bar over the last one,
  showing its punched margin (an Acme round hole, two slots, the sheet number in pencil), landing a hair rotated and
  squaring up on the downbeat (7 frames, `cubic-bezier(.7,0,.2,1)`). One transition grammar, native to the subject.
- Whole-frame impacts: two (the drop-1 shake on beat 48, the TIMING impact frame on beat 76; 28 beats apart).
  Drop 2 is a hard cut out of the silence of HOLD, with no camera hit: the silence is the set-up, the cut is the hit.
  Every other beat hit is element-level (the dot, one word, one letter). Bar-line ground flips in RHYTHM are cuts
  with the wall's turn, not punches.

## 5. Shot list

| # | Beats | Shot | Framing / camera | Why |
|---|---|---|---|---|
| 1 | 0–24 | PROLOGUE: linear run, stop, rewind, graph, eased run | wide, locked; graph editor inset | the thesis needs a fixed frame to compare spacing |
| 2 | 24–32 | TITLE: dot flies to be the period of "Every frame is a decision." | medium; slow push-in on the dot | the dot is the subject; push = attention |
| 3 | 32–40 | STAGGER: dot rolls under the word, each letter rises as it passes | wide; lateral truck | cause → effect, ripple ordered by distance |
| 4 | 40–48 | ANTICIPATE: word + dot wind back over the riser, fire on the drop | medium; locked, tension in the subject | the music's anticipation *is* the word's |
| 5 | 48–56 | OVERSHOOT: word flies in, overshoots the dot-marked target, settles; live plot | wide; impact shake on the drop | show the curve we feel |
| 6 | 56–64 | WEIGHT: dot drops on the word four times; each hit adds 200 wght; it rests as a tittle | medium; tilt follows the drop | setup for the ending (dot on an i) |
| 7 | 64–72 | MASK: giant letters as windows onto lanes of eased dots; rush into the k | extreme wide → crash push | signature shot #1, transition made from the medium |
| 8 | 72–80 | TIMING: the dot on threes, impact frame, then on ones | wide; locked | same move, different soul |
| 9 | 80–84 | HOLD: the dot alone. Silence. A frame counter. | wide; locked | the breath |
| 10 | 84–100 | RHYTHM: tilted wall of every principle, the dot bouncing on the beat | 3D tilt, slow orbit + push | peak; the group photo |
| 11 | 100–113 | OUTRO: "Don't just move it. Mean ıt." dot → tittle; pull back to the row of sheets on the desk; a blank sheet slides into the pink marker frame | medium → extreme wide pull-out, locked frame | scale reveal, echoes the opening; the next frame is yours |

## 6. Cue map (130 BPM, beat = 13.85 frames @ 30 fps)

Music: *Cat Walk* (Arulo, Mixkit Stock Music Free License), arranged on the beat grid by `scripts/arrange_bgm.py`.

| Film beats | Music | Picture |
|---|---|---|
| 0–15 | none (projector + metronome ticks) | linear run on beats 1–8, stop on 8, rewind 10–12, graph 12–16 |
| 16–47 | track bars 8–15 (groove build, riser in bar 15) | launch on 16, title 24, stagger 32, anticipate 40 (wind-up 41–48) |
| 48–79 | track bars 16–23 (drop 1), tape-stop on the last half beat | overshoot 48, weight 56 (hits 57–60), mask 64 (rush 70.5–72), timing 72 (impact 76) |
| 80–83 | silence | HOLD |
| 84–99 | track bars 48–51 (drop 2) | RHYTHM wall, bar flips 88/92/96, collapse 99–100 |
| 100–113 | track bar 60 final hit + decay | outro, tittle on 103.5, pull-back 106–108.6, claw advance 109 |

## 7. Sound design table

| Section | Ambience | Foley | Music |
|---|---|---|---|
| Prologue | 24 fps projector flutter + motor hum | wall-clock tick per beat; latch clack on the stop; tape rewind; reverse swell into the launch | silence → groove on beat 16 |
| Title | projector (low) | whoosh on the dot's flight (panned with x); click on the period | build |
| Stagger | projector (low) | seven soft paper ticks, one per letter, decreasing level; tiny clicks as the letters hop back | build |
| Anticipate | projector (low) | rubber stretch over the wind-up; riser | riser |
| Overshoot | — | pass-by whoosh panned L→R; sub boom on the drop | drop 1 |
| Weight | — | four low thuds, heavier each time | drop 1 |
| Mask | — | backwards whoosh (inhale) + fast swoosh into the rush | drop 1 |
| Timing | — | flip-book riffle on threes; shutter on the impact frame; swoosh on ones | drop 1 → tape-stop |
| Hold | **silence** (everything, including the projector) | none | none |
| Rhythm | — | boom + sub drop on the cut out of silence; a soft tick per landing; film whoosh on each bar flip; reverse whoosh into the collapse | drop 2 |
| Outro | projector returns, then runs out (film tail flapping) | click as the dot lands on the i | final hit, decay |
| All chapter changes | — | projector claw clack + short film whoosh | — |

Silences: (1) the stop before the rewind, (2) HOLD. The first sound after each: the music's first downbeat, then drop 2.
Sound as transition: J-cut (rewind audio before the picture moves, riser before the release); L-cut (final hit decays under the pull-back).

## 8. Titles and captions

Captions are the animator's handwriting: column 1 (x = 150), Caveat 620 at 80 px, tilted −1.2°, written on letter by
letter (a wipe per letter, ≈ 0.75 frame apart; each letter with its own fixed tilt and lift), held to the end of the
chapter (≥ letters ÷ 15 + 1.5 s where the bar allows). Chapter words are Fraunces 900, 220–640 px, with the yellow
plate under them. Notes and numbers are Caveat 30–56 px.

## 9. Review (one fix round, as DIRECTOR.md §11 asks)

Checked on contact sheets (every 12 frames), 0.2 s strips of every pull-down, per-frame loudness plot, and stills.

| Check | Source | Result |
|---|---|---|
| Hold ≥ 1 s after key information lands | shotcraft R1 | title 2.4 s, every chapter word ≥ 1.5 s, HOLD 1.85 s, end card 1.2 s + strip |
| Whole-frame beat hits ≤ 3, ≥ 16 beats apart | shotcraft R4 | was 3 with drop 2 only 8 beats after the impact frame → removed the drop-2 camera slam; now 2 |
| Captions ≥ 56 px, read-text ≥ 32 px, the rest clearly texture | shotcraft Q11 | captions 80 px Caveat (its x-height is small, so it is set larger); notes meant to be read 40–56 px; axis numbers 28–34 px |
| One light effect per hero | shotcraft Q4 | no glows at all; the dot's only light is its drawn shine |
| One technique as hero, once | shotcraft P4 | stagger, anticipation, spring, squash/weight axis, text mask, sakuga timing, moving hold, 3D wall: each once |
| SFX pinned to frames, aligned by measured energy peak; repeats vary in level/pitch | shotcraft S2, S4 | all cues in `scripts/mix.py` are frame-addressed; stagger ticks step down 1.2 dB per letter, thuds step down in pitch |
| Output audio offset measured | shotcraft S5 | muxed with ffmpeg, decoded and cross-correlated at 5, 22, 35, 41 and 48 s: 0 samples |
| Three sound layers; ≥ 2 real silences; sound as transition ≥ 2× | lemo §6 | projector / foley / music; silences 0.51 s (stop) and 1.81 s (HOLD), measured; J-cut rewind, riser into the release, L-cut final hit under the pull-back |
| Loudness ≈ −14 LUFS, no black or empty frames | lemo §11 | −14.0 LUFS integrated, −1.1 dB peak, LRA 10.7 LU; only frame 0 and the designed end fade are empty |
| Not the demo again (≥ 4 of 6 differ from the Swiss Motion demo) | lemo §11 | structure, opening, signature shot, score shape and ending differ; the scale reveal is the shared idea |
| Every sound-table row is in the mix | lemo §11 | yes (table above ↔ `scripts/mix.py` sections) |
| Blank frames in transitions | lemo §10 | sheet pulls carry a composed frame from their first frame; ANTICIPATE no longer fades in from empty |
| Letters don't flicker; paper doesn't boil | lemo riso / marker-paper | handwriting is laid out once with fixed seeds; the boil is a low-frequency displacement (≈ ±1.7 px) on twos; paper sits outside it |
| Stroke-on fonts: no internal contours shown | v2 QA | the first MASK pass traced the letters with a stroke and showed Fraunces's overlapping contours; replaced by an offset yellow fill plate |
| Glyph-exact payoffs | v2 QA | tittle and full-stop positions measured from the font files with fontTools (roman i at each weight, italic i at 800, period at 800, the k's stem) and checked at full resolution |

## 10. Why it was redrawn (v2)

Version 1 was ink-black and bone with one vermilion accent, a Swiss grotesque, mono readouts, a timecode HUD, grain
and vignette. Clean, but it read as the default look of machine-made motion design. Version 2 keeps every frame of
timing and every sound (so the mix still lands to the sample) and changes what it is made of: paper instead of
screen, three printing inks instead of a signal colour, a soft wonky serif and a hand instead of a grotesque and
a mono, notes that are written, circled and crossed off instead of displayed, a margin instead of a HUD, a sheet
pulled onto a peg bar instead of a film pull-down, and lines that boil like drawings do. The dot gets a shine and
squashes like a rubber ball; impact moments get cartoon bursts, puffs of pencil dust and speed lines.

# EVERY FRAME IS A DECISION — Study Nº 01

A 52-second kinetic manifesto about motion design, built entirely from code (Remotion, React, SVG).
Method: **lemo-opuscar** `DIRECTOR.md` (story, sound, rhythm, camera, review) +
**video-shotcraft** shot grammar (tuned recipe cards and demo parameters) +
the **Swiss Motion** style sheet (grid, one family, one signal colour).

## 1. Three candidate structures

1. **A specimen sheet.** Twelve animation principles laid out like a type specimen, one per cell, the grid filling up.
   Elegant, but a list. No protagonist, no turn.
2. **Before / after.** The same 10-second sequence played twice: once "made by a machine", once "made by a designer".
   Clear, but the second half is predictable once the first has played.
3. **A dot learns to move (chosen).** A single keyframe dot interpolates linearly between two keys: correct and lifeless.
   Rewind. It is given a curve. From then on it is the one thing in the film that carries colour, and every
   principle that follows is something the dot *causes*. It ends as the dot on the "i" of "Mean it.", and the camera pulls
   back to show that frame as one cell in a strip of every frame we have made, with blank frames still to come.

Why 3: it has one subject (the dot), one goal (to stop *moving* and start *meaning*), one turn (rewind → bezier),
and an ending that echoes the opening (a dot on a line of frames → a frame on a strip of frames).

## 2. Logline and arc

*A keyframe dot learns that motion isn't movement. Every frame is a decision.*

- **Setup** (0–7.4 s): linear interpolation. Even spacing, flat caption, a metronome. "This is movement."
- **Turn** (4.8–7.4 s): hard stop. Rewind. A graph-editor curve bends from linear to `cubic-bezier(.16,1,.3,1)`.
- **Development** (7.4–36.9 s): on the first downbeat the dot launches on that curve ("This is *motion*."), then
  performs seven principles: STAGGER, ANTICIPATE, OVERSHOOT, WEIGHT, MASK, TIMING, HOLD.
- **Breath** (36.9–38.8 s): HOLD. The music tape-stops. One bar of real silence. The dot does not move.
- **Peak** (38.8–46.2 s): RHYTHM. Every principle at once on a tilted wall of type, the dot bouncing across it on the beat.
- **Ending** (46.2–52 s): the wall collapses into the dot. "Don't just move it. *Mean it.*" The dot lands on the i.
  Pull back: this frame is one cell in a film strip.

## 3. Benchmark

- **Learn from** Swiss International Style posters in motion (grid, flush-left, extreme scale contrast, one signal
  colour, snaps on the beat); the graph-editor culture of motion designers (curves, onion skins, x-sheets);
  title-sequence rhythm (a held silence before the biggest hit).
- **Do not take** any specific poster composition, title sequence shot, melody, logo or typeface design.
  Fonts are OFL (Archivo, Instrument Serif, JetBrains Mono).

## 4. Rules of this film (the system and the exception)

- Grounds: **ink** `#0d0d0c` and **bone** `#ece8df`. One signal colour, **vermilion** `#ff3d1c`, belongs to the dot
  and only to things the dot has touched (its ghosts, its curve, its trace). The dot is the protagonist and the exception.
- One family for display (Archivo variable: `wght` 100–900, `wdth` 62–125), Instrument Serif Italic for the two words
  that carry feeling ("motion", "Mean it"), JetBrains Mono for technical notes (timecode, frame counter, curve values).
- HUD: crop marks, timecode, frame counter `FR 0364 / 1560`, chapter index, a four-square bar counter that ticks on the beat.
- Chapter changes are **film pull-downs**: the next frame is pulled up through the gate by the claw (7 frames,
  `cubic-bezier(.7,0,.2,1)`, landing on the downbeat, frame line + sprocket holes visible). It's one transition grammar,
  native to the subject.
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
| 7 | 64–72 | MASK: giant letters as windows onto lanes of eased dots; rush into the K | extreme wide → crash push | signature shot #1, transition made from the medium |
| 8 | 72–80 | TIMING: the dot on threes, impact frame, then on ones | wide; locked | same move, different soul |
| 9 | 80–84 | HOLD: the dot alone. Silence. A frame counter. | wide; locked | the breath |
| 10 | 84–100 | RHYTHM: tilted wall of every principle, the dot bouncing on the beat | 3D tilt, slow orbit + push | peak; the group photo |
| 11 | 100–113 | OUTRO: "Don't just move it. Mean ıt." dot → tittle; pull back to film strip; the claw pulls a blank frame into the gate | medium → extreme wide pull-out, locked gate | scale reveal, echoes the opening; the next frame is yours |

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

Captions sit at column 1 (x = 150), 58 px Archivo 520, clip-revealed from the baseline, held to the end of the chapter
(≥ letters ÷ 15 + 1.5 s where the bar allows). Chapter words are 210–520 px. Technical notes 17–30 px mono (texture).

## 9. Review (one fix round, as DIRECTOR.md §11 asks)

Checked on contact sheets (every 12 frames), 0.2 s strips of every pull-down, per-frame loudness plot, and stills.

| Check | Source | Result |
|---|---|---|
| Hold ≥ 1 s after key information lands | shotcraft R1 | title 2.4 s, every chapter word ≥ 1.5 s, HOLD 1.85 s, end card 1.2 s + strip |
| Whole-frame beat hits ≤ 3, ≥ 16 beats apart | shotcraft R4 | was 3 with drop 2 only 8 beats after the impact frame → removed the drop-2 camera slam; now 2 |
| Captions ≥ 56 px, read-text ≥ 32 px, the rest clearly texture | shotcraft Q11 | captions 58 px; labels meant to be read raised to 32–34 px (title note, timing labels, HOLD counter, wght ladder, end card); data readouts stay dim texture |
| One light effect per hero | shotcraft Q4 | the only glow is the dot's tension glow in ANTICIPATE |
| One technique as hero, once | shotcraft P4 | stagger, anticipation, spring, squash/weight axis, text mask, sakuga timing, moving hold, 3D wall: each once |
| SFX pinned to frames, aligned by measured energy peak; repeats vary in level/pitch | shotcraft S2, S4 | all cues in `scripts/mix.py` are frame-addressed; stagger ticks step down 1.2 dB per letter, thuds step down in pitch |
| Output audio offset measured | shotcraft S5 | muxed with ffmpeg, decoded and cross-correlated at 5 s, 22 s, 38 s: 0 samples |
| Three sound layers; ≥ 2 real silences; sound as transition ≥ 2× | lemo §6 | projector / foley / music; silences 0.51 s (stop) and 1.81 s (HOLD), measured; J-cut rewind, riser into the release, L-cut final hit under the pull-back |
| Loudness ≈ −14 LUFS, no black or empty frames | lemo §11 | −14.0 LUFS integrated, −1.0 dBTP, LRA 10.7 LU; only frame 0 and the designed end fade are empty |
| Not the demo again (≥ 4 of 6 differ from the Swiss Motion demo) | lemo §11 | structure, opening, signature shot, score shape and ending differ; the scale reveal is the shared idea |
| Every sound-table row is in the mix | lemo §11 | yes (table above ↔ `scripts/mix.py` sections) |
| Blank frames in transitions | lemo §10 | pull-downs carry a composed frame from their first frame; ANTICIPATE no longer fades in from empty |

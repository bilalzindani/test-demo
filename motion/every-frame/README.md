# EVERY FRAME IS A DECISION — Study Nº 01

A 52-second kinetic manifesto about motion design, made entirely in code (Remotion + React + SVG, sound in Python),
drawn as an animator's **pencil test**: punched animation paper, three risograph inks, a soft wonky serif and a
pencil hand, every line boiling on twos.

![poster](poster.jpg)

**Film:** [`out/every-frame.mp4`](out/every-frame.mp4) (1920×1080, 30 fps, 52 s, −14 LUFS) · **SFX/ambience stem without music:**
[`out/every-frame-sfx-stem.m4a`](out/every-frame-sfx-stem.m4a) · **Stills:** [`out/stills/`](out/stills/) · **Treatment:** [`TREATMENT.md`](TREATMENT.md) · **Credits:** [`CREDITS`](CREDITS)

## The idea

A pencil sketch of a dot moves linearly between two keys, correct and lifeless, while a wall clock ticks. *This is
movement.* It stops. Silence. Rewind (the note is rubbed out). A hand-drawn curve bends from linear to
`cubic-bezier(.16,1,.3,1)`, and on the first downbeat the dot is inked (fluorescent pink, with a cartoon shine) and
launches on that curve: *This is motion.* From then on pink belongs to the dot alone, and every principle that
follows is something it causes:

| Chapter | What the dot does | Technique |
|---|---|---|
| TITLE | flies in and becomes the full stop of "Every frame is a decision.", and is circled: *the hero* | arc flight, push-in |
| 01 STAGGER | rolls under the word; each letter rises the moment it passes; an exposure sheet fills in with highlighter | ripple ordered by cause |
| 02 ANTICIPATE | word and dot wind back over the riser (squash, lean, tremble), tension coloured in box by box, and fire on the drop | anticipation → release |
| 03 OVERSHOOT | the word re-enters on a damped spring, sails past the dot, settles; the curve plotted by hand: *too far! +19%* | spring + per-letter drag |
| 04 WEIGHT | drops onto a dotless "ı" four times, kicking up pencil dust; each hit adds 200 `wght` (crossed off the list); it stays as the tittle | mass told by timing |
| 05 MASK | giant letters cut out of a blue flood are windows onto lanes of its ghosts ratcheting on the beat; the camera rushes into the k | text-as-mask rush (signature) |
| 06 TIMING | the same move on threes, a 2-frame impact frame, then on ones, with the timing charts an animator pencils | sakuga |
| 07 HOLD | one bar of real silence; it breathes (with little breath marks) | moving hold |
| RHYTHM | hops across a tilted 3D wall of every principle in three voices (upright, italic, handwritten); the wall collapses into it | the group photo |
| END | "Don't just move it. *Mean ıt.*" — it lands as the tittle; pull back: this frame is one sheet in a row of drawings on the desk, and a blank sheet slides into the pink marker frame: *next frame: yours* | scale reveal |

Chapter changes are **sheet pulls** (7 frames, the next sheet of animation paper slid up onto the peg bar with its
punched margin showing, landing a hair crooked and squaring up on the downbeat) — one transition grammar, native to
the subject.

## The look (and why)

The first cut was ink-black, bone and vermilion, a Swiss grotesque and mono readouts: tidy, and exactly what
machine-made motion design looks like. This version keeps every frame of timing and every sound, and changes what
the film is made of:

- **Paper and three riso inks.** Cream paper; blue is the key plate; yellow is the second plate, printed a few
  pixels off under every big word (the riso double hit); fluorescent pink is the dot's alone. Floods of blue or yellow
  change the ground per chapter.
- **Two voices.** Fraunces (soft, wonky, optical size 144) for the words the film is about; Caveat for the animator's
  hand: captions written on letter by letter, numbers, notes, labels. Nothing is a readout; things are circled,
  crossed off, underlined, highlighted, taped on.
- **It's drawn.** The whole drawing boils on twos (three drawings cycled, ±1.7 px), riso grain re-rolls with each
  print, each sheet has its own paper. Speed lines, impact bursts, puffs of pencil dust, a shine on the ball.
- **Exact where it matters.** The dot lands where Fraunces puts its own tittle and full stop, measured from the font
  files with fontTools.

## How the two libraries shaped it

**[video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft)** gave the *shot grammar and the quality bar*:
- its tuned easing set (`src/lib/ease.ts`, from `demos/_fixtures/Polish.tsx`) drives every move;
- recipe cards became chapters: split-text stagger, overshoot settle, text-as-mask rush (to 46× on a t^1.8 clock),
  sakuga on threes/ones with an impact frame, 3D type wall;
- its aesthetic rules were the review checklist: R1 holds, R4 whole-frame hits (the drop-2 slam was cut because it
  sat 8 beats after the impact frame), Q11 legible sizes, S2/S5 frame-pinned SFX and a measured audio offset, P4 one
  technique per hero.

**[lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar)** gave the *directing and the sound*:
- `DIRECTOR.md`: three candidate structures → one subject, one goal, one turn; a hook in the first second; an ending
  that echoes the opening; a treatment, shot list, cue map and sound table written before the build;
- sound first, three layers: a procedural 16 mm projector (ambience), frame-pinned foley, and the music arranged on
  the film's beat grid; two real silences; J-cut rewind, riser into the release, L-cut under the pull-back; −14 LUFS;
- its procedural audio code (`core/audio/sfx.py`, MIT) is the base of `scripts/foley.py`;
- the hand-made style sheets (risograph, crayon book, marker on paper, iPad sketch): spot inks and misregistration,
  grain that partly re-rolls, line first and colour second, letters that never flicker, a boil on twos, paper that
  does not boil, the only shadow being the paper's own.

## Build

```bash
pip install -r requirements.txt     # numpy scipy librosa soundfile pyloudnorm fonttools
./build.sh                          # music → mix → picture → mux → poster (≈ 7 min on 4 cores)
npm run studio                      # live preview (after one build, so the mix exists)
node scripts/qa.mjs tag 420 940     # QA stills + contact sheet in out/qa/
```

Needs Node 18+, Python 3.10+, ffmpeg and ImageMagick. The picture is rendered muted and the mix is muxed with
ffmpeg, so sync is sample-exact (measured lag 0 samples at three points).

```
src/
  lib/        timeline (beat grid, single source of time), tokens (palette, type), ease, ground, fonts, measure
  components/ PullDown (sheet pull), hand (pencil lines, circles, arrows, handwriting, tape, the dot), Hud (margin),
              Texture (paper, riso grain, line boil)
  shots/      Prologue, Title, Stagger, Anticipate, Overshoot, Weight, Mask, Timing, Hold, Rhythm, Outro
scripts/      arrange_bgm.py, mix.py, foley.py, qa.mjs
public/       fonts (OFL: Fraunces, Caveat), sfx (Freesound CC0)
```

Music: "Cat Walk" by Arulo (Mixkit Stock Music Free License) is used inside the film and downloaded by `build.sh`;
it is not redistributed here. See [`CREDITS`](CREDITS) for every third-party asset and its licence. Whoever publishes
the film is responsible for the materials used in it.

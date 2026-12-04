# EVERY FRAME IS A DECISION — Study Nº 01

A 52-second kinetic manifesto about motion design, made entirely in code (Remotion + React + SVG, sound in Python).

![poster](poster.jpg)

**Film:** [`out/every-frame.mp4`](out/every-frame.mp4) (1920×1080, 30 fps, 52 s, −14 LUFS) · **SFX/ambience stem without music:**
[`out/every-frame-sfx-stem.m4a`](out/every-frame-sfx-stem.m4a) · **Stills:** [`out/stills/`](out/stills/) · **Treatment:** [`TREATMENT.md`](TREATMENT.md) · **Credits:** [`CREDITS`](CREDITS)

## The idea

A keyframe dot moves linearly between two keys, correct and lifeless, while a wall clock ticks. *This is movement.*
It stops. Silence. Rewind. A graph-editor curve bends from linear to `cubic-bezier(.16,1,.3,1)`, and on the first
downbeat the dot launches on that curve: *This is motion.* From then on the dot is the only thing in the film that
carries colour, and every principle that follows is something it causes:

| Chapter | What the dot does | Technique |
|---|---|---|
| TITLE | flies in and becomes the period of "Every frame is a decision." | arc flight, push-in |
| 01 STAGGER | rolls under the word; each letter rises the moment it passes; a live dope sheet draws the offsets | ripple ordered by cause |
| 02 ANTICIPATE | word and dot wind back over the riser (variable `wdth` 100→66, skew, tremble) and fire on the drop | anticipation → release |
| 03 OVERSHOOT | the word re-enters on a damped spring, sails past the dot, settles; a live x(t) plot | spring + per-letter drag |
| 04 WEIGHT | drops onto a dotless "ı" four times; each hit adds 200 `wght`; it stays as the tittle | mass told by timing |
| 05 MASK | giant glyphs are windows onto lanes of its ghosts ratcheting on the beat; the camera rushes into the K | text-as-mask rush (signature) |
| 06 TIMING | the same move on threes, a 2-frame impact frame, then on ones, with animator timing charts | sakuga |
| 07 HOLD | one bar of real silence; it breathes | moving hold |
| RHYTHM | hops across a tilted 3D wall of every principle, one word per beat; the wall collapses into it | the group photo |
| END | "Don't just move it. *Mean ıt.*" — it lands as the tittle; pull back: this frame is one cell of a film strip, and the claw pulls a blank frame into the gate | scale reveal |

Chapter changes are **film pull-downs** (7 frames, the next frame pulled up through the gate with its frame line and
perforations, the claw seating it on the downbeat) — one transition grammar, native to the subject.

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
- the Swiss Motion style sheet: one family (Archivo, variable axes), flush-left on column 1, extreme scale contrast,
  one signal colour that is the protagonist and the exception, clip-reveal entrances, the precise snap curve.

## Build

```bash
pip install -r requirements.txt     # numpy scipy librosa soundfile pyloudnorm fonttools
./build.sh                          # music → mix → picture → mux → poster (≈ 3 min on 4 cores)
npm run studio                      # live preview (after one build, so the mix exists)
node scripts/qa.mjs tag 420 940     # QA stills + contact sheet in out/qa/
```

Needs Node 18+, Python 3.10+, ffmpeg and ImageMagick. The picture is rendered muted and the mix is muxed with
ffmpeg, so sync is sample-exact (measured lag 0 samples at three points).

```
src/
  lib/        timeline (beat grid, single source of time), tokens (palette, type), ease, ground, fonts, measure
  components/ PullDown (chapter transition), Caption/Reveal/Dot, Hud, Texture (grain, vignette)
  shots/      Prologue, Title, Stagger, Anticipate, Overshoot, Weight, Mask, Timing, Hold, Rhythm, Outro
scripts/      arrange_bgm.py, mix.py, foley.py, qa.mjs
public/       fonts (OFL), sfx (Freesound CC0)
```

Music: "Cat Walk" by Arulo (Mixkit Stock Music Free License) is used inside the film and downloaded by `build.sh`;
it is not redistributed here. See [`CREDITS`](CREDITS) for every third-party asset and its licence. Whoever publishes
the film is responsible for the materials used in it.

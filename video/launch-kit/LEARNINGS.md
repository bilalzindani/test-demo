# What makes a launch video work

Everything the kit knows, in one place. It comes from three sources:

- **The library.** 76 reels from two motion studios. Each was measured, and the best ones were broken down shot by shot.
  See [`../inspiration/PLAYBOOK.md`](../inspiration/PLAYBOOK.md) and [`../inspiration/breakdowns/`](../inspiration/breakdowns/).
- **Penny.** Three cuts of one explainer, and what each cut fixed. See [`../penny-explainer/README.md`](../penny-explainer/README.md).
- **This kit.** What turned out to matter when the rules became code.
- **Two style catalogues**, read for ideas (credited at the end of this file): one of whole film styles, one of
  single shot and transition techniques.

The planner (`tools/plan.py`) applies the timing and sound rules on its own. The rest is for whoever writes the
spec: the script, the scene choice, the content of each scene and the palette. The director (`tools/director.py`)
chooses the style.

## The targets

Measured on 28 SaaS launch reels. The middle half of the reels sits between the two numbers in brackets.

| | Library median (p25–p75) | Penny v2 (before the library) | Penny v3 (after) |
|---|---|---|---|
| Length | 64 s (47–112). The most-played reels are 33–52 s | 45 s | 49 s |
| A picture change every | **3.7 s** (2.4–6.7) | 5.6 s | 2.7 s |
| Changes that land on a strong sound hit | **27%** (20–40%). Chance is ~25%. The best reels reach 40–44% | 14% | 41% |
| Dark frames | 4% (0–43%) | 93% | 51% |
| Motion (mean frame difference) | 3.0 (2.2–3.2) | 1.6 | 2.7 |
| Voice pace | 140 wpm (115–153) | 156 | 148 |
| Loudness | −14 LUFS (every reel sits between −15 and −14) | −14.1 | −14.1 |

Aim for 40–55 s, 15–18 picture changes a minute, 40% or more of them on a hit, and 130–155 wpm.
`kit.py <slug> measure` prints the same table for a render.

## The arc

Nearly every launch reel follows it. Each step is one or more beats in the spec, and the scene type is in brackets.

1. **Hook and problem, 2–5 s** (`problem`). Say the pain flat: "Bookkeeping is a mess." or "Back-to-back calls. Notes
   everywhere." Show it with real-channel clutter: notifications, mail, overdue alerts, file names and calendar clashes.
2. **Turn, 1 bar** (`statement` with style `until`). "Until now." The cut is to black on a bar line, with a boom, and the
   music stops. It is the strongest single device in the library (ElevenLabs × Reception.ai, Penny v3).
3. **Promise, 1–2 bars** (`statement` with style `riser`). One line, then the riser into the first drop:
   "We just made it effortless." or "Meetings, minus the busywork."
4. **Reveal on the drop** (`reveal`). "Hi, I'm <Name>, your <role>." Name the AI like a hire. On "your" the mark moves
   above the role line.
5. **Features, 15–25 s, 3–5 beats.** One feature per beat, each named by a short status line ("Every receipt,
   matched."), each with its own scene:
   - `list`: connect or set up
   - `transform`: input becomes structured data
   - `rows`: things get sorted or labelled
   - `match`: two sides get paired
   - `progress`: the work gets done
   - `button`: hand it over
6. **Breakdown, 1 bar** (`statement` with style `breakdown`). "Then you get the full picture." or "Then it gets even
   better." The second drop follows.
7. **Proof on the drop** (`dashboard`, then `same` beats). Live numbers, one chart, a toast, and a number that moves
   from bad to good (`proof`: "2 days → 5 min").
8. **Ask** (optional: `chat`, then `same`). Ask it anything, and the answer arrives with bars.
9. **Close** (`contrast`, `triple`, `payoff`). "Stop X. Start Y.", then three verbs on three beats, then "Get your
   <thing> back." Use one or two of these three, or all three for a 55 s+ film.
10. **CTA** (`cta`). The name, then "Try it free today." The scene shows the wordmark, the tagline and the button.

## Writing the script

- **Use short, declarative lines.** Most are 2–7 words with a full stop. Write each line as if it lands on a beat,
  because it will.
- **Put one accent per line.** It is set in the italic serif with the moving gradient. Pick the word that carries the
  meaning ("forgotten.", "busywork.", "every"). The planner defaults to the last word for statements, the problem and
  the payoff, and to the name in the reveal.
- **Keep beat lines from running long.** Commas inside a beat are fine. A line of 12 or more words is two beats. Split
  a long sentence across beats at its commas: "Connect your bank and cards," / "snap your receipts," / "and I'll handle
  the rest." Each part gets its own scene.
- **Use repetition.** "Every transaction, categorized. Every receipt, matched."
- **Give the triple exactly three one-word sentences.** "Record. Recap. Remind." / "Snap. Match. Close."
- **Count the words.** 85–110 words make 45–55 s at the kit's pace.

## Showing it

- **Floors.** These are the defaults, following Penny v3. Its floor flips did more for its pace than anything else:
  they account for most of its motion score. Each change of floor is a hard cut on a beat.
  - Dark for the problem, the turn and the promise.
  - The cream reveal.
  - A light pastel floor for the walkthrough, with ink words and dark UI cards. Its last step is dark.
  - Dark for the breakdown.
  - Light for the dashboard and the chat.
  - Dark for the contrast, the triple's three floors, the dusk payoff and the black CTA.

  A beat's `"floor"` overrides the default.
- **Content.** Make the UI believable and specific: real-looking names, amounts, dates, owners and counts. Never use
  "Lorem". A fragment like "notes_final_v3.docx" does more than "Document".
- **Palette.** Pick one accent family (`tools/palettes.json`: ember, ocean, grape, forest, citrus) or a custom
  object. Match it to the brand.
- **Icons.** Use lucide names in kebab case (`calendar-check`, `audio-lines`). An unknown name renders as a dot.
  Check names in `node_modules/lucide-react/dist/esm/icons/`.

## Timing: what the planner does

- **Grid.** 120 BPM. Bar lines fall at 0.5 + 2k s, beats every 0.5 s, eighths every 0.25 s.
- **Phrases.** The voice is cut into phrases at the silences around them and re-placed:
  - The first word comes at 0.4 s.
  - Each phrase follows a gap: 0.45 s after `.`, `?` or `!`, 0.2 s after a comma, 0.35 s otherwise. The gap is snapped
    up to an eighth, + 0.05 s.
  - A scene cuts in on the beat (the kick) 0.2–0.65 s before its first word. Where that would clip the last word
    of the scene before, it cuts on the eighth note 0.3 s before.
- **Drops on bar lines:**
  - The reveal: its first word comes 0.08 s after the drop.
  - The dashboard: 0.1 s after the drop.
  - The CTA: the logo hits on the bar, and the voice comes 0.5 s later.
- **"Until now."** It gets a whole bar. The voice comes 0.55 s after the cut. The pickup starts on the next bar and
  drops on the bar after its line.
- **Contrast.** Sentence 1 starts on a bar or half-bar, with the music muffled under it. Sentence 2 comes on the next
  bar + 0.2 s, when the music opens and the capsule flips.
- **Triple.** A bar line with the empty cards, then one word on each of the next three beats, each a hard cut.
- **Minimum hold.** A scene stays up long enough for its animation, even when its line is short.
  - `list`: about 0.25 s per item + 1.4 s.
  - `dashboard`: about 3.5 s, or 5.3 s with a proof.
  - `chat`: about 4 s.

  Give a long animation a `same` beat, so the voice keeps going over it.
- **Punch-ins.** Every hold of 3 s or more gets a 1.08× punch-in, landing on its strongest sound: a click, chime,
  pop or ding, or a beat if there is none. On UI scenes the punch pushes in from the top line, so it stays in frame.
- **A slow push.** Every scene drifts 3.5% closer across its window, so no frame is ever still. The reveal, the
  triple and the CTA move their own camera.

## Sound: what the soundtrack does

- **Music.** One arrangement in F at 120 BPM, re-cut per film from the planner's sections:
  tension → silence ("Until now.") → pickup → groove A → breakdown → groove B → dream → final.
  - Every drop gets a crash, a reverse cymbal into it and 60 ms of silence before it.
  - The bed is muffled under the first half of the contrast.
- **Sound effects.** Every named moment a scene animates on has a sound. Examples:
  - notification pings as the problem's cards pop
  - a thud on the problem's accent word
  - a boom on "Until now."
  - an impact on each drop
  - a click and rising ticks on toggles
  - paper, shutter and scan sounds for captures
  - zips and dings for matches
  - a tick roll for counters
  - a chime for done
  - typing, send and pop sounds for chat
  - pops for bubbles, a ding on the contrast's last word
  - a boom on the logo, a sparkle on the button, a click on the button

  The cues are CC0 library recordings (`assets/sfx/`). Each is loudness-matched before its gain, so a click and a
  bell at the same gain feel alike.
- **Mix.**
  - Voice at −16.5 LUFS, compressed.
  - Music ducked 6 dB under the voice, sound effects ducked 4 dB.
  - Master at −14 LUFS, −1.2 dBTP.

## Hard-won lessons

- **Don't trust TTS word timestamps.** ElevenLabs' timestamps drift late, up to 0.7 s by the end of a take. Whisper
  `base.en` is closer, but around pauses it starts the next word where the last one ended. The kit takes phrase edges
  from the waveform instead: the sound after the last silence, and the silence before the next phrase. It stretches
  Whisper's words to fit. Check the result: `align.py` prints how many script words it matched. 90/93 on Penny's take
  is normal.
- **Generate the whole script as one take.** Separate takes for separate lines change the voice's energy between
  phrases. Add `[beat]` before "Until now." and per-beat tone tags (`[warmly]` for the reveal). One generation is
  enough. Never re-run one to "retry", because each run spends credits.
- **Change the picture twice as often as feels natural.** Penny v2 had 7 changes in 45 s and felt slow next to the
  library. v3 had 17.
- **Put the changes on the music, not near it.** Off-grid cuts read as sloppy even when every sound is in sync with its
  picture. v2 landed 14% of its changes on a hit, v3 41%.
- **Bring in light.** A film that is 93% dark reads as one long night scene. Most launch reels are light.
- **Sound every motion, then duck the effects under the voice.** At 1.5 dB of ducking, effects competed with words.
  4 dB fixed it.
- **Keep the line clear of the hero object.** Text over the orb or over a busy card loses its accent. Review the
  contact sheets for overlaps.
- **Check the accent colour against the floor it sits on.** A blue gradient word on a blue sky disappears. The payoff
  uses a light accent for this reason.
- **Punch in gently where the frame is full.** A line on the left and a card on the right fill the width, so a
  hard punch-in (HUD's 1.12×) pushes the line out of frame. The planner punches those scenes at 1.05× at most, from
  the middle; centred scenes keep the look's punch.
- **A floor in the spec belongs to a look.** `"floor": "light"` written for aurora means nothing on keynote's
  all-dark stage. The planner keeps a spec's floor only when the look has that kind of floor.
- **Start each scene with something on screen.** Every scene shows something on its cut frame. An empty floor for
  0.3 s reads as a dropped frame.
- **A product film shows the product, not type about it.** The first Signature reel was gold type on black with footage
  in a small frame, and it fell flat. The second puts the product in every shot, in real 3D, with a
  story (broken screen → new one) and a new colour behind each section.
- **Trace the brand's own logo.** A look-alike font is not their logo. A photo of the box, squared up, gives outlines
  clean enough to extrude; where foil glare breaks a letter, take it from another photo.
- **Gold and glass are only as good as what they reflect.** Build a studio of strip lights, turn it during the shot, and
  keep a low wash in front, or flat gold facing the camera goes black.
- **Ask what sound they want before scoring.** Synthesised beds and whooshes can put a client off the whole film. A
  licensed track by a musician, with every cut on its grid, needs no effects.
- **In `@remotion/three`, draw again after async textures arrive.** The canvas draws once per frame, before the video
  frames load. Hold the frame, load them, call `advance()`, then release it.
- **Two blended frames are a double image, not motion blur.** Averaging 60 fps down to 30 doubles the type on every fast
  move. Deliver 60 fps, or render many sub-frames per frame.
- **Test a grid of angles against the lights.** Foil and gloss change completely with a few degrees. One still with eight
  copies at eight angles, at the start, middle and end of the shot, settles it in seconds.
- **Seed tunnels with noise, not the golden ratio twice.** Golden-angle rotation with golden-ratio depth lines up into
  one spiral arm.
- **Phone footage wants steadying, a grade and a frame.** A brand's handheld clips (576 px wide, 20 fps) hold up when
  they are steadied (vidstab), graded warm and upscaled once in prep, then shown inside a frame (a phone panel) over a
  blurred, darkened copy of themselves. Full-bleed, they show their softness; framed, they read as a product shot.

## Using the library while writing a spec

Study two or three breakdowns close to the product before writing. Run `python3 ../inspiration/tools/library.py
study <code>` to print one breakdown with its sheets. For each one, note the hook, the device for the turn, how the
features are shown and how it closes. Take moves, not shots: a counter in a label as the hook, a light/dark flip per
list item, a stack of problem cards collapsing into the answer.

## Variety: never the same film twice

The two studios in the library don't have one house look. Across a channel the same arc is told in dark glass,
pastel sky, black-and-white grids, cream serif pages, colour chapters, terminal type and paper textures. A kit that
gives every product the Penny look makes every film feel like a remake. So the arc and the timing rules stay, and
everything you see and hear around them changes from film to film:

- **Run the director for every new film** (`python3 tools/director.py <slug> --write`). It picks one of seven looks,
  never the last film's look, and prefers looks that suit the product and haven't been used. Then it changes one or
  two things inside the look (the accent, the cut, the score, the entrance or the mark) to values that still fit it, so
  even a repeated look differs.
- **A look is a whole system, not a colour.** The picture, the type, how words arrive, what a cut does, the mark, the
  cards, the music and the sound effects change together. A swiss film with Penny's music and blur entrances is still a
  Penny film.
- **Fit before novelty, novelty before habit.** A security agent suits `hud` or `keynote`. A kids' language app suits
  `block`. A research tool suits `editorial`. Within the looks that fit, take the one used least lately. When nothing
  fits clearly, take the fresh one.
- **Study different reels every time.** The director names three reels whose style tags suit the look and that the
  last three films did not use, and one wildcard from another kind of film (a UI showcase or a brand promo). Borrow one
  move from the wildcard: a counter that climbs, a verb ladder, a tab bar, a photo insert.
- **Write the copy for the look.** `swiss` and `hud` want short, hard lines and numbers. `editorial` can take a longer,
  calmer sentence. `block` wants single big words. `riso` can be a little playful.
- **Check the accent on every floor of the look.** Each look has its own floors (paper, ink fields, colour blocks),
  and an accent that reads on one can vanish on the next. Read the stills before the draft:
  `python3 tools/kit.py <slug> stills 3 9.5 14 20 …`.
- **Grid cuts must finish whole, and their edge sits outside the scene.** The `pixel` and `dots` cuts give each cell
  its own threshold. Spread the thresholds so every cell is fully on when the cut ends, or the last cells snap in
  on one frame. Draw the leading band of signal-colour cells as its own layer between the two scenes: inside the
  incoming scene it would be clipped away and scaled by the scene's slow push, and the cells would no longer line up.
- **Frame where the word lands, not the word in motion.** The `select` frame is drawn around the word's final box,
  outside its entrance. Inside a `mask` entrance it would be clipped, and inside a `slam` it would shake with the word.
  On the accent floor its stroke turns to ink, like every accent there.

| Look | Feels | Suits |
|---|---|---|
| `aurora` | Warm, premium, friendly light | consumer AI, assistants, finance, wellbeing |
| `keynote` | A product keynote on a dark stage | developer tools, infrastructure, B2B, productivity |
| `swiss` | Precise, editorial grid, one signal colour | design tools, analytics, agencies |
| `riso` | Printed, tactile, indie | creator tools, community, consumer apps |
| `hud` | Technical, watchful, live | security, AI agents, monitoring, data |
| `block` | Loud, joyful, chapter by chapter | consumer, social, education, marketplaces |
| `editorial` | Calm, literate, trustworthy | writing, research, health, finance, professional services |

## Credits for the styles

The looks and the new motion were designed for this kit and written in our own words and code, with ideas from:

- **Lemo-Opuscar** by Lemomo (LemoLab) ([github.com/lemomo-ai/lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar)), a
  catalogue of whole film styles for coding agents. From it we took the idea that a style is a complete package, from
  picture to sound, and the families behind several looks: its dark keynote, risograph, Swiss motion, hologram HUD,
  halftone and Bauhaus-shapes styles. Its style documents are licensed CC BY-NC 4.0; no text or code from them is
  copied here.
- **video-shotcraft** by Vincentwei1021 ([github.com/Vincentwei1021/video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft),
  Apache-2.0), a catalogue of shot techniques. Its transition and typography categories shaped the cuts (bottom push,
  wipes, page turns, print textures, glitch) and the entrances and accents (typewriter, type entrances, marker
  underline). The kit's versions are our own implementations.
- **motion-remix** by MaksZeD ([github.com/MaksZeD/motion-remix](https://github.com/MaksZeD/motion-remix), MIT), a
  frame-exact Python rebuild of one motion-design study. It is a single fixed film, not a generator, and its `art/`
  folder was traced from someone else's video, so nothing of it is used here. Three of its techniques became options:
  the `pixel` cut (tiles switching on in a jittered staircase), the `dots` cut (a dot matrix whose discs grow until
  they merge), and the `select` accent (a selection frame with square handles, as when a layer is picked in a design
  tool). Each cut leads with a band of cells in the signal colour. The code is ours.

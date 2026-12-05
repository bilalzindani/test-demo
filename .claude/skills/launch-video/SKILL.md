---
name: launch-video
description: Make a SaaS or app launch video (45–55 s, voiceover, word-timed type, product UI scenes, music and sound effects) from nothing but a product description, with the launch kit in video/launch-kit. Use when the user describes an app, SaaS or product and wants a launch, promo, explainer or announcement video for it, or asks for a video "like Penny".
---

# Launch video from a description

The user gives a product description, and you deliver a rendered launch video. The kit in `video/launch-kit` does
the timing, picture, sound and measurement. Your job is the writing (the spec), the voice, and the review. Don't ask
the user questions that the description, the library or sensible defaults can answer. Make the choices, then say
what you chose.

Read first, once per session:

- `video/launch-kit/LEARNINGS.md`: the arc, the copy rules, the targets, and the lessons that cost a cut to learn
- `video/launch-kit/README.md`: the commands and the spec format, with every scene's data fields
- `video/launch-kit/projects/notara/spec.json`: a complete example spec

## 1. Pick the style, then study the reels it names

Never make the same film twice. Write a first `projects/<slug>/spec.json` with the slug, product, tagline and the
description in `_doc`, then run the director:

```bash
cd video/launch-kit
python3 tools/director.py <slug> --write    # look + one or two remixes, recorded in projects/history.json
```

It picks one of seven looks (aurora, keynote, swiss, riso, hud, block, editorial; see README.md), never the last
film's look, preferring looks that suit the product and haven't been used lately. It also changes one or two things
inside the look, and names three library reels plus one wildcard to study. Only override it when the user asks for a
look or the brand truly needs one (`--look <name>`); say which look you chose and why.

`video/inspiration/INDEX.md` lists all the reels, and `video/inspiration/breakdowns/<code>.md` has shot-by-shot
breakdowns of the best ones. Read the breakdowns of the reels the director named, and from each, note:

- the hook
- the turn device
- how the features are shown
- the close

When the cached video is present, `python3 video/inspiration/tools/library.py study <code>` also prints its contact
sheet paths. Read them to see the frames. Take moves, not shots, and borrow one move from the wildcard.

## 2. Write the spec

Write `video/launch-kit/projects/<slug>/spec.json`. The slug is the product name in lowercase with hyphens. Keep the
description in `_doc`.

- **The arc** (LEARNINGS.md): `problem` → `statement/until` → `statement/riser` → `reveal` → 3–5 product scenes →
  `statement/breakdown` → `dashboard` (+ `same`) → `chat` (+ `same`, optional) → `contrast` → `triple` → `payoff` →
  `cta`.
- **Length.** 85–110 words in all. Use short declarative lines and one accent word per line. Make the triple three
  one-word sentences, and the contrast "Stop X. Start Y.".
- **Splitting.** Split long sentences across beats at their commas. Give scenes with long animations (`dashboard`,
  `chat`) one or two `same` beats so the voice keeps talking over them.
- **Content.** Write specific, believable UI content: names, amounts, dates and counts that fit the product. Never
  write placeholder text. If the product is fictional, don't use real company names as brands in the UI.
- **Palette.** Choose a preset from `tools/palettes.json` that suits the brand, or a custom object. The look turns it
  into its own colours (spot inks for riso, one signal colour for swiss and editorial, colour blocks for block).
- **Write for the look.** `swiss` and `hud` want short, hard lines and numbers; `editorial` can take a calmer
  sentence; `block` wants single big words; `riso` can be playful. Keep the `style` the director wrote.
- **Voice.** Use `voice.voice_id` from `creative_list_voices`, or `DPS4z11jMpcp4W9xaQVY` ("May", a clear sales voice,
  used for every film so far). Use `voice.tone` `[confident]`, and `tone: "[warmly]"` on the reveal beat.

Then check the plan before paying for a voice:

```bash
cd video/launch-kit
python3 tools/kit.py <slug> estimate      # prints every scene's window, the floors and the music sections
```

If it runs past ~58 s, cut words. If a scene holds a long time with no voice, add a `same` beat or cut its content.
Then look at the style before paying for a voice: `python3 tools/kit.py <slug> stills 3 9 13 18 24 30 36 44 50` renders
those moments from the estimate into `render/<slug>/stills/stills.jpg` in a few seconds. Read it and check that every
accent word reads on its floor.

## 3. Generate the voice: one take, once

```bash
python3 tools/kit.py <slug> script        # prints the prompt and saves vo/script.txt
```

1. Send the printed text as the `prompt` of `creative_generate_speech`, with model `eleven_v4` and the spec's voice.
   Leave the generation count at its default.
2. Poll `creative_get_flow_run_status` until it completes.
3. Pick one take, and `curl` its `content_url` to `projects/<slug>/vo/take.mp3`.

**Never call a generation again to retry**: every call spends the user's credits. If the connector errors, stop. Tell
the user, and finish everything else with `estimate` (a silent draft), so the voice is the only missing step.

## 4. Build, draft, review

```bash
python3 tools/kit.py <slug> all           # align → plan → audio → half-size draft + contact sheets
```

- **Check the alignment.** `align` prints `matched N/M script words`. A few misses are normal. Many misses mean the
  take does not follow the script: read `build/align.json` and compare.
- **Read every `render/<slug>/sheet_NN.jpg`** with the Read tool. Each holds 24 frames, one every 0.5 s. Look for:
  - text overlapping the hero object, or other text
  - an empty frame on a cut
  - an accent word that disappears into its background
  - UI content that is cut off or unreadable
  - a scene that holds with nothing moving
  - words that appear before or after they are spoken (compare the sheet times with `build/timeline.json`)
- **Fix where the problem lives.** Content goes in the spec. Timing goes in `at` overrides or the line itself. Layout
  goes in the scene template under `src/scenes/`, kept general for every product. Then re-run `plan`, `audio` and
  `draft`. To look at one frame, extract it from the draft with ffmpeg and read it.

```bash
python3 tools/kit.py <slug> measure       # against the library: change rate, changes on a hit, wpm, loudness
```

Aim for one picture change every 3–4 s, 40% or more of the changes on a hit, 130–155 wpm and −14 LUFS. Scene
detection under-counts motion inside one UI, so weigh it with the sheets.

## 5. Final render and delivery

```bash
python3 tools/kit.py <slug> render        # render/<slug>/<slug>.mp4, 1080p
```

- **Send the MP4** to the user with `SendUserFile`. Write a few lines next to it: the look and why, the script, the
  palette, the scene list and the measurements.
- **Commit** `projects/<slug>/spec.json`, `projects/<slug>/vo/take.mp3` and `projects/history.json`, so the film can be
  rebuilt and the next one won't repeat its style. Don't commit
  `render/`, `public/projects/` or `projects/<slug>/build/`. They are generated, and the repository is public.
- **Mention fixes to the kit.** If you changed a scene template or the planner during review, say so. Those fixes help
  every later video.

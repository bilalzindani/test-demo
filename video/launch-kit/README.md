# Launch kit

Give it a product description and get back a 45–55 s launch video in the style of the best SaaS launch reels. The
video has a voice, word-timed type, product UI scenes, a music bed cut to the voice, and a sound effect on every
motion.

Claude does the writing. The kit does the timing, picture, sound and checks.

1. **Spec.** From the description, Claude writes `projects/<slug>/spec.json`: the script split into beats, a scene for
   each beat, and believable UI content. The director (`tools/director.py`) picks the film's style: one of seven
   looks, varied so that no two films in a row look or sound the same, and the library reels to study for it.
2. **Voice.** The script goes to ElevenLabs as one take, saved as `projects/<slug>/vo/take.mp3`.
3. **The kit:**
   - finds every word in the take
   - places each phrase on a 120 BPM grid
   - plans the scenes, moments, sound cues, music sections and punch-ins
   - builds the soundtrack
   - renders with Remotion
4. **Review.** Claude reads the contact sheets and the measurements against the library, fixes what it finds, and
   renders the final.

The workflow for Claude is in [`../../.claude/skills/launch-video/SKILL.md`](../../.claude/skills/launch-video/SKILL.md).
What the rules are and why is in [`LEARNINGS.md`](LEARNINGS.md).

## Commands

Run these from this folder:

```bash
python3 tools/director.py <slug>       # pick the style and the reels to study (--write to keep it, --look to force one)
python3 tools/kit.py <slug> script     # the ElevenLabs prompt (also saved to projects/<slug>/vo/script.txt)
python3 tools/kit.py <slug> estimate   # no voice yet: plan from guessed timings (renders silent)
python3 tools/kit.py <slug> align      # word times in the take
python3 tools/kit.py <slug> plan       # timeline + cues + the cut voice track
python3 tools/kit.py <slug> audio      # music + effects + mix → public/projects/<slug>/mix.wav
python3 tools/kit.py <slug> draft      # half-size render + contact sheets → render/<slug>/
python3 tools/kit.py <slug> measure    # pacing, sync and loudness against the library
python3 tools/kit.py <slug> render     # final 1080p → render/<slug>/<slug>.mp4
python3 tools/kit.py <slug> all        # align → plan → audio → draft
python3 tools/kit.py <slug> stills 3 9.5 14   # a contact sheet of those moments in seconds → render/<slug>/stills/
python3 tools/kit.py <slug> plan --style riso # try another look without touching the spec
npm run dev                            # Remotion Studio on the last planned project
```

Requirements:

- Node, with `npm install` run in this folder.
- Python 3 with `numpy scipy soundfile librosa faster-whisper pillow`.
- ffmpeg.
- On a headless box, Chromium at `/opt/pw-browsers/chromium`. The path is set in `tools/kit.py`.

## The spec

```jsonc
{
  "slug": "notara",
  "product": "Notara",                 // the name as spoken
  "wordmark": "notara",                // as set on the end card
  "tagline": "Your meetings, handled.",
  "cta": "Try Notara free",            // the button
  "url": "notara.app",                 // optional
  "palette": "ocean",                  // ember | ocean | grape | forest | citrus, or {"base": "ocean", "a1": "#…", …}
  "style": { "look": "riso", "cut": "push" },  // a look from tools/looks.json, or a look and overrides; aurora if absent
  "voice": { "voice_id": "…", "model_id": "eleven_v4", "tone": "[confident]" },
  "beats": [
    { "id": "problem", "scene": "problem", "line": "Back-to-back calls. Notes everywhere. Follow-ups forgotten.",
      "accent": ["forgotten."], "data": { "frags": [ … ] } },
    { "id": "until", "scene": "statement", "style": "until", "line": "Until now." },
    …
  ]
}
```

Every beat has these fields:

| Field | Required | What it holds |
|---|---|---|
| `id` | yes | A unique name |
| `scene` | yes | The scene type, from the table below |
| `line` | yes | The words as spoken and as shown |
| `style` | no | For `statement` |
| `data` | no | The scene's content |
| `accent` | no | Words (or indices) set in the look's accent treatment |
| `dim` | no | Words shown dimmed |
| `floor` | no | `dark`, `light`, `black` or `own`, to override the default |
| `tone` | no | An ElevenLabs tag spoken before the line, such as `[warmly]` |
| `at` | no | `{ "moment": "word" }` to pin a named moment to a word, or `{ "moment": 1.2 }` for seconds after the cut |

### Looks

A look is a whole style: the floors, how the brand palette is turned into colours, the ground under each scene, the
typefaces, how words arrive, how the accent word is set, what a cut does, the product's mark, the UI cards, grain and
glow, the music score and the sound-effect flavour. They are in `tools/looks.json`; any field can be overridden in the
spec's `style`.

| Look | Picture | Type and motion | Sound |
|---|---|---|---|
| `aurora` | Dark floor under a low aurora, pastel daylight floors, liquid orb mark, glass cards | Geist, words blur up, italic serif accent with a moving gradient | `bright`: plucks, four on the floor, bells |
| `keynote` | Near-black stage, hairline grid, one cool light, raised cards, app-tile mark | Inter Tight, words lit as spoken, accent glows; cuts expand out of a card | `night`: mallets, sub pulse, half-time; glass ticks |
| `swiss` | Flat paper and black, one signal colour, column guides, running head, flat disc mark | Flush-left Inter Tight rising out of a clip; knife wipes in the signal colour | `motorik`: driving straight beat, mallet ostinato; dry clacks, paper |
| `riso` | Warm paper, two spot inks, halftone blooms, paper slips with a key line and offset ink | Bricolage Grotesque stamped in, two-plate accent settling into register; stamp cuts | `lofi`: electric piano, swung dusty kit, vinyl; stamps |
| `hud` | Dark field in one cold hue, dot grid, scanlines, timecode, bracket frames, reticle mark | JetBrains Mono typed on the voice, accent scrambles and locks; glitch cuts | `synth`: saw arpeggio, sixteenth hats; blips and lock beeps |
| `block` | A saturated colour per scene, big shapes sliding, flat cards, disc mark | Heavy Inter Tight popping in, accent in an ink box; each cut pushes the next colour up | `pop`: I–V–vi–IV, octave bass, claps; bubbly pops |
| `editorial` | Cream paper, hairline rules, running head and folio, dark paper slips, ring mark | Instrument Serif, italic accent with a marker underline; page-slide cuts | `keys`: felt piano, brushes; paper foley |

Overridable values: `enter` blur · light · mask · slam · type · pop; `accent` serif · signal · box · underline ·
double · scramble · select (a design-tool selection frame with corner handles); `cut` blur · expand · wipe · stamp ·
glitch · push · slide · pixel (a staircase of square tiles) · dots (a halftone of growing discs); `mark` orb · tile · disc · stamp ·
reticle · ring; `card` glass · raised · flat · key · bracket · paper; `score` bright · night · motorik · lofi · synth ·
pop · keys · luxe (the scores are in `tools/audio.py`). A look's `remix` lists the alternatives the director may choose.

### Scenes and their data

`problem`
- `frags`: up to 12 cards of `{kind, title, sub?, who?}`. The kinds are `alert`, `message`, `event`, `mail`,
  `file`, `pill`, `bank` and `note`.
- Shows the line in a field of UI fragments. The cards pop with pings, a scribble lands on the accent, and everything
  flies out.

`statement`
- `style`: `until` (black, a bar of its own), `riser` (into the first drop), `breakdown` (the bar before the dashboard),
  or `plain`.

`reveal`
- `next`: `light` or `dark`. It is set automatically.
- "Hi, I'm X," beside the mark. On "your" the role line takes over and the mark moves above it, then the camera zooms
  through.

`list`
- `title`, `icon`, `items` of `{label, sub, icon, trail: toggle|check|chip|value, value?}`, and `done`.
- A card. The rows switch on one per eighth note.

`rows`
- `items` of `{label, amount?, chip, icon?}`.
- Rows get labelled.

`transform`
- `sources` of `{kind, label}`. The kinds are `receipt`, `doc`, `photo`, `mail`, `audio` and `chat`.
- `title`, and `fields` of `{k, v}`.
- Inputs fly into a capture frame, a scan runs, and the fields fill a card.

`match`
- `left`, `right`, `pairs` of `{a, b, value}`, and `badge`.
- Two columns get paired.

`progress`
- `label`, `value`, `caption?`, `cells?`, `strike?` and `done`.
- A grid fills and a ring climbs.

`button`
- `label`, `icon`.
- A big button that a cursor clicks.

`dashboard`
- `app`, `nav`, `heading`, `period`.
- `kpis` of `{label, value, delta}`.
- `chart` of `{title, bars: [0–1, …]}`.
- `toast` of `{title, sub, icon}`.
- `proof` of `{label, from, to}`.
- The narration continues in the `same` beats that follow it.

`chat`
- `question`.
- `answer` of `{title, value?, bars: [{label, v}], note}`.
- `time`.
- Shows a question typed and sent, then the answer card.

`same`
- No data. It continues the previous scene with the next line.

`contrast`
- No data. The line is two sentences: "Stop X. Start Y."

`triple`
- `icons`: three icon names. `sfx`: three sound kinds, optional.
- The line is three one-word sentences.

`payoff`
- No data. The dusk sky and the rising mark.

`cta`
- No data. It uses `wordmark`, `tagline`, `cta` and `url`. The line is usually "<Name>. Try it free today."

## Files

| Path | What it is |
|---|---|
| `projects/<slug>/spec.json` | The input |
| `projects/<slug>/vo/take.mp3` | The voice take |
| `projects/<slug>/build/` | Generated, not committed: `align.json` (word times), `timeline.json` (everything the picture and the soundtrack read) |
| `public/projects/<slug>/` | Generated, not committed: `vo.wav` (the cut voice), `mix.wav` (the soundtrack) |
| `render/<slug>/` | Generated, not committed: draft, final, contact sheets, `measure.json` |
| `tools/align.py` | Whisper word times, matched to the script, with phrase edges from the waveform |
| `tools/plan.py` | The planner: the timing rules, floors, accents, moments and cues, music sections, punch-ins, the cut voice |
| `projects/history.json` | The films so far and the style each got, so the director does not repeat itself |
| `tools/director.py` | Picks the look, one or two remixes and the reels to study for a film |
| `tools/looks.json` | The seven looks |
| `tools/audio.py` | The music scores, the sound effects (with the look's swaps) and the mix |
| `tools/dsp.py` | Synth instruments (pluck, bell, pad, mallet, electric and felt piano, saw), drums, short synthesized effects, filters, reverb, loudness, the limiter and the sample player |
| `tools/stills.mjs` | Renders chosen frames straight from the timeline, and a contact sheet of them |
| `tools/measure.py` | Metrics against `../inspiration/catalog.json` |
| `tools/kit.py` | The command line |
| `tools/palettes.json` | Palette presets |
| `src/Launch.tsx` | The film: the floors, the scene windows with the look's cut, the punch-ins, the grain |
| `src/lib/look.ts`, `src/lib/brand.tsx` | The look in context, floor colours, and the CSS variables words and cards read |
| `src/components/Atmos.tsx` | The grounds (aurora, stage, paper, print, HUD, blocks, editorial), grain, vignette and scanlines |
| `src/components/Words.tsx`, `Mark.tsx` | Word-timed type with every entrance and accent treatment; the product mark in every look |
| `src/scenes/` | The scene templates: `Type.tsx` (problem, statement, contrast, triple, payoff), `Brand.tsx` (reveal, cta), `Product.tsx`, `Insight.tsx` |
| `assets/sfx/` | CC0 sound effects and their sources (`CREDITS.md`, `sources.json`) |

## Product reels

A physical product with its own footage gets a bespoke composition in `src/reels/` instead of the spec planner:
vertical, and cut to the grid of a real track. The brand's photos, footage, music and renders stay out of git
(`public/projects/`, `render/`).

`SignatureReel` (Signature Combo, mobile LCD and touch panels) is the first: 23 s of real 3D (`@remotion/three`). A
cracked phone bursts and the new panel spins in, hundreds of them form a wall, one comes apart into its layers, the
film's four promises each get a shot, the factory's footage plays on a wall of panels, boxes land on the beat, and the
brand's crowned S closes it. There are no sound effects and no generated music.

| File | What it does |
| --- | --- |
| `reels/signature-combo/art.py` | Turns the brand's photos into artwork: flattens the box, traces the logo into outlines to extrude, redraws the film's print, and makes the foil maps |
| `reels/signature-combo/prep.sh` | Cuts, steadies, grades and upscales the footage |
| `reels/signature-combo/music.sh` | Fetches the licensed track and cuts it so the drop lands on the grid |
| `reels/signature-combo/finish.sh` | Motion blur (60 fps blended to 30), glow, grain and the music on the finished render |
| `src/reels/signature/kit3d.tsx` | The studio lights, materials, panel, box, shards and extruded logo |
| `src/reels/signature/fx.tsx` | Shaders on the glass: the lit screen, fingerprint, ripples, bubbles |
| `src/reels/signature/scenes3d.tsx` | The scenes and cameras, timed in bars and beats |
| `src/reels/SignatureReel.tsx` | The page behind the canvas, the type and labels in front |

```bash
python3 -I reels/signature-combo/art.py <box.jpg> <box-print.jpg> <film-mockup.jpg> <montserrat.ttf>
reels/signature-combo/prep.sh <factory.mp4> <foil.mp4>
reels/signature-combo/music.sh
node tools/stills.mjs - render/signature-combo/stills 0 4.3 8.3 21 --comp=SignatureReel --scale=0.4 --sheet
npx remotion render SignatureReel render/signature-combo/draft.mp4 --scale=0.5 --muted --props='{"dpr":0.5}'   # quick look at the motion
npx remotion render SignatureReel render/signature-combo/raw.mp4 --crf=11 --muted --props='{"fps":60}'   # blended to 30 fps by finish.sh
reels/signature-combo/finish.sh render/signature-combo/raw.mp4 render/signature-combo/signature-combo.mp4 public/projects/signature-combo/music.wav
```

## Test projects

`projects/notara/` is a made-up AI meeting assistant, written from a one-sentence description.
`projects/penny-kit/` rebuilds the Penny explainer from its original take. It is a check that the kit reproduces a
hand-made film from a spec alone.

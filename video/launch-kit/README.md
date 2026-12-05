# Launch kit

Give it a product description and get back a 45–55 s launch video in the style of the best SaaS launch reels. The
video has a voice, word-timed type, product UI scenes, a music bed cut to the voice, and a sound effect on every
motion.

Claude does the writing. The kit does the timing, picture, sound and checks.

1. **Spec.** From the description, Claude writes `projects/<slug>/spec.json`: the script split into beats, a scene for
   each beat, and believable UI content.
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
python3 tools/kit.py <slug> script     # the ElevenLabs prompt (also saved to projects/<slug>/vo/script.txt)
python3 tools/kit.py <slug> estimate   # no voice yet: plan from guessed timings (renders silent)
python3 tools/kit.py <slug> align      # word times in the take
python3 tools/kit.py <slug> plan       # timeline + cues + the cut voice track
python3 tools/kit.py <slug> audio      # music + effects + mix → public/projects/<slug>/mix.wav
python3 tools/kit.py <slug> draft      # half-size render + contact sheets → render/<slug>/
python3 tools/kit.py <slug> measure    # pacing, sync and loudness against the library
python3 tools/kit.py <slug> render     # final 1080p → render/<slug>/<slug>.mp4
python3 tools/kit.py <slug> all        # align → plan → audio → draft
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
| `accent` | no | Words (or indices) set in the accent serif |
| `dim` | no | Words shown dimmed |
| `floor` | no | `dark`, `light`, `black` or `own`, to override the default |
| `tone` | no | An ElevenLabs tag spoken before the line, such as `[warmly]` |
| `at` | no | `{ "moment": "word" }` to pin a named moment to a word, or `{ "moment": 1.2 }` for seconds after the cut |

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
| `tools/audio.py` | The music arrangement, the sound effects and the mix |
| `tools/dsp.py` | Synth instruments, filters, reverb, loudness, the limiter and the sample player |
| `tools/measure.py` | Metrics against `../inspiration/catalog.json` |
| `tools/kit.py` | The command line |
| `tools/palettes.json` | Palette presets |
| `src/Launch.tsx` | The film: the floors, the scene windows with hard or soft arrivals, the punch-ins, the grain |
| `src/scenes/` | The scene templates: `Type.tsx` (problem, statement, contrast, triple, payoff), `Brand.tsx` (reveal, cta), `Product.tsx`, `Insight.tsx` |
| `assets/sfx/` | CC0 sound effects and their sources (`CREDITS.md`, `sources.json`) |

## Test projects

`projects/notara/` is a made-up AI meeting assistant, written from a one-sentence description.
`projects/penny-kit/` rebuilds the Penny explainer from its original take. It is a check that the kit reproduces a
hand-made film from a spec alone.

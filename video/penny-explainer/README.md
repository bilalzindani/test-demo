# Penny: a SaaS explainer in three cuts

A motion-graphics product explainer for **Penny, your AI bookkeeper**. The product is fictional. The video was built in [Remotion](https://www.remotion.dev/) and is studied from the craft of a reference reel (the "Evy" launch video by kendel4204, plus four more reels from the same profile). It keeps the reference's taste but uses its own concept, palette, copy, UI, music and sound.

Three cuts (1920×1080, 30 fps, AAC 320k). v1 and v2 share the picture and the voice. v3 re-cuts them using the
[inspiration library](../inspiration/PLAYBOOK.md):

| Cut | File | Length | Type | Sound effects |
|---|---|---|---|---|
| v1 | `render/penny.mp4` | 45 s | Inter + Instrument Serif italic | 28 sound types synthesized in code |
| v2 | `render/penny_v2.mp4` | 45 s | Geist + DM Serif Display italic + Geist Mono | 45 real recordings from public CC0 libraries |
| v3 | `render/penny_v3.mp4` | 49 s | as v2 | as v2, sitting further under the voice |

## What was taken from the reference, and what changed

| Reference craft | In Penny |
|---|---|
| Hook, then problem, then a reveal on a music drop, then a feature walkthrough, then the payoff and CTA | Same arc: "Bookkeeping is a mess" → "We just made it effortless" → Penny → connect / snap / categorise / match / reconcile → live dashboard → ask → weeks vs. hours → CTA |
| Word-by-word kinetic type synced to the voice | Every word is keyed to its real VO timestamp (`src/data/vo.json`). Accent words use an italic serif with a shimmering gradient |
| Dark glass UI, depth-of-field blur, 3D-tilted cards, cursor clicks | Glass cards, tilted lists and calendars, a cursor with click ripples, and zoom-through transitions |
| A mascot orb | Penny's orb: a warm copper/blush/teal morphing blob |
| SFX on every motion, sitting on a music grid | 85 named moments in `src/data/events.json` drive the animation *and* the sound. Every pitched SFX is in the song's key |
| Blue/violet palette | Warm ink #09080C, copper #FF7A45, amber #FFB547, blush #FF8FA3, teal #5FE3CC, cream #FBF6EF |

## Timeline

| s | Scene | VO |
|---|---|---|
| 0.0 | Problem: a pile of UI fragments, notification pings | Bookkeeping is a mess. |
| 2.4 | Effortless: black screen, warm aurora rises, riser | We just made it effortless. |
| 4.5 | **Drop 1**: cream flood, orb pops | Hi, I'm Penny, your AI bookkeeper. |
| 7.5 | Show / Connect: bank toggles | Let me show you how it works. Connect your bank and cards, |
| 11.3 | Snap: receipts are scanned | snap your receipts, |
| 12.6 | Rest: "Hand it to Penny" click and light burst | and I'll handle the rest. |
| 14.5 | Categorized: chips pop in a rising scale | Every transaction categorized. |
| 16.9 | Matched: receipt-to-transaction lines | Every receipt matched. |
| 19.0 | Reconciled: 3D calendar sweep, month-end struck out | Reconciled in real time, not at month end. |
| 22.5 | Breakdown: grid zoom-through | Then you get the full picture. |
| 24.5 | **Drop 2**: dashboard camera move | Live P&L, cash flow and runway, ready every morning. |
| 29.5 | Ask: typing, answer card | Need an answer? Just ask. I'll pull the numbers in seconds. |
| 34.5 | Stop/Start: the music goes muffled, then lifts | Stop closing your books in weeks. Start closing in hours. |
| 38.8 | Evenings: dusk sky with the orb as the "o" | Get your evenings back. |
| 40.5 | **Logo hit**: eclipse horizon, wordmark, CTA | Try Penny free today. |

## Sound

- **Voice:** ElevenLabs (`eleven_v4`, voice "May"). `tools/build_vo.py` cuts the take into phrases on real silences and places each phrase on a 120 BPM grid. It then writes the word timings that the type animation follows.
- **Music:** original, synthesized in `tools/build_audio.py`: 120 BPM, F major, I–V⁶–vi⁷–IVmaj⁷. The bar lines fall at 0.5 + 2k s, so both drops, the breakdown, the muffled bar and the logo hit land on downbeats. The music has its own drums, offbeat bass, detuned pads, pluck arpeggio and FM-bell lead, with kick sidechain and filter automation.
- **SFX (v1):** 28 synthesized sound types, among them pings, whooshes, risers, impacts, clicks, ticks, bells, paper, shutter, typing and zips. Each event's gain, pan and pitch come from `events.json`. Each SFX is levelled by loudness rather than peak. v2 swaps these for library recordings (see above).
- **Mix:** the voice is compressed and peak-limited, and the music ducks about 6 dB under speech. The master hits about −14 LUFS integrated with a −1.2 dBTP ceiling, at 48 kHz stereo.

## v2: new type and library sound effects

### Typography

The reference reels set their headlines in **SF Pro Display** (Apple's system face), with an italic serif
for accent words and, in the IncomeAI reel, a monospace for data labels. SF Pro can't be shipped outside
Apple platforms, so v2 uses the closest free faces:

| Role | Face | Where |
|---|---|---|
| Headlines and UI | **Geist** (Vercel) | Every kinetic headline and all product UI |
| Accent words | **DM Serif Display** italic: bold, high-contrast, carries the copper gradient | *effortless*, *Penny*, *bookkeeper*, *categorized*, *matched*, *real time*, *full picture*, *hours*, *evenings back*, the tagline |
| Data labels | **Geist Mono**, uppercase and tracked | Dashboard tile labels, chart axis and legend, receipts, sheet formulas |

All three are SIL Open Font License 1.1 (licence texts in `public/fonts/licenses/`). Each cut sets its type
through CSS variables on the composition root (`TYPE` in `src/theme.ts`), so the scenes are shared and
`<Penny cut="v1" | "v2">` only swaps the tokens: families, headline weight and tracking, accent scale, label style.

### Sound effects from public libraries

v2 drops the code-synthesized SFX. Every effect is a real recording, all **CC0**:

- **Freesound**: 37 sounds (whooshes, risers, impacts, notification pings, bubble pops, chimes, paper, pencil, keyboard, scanner). Each one's CC0 licence is checked on its page when it is downloaded.
- **Kenney**: glass and tick UI sounds and a soft impact (Interface Sounds, Impact Sounds).
- **Remotion**: five sounds from the `@remotion/sfx` set (mouse click, switch, whip, whoosh, shutter). `ding.wav` is left out because it is not CC0.

The full list, with authors and links, is in `assets/sfx/CREDITS.md`.

`src/data/sfx_library.json` maps each of the 85 moments in `events.json` to a recording. It also says how to line the recording up with the moment:

- `onset`: start on the moment.
- `peak`: the loudest point lands on the moment. Used for whooshes.
- `end`: build up and land on the moment, then cut. Used for risers.
- `roll`: retriggered ticks.
- `segment`: a slice of a longer take.

Pitched moments (chip pops, chart bars, bubbles) are varispeeded so they still climb a scale. Every sound is levelled by loudness, then the event's gain, pan and reverb send are applied, and it goes into the same music, voice and master chain as v1.

The music bed is the same original synthesized track in both cuts.

## v3: re-cut from the inspiration library

The [inspiration library](../inspiration/PLAYBOOK.md) measured 28 SaaS launch reels and put v2 next to them. v2 changed
picture half as often as they do, landed few of its changes on the music, and was 93% dark where most of them are light.
v3 keeps every v2 scene and plays them on a new clock with these changes:

| | v2 | v3 | Library median |
|---|---|---|---|
| One visual change every | 5.6 s | 2.7 s | 3.7 s |
| Changes on a strong hit (chance) | 14% (23%) | 41% (22%) | 27% (25%) |
| Dark frames | 93% | 51% | 4% (a quarter of the reels: 43% or more) |
| Motion | 1.6 | 2.7 | 3.0 |

- **Two new bars.** "Until now." gets its own bar after "Bookkeeping is a mess", on black with a boom.
  "Snap. Match. Close." gets one before "Get your evenings back", with a hard cut per word on the beat (cream, ink,
  copper). Both lines come from a new take of the same voice (`assets/vo/takeC1.mp3`). The video grows to 49 s.
- **A light floor.** The walkthrough (Show → Matched) and the insights (Dashboard, Ask) play on a warm pastel floor,
  with ink words and dark UI cards. The problem, "Reconciled", the full-picture breakdown, Stop/Start and the dusk
  ending stay dark. Each change of floor is a hard cut on a beat or a hit.
- **Punch-ins.** Four one-frame reframes, each landing on a sound: the first toggle's click, the 100% chime, the
  answer pop and the "hours" ding. Each holds with a slow push and lets go on the next scene change.
- **A proof number.** In the dashboard, month-end close counts down from 12 days and lands on 4 hrs.
- **Sound.** The music is spliced, not re-composed: the "Until now." bar is silent apart from its boom, and the triple
  repeats the bar before it. Every v2 cue moves with its scene, and new cues mark the inserts and the proof number.
  The SFX duck 4 dB under the voice (v2: 1.5 dB).

How it is built:

- `src/data/v3.json` holds the timeline: where the two bars go in v2 time, the new voice clips, and the new SFX cues.
  The picture, the voice and the soundtrack all read it.
- `src/PennyV3.tsx` maps v3 time to v2 time, plays the new scenes (`src/scenes/V3.tsx`) inside the inserts, and runs
  the floor and the punch-ins.
- The light floor works through CSS variables with the v2 values as fallbacks. Each light scene sets `LIGHT_FLOOR`
  (`src/theme.ts`), and `glass()` cards keep their own light text. v1 and v2 render exactly as before.
- A few v3-only details (hard cuts into Dashboard, Stop/Start and Evenings, the proof chip) check `useCut()`
  (`src/lib/cut.ts`).

## Rebuild

```bash
npm install
npm run vo        # assets/vo/takeB.mp3 → public/audio/vo.wav + src/data/vo.json
npm run audio     # vo.wav + events.json → public/audio/mix.wav
npm run dev       # Remotion Studio
npm run render    # → out/penny.mp4

# v2
npm run fetch-sfx # sources.json → assets/sfx/*.wav (already committed; --force to refetch)
npm run audio:v2  # vo.wav + events.json + sfx_library.json → public/audio/mix_v2.wav
npm run render:v2 # → out/penny_v2.mp4

# v3 (needs vo.wav from npm run vo)
npm run vo:v3     # vo.wav + assets/vo/takeC1.mp3 + src/data/v3.json → public/audio/vo_v3.wav + src/data/vo_v3.json
npm run audio:v3  # → public/audio/mix_v3.wav
npm run render:v3 # → out/penny_v3.mp4

node tools/stills.mjs out/stills 4.6 17.9 41.4              # quick review stills (v1)
COMP=PennyV2 node tools/stills.mjs out/stills 4.6 17.9 41.4 # (v2)
```

Python needs `numpy scipy soundfile librosa`. On a headless box, add `-- --browser-executable=/path/to/chromium` to `npm run render`.

To retime a moment, edit its `t` in `src/data/events.json` and rerun `build_audio.py`. The scene and its sound move together.

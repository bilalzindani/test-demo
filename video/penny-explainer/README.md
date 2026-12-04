# Penny: 45-second SaaS explainer

A motion-graphics product explainer for **Penny, your AI bookkeeper**. The product is fictional. The video was built in [Remotion](https://www.remotion.dev/) and is studied from the craft of a reference reel (the "Evy" launch video by kendel4204, plus four more reels from the same profile). It keeps the reference's taste but uses its own concept, palette, copy, UI, music and sound.

Final render: `render/penny.mp4` (1920×1080, 30 fps, 45 s, AAC 320k)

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
- **SFX:** 28 synthesized sound types, among them pings, whooshes, risers, impacts, clicks, ticks, bells, paper, shutter, typing and zips. Each event's gain, pan and pitch come from `events.json`. Each SFX is levelled by loudness rather than peak.
- **Mix:** the voice is compressed and peak-limited, and the music ducks about 6 dB under speech. The master hits about −14 LUFS integrated with a −1.2 dBTP ceiling, at 48 kHz stereo.

## Rebuild

```bash
npm install
npm run vo        # assets/vo/takeB.mp3 → public/audio/vo.wav + src/data/vo.json
npm run audio     # vo.wav + events.json → public/audio/mix.wav
npm run dev       # Remotion Studio
npm run render    # → out/penny.mp4
node tools/stills.mjs out/stills 4.6 17.9 41.4   # quick review stills
```

Python needs `numpy scipy soundfile librosa`. On a headless box, add `-- --browser-executable=/path/to/chromium` to `npm run render`.

To retime a moment, edit its `t` in `src/data/events.json` and rerun `build_audio.py`. The scene and its sound move together.

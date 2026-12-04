# SaaS launch video playbook

What 76 reels from two motion studios (@kendel4204 and @sultanmotions) say about making a SaaS
launch or explainer video. Each reel was watched (as a 30-frame contact sheet) and written up in
[`notes.yaml`](notes.yaml), and measured by [`tools/analyze_reels.py`](tools/analyze_reels.py).
The per-reel write-ups are in [`reels/`](reels/) and the one-table overview is [`INDEX.md`](INDEX.md).

The library holds 40 SaaS launch reels, 26 UI or website showcases, 7 brand promos and 3 others.
24 reels are rated 5/5 for relevance. The numbers below come from the 28 SaaS launch reels that were measured
as clean, full-frame films. Breakdown posts and storyboard-vs-final splits are left out of the numbers
because their cuts and motion describe the frame around the film, not the film itself.

## Study these first

| Reel | Why |
|---|---|
| [Evey, AI interviewer](https://www.instagram.com/reel/DfZiBU0o2Cp/) | The reference Penny was built from. Word-by-word type on the VO, a mascot "Hi, I'm…" on the first drop, and "Stop X. Start Y." before the CTA. 44% of its visual changes land on a musical hit |
| [HowDo, structure breakdown](https://www.instagram.com/reel/DcLzGYovY9B/) (952K plays) | The most-viewed reel by far. A plain explainer framed by an Intro · Problem · Use Case · CTA tab bar, which makes the structure the hook |
| [Pulse](https://www.instagram.com/reel/DeOxEFsItr5/) (136K) | Black and white with one neon green. A funnel told as a chain of numbers. The CTA's key word sits in a label box |
| [ElevenLabs × Reception.ai](https://www.instagram.com/reel/DeG-RM-INce/) (86K) | "Until now." as the turn. The same sentence repeats with the objects swapped for each audience. Dither dissolves |
| [Storlox](https://www.instagram.com/reel/DdZBYYrvG9o/) | The cleanest Problem → Intro → Features → CTA. One painted landscape is the brand world, and the UI floats in it |
| [Booqra](https://www.instagram.com/reel/DfSCMz-vbau/) | Closest to Penny's type: a sans headline with one italic-serif word. Pastel floor, dark UI, a stat counting from bad to good |
| [IncomeAI](https://www.instagram.com/reel/Dfo5LINtWGH/) | Monochrome plus one green. Tracked mono labels, HUD corner ticks, "We're not upgrading X. We're reinventing it." |
| [LandAtlas](https://www.instagram.com/reel/DeblAWmI7qf/) | Penny's look done for a whole video: near-black with an aurora floor and teal label boxes. Ends on three stacked verbs |
| [Concierge by Kiln](https://www.instagram.com/reel/DgM_PRGocHp/) | Warm off-white, terracotta and a book serif. One chat bar is the hero, and every feature grows out of it as a card |
| [HowDo SFX-only cut](https://www.instagram.com/reel/Db0Sqe_vHNN/) | Listen to this before mixing. Every word and every sticker has its own sound |

## The numbers

Median, with the middle half (25th to 75th percentile) in brackets. Penny v1, v2 and v3 are measured with the
same script. v1 and v2 came first, and the notes below are about them. v3 is the cut made from this playbook
(see "Penny against the library" at the end).

| | SaaS launch reels | Evey (reference) | Penny v1 / v2 | Penny v3 |
|---|---|---|---|---|
| Length | 64 s (47–112) | 48 s | 45 s | 49 s |
| A visual change every | **3.7 s** (2.4–6.7) | 2.9 s | **5.6 s** | 2.7 s |
| Motion (mean frame difference) | **3.0** (2.2–3.2) | 3.1 | **1.6** | 2.7 |
| Share of frames that are dark | **4%** (0–43%) | 45% | **93%** | 51% |
| Music tempo | 112 BPM (98–118) | 129 BPM | 118 BPM | 118 BPM |
| Visual changes that land on a strong hit | **27%** (20–40%) | 44% | **0% / 14%** | 41% |
| …expected by chance | 25% | 28% | 21% / 23% | 22% |
| Loudness | −14.1 LUFS | −14.1 LUFS | −14.1 LUFS | −14.1 LUFS |
| VO speed (when there is VO) | 140 wpm (115–153) | 132 wpm | 133 wpm | 148 wpm |

How to read it:

- **Length.** The most-played reels are 33–52 s: HowDo 44 s, Pulse 52 s, ElevenLabs 33 s, Evey 48 s. The nine reels
  over 90 s are client deliverables posted whole. Most of them get a few thousand plays; Pluto, at 21K, is the exception. 45 s is right.
- **Pace.** Penny changes picture half as often as the typical reel (7 changes in 45 s), and moves about half as much
  between frames. Penny keeps one scene alive with continuous motion where the references cut or push to a new composition.
- **Light.** 24 of the 40 launch reels are almost entirely light (white, cream, pastel). Only 5 are mostly dark:
  IncomeAI, LandAtlas, Lumino, Sovra and Nexus, all "premium/technical" brands. Even Evey is only 45% dark. Penny is
  93% dark, so it reads as one long night scene.
- **Sync.** Chance level is about 25%. Good reels sit well above it: Evey 44%, CraftedStays 43%, Cartzy 43%,
  ElevenLabs Agents 40%. Penny's sound effects follow the picture, but its scene changes don't land on the
  music's strong hits.
- **Loudness and VO speed** already match the references.

The metric definitions are in [`tools/analyze_reels.py`](tools/analyze_reels.py). The scene detector counts
compositional changes: a cut, a push to a new layout, a full-frame wipe. A continuous camera move counts as one.
The "hits" are the strongest percussive onsets in the mix.

## Structure

Nearly every launch reel follows one arc. The sections differ only in length:

1. **Hook (1–3 s).** One of these:
   - a pain stated flat ("Bookkeeping is a mess.", "Running horse shows is tough.")
   - a contrast ("Your AI forgets everything. Ours doesn't.")
   - the user's dopamine moment ("You just got 19 leads.")
   - a surprising fact tied to the brand name (Pluto)
2. **Problem (3–8 s).** Show the mess, don't describe it. Notification cascades from real channels (FrenchFry,
   Booqra), a cloud of busywork verbs (Vainu), glass documents fanning out (GVA), a red number on a real photo
   (Quant Genie), or three stat cards that quantify the pain (Wenya).
3. **Turn (1–2 s).** A single short line on its own:
   - "Until now."
   - "What if…"
   - "But there's a problem."
   - "Better than X, better than Y, better than Z."
   - "So we asked…"

   Often a circle wipe or a drop goes with it.
4. **Intro (2–4 s).** Logo on the music drop. Common moves:
   - a mascot says hello ("Hi, I'm…", Evey), or each AI agent is introduced like a hire (Aura)
   - the hero object becomes a letter of the wordmark (Button, Pluto, IncomeAI)
   - a one-line positioning sentence ("The all-in-one commerce platform…")
5. **Features (15–25 s).** One feature per beat, each named by a two-word status line ("Bookings confirmed.",
   "Every receipt matched."). Ways to list them:
   - a verb ladder (Launch / Manage / Grow)
   - pills the cursor clicks open (Pegasus)
   - one input bar that grows result cards (Concierge)
   - a roller list with one item lit (Lumino)
6. **Proof (3–5 s).** A number that moves: bad to good (Booqra 62% → 87%), a funnel chain (Pulse), a big-number
   trio (Vainu), or a status chain on one card (Accepted → Completed → Paid).
7. **Close (3–5 s).** A triple ("Keep more. Sell more. Earn more.", "Submit, Match, Close.",
   "Instant. Original. Hyped."), a contrast ("Stop X. Start Y.", "Not bolted onto it."), or the product name
   finishing the line ("Learn it. Make it Do.").
8. **CTA (2–3 s).** Wordmark, one line, a URL or a button. The key word often sits in a brand label box.

Reels without VO, such as Commas, Sovra (lyrical) and ClickUp, use the same arc, carried by huge single words cut to the beat.

## Copy

- Lines are short and declarative, usually two to five words, often with a full stop. "It remembers."
  "Agents work." "Downtime crushed."
- Write to the beat. Sovra's script is lyrics, and every line lands on a bar.
- Repetition is a device: "Automatically." as a refrain, "Every item" stacked seven times, the same sentence with
  the audience swapped.
- Name the AI like a hire ("Emma is your AI receptionist"). Name real people with avatars before showing the product
  (CampusHub).

## Type

- A neo-grotesk (SF Pro, Inter, Geist-like), mid weight, tight tracking, set small and centred for VO lines.
  It goes huge only for one-word beats.
- **One accent per line**. Pick one:
  - an italic serif word (Evey, Booqra, Aura, GVA). Booqra italicises the *small* word ("Tired *of* the mess?"), which is subtler.
  - a brand-colour label box behind the word (Pulse, LandAtlas, Button)
  - a gradient fill (CraftedStays, ClickUp Brain)
  - a lighter or heavier weight inside the line (Researchly)
  - a grey setup half and a black payoff half (Commas Affiliate)
- Tracked uppercase mono for labels and data (IncomeAI) gives a "spec sheet" feel.
- Letters that act out the word: "crushed" crumples, "friction" scatters, "naturally" drops in, "moreeeee" stretches.
- A brand glyph standing in for a letter or a word: "sh✦p" (Cartzy), the "+" as the AI (LandAtlas), the logo inline in
  a sentence (Pegasus), the orb as the "o" (Penny already does this).

## Colour

- **Light floor, one accent.** White, off-white, cream or a soft pastel gradient, with one saturated brand colour used only where
  the eye must go. Examples: green (Pulse, Pluto, IncomeAI, Vainu), sunflower (FrenchFry), hot pink (Pegasus), terracotta (Concierge),
  violet (HowDo).
- Pastel gradient floors (peach, lilac, butter) with dark UI cards on top are the commonest "premium" look this year
  (Storlox, Booqra, CraftedStays, HowDo).
- Dark is the exception, kept for technical or financial brands. Even then, most of them change floors partway through:
  ElevenLabs Agents goes from black to off-white, and Nexus from an off-white grid to navy.
- A recurring "brand world" backdrop: a painted landscape (Storlox), sky and clouds (HowDo, DQ0), a golden-hour lake.
  The UI floats in it, and it becomes the device wallpaper.

## Motion and transitions

- Push into device screens, 3D-tilted card fans, cards growing from an input bar, a cursor clicking to turn
  the sentence ("Don't like the results?" → *Rerun*).
- Every studio has one signature wipe and keeps it all the way through: dither/pixel dissolve (ElevenLabs), fluted glass
  (CraftedStays), circle wipe (Concierge, Surmount), the logo shape as a window (ClickUp).
- One shape language carried all the way through: dots (Surmount, Vainu), HUD grid lines (IncomeAI), slashes and brackets
  (Storlox).
- Real photography and footage in rounded cards between UI shots: hands holding the phone, a desk, a QR on a box.
  It makes the product feel used. Some reels go further: AI-generated product imagery (Frontier, Viralt) or live action (Wenya).

## Sound

- A music bed at 98–118 BPM with a drop on the logo, and a second lift for the dashboard or proof.
- VO at about 130–150 wpm, wall to wall, or no VO at all. 25 of the 35 launch reels with audio have VO.
- An SFX on nearly every motion: word pops, ticks, whooshes into cuts, a hit on the logo.
- Master at −14 LUFS. All 35 measured launch reels sit between −15.0 and −14.0, the usual streaming target.

## Social formats around the video

The same launch film is posted several times, and the re-cuts are often the bigger posts:

- **Breakdown with section tabs** (HowDo 952K, FrenchFry, Button, GVA, Storlox, CRAVEA): the film plays in a frame with
  Problem · Intro · Features · CTA tabs lighting up.
- **Storyboard vs final** (ClickUp Brain, Surmount, Aura, ElevenLabs, ServiceUp, Commas): a split screen.
- **SFX-only cut** (HowDo): the sound design on its own.

## Penny against the library

What Penny already does like the best reels:

- the arc
- "Hi, I'm Penny" on the drop
- word-timed type with an italic-serif accent
- "Stop closing in weeks. Start closing in hours."
- the orb as the "o" in "your"
- −14 LUFS
- 133 wpm
- 45 s

Where v2 was off the pattern, and what v3 changed:

1. **Change the picture twice as often.** v2 had 7 compositional changes in 45 s. v3 has 17 in 49 s: two new
   one-bar inserts, a hard cut at each change of floor, and four punch-ins that land on a sound.
2. **Put the changes on the music.** v3 lands 41% of its changes on a strong hit (chance: 22%). v2 landed 14%.
   Every cut and punch-in sits on the 120 BPM grid or on the SFX it belongs to.
3. **Bring in light.** v3 keeps the dark open and the dusk close, and plays the walkthrough and the insights on a
   warm pastel floor with ink words and dark UI cards. It is 51% dark, against 93%.
4. **More movement between frames.** Motion is 2.7, against 1.6 (library median 3.0).
5. **One device per section:**
   - "Until now." on its own bar before "We just made it effortless"
   - the dashboard proof as a number moving from bad to good: month-end close counts down from 12 days and lands on 4 hrs
   - a triple close before "Get your evenings back": "Snap. Match. Close.", one hard cut per word
   - not done: the problem as a real-channel notification cascade
6. **Not done yet: post the re-cuts too:** a section-tab breakdown and an SFX-only version of the same render.

| Measure | Library median (p25–p75) | Penny v2 | Penny v3 |
|---|---|---|---|
| Length | 64 s (47–112) | 45 s | 49 s |
| One visual change every | 3.7 s (2.4–6.7) | 5.6 s | 2.7 s |
| Changes on a strong hit (chance) | 27% (20–40%) (25%) | 14% (23%) | 41% (22%) |
| Dark frames | 4% (0–43%) | 93% | 51% |
| Motion | 3.0 (2.2–3.2) | 1.6 | 2.7 |
| VO pace | 140 wpm (115–153) | 156 wpm | 148 wpm |
| Loudness | −14.1 LUFS | −14.1 | −14.1 |

One measurement note: speech share (the time Whisper's speech segments cover) reads 93% for v1, 79% for v2 and
80% for v3. It is not a clarity score. Whisper transcribed every word of all three cuts correctly. The share moves
with how Whisper splits the audio into segments. v3 still ducks the SFX 4 dB under the voice (v2: 1.5 dB).

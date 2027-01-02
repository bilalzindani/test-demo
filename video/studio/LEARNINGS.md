# Learnings

What the demos taught, each one a mistake made once. Read it before a new edit.

## Picture

- **Check every reframe.** A 2.4:1 film cropped to 9:16 keeps 23% of its width; to 4:5, 33%. In the first
  steel-demo cut, twelve shots had the face out of frame. `studio.py reframe <slug>` draws every crop on its source
  frame. Set `x` (0–1) per shot until the face, the hands or the word sits inside the box.
- **Do not fit a scope film into a tall frame.** With `frame: "fit"`, a 2.4:1 shot in 4:5 is a thin strip with 70%
  of the frame black. Fill and reframe instead; keep `fit` for archive clips that must be seen whole.
- **Look at full-size frames, not only the sheets.** A neon night shot turned to mud under the archive grade and its
  grain, and a bright engine flare went white. Both looked fine as thumbnails.
- **Measure the look, do not describe it from memory.** The archive grade was first built as "muted film, lifted
  blacks" from an impression of @versionzeromedia. Measured, their reels have the highest saturation in the library
  (0.37) and crushed blacks in 79%. The old-film feel comes from the grain. `studio.py measure` caught it:
  saturation 0.16 against 0.32–0.40.
- **Words on screen need size and contrast.** An italic serif at 6% of the frame height disappeared at phone size;
  8.5% reads. A red key word vanished over a pink screen, and another over a face and a white shirt once the frame
  was a cover thumbnail. Put the key-word lines on shots with a dark, plain or blue area where the word sits, and
  judge the cover at thumbnail size.
- **Grain costs bitrate.** The encoder spends bits on noise. The first final was 208 MB for 33 s; capping the rate at
  18 Mbit/s made it 73 MB with no visible loss.

## Picture devices (pops, silhouettes, behind-the-building titles)

- **Segmentation is slow, so it is cached.** UperNet takes about 2 s a frame on this CPU. The planner works out the
  frames that need a mask (12 a second, inside the shots that use a device) and computes them once; steel-daylife
  needed 51, about 2 minutes. Re-renders read the cache. A draft that finds a frame missing takes a cached neighbour
  1/12 s away instead of loading the model mid-render.
- **Look at the frames of every pop.** The model reads labels, not shapes: on #60 it called the scaffolding in front
  of a building part of the building, and the pop lit the scaffold. The demo drops that shot's pops. Check each pop
  on a full-size frame before the final, and pick another target or shot when it lights the wrong thing.
- **A skyline needs the peaks, not the bumps.** The first "tower" pop lit a chimney on a roof line. The skyline is now
  split at peaks that stand at least 30% as tall as the highest one and at least 3.5% of the frame wide, down only
  to the valley between them. For one building in frame, `building` with `pick: largest` is safer than `tower`.
- **Windows need a flat facade.** Window pops look for rectangles on a lined-up grid. On a facade seen straight on they
  find 3–7 windows a frame; on railings, leaves or a steep angle they find noise or nothing. Film the facade square
  on, or skip window pops for that shot.
- **Hard mask edges stair-step.** The first silhouettes and pops had jagged edges from the nearest-neighbour mask.
  A blur and a steep ramp (about 0.4% of the frame height) gives a clean edge that still reads as a flat cut-out.
- **Every word a style draws inherits its colour.** The credit label came out red, like the place title. Text kinds
  that are not the style's own now use `other_color`.

## The room style (words and cards in a talking head's room)

- **Read every frame, not every half second.** At 0.5 s a sheet showed eightsenses' big words already in place. At
  30 fps (`library.py fbf`) they fly up from chest height in 6 frames with a vertical blur, leave as a 5-frame smear,
  and the speaker flashes white on frames 1–2. None of that shows at 2 frames a second, and neither does the sound on
  each move: the onset ticks under the stills put a thump on the landing and a swish on the smear.
- **Measure the edit, not the package.** Every eightsenses reel is a showcase frame (a comment card, BEFORE and AFTER
  cards, a timeline), so its cut rate and colour describe the package. Their notes say `metrics_ok: false`, the fbf
  reads crop to the AFTER card, and `measure` has no room benchmark: compare the sound by hand (−14 LUFS, about 1.1
  hits a second; our demo 1.1).
- **A soft mask edge keeps the room's colour.** With the room greyed and the person in colour, the mask's soft rim
  kept the trees' green on Thom's jacket as a yellow halo. The colour now stays only inside a mask pulled in by 0.4%
  of the frame height.
- **Grey from the first frame.** The grey faded in over 0.1 s, so frame 0 (the cover a feed may show) was in full
  colour. A mono span that starts the reel is grey at once.
- **Words cut out of a person die at the cut.** The ring held 1.3 s past the cut onto the next speaker, with the
  mask of a different body. Anything `behind` a person now ends at the next cut, however short the read.
- **Place by the frame, then check the frame.** A photo card at x 0.22 sat behind Celia for its whole life, and the
  ring at y 0.2 ran its front arc across Thom's chin. Both were fine in edit.json and wrong on screen. Put cards in
  the half the person leaves free, and the ring at the collar.
- **A typed query must fit its box.** "how to stop robot nightmares" ran under the Search button. The text now
  shrinks to fit (down to 70%), then scrolls like a real field.
- **Ring letters take the room they are drawn at.** Letters shrink toward the sides of the ellipse, so spacing them
  at full width left gaps ("a wesome"); the advance now shrinks with them.
- **Whisper misses words over a film mix.** On the film's own dialogue it heard "but he's dying robotic" for "giant
  robotic claws". Cues take `"times"` by hand, shots a numeric `"at"`, and `until` a second.

## Timing

- **Time past the music's last beat runs free.** The end card was snapped back onto the beat grid and cut 2 s short.
  `snap()` leaves times past the grid alone.
- **One sound per moment.** The stop got its reverse swell twice (once as a transition, once as the drop's lead-in).
  The planner now skips the transition sound at the stop. The same happened at the archive drop: a boom on the drop
  and the same boom "into the drop", stacked 6 dB louder. The lead-in is now skipped when it is the drop's own sound.
- **Voice-led cuts land on the words.** Each shot starts 60 ms before the first word of its `say` phrase, so the
  picture changes as the sentence does. Text cues use `say:<phrase>` for the same reason, instead of seconds that
  break when the voice is re-recorded.
- **A lyric leaves with its shot.** Timed by the word, the last lyric word stayed two frames into the next shot and
  looked like a mistake. A lyric now ends at the end of the shot that holds its last word, unless `dur` or `beats`
  is given.

## Sound

- **Reels stay loud the whole way, but keep the drop.** A composed bed had a loudness range of 15 LU, while the
  library's reels measure 1–5, and its intro sounded like silence on a phone, so the music is levelled upward before
  the mix. At 4:1 that also flattened a recorded track's drop: Chillin Hard's +9.4 dB rise came out +2.7 dB. At 2:1
  it keeps +5.1 dB, and the demos measure LRA 4.6 (kinetic), 4.1 (daylife), 1.4 (story, under a voice).
- **Set effects against the bed, not at a fixed gain.** Whooshes at a fixed −9 dB were buried under the drop and too
  loud in the intro. Each cue is now ridden to its `over` level against the music, voice and clip sound around it,
  and the render lists any cue more than 6 dB under.
- **Set the music against the voice.** A fixed "−12 dB" meant nothing because it ignored how loud the voice was.
  The two most played voice-led reels in the library keep the music only 4–5 dB under the voice and hardly duck
  between phrases. The mix now measures the voice's speaking level and sets the music `music_under_voice_db` below
  it (essay and archive −8, founder −12), and the render prints the result.
- **Effects stay under the voice, not over it.** Riding an effect against the whole bed put it level with the voice
  when it landed mid-sentence, because the voice was the loudest thing there. An effect that overlaps speech is now
  held at least 6 dB under the voice, measured on the voice track word by word (the idea is Real SFX's
  `--voice-safe`; the reel that showed it, Dg5miA1BVhn, keeps its own effects about 6.6 dB under). The steel-story
  drop boom landed under "Credit the Blender Foundation" and is now held under the words; the render names it and
  says to move it into a pause if it should hit.
- **Check the mix in mono.** Phones play one speaker. `measure` folds the mix and each effect to mono; none of our
  33 effects cancel (the widest, a stereo pass-by, loses 2.9 dB).
- **A click can drive the limiter.** In steel-daylife the burst's mouse clicks have a sharp sample peak far above
  their loudness, and the limiter pulled the whole mix down 6.9 dB to hold them (1.5 dB without them). An effect's
  peak may now not pass the music's peak within 0.3 s of it: the limiter then took 2.6 dB. The mix line says how many
  effects were held, and those are not reported as buried.
- **Leave headroom for the encode.** A −1 dBTP limiter came out at −0.5 dBTP after AAC. The ceiling is −1.5.
- **Two passes to the loudness target.** One pass of gain then limiting lands under target, because the limiter
  takes some away. So the mix goes gain → limit → gain → limit.

## Music

- **Never generated music.** The first demos ran on beds built in code (phonk, drill, pulse, bounce, epic from synth
  instruments). They sounded made by code, and the user ruled them out: the studio cuts to recorded music only.
  `score.py` and the synth instruments are gone, the planner refuses `"generate"`, and the one synthesised effect
  (the glitch) is now a recording.
- **Pick music by what the reels sound like, not by tags.** Tags say "Driving, Intense"; the library's reels say dark
  lofi, drill and phonk. `find_music.py fingerprint` averages CLAP embeddings of the music under each style's most
  played reels (their music stems when a voice talks over them), and every track is scored against that.
- **FreePD closed in 2025.** Its catalogue survives in archive.org mirrors, which nobody curates: the biggest one has a
  BBC Earth soundtrack at its root. Only files from its genre folders, with an artist tag, are taken.
- **Openverse without a key is slow and strict.** At most 20 results a page (40 is refused with a 401) and about one
  search a minute (429, with the wait in the body). Search in the background, a minute apart.

- **Fingerprints alone pick the wrong genre.** The style fingerprints of kinetic, essay, archive and joy sit at
  0.89–0.98 cosine to each other, because the reels all run on dark beats. The first picker put a dreamy lofi beat
  under the kinetic demo and a jazzy one (Chillin Hard) under daylife. Each style now names its genres in CLAP's
  vocabulary, a track scores fingerprint × (0.5 + the share of it heard as those genres), and the demos came out on
  trap: listen.py hears Lewis and Dekalb as trap (1.0), energetic and dark, and Vicious as trap (1.0), energetic.
- **The right tracks were already downloaded.** Vicious, Lewis and Dekalb, Cruising for Goblins and Basic Implosion
  were in the first Incompetech pool and lost to lofi on the fingerprint. Rank a pool by genre before deciding the
  library lacks something.
- **Count half-time beats at the style's tempo.** Trap at 72 BPM is a 144 BPM edit. The picker counts a track in
  half or double time when that is nearer the style's median reel tempo, and the plan's grid is retimed to match
  (`music.retime`).
- **One beat grid for the picker and the planner.** The picker found drops on the whole track's grid; the planner
  re-analysed 14 s of it and put the downbeat one beat later (18 beats are too few to find the kick's phase), so the
  drop would have landed a beat off the cut. The plan's grid is now cut from the whole track's analysis, and a
  `drop_beat` is counted on the track's own beats, not as beats × a tempo that drifts 1% from the stated one.
- **A drop is a rise among the loud bars.** Requiring a bar above the median missed Furious Freak's +8.7 dB drop,
  which comes out of a quiet half. A drop is now a rise of 3 dB or more onto a bar within 4 dB of the track's
  85th-percentile bar, and rises less than two bars apart count once.
- **Check a stated tempo before trusting it.** Furious Freak is listed at 160 BPM; its beats are at 129 (the kick
  is 2.7 times stronger on the 129 grid than off it). The analysis keeps the tempo the track's beats show.
- **Licences change.** "Trap Beats 03" (DaveJf) was CC0 when found and its page no longer said so when taken; `take`
  re-checks at the source and refused it. Wikimedia's upload server answered every file with a 429 from here, so its
  CC BY tracks are not in the library.
- **Cue times in seconds break when the music changes.** The daylife place title lasted "3.12 s" and the credit
  started on "shot:19"; on a faster track the shots moved and the plan crashed. Cues say `"until": "shot:1"` and
  `"shot:-1"` now.

- **Adding a style's fingerprint can move the others.** `find_music.py fingerprint` recomputes every style; the
  committed ones were made from 6 reels a style, the command now takes 8, and re-running it moved archive's tempo
  from 110 to 120 BPM and switched steel-story from Twisting to Soul Beat. For the room style only room's
  fingerprint was added (from 8 eightsenses reels) and the others kept as they were; then `refit`. Re-plan the demos
  after any refit and compare their music lines.

## Measuring and listening

- **The beat tracker can be wrong; the plan's grid is not.** The analyser heard the 140 BPM phonk as 92 BPM (hat
  rolls in triplets), so `measure` reports the grid's tempo when they disagree.
- **The listener has a measured blind spot.** On a render with one known effect under a voice, listen.py reported a
  dozen "record scratch" hits: consonants leaking into the music stems. It now leaves out hits that the voice drowns
  by 4 dB or more. CLAP still calls some notes of the bed "ding" or "pop", so effect counts are an upper bound.
- **Quiet effects under a loud voice are invisible to it.** On Dg5miA1BVhn, whose card changes carry soft hits under
  the voice, listen.py found no effects at all: the separation put them in the voice stem, and the leak filter set
  aside all 88 hits it did see (27–55 dB under the voice). About 10 of the 15 cuts had one within 0.12 s. A reel with
  "no effects" may have well-mixed ones.
- **Bell-like music hides pops.** The bounce score's plucks read as "ding" on every beat, so listen.py could not tell
  the pop sounds of steel-daylife apart from the music. It did find the whoosh, the burst clicks and the drop.
  Judge pops by the timeline and by ear, not by the soundmap.
- **Stems go stale.** listen.py kept the stems of a render's previous version and described the old music (hits past
  the new render's end). It now separates again when the render is newer than its stems.
- **The analyser counts pops as flashes.** A pop turns part of the frame flat red for three frames; `measure` sees a
  jump in brightness and calls it a flash (1.46 a reel against 0 for the two reels the style was learned from).
  Read the flash line of a daylife edit with that in mind.
- **Two reels make no middle half.** daylife is learned from two reels, so `measure` says so instead of calling every
  number normal. Add reels to a style before trusting its ranges.
- **CLAP's genre words are a mood.** It heard lohit's licensed Tame Impala song as tense drill. Check the scrape's
  `musicInfo` before calling a bed a genre.
- **Our own render is the control.** Whenever a tool's reading of the library looks surprising, run it on a studio
  render, where the truth is known (timeline.json lists every cut and every cue).

## Client footage

- **Look behind the product.** A brand's phone clips catch other brands: a courier company's logo sat behind the
  box sheets in Signature Combo's footage. Watch every clip at 10 fps before naming a shot, then crop it out
  (`zoom` + `y`) or keep the shot short; a burst frame counts too.
- **The segmenter does not see product boxes.** UperNet read a wall of white boxes as shelf and signboard (under 1% of
  the pixels were `box`), so no pop showed, and the render gives no error. On product footage, use a shake, a flash or a zoom
  cut instead, or check a full-size frame of each pop.
- **A cue at `shot:N` moves when a shot is added.** One new shot early in the reel left the burst's glitch a beat
  before the burst. After adding or removing a shot, check every `shot:N` cue against the new plan.
- **A brand look starts from its packaging.** Gold on black with cream (the box, the film) became `gold-noir`; the
  green factory belt went to grey so it would not fight the gold, and the holographic foil kept its colour, because
  bright colour is kept and only dark greens are pulled.

## When a brand says "crazier"

- **A faster cut of the same clips is not crazier.** The first Signature Combo reel cut the phone clips every 0.54 s,
  with whips, glitches and flashes. The client turned it down whole. What they meant was a thing nobody had seen: the
  second reel starts from a story (your screen smashes, time runs back, the pieces come home as our panel) and builds it.
- **Start from the customer's bad day.** The brand sells replacement screens, so the hook is a screen breaking at 0.45 s.
- **Real 3D runs without a GPU.** Blender installs with pip (`bpy`), and Cycles at 810×1440 with 10 samples and the
  denoiser takes 5 to 10 s a frame on two cores. Look at the whole film at 270×480 and 4 samples first (about 5 minutes):
  every fault that mattered showed there.
- **Trace the logo; don't retype it.** Outlines traced from the client's own photos can be extruded, bevelled and lit
  as metal. Smooth them first, or the bevel shows every pixel step.
- **Metal and black gloss need something to reflect.** The gold letters came out black until a large light stood behind
  the camera.
- **Type hung on the camera stays readable** through any move, and can still stand behind the action (glass, boxes).
- **People hear a designed whoosh as "code".** Synth-layered whooshes, risers and sub drops read as computer-made even
  when they are library files. Use a thing moving: a bamboo stick, an arrow, a door, a drum. `assets/sfx/CREDITS.md` has
  a list of them, and the styles' default whooshes are now the bamboo ones. FSD50K (51,000 labelled Freesound clips, one
  file each, a licence for every clip) is a good place to find more: filter on CC0 and leave out titles that say synth,
  design or cinematic.
- **Leave a hole before the drop.** 80 ms of nothing before the panel lands does more than a louder hit. Set the level
  with one fixed gain: loudnorm in one pass lifted the quiet part and flattened the drop (LRA 3.3 against 5.1 LU).

## Collage scenes

- **A stage per sentence beats more footage.** earn.edits tells a 40 s story with a handful of photos. The Signature collage has ten scenes from
  one factory clip, photos of the box and the panel, a 3D phone and the last film.
- **Draw on twos.** At 30 fps every second frame is a new picture, camera and type included. Smooth motion on paper textures looks like
  a slideshow template.
- **An empty stage reads as a mistake.** The first layer of a scene that swings in starts 0.25 s before the cut. At the cut it is
  already on its way.
- **Spell captions from the script.** Whisper wrote "teen" for "team". With `voice.script` the planner keeps Whisper's times and the
  script's words.
- **Captions get out of the way.** They disappear when the scene already shows the words, and move to a free height when a title or a photo
  stands where they would be. The first draft had "just did" printed across the film's title.
- **A cut-out can come back empty.** On a wide, dark city nothing stands out, and the model returns nothing. The render now shows the whole
  picture and says so.
- **Make the sounds belong to the objects**: tape on a taped photo, a marker on paper, paper for a page. The default photo whoosh was
  buried in the music until each object got its own.
- **Test every layer you build, not only the ones the demo uses.** The bars' labels sat beside their bars and the halo was hidden behind the
  cut-out until both were put in a throwaway project.

## The tabletop style

- **Make the second half answer the first.** The first draft typed the four promises on a page for eight seconds, and the film went flat. Dealing
  them as a second, good hand, card for card against the bad one, says the same thing and needs no explaining.
- **The product has a shape; use it.** The film for a phone is shaped like a domino, so it can be the one left standing.
- **Stills first, then a small draft, then the film.** Single moments take seconds, the draft three minutes, the film 45. The crops, the
  brown gold and the unreadable page were all found in stills.
- **Most of the render time was the denoiser.** Its fast setting, without the light tree, took a 720 × 1280 frame from 16 to 8.5 s with no difference the eye
  could find. Time two or three settings on one frame before a long render.
- **Gold needs a light to travel over it.** Letters that only glow look like plastic. A narrow strip of light moving past the faces makes them metal.
- **A coloured light from above turns up in every glossy back.** Put it behind the thing it is for.
- **Whisper hears the first word after a pause late**, here by 0.02-0.56 s. The cards turned after their words, and the silence sat on the name
  it was meant to come before. The planner now starts a word where the voice itself starts again (`to_voice` in plan.py; `"snap": false` under `voice` turns it
  off, as the three older voice demos do to keep their timing). Compare the mix's voice track with the cue times before a long render.
- **Check focus on a full-size frame, not on a tile.** On the sheet the gold name looked fine; at full size the camera was focused between the letters and
  the film behind them, and neither was sharp. Focus on the thing being named.
- **A caption fits at draft size and breaks at full size.** Rounding pushed one word onto a second line only in the final. Long lines now split into even
  halves, and a line leaves as soon as the next word is said, also when that word is a card on the table.
- **Words have to be there on the first frame.** A 4-frame fade is nice on a caption that stays two seconds. With one word at a time, half of them
  never reached full white. Spread captions snap.

## Posting

- **A slammed line makes a bad cover at the wrong frame.** A cover picked by sharpness alone caught "THE" from
  "THE CITY FELL". Words count toward a cover only when they say something (four letters or more), and a title card
  on black can be the cover.
- **One post proves little.** The same Kodak hook got 4.5K, 174 and 120 plays on three posts. Test a hook with two
  or three posts per version (templates/post.md).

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

## Timing

- **Time past the music's last beat runs free.** The end card was snapped back onto the beat grid and cut 2 s short.
  `snap()` leaves times past the grid alone.
- **One sound per moment.** The stop got its reverse swell twice (once as a transition, once as the drop's lead-in).
  The planner now skips the transition sound at the stop.
- **Voice-led cuts land on the words.** Each shot starts 60 ms before the first word of its `say` phrase, so the
  picture changes as the sentence does. Text cues use `say:<phrase>` for the same reason, instead of seconds that
  break when the voice is re-recorded.

## Sound

- **Reels stay loud the whole way.** A generated bed had a loudness range of 15 LU, while the library's reels
  measure 1–5. The intro sounded like silence on a phone. The music is now levelled upward before the mix (the
  steel demo: LRA 4.7).
- **Set effects against the bed, not at a fixed gain.** Whooshes at a fixed −9 dB were buried under the drop and too
  loud in the intro. Each cue is now ridden to its `over` level against the music, voice and clip sound around it,
  and the render lists any cue more than 6 dB under.
- **Set the music against the voice.** A fixed "−12 dB" meant nothing because it ignored how loud the voice was.
  The two most played voice-led reels in the library keep the music only 4–5 dB under the voice and hardly duck
  between phrases. The mix now measures the voice's speaking level and sets the music `music_under_voice_db` below
  it (essay and archive −8, founder −12), and the render prints the result.
- **Leave headroom for the encode.** A −1 dBTP limiter came out at −0.5 dBTP after AAC. The ceiling is −1.5.
- **Two passes to the loudness target.** One pass of gain then limiting lands under target, because the limiter
  takes some away. So the mix goes gain → limit → gain → limit.

## Measuring and listening

- **The beat tracker can be wrong; the plan's grid is not.** The analyser heard the 140 BPM phonk as 92 BPM (hat
  rolls in triplets), so `measure` reports the grid's tempo when they disagree.
- **The listener has a measured blind spot.** On a render with one known effect under a voice, listen.py reported a
  dozen "record scratch" hits: consonants leaking into the music stems. It now leaves out hits that the voice drowns
  by 4 dB or more. CLAP still calls some notes of the bed "ding" or "pop", so effect counts are an upper bound.
- **Our own render is the control.** Whenever a tool's reading of the library looks surprising, run it on a studio
  render, where the truth is known (timeline.json lists every cut and every cue).

## Match cuts (one-shape)

- **Guess the anchors, then set them by hand.** On 13 spiral stills the automatic guess (eyes, then a Hough circle)
  found the centre on three (the aloe, the echeveria, the snail) and on the rest caught a galaxy's halo, a
  sunflower's lower petals, the planet's limb. `match anchors` draws a 0–1 grid for the first pass; a crop of each
  still at 2.5× its anchor, with a cross on the centre, settled the second (five more fixes), and the draft the
  third (two sizes and a crop).
- **A centre is where the shape turns, not where it is darkest.** The hurricane's visible sea is off-centre in its
  eye; the eye's bowl is the anchor. Jupiter's pole has no single core: the ring of eight cyclones is the shape.
- **Resolution is the budget.** An anchor of r pixels drawn at R pixels and pushed `through` k ends at R·k/r×.
  `plan` warns past 2.6×. A 1080 px snail photo would have ended at 3×; a 2048 px one ends at 2.4×. Choose the still
  by how many pixels its shape has, not by how pretty the thumbnail is. At the cut the centre is soft at 1:1, which
  reads as the dive in motion.
- **The border shows what the picture does not hold.** `reflect` mirrors the still at its edge: invisible in a
  star field or a fern, a second galaxy core when a small plate is drawn wide, and a mirrored paper margin on a
  woodblock print. Crop margins on download (`crop`) and give a small plate a smaller `r` so it is drawn larger.
- **Museum image servers may refuse region requests.** The Art Institute of Chicago's IIIF gives full images but
  answers 403 to a region; crop locally. Wikimedia's thumbnail servers rate-limit for 10 minutes at a time; NASA's
  images API and iNaturalist's open-data bucket (`original` ≈ 2048 px, with the licence on each photo) are steady.
- **A seam that turns with the spin reads as a morph, not a bug.** With `turns: true` the line through the centre
  rotates with the camera; at the moment it lies flat, A fills the top and B the bottom, both cores on the line.
- **Do not hide the best match under a flash.** The snail's core dissolving into the galaxy was the strongest cut in
  the check sheet; a white flash on it left two white frames. A `mix` shows it.
- **The house cue level is there for a reason.** Cutting every cue to 7 dB under the bed got them flagged as
  buried; the style's −4 dB with the limiter touching for 20 ms in total is clean. Measure the gain reduction over
  time before calling a −7 dB limiter reading a problem: it is the deepest instant, not the average.
- **Measure titles with their letter spacing.** A tracked serif title was wrapped by its untracked width and ran off
  both edges; text.py now counts the tracking when it wraps.

## Posting

- **A slammed line makes a bad cover at the wrong frame.** A cover picked by sharpness alone caught "THE" from
  "THE CITY FELL". Words count toward a cover only when they say something (four letters or more), and a title card
  on black can be the cover.
- **One post proves little.** The same Kodak hook got 4.5K, 174 and 120 plays on three posts. Test a hook with two
  or three posts per version (templates/post.md).

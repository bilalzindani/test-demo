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
  The planner now skips the transition sound at the stop. The same happened at the archive drop: a boom on the drop
  and the same boom "into the drop", stacked 6 dB louder. The lead-in is now skipped when it is the drop's own sound.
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
- **Effects stay under the voice, not over it.** Riding an effect against the whole bed put it level with the voice
  when it landed mid-sentence, because the voice was the loudest thing there. An effect that overlaps speech is now
  held at least 6 dB under the voice, measured on the voice track word by word (the idea is Real SFX's
  `--voice-safe`; the reel that showed it, Dg5miA1BVhn, keeps its own effects about 6.6 dB under). The steel-story
  drop boom landed under "Credit the Blender Foundation" and is now held under the words; the render names it and
  says to move it into a pause if it should hit.
- **Check the mix in mono.** Phones play one speaker. `measure` folds the mix and each effect to mono; none of our
  33 effects cancel (the widest, a stereo pass-by, loses 2.9 dB).
- **Leave headroom for the encode.** A −1 dBTP limiter came out at −0.5 dBTP after AAC. The ceiling is −1.5.
- **Two passes to the loudness target.** One pass of gain then limiting lands under target, because the limiter
  takes some away. So the mix goes gain → limit → gain → limit.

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
- **CLAP's genre words are a mood.** It heard lohit's licensed Tame Impala song as tense drill. Check the scrape's
  `musicInfo` before calling a bed a genre.
- **Our own render is the control.** Whenever a tool's reading of the library looks surprising, run it on a studio
  render, where the truth is known (timeline.json lists every cut and every cue).

## Posting

- **A slammed line makes a bad cover at the wrong frame.** A cover picked by sharpness alone caught "THE" from
  "THE CITY FELL". Words count toward a cover only when they say something (four letters or more), and a title card
  on black can be the cover.
- **One post proves little.** The same Kodak hook got 4.5K, 174 and 120 plays on three posts. Test a hook with two
  or three posts per version (templates/post.md).

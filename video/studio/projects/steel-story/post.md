# steel-story: posting

`python3 studio.py post steel-story` picks cover candidates (render/steel-story/covers.jpg, cover_1..3.jpg). Choose one, then
fill this in.

## Before it goes up

- [ ] `studio.py measure steel-story`: every flag in render/steel-story/measure.md is a choice, not an accident
- [ ] `studio.py listen steel-story`: no sound cue buried, the voice clear over the music, nothing clipping
- [ ] watched once on a phone, with sound and without it (most people start with the sound off: the words on
      screen must carry the hook alone)
- [ ] the first frame works as a still: no black, no blur, no half a transition
- [ ] credits: footage, music and any archive sources named in the caption or the end card

## Cover

Instagram shows a vertical reel as a 3:4 crop of its middle on the profile grid: the dashed box on covers.jpg.
The words and the face have to be inside it.

- Cover: render/steel-story/cover_?.jpg, at ___ s · words on it: ___

## Caption

Formulas from the library (they all work on the first line, which is all that shows before "more"):

| formula | example from the library |
|---|---|
| the question back to the viewer | "so, did you pass the test?" (1.7M) |
| the story in one line, then the long version | "Kodak invented the digital camera and it still lost to it. Steven Sasson built the first one in 1975…" |
| a comment trigger for a DM or a longer cut | "comment "salad" for the full breakdown" |
| the person in third person | "This is Daisy." |
| a message from someone | "9 months ago, I quit my job with one goal. a message from @…" (60K; four other captions of the same edit 133–8K) |

1. First line:
2. Body (2–4 short lines; the story's numbers and names):
3. Credit line:
4. Hashtags (3–5, specific to the subject, not #reels #viral):

## Hook variants to re-post

The same edit with a different first line or caption is a fair test: the library's channels do it, and the plays
of one edit swing by 5× to 400× (edit-inspiration/HOOKS.md). The swing also comes from timing and luck:
"Look at your oldest childhood photos" got 4.5K once and 120 another time. So a test needs two or three
posts per hook before it says anything.

| version | opening line (spoken or on screen) | caption first line | cover | posted | plays after 48 h |
|---|---|---|---|---|---|
| A | | | | | |
| B | | | | | |
| C | | | | | |

To make a hook variant: change the first `text` cue or the first `say` line in edit.json (or swap the first shot),
then `studio.py render steel-story` again and rename the file.

## Formats

The story channels post the same edit in the frame it was cut for, not always 9:16: @_campstudios posts 4:3,
@versionzeromedia 4:5, 16:9 and 1:1. A 4:3 or 4:5 reel shows bars in the reels feed but reads as "a film", and fills
more of the profile grid. Re-render in another format by changing `"format"` in edit.json; check the crops with
`studio.py reframe steel-story`.

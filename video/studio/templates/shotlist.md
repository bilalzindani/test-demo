# {slug}: shot list

Style **{style}** · format **{format}**. Every shot the edit needs, written so someone else could film it.
Number each line in script.md with the shot that covers it. Film each shot **three times** (a safe one, a closer
one, one with more movement) and **hold 2 s before and after** the action: the edit needs handles to cut on the beat.

## Camera settings for the whole shoot

| | setting | why |
|---|---|---|
| orientation | vertical for 9:16 and 4:5; horizontal for 4:3 and 16:9 (or film 4K horizontal and reframe) | the planner reframes (`x`, `y` in edit.json), but a 16:9 frame cropped to 9:16 keeps only 32% of the width |
| frame rate | 30 fps for talking and normal action; **60 fps** for anything that will be slowed or ramped; 120 fps for the one hero slow-motion shot | the speed ramps in the edit slow to 0.25–0.3×: at 30 fps that judders |
| shutter | double the frame rate (1/60 at 30 fps, 1/125 at 60 fps) | natural motion blur; a faster shutter makes whips stutter |
| exposure | lock it (AE/AF lock); expose for the face or the subject | auto exposure pumps on every pan |
| colour | flat / log if the phone has it, otherwise standard, never a filter | the grade (tools/grade.py) does the look |
| sound | always record it, even for music-led edits | room tone, a laugh, a door, a footstep can be kept under the music (`"audio": "keep"`) |
| stabilisation | on for walking shots; off on a tripod | |

## The shots

Columns: **framing** (EWS extreme wide · WS wide · MS medium · MCU medium close-up · CU close-up · ECU extreme
close-up · OTS over the shoulder · POV · top-down) · **angle** (eye · low · high · overhead · dutch) · **lens**
(0.5× ultra-wide · 1× · 2–3× tele; tele compresses and flatters faces, ultra-wide exaggerates motion) ·
**movement** (static · push in · pull out · pan · tilt · whip pan · orbit · handheld follow · reveal from behind
something) · **fps** · **hold** (seconds of usable action, without the handles).

| # | for (script line / beat) | what we see | framing | angle | lens | movement | fps | hold | light | sound | the edit move it serves | reference |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S1 | hook | | | | | | | | | | the first frame: it has to stop the scroll on its own | |
| S2 | | | | | | | | | | | | |
| S3 | | | | | | | | | | | | |
| S4 | | | | | | | | | | | | |
| S5 | | | | | | | | | | | | |
| S6 | | | | | | | | | | | | |

## Shots the edit moves need (film them on purpose)

| edit move | the shot that makes it work |
|---|---|
| whip transition | end shot A with a fast pan in one direction, start shot B with a fast pan in the **same** direction; 60 fps, 1/125 |
| match cut | the same shape, colour or gesture in two places (a hand turning a door handle → a hand turning a page); frame them the same |
| speed ramp | real motion at 60–120 fps: a jump, a turn, a throw, a car passing; the peak of the motion in the middle of the take |
| punch-in on the beat | a static, sharp, well-lit frame with space around the subject (the punch is a crop: shoot 4K or leave room) |
| jump cut (talking head) | one locked-off take of the whole script, framed MS; the edit alternates wide and 116% |
| reveal | start on something close to the lens (a wall, a shoulder, a hand) and move past it |
| the stop / black beat | nothing to film: the edit cuts to black for a beat before the drop |
| hands-on-a-desk insert (essay) | top-down, soft window light, a plain surface; one prop or gesture per script line |
| archive frame (archive, founder) | screen-record or scan at the highest resolution; note the source for the credits |
| B-roll for a voice-led story | moody, slow, 5–8 s each: a street at night, a window, a hand, a city wide; one per chapter |
| end card / loop | the last frame should lead back into the first (the same place, the same gesture) |

## Style notes for {style}

Delete the ones that do not apply.

- **kinetic** (@lohitvisuals): high contrast, one strong colour (red) in the frame, the subject centred for the
  slammed words; lots of short motion shots (feet, hands, doors, traffic) at 60 fps; one hero shot at 120 fps.
- **essay** (@_campstudios, 4:3): a talking head at a desk, warm practical light; a top-down insert for every
  line; props you can hold up; screen recordings. Film it horizontal.
- **joy** (@daizyywho): bright daylight, saturated colour-blocked backgrounds (a yellow wall, a pink door),
  the person looking into the lens; outfits and objects held up to the camera; short, 2–3 s each.
- **archive** (@versionzeromedia, 4:5): no shoot, or almost none: archive, news and interview clips, a photo per
  name and year; one or two of your own slow B-roll shots to breathe between chapters.
- **founder** (@founded, 9:16): moody cinematic B-roll (night streets, offices, rain, hands on keyboards), shot
  slow and dark; archive interviews framed small on black.
- **cinematic** (@lohitvisuals' mood pieces): golden hour or night city light, long smooth moves (gimbal or a slow
  walk), one or two 120 fps hero moments for the ramps; leave room top and bottom for the letterbox.
- **collage** (@earn.edits, 9:16): very few shots, each of one thing. The product or person against a plain wall, sharp, with
  light from one side (it will be cut out); the same thing from straight above; a hand using it; one wide of the place;
  close, still photos of papers, labels and dates that are real. Shoot stills at full size as well as video.

## Checklist before leaving the location

- [ ] every script line has a shot, and the hook shot has two versions
- [ ] every ramp shot is at 60+ fps; every whip pair is filmed in the same direction
- [ ] 10 s of room tone
- [ ] a few extra "texture" shots: details, hands, the place, the light
- [ ] the clips are named (`a.mp4`, `talk.mp4` …) to match edit.json, and copied into `projects/{slug}/footage/`

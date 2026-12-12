# one-shape: posting

`python3 studio.py post one-shape` picks cover candidates (render/one-shape/covers.jpg, cover_1..3.jpg). Choose one, then
fill this in.

## Before it goes up

- [ ] `studio.py measure one-shape`: every flag in render/one-shape/measure.md is a choice, not an accident
- [ ] `studio.py listen one-shape`: no sound cue buried, the voice clear over the music, nothing clipping
- [ ] watched once on a phone, with sound and without it (most people start with the sound off: the words on
      screen must carry the hook alone)
- [ ] the first frame works as a still: no black, no blur, no half a transition
- [ ] credits: footage, music and any archive sources named in the caption or the end card

## Cover

Instagram shows a vertical reel as a 3:4 crop of its middle on the profile grid: the dashed box on covers.jpg.
The words and the face have to be inside it.

- Cover: render/one-shape/cover_1.jpg, at 10.71 s · words on it: EVERY SCALE, on the Whirlpool Galaxy (inside the grid crop)

## Caption

Formulas from the library (they all work on the first line, which is all that shows before "more"):

| formula | example from the library |
|---|---|
| the question back to the viewer | "so, did you pass the test?" (1.7M) |
| the story in one line, then the long version | "Kodak invented the digital camera and it still lost to it. Steven Sasson built the first one in 1975…" |
| a comment trigger for a DM or a longer cut | "comment "salad" for the full breakdown" |
| the person in third person | "This is Daisy." |
| a message from someone | "9 months ago, I quit my job with one goal. a message from @…" (60K; four other captions of the same edit 133–8K) |

1. First line: keep your eyes on the centre. 170,000 light-years → 2 cm, one shape.
2. Body:
   a galaxy, a hurricane, a whirlpool, a fern, a sunflower, a snail.
   13 worlds, one spiral, never moved from the middle of the frame.
   watch it twice: the end is the beginning.
3. Credit line: Images: NASA/JPL-Caltech/ESA/STScI/CXC (M101) · ESA/Hubble & NASA, CC BY 4.0 (M63) · NASA, ESA, Hubble Heritage Team (M51) · NASA/JPL-Caltech/SwRI/ASI/INAF/JIRAM (Jupiter) · NASA ISS (Hurricane Michael) · Utagawa Hiroshige, Art Institute of Chicago, CC0 · via iNaturalist, CC BY 4.0: Justin Ponder (aloe), Philippe Hornus (sunflower), Tom Field (nautilus), Oscar Israel Rodríguez Ortiz (echeveria), Derek Hennen (millipede), Maksymilian Bobko (snail); fern CC0. Music: original.
4. Hashtags: #matchcut #spiral #goldenratio #fibonacci #space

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
then `studio.py render one-shape` again and rename the file.

## Formats

The story channels post the same edit in the frame it was cut for, not always 9:16: @_campstudios posts 4:3,
@versionzeromedia 4:5, 16:9 and 1:1. A 4:3 or 4:5 reel shows bars in the reels feed but reads as "a film", and fills
more of the profile grid. Re-render in another format by changing `"format"` in edit.json; check the crops with
`studio.py reframe one-shape`.

## Sources (from plates.json)

- m101: NASA/JPL-Caltech/ESA/STScI/CXC, public domain (NASA) — https://images.nasa.gov/details/PIA15630
- m63: ESA/Hubble & NASA, CC BY 4.0 (ESA/Hubble) — https://images.nasa.gov/details/hubble-sees-a-galactic-sunflower_21136469209_o
- m51: NASA, ESA and the Hubble Heritage Team (STScI/AURA), public domain (NASA) — https://images.nasa.gov/details/GSFC_20171208_Archive_e001925
- jupiter: NASA/JPL-Caltech/SwRI/ASI/INAF/JIRAM, public domain (NASA) — https://photojournal.jpl.nasa.gov/catalog/PIA22335
- michael: NASA (ISS Expedition 57), public domain (NASA) — https://images.nasa.gov/details/iss057e023121
- naruto: Utagawa Hiroshige, Awa Province: Naruto Whirlpools (1855), Art Institute of Chicago, CC0 — https://www.artic.edu/artworks/130577
- fern: iNaturalist observer, CC0 (Matteuccia struthiopteris), CC0 — https://www.inaturalist.org/observations/3519784
- aloe: Justin Ponder via iNaturalist (Aloe polyphylla), CC BY 4.0 — https://www.inaturalist.org/observations/207384955
- sunflower: Philippe Hornus via iNaturalist (Helianthus annuus), CC BY 4.0 — https://www.inaturalist.org/observations/344471449
- nautilus: Tom Field via iNaturalist (Nautilus pompilius), CC BY 4.0 — https://www.inaturalist.org/observations/138705680
- echeveria: Oscar Israel Rodríguez Ortiz via iNaturalist (Echeveria agavoides), CC BY 4.0 — https://www.inaturalist.org/observations/38191258
- millipede: Derek Hennen via iNaturalist (Narceus americanus), CC BY 4.0 — https://www.inaturalist.org/observations/57409108
- snail: Maksymilian Bobko via iNaturalist (Cepaea nemoralis), CC BY 4.0 — https://www.inaturalist.org/observations/324685230

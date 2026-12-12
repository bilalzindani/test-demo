# "Afterimage": 44 match cuts in 30 s

[watch](https://www.instagram.com/reel/Dg2RWyjoS0K/) · @benkaluza.os · reel 34 s, film 30 s · 16:9 inside a 9:16
screen recording · 44 changes, a change every 0.68 s (median 0.4 s) · 84K plays

**Why study it:** every change in it is a match cut. The thing that matches (an eye, a circle, a galloping horse)
holds its place and size in the frame while the world around it is replaced, so 44 cuts in 30 s feel like one
continuous shot. It also shows the five ways to make a match cut, and how to join match cuts into chapters that
loop. The studio's `matchcut` style and `tools/matchcut.py` come from this reel.

**How it was read:** the reel is a phone filming a monitor, so the library's cut detector saw one 34 s shot. The
film was cropped out of the frame (`crop=624:340:8:480` on the 720×1280 download) and stepped through at 10 fps, then
at 30 fps around five transitions. Times below are the film's own: reel time minus 3.3 s.

## The five kinds of match cut in it

| kind | what happens | frames | where |
|---|---|---|---|
| **split seam** | a hard vertical line through the subject's axis of symmetry (the bridge of the nose, the butterfly's body, a planet's terminator); A on the left, B on the right; then B takes the frame | held 4–8 frames (0.13–0.27 s) | about 20 times: faces, wings, sun, planets |
| **aligned hard cut** | nothing but the subject's position and size carry over | 1 | the circle chain, the horse worlds |
| **morph dissolve** | a 2–6 frame cross-fade between two pictures of the same shape, aligned | 2–6 | the birdwing species, the circle plates |
| **move through the cut** | the camera's push or pull carries on across the cut, and the match is a part of A becoming all of B | the whole shot | eyespots → owl eyes, pupil → eclipse, disc rim → horses, small moon → pearl |
| **constant subject** | one subject (the rider's silhouette) stays put and keeps moving while the world behind it is swapped on hard cuts | 0.6–1.0 s per world | the horse chapter |

## Shot by shot

`at` is the second the shot starts in the film. `in`: how the shot arrives. seam = split seam, cut = aligned hard
cut, mix = short dissolve, move = the camera move carries across.

| # | at | len | in | on screen | the match |
|---|---|---|---|---|---|
| 1 | 0.00 | 0.95 | open | Vermeer, *Girl with a Pearl Earring*, slow push | the eye line, the face turned three quarters |
| 2 | 0.95 | 0.50 | seam | Vermeer, *Study of a Young Woman* | the same painter, the same eye line |
| 3 | 1.45 | 0.45 | cut | Van Gogh, a self-portrait | the eyes on the same row |
| 4 | 1.90 | 0.37 | cut | Leonardo, *Mona Lisa* | the same |
| 5 | 2.27 | 0.40 | seam | Benoist, *Portrait of Madeleine* | the seam on the bridge of the nose |
| 6 | 2.67 | 0.20 | seam | Dürer, the 1500 self-portrait | the same |
| 7 | 2.87 | 0.50 | seam | Lincoln, a photograph | the first photo; B&W |
| 8 | 3.37 | 0.20 | cut | a B&W documentary portrait of a woman | the brow line |
| 9 | 3.57 | 0.30 | seam | a Fayum mummy portrait | the eyes, painted 2,000 years earlier |
| 10 | 3.87 | 0.43 | seam | an eagle-owl's face, orange eyes | human eyes become animal eyes |
| 11 | 4.30 | 1.30 | seam | an owl butterfly's eyespots, then a pull out to the whole butterfly | the owl's eyes become wing markings |
| 12 | 5.60 | 0.60 | seam | a dark birdwing butterfly on white | the seam runs down the butterfly's body |
| 13 | 6.20 | 1.40 | mix | four more birdwings, cross-faded on the body: yellow, green, blue-green | the same shape changing colour: a morph |
| 14 | 7.60 | 0.70 | seam | the owl butterfly again, a push into the eyespots | the chapter closes where it opened |
| 15 | 8.30 | 0.60 | seam | a white owl's red eyes, a push into one | eyespots become eyes again |
| 16 | 8.90 | 0.40 | seam | a human blue eye, close | owl eye becomes human eye |
| 17 | 9.30 | 0.80 | mix | a yellow iris; the push goes on until the pupil fills the frame | the push carries over the dissolve |
| 18 | 10.10 | 0.80 | move | a total solar eclipse | the pupil becomes the Moon; the iris becomes the corona |
| 19 | 10.90 | 0.50 | seam | the Sun (orange) | the seam on the Moon's edge |
| 20 | 11.40 | 0.40 | seam | the Sun in red | the same disc, another wavelength |
| 21 | 11.80 | 0.30 | seam | a halved blood orange | a red disc |
| 22 | 12.10 | 0.30 | mix | a sunflower head | a disc of seeds |
| 23 | 12.40 | 0.30 | seam | a bronze mirror's back | a gold disc |
| 24 | 12.70 | 0.20 | mix | a carved stone disc | a pale disc |
| 25 | 12.90 | 0.30 | seam | a cloisonné plate | a patterned disc |
| 26 | 13.20 | 0.20 | mix | a mandala | radial symmetry |
| 27 | 13.40 | 0.40 | cut | a rose window | radial symmetry |
| 28 | 13.80 | 2.10 | mix | a praxinoscope disc of painted horses, spinning; the camera pushes into the rim | the window becomes a disc; the disc starts to turn |
| 29 | 15.90 | 1.70 | move | Muybridge's galloping horse, one frame; pull out to the whole grid, push into another cell | the painted horse becomes the photographed one, in step |
| 30 | 17.60 | 1.00 | cut | the rider as a black silhouette over Monet's poppy field | the constant subject begins |
| 31 | 18.60 | 0.80 | cut | Van Gogh, a wheat field with cypresses | the same rider, in stride |
| 32 | 19.40 | 0.70 | cut | the Great Pyramid | the same |
| 33 | 20.10 | 0.70 | cut | Hokusai, *Red Fuji* | the same |
| 34 | 20.80 | 0.60 | cut | Hokusai, *The Great Wave* | the rider rides the wave |
| 35 | 21.40 | 0.80 | cut | Monet, *Impression, Sunrise* | the same |
| 36 | 22.20 | 0.80 | cut | Van Gogh, *The Starry Night*; the silhouette turns yellow; the painted moon becomes a photographed crescent | the colour flips to contrast; the next match starts inside this shot |
| 37 | 23.00 | 1.20 | cut | the lunar surface, a white silhouette; the crescent in the sky becomes the Earth; the rider gallops out of frame | the crescent carries over; the rider leaves the film |
| 38 | 24.20 | 0.60 | move | the Earth alone on black, a push | the Earth from the last shot, now the subject |
| 39 | 24.80 | 0.50 | seam | the Helix nebula | a round eye of gas |
| 40 | 25.30 | 0.30 | cut | Jupiter | a disc on black |
| 41 | 25.60 | 0.20 | cut | Mars | the same |
| 42 | 25.80 | 0.40 | seam | the Earth | the same |
| 43 | 26.20 | 2.30 | seam | the full Moon, which wanes through its phases and shrinks | one shot that moves on its own |
| 44 | 28.50 | 0.30 | seam | a small moon | the seam on the terminator: the crescent's lit edge stays, the new body fills the dark side |
| 45 | 28.80 | 1.20+ | move | the pearl, pull out to *Girl with a Pearl Earring* | the small moon is the pearl. Back to shot 1: a loop |

## Pace by chapter

| chapter | shots | seconds | a change every | the rhyme |
|---|---|---|---|---|
| faces | 1–10 | 0–4.3 | 0.43 s | the eye line |
| wings | 11–14 | 4.3–8.3 | 1.0 s (the morph runs inside) | eyespots, the body axis |
| into the eye | 15–18 | 8.3–10.9 | 0.65 s | the iris and pupil |
| circles | 19–28 | 10.9–15.9 | 0.37 s (then the disc holds 2.1 s) | a disc on black |
| the horse | 29–37 | 15.9–24.2 | 0.9 s | a galloping horse |
| space | 38–44 | 24.2–28.8 | 0.65 s | a sphere on black |
| the loop | 45 | 28.8–30 | – | the pearl |

The chapters with many small things (faces, circles) cut fastest. The horse chapter slows down to show off the
constant subject, the chapter that plays the motion of the gallop. Each join between chapters is a move (a push or a pull),
never a seam: the seams stay inside a chapter, and the moves carry from one chapter to the next.

## What the studio took from it

- `tools/matchcut.py` renders exactly these five kinds (`seam`, `cut`, `mix`, `through`, `overlay`), plus an iris
  and a spin. Every picture is aligned on an anchor (a circle with a centre, a size and an angle) that is held at
  the same place in the frame, so the match is exact by construction.
- The seam defaults to 5 frames through the anchor's centre.
- A chain is planned as chapters with one rhyme each, joined by a move.
- The silhouette's colour flip is the overlay's `"color": "auto"`.
- See `.claude/skills/match-cut/SKILL.md`.

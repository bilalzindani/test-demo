---
name: match-cut
description: Make match-cut videos from stills, where one shape holds its place while the world around it changes (an eye becomes a planet, a galaxy becomes a snail shell, a horse runs through paintings), with video/studio/tools/matchcut.py. Use when the user wants a match cut, a morph cut, a "same shape" or infinite-zoom edit, a reel like @benkaluza.os "Afterimage", or an edit built from stock images, art, NASA pictures or their own photos instead of footage.
---

# Match cuts from stills

A match cut is a rhyme: two pictures share a shape (an eye, a circle, a spiral, a silhouette, a horizon), and the
edit puts that shape in the same place, at the same size and angle, so the cut seems not to happen. The engine is
`video/studio/tools/matchcut.py`, run through `studio.py`. Choose the rhyme, the stills and the sequence yourself,
say what you chose, and look at every check before you claim a cut works.

Read first, once per session:

- `video/edit-inspiration/breakdowns/Dg2RWyjoS0K.md`: the reel this comes from, shot by shot: five kinds of match
  cut, the pace by chapter, the loop
- `video/studio/README.md` → Match cuts: plates.json, edit.json, every transition
- `video/studio/LEARNINGS.md` → Match cuts: anchors, resolution, borders, sources
- `video/studio/projects/one-shape/`: a finished example (edit.json, plates.json, brief.md, post.md)

## 1. The rhyme

Pick one shape that many different worlds share, and an order that tells a story with it:

| rhyme | worlds | order |
|---|---|---|
| an eye / a circle | faces, animals, planets, a pupil, a moon, a pearl, a clock | close → far, or person → cosmos |
| a spiral | galaxies, hurricanes, whirlpools, ferns, sunflowers, shells | by scale, largest to smallest (one-shape) |
| a silhouette | one animal or person cut out, over paintings, cities, seasons | through time or through styles |
| a horizon / a line | sea, desert, a table edge, a skyline | calm → strange |
| a face's axis | many faces split on the nose line | one face becoming another |

Group the plates into **chapters** of one rhyme (4–10 plates), and join the chapters with a **move**: push through a
smaller feature inside the last plate (`through`, or an `out` anchor on a pupil, a core, a window), an iris from the
centre, or a spin. End on a plate that leads back to the first frame, so the reel loops.

## 2. The stills

- **Licence first.** Use only what can be reused: public domain (NASA, most US government images), CC0 (Art
  Institute of Chicago, many museums, some iNaturalist photos), CC BY with credit (ESA/Hubble, most iNaturalist,
  Wikimedia Commons). Never NC or ND for a post. Record `credit`, `license` and `page` for every plate.
- **Sources that answer:** the NASA images API (`https://images-api.nasa.gov/search?q=…`; the file is
  `https://images-assets.nasa.gov/image/<id>/<id>~orig.jpg`), the AIC API (`https://api.artic.edu/api/v1/artworks/search`,
  then IIIF `…/iiif/2/<image_id>/full/3000,/0/default.jpg`), and the iNaturalist API (`/v1/observations?taxon_name=…&photo_license=cc0,cc-by`,
  `original` URLs on the open-data bucket, about 2048 px). Use a generic User-Agent; back off on 429 with
  Retry-After. Wikimedia's thumbnail servers lock you out for 10 minutes at a time.
- **Pixels are the budget.** The matched shape is drawn at `radius` × the frame height (0.25 × 1920 = 480 px) and a
  push of `through` k ends at 480·k / r×, with r the shape's radius in the still's pixels. Keep it under 2.6×
  (`plan` warns). Pick stills by how many pixels the shape has: a 2000 px photo of the whole plant beats a 500 px
  crop of its centre.
- **The whole frame must be filled.** A shape near the still's edge leaves the frame's corners to `border`; a print's
  margin or a caption mirrored by `reflect` looks broken. Cut it away with `crop` on download.
- Contact-sheet the candidates (thumbnails in a grid with their licence) and look before downloading full size.

## 3. Anchors

```bash
python3 video/studio/studio.py new <slug> --style matchcut
# plates.json: file, url, crop, credit, license, page, label for each still
python3 video/studio/studio.py match fetch <slug>
python3 video/studio/studio.py match auto <slug>      # a guess: eyes, a circle, or the centre
python3 video/studio/studio.py match anchors <slug>   # render/<slug>/anchors_NN.jpg: the stills on a 0–1 grid
```

**Look at every anchor and set it by hand.** The guess is usually wrong (on one-shape it found 3 centres of 13).
The anchor is `{"x", "y", "r", "angle"}` in the still's own 0–1 coordinates (`r` as a share of its shorter side), or two
points `{"a": [x, y], "b": [x, y]}` for two eyes. The centre is where the shape turns (the spiral's core, the pupil,
the eye of the storm), not the darkest spot. Then crop each still around its anchor at 2.5× r with a cross on the
centre, and fix again until every cross sits on the shape and every circle holds it at the same size.

## 4. The sequence

Write edit.json (`templates/edit/matchcut.json` is the start; `projects/one-shape/edit.json` a full one):

- **Music:** `{"generate": "phonk" | "pulse", "bars": [intro, build, drop, outro]}` or a song (`"file"`). The
  stop is the last beat of the build: put `{"kind": "black", "beats": 1}` there with one slammed line.
- **Pace by chapter**, like the reel: 2 beats a plate to set up, 1 in the build, ½ in the drop; slow again at the
  end so the loop lands.
- **The camera:** `radius` (0.25 for spirals filling the width), `spin` keyframes in degrees a second (20 → 35 → 80,
  0 on the stop, 150–200 in the drop), `through` 1.6–2 per plate for an endless dive.
- **Transitions by job:** `seam` (with `turns: true` it turns with the spin) for two shapes meeting; `mix` when the
  shapes nearly coincide (it reads as a morph; use it on the best match, never a `flash`); `iris` from a pupil or a
  core; `luma` from a dark centre; `spin`, `zoom`, `glitch` in the drop.
- **A constant subject** over the changing worlds holds the drop together: `overlay` with `{"kind": "spiral"}`
  (a golden spiral that turns and streams with the zoom) or an RGBA image or sequence.
- **Words:** a task in the first second ("keep your eyes on the centre"), one slam on the stop and one on the drop,
  and a `label` per plate if the rhyme has a scale or a date to count.
- **Sound:** the style puts a tick on a seam and a whoosh on a spin; a `shepard` riser under an infinite zoom
  (`mute` it from `stop` to `drop`).

## 5. Check, render, post

```bash
python3 video/studio/studio.py match check <slug>   # cuts_NN.jpg: A | A+B with the anchor circle | B
python3 video/studio/studio.py draft <slug>         # sheet_NN.jpg; then full-size frames of the hook, the stop, the drop, the loop
python3 video/studio/studio.py render <slug>
python3 video/studio/studio.py measure <slug>
python3 video/studio/studio.py listen <slug>        # needs torch; without it, read the mix line and the bus_*.wav levels
python3 video/studio/studio.py post <slug>
```

- In `cuts_NN.jpg`, if A's shape and B's shape do not sit in the same circle, **fix the anchor, not the cut**.
- In the draft, look for: a mirrored border (a second core, a margin), soft centres past 2.6×, words off the
  edge, a white frame over a good match.
- The mix line must read −14 LUFS with no "buried sound cues". The limiter figure is its deepest instant: measure how
  long it works before changing anything.
- `post.md`: the cover (`covers.jpg`, inside the grid's 3:4 box), the caption, and **every still's credit and
  licence** (the `## Sources` list from plates.json).
- Send the final with SendUserFile, and a smaller copy if it is over about 50 MB.

## Rules

- **The repository is public.** Commit edit.json, plates.json (sources, licences, anchors), brief, post. Never
  commit the stills (`projects/*/footage/`), builds, renders or other creators' frames.
- **Credit every still** in the caption: CC BY needs the author and the licence; public domain and CC0 get a credit
  anyway.
- **Borrow the move, not the reel.** Take a kind of cut or a structure from a breakdown; pick your own rhyme,
  stills and order.
- **Look, then claim.** Never say a cut matches without the `cuts_NN.jpg` that shows it.

# Code-drawn cartoon shorts

Old hand-inked cartoon cel look, drawn entirely in code: Python writes SVG, `rsvg-convert` rasterises it,
Pillow + numpy composite each frame, ffmpeg encodes. No image or video generators, no stock art.

First story: **He Sold the Eiffel Tower for Scrap** (Victor Lustig, Paris 1925), 85 s, 1080×1920, 30 fps.

```
kit/            reusable kit (story-agnostic)
  ink.py        variable-width dip-pen strokes (Catmull-Rom, pressure, tapered ends, wobble), fills,
                ticks, dash rows, fur, cracks, masonry, wood, scrolls, medallions, flowers, jaw-drop warp
  face.py       eyes with hooded lids, brows, mouths with teeth drawn one by one, tongue, gums
  hands.py      hands: padded joints, crease ticks, short nails, knuckles, rings; lit + shade versions
  svg.py        SVG builder + cached rsvg-convert renders
  rig.py        cut-out rigs: parts on their own layers with pivots, drawn with one affine each
  engine.py     keyframes (snap + spring overshoot), auto blink/breath/lip-flap, camera with parallax
                and clamping, focus blur, whips, per-shot mp4 encode
  finish.py     old-cartoon pass: ink soften, unsharp rim, mottling, chroma blur + 2 px misregister,
                bloom, warm tone, lifted browns, vignette, luma-only grain
  captions.py   bold rounded yellow captions (dim for 3 frames, then full)
  sfx.py        procedural sound effects + projector crackle bed
lustig/         the story: palette, cast, sets, props, rigs, film (38 shots), render, sound, sheets
  script.md     script, three titles, fact-check notes
  out/          final video, design sheet, contact sheet, shot list
```

Re-render (Ubuntu): `apt-get install librsvg2-bin ffmpeg`, `pip install pillow numpy scipy fonttools brotli`,
`fonts/get_fonts.sh`, then from this folder:

```
python3 lustig/render.py all     # per-shot mp4s in parallel + concat
python3 lustig/sound.py          # effects track + mux -> out/He_Sold_the_Eiffel_Tower_for_Scrap.mp4
python3 lustig/sheet.py          # design sheet
python3 lustig/shotlist.py       # shot list
```

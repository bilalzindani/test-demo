# Veil — the hand behind the glass

A one-page landing site on a sheet of frosted glass. A hand waits on the other
side of the pane and follows your cursor:

- **Move**: the hand drifts after you, a few centimetres behind the glass:
  soft, and softer toward the wrist. It tilts as if hinged at an elbow below
  the screen and leans into fast moves.
- **Press** (hold the mouse button): the palm goes flat on the pane. It turns
  crisp and black, the fingers splay, and the forearm falls away into the fog.
- **Drag** while pressed: the page scrolls with your hand, with momentum when
  you let go. A click that doesn't drag still works as a normal click.
- Any type the hand touches **flips to light**.

On touch screens the hand idles mid-screen, follows your finger and presses
while you touch. Scrolling stays native.

<video src="demo.mp4" controls muted width="100%"></video>

## Run it

It is plain HTML, CSS and JavaScript, with no build step and no dependencies.

```bash
cd site
python3 -m http.server 8000
# open http://localhost:8000
```

You can also drop the `site/` folder on any static host (GitHub Pages,
Netlify, Vercel, S3). Serve it over http(s): opening `index.html` straight
from disk works, but some browsers then block the self-hosted font.

## Make it yours

All copy lives in `index.html`. The studio "Veil", its address, finishes and
quote are placeholders: swap in your own words. Things you may want to change:

| What | Where |
| --- | --- |
| Text, sections, links | `index.html` |
| Colours, type sizes, spacing | the `:root` variables at the top of `css/styles.css` |
| Glass background (light pool, vignette, grain) | `.glass` in `css/styles.css` |
| How blurry the hand is, hovering vs pressed | `BLUR_HOVER` / `BLUR_PRESS` in `js/glass.js` |
| Hand size | `scale` in `resize()` in `js/glass.js` |
| How far the forearm shows | `--fa` / `--fm` / `--fb` in `js/glass.js` |
| Hand anatomy (finger lengths, widths, splay) | `FINGERS` / `THUMB` in `js/hand-shape.js` |

Type is [Work Sans](https://fonts.google.com/specimen/Work+Sans) (SIL Open
Font License), self-hosted in `fonts/`.

## How the hand works

There is no photo or video of a hand. `js/hand-shape.js` draws one
procedurally as a single smooth outline: thumb, four fingers with knuckle
contours and rounded webbing, the heel of the palm and the forearm. A
centripetal Catmull-Rom spline runs through the points. The pose takes a
`press` value from 0 to 1: pressed fingers splay, flatten and lengthen
slightly.

`js/glass.js` stacks four copies of that silhouette. Each copy is blurred for
a different depth (fingertips nearest the glass, forearm farthest) and masked
to its own horizontal band, so the blur grows smoothly down the hand. It is
painted close to the glass colour with `mix-blend-mode: difference`. That
makes it near-black over the pale pane and inverts whatever type it covers,
with no extra layers for the text.

A spring drives the position, tilt, press, blur and fade every frame. The
path is rebuilt only when the pose actually changes. Everything else is GPU
transforms and filters.

## Credits

The interaction idea (a shadowed hand behind etched glass that follows the
cursor, presses to sharpen and drags the page) comes from a concept reel by
[@simone_developer](https://www.instagram.com/simone_developer/). This is an
independent rebuild with original code, a procedurally drawn hand and
placeholder copy.

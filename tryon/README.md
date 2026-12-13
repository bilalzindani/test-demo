# OVRA fitting room: real-time virtual try-on in the browser

A live virtual try-on. Point a webcam at a person, or load a video, and they appear to wear the chosen
sweater. The garment follows the shoulders, arms and hips. It lifts at the hem and slides on the sleeves
when the arms go up, and it inherits the real folds, shadows and light of what the person is actually
wearing.

All processing runs on the device, in the browser (WebAssembly + WebGL2). There are no GPU servers and
no queue, and no video leaves the machine.

OVRA is a fictional demo label. The products and prices are samples. A brand can try its own product
with "Try your own product photo" (a front flat-lay on a plain background).

## Run it

```bash
cd tryon
./scripts/fetch-vendor.sh      # optional: self-host the ML runtime + models (~46 MB) instead of using CDNs
npx serve .                    # or any static server; camera access needs https or localhost
```

Open `http://localhost:3000`, then press **Start camera** or **Use a video**.

URL options:
- `?lite`: a smaller pose model for low-end phones.
- `?debug=1..6`: the masks, the garment UV, the blend weight, the shading, print detection, and the pattern pieces with hand occluders.

## How it works

| Stage | What happens | File |
|---|---|---|
| Perception | MediaPipe PoseLandmarker (33 joints) and a 6-class human-parsing segmenter (hair, skin, face, clothes, accessories). One-Euro filtered, with temporal mask smoothing. | `js/tracker.js` |
| Rig + cloth | A torso sheet hung from the shoulders and steered by the hips. Sleeves are arc-length tubes from shoulder to elbow to wrist. Spring-damper secondary motion on the hem and cuffs. Raising the arms lifts the hem and bunches the sleeves. | `js/rig.js` |
| Garments | Sewing-pattern atlases (front panel + sleeve) with knit, rib and fleece textures, prints and intarsia. Also built from a product photo. | `js/garments.js` |
| Rendering | WebGL2: a UV G-buffer of the garment mesh, then a composite. The shading comes from the real clothes underneath (large-scale light + fine folds). Prints on the real top (stripes, logos) are detected and kept out of the shading. Hands, arms, face, hair and held objects occlude the garment. | `js/renderer.js` |
| App | Product rail, size and length, before/after slider, mirror, snapshot, recording. | `index.html`, `js/app.js` |

`dev/render.mjs` pushes any video through the engine in headless Chromium and writes before/after frames:

```bash
node dev/render.mjs clip.mp4 squiggle out/ --start 0 --end 6 --fps 12 --layout side
```

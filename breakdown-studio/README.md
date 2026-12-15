# Breakdown Studio

A one-file Three.js web app for 3D artists. Drop in a model and get a portfolio-ready
lookdev breakdown: render passes, a lighting rig, a budget check, and export as a
still image or a video reel.

It fits after an AI-assisted 3D pipeline (Blender MCP, Hunyuan3D, UniRig, Poly Haven,
MapAnything). Those tools make the asset. This app checks the asset and presents it.

## What it does

- **10 render passes**: beauty, clay, clay + wire, topology, material ID, albedo,
  normals, depth, matcap, UV checker. A split view compares any two side by side.
- **Light rig**: 6 presets, a top-down rig map with draggable lights, colour
  temperature in kelvin, your own HDR or EXR environment, and 4 backdrops.
- **Real camera**: focal length in mm (12 to 200), exposure, tone mapping (AgX, ACES,
  Neutral), ambient occlusion (GTAO), bloom, vignette, film grain, lens fringe.
- **Model health check**: triangles, draw calls, texture memory and bone count,
  measured against budgets for mobile, standalone VR, web, PC and console, and film.
  It also flags missing UVs, mirrored parts, unit scale and ungrounded pivots.
- **Exploded view** with part labels, a human scale reference, and click-to-select
  material editing with physically based presets (chrome, gold, car paint, glass, jade and more).
- **Export**:
  - A 21-second breakdown reel that wipes from topology to final render.
  - A turntable loop or a still image.
  - Formats: 1:1, 4:5, 16:9 or 9:16, at 1080p or 4K, with your name burned in.
  - A ready-to-post caption built from your model's real numbers.

Formats: GLB / glTF (Draco and Meshopt), FBX, OBJ, STL, PLY, plus HDR and EXR
environments. Everything runs in the browser. Files never leave your machine.

## Run it

Open `index.html` through any static server:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

Keys: `1`–`0` passes, `Space` turntable, `S` split, `E` explode, `F` frame,
`R` record reel, `H` human scale, `?` help.

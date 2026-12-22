# Low Water

A first-person walk through the Marrow Street Baths, an invented 1931 swimming pool left to the weather. It runs in the browser on WebGL 2 with no install and no build step.

    cd low-water && python3 -m http.server 8000     # then open http://localhost:8000

WASD and mouse to walk, Shift to run, Space to jump and climb out, C to crouch, E for ladders, F for the flashlight, Esc for camera and light settings. Touch controls appear on phones.

## How it is made

| Part | Where |
|---|---|
| Building, props and planting, laid out by code with a fixed seed | `js/scene` |
| Renderer: soft sun shadows, screen-space shadows and reflections, planar water with ripples and caustics, volumetric light, temporal anti-aliasing, filmic tone curve | `js/render` |
| Walking, wading, climbing, sound mixing | `js/game` |
| Bounced light, traced offline and stored as a lightmap plus a probe grid | `tools/baker.cpp`, `assets/bake` |
| Scanned models, surfaces, leaves, sky and field recordings (all CC0) | `assets`, listed in `CREDITS.md` |

## Rebuilding the light

Needed after moving anything solid in `js/scene`.

    g++ -O3 -march=native -std=c++17 -pthread tools/baker.cpp -o /tmp/baker
    node tools/export_scene.mjs /tmp/bake_in
    /tmp/baker /tmp/bake_in /tmp/bake_out 144 400          # samples per texel, samples per probe
    python3 tools/encode_bake.py /tmp/bake_out assets/bake /tmp/bake_in/scene.json

`tools/fetch_textures.py`, `fetch_models.py`, `build_models.mjs`, `build_leaves.py` and `process_audio.py` rebuild the other assets from their sources. `tools/build_artifact.mjs` writes a copy for hosts that only allow a few CDNs to `dist/`.

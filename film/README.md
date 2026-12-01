# Little Light — a 23-second animated short, built entirely from code

A tiny paper lantern, alone on a cold forest floor at night, has lost its
flame. A firefly finds it, climbs inside, and gives it its light back.

Story, shot list and the emotional/colour arc are in [`STORY.md`](STORY.md).
The finished film is `out/little_light.mp4` (1920×804 scope, 24 fps, stereo
48 kHz AAC).

## Everything is procedural

No downloaded models, textures, animation, sound effects or music are used.
The only third-party inputs are tools: Blender's Python module (`bpy` 5.3,
Cycles path tracer) and the MuseScore General soundfont (MIT-licensed sampled
instruments) as the orchestra's instrument samples.

| Area | How it is made | Code |
|------|----------------|------|
| Textures | numpy gradient/fBm/Worley noise, fibre rasterisation; 4K washi paper with kozo fibres, bark flecks, soot and rib shadows; iris; lacquer; forest floor; leaves; bark; mushroom caps; canopy mask | `src/texlib.py`, `src/gen_tex_lantern.py`, `src/gen_tex_env.py` |
| Lantern character | arc-length-parametrised revolved body with rib ridges, eye windows snapped to ring tubes fitted to the surface, eyeballs with cornea bulge, arched rotating lid shells, curled wire handle; armature with smoothly computed weights | `src/lantern_spec.py`, `src/build_lantern.py`, `src/lantern_pose.py` |
| Firefly | stylised insect with thin-film iridescent wings flapped by sub-frame-accurate sine F-curve modifiers (true motion blur), glowing tail | `src/build_firefly.py` |
| Environment | sculpted ground, geometry-node moss, mushrooms with gills, leaves, pebbles, twigs, grass, ferns, trunks, leaf-canopy shadow caster | `src/build_env.py` |
| Animation | pose-to-pose tracks (shape-preserving cubic), blinks, saccades, decaying trembles, damped-spring follow-through on the handle, firefly flight splines with banking, per-shot cameras with rack focus | `src/anim_core.py`, `src/shots.py`, `src/master.py` |
| Rendering | Cycles path tracing, 1920×804, 4 spp + OpenImageDenoise, motion blur, DOF; separate quarter-res path-traced fog pass (layered ground mist, moon shafts) | `src/render_pass.py` |
| Compositing | depth-guided joint-bilateral fog upsampling, analytic per-pixel optical depth through the mist layers, energy-conserving bloom, per-shot grade (tense→warm), filmic curve, vignette, dither | `src/comp.py`, `src/fog_layers.py` |
| Title | original monoline lettering written in light | `src/title.py` |
| Score | composed in code to picture, rendered with sampled instruments | `audio/score.py` |
| Sound design | synthesised wind, crickets, owl, twig snap (modal synthesis), animation-driven paper foley, ember crackle, firefly hum, kindle bloom, glints | `audio/sfx.py` |
| Mix | synthetic convolution reverbs, balance, −16 LUFS, true-peak limited to −1 dBTP | `audio/mix.py` |

## Final render (this machine: 4-core 2.1 GHz Xeon, no GPU)

Full log: [`out/render_final.log`](out/render_final.log). Total **169 min 12 s**:

| Stage | Time |
|-------|------|
| Fog pass, 480 frames (quarter res, path-traced layered mist, 16 spp) | 17.6 min |
| Beauty pass, 480 frames (1920×804, 4 spp + OIDN, motion blur, DOF); compositing ran alongside at low priority | 143.3 min |
| Title + first encode | 1.3 min |
| Fix-ups from review: stronger ember (29 frames re-rendered in parallel), re-grade of shot 2/4 frames, one frame caught by a grade race, title i-dots; re-encodes | ~7 min |

## Review / QC

Every one of the 552 frames was checked automatically at full resolution
(`src/review_frames.py`, report in [`out/qc_report.json`](out/qc_report.json))
and inspected on contact sheets; key frames were inspected at 100%.

- no missing, black or NaN frames
- **0** Monte-Carlo firefly pixels (single pixels brighter than all 8 neighbours)
- no global flicker: frame-to-frame mean-luminance changes inside shots stay
  below 2% (largest jumps are the cuts); local-change flags all coincide with
  animated action
- decoded MP4 frames match the graded masters at 43–46 dB PSNR
- audio: −16.1 LUFS integrated, −1.0 dBTP true peak, no clipping

Stills from the final film are in [`out/stills`](out/stills).

## Known limitations

- The render budget on 4 CPU cores forced 4 samples per pixel with
  OpenImageDenoise; textures and silhouettes stay crisp, but very
  defocused areas are smoother than a high-sample render would be.
- Orchestral sounds come from a General-MIDI-class soundfont, so the strings
  and horns are less nuanced than a dedicated orchestral sample library.

## Reproducing

```bash
python -m venv venv && venv/bin/pip install bpy==5.3.0 numpy scipy opencv-python-headless OpenEXR soundfile pyloudnorm tinysoundfont
# textures
venv/bin/python src/gen_tex_lantern.py /home/user/film-work/tex
venv/bin/python src/gen_tex_env.py /home/user/film-work/tex
venv/bin/python -c "import sys; sys.path.insert(0,'src'); import gen_tex_env as G; G.gen_canopy('/home/user/film-work/tex')"
# scene + animation
venv/bin/python src/master.py -- /home/user/film-work/master.blend
# audio
venv/bin/python audio/score.py /home/user/film-work/audio
venv/bin/python audio/sfx.py /home/user/film-work/audio
venv/bin/python audio/mix.py /home/user/film-work/audio /home/user/film-work/audio/mix_final.wav
# final render (fog pass, beauty pass, composite, title, encode)
bash src/render_final.sh
```

Paths under `/home/user/film-work` hold large intermediates (textures, EXR
frames) and are not committed.

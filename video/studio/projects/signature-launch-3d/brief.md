# signature-launch-3d: brief

The second launch reel for Signature Combo. The first one (`../signature-launch`), a kinetic cut of the phone clips,
was turned down: "make it even more crazy", "I don't like it at all", "the whoosh sounds look like code". So this one
starts from a new idea, is built in 3D, and every sound is a recording of a real thing.

9:16 · 20.2 s · 30 fps · eight shots, one take of music.

## The idea in one line

> A phone smashes on your lens. Time stops with the glass in the air, runs backwards, and the pieces come home as a
> Signature panel.

The brand sells replacement screens, so the story is the customer's own bad day, undone.

## The shape

Music: *Hitman* (Kevin MacLeod): choir, strings, drums. 0.411 s a beat. The join at 2.10 s skips a quiet bar.

| shot | s | picture | words |
|---|---|---|---|
| A | 0–4.5 | the phone hits and bursts on the first hit (0.45 s); the glass hangs, the camera drifts round it; three drum hits throw it back together, turned over, as the Signature film with gold in the cracks | BROKEN SCREEN? / NOT / ANY / MORE. |
| | 4.48–4.56 | nothing: picture holds, sound cuts out | |
| B | 4.57 | **the drop**: the panel lands on black glass, the floor cracks in gold | (the film's own print) |
| C | 6.2 | the panel opens into its layers, one a beat: film, glass, display, light, gold back | SCRATCH RESISTANT / ANTI FINGERPRINT / SMOOTH TOUCH / BUBBLE FREE |
| D | 7.9 | 33 panels fall like dominoes and wake up as they fall; the line they draw is an S | QUALITY / TRUST / ALWAYS |
| E | 9.5 | a rolling flight down a tunnel of boxes and film, into a screen | PREMIUM QUALITY / HIGH RESPONSIVENESS / CRYSTAL CLEAR DISPLAY / PERFECT FIT |
| F | 11.2 | that screen is the factory footage; pull back to 135 screens, all playing it | YOUR TRUST / OUR PRIORITY |
| G | 12.8 | boxes drop into a tower, the camera climbs it | YOUR / BEST / CHOICE |
| H | 14.4 | the crown S lands, the name flies in a letter at a time, box and panel slide in; on the last hit a halo of screens opens behind it | the logo · MOBILE LCD & TOUCH PANELS · NOW LAUNCHING |

Every word is printed on the box or the film, except the story's four (BROKEN SCREEN? NOT ANY MORE.) and the launch line.

## How it is made

Blender 5.3 as a Python module (`pip install bpy`), Cycles on the CPU, no GPU. `B3D` is the work folder (default `~/b3d`).

| file | what it does |
|---|---|
| `art/trace.py`, `art/trace_s2.py` | trace the logo from the client's photos into outlines, so it can be real 3D metal |
| `art/art.py` | the film's gold mask, the flattened box front, the lock screen |
| `art/prep.py` | smooths the outlines; cuts 12 moments of the factory clip into one sheet for the wall of screens |
| `lib.py` | materials (gold, film foil, box, screens), panel, box, logo, type, camera, keys on every frame |
| `shots.py` | the eight shots: `python shots.py A --frames /10` for a quick look, `--res 810x1440 --spp 10 --out final` for the film |
| `post.py` | sharpen, glow, a thin streak, a lens kick on the hits, grain, encode |
| `art/get.py`, `mix.py` | fetch the CC0 recordings (FSD50K), then place them on the music |

About 45 minutes to render on four CPU cores, two shots at a time.

## Footage (the brand's own, not committed)

`../signature-launch/footage`. The photos become textures and outlines, which are not committed either. The film proof
carries its printer's watermark: it is traced, never shown.

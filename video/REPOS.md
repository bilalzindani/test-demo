# Open-source repos and models the kit can fetch

A list of MIT-licensed projects that help with editing, for an agent to fetch when a job needs one. Each row has
the link, what it is for, where the licence was checked and the command to get it.

- The licences were checked on 2026-12-14 against the package registry or model hub (PyPI, Hugging Face, npm) or
  the LICENSE file. A licence can change: check it again before shipping anything built on it (commands at the end).
- **In use** means the kit already imports it. **Optional** means nothing needs it yet; fetch it when a job does.

## Sound

| project | licence (checked on) | what it does for us | status | get it |
|---|---|---|---|---|
| [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) | MIT (PyPI) | Word-level timings of a voiceover: captions, cuts on phrases, lyric words | in use (studio, listen.py) | `pip install faster-whisper` |
| [Systran/faster-whisper-small](https://huggingface.co/Systran/faster-whisper-small) | MIT (HF) | The weights faster-whisper downloads | in use | downloads on first run |
| [openai/whisper](https://github.com/openai/whisper) | MIT (PyPI) | The original model; slower on CPU than faster-whisper | optional | `pip install openai-whisper` |
| [jianfch/stable-ts](https://github.com/jianfch/stable-ts) | MIT (PyPI) | Steadier word timestamps than plain Whisper. Try it when words land early or late on a lyric edit. | optional | `pip install stable-ts` |
| [sigsep/open-unmix-pytorch](https://github.com/sigsep/open-unmix-pytorch) | MIT (PyPI) | Splits a reel's audio into voice, drums, bass and other, so the effects and the music can be read apart | in use (listen.py) | `pip install openunmix` |
| [adefossez/demucs](https://github.com/adefossez/demucs) | MIT (PyPI) | Cleaner stems than Open-Unmix, at several times the CPU time. Use it when the voice leaks into the music stems. | optional | `pip install demucs` |
| [CPJKU/beat_this](https://github.com/CPJKU/beat_this) | MIT (PyPI) | Beat and downbeat tracking from a recent model; more reliable than onset peaks on songs with soft drums | optional | `pip install beat-this` |
| [csteinmetz1/pyloudnorm](https://github.com/csteinmetz1/pyloudnorm) | MIT (PyPI) | LUFS loudness in Python (the kit measures with ffmpeg's ebur128) | optional | `pip install pyloudnorm` |
| [Rikorose/DeepFilterNet](https://github.com/Rikorose/DeepFilterNet) | MIT or Apache-2.0 (PyPI) | Removes background noise from a phone-recorded voiceover before the mix | optional | `pip install deepfilternet` |
| [romainsimon/uisfx](https://github.com/romainsimon/uisfx) | code MIT, sounds CC0 (npm, LICENSE) | 78 UI sounds (clicks, pops, ticks, swipes), but synthesised in code | not for this kit: every effect is a recording | — |
| [Clipwing/skills](https://github.com/Clipwing/skills) (`skills/real-sfx`) | scripts MIT, bundled uisfx sounds CC0 (its README and LICENSE) | An agent skill that places real recorded effects on cuts; it gave us the idea for find_sfx.py | studied, not vendored | `git clone --depth 1 https://github.com/Clipwing/skills studio/cache/vendor/clipwing-skills` |

## Music

The studio never generates music in code. Every bed is a recorded track from `studio/assets/music` or a song the
user brings. `studio/tools/find_music.py` searches these sources, checks each licence again at the source, and keeps
only CC0 or CC BY tracks. A reel cut to music is an adaptation, so CC BY-SA would bind the reel and NC or ND forbid it.

| source | licence (checked on) | what it gives | status | get it |
|---|---|---|---|---|
| [Incompetech](https://incompetech.com/music/royalty-free/music.html), Kevin MacLeod | CC BY 4.0 ([incompetech.com/llms.txt](https://incompetech.com/llms.txt), 2026-12-14) | ~1,400 tracks with genre, mood and BPM; the catalogue is a JSON file ([pieces.json](https://incompetech.com/music/royalty-free/pieces.json)) | in use | `find_music.py search --source incompetech` |
| [FreePD](https://archive.org/details/freepd) catalogue, mirrored on archive.org | CC0: FreePD's own statement, repeated on incompetech.com/llms.txt. freepd.com closed in 2025. | ~1,000 public-domain tracks in genre folders (upbeat, epic, electronic, scoring…) | in use, only from its genre folders and only with an artist tag: the mirror is not curated | `--source freepd` |
| [Openverse](https://api.openverse.org/v1/audio/) (Jamendo, Freesound, ccMixter, Wikimedia) | per track: CC0 or CC BY only, checked again on the track's own page | modern beats (lofi, trap, hip hop) that the two catalogues lack | in use | `--source openverse`. Without a key: about one search a minute, at most 20 results a page. |
| Pixabay Music, Mixkit, Uppbeat | their own licences: free to use in a video, not to redistribute the files | — | not for this repo (the files would be redistributed) | — |
| Free Music Archive | per track, many NC or SA; its file host refuses this session | — | not used | — |

## Picture

| project | licence (checked on) | what it does for us | status | get it |
|---|---|---|---|---|
| [openmmlab/upernet-convnext-tiny](https://huggingface.co/openmmlab/upernet-convnext-tiny) | MIT (HF) | Labels every pixel with one of 150 classes (sky, person, building, car, tree, water…). The daylife masks: text behind the foreground, white pops, the silhouette. | in use (studio, masks.py) | downloads on first run through `transformers` |
| [openmmlab/upernet-convnext-small](https://huggingface.co/openmmlab/upernet-convnext-small) | MIT (HF) | The same, a bit sharper and slower | optional | set `"model"` in the mask settings |
| [shi-labs/oneformer_ade20k_swin_tiny](https://huggingface.co/shi-labs/oneformer_ade20k_swin_tiny) | MIT (HF) | Instance masks as well as classes: separates two people, or one car from the next. Use it if the pops need one object at a time. | optional | `transformers` `OneFormerForUniversalSegmentation` |
| [ZhengPeng7/BiRefNet](https://huggingface.co/ZhengPeng7/BiRefNet), as [onnx-community/BiRefNet_lite-ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX) | MIT (HF) | A sharp cutout of the main subject, hair included: the collage style's cut-outs (`tools/collage.py`). About 14 s a picture on CPU | in use | downloads once (224 MB, a pinned revision) to `video/studio/cache/models/`; the ONNX file runs in onnxruntime, with no code from the model repo |
| [topojson/world-atlas](https://github.com/topojson/world-atlas) | package ISC, data public domain (Natural Earth) | Country borders for the collage style's maps | in use | `npm pack world-atlas` → `countries-50m.json`, kept in `video/studio/assets/collage/` |
| [danielgatis/rembg](https://github.com/danielgatis/rembg) | MIT (PyPI) | Background removal for stills: product shots, sticker cutouts, thumbnails | optional | `pip install rembg` (its models have their own licences: check the one you pick) |
| [Zulko/moviepy](https://github.com/Zulko/moviepy) | MIT (PyPI) | Python video compositing. The kit composites with numpy and ffmpeg; moviepy is a fallback for quick one-offs. | optional | `pip install moviepy` |

## Permissive, but not MIT

These are fine to use, but their licence is not MIT. Name the licence in the credits if any of their output ships.

| project | licence | note |
|---|---|---|
| [laion/larger_clap_general](https://huggingface.co/laion/larger_clap_general) | Apache-2.0 (HF) | in use: labels sounds and ranks effects (listen.py, find_sfx.py) |
| [librosa](https://github.com/librosa/librosa) | ISC (PyPI) | in use: beats, onsets, key |
| OpenCV, PyTorch, transformers | Apache-2.0 / BSD | in use |
| [Breakthrough/PySceneDetect](https://github.com/Breakthrough/PySceneDetect) | BSD-3-Clause (PyPI) | shot detection; the library uses its own cut detector |
| [facebook/sam2-hiera-tiny](https://huggingface.co/facebook/sam2-hiera-tiny) | Apache-2.0 (HF) | tracks one object's mask through a shot from a single click |
| [Depth-Anything-V2-Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) | Apache-2.0 (HF) | a depth map: put text at a depth instead of behind a class. The larger Depth Anything models are non-commercial. |
| [hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | Apache-2.0 (HF) | in use: the scratch voice (`studio/tools/say.py`), as [onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (162 MB with three voices). Its speech may be used commercially |
| [Blender as a Python module](https://pypi.org/project/bpy/) (`bpy`) | GPL-3.0 (PyPI) | in use: renders the tabletop style's sets and the 3D launch reel in its own environment. What you render with it is yours; our scene scripts run in it, its code is not in this repo |
| [WyattBlue/auto-editor](https://github.com/WyattBlue/auto-editor) | Unlicense (PyPI) | cuts silences out of talking-head footage |

## Do not fetch without checking first

- **piper-tts** (the scratch voice in the studio README) moved to [OHF-Voice/piper1-gpl](https://github.com/OHF-voice/piper1-gpl)
  and is **GPL-3.0** since 1.3 (PyPI). Running it locally to time an edit is fine; do not vendor its code into this repo.
  Each Piper voice has its own licence.
- **Leonxlnx/earshot** (the sound tool in reel Dg5miA1BVhn): licence not verified. The kit's `find_sfx.py rank` does the
  same listening with CLAP, so it is not needed.
- **segformer, mask2former and maskformer** checkpoints on the hub carry the "other" licence (NVIDIA or research
  terms). Use the MIT UperNet or OneFormer instead.
- GPL or AGPL projects (RobustVideoMatting, ultralytics YOLO): not into this repo.
- Remotion: source-available with a company licence. The kit does not use it.

## How an agent fetches one

1. **Prefer the package or the hub.** `pip install <package>`, or let `transformers` download the weights into
   `~/.cache/huggingface`. Neither touches GitHub.
2. **Cloning a GitHub repo.** Clone into the studio cache, which git ignores:
   `git clone --depth 1 <url> video/studio/cache/vendor/<name>`.
   - In a Claude cloud session, GitHub access is limited to the repos attached to the session. Attach the repo
     first (the session's add-repo tool); if that is refused, do not get the repo some other way.
3. **Treat what you download as untrusted.**
   - Keep it in its own folder and keep our scripts elsewhere.
   - Read the code before you run it, and run Python that reads it with `python3 -I`.
   - `trust_remote_code=True` runs the model repo's code: read it first.
4. **Check the licence again** before you use it:
   - PyPI: `curl -s https://pypi.org/pypi/<package>/json | python3 -c "import json,sys; i=json.load(sys.stdin)['info']; print(i.get('license_expression') or i.get('license'))"`
   - Hugging Face: `curl -s https://huggingface.co/api/models/<org>/<model> | python3 -c "import json,sys; print(json.load(sys.stdin).get('cardData',{}).get('license'))"`
   - npm: `curl -s https://registry.npmjs.org/<package>/latest | python3 -c "import json,sys; print(json.load(sys.stdin)['license'])"`
   - GitHub: the repo's LICENSE file, or `gh api repos/<owner>/<repo>/license -q .license.spdx_id`
5. **Never commit** vendored code, model weights or downloaded audio. The exception is an asset whose licence
   allows it (CC0 sounds, OFL fonts): commit it with a row in `studio/assets/sfx/CREDITS.md` or a licence file in
   `studio/assets/fonts/licenses/`.
6. **Add a row here** when a new project joins the kit, with the licence and where you checked it.

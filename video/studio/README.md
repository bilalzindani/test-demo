# Content studio: from an idea to a posted reel

A kit that covers the whole chain: idea → script → shot list → shooting → editing → posting. It cuts in the styles of
the channels in `../edit-inspiration`, measures every render against those channels, and listens to its own mix.
It edits real footage: beat-synced and phrase-synced cuts, speed ramps, whips, flashes, glitches, colour grades,
animated words, sound design and a loud, even mix. It can see what is in a frame (sky, people, buildings,
windows), so words sit behind the foreground and objects light up on the beat.

Everything you hear is a recording. The music is a track from the music library (`assets/music`: public domain and
CC BY), chosen because it sounds like the music under the style's reels, or a song you bring. Every sound effect is a
recording from `assets/sfx`. The studio never generates music or sounds in code.

```bash
python3 studio.py new my-reel --style essay        # a project from the templates: brief, script, shot list, post, edit.json
python3 studio.py refs essay                       # the library reels to study for that style, and what to steal
# write brief.md → script.md → shotlist.md, film, put the clips (and voice.wav) in projects/my-reel/footage/
python3 studio.py footage my-reel                  # log the clips: shots, motion, light, colour; contact sheets to pick from
# name the shots in edit.json
python3 studio.py draft my-reel                    # plan + half-size render + contact sheets
python3 studio.py render my-reel                   # the final
python3 studio.py measure my-reel                  # our numbers against the library's reels of the same style
python3 studio.py listen my-reel                   # what the mix sounds like, with our cuts on the soundmap
python3 studio.py post my-reel                     # cover candidates with the profile grid's crop marked
```

`python3 studio.py -h` lists every command. The skill `.claude/skills/content-studio/SKILL.md` is how Claude runs
the chain.

## The chain

| step | what you write or run | what comes out |
|---|---|---|
| 1. idea | `brief.md`: one line, who it is for, three hooks of different kinds, the shape, the references | the hook to film first, and two to re-post |
| 2. script | `script.md`: voice-led = a line per shot at 180–200 wpm; music-led = a beat map | the words, and the picture for each line |
| 3. shot list | `shotlist.md`: every shot with framing, angle, lens, movement, fps, hold, light, sound, the edit move it serves, the reference reel | a list someone else could film from |
| 4. shooting | the clips in `footage/`, the voice in `footage/voice.wav`; `studio.py footage` | `build/footage.json` and contact sheets |
| 5. editing | `edit.json`; `studio.py plan / reframe / draft / render` | `render/<slug>/<slug>.mp4` |
| 6. checking | `studio.py measure / listen / sheets` | `measure.md`, `listen/soundmap.png`, sheets |
| 7. posting | `post.md`; `studio.py post` | cover, caption, hook variants to re-post |

No voice actor yet? A scratch voice times the edit before the real one is recorded:
`python3 tools/say.py projects/<slug>/vo.txt projects/<slug>/footage/voice.wav` (one line = one breath, `|420` = 420 ms of silence
after it). It runs Kokoro-82M (Apache-2.0: its speech may be used commercially) offline; what to download once is at the top of the file. It is
still a computer's voice: say so, and replace it when a person can read the lines. The older demos used Piper's en_US-ryan-high, which is
non-commercial. piper-tts itself is GPL-3.0: run it, do not copy its code into this repo (`../REPOS.md`).

## Styles

Each style is one channel's editing turned into rules (`tools/styles.json`; any field can be overridden in edit.json
under `style_overrides`):

| style | from | lead | cut | moves | grade | words | sound | frame |
|---|---|---|---|---|---|---|---|---|
| **kinetic** | @lohitvisuals | music | 2 / 1 / ½ beat by energy | punch-in on the beat, whip on downbeats, black beat before the drop, flash + shake + ramp on it, glitch at a new section | `mono-accent` B&W with one red | slammed caps, one word per beat | dark trap from the library; whoosh, swipe, glitch, impact, sub drop, reverse swell, riser | 9:16 |
| **essay** | @_campstudios | voice | on every phrase | jump zoom on the talking head, soft whip at a new section | `warm-natural` | captions, 1–3 words, lower case | a dark lofi or drill track 8 dB under the voice; soft swoosh, pop on inserts | 4:3 |
| **joy** | @daizyywho | music | 2 / 1 / 1 beat | bounce on every beat, zoom on the drop, sparkles on the drop's downbeats | `pop` | stickers in colour pills | a bright pop or funk track; pops, bloops, sparkle | 9:16 |
| **archive** | @versionzeromedia | voice | on every phrase | slow pushes, black between chapters | `archive-film`: heavy grain, full colour, firm blacks | key words only, italic serif, the number in red | a dark lofi or drill track 8 dB under; boom on the black | 4:5 |
| **founder** | @founded | voice | on every phrase | pushes, red chapter cards, archive framed on black, a wordmark on every frame | `teal-amber` | key words, italic serif | a tense track 12 dB under; soft impact on each card | 9:16 |
| **cinematic** | @lohitvisuals' mood pieces | music | 4 / 2 / 1 beat | drift, letterbox, ramps into slow motion, dips to black, flash on the drop | `teal-orange` | a small serif title | a spacious ambient or piano track; boom, sub drop, reverse swell | 9:16 |
| **room** | @eightsenses.media | voice | one take, or a cut only where the talk moves on | a slow push; the speaker flashes white on frames 1–2 and as the first big word lands | the room black and white, the person in colour (`mono_bg`) | one huge blue key word per phrase behind the head, the other words swapping in front; a ring, cards and photos (see The room style) | a dreamy drill or phonk track 16 dB under; a sound on every move: whoosh + soft thump as a word lands, a swish as a line smears out, a tick per swap word, a pop per card, typing, a bell when a bar fills, a glitch on the white flash | 9:16 |
| **daylife** | @callumajreid | music | 2 / 1 / 1 beat, a burst of 3-frame shots | hard cuts; white pops on the beat, the next shot's person as a white silhouette, a colour flip (see Picture devices) | `vivid` | a heavy red place name behind the foreground with a small script line; lyric words, small bold and huge script | a bouncy hip hop track; whoosh + punch on the title, pops, a bloop, a click per burst frame, impact on the drop | 4:3 |
| **collage** | @earn.edits | voice | one scene per sentence (`"kind": "scene"`, see The collage style) | the camera swings in tilted and settles, never stops, swings out; a page slides up, a circle opens, a page peels off; negative frames and a grey world with one red thing on the big lines | paper, cloth, wood, blueprint or map behind everything, drawn on twos, light grain | heavy slab lines, typewriter, one word a page, italic words in depth; 2-word captions on a small dark plate, hidden where the scene already shows the words | a tense drill, trap or lofi beat 14 dB under; paper, tape, marker, scissors, typewriter, shutter | 9:16 |
| **tabletop** | @msmedia.production.team | voice | one set per thought (`"kind": "table"`, see The tabletop style), with cuts and whips inside it | things move on the word that names them: dealt, turned, falling, lit, typed, stamped; the last thing is the first one again | one warm lamp, a macro lens, dust, glow, light grain, dark edges | the key words stand on the table; the rest is one small line that builds itself out of white blocks, without the words already in the picture; red for the bad words | a slow dark lofi bed 12 dB under, silent before the turn; each thing's own sound (card, domino, chip, key, stamp) | 16:9, 9:16 |
| **manifesto** | @versionzeromedia's film for founders | voice | on every phrase | hard cuts, 2 frames in negative on a turn, black before the answer | `cream-film` with glow and red and cyan fringes: one print for footage from everywhere | one word at a time from left to right, as big as it matters, the feeling words in a serif; one red title over the whole frame (`tower`) | a dark driving track 11 dB under that stops dead (`hush`); almost no effects | 16:9 |

The numbers each style is held to (the library's medians and middle halves) are in
`../edit-inspiration/catalog.json` → `benchmarks.by_style`. `studio.py refs <style>` prints them.

## edit.json

```jsonc
{
  "slug": "my-reel", "title": "My reel",
  "format": "9:16",               // 9:16 · 4:5 · 1:1 · 4:3 · 16:9
  "fps": 30,
  "style": "kinetic",             // kinetic · essay · joy · archive · founder · cinematic · daylife · room
  "style_overrides": {},          // any field of the style, e.g. {"grade": "golden-night", "cuts": {"drop": "zoom"}}
                                  // looks (tools/grade.py): neutral, mono-accent, warm-natural, pop, archive-film,
                                  // teal-amber, teal-orange, golden-night, vivid, gold-noir (a product launch: deep
                                  // blacks, gold highs, dark greens to grey, foil colours kept)
  "clips": {"a": "footage/a.mp4"},// name → path (relative to the project, or absolute)
  "music": {},                                    // leave it empty: the library track that fits the style, or
  "music": {"track": "lewis-and-dekalb", "from": 48.2},   // a library track (studio.py tracks), from a point, or
  "music": {"drop_beat": 24},                     // the window where one of the track's drops lands on beat 24, or
  "music": {"file": "song.mp3", "from": 31.5, "length": 30, "gain": 0},           // a song you bring: its grid is read
  "music": {"file": "song.mp3", "lyrics": true},  // …and its sung words (Whisper), for say: cues and lyric captions
  "voice": {"file": "footage/voice.wav", "script": "the script, to help Whisper"},  // voice-led styles; words after a pause snap to the real voice ("snap": false: Whisper's own times)
  "captions": true,               // captions from the voiceover, grouped the style's way
  "accent_words": ["billion"],    // caption words in the accent colour
  "length": 30,                   // music-led: stop here; "tail": seconds after the last word (voice-led)
  "grade": "teal-orange", "letterbox": 0.12, "watermark": "MARK",   // style fields, set directly
  "shots": [
    {"clip": "a", "shot": 12, "beats": 2},            // music-led: a logged shot for 2 beats
    {"clip": "a", "in": 4.2, "say": "In 1975"},       // voice-led: from 4.2 s into the clip, starting on that phrase
    {"clip": "a", "shot": 3, "speed": "ramp", "x": 0.4, "y": 0.5, "zoom": "punch", "cut": "whip",
     "frame": "fit", "audio": "keep", "audio_gain": -6, "text": "GO", "text_kind": "slam", "accent": ["GO"], "fx": ["shake"]},
    {"kind": "black", "beats": 1},                    // black, or {"kind": "card", "color": "#E8202A"}
    // daylife devices (any style can use them):
    {"clip": "a", "shot": 5, "beats": 4, "pops": {"target": "window", "every": 0.5, "count": 4}, "silhouette": true},
    {"clip": "a", "shot": 6, "beats": 2, "tint": ["#D7263D", "#FF7EB6", "#3A5BFF"]},
    {"burst": [{"clip": "a", "shot": 7}, {"clip": "a", "shot": 9}], "beats": 2, "frames": 3},
    // voice-led, one take: the clip in sync with a voice taken from it ("sync": the clip's second at the reel's 0 s),
    // starting at a second of the reel instead of on a phrase (when Whisper misses the words)
    {"clip": "a", "say": "we have to follow", "sync": 25.1}, {"clip": "a", "at": 15.15, "sync": 25.1}
  ],
  "text": [
    {"at": "beat:2", "words": "THE CITY FELL", "beats": 6, "accent": ["FELL"]},
    {"at": "drop", "words": "FIGHT BACK", "kind": "slam"},
    {"at": "say:two billion", "words": "$2 billion", "accent": ["$2"]},   // on screen while the phrase is said
    {"at": "shot:14", "words": "Tears of Steel", "kind": "title", "dur": 3, "y": 0.46, "size": 0.075},
    {"at": "shot:-1", "words": "Combo", "kind": "title", "font": "great-vibes", "color": "#FFFFFF", "per": "all", "dur": 9},
    //  "font" and "color" set one cue's face and colour (a font from assets/fonts, by its short name: anton,
    //  instrument-serif, great-vibes, …); "per": "all" holds a slam's words together instead of one per beat
    {"kind": "place", "words": "London", "over": "A day in", "at": 0.3, "dur": 3.1, "on": ["sky"], "flash": "beat:5"},
    {"kind": "lyric", "words": "the city *never* stops", "at": "drop", "x": 0.7},  // or "at": "say:the city never stops"
    // the room style's cues (see The room style); "at": "say" = when the cue's own words are said
    {"kind": "room", "at": "say", "words": "send | **this**"}, {"kind": "swap", "at": "say", "words": "how **long** it takes"},
    {"kind": "card", "card": "search", "at": "say:the address", "text": "villa surin, marbella"}
  ],
  "fx": [{"kind": "shake", "at": 13.7, "dur": 0.45, "amp": 0.018}],   // effects by time: shake · flash · ghost · mono
  "sfx": [{"at": "shot:14", "key": "boom_cinematic", "align": "onset", "over": 2, "offset": 0, "why": "the end card"}]
}
```

- **Shots.**
  - `speed`: a number, or `ramp` (fast, then slow motion, then out), `ramp-in`, `ramp-out`, `slow`, `fast`, `freeze`,
    or a curve `[[u, speed], …]` over the shot
  - `zoom`: `punch`, `jump`, `push`, `pull`, `drift`, `bounce`, a number, or a curve
  - `cut` (the transition into the shot): `cut`, `whip`, `zoom`, `flash`, `glitch`, `dissolve`
  - `x`, `y`: where the crop sits (0–1) when the clip is reframed to the format; `frame: "fit"` puts the whole
    clip on black instead
- **Cue times** (`at`): seconds, `drop`, `beat:N`, `shot:N` (the planned shot index; `shot:-1` is the last shot), or `say:<phrase>`. A text cue lasts `beats`, `dur` seconds, or `until` another cue time (`"until": "shot:1"`: until the next cut, at any tempo).
- **Text kinds:** `slam`, `caption`, `serif`, `sticker`, `title`, `label`, `place`, `lyric` (tools/text.py). Any cue
  can take `"on": ["sky"]` (drawn only there) or `"behind": ["person"]` (hidden there); see Picture devices.
- **Sound keys:** the files in `assets/sfx/` (all recordings; `glitch` is a recorded vocal stutter). `align`: `onset`, `peak` (a whoosh
  peaks on the cut), `end` (a riser ends on the hit). `over`: where the cue sits against the bed around it, in dB.
  `"voice_safe": false` lets one cue stay loud over speech. `"sfx_under_voice_db"` at the top of edit.json (or in
  a style) sets how far under the voice effects stay while it speaks: 6 dB by default.
- **A sound the library does not have:** `python3 tools/find_sfx.py search "<what it sounds like>"` (see Finding a
  sound below).

## Picture devices

The daylife style (from @callumajreid's "A day in LONDON" and his lyric edit, both read at 10 frames a second in
the library) needs to know what is in the frame. `tools/masks.py` labels every pixel of the source frames it needs
with one of ADE20K's 150 classes, using `openmmlab/upernet-convnext-tiny` (MIT, about 2 s a frame on a CPU). The
planner computes the masks once and caches them in `build/masks/`, 12 per second of source; the renderer warps them
with the picture, so a reframe or a zoom keeps them in place.

| device | edit.json | what it does | sound (daylife) |
|---|---|---|---|
| text on the sky | a text cue's `"on": ["sky"]` or `"behind": ["person", "car"]` | the words show only on those classes, or hide behind them: the railing and the walkers pass in front of the title | – |
| place title | `{"kind": "place", "words": "London", "over": "A day in", "flash": "beat:5"}` | a heavy red word (Archivo Black) with a small script line (Great Vibes), dropped in from above in 0.2 s with vertical motion blur; `flash`: its letters go white one by one, 2 frames each | whoosh + soft punch as it lands; a pop on the flash |
| white pops | a shot's `"pops": {"target", "every", "count", "skip", "pick"}` | one object fills flat white for 3 frames on each beat (`every`: 0.5 for half beats) after the first; `pick: "each"` lights a new one each time, left to right, `"largest"` the biggest | a pop each |
| silhouette | a shot's `"silhouette": true` (or seconds) | the next shot's person (`silhouette_of`) appears white over the end of this shot, where they will stand after the cut | a bloop |
| colour flip | a shot's `"tint": ["#D7263D", "#FF7EB6", "#3A5BFF"]` (`tint_every`: 0.5 beat) | the whole frame in one colour per half beat: shadows black, highlights toward white | – |
| burst | `{"burst": [shots…], "beats": 2, "frames": 3}` | the window cut into 3-frame shots, cycling through the list, never across the drop | a click on every frame |
| lyric line | `{"kind": "lyric", "words": "the city *never* stops"}` | the words appear one by one, on the beats (`per: "half"`, `every`) or on the sung words (`at: "say:…"` with `music.lyrics`), small bold joining words and huge script (`*word*`) or heavy caps (`**word**`), each blurring in over 0.1 s, beside the subject (`x`, `y`); the cut clears them | – |

Pop targets: `building`, `tower`, `window`, `person`, `car`, `tree`, `water`, `bridge`, or any ADE20K class name.
- **Buildings that touch** (a skyline) are one region to the model, so `building` splits the skyline at its peaks:
  each tower or dome that stands above its neighbours is one object. Masts and cranes narrower than 3.5% of the
  frame are skipped. `tower` is the tallest peak, or a building standing alone in the frame.
- **Windows** are rectangles found in the picture (edges) on the building, kept when they line up with another of
  their size. It works on a facade filmed flat on; on a moving camera it finds fewer and some frames find none.
- **Check the frames of every pop**, not only the sheets (a pop lasts 0.1 s and a sheet frame comes every 0.5 s):
  the model can call scaffolding a building, and a pop on it is a white rectangle. In the demo, the domes shot lost
  its pops for that reason.
- **Shoot for it.** A locked-off wide with open sky for the title; a facade flat on; the person you cut to standing
  where the silhouette will be; ten details for the burst.

## The room style

From @eightsenses.media, read at every frame (`../edit-inspiration/tools/library.py fbf`; breakdowns
Dguoof_v8GZ.md and DfsjIgTj8-9.md). One take of a person talking, with the words and cards living in their room
(`tools/room.py`). The style turns on the two things around them: the room in black and white with the person
in colour (`mono_bg`), and the white flash of the speaker on frames 1–2 and as the first big word lands
(`open_ghost`). Both use the person mask (`tools/masks.py`).

| cue | edit.json | what it does | sound |
|---|---|---|---|
| room line | `{"kind": "room", "at": "say", "words": "we have to follow our **passions**"}` | the `**key**` word huge (Poppins ExtraBold, 0.2 of the height) behind the person, filled with the room behind it tinted blue (`stops`); flies up from chest height in 0.2 s with motion blur (`"from": "left"` / `"right"` slides it in instead), the other words small and white at its corners (words after `\|` go top-right; words after the key word bottom-right). Floats up a little while it is up and leaves as a sideways smear (`"exit": "right"`). Holds until the next room line or the cut | whoosh as it flies, soft thump as it lands, swish as it smears out |
| swap | `{"kind": "swap", "at": "say", "words": "you have your **robotics**", "y": 0.62}` | one word at a time in front, each replacing the last: plain words outlined (`outline`), the `**key**` word solid and filled | a tick per word, a bubble pop on the key word |
| ring | `{"kind": "ring", "at": "say", "words": "awesome in **space**", "y": 0.235, "r": 0.4}` | the words land one by one on an ellipse round the person (`r`: its radius in widths, `tilt`: how flat), the far half behind them; once the last word is down it turns at `spin` degrees a second | a whoosh as it turns |
| card | `{"kind": "card", "card": "search", "text": "how to stop robot nightmares", "cps": 20}` | glass cards that spring in from a blur and shrink out: `search` (types `text` at `cps` from `type_at`, shrinks to fit, then scrolls), `progress` and `capsule` (fill to `to` over `fill` s; capsule is the glossy bar behind the person), `chat` (`title`, the typed prompt `text`, `reply`, `chip`), `name` (`text`, `sub`), `count` (`from` → `to`, `prefix`, `suffix`, `decimals`), `badge`; `"card": "photo", "image": "footage/x.jpg"` floats a picture tilted in 3D (`yaw`, `pitch`). `x`, `y`, `w`, `h` place and size any card | a pop; a shutter for a photo; typing; a bell when a bar fills; a message sound for the reply |
| ghost / mono | `"fx": [{"kind": "ghost", "at": 2.1}]`, `{"kind": "mono", "at": 0, "until": 9}` | the person white for 2 frames, then draining; the room grey around the person | a glitch on the ghost |

- **Word times.** `"at": "say"` lands each word as it is said (Whisper's word timings). When Whisper misses a word
  (it heard "but he's dying robotic" for "giant robotic claws"), give the times by hand: `"times": [16.02, 16.32, 16.96]`.
- **Holding.** A room line with no `until` or `dur` holds from its last word until the next line of its kind or
  the cut, at least `min_hold` and at most `max_hold` (`room` in styles.json). A cue cut out of the person
  (`behind`, the default for room lines, rings, the capsule and photos) never outlives its shot: the next shot has
  someone else in it.
- **Where things go.** The big words behind the head, the swap words at the hips (`y` 0.6), cards and photos in
  the half of the frame the person leaves free. Check it frame by frame (`render/<slug>/` and ffmpeg's `tile`): a
  photo placed where the person stands is hidden behind them, and a ring set too high crosses their face.
- **Shoot for it.** One locked-off take, the person in the middle with room above the head and to one side; a
  background with texture (it shows through the big words); every phrase built round one word that can be drawn.

## The collage style

From @earn.edits; the openings and turns of its best reels were read at every frame (breakdowns DhXxC38INW1.md,
DgH9MT_ICph.md, DgXIJ0oovdS.md).
A story told on a table of paper. Each sentence gets its own small stage, drawn by `tools/collage.py`: a backdrop, a few
things on it, and one camera over all of it. It needs very little footage. One clip or photo can be a cut-out, a taped
photo, a newspaper picture, a grid of copies and the programme on an old TV.

```json
{"kind": "scene", "say": "a small team in Amsterdam",
 "bg": {"map": {"center": [5.5, 51.6], "span": 20, "highlight": {"Netherlands": "#FFD21F"}}},
 "layers": [{"kind": "pin", "place": ["AMSTERDAM", 4.9, 52.37], "at": "say:Amsterdam-0.5"}]}
```

**Choosing the stage.** Read each sentence for the thing it is about, and never use one stage twice in a row:

| the sentence has | stage | layers |
|---|---|---|
| a person or a product to meet | `green` or `velvet` curtain, `sky` | `cutout` (`halo` or `rings` on the big moment) + `title` |
| a year, "ten years later" | `sky`, `grid` | `calendar`, or a typed `title` with a hand-drawn `mark` round it |
| a place, a journey | `{"map": …}` | `pin`; `map` for a route, or several routes from one place |
| a claim, a headline, what people said | `wood`, `red` | `news`, the marker on the words the voice stresses |
| two or three examples | `kraft`, `paper` | taped `photo`s, one per word; a `mark` circle on the last |
| an amount | `red`, `plain` | `count` with a picture: that many real things, not only a figure |
| a comparison | `grid` | `bars`, two to five, with real numbers |
| how it works, what it has | `blueprint` | `cutout` with `outline` + `tag`s with lines to the parts |
| "but", "nobody", the turn | `board` / `yellow` | `flip`: one word a page |
| the line to remember | curtain, `board` | `scatter`: the words hanging at different depths |
| the sign-off | `yellow`, `velvet` | `tv` with the film on it + the name |

**The scene.** `bg`: `paper`, `grid`, `kraft`, `plain`, `board`, `blueprint`, `wood`, `curtain`, any of them tinted
(`"curtain:#12915A"`), the ready colours `red yellow green velvet navy emerald sky orange`, a clip or picture
(`{"clip": "c", "in": 36, "live": true, "dim": 0.3, "blur": 4}`), or a map. `layers` are drawn in order. `cut` is how the scene
arrives: `swing` (the default: the last one leaves tilted, this one comes in tilted the other way), `sheet` (it slides up like
a page), `iris` (a circle opens), `peel` (the last page falls off), `cut`. `camera`: `enter` swing / drop / rise / zoom /
none, `exit` swing / fall / none, `drift` push / pull / none, `jump` `[{"at": "b2", "x": 0.5, "y": 0.34, "zoom": 1.2}]`
(a fast push to a detail). `neg`: times for the 0.2 s colour flash (cyan, then negative). `turn`: `{"at": "say:…", "color":
"#E11B2C"}`: the world goes grey there, and the layer marked `"hot": true` goes flat red.

**Times** are on the scene's clock: seconds, `"b2"` (beats in), `"say:the phrase"` with an offset if you want one
(`"say:Amsterdam-0.5"`), `"drop"`, `"end-0.5"`. Every layer takes `at` and `until`, `x`, `y` (0–1, its centre), `w` (in frame widths)
and `p` (its depth: above 1 nearer, moves more). The first layer of a scene that swings in is already on its way at the cut,
so no stage is ever seen empty.

| layer | fields |
|---|---|
| `cutout` | `clip` + `in` or `shot`, or `image` (the project, its `footage/` or `build/`); `enter` left / right / top / bottom / pop / slam / fade / none; `rot`, `float`, `outline` (a white sticker edge), `hot`, `halo` `"#FF5FA2"` (a glowing disc behind the head, sized to the cut-out; `{"color", "r", "dx", "dy"}` to set it), `rings` `{"colors": […]}` (stripes that follow its outline out to the frame), `swap` `[{"image": …, "at": …, "sfx": …}]` (it changes under a hit), `bright`, `contrast`, `mono`, `tint`; `quad` (four corners 0–1: a flat thing laid straight), `matte: false` (the whole picture), `keep` (one thing of several) |
| `photo` | a print with a border: `aspect` (height / width), `live`, `speed`, `tape`, `caption` + `foot` (3 = a polaroid), `mono`, `border` |
| `title` | `words` with `\|` between lines; `colors` per line, `bars` (a colour bar behind each line), `reveal` words / letters (out of order, from a blur) / type / none, `every` or `times`, `face` slab / serif / elite …, `w`, `max_h`, `glow`, `shadow` |
| `mark` | `shape` circle / underline / cross / arrow (`x`, `y`, `w`, `h`), `color`, `dur`, `marker` (see-through) |
| `tag` | a small label: `words`, `to` `[x, y]` (a line to the part), `fill`, `color`, `size` |
| `calendar` | `from`, `to`, `tear` (when the page goes), `head` |
| `news` | `words` (the headline), `mark` + `mark_at` (the phrase for the marker), `redact`, `sub`, `body`, `paper_name`, `edition`, `price`, and a picture (`clip` / `image`, `fx`, `fy`) |
| `scatter` | `words`, `*key*` words big and in `accent`; `size`, `h` (the height they spread over), `every` / `times` |
| `flip` | `words`, `bgs` and `colors` to alternate, `size`, `every` / `times` |
| `count` | `from`, `to`, `prefix`, `suffix`, `decimals`, `over`, `under`; with a picture: `copies`, `cols`, `grid_w`, `grid_y`, `number: false` |
| `bars` | `values` `[["One", 40.8, "#1F57D6"], …]`, `unit` `"%"` (puts the figure in the label), `h`, `base` |
| `pin`, `map` | on a map: `place` `[name, lon, lat]`; `from`, `to` (one place or a list), `bend`, `dur`; a picture to ride along in place of the plane |
| `tv` | an old set: a clip or `words` on its screen, `fx`, `fy` (the crop), `on` (when it lights up) |

- **Every move has a sound**, set by the style and placed by the planner: paper, tape, scissors, marker, typewriter, shutter, drum, all
  recorded. `"sfx": false` on a layer mutes it, `"sfx": "key"` or a list replaces it.
- **Captions** (`"captions": true`) are spelled from `voice.script`, skip what the scene already shows, and move to a free height when a title
  or a photo stands in their place. `"captions": false` on a scene turns them off there.
- **Two or three strong moments in a film.** `neg`, `turn`, `rings` and the iris lose their force when every scene has one.
- **Cut-outs** take about 14 s a frame the first time (CPU) and are cached in `build/cutouts/`, so a `live` one is slow: use a still, or a
  `photo` for moving pictures. Choose a moment with the whole head or object inside the frame, or the cut-out gets a flat edge. When
  nothing stands out the render says so and shows the whole picture. Look at each one: on a busy picture the model may drop a dark corner. Then use `quad` or `matte: false`.
- **Made-up paper.** A newspaper here is a prop. Put the brand's own words or a fact from the script in the headline, never a
  real paper's name, and never a quote nobody said.
- **Backdrops and props** are photographed CC0 textures (`assets/collage/CREDITS.md`).

## The tabletop style

From @msmedia.production.team's story of the traitorous eight, read at every frame (breakdowns/DhkwEIAPfDj.md). Nearly every line of
the script becomes a real-looking thing on a table under one lamp, and the thing moves on the word that names it. It needs no footage.
The sets are built and rendered by `tools/tabletop.py` in Blender (as a Python module, no GPU); a set is a normal shot in edit.json:

```json
{"kind": "table", "set": "dominoes", "say": "Watch them fall", "table": "wood",
 "pieces": [{"word": "SCRATCHES", "fall": "say:Watch them fall+0.12"},
            {"word": "FINGER|PRINTS", "fall": "say:One by one"},
            {"foil": "film.png", "aspect": 0.4615, "scale": 1.28, "light_at": "say:left standing"}]}
```

**Choosing the set.** Ask of each line: what would this be if it were lying on a table?

| the line has | set | fields |
|---|---|---|
| a choice, luck, a cast of people, a secret | `cards` | `cards`: `word` + `icon` (scratches, fingerprint, bubbles, crack, touch, a suit; `"no:scratches"` strikes it out), `gold: true` (gold on black, `"A\|B"` = two lines), `image` or `foil` (your own white-on-black art in gold); `at` (dealt), `from` left / right, `flip`, `sweep`, `up` (face up from the start), `rise`, `light` (a colour that comes with it), `spot` `[x, y, degrees]`. `emblem`: a mark for the backs. `glints` `[{"at": …, "power": 80}]`: light running over the gold |
| a list, things that beat each other, the last one left | `dominoes` | `pieces`: `word`, `color`, `fall` (when it starts), `dur`; the last one stays and gets a light at `light_at` |
| a name, a place, a verdict | `letters` | `words`: `word`, `at`, `off`, `until`, `gold`, `color`, `turn` + `turn_color` (the word burns to another colour), `size`, `font`; `row` `{"n": 8, "shades": true, "hop": …}` (chess pawns in front), `hero` (a thing standing behind) |
| a claim, a report, proof, approval | `sheet` | `lines`: `words`, `y`, `size`, typed from `at`; `stamps`: `word`, `at`, `rot`, `gold`; `drops`: a drop of ink or blood |
| who knows whom, a plan, one thing leading to many | `board` | `center`, `photos` (`image`, `name`, `at`, `string`), `notes` (that many numbered slips) |
| a year, a figure | `counter` | `from`, `to`, `at`, `roll`, `digits` |
| money, steps, a stack | `chips` | `chips`: `word`, `color`, `at` |

- **Tables**: `felt`, `red-felt`, `navy`, `gloss`, `wood`, `cork`.
- **Camera**: every set has one of its own. `camera` replaces it with keys: `{"at": "say:…", "from": [x, y, z], "to": [x, y, z], "focus": [x, y, z],
  "lens": 50, "f": 0.3, "roll": -4, "cut": true, "ease": "out"}`. One unit is 10 cm. Two keys 0.3 s apart are a whip; `cut` jumps.
- **Times** are `"say:<phrase>"` with an offset, `"b2"`, `"end-0.5"` or seconds from the shot's start. A card turned on a word starts 0.3 s before it.
- **Sounds** come with the moves (the style's `sfx` map; of a few recordings another one each time). `"sfx": false` on the shot mutes them.
- **Captions** leave out the words that stand on the table (add more with `"shown": "…"`). `caption_y`, `caption_color`, `"captions": false`.
- **Look before you render.** `python3 tools/tabletop.py <slug> --draft --stills "0:0.5,1:2.2"` shows single moments in seconds;
  `studio.py draft` renders the film small at half the frames (3 minutes for 25 s). The full film is 720 lines wide, about 4.5 s a frame on 4 cores:
  45 minutes for 26 s. Frames are kept in `build/table/`; only a set that changed is rendered again.
- **Setup, once**: a Python 3.13 environment with Blender in it: `python3.13 -m venv ~/b3d/venv && ~/b3d/venv/bin/pip install bpy pillow numpy
  opencv-python-headless` (or point `STUDIO_BPY` at another one).

## The manifesto style

From @versionzeromedia's new-year film for founders (breakdowns/DhqMBV-yqkB.md): one argument over pictures that have nothing to do with each
other, held together by one print and one way of showing words.

- **The print**: the `cream-film` grade, and `finish` `{"glow": 0.55, "fringe": 0.0035}`: light bleeds out of the bright parts, edges split into red
  and cyan. `finish` works in any style; `"dust"` adds specks in the air.
- **The words**: `captions` `{"kind": "spread"}`. One word at a time, there on the voice and gone with its picture, walking from left to right over the
  line. Short words are small, the words in `accent_words` are large and in a serif.
- **Titles**: `"kind": "tower"` (one or two words as tall as the frame, a letter at a time), `"kind": "invert"` (a thin wide line that turns
  negative over whatever is behind it).
- **The turn**: `fx` `{"kind": "neg", "at": "say:…"}` (two frames in negative), a `black` shot for the question, and
  `"music": {"hush": [["say:left+0.25", "say:Your eye"]]}`: no music from the question to the answer. `hush` works in every style.

## How the edit is made

- **plan** (`tools/plan.py`): edit.json + the footage log + the music grid (+ the voice's word timings) →
  `build/timeline.json`. It makes every timing decision an editor makes and writes the reason next to each:
  - music-led styles cut on the beat grid, at the style's pace for the energy of each section, never across the
    drop, with a black beat at the stop
  - voice-led styles start each shot on the first word of its `say` phrase
  - it picks the part of the clip to play (around the motion peak for fast shots), slows a clip that is too short,
    and chooses each transition and its sound
- **render** (`tools/render.py`), the picture, per frame:
  - the source frame at the shot's remapped time (frames blended in slow motion)
  - one warp for the reframe, the zoom curve, beat pulses, shake and whip offsets
  - the transitions (a whip slides both shots with motion blur), the glitch
  - the grade as a lookup table (tools/grade.py), the colour flip, the vignette, the grain, the letterbox
  - white pops and silhouettes from the masks
  - the words (tools/text.py), cut by the masks where a cue says `on` or `behind`; sparkles, the watermark
- **render**, the sound:
  - the music is levelled upward at 2:1, so a soft intro is not a dead intro and a drop keeps half its rise
  - the voice is compressed and set against the music: under the words the music sits `music_under_voice_db` below
    the voice's speaking level, and between phrases it rises 3 dB. The render prints the measured gap.
  - kept clip sound ducks the music
  - every effect is placed by its alignment, then ridden to `over` dB against the bed (music + voice + clip) around
    it, so a whoosh is heard over a loud drop and does not jump out of a quiet intro
  - voice-safe: an effect that overlaps speech is turned down until it peaks at least `sfx_under_voice_db` (6 dB)
    under the voice there, measured on the voice track itself, word by word. The render prints the median gap. An
    effect that ends up buried this way is named, with the advice to move it into a pause
  - a sharp spike (a click) may not top the bed's own peak around it, or the limiter would pull the whole mix down
    on every click. The render prints how many effects it held; a held click is not called buried, because its spike
    still meets the music's peak
  - two-pass loudness to −14 LUFS with a −1.5 dBTP limiter (the AAC encode overshoots −1)
  - the render lists any cue that ends up buried
  - the buses are saved as `render/<slug>/bus_*.wav`
- **Encoding.** H.264, CRF 18, capped at 18 Mbit/s (grain is noise to an encoder; uncapped it doubles the file),
  AAC 320k. Drafts are half size, CRF 24.
- **The music** is always a recording: see "Music" below. Its beats, bars, sections, drop and stops are read by
  `tools/music.py`, and the cuts follow them.

## Music

Every edit is cut to a recording: a track from `assets/music`, or a song the user brings (`"file"`). Nothing is
generated. The library holds tracks released for free use, **CC0** (nothing owed) or **CC BY** (free use with a
credit line in the post), from Incompetech (Kevin MacLeod, CC BY 4.0) and from Freesound through Openverse. No
SA, NC or ND licences: a reel cut to a track is an adaptation, and those forbid or bind it.

```
python3 studio.py tracks [--style kinetic]                   # the library, ranked for a style
python3 studio.py music my-reel vicious [--from 159]         # name the track (or a song file) in edit.json
python3 tools/find_music.py pick kinetic --beats 64 --drop-beat 32   # what the planner would choose, and where
python3 tools/find_music.py search --style daylife ["bouncy rap beat"]   # find more: Incompetech, FreePD, Openverse
python3 tools/find_music.py take 3 my-key --styles daylife   # keep one: licence re-checked, analysed, credited
```

- **How a track is chosen.** With no `"track"` in edit.json the planner picks one (`find_music.choose`):
  - *sounds like the style's reels*: CLAP embeddings of the music under each style's most played library reels
    (their drums, bass and other stems when a voice talks over them), averaged into a fingerprint
    (`assets/music/fingerprints.json`); a track scores the mean of its three closest 10 s windows
  - *is the style's kind of music*: the share of the track CLAP hears as the style's genres (`GENRES` in
    find_music.py: kinetic trap, phonk, drill; daylife hip hop, trap, drill; archive lofi, jazz, drill …), because the
    fingerprint alone heard dreamy lofi as close to drill
  - *at the style's tempo*: counted in half or double time when that sits nearer the reels' median tempo (a 72 BPM
    trap beat is cut as 144)
  - *with its drop where the edit needs it*: `"drop_beat": 32` puts one of the track's drops exactly 32 beats in, and
    a bigger drop wins; a music-led edit without one gets a drop a third of the way in; a voice-led edit gets a
    steady stretch with no quiet bars
- **Where it starts.** On a downbeat, past the intro, in the loudest stretch that sounds most like the style. The
  beat grid the cuts follow is cut from the analysis of the whole track (`library.json`), so the drop the picker
  chose is the drop the planner cuts on.
- **Length in beats.** A music-led edit with no `length` lasts the sum of its shots' beats, so its seconds follow the
  track's tempo. Text cues that must end on a cut say `"until": "shot:1"`, not a number of seconds.
- **Credits.** `assets/music/CREDITS.md` lists every track's credit line. A CC BY track's line must go in the caption:
  `studio.py post` writes it into post.md. The timeline's `music` block names the track, its licence and its credit.
- **Listen before you post.** CLAP ranks by resemblance; it is not an ear. `find_music.py search` writes
  `audition.wav` (the best 12 s of the top five) and `studio.py listen` reports the render's genre and mood.

| key | title | artist | licence | BPM | heard as | best for |
|---|---|---|---|---|---|---|
| `twisting` | Twisting | Kevin MacLeod | CC BY 4.0 | 108 | corporate, lofi | archive, essay |
| `soul-beat` | Soul Beat | Seth_Makes_Sounds | CC0 | 70 | lofi, ambient | archive, essay |
| `chillin-hard` | Chillin Hard | Kevin MacLeod | CC BY 4.0 | 81 | synthwave, jazz | archive, essay |
| `rock-hybrid` | Rock Hybrid | Kevin MacLeod | CC BY 4.0 | 117 | synthwave, lofi | essay, archive |
| `lofi-beat` | Lofi Beat [67bpm] | Seth_Makes_Sounds | CC0 | 136 | lofi, hip hop | essay, archive |
| `rising-tide` | Rising Tide (faster) | Kevin MacLeod | CC BY 4.0 | 123 | house, trap | joy, founder |
| `voltaic` | Voltaic | Kevin MacLeod | CC BY 4.0 | 123 | pop, synthwave | joy, archive |
| `southern-gothic` | Southern Gothic | Kevin MacLeod | CC BY 4.0 | 129 | classical, trailer | cinematic, kinetic |
| `furious-freak` | Furious Freak | Kevin MacLeod | CC BY 4.0 | 129 | synthwave, ambient | archive, cinematic |
| `morgana-rides` | Morgana Rides | Kevin MacLeod | CC BY 4.0 | 117 | corporate, trailer | cinematic, founder |
| `good-vibe` | Good Vibe Background Music | Seth_Makes_Sounds | CC0 | 89 | corporate, lofi | archive, essay |
| `hard-trap-beat` | (FREE) Hard trap beat | 3M4 | CC BY 3.0 | 99 | trap, drill | daylife, kinetic |
| `district-four` | District Four | Kevin MacLeod | CC BY 4.0 | 172 | jazz, lofi | archive, essay |
| `overcast` | Overcast | Kevin MacLeod | CC BY 4.0 | 117 | corporate, jazz | archive, joy |
| `vicious` | Vicious | Kevin MacLeod | CC BY 4.0 | 81 | trap, house | daylife, kinetic |
| `cruising-for-goblins` | Cruising for Goblins | Kevin MacLeod | CC BY 4.0 | 152 | phonk, drill | kinetic, essay |
| `cyborg-ninja` | Cyborg Ninja | Kevin MacLeod | CC BY 4.0 | 162 | phonk, drill | kinetic, essay |
| `basic-implosion` | Basic Implosion | Kevin MacLeod | CC BY 4.0 | 96 | trap, hip hop | daylife, kinetic |
| `club-diver` | Club Diver | Kevin MacLeod | CC BY 4.0 | 144 | phonk, trap | kinetic, essay |
| `lewis-and-dekalb` | Lewis and Dekalb | Kevin MacLeod | CC BY 4.0 | 72 | trap, house | kinetic, daylife |
| `my-way` | My Way (Hard Trap Beat) | AudioWay | CC BY 4.0 | 96 | hip hop, drill | daylife, essay |
| `spellbound` | Spellbound | Kevin MacLeod | CC BY 4.0 | 70 | trap, hip hop | daylife, kinetic |

BPM is the track's own; the picker counts it double or half where a style needs. "Heard as" is CLAP's top two genres
over the whole track; "best for" the two styles it ranks highest for. Tempo, drops and stops of each track are in
`library.json`.

## Finding a sound

`tools/find_sfx.py` finds a sound the library does not have, listens to the candidates and keeps the best one:

```
python3 tools/find_sfx.py search "a quick vinyl record scratch" [--max 2.5]
python3 tools/find_sfx.py take 1 record_scratch
```

- **search** asks Openverse (api.openverse.org) for CC0 sounds only (Freesound, Wikimedia and others), downloads
  them into `cache/sfx_search/`, and ranks them with CLAP against your words, together with our own `assets/sfx`,
  so you see whether we already have it. It writes `audition.wav`, the top five one after another: listen before
  you take one. CLAP ranks by description; it is not an ear.
- **take** checks the licence again on the sound's own page, trims the silence before it, sets its peak to −1 dBFS,
  saves `assets/sfx/<key>.wav`, adds the credit row to `assets/sfx/CREDITS.md`, and records its alignment (a sound
  that peaks late is a whoosh: `peak`) in `assets/sfx/added.json`, which the planner reads.
- **rank** `"<words>" a.wav b.mp3 …` ranks any files you already have.
- Openverse allows a few anonymous requests a minute; the tool waits when it is asked to.

The split comes from a reel the user sent (library: Dg5miA1BVhn), which showed three tools: Openverse finds, Earshot
listens and ranks, Real SFX (Clipwing, MIT) places and ducks. find_sfx.py does the first two with our own CLAP.
The render's voice-safe levels and the mono check come from Real SFX's `--voice-safe` and `verify.py`.

## Checking a render

- **draft** writes contact sheets: one frame every 0.5 s, each labelled with the shot, the cut, the words and the
  ✦ sound cues.
- **reframe** draws each clip's crop on its source frame, to check that faces and words stay in.
- **measure** runs the library's analyser on the render and compares every number with the middle half of the
  library's reels in the same style: length, shot lengths, rapid cuts, whips, flashes, letterbox, saturation,
  contrast, warmth, tempo, cuts on hits, loudness, loudness range, VO pace. Outside the middle half is either a
  choice or a fix. It also folds the mix and every effect to mono, as a phone speaker plays it: an effect whose
  channels cancel is named.
- **listen** runs `../edit-inspiration/tools/listen.py` on the render with our cuts, so the soundmap shows whether
  each cut has its sound.
- **post** scores cover frames (sharpness, contrast, words; faces where OpenCV has its detector) and marks the
  profile grid's 3:4 crop.

## Demos

All of them are cut from *Tears of Steel* (Blender Foundation, mango.blender.org), licensed CC-BY 3.0, with the
credit on screen (the end card, or a label on the last shot). The footage is not in the repo: download the 1080p
film from mango.blender.org into `cache/stock/tears_of_steel_1080p.mov`, then `python3 studio.py footage <slug>`
(or copy `projects/steel-demo/build/footage.json` into the other projects' `build/`: the same film, the same log)
and `python3 studio.py render <slug>`.

| project | what it tests | result |
|---|---|---|
| `steel-demo` | kinetic, 9:16, 32.1 s, on *Lewis and Dekalb* (Kevin MacLeod, CC BY), picked by the planner and counted at 144 BPM; 60 shots on the beat grid, its +9.7 dB drop on beat 32, a black beat before it, a flash + shake + ramp on it, slammed words, a title card | −14.1 LUFS, LRA 4.6 LU, a cut every 0.56 s (faster than the library's kinetic reels, which measure says), B&W with one red; listen hears trap, energetic and dark |
| `steel-story` | archive, 4:5, 23.6 s, on *Twisting* (Kevin MacLeod, CC BY), a steady stretch picked for under the voice; a voice-led story of the footage itself: every shot starts on its phrase (Whisper word timings), key words in red serif at `say:` cues | −14.0 LUFS, the voice 8.1 dB over the music, 194 wpm; listen hears lofi and jazz, tense |
| `steel-daylife` | daylife, 4:3, 12.0 s, "A day in AMSTERDAM", on *Vicious* (Kevin MacLeod, CC BY), a swung rap beat counted at 161 BPM: the title on the sky behind the church tower, the tower and the windows popping white, the three walkers as white silhouettes before the cut to them, a burst of 3-frame shots into the drop on beat 24, a lyric line, a red-pink-blue flip | −14.3 LUFS; against callum's two reels: average shot 0.57 s (0.66), median shot 0.37 s (0.4), cuts on a hit 44% (35%), the same contrast and warmth; saturation 0.51 (0.44); listen hears trap, energetic |
| `steel-talk` | room, 9:16, 18.1 s, on *Twisting* (Kevin MacLeod, CC BY) from 64.5 s, picked by the planner for the room fingerprint, 16 dB under: the film's own dialogue (25.1–42.3 s) cut as six shots in sync with it; room lines behind Thom's and Celia's heads, swap words, a ring, two photo cards from the film, a search bar, a shake, the grey room, two white flashes on the open | −14.0 LUFS, LRA 3.5 LU, 1.1 sound hits a second (the channel: −14, 1.1), the voice 16.0 dB over the music; no room benchmark to hold the picture to (the channel's frames are packages) |
| `steel-collage` | collage, 9:16, 23.4 s: the voice and facts of `steel-story` told on eleven stages (a calendar, a map with a pin, an old TV, three taped photos, a blueprint, word pages, routes round the world, a grid of copies, a newspaper, a typed line, the TV again), captions from the script, a library track picked for the style | −14.0 LUFS, the voice 13.8 dB over the music, no buried effect; planned from the same `say` phrases, it uses five shots of the film where `steel-story` uses eighteen |
| `steel-manifesto` | manifesto, 16:9, 14.0 s: thirteen pictures of the film printed on one cream stock, one word at a time (*left?*, *eye*, *taste*, *story* in a serif), no music from "left" to "your eye", two frames in negative on a turn, MAKE IT over the whole frame | −14.2 LUFS, the voice 10.9 dB over the music, 169 wpm (the reel: 191), a cut every 0.87 s (the reel 0.74); one reel teaches the style, so there is no range to hold it to yet |

The stories' voice is a scratch voice (Piper, above) and is not committed; regenerate it from `projects/steel-story/vo.txt`
(`steel-collage/footage/voice.wav` is the same file).

## Client work

The same kit on a brand's own footage. The footage and the render stay out of the repo (gitignored); the edit,
brief and post plan are committed.

| project | what it is | result |
|---|---|---|
| `signature-launch-3d` | **the launch reel for Signature Combo**, 9:16, 20.2 s, built in 3D (Blender as a Python module, no GPU): a phone smashes on the lens, the glass hangs, time runs back and the pieces join as the Signature panel; it lands on the drop and cracks the floor in gold, opens into layers, falls as dominoes in an S, flies a tunnel of boxes into a wall of 135 screens playing the real factory, and ends on the logo in solid gold inside a halo of screens. On *Hitman* (Kevin MacLeod, CC BY), with 38 recordings of real things (bamboo stick, arrow, window pane, bass drum, metal door, coins) | scripts, brief, post plan and sound list in the project folder |
| `signature-tabletop` | **Signature Combo dealt like a hand of cards**, 9:16, 26.1 s, tabletop: a bad hand (SCRATCHES, FINGERPRINTS, BUBBLES) turned over on the words, the same three falling as dominoes until the film is the one left standing, the name in gold letters after half a second without music, a good hand with the film's four promises, three gold stamps, and the card nobody turned over in the first shot. Six 3D sets, no footage | −14.1 LUFS, peak −1.5 dB, nothing lost in mono, the voice 12.4 dB over the music, 95 wpm with the pauses (the reel: 166), saturation 0.48 and contrast 0.66 (0.41 and 0.69), 5.8 whips per 10 s (2.1) |
| `signature-launch` | the first launch reel, turned down by the client and replaced by the one above; kept for its edit. Signature Combo (mobile LCD & touch panels), 9:16, 18.3 s, from three phone clips of the factory and the boxes; kinetic re-coloured gold on black (`gold-noir`, gold accent): the packaging's own words slammed on the beat, a burst of nine 3-frame shots, a black beat, the drop (flash, shake, ramp) on the screen in the Signature film, whips, glitches and zooms after it, an end card in the logo's serif and script, on *Lewis and Dekalb* (Kevin MacLeod, CC BY) from 96.3 s, picked by the planner | −14.2 LUFS, LRA 5.4 LU, a cut every 0.54 s; more whips (5.5 per 10 s) and flashes (2.2) than the library's kinetic reels, on purpose; contrast 0.85, just under their 0.86–0.95, from the bright cream boxes |

## Files

```
studio.py                 the entry point
templates/                brief.md, script.md, shotlist.md, post.md, edit/<style>.json
tools/plan.py             edit.json → timeline.json            tools/render.py   timeline → mp4, mix, sheets
tools/footage.py          log the clips                        tools/grade.py    the looks (LUTs)
tools/music.py            a song's grid                        tools/text.py     the words on screen
tools/find_music.py       pick, find and keep a track          tools/measure.py  against the library
tools/dsp.py              the mix's tools (limiter, loudness)  tools/room.py     the room style's words, ring and cards
tools/collage.py          the collage style's scenes           tools/tabletop.py the tabletop style's sets (runs Blender)
tools/tabletop_scenes.py  the sets themselves, in Blender      tools/say.py      a scratch voice from vo.txt
tools/styles.json         the eleven styles                      tools/post.py     covers
tools/find_sfx.py         find, rank and keep a CC0 sound      tools/masks.py    what is in a frame (sky, people, windows)
assets/fonts, assets/sfx  OFL fonts; CC0 sound effects (CREDITS.md; added.json: sounds kept with find_sfx)
assets/collage            the collage style's paper, cloth, wood, TV and country borders (CREDITS.md)
assets/music              CC0 and CC BY tracks; library.json (beats, drops, fit), fingerprints.json, CREDITS.md
projects/<slug>/          brief, script, shot list, post, edit.json; footage/ and build/ stay local
render/<slug>/            renders, sheets, measure.md, listen/ (local)
```

Requirements: ffmpeg, Python 3.11+, numpy, scipy, Pillow, opencv-python, librosa, soundfile, faster-whisper; for
the picture devices and the music picker, torch and transformers (the models download on first use); for `listen`, the library's
listening requirements. See LEARNINGS.md for what the demos taught.

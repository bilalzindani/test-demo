---
name: content-studio
description: Plan, script, shot-list, edit and post short-form videos (reels, TikToks, shorts) in the styles of the edit-inspiration library, with the kit in video/studio. Use when the user wants a video idea, a script, a list of shots to film, an edit of their footage, a reel cut to music or to a voiceover, a cover or caption, or wants to add an Instagram profile to the editing inspiration library.
---

# Content studio: idea → script → shots → edit → post

The user brings an idea, footage, a song, or just a topic. You take it as far along the chain as they ask. Make the
choices yourself (style, hook, structure, shots, cuts) and say what you chose and which library reel it came from.
Don't ask questions that the library, the templates or sensible defaults can answer. Add your own ideas on top of
the library's: borrow a move, never a whole reel.

Read first, once per session:

- `video/edit-inspiration/PLAYBOOK.md`: hooks, structure, pace, look, frame, sound and posting, with numbers
- `video/studio/README.md`: the commands, the styles, edit.json
- `video/studio/LEARNINGS.md`: mistakes already made once
- `video/REPOS.md` when a step needs a tool the kit lacks: MIT and other permissive projects, with links and how to
  fetch them safely

## 1. Idea → brief

1. Pick the style from what the video is. Run `python3 video/studio/studio.py refs <style>` and read the steal lines
   of the top reels. Read the `breakdowns/` of any that have one.

   | the video is | style | from |
   |---|---|---|
   | a story told over footage (business, history, a person) | `archive` (4:5) or `founder` (9:16) | @versionzeromedia, @founded |
   | an idea explained to camera, with props and inserts | `essay` (4:3) | @_campstudios |
   | energy, hype, a recap, a trailer | `kinetic` | @lohitvisuals |
   | a happy moment, an outfit, a place, a product | `joy` | @daizyywho |
   | a mood, a city, a trip | `cinematic` | @lohitvisuals' mood pieces |
   | a day somewhere, a city diary, a lyric montage | `daylife` (4:3) | @callumajreid |
   | one person talking to camera, one take: a pitch, an intro, a tip, a listing | `room` | @eightsenses.media |
   | a story, an explainer or a product with little or plain footage (photos, packshots, a few phone clips) | `collage` | @earn.edits |
   | a story, a list, a "problem and answer" or a product, with no footage at all, that should look filmed and expensive | `tabletop` (3D things on a table; 45 minutes to render) | @msmedia.production.team |
   | an argument, a belief, a message to your audience, over pictures from anywhere | `manifesto` (16:9) | @versionzeromedia's film for founders |

   When the user sends footage and no style, see "Footage and no instructions" below.

2. `python3 video/studio/studio.py new <slug> --style <style>` makes `projects/<slug>/` from the templates.
3. Fill in `brief.md`:
   - the idea in one line
   - the viewer, and what they leave with
   - **three hooks of three different kinds**, from the table in the template, which records what won in HOOKS.md
   - the shape with seconds, and the references
4. The hook is the most important line in the project. Write it last, after the payoff is clear.

### Footage and no instructions

"Edit this", with clips and nothing else, is a request to choose. Log the clips, look at every sheet, and decide from what is there:

| what came in | take | why |
|---|---|---|
| only an idea, a script or a logo | `tabletop` | every line becomes a real-looking thing on a table; no shoot needed |
| a voice-over or a person talking, and plain clips or photos | `collage` | the words carry it; every sentence gets its own stage |
| one good take of a person to camera | `room` | the words live round them, no cutaways needed |
| a lot of movement, people, places, and no voice | `kinetic` or `daylife` | the beat carries it |
| packshots, a product, boxes, a factory | `tabletop` or `collage`, or 3D as in `projects/signature-launch-3d` when "crazy" is asked for | plain clips cut fast stay plain clips |
| slow, beautiful shots | `cinematic` | leave them long |

Then, before writing edit.json:

1. **Find the story in the footage**: who has the problem, what changes, what is left at the end. One line in `brief.md`.
2. **Find the one picture nobody expects** (a phone that cracks on the word, a wall of 24 boxes that becomes a floor). Build up to it.
3. **Take moves from at least three library reels** (`studio.py refs <style>`, then their breakdowns) and name them in the brief. Never the
   same move twice in a row.
4. **Use only facts that are in the footage, on the packaging, or from the user.** No invented numbers, prices, quotes or claims.

## 2. Script

Fill in `script.md`:

- **Voice-led (essay, archive, founder, collage, tabletop, manifesto):**
  - 180–200 words a minute (collage 130–160), one line per picture
  - a specific hook (a person, a number, a contradiction)
  - the turn at a third
  - end on the viewer, or loop back to the first line
  - write the picture next to every line
- **Music-led (kinetic, joy, cinematic):** the beat map. Give each part its beats and what is on screen, and keep
  the words on screen to 3–8 in the whole video.

## 3. Shot list

Fill in `shotlist.md` so that someone else could film it:

- **Every shot:** framing, angle, lens, movement, fps, hold, light, sound, the edit move it serves, and a reference
  reel with its timestamp.
- **Shots the edit moves need:**
  - each ramp and slow-motion shot at 60–120 fps
  - whip pairs filmed in the same direction
  - punch-ins with room around the subject
  - room tone
- **Each shot three times**, with 2 s of handle before and after.
- **When the user only wants the plan**, deliver brief, script and shot list as a readable summary in chat, and say
  where the files are.

## 4. Footage → edit

1. Clips go in `projects/<slug>/footage/` and the voice in `footage/voice.wav`. With no voice yet, make a scratch
   voice (`python3 tools/say.py`, README.md → The chain) to time the cut, and say that it is a scratch.
2. `studio.py footage <slug>` logs the clips. **Look at** `build/footage/*.jpg` before naming any shot in edit.json.
3. Write edit.json:
   - music-led: `beats` per shot
   - voice-led: a `say` phrase per shot
   - text cues at `beat:N`, `drop`, `say:<phrase>` or `shot:N`
   - the music is always a recording, never generated in code. With no song from the user, leave `"music"` out and
     the planner picks the library track (`video/studio/assets/music`) that sounds most like the style's reels and is
     the style's genre (trap and phonk for kinetic, hip hop and trap for daylife, lofi for essay and archive), at its
     tempo (half or double time counts), at a window where a drop lands a third in. Or name one: `studio.py tracks --style <style>`, then
     `studio.py music <slug> <key> [--from S]`. A shot list built around a drop sets `"drop_beat"`. Missing a fitting
     track: `python3 tools/find_music.py search --style <style> ["words"]`, listen to `audition.wav` (or have the user
     listen), then `take <#> <key>`. Say which track was used and its licence
   - a sound `assets/sfx` does not have: `python3 tools/find_sfx.py search "<what it sounds like>"`, listen to its
     `audition.wav` (or have the user listen), then `take <#> <key>`. CC0 only; the credit is written for you
   - big hits (boom, impact) in the pauses: over speech every effect is held 6 dB under the voice, and the render
     names any that end up buried
   - **tabletop**: ask of each line "what would this be if it were lying on a table?" and take the set from the table in README.md → The
     tabletop style. Show the answer face down in the first seconds and turn it over in the last. Look at stills first
     (`python3 tools/tabletop.py <slug> --draft --stills …`), then the draft, and only then start the full render, in the background.
   - **manifesto**: one picture per phrase, the key words in `accent_words`, `neg` once or twice, and `hush` between the question and the
     answer (README.md → The manifesto style).
   - **collage**: one scene per sentence. Ask of each sentence "what is it about?" and take the stage from the table in README.md → The collage
     style: a year → calendar, a place → map, a claim → newspaper, an amount → that many copies, parts → blueprint with tags, a turn →
     one word a page, the line to remember → words in depth. Start from `templates/edit/collage.json` and delete what the story does not need.
     Put `voice.script` in, so captions are spelled right. Two or three strong moments (`neg`, `turn`, `rings`) in the whole film
   - a cut-out needs a moment where the whole head or object is inside the frame and sharp. When nothing stands out the render says so
   - picture devices on a shot (README.md → Picture devices): `pops` (a building, the sky, a person or the windows
     flash flat colour for 3 frames), `silhouette`, `tint`, a `burst` of one-frame shots, a `place` title that drops
     in behind the buildings, `lyric` words on the song's syllables. A device gets a sound; a lyric gets none
   Shots with a device need masks: `plan` segments those frames once and caches them, about 2 s a frame (a minute
   or two for a reel). Say so before it runs.
4. `studio.py reframe <slug>`, then **look at** `render/<slug>/reframe.jpg` and fix `x` until every face is in the
   box.
5. `studio.py draft <slug>`, then **look at** every `render/<slug>/sheet_NN.jpg`, and at full-size frames
   (`ffmpeg -ss T -i render/<slug>/<slug>_draft.mp4 -frames:v 1 f.jpg`) of the hook, the drop and every text cue.
   Fix what you see before the final. **Look at a full-size frame of every pop and silhouette**: the model can call
   scaffolding a building or find no windows on a slanted facade. Change the target, the `pick` or the shot.
6. `studio.py render <slug>`, then `measure` and `listen`. **Read** `measure.md`: everything outside the middle half
   is either a choice you can name or something to fix, and its mono lines must name no effect. **Look at**
   `listen/soundmap.png`: every cue audible, the voice clear, nothing buried.

## 5. Post

`studio.py post <slug>`, then **look at** `covers.jpg`. Fill in `post.md`:
- the cover
- the caption (first line = the hook or a question back to the viewer)
- 3–5 specific hashtags
- the credits
- the two other hooks as re-post variants

Send the final with SendUserFile. If it is over about 50 MB, also send a smaller preview
(`ffmpeg -i in.mp4 -c:v libx264 -b:v 8M -maxrate 8M -bufsize 16M -c:a aac -b:a 192k preview.mp4`). Say what to post
when, and what to compare after 48 h.

## Adding an Instagram profile the user sends

1. Run the Apify actor `apify/instagram-scraper` with
   `{"directUrls": ["https://www.instagram.com/<name>/"], "resultsType": "reels", "resultsLimit": 40}`. Save the
   dataset to `video/edit-inspiration/cache/raw/<name>.json`.
2. `python3 video/edit-inspiration/tools/library.py add <name> <dataset.json>`. Run it right after scraping: the
   video links expire within hours.
3. Watch every reel through its sheets (`library.py study <code>`) and listen to the best ones (`tools/listen.py`).
   Read the best ones at every frame with the sound under it (`library.py fbf <code>`; `--crop w:h:x:y` when the
   edit sits inside a packaged frame, `--from/--to` for a window). A 0.5 s sheet misses a 2-frame flash, a 6-frame
   flight and every sound on a move; the every-frame sheet shows them.
   Write each `notes.yaml` entry: title, category, relevance, styles, summary, structure, look, type, transitions,
   sound, steal, and repost_of / hook_note for re-posts.
4. `library.py build`. Update PLAYBOOK.md where the new channel teaches something. If it is a new kind of editing,
   add a style to `video/studio/tools/styles.json` (and a look, a score or a text kind if it needs one).

## A single reel the user sends

1. Scrape it with `apify/instagram-scraper` (`"directUrls": ["https://www.instagram.com/reel/<code>/"]`,
   `"resultsType": "posts"`), then `library.py add <owner> <dataset.json>` right away.
2. Watch it frame by frame (`library.py frames <code>`, `study <code>`, and `fbf <code>` for every frame with its
   sound), listen (`tools/listen.py`), and write a
   `breakdowns/<code>.md`: every cut, device, word and sound with its time. Quote at most a few words of a lyric.
3. Say what to steal and whether the kit can already make it. If it cannot, build the move into the kit (a style, a
   device, a text kind, a sound key), make a demo, and measure it against the reel.

## Rules

- **The repository is public.** Never commit other creators' videos, frames, stems or full transcripts, the user's
  footage or voice, or renders. `cache/`, `render/`, `projects/*/footage/` and `projects/*/build/` are gitignored.
  Commit edit.json, the brief, script, shot list and post plan, and our notes and numbers.
- **Fetch tools only as REPOS.md says.** Check the licence first. A clone goes in `video/studio/cache/vendor/`, is read
  before it runs (Python with `python3 -I`) and is never committed. A repo that add-repo refuses is not fetched
  another way.
- **Never generate music or sound effects in code.** Every bed is a recorded track (the library or the user's song)
  and every effect a recording from `assets/sfx`. The planner refuses `"generate"`.
- **Credit what you use:** CC-BY footage on the end card, archive sources and music in the caption. A CC BY track's
  credit line is in `assets/music/library.json` and goes into post.md.
- **Look, then claim.** Never say a cut works, a face is in frame or a cue is audible without having looked at the
  sheet or the soundmap that shows it.

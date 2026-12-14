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

2. `python3 video/studio/studio.py new <slug> --style <style>` makes `projects/<slug>/` from the templates.
3. Fill in `brief.md`:
   - the idea in one line
   - the viewer, and what they leave with
   - **three hooks of three different kinds**, from the table in the template, which records what won in HOOKS.md
   - the shape with seconds, and the references
4. The hook is the most important line in the project. Write it last, after the payoff is clear.

## 2. Script

Fill in `script.md`:

- **Voice-led (essay, archive, founder):**
  - 180–200 words a minute, one line per picture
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
   voice (README.md → Piper) to time the cut, and say that it is a scratch.
2. `studio.py footage <slug>` logs the clips. **Look at** `build/footage/*.jpg` before naming any shot in edit.json.
3. Write edit.json:
   - music-led: `beats` per shot
   - voice-led: a `say` phrase per shot
   - text cues at `beat:N`, `drop`, `say:<phrase>` or `shot:N`
   - with no licensed song, a generated bed (`"music": {"generate": …}`) or `studio.py music <slug> song.mp3 --from S`
   - a sound `assets/sfx` does not have: `python3 tools/find_sfx.py search "<what it sounds like>"`, listen to its
     `audition.wav` (or have the user listen), then `take <#> <key>`. CC0 only; the credit is written for you
   - big hits (boom, impact) in the pauses: over speech every effect is held 6 dB under the voice, and the render
     names any that end up buried
4. `studio.py reframe <slug>`, then **look at** `render/<slug>/reframe.jpg` and fix `x` until every face is in the
   box.
5. `studio.py draft <slug>`, then **look at** every `render/<slug>/sheet_NN.jpg`, and at full-size frames
   (`ffmpeg -ss T -i render/<slug>/<slug>_draft.mp4 -frames:v 1 f.jpg`) of the hook, the drop and every text cue.
   Fix what you see before the final.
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
   Write each `notes.yaml` entry: title, category, relevance, styles, summary, structure, look, type, transitions,
   sound, steal, and repost_of / hook_note for re-posts.
4. `library.py build`. Update PLAYBOOK.md where the new channel teaches something. If it is a new kind of editing,
   add a style to `video/studio/tools/styles.json` (and a look, a score or a text kind if it needs one).

## Rules

- **The repository is public.** Never commit other creators' videos, frames, stems or full transcripts, the user's
  footage or voice, or renders. `cache/`, `render/`, `projects/*/footage/` and `projects/*/build/` are gitignored.
  Commit edit.json, the brief, script, shot list and post plan, and our notes and numbers.
- **Credit what you use:** CC-BY footage on the end card, archive sources and music in the caption.
- **Look, then claim.** Never say a cut works, a face is in frame or a cue is audible without having looked at the
  sheet or the soundmap that shows it.

#!/usr/bin/env python3
"""Plan an edit: edit.json + the footage log + the music grid (+ the voiceover) → build/timeline.json.

    python3 tools/plan.py <slug>

The planner makes the timing decisions an editor makes, by the rules of the edit's style (styles.json):

  where the cuts go
      music-led styles (kinetic, joy, cinematic): every cut sits on the beat grid. A shot lasts `beats` beats, or the
      style's pace for the energy of the music where it starts (low / mid / high: e.g. 2, 1 and ½ beat for kinetic).
      No shot crosses the drop. The beat before the drop (the stop) becomes a black frame when the style says so.
      voice-led styles (essay, archive, founder): every shot starts on the first word of its `say` phrase, found in
      the voiceover's word timings (Whisper), so the picture changes with the sentence.
  which part of the clip plays
      `in` if given; otherwise the planner picks: around the motion peak for fast shots and ramps, the middle for holds.
      If the clip is too short for the time it has to fill, it is slowed down (to half speed at most), then held.
  what the cut does
      a hard cut, or the style's move for that kind of cut: on a downbeat, on the drop, at a change of section, at the
      stop (whip, flash, zoom, glitch, black, card). A shot's own `cut` wins.
  speed and zoom
      speed ramps into and out of the drop (ramp_on_drop), the style's zoom (punch-in on the beat, jump cut on the
      talking head, slow push on archive, bounce on the beat, drift).
  sound design
      every transition gets its sound (styles.json "sfx"): a whoosh peaking on a whip, an impact and a sub on the drop,
      a reverse swell into it, a riser over the build, a pop under every sticker, a swish under every slammed word.
  words on screen
      `text` cues and per-shot `text` (slammed a word per beat, or held), and captions from the voiceover grouped the
      style's way (one word, three words, a sticker, a lyric line). A `place` title can sit behind the foreground
      (`"on": ["sky"]`); a `lyric` line shows its words one at a time, on the beats or on the sung words.
  picture devices (daylife)
      white pops on the beats inside a shot (`"pops"`), the next shot's person as a white silhouette at the end of a
      shot (`"silhouette"`), a colour flip on the half beats (`"tint"`), a burst of 3-frame shots (`"burst"`). Each
      gets the style's sound. The masks they need are computed here (tools/masks.py) and cached in build/masks/.

  sets (tabletop)
      a shot with "kind": "table" is a real-looking set in 3D (tools/tabletop.py): cards, dominoes, lit letters, a typed
      sheet, a board, a counter, chips. Every move in it sits on a word ("say:<phrase>-0.2") and brings its own recorded
      sound; the captions leave out the words that stand on the table.
  scenes (collage)
      a shot with "kind": "scene" is a stage of paper, cut-outs and type under a moving camera (tools/collage.py). Times
      inside it are seconds, beats ("b2" is two beats after the scene starts), "say:<phrase>", "drop" or "end-0.5"; every
      move of every layer gets the style's sound. The scene swings, slides up like a page, or opens in a circle.

Every decision is written to the timeline with the reason, so a review can trace any frame back to a rule.
"""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
STYLES = json.loads((TOOLS / "styles.json").read_text())
FORMATS = {"9:16": (1080, 1920), "4:5": (1080, 1350), "1:1": (1080, 1080), "4:3": (1440, 1080), "16:9": (1920, 1080)}

SPEEDS = {
    "ramp": [[0, 1.8], [0.35, 1.8], [0.5, 0.3], [0.85, 0.3], [1, 1.1]],
    "ramp-in": [[0, 1.0], [0.55, 1.0], [1, 3.0]],
    "ramp-out": [[0, 0.25], [0.45, 0.3], [0.75, 1.3], [1, 1.0]],
    "slow": [[0, 0.5], [1, 0.5]],
    "fast": [[0, 2.0], [1, 2.0]],
    "freeze": [[0, 0.0], [1, 0.0]],
}
SFX_GAIN = {"whoosh_passby": -8, "whoosh_transition": -9, "whoosh_light": -10, "swoosh_soft_c": -12, "swipe_fast": -16,
            "impact_design": -5, "sub_drop": -6, "boom_cinematic": -6, "reverse_swell": -9, "riser_short": -11,
            "riser_subtle": -12, "pop_best_bubble": -12, "pop_ui_bubble": -13, "bloop_popup_open": -10, "sparkle_gem": -15,
            "remotion_shutter": -10, "kenney_impact_soft": -8, "paper_slide_photo": -12, "magic_whoosh": -11, "glitch": -12,
            "impact": -9}
# where each cue sits against the bed (the music, or the voice) around it, in dB: the mix rides every cue to this
SFX_OVER = {"whoosh_passby": 2, "whoosh_transition": 1, "whoosh_light": -1, "swoosh_soft_c": -3, "swipe_fast": -4,
            "impact_design": 3, "sub_drop": -2, "boom_cinematic": 2, "reverse_swell": -1, "riser_short": -2, "riser_subtle": -4,
            "pop_best_bubble": -3, "pop_ui_bubble": -3, "bloop_popup_open": -2, "sparkle_gem": -5, "sparkle_item": -5,
            "remotion_shutter": -1, "kenney_impact_soft": -1, "paper_slide_photo": -4, "magic_whoosh": -2, "glitch": -1,
            "impact": 1, "remotion_whip": 1, "swipe_throw": 0, "bell_thin": -4, "remotion_mouse_click": -6, "kenney_tick_002": -6}
SFX_ALIGN = {"whoosh_passby": "peak", "whoosh_transition": "peak", "whoosh_light": "peak", "swoosh_soft_c": "peak",
             "swipe_fast": "peak", "reverse_swell": "end", "riser_short": "end", "riser_subtle": "end", "magic_whoosh": "end"}
# sounds added with tools/find_sfx.py take: their alignment and level come from assets/sfx/added.json
_ADDED = Path(__file__).resolve().parent.parent / "assets/sfx/added.json"
for _k, _m in (json.loads(_ADDED.read_text()) if _ADDED.exists() else {}).items():
    SFX_ALIGN.setdefault(_k, _m.get("align", "onset"))
    SFX_OVER.setdefault(_k, _m.get("over", -2))


def style_of(spec: dict) -> dict:
    s = json.loads(json.dumps(STYLES[spec.get("style", "kinetic")]))
    for k, v in (spec.get("style_overrides") or {}).items():
        if isinstance(v, dict) and isinstance(s.get(k), dict):
            s[k].update(v)
        else:
            s[k] = v
    s["name"] = spec.get("style", "kinetic")
    return s


# ---------------------------------------------------------------- inputs

def music_grid(spec: dict, proj: Path, st: dict, length: float | None = None) -> tuple[dict, dict]:
    """(grid, music entry for the mix). The music is always a recording: a song the user brings ("file"), or a track
    from the library (assets/music), named ("track") or picked for the style and the length (find_music.choose)."""
    m = dict(spec.get("music") or {})
    if m.get("generate"):
        sys.exit('edit.json asks for generated music ("generate"). The studio only cuts to recorded music: name a '
                 'library track ("music": {"track": "<key>"}; python3 tools/find_music.py list), a song file, or leave '
                 '"music" out and the planner picks a library track for the style.')
    build = proj / "build"
    build.mkdir(parents=True, exist_ok=True)
    info: dict = {}
    hint = None
    if not m.get("file"):
        sys.path.insert(0, str(TOOLS))
        import find_music  # noqa: E402
        shots = spec.get("shots", [])
        lead = "voice" if (st["lead"] == "voice" and length) else "music"
        beats = (sum(float(x["beats"]) for x in shots) if lead == "music" and shots and not spec.get("length")
                 and all("beats" in x for x in shots) else None)
        want = float(spec.get("length") or m.get("length") or length or 30.0)
        c = find_music.choose(spec.get("style"), want, m.get("track"), m.get("from"), beats=beats,
                              drop_beat=m.get("drop_beat"), lead=lead)
        m["file"], m["from"] = c["file"], c["from"]
        m.setdefault("length", round(c["length"] + 2.0, 2))
        hint = c["bpm"]
        info = {"track": c["track"], "title": c["title"], "artist": c["artist"], "license": c["license"],
                "credit": c["credit"], "picked": not spec.get("music", {}).get("track"), "drop_in": c.get("drop_in"),
                "tempo_factor": c.get("tempo_factor", 1.0)}
    f = (proj / m["file"]).resolve() if not Path(m["file"]).is_absolute() else Path(m["file"])
    if not f.exists():
        sys.exit(f"music file not found: {f}")
    start = float(m.get("from", 0.0))
    if info:  # a library track: its grid comes from the analysis of the whole track, the one the drops were found on
        g = find_music.grid(info["track"], start, float(m["length"]), info.get("drop_in"))
        if info.get("tempo_factor", 1.0) != 1.0:  # a half-time beat counted at the style's tempo (or the reverse)
            sys.path.insert(0, str(TOOLS))
            import music  # noqa: E402
            g = music.retime(g, info["tempo_factor"])
        (build / "music.grid.json").write_text(json.dumps(g, indent=1))
        return g, {"file": str(f), "from": start, "gain": m.get("gain", 0.0), **info}
    gp = build / "music.grid.json"
    key = f"{f}|{f.stat().st_size}|{start}|{m.get('length')}|{hint}"
    g = json.loads(gp.read_text()) if gp.exists() else {}
    if g.get("_key") != key:
        sys.path.insert(0, str(TOOLS))
        import music  # noqa: E402
        g = music.analyse(f, start, m.get("length"), bpm_hint=hint)
        g["_key"] = key
        gp.write_text(json.dumps(g, indent=1))
    return g, {"file": str(f), "from": start, "gain": m.get("gain", 0.0), **info}


def song_words(spec: dict, proj: Path) -> list[dict]:
    """The sung words of the music (Whisper on the song, from its `from`), for lyric cues: "music": {"lyrics": true}."""
    m = spec.get("music") or {}
    if not (m.get("file") and m.get("lyrics")):
        return []
    f = (proj / m["file"]).resolve() if not Path(m["file"]).is_absolute() else Path(m["file"])
    start = float(m.get("from", 0.0))
    out = proj / "build" / "song_words.json"
    key = f"{f}:{f.stat().st_mtime}:{start}:{m.get('length')}"
    if out.exists() and json.loads(out.read_text()).get("_file") == key:
        return json.loads(out.read_text())["words"]
    from faster_whisper import WhisperModel

    args = ["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-i", str(f)] + (["-t", str(m["length"])] if m.get("length") else [])
    raw = subprocess.run(args + ["-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    model = WhisperModel(m.get("asr_model", "small"), device="cpu", compute_type="int8")
    segs, _ = model.transcribe(np.frombuffer(raw, np.float32).copy(), word_timestamps=True, vad_filter=True,
                               initial_prompt=m.get("lyrics") if isinstance(m.get("lyrics"), str) else None)
    words = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for s in segs for w in (s.words or [])]
    out.write_text(json.dumps({"_file": key, "words": words}, indent=1))
    return words


def voice_words(spec: dict, proj: Path) -> tuple[list[dict], dict | None]:
    v = spec.get("voice")
    if not v or not v.get("file"):
        return song_words(spec, proj), None
    f = (proj / v["file"]).resolve()
    out = proj / "build" / "voice_words.json"
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    snap = (lambda w: to_voice(w, np.frombuffer(raw, np.float32))) if v.get("snap", True) else (lambda w: w)
    if out.exists() and json.loads(out.read_text()).get("_file") == f"{f}:{f.stat().st_mtime}":
        return respell(snap(json.loads(out.read_text())["words"]), v.get("script")), {"file": str(f), "from": 0.0, "gain": v.get("gain", 0.0)}
    from faster_whisper import WhisperModel

    model = WhisperModel(v.get("asr_model", "small.en"), device="cpu", compute_type="int8")
    segs, _ = model.transcribe(np.frombuffer(raw, np.float32).copy(), word_timestamps=True, language=v.get("language", "en"),
                               initial_prompt=v.get("script"))
    words = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for s in segs for w in (s.words or [])]
    out.write_text(json.dumps({"_file": f"{f}:{f.stat().st_mtime}", "words": words}, indent=1))
    return respell(snap(words), v.get("script")), {"file": str(f), "from": 0.0, "gain": v.get("gain", 0.0)}


def to_voice(words: list[dict], y: np.ndarray, sr: int = 16000) -> list[dict]:
    """Whisper hears the first word after a pause late (0.1-0.6 s). Where the voice starts again after a silence, the word
    starts there; where it stops, the word ends. Words inside a phrase keep Whisper's times."""
    h = sr // 100
    e = np.sqrt((y[: len(y) // h * h].reshape(-1, h) ** 2).mean(1)) if len(y) > h else np.zeros(1)
    on = e > max(np.percentile(e, 95) * 0.03, np.percentile(e, 5) * 2.5)
    runs, i = [], 0
    while i < len(on):
        if not on[i]:
            i += 1
            continue
        j, gap = i, 0
        while j < len(on) and gap < 12:  # shorter than 0.12 s is a consonant, not a pause
            gap = 0 if on[j] else gap + 1
            j += 1
        if (j - gap - i) >= 8:
            runs.append((i / 100, (j - gap) / 100))
        i = j
    out = [dict(w) for w in words]
    for a, b in runs:
        mids = [(w["s"] + max(w["e"], w["s"] + 0.1)) / 2 for w in words]
        mine = [k for k, m in enumerate(mids) if a - 0.05 <= m < b + 0.02]
        nxt = min([r_[0] for r_ in runs if r_[0] > b], default=1e9)
        if not mine:  # its only word was heard in the silence after it
            mine = [k for k, m in enumerate(mids) if b <= m < nxt][:1]
        if mine:
            first, last = out[mine[0]], out[mine[-1]]
            first["s"] = round(a, 3)
            last["e"] = round(max(b, last["s"] + 0.05), 3)
    for w, x in zip(out, out[1:]):
        w["e"] = round(min(w["e"], x["s"]), 3) if w["s"] < x["s"] else w["e"]
    return out


def respell(words: list[dict], script: str | None) -> list[dict]:
    """The words as the script spells them where the ear misread one (a name, "teen" for "team"); the times stay."""
    import difflib
    sc = (script or "").split()
    if not sc:
        return words
    out = [dict(w) for w in words]
    m = difflib.SequenceMatcher(None, [norm(w["w"]) for w in words], [norm(w) for w in sc], autojunk=False)
    for op, a0, a1, b0, b1 in m.get_opcodes():
        if op == "equal" or op == "replace" and a1 - a0 == b1 - b0:
            for i, j in zip(range(a0, a1), range(b0, b1)):
                out[i]["w"] = sc[j]
    return out


def band(ly: dict, ar: float) -> tuple[float, float, float, float, float] | None:
    """About where a collage layer stands: its top and bottom (0-1), from when to when, and how bad it is to write over it."""
    k, y, w = ly["kind"], ly.get("y"), ly.get("w")
    if k == "title":
        n = len(re.split(r"\s*\|\s*", str(ly.get("words", ""))))
        mid, half, bad = y if y is not None else 0.25, 0.53 * n * ly.get("max_h", 0.085) * (1 + ly.get("leading", 0.1)), 8.0
    elif k == "photo":
        mid, half, bad = y if y is not None else 0.5, 0.55 * (w or 0.6) * ly.get("aspect", 0.7) * ar + 0.02 * ly.get("foot", 1.0), 1.0
    elif k == "tv":
        mid, half, bad = y if y is not None else 0.5, 0.228 * (w or 0.92) * ar / 0.5625, 1.0
    elif k == "tag":
        mid, half, bad = y if y is not None else 0.5, 0.02, 2.0
    elif k == "scatter":
        mid, half, bad = y if y is not None else 0.5, ly.get("h", 0.52) / 2 + 0.03, 2.0
    elif k == "flip":
        mid, half, bad = y if y is not None else 0.5, 0.08, 3.0
    elif k == "bars":
        b = ly.get("base", 0.78)
        mid, half, bad = b - ly.get("h", 0.46) / 2, ly.get("h", 0.46) / 2 + 0.03, 1.0
    elif k == "count" and (ly.get("path") or ly.get("clip")):
        n = max(1, int(ly.get("copies", ly.get("to", 12))))
        cols = ly.get("cols") or max(1, math.ceil(math.sqrt(n * 0.62)))
        mid, half, bad = ly.get("grid_y", 0.62), 0.5 * math.ceil(n / cols) * ly.get("grid_w", 0.84) / cols * 0.5 * ar, 1.0
    else:  # a cut-out, a map, a newspaper: captions may lie on them, as on footage
        return None
    return mid - half, mid + half, float(ly.get("at") or 0.0), float(ly["until"]) if ly.get("until") is not None else 1e9, bad


def norm(w: str) -> str:
    return re.sub(r"[^a-z0-9$%]", "", w.lower())


def find_phrase(words: list[dict], phrase: str, cursor: int) -> int | None:
    toks = [norm(t) for t in phrase.split() if norm(t)]
    if not toks:
        return None
    for i in range(cursor, len(words)):
        if norm(words[i]["w"]) == toks[0] and all(i + k < len(words) and norm(words[i + k]["w"]) == toks[k] for k in range(1, min(2, len(toks)))):
            return i
    for i in range(cursor, len(words)):  # first word alone, as a fallback
        if norm(words[i]["w"]) == toks[0]:
            return i
    return None


# ---------------------------------------------------------------- helpers

def energy_at(grid: dict, t: float) -> str:
    for s in grid["sections"]:
        if s["start"] - 1e-3 <= t < s["end"] - 1e-3:
            return s["energy"]
    return grid["sections"][-1]["energy"] if grid["sections"] else "mid"


def section_index(grid: dict, t: float) -> int:
    for i, s in enumerate(grid["sections"]):
        if s["start"] - 1e-3 <= t < s["end"] - 1e-3:
            return i
    return len(grid["sections"]) - 1


def half_grid(grid: dict) -> np.ndarray:
    b = np.array(grid["beats"], float)
    mids = (b[:-1] + b[1:]) / 2
    return np.sort(np.r_[b, mids, b[-1] + grid["beat"] / 2 if len(b) else []])


def snap(t: float, pts: np.ndarray) -> float:
    """The nearest half beat; past the end of the music's beats (a tail, an end card) time runs free."""
    if not len(pts) or t > pts[-1] + 0.3:
        return t
    return float(pts[np.argmin(np.abs(pts - t))])


def on(ts, t, tol=0.03) -> bool:
    return any(abs(x - t) <= tol for x in ts)


def speed_curve(sp) -> list[list[float]]:
    if sp is None:
        return [[0, 1.0], [1, 1.0]]
    if isinstance(sp, (int, float)):
        return [[0, float(sp)], [1, float(sp)]]
    if isinstance(sp, str):
        return SPEEDS[sp]
    return sp


def consumed(curve: list[list[float]], dur: float) -> float:
    u = np.linspace(0, 1, 200)
    s = np.interp(u, [p[0] for p in curve], [p[1] for p in curve])
    return float(np.trapezoid(s, u) * dur)


def zoom_for(st: dict, sh: dict, i: int, prev_clip: str | None, jump_state: list, is_downbeat: bool) -> list[list[float]]:
    z = sh.get("zoom", st.get("zoom", "none"))
    if isinstance(z, (int, float)):
        return [[0, float(z)], [1, float(z)]]
    if isinstance(z, list):
        return z
    if z == "punch":
        return [[0, 1.22], [0.18, 1.06], [1, 1.1]] if is_downbeat else ([[0, 1.0], [1, 1.04]] if i % 2 == 0 else [[0, 1.1], [1, 1.14]])
    if z == "jump":  # talking head: alternate wide and tight on every cut back to the same clip
        if sh.get("clip") == prev_clip:
            jump_state[0] = not jump_state[0]
        s = 1.16 if jump_state[0] else 1.0
        return [[0, s], [1, s + 0.02]]
    if z == "push":
        return [[0, 1.0], [1, 1.12]] if i % 3 != 2 else [[0, 1.12], [1, 1.02]]
    if z == "pull":
        return [[0, 1.12], [1, 1.0]]
    if z == "drift":
        return [[0, 1.06], [1, 1.12]]
    if z == "bounce":
        return [[0, 1.02], [1, 1.04]]
    return [[0, 1.0], [1, 1.0]]


# ---------------------------------------------------------------- the plan

def plan(slug: str) -> dict:
    proj = ROOT / "projects" / slug
    spec = json.loads((proj / "edit.json").read_text())
    st = style_of(spec)
    W, H = FORMATS[spec.get("format", "9:16")]
    fps = spec.get("fps", 30)
    fl = json.loads((proj / "build" / "footage.json").read_text()) if (proj / "build" / "footage.json").exists() else {}
    words, voice = voice_words(spec, proj)
    grid, music = music_grid(spec, proj, st, (words[-1]["e"] + 2.5) if words else None)
    notes: list[str] = []
    if music.get("track"):
        notes.append(f"music: {music['title']} ({music['artist']}, {music['license']}) from {music['from']:.1f} s"
                     + (", picked from the library for the style" if music.get("picked") else ""))
    beat = grid["beat"]
    drop = grid.get("drop")
    stop = (grid.get("stops") or [{}])[-1] if grid.get("stops") else None
    if stop and drop and not (0 < drop - stop["at"] <= 2 * beat):
        stop = next((s for s in grid["stops"] if 0 < drop - s["at"] <= 2 * beat), None)
    grid_pts = half_grid(grid)
    downbeats = grid["downbeats"]
    lead = st["lead"] if not (st["lead"] == "voice" and not words) else "music"
    if st["lead"] == "voice" and not words:
        notes.append("voice-led style without a voice file: cut to the music instead")

    # ---- 1. shot windows
    shots_in = spec.get("shots", [])
    windows: list[tuple[float, float, str]] = []
    if lead == "music":
        t = 0.0
        end_limit = float(spec.get("length") or grid["duration"])
        black_done = False
        for sh in shots_in:
            if t >= end_limit - 0.05:
                notes.append(f"{len(shots_in) - len(windows)} shots left over: the music ends first")
                break
            # the stop: a black beat (or the style's stop move) before the drop
            if (stop and drop and not black_done and st["cuts"].get("stop") in ("black", "card")
                    and t >= stop["at"] - 0.25 * beat and t < drop - 0.05):
                windows.append((t, drop, "stop"))
                t = drop
                black_done = True
            e = energy_at(grid, t + 0.01)
            n = sh.get("beats", st["pace"][e])
            end = snap(t + n * beat, grid_pts)
            if end <= t + 0.05:
                end = t + n * beat
            why = f"{n} beat{'s' if n != 1 else ''} ({e} energy)" if "beats" not in sh else f"{n} beats (set)"
            # never cross the drop; stop at the stop beat when the style blacks it out
            if drop and t < drop - 0.05 < end:
                limit = stop["at"] if (stop and st["cuts"].get("stop") in ("black", "card") and stop["at"] > t + 0.1) else drop
                end, why = limit, why + ", cut short at the " + ("stop" if limit != drop else "drop")
            end = min(end, end_limit)
            windows.append((round(t, 4), round(end, 4), why))
            t = end
        total = t
    else:
        cursor, starts = 0, []
        for sh in shots_in:
            if isinstance(sh.get("at"), (int, float)):  # a cut set by time: on a cut inside the footage, or a word the ear missed
                starts.append(float(sh["at"]))
            elif sh.get("say"):
                i = find_phrase(words, sh["say"], cursor)
                if i is None:
                    notes.append(f"phrase not found in the voiceover: “{sh['say']}”")
                    starts.append(None)
                else:
                    starts.append(max(0.0, words[i]["s"] - 0.06))
                    cursor = i + 1
            else:
                starts.append(None)
        starts[0] = 0.0
        vo_end = (words[-1]["e"] if words else 10.0) + float(spec.get("tail", 0.8))
        # shots without a phrase share the time between their neighbours
        k = 0
        while k < len(starts):
            if starts[k] is None:
                j = k
                while j < len(starts) and starts[j] is None:
                    j += 1
                a = starts[k - 1]
                b = starts[j] if j < len(starts) else vo_end
                n = j - k + 1
                for m in range(k, j):
                    starts[m] = a + (b - a) * (m - k + 1) / n
                k = j
            k += 1
        bounds = starts + [vo_end]
        for k, sh in enumerate(shots_in):
            a, b = bounds[k], bounds[k + 1]
            windows.append((round(a, 4), round(max(b, a + 0.2), 4), f"on “{sh.get('say', '')[:40]}”" if sh.get("say") else "between phrases"))
        total = vo_end
    total = round(total, 4)

    # ---- 2. shots
    shots, jump_state, prev_clip = [], [False], None
    si = 0

    def clip_shot(sh: dict, a: float, b: float, why: str, spec_i: int, ramps: bool = True) -> dict:
        nonlocal prev_clip
        dur = b - a
        rec = {"i": len(shots), "start": a, "end": b, "why": why, "spec": spec_i}
        clip = fl.get(sh["clip"])
        if not clip:
            sys.exit(f"shot {spec_i}: clip '{sh.get('clip')}' is not in the footage log (run footage first)")
        if "shot" in sh:
            src = next(x for x in clip["shots"] if x["id"] == sh["shot"])
            base, avail_end, peak = src["start"], src["end"], src["peak"]
        else:
            base, avail_end, peak = 0.0, clip["duration"], None
        is_drop = drop is not None and abs(a - drop) < 0.03
        before_drop = drop is not None and abs(b - drop) < 0.03 or (stop and abs(b - stop["at"]) < 0.03)
        sp = sh.get("speed")
        if "sync" in sh:  # one take, in sync with the voice: no ramps, the clip's time is the edit's time + the offset
            sp = None
        elif sp is None and ramps and st.get("ramp_on_drop") and lead == "music":
            if is_drop:
                sp = "ramp-out"
            elif before_drop and dur >= beat * 0.9:
                sp = "ramp-in"
        curve = speed_curve(sp)
        need = consumed(curve, dur)
        if "sync" in sh:
            src_in = float(sh["sync"]) + a
        elif "in" in sh:
            src_in = base + float(sh["in"])
        elif peak is not None and (sp or energy_at(grid, a) == "high"):
            src_in = max(base, min(avail_end - need, peak - need * (0.5 if sp in ("ramp", "ramp-out") else 0.35)))
        else:
            src_in = base + max(0.0, (avail_end - base - need) / 2)
        avail = avail_end - src_in
        if need > avail + 1e-3:
            k = avail / need
            if k >= 0.5:
                curve = [[u, s_ * k] for u, s_ in curve]
                notes.append(f"shot {len(shots)}: clip too short, slowed to {k:.2f}×")
            else:
                notes.append(f"shot {len(shots)}: clip too short ({avail:.2f} s for {need:.2f} s), the last frame holds")
        is_db = on(downbeats, a)
        rec.update({
            "kind": "clip", "clip": sh["clip"], "path": clip["path"], "src_in": round(src_in, 4), "src_fps": clip["fps"],
            "src_end": round(avail_end, 4), "speed": curve, "zoom": zoom_for(st, sh, len(shots), prev_clip, jump_state, is_db),
            "x": sh.get("x", 0.5), "y": sh.get("y", 0.5), "flip": sh.get("flip", False),
            "audio": sh.get("audio", "mute"), "audio_gain": sh.get("audio_gain", 0.0),
            "frame": sh.get("frame", "fill"), "label": sh.get("label"),
        })
        if st.get("zoom") == "bounce" and lead == "music":
            rec["pulses"] = [round(x - a, 4) for x in grid["beats"] if a - 1e-3 <= x < b - 0.05]
        prev_clip = sh["clip"]
        return rec

    for (a, b, why) in windows:
        if why == "stop":
            shots.append({"i": len(shots), "start": a, "end": b, "kind": "black" if st["cuts"]["stop"] == "black" else "card",
                          "color": "#000000" if st["cuts"]["stop"] == "black" else st["accent"], "why": "the stop before the drop"})
            continue
        sh = shots_in[si]
        si += 1
        if sh.get("kind") == "scene":  # filled in below, once every time in it can be resolved
            shots.append({"i": len(shots), "start": a, "end": b, "why": why, "spec": si, "kind": "scene"})
            continue
        if sh.get("kind") == "table":  # a tabletop set, filled in with the scenes
            shots.append({"i": len(shots), "start": a, "end": b, "why": why, "spec": si, "kind": "table"})
            continue
        if sh.get("kind") in ("black", "card", "color"):
            shots.append({"i": len(shots), "start": a, "end": b, "why": why, "spec": si, "kind": sh["kind"],
                          "color": sh.get("color", "#000000" if sh["kind"] == "black" else st["accent"])})
            continue
        if sh.get("burst"):
            # a burst: the window split into shots of a few frames each, cycling through the listed clips
            refs = sh["burst"]
            sub = sh.get("frames", st.get("burst_frames", 3)) / fps
            n = max(1, int(round((b - a) / sub)))
            for j in range(n):
                sa, sb = round(a + j * sub, 4), (round(a + (j + 1) * sub, 4) if j < n - 1 else b)
                ref = {**{k: v for k, v in sh.items() if k not in ("burst", "frames", "beats")}, **refs[j % len(refs)]}
                rec = clip_shot(ref, sa, sb, f"burst {j + 1}/{n}", si, ramps=False)
                rec["burst"] = True
                shots.append(rec)
            continue
        shots.append(clip_shot(sh, a, b, why, si))

    # ---- 3. transitions and fx
    trans, fx, sfx = [], [], []
    prev_sec = None
    db_count = 0
    for k, s in enumerate(shots):
        sec = section_index(grid, s["start"] + 0.01) if lead == "music" else None
        if k == 0:
            prev_sec = sec
            continue
        t = s["start"]
        sh_spec = shots_in[s["spec"] - 1] if s.get("spec") else {}
        kind, why = st["cuts"]["default"], "default"
        if drop is not None and abs(t - drop) < 0.03:
            kind, why = st["cuts"]["drop"], "the drop"
        elif s.get("kind") in ("black", "card") and s.get("why", "").startswith("the stop"):
            kind, why = st["cuts"]["stop"], "the stop"
        elif lead == "music" and sec != prev_sec:
            kind, why = st["cuts"]["section"], "new section"
        elif on(downbeats, t):
            db_count += 1
            if db_count % 2 == 0:
                kind, why = st["cuts"]["downbeat"], "downbeat"
        if sh_spec.get("cut"):
            kind, why = sh_spec["cut"], "set in the spec"
        if s.get("burst"):
            kind, why = "cut", "burst"
        prev_sec = sec
        if kind in ("cut", "black", "card"):
            trans.append({"at": t, "kind": "cut", "why": why})
        else:
            d = {"whip": 0.16, "zoom": 0.2, "flash": 0.22, "glitch": 0.12, "dissolve": 0.4, "swing": 0.27, "sheet": 0.5, "iris": 0.5,
                 "peel": 0.5}.get(kind, 0.15)
            trans.append({"at": t, "kind": kind, "dur": d, "dir": -1 if k % 2 else 1, "why": why})
        key = st["sfx"].get("burst") if why == "burst" else st["sfx"].get(kind)
        if why == "the stop":
            key = None  # the swell into the drop is placed with the drop's sounds below
        if kind == "flash" and why == "the drop":
            key = None  # the drop's own sounds below
        if key and key != "silence" and not (sh_spec.get("cut_sfx") is False):
            for k_ in [key] if isinstance(key, str) else key:
                sfx.append({"key": k_, "t": t, "align": SFX_ALIGN.get(k_, "onset"), "gain": SFX_GAIN.get(k_, -10), "why": f"{kind} ({why})"})
    if drop is not None and drop < total:
        for key in st["sfx"].get("drop", []):
            sfx.append({"key": key, "t": drop, "align": "onset", "gain": SFX_GAIN.get(key, -8), "why": "the drop"})
        if st.get("shake_on_drop"):
            fx.append({"kind": "shake", "at": drop, "dur": 0.5, "amp": 0.022, "why": "the drop"})
        if st["cuts"].get("drop") == "flash":
            fx.append({"kind": "flash", "at": drop, "dur": 0.22, "why": "the drop"})
        if stop and st["sfx"].get("black") and st["cuts"].get("stop") in ("black", "card") \
                and st["sfx"]["black"] not in st["sfx"].get("drop", []):  # the same boom twice would just be louder
            sfx.append({"key": st["sfx"]["black"], "t": drop, "align": "end", "gain": SFX_GAIN.get(st["sfx"]["black"], -9), "why": "into the drop"})
        # a recorded song has no riser of its own where the edit wants one
        b0 = next((s["start"] for s in grid["sections"] if s["end"] >= drop - 0.05 and s["energy"] == "mid"), None)
        if b0 is not None and st["sfx"].get("build"):
            sfx.append({"key": st["sfx"]["build"], "t": (stop["at"] if stop else drop), "align": "end",
                        "gain": SFX_GAIN.get(st["sfx"]["build"], -11), "why": "riser over the build"})
    for t in trans:
        if t["kind"] == "flash" and t["why"] != "the drop":
            fx.append({"kind": "flash", "at": t["at"], "dur": t["dur"], "why": t["why"]})
        if t["kind"] == "glitch":
            fx.append({"kind": "rgb", "at": t["at"] - 0.03, "dur": t["dur"], "why": t["why"]})
    for s in shots:
        for f in (shots_in[s["spec"] - 1].get("fx", []) if s.get("spec") else []):
            fx.append({"kind": f, "at": s["start"], "dur": min(0.5, s["end"] - s["start"]), "amp": 0.02, "why": "set in the spec"})
        sp_ = shots_in[s["spec"] - 1] if s.get("spec") and not s.get("burst") else {}
        if sp_.get("pops") and s["kind"] == "clip":
            # one object lit up white per beat inside the shot (the first beat after the cut is left alone)
            pc = sp_["pops"] if isinstance(sp_["pops"], dict) else {"target": sp_["pops"]}
            step = float(pc.get("every", 1)) * beat
            ts = [x for x in (grid["beats"] if pc.get("every", 1) >= 1 else half_grid(grid)) if s["start"] + 0.6 * beat < x < s["end"] - 0.05]
            ts = [x for k_, x in enumerate(ts) if k_ % max(1, int(round(step / beat))) == 0][int(pc.get("skip", 0)):][: pc.get("count", 99)]
            for k_, x in enumerate(ts):
                fx.append({"kind": "pop", "at": round(x, 4), "dur": round(pc.get("frames", st.get("pop_frames", 3)) / fps, 4),
                           "target": pc.get("target", "building"), "index": k_ if pc.get("pick", "each") == "each" else None,
                           "color": pc.get("color", "#FFFFFF"), "shot": s["i"], "why": f"pop {k_ + 1}/{len(ts)}"})
                if st["sfx"].get("pop"):
                    sfx.append({"key": st["sfx"]["pop"], "t": round(x, 4), "align": "onset", "gain": SFX_GAIN.get(st["sfx"]["pop"], -12),
                                "why": "white pop"})
            if not ts:
                notes.append(f"shot {s['i']}: no beat inside it for the pops")
        if sp_.get("silhouette") and s["kind"] == "clip":
            d_ = float(sp_["silhouette"]) if not isinstance(sp_["silhouette"], bool) else st.get("silhouette_s", 0.33)
            d_ = min(d_, (s["end"] - s["start"]) * 0.6)
            nxt = shots[s["i"] + 1] if s["i"] + 1 < len(shots) else None
            if nxt and nxt["kind"] == "clip":
                fx.append({"kind": "silhouette", "at": round(s["end"] - d_, 4), "dur": round(d_, 4), "target": sp_.get("silhouette_of", "person"),
                           "color": "#FFFFFF", "why": f"the next shot's {sp_.get('silhouette_of', 'person')}, white"})
                if st["sfx"].get("silhouette"):
                    sfx.append({"key": st["sfx"]["silhouette"], "t": round(s["end"] - d_, 4), "align": "onset",
                                "gain": SFX_GAIN.get(st["sfx"]["silhouette"], -10), "why": "silhouette"})
            else:
                notes.append(f"shot {s['i']}: a silhouette needs a clip after it")
        if sp_.get("tint"):
            cols = sp_["tint"] if isinstance(sp_["tint"], list) else [sp_["tint"]]
            step = float(sp_.get("tint_every", 0.5)) * beat
            ta = s["start"]
            for k_, col in enumerate(cols):
                tb = s["end"] if k_ == len(cols) - 1 else min(s["end"], snap(ta + step, grid_pts) if snap(ta + step, grid_pts) > ta + 0.05 else ta + step)
                if tb <= ta + 1e-3:
                    break
                fx.append({"kind": "tint", "at": round(ta, 4), "dur": round(tb - ta, 4), "color": col, "why": "colour flip"})
                ta = tb
        if s.get("speed") and min(p[1] for p in s["speed"]) < 0.5 and st["sfx"].get("ramp"):
            u = next(p[0] for p in s["speed"] if p[1] < 0.5)
            sfx.append({"key": st["sfx"]["ramp"], "t": s["start"] + u * (s["end"] - s["start"]), "align": "end",
                        "gain": SFX_GAIN.get(st["sfx"]["ramp"], -11), "why": "into the slow motion"})

    # ---- 4. words on screen
    text = []
    tdef = st["text"]

    def said(phrase: str) -> tuple[float, float] | None:
        """(start of the phrase's first word, end of its last word) in the voiceover."""
        i = find_phrase(words, phrase, 0)
        if i is None:
            notes.append(f"cue phrase not found in the voiceover: “{phrase}”")
            return None
        n = len([t for t in phrase.split() if norm(t)])
        return words[i]["s"], words[min(len(words) - 1, i + n - 1)]["e"]

    def at_of(x, shot_i=None) -> float:
        if isinstance(x, (int, float)):
            return float(x)
        if isinstance(x, str) and x.startswith("say:"):
            m_ = re.fullmatch(r"(.*?)([+-][0-9.]+)?", x[4:])  # "say:Amsterdam-0.3": a little before the word
            se = said(m_[1])
            return max(0.0, se[0] + float(m_[2] or 0)) if se else 0.0
        if x == "drop":
            return float(drop or 0)
        if isinstance(x, str) and x.startswith("beat:"):
            return float(grid["beats"][int(x[5:])])
        if isinstance(x, str) and x.startswith("shot:"):
            return shots[int(x[5:])]["start"]
        return 0.0

    def source_of(c: dict) -> dict:
        """A layer's picture: a clip of the footage log ("clip", "in") or an image of the project ("image") → its path."""
        out = {k: v for k, v in c.items() if k not in ("clip", "image")}
        if c.get("clip"):
            if c["clip"] not in fl:
                sys.exit(f"scene: clip '{c['clip']}' is not in the footage log (run footage first)")
            out["path"] = fl[c["clip"]]["path"]
            if c.get("shot") is not None:  # a shot of the log: from just after its start
                one = next((x for x in fl[c["clip"]]["shots"] if x["id"] == c["shot"]), None)
                if one is None:
                    sys.exit(f"scene: clip '{c['clip']}' has no shot {c['shot']} in the footage log")
                out["in"] = c["in"] = round(one["start"] + min(0.3, (one["end"] - one["start"]) * 0.2) + float(c.get("in") or 0), 3)
                out.pop("shot")
            if not 0 <= float(c.get("in", 0)) <= fl[c["clip"]]["duration"]:
                notes.append(f"scene: {c['clip']} has no second {c['in']} (it lasts {fl[c['clip']]['duration']:.1f} s)")
        elif c.get("image"):
            f = next((q for q in (proj / c["image"], proj / "footage" / c["image"], proj / "build" / c["image"]) if q.exists()), None)
            if f is None:
                sys.exit(f"scene: no picture {c['image']} in projects/{slug}, its footage/ or its build/")
            out["path"] = str(f.resolve())
        return out

    def scene(s: dict, sh: dict):
        """A collage scene (tools/collage.py): its times in seconds from its start, and a sound for every move."""
        a, dur = s["start"], s["end"] - s["start"]

        def rel(x, dflt: float = 0.0) -> float:
            if x is None:
                return dflt
            if isinstance(x, (int, float)):
                return float(x)
            if re.fullmatch(r"b-?[0-9.]+", x):  # beats after the scene's start, on the music's grid
                return round(snap(a + float(x[1:]) * beat, grid_pts) - a if lead == "music" and float(x[1:]) * 2 % 1 == 0 else float(x[1:]) * beat, 4)
            if x.startswith("end"):
                return dur + float(x[3:] or 0)
            return round(at_of(x) - a, 4)

        def every(c: dict, n: int, dflt: float, at: float) -> list[float]:
            """When each word of a layer lands, from the scene's start."""
            if c.get("times"):
                return [rel(x) for x in c["times"]]
            if isinstance(c.get("at"), str) and c["at"].startswith("say:") and words and not c.get("every"):
                i = find_phrase(words, c["at"][4:], 0)
                if i is not None and i + n <= len(words):
                    return [round(words[i + j]["s"] - a, 4) for j in range(n)]
            e_ = c.get("every")
            step = float(e_[1:]) * beat if isinstance(e_, str) else float(e_ or dflt)
            return [round(at + j * step, 4) for j in range(n)]

        def sound(c: dict, key_name: str | None, t_: float, why: str):
            if c.get("sfx") is False or not -0.6 <= t_ <= dur + 0.05:
                return
            t_ = max(t_, 0.03)  # something already arriving when the scene cuts in is heard at the cut
            snd(key_name, a + t_, why) if not c.get("sfx") else snd_keys(c["sfx"], a + t_, why)

        bg = sh.get("bg", "paper")
        s["bg"] = source_of(dict(bg)) if isinstance(bg, dict) else bg
        s["camera"] = dict(sh.get("camera") or {})
        for j in s["camera"].get("jump") or []:
            j["at"] = rel(j["at"])
            sound(j, "jump", j["at"] + 0.06, "the camera pushes in")
        if sh.get("turn"):
            tn = sh["turn"] if isinstance(sh["turn"], dict) else {"at": sh["turn"]}
            s["turn"] = {**tn, "at": rel(tn["at"])}
            s["turn"].setdefault("color", st["accent"])
            sound(tn, "turn", s["turn"]["at"], "the world goes black and white")
        negs = sh.get("neg")
        s["neg"] = [rel(x) for x in (negs if isinstance(negs, list) else [negs] if negs is not None else [])]
        for x in s["neg"]:
            sound({}, "neg", x, "negative frames")
        if sh.get("print") is not None:
            s["print"] = sh["print"]
        out = []
        for c in sh.get("layers", []):
            kind = c["kind"]
            r = source_of(dict(c))
            # the first thing of a scene is already on its way in when the camera swings there, so no stage is seen empty
            r["at"] = at = rel(c.get("at"), -0.25 if not out and s["camera"].get("enter", "swing") == "swing" else 0.0)
            if "until" in c:
                r["until"] = rel(c["until"])
            r.pop("sfx", None)
            n = len(re.sub(r"[|]", " ", str(c.get("words", ""))).split())
            if kind in ("cutout", "photo"):
                how = c.get("enter", {"cutout": "bottom", "photo": "right"}[kind] if not c.get("aligned") else "none")
                if how in ("left", "right", "top", "bottom"):
                    sound(c, "slide" if kind == "photo" else "cutout", at + 0.1, f"a {kind} slides in")
                    if c.get("tape") and c.get("sfx") is None:
                        sound({}, "tape", at + 0.34, "the tape holds it")
                elif how in ("pop", "slam"):
                    sound(c, how, at + (0.16 if how == "slam" else 0.04), f"a {kind} lands")
                if c.get("swap"):
                    r["swap"] = [{**source_of(dict(w)), "at": rel(w["at"])} for w in c["swap"]]
                    for w, w0 in zip(r["swap"], c["swap"]):
                        w.pop("sfx", None)
                        sound(w0, "hit", w["at"], "the picture changes under a hit")
                if c.get("rings"):
                    sound({}, "rings", at + 0.15, "the rings spread")
            elif kind == "title":
                how = c.get("reveal", "words")
                if how == "words":
                    ts_ = every(c, n, 0.16, at)
                    r["at"] = at = ts_[0]
                    r["times"] = [round(x - at, 4) for x in ts_]
                    if c.get("sfx") is not False:
                        for x in ts_:
                            sound(c, "word", x, "a word lands")
                elif how == "letters":
                    sound(c, "letters", at, "the letters fall into place")
                elif how == "type":
                    sound(c, "type", at, "the line is typed")
            elif kind in ("scatter", "flip"):
                r["times"] = every(c, n, 0.3, at)
                for j, x in enumerate(r["times"]):
                    key_ = c["words"].split()[j].startswith("*")
                    sound(c, "flip" if kind == "flip" else "word_key" if key_ else "float", x, "a word arrives")
            elif kind == "mark":
                sound(c, "mark", at, "the marker draws")
            elif kind == "tag":
                sound(c, "tag", at, "a label pops on")
            elif kind == "calendar":
                r["tear"] = rel(c.get("tear"), 0.15)
                if c.get("from"):
                    sound(c, "tear", at + r["tear"], "the page is torn off")
            elif kind == "news":
                r["mark_at"] = round(rel(c["mark_at"]) - at, 4) if "mark_at" in c else 0.7  # given on the scene's clock, kept on the page's
                if c.get("enter", "top") != "none":
                    sound(c, "paper", at + 0.12, "the newspaper lands")
                if c.get("mark"):
                    sound({}, "marker", at + r["mark_at"], "the marker runs over the headline")
            elif kind == "count":
                sound(c, "count", at, "the number runs up")
                sound({}, "count_end", at + float(c.get("dur", 1.1)) * 0.75, "the number lands")
            elif kind == "bars":
                sound(c, "bars", at, "the bars grow")
            elif kind == "pin":
                sound(c, "tag", at, "a place is marked")
            elif kind == "map":
                sound(c, "travel", at + float(c.get("wait", 0.35)) + 0.2, "off along the route")
            elif kind == "tv":
                sound(c, "tv", at + float(c.get("on", 0.25)), "the set comes on")
                if c.get("times"):
                    r["times"] = [rel(x) for x in c["times"]]
            else:
                sys.exit(f"scene: no layer kind “{kind}”")
            out.append(r)
        s["layers"] = out

    def table_set(s: dict, sh: dict):
        """A tabletop set (tools/tabletop.py): every time in it in seconds from the shot's start, its pictures found, and a
        recorded sound for everything that moves."""
        a, dur = s["start"], round(s["end"] - s["start"], 4)
        when = {"at", "flip", "sweep", "fall", "off", "until", "turn", "hop", "string", "light_at", "show"}
        sets = ("cards", "dominoes", "letters", "sheet", "board", "counter", "chips")
        if sh.get("set") not in sets:
            sys.exit(f"table: no set “{sh.get('set')}” ({', '.join(sets)})")

        def rel(x) -> float:
            if isinstance(x, str) and re.fullmatch(r"b-?[0-9.]+", x):
                return round(float(x[1:]) * beat, 4)
            if isinstance(x, str) and x.startswith("end"):
                return round(dur + float(x[3:] or 0), 4)
            return round(at_of(x) - a, 4) if isinstance(x, str) else round(float(x), 4)

        def walk(v, name=""):
            if isinstance(v, dict):
                return {k_: walk(x, k_) for k_, x in v.items()}
            if isinstance(v, list):
                return [walk(x, name) for x in v]
            if name in when and v is not None and not isinstance(v, bool):
                return rel(v)
            if name in ("image", "foil", "emblem") and v:
                return source_of({"image": v})["path"]
            return v
        sc = walk({k_: v for k_, v in sh.items() if k_ not in ("kind", "say", "cut", "cut_sfx", "captions", "caption_y", "caption_color", "sfx", "fx", "beats", "text", "shown")})
        sc["dur"] = dur
        s["scene"] = sc
        turns: dict[str, int] = {}

        def hit(name: str, t_: float, why: str):
            """The style's sound for the move; of a few recordings, another one each time."""
            if sh.get("sfx") is False or not -0.3 <= t_ <= dur:
                return
            keys = st["sfx"].get(name)
            if isinstance(keys, list) and keys and isinstance(keys[0], list):
                turns[name] = turns.get(name, -1) + 1
                keys = keys[turns[name] % len(keys)]
            if keys:
                snd_keys(keys, a + max(t_, 0.02), why)
        if sc["set"] == "cards":
            for c in sc["cards"]:
                if c.get("at", -9) >= -0.2:
                    hit("deal", c["at"] + 0.02, "a card is dealt")
                if c.get("flip") is not None:
                    hit("lift", c["flip"], "a card is picked up")
                    hit("flip", c["flip"] + 0.30, "the card lands face up")
            gone = [c["sweep"] for c in sc["cards"] if c.get("sweep") is not None]
            if gone:
                hit("sweep", min(gone) + 0.1, "the cards are swept away")
        elif sc["set"] == "dominoes":
            for c in sc["pieces"]:
                if c.get("fall") is not None:
                    hit("topple", c["fall"] + float(c.get("dur", 0.62)) - 0.02, "a domino lands")
            if sc["pieces"][-1].get("light_at") is not None:
                hit("lit", sc["pieces"][-1]["light_at"], "the light comes on")
        elif sc["set"] == "letters":
            for c in sc["words"]:
                hit("lit", c.get("at", 0.0), "the word lights up")
                if c.get("turn") is not None:
                    hit("burn", c["turn"], "the word changes colour")
            if (sc.get("row") or {}).get("hop") is not None:
                for j in range(int(sc["row"].get("n", 7))):
                    hit("hop", sc["row"]["hop"] + 0.06 * j + 0.2, "a piece lands")
        elif sc["set"] == "sheet":
            for c in sc["lines"]:
                if c.get("at") is not None:
                    n_, stp = len(c["words"].replace(" ", "")), float(c.get("step", 0.045))
                    for j in range(0, n_, max(1, round(0.09 / stp))):  # a key every tenth of a second: the ear hears no more
                        hit("key", c["at"] + j * stp, "typing")
            for c in sc.get("stamps", []):
                hit("stamp", c["at"], "the stamp comes down")
            for c in sc.get("drops", []):
                hit("drop_falls", c["at"], "a drop lands")
        elif sc["set"] == "board":
            for c in [sc.get("center") or {}] + sc.get("photos", []):
                if c.get("at") is not None:
                    hit("pin", c["at"] + 0.12, "pinned to the board")
        elif sc["set"] == "counter":
            hit("roll", sc.get("at", 0.1), "the counter rolls")
            hit("roll_end", sc.get("at", 0.1) + 0.85 * float(sc.get("roll", 1.0)), "the counter stops")
        else:
            for c in sc["chips"]:
                hit("chip", c.get("at", -1), "a chip lands")

    def in_set(s: dict, sh: dict) -> set[str]:
        """The words that stand in a tabletop set as things: the captions leave them out."""
        sc, out_ = s["scene"], str(sh.get("shown", ""))
        for c in sc.get("cards", []) + sc.get("pieces", []) + sc.get("words", []) + sc.get("lines", []) + sc.get("stamps", []) + sc.get("chips", []) + [sc.get("center") or {}]:
            said = str(c.get("words", c.get("word", "")))
            out_ += " " + said.replace("|", "") + " " + said.replace("|", " ")
        return {norm(w_) for w_ in out_.split()}

    def snd_keys(keys, t_: float, why: str):
        for key in [keys] if isinstance(keys, str) else keys:
            sfx.append({"key": key, "t": round(t_, 4), "align": SFX_ALIGN.get(key, "onset"), "gain": SFX_GAIN.get(key, -12), "why": why})

    def snd(key_name: str, t_: float, why: str, align: str | None = None):
        """The style's sound for one move ("sfx" in styles.json): a key or a list of keys."""
        keys = st["sfx"].get(key_name)
        for key in ([keys] if isinstance(keys, str) else keys or []):
            sfx.append({"key": key, "t": round(t_, 4), "align": align or SFX_ALIGN.get(key, "onset"),
                        "gain": SFX_GAIN.get(key, -12), "why": why})

    for s in shots:
        if s["kind"] == "scene":
            scene(s, shots_in[s["spec"] - 1])
        elif s["kind"] == "table":
            table_set(s, shots_in[s["spec"] - 1])
    for tr in trans:  # a page or a circle covers a scene that stays where it is; only the swing throws it out
        prv = next((s for s in shots if abs(s["end"] - tr["at"]) < 1e-3), None)
        nxt = next((s for s in shots if abs(s["start"] - tr["at"]) < 1e-3), None)
        if tr["kind"] != "swing" and prv and prv["kind"] == "scene":
            prv["camera"].setdefault("exit", "none")
        if nxt and nxt["kind"] == "scene" and tr["kind"] in ("sheet", "iris", "peel", "flash", "zoom", "dissolve"):
            nxt["camera"].setdefault("enter", "zoom" if tr["kind"] == "flash" else "none")
    if shots and shots[-1]["kind"] == "scene":
        shots[-1]["camera"].setdefault("exit", "none")

    def add_words(words_str: str, a: float, b: float, kind: str, accent, per: str, why: str, y=None, size=None, font=None, color=None):
        ws = words_str.split()
        if kind == "slam" and per == "beat" and len(ws) > 1:
            n = len(ws)
            for j, w in enumerate(ws):
                ta = a + (b - a) * j / n
                tb = a + (b - a) * (j + 1) / n
                text.append({"start": round(ta, 4), "end": round(tb, 4), "words": w, "kind": kind, "accent": accent, "why": why, "y": y, "size": size,
                             **({"font": font} if font else {}), **({"color": color} if color else {})})
                if st["sfx"].get("slam"):
                    sfx.append({"key": st["sfx"]["slam"], "t": ta, "align": "peak", "gain": SFX_GAIN.get(st["sfx"]["slam"], -16), "why": "slammed word"})
        else:
            text.append({"start": round(a, 4), "end": round(b, 4), "words": words_str, "kind": kind, "accent": accent, "why": why, "y": y, "size": size,
                         **({"font": font} if font else {}), **({"color": color} if color else {})})
            if kind == "sticker" and st["sfx"].get("sticker"):
                sfx.append({"key": st["sfx"]["sticker"], "t": a, "align": "onset", "gain": SFX_GAIN.get(st["sfx"]["sticker"], -12), "why": "sticker"})

    for s in shots:
        sp_ = shots_in[s["spec"] - 1] if s.get("spec") else {}
        if sp_.get("text"):
            add_words(sp_["text"], s["start"], s["end"], sp_.get("text_kind", tdef["kind"]), sp_.get("accent", []), "beat", "shot text",
                      sp_.get("text_y"), sp_.get("text_size"))
    def device_text(c: dict, a: float, b: float, kind: str):
        """The daylife kinds: a place title (behind the foreground, letters flashing) and a lyric line (word by word)."""
        rec = {"start": round(a, 4), "end": round(b, 4), "words": c["words"], "kind": kind, "accent": c.get("accent", []), "why": "text cue",
               "y": c.get("y"), "size": c.get("size"), "x": c.get("x"), "on": c.get("on"), "behind": c.get("behind")}
        if kind == "place":
            rec["over"] = c.get("over", "")
            land = a + 0.2  # the drop-in lands after 0.2 s (text.place_drop)
            for key in st["sfx"].get("title", []):
                sfx.append({"key": key, "t": round(land, 4), "align": SFX_ALIGN.get(key, "onset"), "gain": SFX_GAIN.get(key, -10),
                            "why": "the title lands"})
            if c.get("flash") is not None:
                rec["flash_at"] = round(at_of(c["flash"]), 4)
                rec["letter_frames"] = c.get("letter_frames", 2)
                if st["sfx"].get("letters"):
                    sfx.append({"key": st["sfx"]["letters"], "t": rec["flash_at"], "align": "onset",
                                "gain": SFX_GAIN.get(st["sfx"]["letters"], -12), "why": "the letters flash"})
        else:
            n = len(c["words"].split())
            times = None
            if isinstance(c.get("at"), str) and c["at"].startswith("say:") and words:
                i = find_phrase(words, c["at"][4:], 0)
                if i is not None and i + n <= len(words):
                    times = [words[i + j]["s"] for j in range(n)]
            if times is None:
                step = beat * (0.5 if c.get("per") == "half" else float(c.get("every", 1)))
                times = [a + j * step for j in range(n)]
                times = [snap(x, grid_pts) if j else x for j, x in enumerate(times)]
            rec["times"] = [round(x, 4) for x in times]
            # the words stay until the cut after the last one clears them
            last = next((sh_ for sh_ in shots if sh_["start"] - 1e-3 <= times[-1] < sh_["end"] - 1e-3), None)
            rec["end"] = round(last["end"] if last and not c.get("dur") and "beats" not in c else max(b, times[-1] + 0.5), 4)
        text.append(rec)

    ROOM = ("room", "swap", "ring", "card")
    rs = st.get("room") or {}

    def room_text(c: dict, a: float, b: float, kind: str, explicit_end: bool):
        """The room style's words and cards (tools/room.py): every word on its syllable, every move with its sound."""
        rec = {k: v for k, v in c.items() if k not in ("at", "until", "dur", "beats", "every", "kind", "sfx")}
        rec.update({"kind": kind, "words": c.get("words", ""), "why": "text cue", "start": round(a, 4), "end": round(b, 4)})
        what = c.get("card", "card") if kind == "card" else kind
        if "behind" not in c and (rs.get("behind") or {}).get(what):
            rec["behind"] = rs["behind"][what]
        plain = [w for w in re.sub(r"[*|]", " ", rec["words"]).split()]
        if kind != "card" and plain:
            times = [float(x) for x in c["times"]] if c.get("times") else None  # by hand, when the ear misses words
            at = c.get("at")
            if times is None and isinstance(at, str) and (at == "say" or at.startswith("say:")) and words:
                i = find_phrase(words, " ".join(plain) if at == "say" else at[4:], 0)
                if i is not None:
                    times = [words[min(i + j, len(words) - 1)]["s"] for j in range(len(plain))]
                else:
                    notes.append(f"{kind} cue: “{' '.join(plain)}” not found in the voice")
            if times is None:
                times = [a + j * float(c.get("every", 0.14)) for j in range(len(plain))]
            rec["times"] = [round(x, 4) for x in times]
            rec["start"] = round(times[0], 4)
            if not explicit_end:
                rec["end"] = None  # set below: until the next line of the same kind or the cut, held at most max_hold
            rec["last"] = round(times[-1], 4)
        if kind == "room":
            toks = rec["words"].replace("|", " ").split()
            bi = next((j for j, w in enumerate(toks) if w.startswith("**")), None)
            if bi is not None:
                land = rec["times"][bi] + 0.2  # the big word's flight (room.FLY)
                snd("room_fly", land, "the big word flies in", "peak")
                snd("room_land", land, "the big word lands")
        elif kind == "swap":
            for j, ta in enumerate(rec["times"]):
                snd("swap_key" if rec["words"].split()[j].startswith("**") else "swap", ta, "a word swaps in")
        elif kind == "ring":
            snd("ring", rec["times"][-1] + 0.15, "the ring starts to turn", "peak")
        else:
            snd(f"card_{what}" if st["sfx"].get(f"card_{what}") else "card", a, f"the {what} card pops in")
            if what == "search" and c.get("text"):
                snd("typing", a + float(c.get("type_at", 0.3)), "the search bar types")
            if what in ("progress", "capsule"):
                snd("done", a + 0.15 + float(c.get("fill", 1.2)), "it reaches 100%")
            if what == "chat":
                snd("reply", a + 0.2 + len(c.get("text", "Edit my raw clip.")) / float(c.get("cps", 30)) + 0.3, "the reply comes")
        text.append(rec)

    for c in spec.get("text", []):
        a = at_of(c.get("at", 0))
        if "beats" in c:
            b = a + c["beats"] * beat
        elif "until" in c:  # e.g. "shot:1": on screen until the next cut, at any tempo
            b = at_of(c["until"])
            if b <= a:
                b = a + 2.0
                notes.append(f"text cue at {a:.2f} s: “until” {c['until']} is not after it; held 2 s")
        elif "dur" in c:
            b = a + c["dur"]
        elif isinstance(c.get("at"), str) and c["at"].startswith("say:") and said(c["at"][4:]):
            b = said(c["at"][4:])[1] + 0.35  # on screen while it is said, and a beat after
        else:
            b = a + 1.0
        if c.get("kind", tdef["kind"]) in ("place", "lyric"):
            device_text(c, a, b, c.get("kind", tdef["kind"]))
            continue
        if c.get("kind", tdef["kind"]) in ROOM:
            room_text(c, a, b, c.get("kind", tdef["kind"]), any(k in c for k in ("until", "dur", "beats")))
            continue
        add_words(c["words"], a, b, c.get("kind", tdef["kind"]), c.get("accent", []), c.get("per", "beat"), "text cue", c.get("y"), c.get("size"),
                  c.get("font"), c.get("color"))
    if spec.get("captions") and words:
        cap = {**st["captions"], **(spec["captions"] if isinstance(spec["captions"], dict) else {})}
        groups, cur = [], []
        for w in words:
            cur.append(w)
            chars = sum(len(x["w"]) + 1 for x in cur)
            if len(cur) >= cap.get("max_words", 2) or chars >= cap.get("max_chars", 99) or re.search(r"[.!?,;:]$", w["w"]):
                groups.append(cur)
                cur = []
        if cur:
            groups.append(cur)
        acc = {norm(x) for x in spec.get("accent_words", [])}

        def shown(t_: float, g_: list) -> bool:
            """A collage scene that already shows these words (its title, headline or word cards), or asks for no captions."""
            s_ = next((x for x in shots if x["start"] <= t_ + 0.05 < x["end"]), None)
            if not s_ or s_["kind"] != "scene":
                return False
            if shots_in[s_["spec"] - 1].get("captions") is False:
                return True
            on = {norm(w_) for ly in s_["layers"] if ly["kind"] not in ("tag", "pin") for w_ in f"{ly.get('words', '')} {ly.get('caption', '')}".split()}
            return all(norm(x["w"]) in on for x in g_)

        def clear_of_scenes() -> None:
            """Captions keep out of a collage scene's own words and pictures: one free height per scene, the usual one if it is free."""
            for s_ in shots:
                mine = [x for x in text if x["why"] == "caption" and s_["start"] - 1e-3 <= x["start"] < s_["end"]]
                if s_["kind"] != "scene" or not mine:
                    continue
                boxes = [b_ for ly in s_["layers"] if (b_ := band(ly, W / H))]
                before = next((x for x in shots if x["kind"] == "scene" and abs(x["end"] - s_["start"]) < 1e-3), None)
                for ly in before["layers"] if before else []:  # the last scene is still there while this one arrives
                    b_, gap = band(ly, W / H), s_["start"] - before["start"]
                    if b_ and b_[3] > gap - 0.1:
                        boxes.append((b_[0], b_[1], -9.0, 0.45, b_[4]))

                def hit(y_: float) -> float:
                    return sum(k_ * max(0.0, min(b_, y_ + 0.045) - max(a_, y_ - 0.045))
                               * max(0.0, min(s_["start"] + off_, x["end"]) - max(s_["start"] + on_, x["start"])) for x in mine for a_, b_, on_, off_, k_ in boxes)

                usual = st["text"].get("y", 0.74)
                best = min([usual, 0.8, 0.68, 0.62, 0.14, 0.56, 0.5, 0.2], key=lambda y_: round(hit(y_), 4))
                for x in mine if best != usual else []:
                    x["y"] = best

        for j, g in enumerate(groups):
            if shown(g[0]["s"], g):
                continue
            a = g[0]["s"]
            b = groups[j + 1][0]["s"] if j + 1 < len(groups) else g[-1]["e"] + 0.3
            ws = " ".join(x["w"] for x in g).strip()
            if cap.get("kind") == "lyric":  # a line of the song, word by word; the accent words in script
                ws = " ".join(f"*{x['w'].strip('.,!?;:')}*" if norm(x["w"]) in acc else x["w"].strip(".,;:") for x in g)
                text.append({"start": round(a, 4), "end": round(min(b, g[-1]["e"] + 0.8), 4), "words": ws, "kind": "lyric",
                             "times": [round(x["s"], 4) for x in g], "accent": [], "why": "lyric caption"})
                continue
            if cap.get("kind") == "caption":
                ws = re.sub(r"[.,;:]+(\s|$)", r"\1", ws)
            text.append({"start": round(a, 4), "end": round(min(b, g[-1]["e"] + 0.6), 4), "words": ws, "kind": cap["kind"],
                         "accent": [x["w"] for x in g if norm(x["w"]) in acc], "why": "caption"})
        clear_of_scenes()
        if cap.get("kind") == "decode":  # the line grows as it is said; the words that stand on the table are left out
            text[:] = [x for x in text if x["why"] != "caption"]
            rows, cur, home, most = [], [], None, cap.get("max_words", 7)

            def flush():  # a long sentence is cut in even parts, so no word is left alone on a line
                k_ = max(1, math.ceil(len(cur) / most))
                for q in range(k_):
                    part = cur[len(cur) * q // k_: len(cur) * (q + 1) // k_]
                    if part:
                        rows.append((part, home))
                cur.clear()
            for w in words:
                s_ = next((x for x in shots if x["start"] - 0.08 <= w["s"] < x["end"] - 0.08), shots[-1])
                spec_ = shots_in[s_["spec"] - 1] if s_.get("spec") else {}
                out_ = spec_.get("captions") is False or s_["kind"] == "table" and norm(w["w"]) in in_set(s_, spec_)
                if cur and (out_ or s_ is not home):
                    flush()
                if out_:
                    continue
                cur.append(w)
                home = s_
                if re.search(r"[.!?;:]$", w["w"]):
                    flush()
            flush()
            for j, (g, s_) in enumerate(rows):
                next_ = next((w["s"] for w in words if w["s"] > g[-1]["s"] + 1e-3), 1e9)  # also a word that stands on the table: the line makes room for it
                b = min(next_, g[-1]["e"] + 0.9)
                b = s_["end"] if g[-1]["e"] - 0.05 < s_["end"] < b else b
                spec_ = shots_in[s_["spec"] - 1] if s_.get("spec") else {}
                text.append({"start": round(g[0]["s"], 4), "end": round(b, 4), "words": " ".join(re.sub(r"[.,;:]+$", "", x["w"]) for x in g), "kind": "decode",
                             "times": [round(x["s"], 4) for x in g], "accent": [], "why": "caption", "y": spec_.get("caption_y"), "color": spec_.get("caption_color")})
        elif cap.get("kind") == "spread":  # one word at a time, each in its own place along the line, as big as it matters
            text[:] = [x for x in text if x["why"] != "caption"]
            wide = float(cap.get("wide", 0.44))
            titles = [x["start"] for x in text if x["kind"] in ("tower", "invert", "title")]
            i0 = 0
            while i0 < len(words):
                n = next((k_ for k_ in range(i0, len(words)) if re.search(r"[.!?,;:]$", words[k_]["w"]) or k_ - i0 >= cap.get("max_words", 6) - 1), len(words) - 1) - i0 + 1
                for k_ in range(n):
                    w = words[i0 + k_]
                    nxt = words[i0 + k_ + 1]["s"] if i0 + k_ + 1 < len(words) else 1e9
                    big = norm(w["w"]) in acc
                    s_ = next((x for x in shots if x["start"] - 0.05 <= w["s"] < x["end"]), shots[-1])
                    if (shots_in[s_["spec"] - 1] if s_.get("spec") else {}).get("captions") is False:
                        continue
                    small = len(norm(w["w"])) <= 3
                    last = min([nxt, w["e"] + (0.7 if big or k_ == n - 1 else 0.3)] + [x for x in titles if x > w["s"]])
                    last = s_["end"] if w["e"] - 0.12 < s_["end"] < last else last  # a word leaves with its picture
                    text.append({"start": round(w["s"], 4), "end": round(last, 4), "words": re.sub(r"[.,;:]+$", "", w["w"]),
                                 "kind": "serif" if big else "caption", "accent": [], "why": "caption", "snap": True, "font": cap.get("serif", "instrument-serif") if big else None,
                                 "size": cap.get("big", 0.078) if big else cap.get("small", 0.026) if small else cap.get("mid", 0.036),
                                 "x": round(0.5 + (k_ / (n - 1) - 0.5) * (wide * 0.5 if big else wide), 3) if n > 1 else 0.5, "y": cap.get("y", 0.5)})
                i0 += n
    # room lines without an end hold until the next line of their kind starts (the channel's words never overlap)
    for kind in ROOM:
        rows = sorted([x for x in text if x["kind"] == kind and "last" in x], key=lambda x: x["start"])
        for j, x in enumerate(rows):
            if x.get("end") is None:
                nxt = rows[j + 1]["start"] - 0.03 if j + 1 < len(rows) else total
                lo, hi = x["last"] + float(rs.get("min_hold", 0.45)), x["last"] + float(rs.get("max_hold", 1.6))
                if x.get("behind"):  # cut out of the person: it may not outlive the shot, however short the read
                    cut = next((sh_["start"] for sh_ in shots if sh_["start"] > x["last"] + 1e-3), total)
                    x["end"] = round(min(cut, max(lo, min(nxt, hi, total))), 4)
                else:
                    cut = next((sh_["start"] for sh_ in shots if sh_["start"] >= lo), total)
                    x["end"] = round(max(lo, min(nxt, cut, hi, total)), 4)
            if kind in ("room", "swap"):
                snd("room_out", x["end"] - 0.17, "the line smears out", "peak")
    # effects set by time in the spec: {"kind": "mono" | "ghost" | "shake" | "flash", "at", "dur" | "until"}
    for f in spec.get("fx", []):
        a = at_of(f.get("at", 0))
        b = at_of(f["until"]) if "until" in f else a + float(f.get("dur", {"ghost": 0.12, "shake": 0.4, "flash": 0.2, "neg": 2 / fps}.get(f["kind"], 1.0)))
        rec = {k: v for k, v in f.items() if k not in ("at", "until")}
        rec.update({"at": round(a, 4), "dur": round(max(b - a, 1 / fps), 4), "why": f.get("why", "set in the spec")})
        rec.setdefault("amp", 0.02)
        fx.append(rec)
        if f["kind"] in ("ghost", "shake", "flash", "neg"):
            snd(f["kind"], a, f["kind"])
    # the room style opens on the person flashing white, twice: on frame one and as the first big word lands
    if st.get("open_ghost") and voice:
        first = next((x for x in sorted(text, key=lambda x: x["start"]) if x["kind"] == "room"), None)
        land = None
        if first:
            toks = first["words"].replace("|", " ").split()
            bi = next((j for j, w in enumerate(toks) if w.startswith("**")), 0)
            land = first["times"][min(bi, len(first["times"]) - 1)] + 0.2
        for at_ in [0.0] + ([land] if land is not None and land < 2.0 else []):
            fx.append({"kind": "ghost", "at": round(at_ + 1 / fps, 4), "dur": 0.13, "amp": 0.0, "why": "the open: the person flashes white"})
            snd("ghost", at_ + 1 / fps, "the white flash")
    if st.get("mono_bg") and not any(f["kind"] == "mono" for f in fx):
        fx.append({"kind": "mono", "at": 0.0, "dur": total, "amp": 0.0, "why": "the room in black and white, the person in colour"})
    # joy: sparkles on the downbeats of the drop
    if st.get("sparkles") and drop is not None:
        for d_ in downbeats:
            if drop - 1e-3 <= d_ < total and energy_at(grid, d_ + 0.01) == "high":
                fx.append({"kind": "sparkles", "at": d_, "dur": 0.6, "why": "downbeat in the drop"})
                if st["sfx"].get("sparkle"):
                    sfx.append({"key": st["sfx"]["sparkle"], "t": d_, "align": "onset", "gain": SFX_GAIN["sparkle_gem"], "why": "sparkle"})

    # sound cues placed by hand: {"at": seconds | "drop" | "beat:N" | "shot:N" | "say:<phrase>", "key", "align", "over", "offset"}
    for c in spec.get("sfx", []):
        sfx.append({"key": c["key"], "t": round(at_of(c["at"]) + float(c.get("offset", 0)), 4),
                    "align": c.get("align", SFX_ALIGN.get(c["key"], "onset")), "gain": SFX_GAIN.get(c["key"], -10),
                    "over": c.get("over", SFX_OVER.get(c["key"], -2)), "why": c.get("why", "set in the spec"),
                    "voice_safe": c.get("voice_safe", True)})
    for c in sfx:
        c.setdefault("over", SFX_OVER.get(c["key"], -2))

    duck = []
    if voice:
        # music sits under the voice: duck wherever words are spoken (merged across short gaps)
        for w in words:
            if duck and w["s"] - duck[-1][1] < 0.35:
                duck[-1][1] = w["e"]
            else:
                duck.append([w["s"], w["e"]])
    tl = {
        "slug": slug, "title": spec.get("title", slug), "style": st["name"], "lead": lead, "size": [W, H], "fps": fps,
        "duration": total, "bpm": grid["bpm"], "beat": beat, "drop": drop, "stop": stop,
        "beats": [b for b in grid["beats"] if b < total], "downbeats": [d for d in downbeats if d < total],
        "grade": spec.get("grade", st["grade"]), "accent": st["accent"], "palette": st.get("palette"), "grain": st["grain"],
        "vignette": st["vignette"], "letterbox": spec.get("letterbox", st["letterbox"]), "text_style": st["text"],
        "watermark": spec.get("watermark") if st.get("watermark") or spec.get("watermark") else None,
        "shots": shots, "transitions": trans, "fx": fx, "text": sorted(text, key=lambda x: x["start"]),
        "sfx": sorted(sfx, key=lambda x: x["t"]), "music": music, "voice": voice, "duck": duck,
        "music_under_voice_db": st.get("music_under_voice_db", -12), "end": spec.get("end"), "notes": notes,
        "sfx_under_voice_db": spec.get("sfx_under_voice_db", st.get("sfx_under_voice_db", 6.0)),
        "lyric": st.get("lyric"), "finish": spec.get("finish", st.get("finish")),
        "hush": [[round(at_of(x), 4), round(at_of(y), 4)] for x, y in (spec.get("music") or {}).get("hush", [])],
    }
    (proj / "build" / "timeline.json").write_text(json.dumps(tl, indent=1))
    sys.path.insert(0, str(TOOLS))
    import masks  # noqa: E402

    if masks.needs_masks(tl) and not os.environ.get("STUDIO_NO_MASKS"):
        n = masks.prepare(tl, proj / "build")
        if n:
            print(f"{n} masks computed (build/masks/)")
    return tl


def summary(tl: dict) -> str:
    L = [f"{tl['title']} · {tl['style']} · {tl['duration']:.1f} s · {tl['bpm']:.0f} BPM · drop {tl['drop']} · {len(tl['shots'])} shots, "
         f"a cut every {tl['duration'] / max(1, len(tl['shots'])):.2f} s · {len(tl['text'])} text cues · {len(tl['sfx'])} sound cues"]
    for s in tl["shots"]:
        tr = next((t for t in tl["transitions"] if abs(t["at"] - s["start"]) < 1e-3), None)
        src = f"{s.get('clip')}@{s['src_in']:.2f}" if s["kind"] == "clip" else s["kind"]
        sp = "" if s["kind"] != "clip" or all(abs(p[1] - 1) < 1e-6 for p in s["speed"]) else " speed " + "→".join(f"{p[1]:g}" for p in s["speed"])
        L.append(f"  #{s['i']:>2} {s['start']:6.2f}–{s['end']:6.2f}  {src:18s} {('[' + tr['kind'] + ']') if tr and tr['kind'] != 'cut' else '':9s} {s['why']}{sp}")
    for n in tl["notes"]:
        L.append(f"  ! {n}")
    return "\n".join(L)


if __name__ == "__main__":
    t = plan(sys.argv[1])
    print(summary(t))

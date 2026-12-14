#!/usr/bin/env python3
"""Listen to a reel (or any video or audio file): what the music is, where every sound effect lands, and how the
sound sits against the picture. This is how Claude "hears" an edit.

    python3 tools/listen.py <code | file.mp4 | file.wav> [--no-stems] [--out DIR] [--force] [--cuts timeline.json]

What it does:

  stems    splits the sound into vocals, drums, bass and other (Open-Unmix UMX-L, weights from Zenodo).
           Sound effects (whooshes, risers, hits) mostly land in "other" and "drums"; the voice lands in "vocals".
  music    BPM and beat grid, the key, the energy curve, sections (intro / build / drop / outro, by energy),
           the drop, stops (the music cut out before a hit), and what kind of music it is: genre and mood,
           scored zero-shot by CLAP (LAION) against a vocabulary of editing music (phonk, trailer, lofi, …)
  sfx      every strong transient and every swell, labelled zero-shot by CLAP against a vocabulary of editing
           sound effects (whoosh, impact, boom, riser, reverse swell, shutter, glitch, tape stop, …)
  picture  if it is a library reel with metrics, the picture changes, so each cut can be read against its sound

Writes into cache/listen/<code>/ (or --out):

  soundmap.png   one image to read: waveform, mel spectrogram, stem lanes, beat grid, sections, the drop,
                 labelled SFX and the picture cuts on one time axis (split into rows of 15 s)
  listen.md      the same as text: the music, then a timeline of every sound event with what it is and
                 whether a cut lands on it
  listen.json    everything, for scripts (tools/build_catalog.py and the studio read it)
  stems/*.wav    the four stems (local only)

Labels are zero-shot guesses with a confidence; trust a label above ~0.35 and treat the rest as "some sound".
Under a voiceover the separation leaks: consonants leave clicks in the music stems that CLAP calls "record scratch"
or "glitch". A hit where the vocals stem is 4 dB or more louder than the SFX layer is counted as that leak and left
out of the SFX (the report says how many). On a reel with a fast VO that can be most of the raw hits.
The threshold was set on a control: a studio render with one known effect (a boom) under a synthetic voice; at
8 dB a dozen consonant clicks still passed as "record scratch", at 4 dB the boom (2 dB under the voice) survives.
Even so, CLAP calls some musical notes of the bed "ding", "cash" or "pop": treat SFX counts as an upper bound and
read the labels as "a short sound" unless the soundmap agrees.

On your own edit (a studio render, or any file that is not a library reel), pass --cuts with the timeline so the
report can say which cuts have a sound and which sounds land on a cut:

    python3 tools/listen.py ../studio/render/<slug>/<slug>.mp4 --out ../studio/render/<slug>/listen \
        --cuts ../studio/projects/<slug>/build/timeline.json
Requirements: torch, torchaudio, transformers, openunmix, librosa, soundfile, matplotlib-free (draws with PIL).
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache"
SR = 44100
CLAP_SR = 48000
CLAP_MODEL = "laion/larger_clap_general"

# what an editor puts in: the vocabulary CLAP scores each sound event against
SFX_VOCAB = {
    "whoosh": "a fast whoosh transition sound effect",
    "swoosh": "a soft airy swoosh",
    "whip": "a sharp whip swish",
    "impact": "a heavy cinematic impact hit",
    "boom": "a deep low boom",
    "sub drop": "a sub bass drop",
    "riser": "a rising riser sound effect building tension",
    "reverse swell": "a reverse cymbal swell",
    "shutter": "a camera shutter click",
    "glitch": "a digital glitch stutter",
    "tape stop": "a tape stop slowing down",
    "record scratch": "a vinyl record scratch",
    "heartbeat": "a heartbeat thump",
    "tick": "a clock ticking",
    "typing": "keyboard typing",
    "click": "a mouse click",
    "pop": "a bubbly pop",
    "ding": "a bell ding notification",
    "glass": "glass shattering",
    "punch": "a punch hit",
    "gunshot": "a gunshot",
    "camera flash": "a camera flash charging and popping",
    "cash": "a cash register ka-ching",
    "footsteps": "footsteps",
    "door": "a door slam",
    "engine": "a car engine revving",
    "crowd": "a crowd cheering",
    "laugh": "people laughing",
    "wind": "wind blowing",
    "water": "water splashing",
    "speech": "a person talking",
    "kick drum": "a kick drum in music",
    "snare": "a snare drum hit in music",
    "bass note": "a bass note in music",
}
MUSIC_HITS = {"kick drum", "snare", "bass note", "speech"}  # part of the music or the voice, not an added effect
MUSIC_GENRES = {
    "phonk": "phonk music with cowbell and distorted 808 bass",
    "trap": "a trap beat with hi-hat rolls and 808",
    "drill": "uk drill beat",
    "hip hop": "boom bap hip hop beat",
    "lofi": "lofi hip hop with dusty drums",
    "edm": "edm festival drop",
    "house": "house music with four on the floor kick",
    "pop": "upbeat pop song with vocals",
    "rnb": "slow r&b song",
    "rock": "indie rock with guitars",
    "cinematic": "cinematic orchestral score",
    "trailer": "epic trailer music with big drums and braams",
    "piano": "emotional solo piano",
    "ambient": "ambient atmospheric pads",
    "synthwave": "80s synthwave",
    "acoustic": "acoustic guitar song",
    "slowed reverb": "a slowed and reverb song",
    "corporate": "corporate upbeat background music",
    "jazz": "jazz",
    "classical": "classical strings",
}
MUSIC_MOODS = {
    "energetic": "energetic hype music",
    "dark": "dark menacing music",
    "tense": "tense suspenseful music",
    "sad": "sad melancholic music",
    "nostalgic": "nostalgic warm music",
    "dreamy": "dreamy floating music",
    "triumphant": "triumphant uplifting music",
    "calm": "calm relaxing music",
    "playful": "playful quirky music",
    "romantic": "romantic tender music",
}

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


_MAGMA = np.array([[0, 0, 4], [28, 16, 68], [79, 18, 123], [129, 37, 129], [181, 54, 122], [229, 80, 100],
                   [251, 135, 97], [254, 194, 135], [252, 253, 191]], np.float32)


def magma(v: np.ndarray) -> np.ndarray:
    x = np.clip(v, 0, 1) * (len(_MAGMA) - 1)
    i = np.minimum(x.astype(int), len(_MAGMA) - 2)
    f = (x - i)[..., None]
    return (_MAGMA[i] * (1 - f) + _MAGMA[i + 1] * f).astype(np.uint8)


def font(px: int, bold: bool = False):
    try:
        return ImageFont.truetype(FONT_B if bold else FONT, px)
    except OSError:
        return ImageFont.load_default()


# ---------------------------------------------------------------- input

def resolve(target: str) -> tuple[Path, str, dict | None]:
    """(media file, name, library metrics or None) for a reel code or a path."""
    p = Path(target)
    if p.exists():
        return p.resolve(), p.stem, None
    for d in CACHE.iterdir() if CACHE.exists() else []:
        if d.is_dir():
            for ext in (".mp4", ".mov", ".webm", ".mkv"):
                f = d / f"{target}{ext}"
                if f.exists():
                    mp = CACHE / "metrics" / f"{target}.json"
                    return f, target, json.loads(mp.read_text()) if mp.exists() else None
    sys.exit(f"{target}: not a file and not a reel in cache/")


def load_audio(path: Path, sr: int = SR, mono: bool = False) -> np.ndarray:
    ch = 1 if mono else 2
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", str(ch), "-ar", str(sr), "-f", "f32le", "-"],
                         capture_output=True).stdout
    y = np.frombuffer(raw, np.float32)
    if not len(y):
        sys.exit(f"{path}: no audio track")
    return y if mono else y.reshape(-1, 2).T.copy()


# ---------------------------------------------------------------- stems

def stems(path: Path, out: Path, force: bool = False) -> dict[str, np.ndarray]:
    d = out / "stems"
    names = ["vocals", "drums", "bass", "other"]
    have = all((d / f"{n}.wav").exists() for n in names)
    # stems older than the media are a past render's: a re-render gets new stems
    fresh = have and min((d / f"{n}.wav").stat().st_mtime for n in names) >= Path(path).stat().st_mtime
    if not force and fresh:
        return {n: sf.read(d / f"{n}.wav", dtype="float32")[0].mean(1) for n in names}
    import torch
    from openunmix import predict

    d.mkdir(parents=True, exist_ok=True)
    y = load_audio(path)
    torch.set_num_threads(max(1, (torch.get_num_threads() or 2)))
    est = predict.separate(torch.from_numpy(y)[None], rate=SR, model_str_or_path="umxl", device="cpu", niter=1)
    res = {}
    for n in names:
        s = est[n][0].numpy().T  # (samples, 2)
        sf.write(d / f"{n}.wav", s, SR, subtype="PCM_16")
        res[n] = s.mean(1)
    return res


# ---------------------------------------------------------------- CLAP

_clap = None


def clap():
    global _clap
    if _clap is None:
        import torch
        from transformers import ClapModel, ClapProcessor

        m = ClapModel.from_pretrained(CLAP_MODEL)
        m.eval()
        pr = ClapProcessor.from_pretrained(CLAP_MODEL)
        _clap = (m, pr, torch)
    return _clap


def text_emb(prompts: list[str]) -> np.ndarray:
    m, pr, torch = clap()
    with torch.no_grad():
        t = pr(text=prompts, return_tensors="pt", padding=True)
        e = m.get_text_features(**t)
    e = e.numpy() if hasattr(e, "numpy") else e.pooler_output.numpy()
    return e / np.linalg.norm(e, axis=1, keepdims=True)


def audio_emb(clips: list[np.ndarray]) -> np.ndarray:
    m, pr, torch = clap()
    out = []
    for k in range(0, len(clips), 16):
        with torch.no_grad():
            a = pr(audios=clips[k:k + 16], sampling_rate=CLAP_SR, return_tensors="pt", padding=True) \
                if "audios" in pr.__call__.__code__.co_varnames else \
                pr(audio=clips[k:k + 16], sampling_rate=CLAP_SR, return_tensors="pt", padding=True)
            e = m.get_audio_features(**a)
        e = e.numpy() if hasattr(e, "numpy") else e.pooler_output.numpy()
        out.append(e)
    e = np.concatenate(out)
    return e / np.linalg.norm(e, axis=1, keepdims=True)


def rank(a: np.ndarray, t: np.ndarray, keys: list[str], k: int = 3, temp: float = 100.0) -> list[list[tuple[str, float]]]:
    logits = temp * a @ t.T
    p = np.exp(logits - logits.max(1, keepdims=True))
    p /= p.sum(1, keepdims=True)
    return [[(keys[j], round(float(row[j]), 2)) for j in np.argsort(-row)[:k]] for row in p]


# ---------------------------------------------------------------- music

KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
MAJ = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MIN = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def key_of(y: np.ndarray, sr: int) -> str:
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr).mean(1)
    best, name = -2.0, ""
    for i in range(12):
        for prof, q in ((MAJ, "major"), (MIN, "minor")):
            r = np.corrcoef(np.roll(prof, i), chroma)[0, 1]
            if r > best:
                best, name = r, f"{KEYS[i]} {q}"
    return name


def music(y: np.ndarray, sr: int, music_stem: np.ndarray | None) -> dict:
    dur = len(y) / sr
    src = music_stem if music_stem is not None else y
    tempo, beats = librosa.beat.beat_track(y=src, sr=sr, units="time")
    hop = 1024
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    db = librosa.amplitude_to_db(rms + 1e-9, ref=np.max(rms) + 1e-9)
    t = librosa.frames_to_time(np.arange(len(db)), sr=sr, hop_length=hop)
    # energy curve per second (dB below the loudest moment)
    per_s = [round(float(db[(t >= s) & (t < s + 1)].mean()), 1) for s in range(int(np.ceil(dur)))]
    # drop: the biggest half-second rise after the first second
    lag = int(0.5 * sr / hop)
    rise = np.zeros_like(db)
    rise[lag:] = db[lag:] - db[:-lag]
    rise[t < 1.0] = 0
    drop = round(float(t[int(np.argmax(rise))]), 2) if rise.max() > 6 else None
    # stops: the music falls 25 dB or more for at least 0.12 s, then comes back
    quiet = db < -25
    stops = []
    i = 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]:
                j += 1
            if (j - i) * hop / sr >= 0.12 and j < len(quiet) and t[i] > 0.3:
                stops.append({"at": round(float(t[i]), 2), "len": round(float((j - i) * hop / sr), 2)})
            i = j
        else:
            i += 1
    # sections by energy: smooth, then label each 2 s block relative to the song's own range
    sm = np.convolve(db, np.ones(int(2 * sr / hop)) / int(2 * sr / hop), mode="same")
    lo, hi = np.percentile(sm, 10), np.percentile(sm, 90)
    blocks = []
    for s in np.arange(0, dur, 2.0):
        e = sm[(t >= s) & (t < s + 2)].mean() if ((t >= s) & (t < s + 2)).any() else lo
        lvl = (e - lo) / max(hi - lo, 1e-6)
        blocks.append("high" if lvl > 0.66 else "mid" if lvl > 0.33 else "low")
    sections = []
    for k, b in enumerate(blocks):
        if sections and sections[-1]["energy"] == b:
            sections[-1]["end"] = round(min(dur, (k + 1) * 2.0), 2)
        else:
            sections.append({"start": round(k * 2.0, 2), "end": round(min(dur, (k + 1) * 2.0), 2), "energy": b})
    return {
        "bpm": round(float(np.atleast_1d(tempo)[0]), 1),
        "beats": [round(float(b), 3) for b in beats],
        "key": key_of(src, sr),
        "drop": drop,
        "stops": stops,
        "sections": sections,
        "energy_db_per_s": per_s,
    }


def describe_music(y: np.ndarray, sr: int) -> dict:
    """CLAP over 10 s windows: genre and mood, averaged over the song."""
    y48 = librosa.resample(y, orig_sr=sr, target_sr=CLAP_SR)
    win = 10 * CLAP_SR
    clips = [y48[k:k + win] for k in range(0, max(1, len(y48) - CLAP_SR * 3), win)] or [y48]
    a = audio_emb(clips)
    out = {}
    for name, vocab in (("genre", MUSIC_GENRES), ("mood", MUSIC_MOODS)):
        keys = list(vocab)
        t = text_emb(list(vocab.values()))
        logits = 100 * a @ t.T
        p = np.exp(logits - logits.max(1, keepdims=True))
        p = (p / p.sum(1, keepdims=True)).mean(0)
        out[name] = [(keys[j], round(float(p[j]), 2)) for j in np.argsort(-p)[:3]]
    return out


# ---------------------------------------------------------------- sound events

LEAK_DB = 4.0  # a hit in the SFX layer this much quieter than the voice at that moment is the voice leaking through


def sound_events(y: np.ndarray, sr: int, layer: np.ndarray, speech_words: list[dict], vocals: np.ndarray | None = None) -> list[dict]:
    """Strong transients (hits, whooshes landing) and swells (risers) in `layer` (the SFX-carrying stems), labelled.

    Separation is not clean: a voiceover's consonants leave clicks in the "other" and "drums" stems, and CLAP hears
    them as "record scratch" or "glitch". So a hit is marked `voice_leak` when the vocals stem is LEAK_DB louder than
    the SFX layer around it; the report leaves those out of the sound effects."""
    hop = 512
    env = librosa.onset.onset_strength(y=layer, sr=sr, hop_length=hop)
    on = librosa.onset.onset_detect(onset_envelope=env, sr=sr, hop_length=hop, units="frames", backtrack=False)
    strong = [f for f in on if env[f] > env.mean() + 1.6 * env.std()]
    times = librosa.frames_to_time(np.array(strong, int), sr=sr, hop_length=hop) if strong else np.zeros(0)
    ev = [{"at": round(float(x), 2), "kind": "hit"} for x in times]
    # swells: RMS of the layer climbs steadily for 0.8 s or more and peaks (a riser, a reverse swell)
    rms = librosa.feature.rms(y=layer, hop_length=hop)[0]
    db = librosa.amplitude_to_db(rms + 1e-9, ref=np.max(rms) + 1e-9)
    sm = np.convolve(db, np.ones(9) / 9, mode="same")
    d = np.diff(sm)
    k = 0
    while k < len(d):
        if d[k] > 0.15:
            j = k
            while j < len(d) and d[j] > 0.02:
                j += 1
            span = (j - k) * hop / sr
            if span >= 0.8 and sm[j] - sm[k] > 12:
                ev.append({"at": round(float(j * hop / sr), 2), "kind": "swell", "from": round(float(k * hop / sr), 2)})
            k = j + 1
        else:
            k += 1
    ev.sort(key=lambda e: e["at"])
    # drop near-duplicates
    out = []
    for e in ev:
        if out and e["at"] - out[-1]["at"] < 0.12 and e["kind"] == out[-1]["kind"]:
            continue
        out.append(e)
    if not out:
        return out
    y48 = librosa.resample(layer, orig_sr=sr, target_sr=CLAP_SR)
    clips = []
    for e in out:
        s = e.get("from", e["at"] - 0.25) if e["kind"] == "swell" else e["at"] - 0.25
        clips.append(y48[max(0, int(s * CLAP_SR)): int((e["at"] + (0.15 if e["kind"] == "swell" else 0.75)) * CLAP_SR)])
    a = audio_emb(clips)
    keys = list(SFX_VOCAB)
    labels = rank(a, text_emb(list(SFX_VOCAB.values())), keys)
    for e, lab in zip(out, labels):
        e["label"], e["conf"] = lab[0]
        e["alt"] = [f"{n} {p}" for n, p in lab[1:]]
        e["during_speech"] = any(w["s"] - 0.05 <= e["at"] <= w["e"] + 0.05 for w in speech_words)
        if vocals is not None and e["kind"] == "hit":
            a_, b_ = max(0, int((e["at"] - 0.03) * sr)), int((e["at"] + 0.09) * sr)

            def lvl(x):
                return 20 * np.log10(np.sqrt(np.mean(x[a_:b_] ** 2)) + 1e-9)

            e["voice_over_sfx_db"] = round(float(lvl(vocals) - lvl(layer)), 1)
            e["voice_leak"] = e["voice_over_sfx_db"] > LEAK_DB
    return out


# ---------------------------------------------------------------- report

LANE_COL = {"vocals": (255, 196, 90), "drums": (255, 100, 90), "bass": (150, 120, 255), "other": (90, 200, 255)}


def soundmap(path: Path, name: str, y: np.ndarray, sr: int, st: dict[str, np.ndarray] | None, mu: dict, ev: list[dict],
             cuts: list[float], words: list[dict], row_s: float = 15.0):
    dur = len(y) / sr
    rows = int(np.ceil(dur / row_s))
    W, left = 1800, 90
    px_s = (W - left - 20) / row_s
    lanes = (["vocals", "drums", "bass", "other"] if st else [])
    spec_h, lane_h, ev_h = 150, 34, 110
    row_h = 30 + spec_h + lane_h * len(lanes) + ev_h + 26
    img = Image.new("RGB", (W, 70 + rows * row_h), (12, 12, 16))
    d = ImageDraw.Draw(img)
    g = ", ".join(f"{k} {p}" for k, p in mu.get("genre", []))
    m = ", ".join(f"{k} {p}" for k, p in mu.get("mood", []))
    d.text((14, 10), f"{name} · {dur:.1f} s · {mu['bpm']} BPM · {mu['key']} · drop {mu['drop']} s · "
                     f"stops {', '.join(str(s['at']) for s in mu['stops']) or 'none'}", font=font(20, True), fill=(240, 240, 240))
    d.text((14, 38), f"genre: {g}   mood: {m}   ·   red line = picture cut, white ticks = beats, labels = SFX (confidence)",
           font=font(15), fill=(180, 180, 190))
    S = librosa.amplitude_to_db(np.abs(librosa.feature.melspectrogram(y=y, sr=sr, n_mels=96, hop_length=512)) + 1e-9, ref=np.max)
    S = np.clip((S + 70) / 70, 0, 1)
    fps_spec = sr / 512
    env = {k: librosa.amplitude_to_db(librosa.feature.rms(y=v, hop_length=512)[0] + 1e-9, ref=np.max(np.abs(y)) + 1e-9) for k, v in (st or {}).items()}
    for r in range(rows):
        t0, t1 = r * row_s, min(dur, (r + 1) * row_s)
        y0 = 70 + r * row_h
        x = lambda tt: int(left + (tt - t0) * px_s)  # noqa: E731
        # time ruler
        for s in range(int(t0), int(t1) + 1):
            d.line([x(s), y0 + 18, x(s), y0 + 26], fill=(120, 120, 130))
            d.text((x(s) + 2, y0 + 4), f"{s}s", font=font(12), fill=(150, 150, 160))
        # sections
        for sec in mu["sections"]:
            a, b = max(sec["start"], t0), min(sec["end"], t1)
            if b > a:
                c = {"high": (120, 40, 40), "mid": (90, 70, 30), "low": (30, 50, 80)}[sec["energy"]]
                d.rectangle([x(a), y0 + 26, x(b), y0 + 29], fill=c)
        # spectrogram
        a, b = int(t0 * fps_spec), int(t1 * fps_spec)
        sp = S[::-1, a:b]
        if sp.shape[1] > 0:
            im = Image.fromarray(magma(sp)).resize((max(1, x(t1) - x(t0)), spec_h))
            img.paste(im, (left, y0 + 30))
        d.text((8, y0 + 30), "mix\n(mel)", font=font(13), fill=(200, 200, 200))
        # stem lanes
        for li, ln in enumerate(lanes):
            ly = y0 + 30 + spec_h + li * lane_h
            d.text((8, ly + 8), ln, font=font(13), fill=LANE_COL[ln])
            e = env[ln]
            ea, eb = int(t0 * fps_spec), int(t1 * fps_spec)
            seg = np.clip((e[ea:eb] + 50) / 50, 0, 1)
            for k2 in range(0, len(seg), 2):
                xx = x(t0 + k2 / fps_spec)
                hh = int(seg[k2] * (lane_h - 6) / 2)
                d.line([xx, ly + lane_h // 2 - hh, xx, ly + lane_h // 2 + hh], fill=LANE_COL[ln])
        ey = y0 + 30 + spec_h + len(lanes) * lane_h
        # beats
        for bt in mu["beats"]:
            if t0 <= bt < t1:
                d.line([x(bt), ey, x(bt), ey + 6], fill=(220, 220, 220))
        if mu["drop"] and t0 <= mu["drop"] < t1:
            d.text((x(mu["drop"]) + 3, ey + 6), "DROP", font=font(14, True), fill=(255, 80, 80))
        for s in mu["stops"]:
            if t0 <= s["at"] < t1:
                d.rectangle([x(s["at"]), y0 + 30, x(s["at"] + s["len"]), ey], outline=(255, 255, 255))
                d.text((x(s["at"]) + 2, y0 + 32), "stop", font=font(12, True), fill=(255, 255, 255))
        # cuts
        for c in cuts:
            if t0 <= c < t1:
                d.line([x(c), y0 + 30, x(c), ey + ev_h], fill=(255, 60, 60), width=2)
        # events
        slot = 0
        for e in (x for x in ev if not x.get("voice_leak")):
            if not (t0 <= e["at"] < t1):
                continue
            if e["label"] in MUSIC_HITS:  # a beat of the music: a small grey tick, no label
                d.line([x(e["at"]), ey + 9, x(e["at"]), ey + 17], fill=(110, 110, 120), width=2)
                continue
            col = (255, 255, 255) if e["conf"] >= 0.35 else (140, 140, 150)
            if e["kind"] == "swell":
                d.line([x(e["from"]), ey + 14, x(e["at"]), ey + 8], fill=(120, 255, 160), width=3)
            d.ellipse([x(e["at"]) - 4, ey + 10, x(e["at"]) + 4, ey + 18], fill=col)
            d.text((x(e["at"]) + 4, ey + 20 + (slot % 4) * 22), f"{e['label']} {e['conf']:.2f}", font=font(13, e["conf"] >= 0.35), fill=col)
            slot += 1
        # words
        said = " ".join(w["w"] for w in words if t0 <= w["s"] < t1)
        if said:
            d.text((left, ey + ev_h - 4), said[:230], font=font(12), fill=(255, 196, 90))
    img.save(path, quality=88)


def report(name: str, mu: dict, ev: list[dict], cuts: list[float], dur: float) -> str:
    def near_cut(t):
        return any(abs(c - t) <= 0.1 for c in cuts)

    L = [f"# {name}: what it sounds like", ""]
    L.append(f"- **Music:** {mu['bpm']} BPM, {mu['key']}; genre {', '.join(f'{k} ({p})' for k, p in mu.get('genre', []))}; "
             f"mood {', '.join(f'{k} ({p})' for k, p in mu.get('mood', []))}")
    L.append(f"- **Drop:** {mu['drop']} s" + (" (a picture cut lands on it)" if mu["drop"] and near_cut(mu["drop"]) else ""))
    L.append(f"- **Stops** (music cut out): " + (", ".join(f"{s['at']} s for {s['len']} s" for s in mu["stops"]) or "none"))
    L.append("- **Sections** (by energy): " + " → ".join(f"{s['energy']} {s['start']:.0f}–{s['end']:.0f} s" for s in mu["sections"]))
    leaks = [e for e in ev if e.get("voice_leak")]
    ev = [e for e in ev if not e.get("voice_leak")]
    sfx = [e for e in ev if e["label"] not in MUSIC_HITS]
    sure = [e for e in sfx if e["conf"] >= 0.35]
    from collections import Counter
    L.append(f"- **Sound events:** {len(ev)} strong ({len(ev) / dur * 10:.1f} per 10 s); {len(sure)} confidently labelled SFX: "
             + ", ".join(f"{k} ×{n}" for k, n in Counter(e["label"] for e in sure).most_common()))
    if leaks:
        L.append(f"- **Left out:** {len(leaks)} clicks that are the voice leaking into the music stems "
                 f"(the voice was more than {LEAK_DB:.0f} dB louder than the hit)")
    if cuts:
        on = sum(near_cut(e["at"]) for e in sfx)
        cut_has = sum(any(abs(e["at"] - c) <= 0.1 for e in ev) for c in cuts)
        L.append(f"- **Against the picture:** {cut_has}/{len(cuts)} picture changes have a sound event within 0.1 s; "
                 f"{on}/{len(sfx)} SFX land on a cut")
    hits = [e for e in ev if e["label"] in MUSIC_HITS]
    L.append(f"- **Music hits** (drums, bass, voice; left out of the table): {len(hits)}"
             + (f", {sum(near_cut(e['at']) for e in hits)} of them on a cut" if cuts else ""))
    L += ["", "Added sound effects and swells:", "", "| at | kind | what (confidence) | also | on a cut | over speech |", "|---|---|---|---|---|---|"]
    for e in sfx:
        L.append(f"| {e['at']:.2f}{' (from ' + str(e['from']) + ')' if e['kind'] == 'swell' else ''} | {e['kind']} | "
                 f"{e['label']} ({e['conf']:.2f}) | {', '.join(e['alt'])} | {'✂' if near_cut(e['at']) else ''} | {'yes' if e['during_speech'] else ''} |")
    return "\n".join(L) + "\n"


def cuts_from(path: str) -> list[float]:
    """Picture cuts from a studio timeline.json (its transitions) or a JSON list of seconds."""
    d = json.loads(Path(path).read_text())
    if isinstance(d, dict):
        return [round(t["at"], 3) for t in d.get("transitions", [])]
    return [float(x) for x in d]


def listen(target: str, out: Path | None = None, use_stems: bool = True, force: bool = False, cuts_file: str | None = None) -> Path:
    path, name, m = resolve(target)
    out = out or (CACHE / "listen" / name)
    out.mkdir(parents=True, exist_ok=True)
    if (out / "listen.json").exists() and not force:
        return out
    y = load_audio(path, mono=True)
    dur = len(y) / SR
    st = stems(path, out) if use_stems else None  # stems are cached: --force redoes the reading, not the separation
    words_p = CACHE / "frames" / name / "words.json"
    words = json.loads(words_p.read_text()) if words_p.exists() else []
    music_stem = (st["drums"] + st["bass"] + st["other"]) if st else None
    mu = music(y, SR, music_stem)
    mu.update(describe_music(music_stem if st else y, SR))
    layer = (st["other"] + 0.6 * st["drums"]) if st else y
    ev = sound_events(y, SR, layer, words, st["vocals"] if st else None)
    cuts = cuts_from(cuts_file) if cuts_file else (m or {}).get("video", {}).get("changes", [])
    soundmap(out / "soundmap.png", name, y, SR, st, mu, ev, cuts, words)
    (out / "listen.md").write_text(report(name, mu, ev, cuts, dur))
    (out / "listen.json").write_text(json.dumps({"name": name, "duration": round(dur, 2), "music": mu, "events": ev, "cuts": cuts}, indent=1))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("targets", nargs="+")
    ap.add_argument("--no-stems", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--cuts", help="picture cuts for a file that is not a library reel: a studio build/timeline.json or a JSON list")
    a = ap.parse_args()
    for t in a.targets:
        o = listen(t, Path(a.out) if a.out else None, not a.no_stems, a.force, a.cuts)
        print((o / "listen.md").read_text())
        print(f"Look at: {o / 'soundmap.png'}")


if __name__ == "__main__":
    main()

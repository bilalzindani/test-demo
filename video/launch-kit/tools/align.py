#!/usr/bin/env python3
"""Find every scripted word in the voice take and where each phrase can be cut.

Reads  projects/<slug>/spec.json        the beats and their lines
       projects/<slug>/vo/take.(mp3|wav) one ElevenLabs take of the whole script, read in order
Writes projects/<slug>/build/align.json  per beat, per part: the script's words with their times in the
                                         take, and the cut points (silence edges) around the part

Whisper (faster-whisper base.en) hears the words; the script is matched to them in order with a
sequence alignment, so a misheard word still gets its time from its neighbours. ElevenLabs' own
timestamps drift late, so they are not used. Cut points are found on the energy envelope: the last
silence-to-sound edge before a part and the first silence after it (30 ms under -55 dB).

    python3 tools/align.py <slug>             align the take in projects/<slug>/vo/
    python3 tools/align.py <slug> --estimate  no take yet: guess the word times from the text, so the plan
                                              (and a silent draft render) can be checked before paying for a voice
"""
from __future__ import annotations

import difflib
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
HOP = 0.005
SILENT_DB = -55.0
HOLD = 6  # hops (30 ms)


def load(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def envelope_db(y: np.ndarray) -> np.ndarray:
    h = int(HOP * SR)
    n = len(y) // h
    rms = np.sqrt(np.mean(y[: n * h].reshape(n, h) ** 2, axis=1) + 1e-12)
    return 20 * np.log10(rms)


def onset_before(env: np.ndarray, t: float, floor: float) -> float:
    i = int(t / HOP) + 4
    lo = int(max(0.0, floor) / HOP)
    while i > lo:
        if np.all(env[max(0, i - HOLD): i] < SILENT_DB):
            return i * HOP
        i -= 1
    return max(0.0, floor)


def offset_after(env: np.ndarray, t: float, ceil: float) -> float:
    i = int(t / HOP) - 10
    hi = min(len(env) - HOLD, int(ceil / HOP))
    while i < hi:
        if np.all(env[i: i + HOLD] < SILENT_DB):
            return i * HOP
        i += 1
    return ceil


def silent_runs(env: np.ndarray, a: float, b: float, hold: int, thr: float = SILENT_DB) -> list[tuple[float, float]]:
    """Runs of at least `hold` hops under `thr` dB between a and b (seconds)."""
    i, j = max(0, int(a / HOP)), min(len(env), int(b / HOP))
    q = env[i:j] < thr
    runs, k = [], 0
    while k < len(q):
        if q[k]:
            m = k
            while m < len(q) and q[m]:
                m += 1
            if m - k >= hold:
                runs.append(((i + k) * HOP, (i + m) * HOP))
            k = m
        else:
            k += 1
    return runs


def refine(env: np.ndarray, flat: list[dict]) -> None:
    """Whisper's word times are shifted around pauses: a word after a pause often starts where the word
    before it ended, and a phrase's last word can end inside a comma pause. Phrase edges come from the
    waveform instead: a phrase starts at the sound after the last silence before Whisper's start, and
    ends where the silence before the next phrase begins. The words inside are stretched to fit."""
    starts = []
    for n, p in enumerate(flat):
        w0 = p["words"][0]
        s = w0["start"]
        lo = max(s - 0.45, flat[n - 1]["words"][-1]["start"] + 0.1 if n else 0.0)
        hi = max(s + 0.05, min(s + 0.9, w0["end"] - 0.03))
        runs = silent_runs(env, lo, hi, HOLD)
        starts.append(runs[-1][1] if runs else s)
    for n, p in enumerate(flat):
        S = starts[n]
        if n + 1 < len(flat):
            k = int(starts[n + 1] / HOP) - 1
            while k > 0 and env[k] < SILENT_DB:
                k -= 1
            E = (k + 1) * HOP
        else:
            k = len(env) - 1
            while k > 0 and env[k] < SILENT_DB + 5:
                k -= 1
            E = (k + 1) * HOP
        ws = p["words"]
        s0, e0 = ws[0]["start"], ws[-1]["end"]
        if E < S + 0.1:
            E = S + max(0.1, e0 - s0)
        f = (E - S) / max(1e-3, e0 - s0)
        for w in ws:
            w["start"] = round(S + (w["start"] - s0) * f, 3)
            w["end"] = round(S + (w["end"] - s0) * f, 3)


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9%$]", "", s.lower().replace("’", "'"))


def script_words(line: str) -> list[str]:
    line = re.sub(r"\[[^\]]*\]", " ", line)  # ElevenLabs audio tags such as [confident]
    return line.split()


def parts_of(beat: dict) -> list[list[int]]:
    """Word-index groups that the planner may place separately: one per sentence, one per word in a triple."""
    ws = script_words(beat["line"])
    if beat["scene"] == "triple":
        return [[i] for i in range(len(ws))]
    groups, cur = [], []
    for i, w in enumerate(ws):
        cur.append(i)
        if re.search(r"[.?!]$", w):
            groups.append(cur)
            cur = []
    if cur:
        groups.append(cur)
    return groups


def transcribe(y: np.ndarray) -> list[dict]:
    from faster_whisper import WhisperModel

    model = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2)
    y16 = y[:: 3]  # 48 kHz → 16 kHz (the take is clean speech, so plain decimation is fine)
    segs, _ = model.transcribe(y16, word_timestamps=True, vad_filter=False, language="en", condition_on_previous_text=False)
    out = []
    for s in segs:
        for w in s.words or []:
            out.append({"w": w.word.strip(), "s": float(w.start), "e": float(w.end)})
    return out


def estimate(spec: dict) -> dict:
    """Word times from the text alone (about 150 words a minute), for planning before the voice exists."""
    t, beats = 0.3, []
    for b in spec["beats"]:
        words = []
        for w in script_words(b["line"]):
            d = max(0.16, 0.055 * len(re.sub(r"[^\w]", "", w)) + 0.1)
            words.append({"text": w, "start": round(t, 3), "end": round(t + d, 3)})
            t += d + (0.42 if re.search(r"[.?!]$", w) else 0.18 if w.endswith(",") else 0.04)
        t += 0.25
        parts = [{"idx": g, "words": [words[x] for x in g]} for g in parts_of(b)]
        for p in parts:
            p["cut"] = [round(p["words"][0]["start"] - 0.04, 3), round(p["words"][-1]["end"] + 0.04, 3)]
        beats.append({"id": b["id"], "words": words, "parts": parts})
    return {"source": None, "duration": round(t, 3), "beats": beats}


def main():
    slug = sys.argv[1]
    proj = ROOT / "projects" / slug
    spec = json.loads((proj / "spec.json").read_text())
    if "--estimate" in sys.argv:
        out = estimate(spec)
        (proj / "build").mkdir(parents=True, exist_ok=True)
        (proj / "build" / "align.json").write_text(json.dumps(out, indent=1))
        print(f"estimated {sum(len(b['words']) for b in out['beats'])} words over {out['duration']:.1f} s (no take) → {proj / 'build' / 'align.json'}")
        return
    take = next((p for p in (proj / "vo").glob("take.*")), None)
    if not take:
        sys.exit(f"no voice take in {proj / 'vo'} (take.mp3 or take.wav)")
    y = load(take)
    env = envelope_db(y)
    heard = transcribe(y)

    # the script, word by word, tagged with its beat
    script = []
    for bi, b in enumerate(spec["beats"]):
        for wi, w in enumerate(script_words(b["line"])):
            script.append((bi, wi, w))
    a = [norm(w) for _, _, w in script]
    h = [norm(x["w"]) for x in heard]
    times: list[tuple[float, float] | None] = [None] * len(script)
    sm = difflib.SequenceMatcher(a=a, b=h, autojunk=False)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            x = heard[blk.b + k]
            times[blk.a + k] = (x["s"], x["e"])
    # unmatched words: share the gap between their matched neighbours
    i = 0
    while i < len(times):
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < len(times) and times[j] is None:
            j += 1
        t0 = times[i - 1][1] if i > 0 else 0.0
        t1 = times[j][0] if j < len(times) else len(y) / SR
        n = j - i
        for k in range(n):
            times[i + k] = (t0 + (t1 - t0) * k / n, t0 + (t1 - t0) * (k + 1) / n)
        i = j
    matched = sum(1 for blk in sm.get_matching_blocks() for _ in range(blk.size))
    print(f"heard {len(heard)} words, matched {matched}/{len(script)} script words")

    beats = []
    k = 0
    flat = []
    for bi, b in enumerate(spec["beats"]):
        ws = script_words(b["line"])
        words = [{"text": w, "start": round(times[k + j][0], 3), "end": round(times[k + j][1], 3)} for j, w in enumerate(ws)]
        k += len(ws)
        parts = [{"idx": g, "words": [words[x] for x in g]} for g in parts_of(b)]
        beats.append({"id": b["id"], "words": words, "parts": parts})
        flat += [p for p in parts if p["words"]]
    refine(env, flat)
    # cut points: silence edges, never past the neighbouring part's words
    for n, p in enumerate(flat):
        prev_end = flat[n - 1]["words"][-1]["end"] if n else 0.0
        next_start = flat[n + 1]["words"][0]["start"] if n + 1 < len(flat) else len(y) / SR
        s, e = p["words"][0]["start"], p["words"][-1]["end"]
        a0 = onset_before(env, s, max(prev_end, s - 0.6))
        b0 = offset_after(env, e, min(next_start, e + 0.6))
        # a little air around the phrase (the planner fades the edges), never into the neighbours' words
        p["cut"] = [round(max(min(a0, s) - 0.02, prev_end), 3), round(min(max(b0, e) + 0.05, next_start), 3)]
    out = {"source": str(take.relative_to(proj)), "duration": round(len(y) / SR, 3), "beats": beats}
    (proj / "build").mkdir(parents=True, exist_ok=True)
    (proj / "build" / "align.json").write_text(json.dumps(out, indent=1))
    print(f"wrote {proj / 'build' / 'align.json'}")


if __name__ == "__main__":
    main()

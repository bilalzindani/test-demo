"""Voiceover with Kokoro-82M (free, open-source, runs locally) + word timing.

Synthesises the narration in phrase-sized pieces, lays them out with natural
pauses (stretching a pause wherever a shot would be shorter than MIN_SHOT),
and writes out/vo.wav + out/vo_timing.json: every caption chunk's start/end on
the spoken words, and every shot's new start/duration."""
import json
import os
import re
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from lustig.film import CHUNKS  # noqa: E402

OUT = os.path.join(ROOT, "lustig", "out")
SR = 24000
VOICE = "am_michael"
SPEED = 1.0
LEAD_IN = 0.35          # picture before the first word
CUT_LEAD = 0.08         # cut lands this much before a shot's first word
MIN_SHOT = 1.1
GAP = 0.2
TAIL = 2.0

# pieces = phrases synthesised in one go (chunk indices into CHUNKS)
PIECES = [[0, 1, 2], [3], [4, 5], [6, 7], [8], [9, 10, 11, 12, 13], [14], [15], [16, 17, 18, 19, 20], [21, 22],
          [23, 24], [25, 26], [27], [28], [29, 30], [31], [32], [33, 34], [35, 36], [37, 38], [39], [40, 41],
          [42, 43], [44, 45], [46], [47, 48, 49, 50, 51], [52, 53], [54], [55, 56], [57, 58, 59], [60, 61], [62, 63],
          [64, 65, 66], [67, 68], [69, 70]]
EXTRA_GAP = {1: 0.15, 4: 0.12, 19: 0.1, 27: 0.15, 31: 0.35, 33: 0.2}
# how the narrator should *say* a chunk (captions keep the real spelling)
SAY = {
    "1925.": "nineteen twenty-five.", "in 1947.": "in nineteen forty-seven.",
    "Hôtel de Crillon.": "Oh-tel de Kree-yohn.", "André Poisson.": "Ahn-dray Pwah-sohn.",
    "But Madame Poisson": "But Madame Pwah-sohn...", "Poisson pays": "Pwah-sohn pays",
    "Poisson never": "Pwah-sohn never", "So he forges": "So he forges...", "bureaucrat": "bureaucrat...",
    "comes back": "comes back...",
}


def say(i):
    t = CHUNKS[i][0]
    return SAY.get(t, t)


def synth():
    from kokoro import KPipeline
    pipe = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    out = []
    for pc in PIECES:
        text = " ".join(say(i) for i in pc)
        audio, toks, off = [], [], 0.0
        for r in pipe(text, voice=VOICE, speed=SPEED):
            a = r.audio.numpy()
            for tk in (r.tokens or []):
                if tk.start_ts is not None:
                    toks.append((tk.text, tk.start_ts + off, tk.end_ts + off))
            audio.append(a)
            off += len(a) / SR
        audio = np.concatenate(audio)
        # trim leading/trailing silence but keep word times consistent
        env = np.abs(audio) > 0.01
        i0 = max(0, int(np.argmax(env)) - int(0.03 * SR))
        i1 = min(len(audio), len(audio) - int(np.argmax(env[::-1])) + int(0.06 * SR))
        audio = audio[i0:i1]
        sh = i0 / SR
        toks = [(t, max(0.0, a - sh), max(0.0, b - sh)) for t, a, b in toks]
        # assign word tokens to chunks by walking the text
        words = [w for w in toks if re.search(r"\w", w[0])]
        per_chunk = [len(re.findall(r"[\w'-]+", say(i))) for i in pc]
        times, k = [], 0
        for i, n in zip(pc, per_chunk):
            ws = words[k:k + n] if k + n <= len(words) else words[k:]
            k += n
            if not ws:
                times.append(None)
                continue
            times.append((ws[0][1], ws[-1][2]))
        # fall back to length-proportional spread if token counts didn't line up
        if k != len(words) or any(t is None for t in times):
            L = len(audio) / SR
            lens = np.array([len(say(i)) for i in pc], float)
            edges = np.concatenate([[0], np.cumsum(lens) / lens.sum() * L])
            times = [(edges[j], edges[j + 1]) for j in range(len(pc))]
            print("  (spread by length)", text)
        out.append(dict(chunks=pc, text=text, audio=audio, times=times))
        print(f"{len(audio) / SR:5.2f}s  {text}")
    return out


def layout(pieces):
    shot_of = [sid for _, sid in CHUNKS]
    gaps = [GAP + EXTRA_GAP.get(k, 0.0) for k in range(len(pieces))]
    for _ in range(4):
        t = LEAD_IN
        starts, cstart, cend = [], {}, {}
        for k, pc in enumerate(pieces):
            starts.append(t)
            for i, (a, b) in zip(pc["chunks"], pc["times"]):
                cstart[i], cend[i] = t + a, t + b
            t += len(pc["audio"]) / SR + gaps[k]
        speech_end = t - gaps[-1]
        sids = sorted(set(shot_of))
        first = {sid: min(i for i, s in enumerate(shot_of) if s == sid) for sid in sids}
        t0 = {sid: (0.0 if sid == sids[0] else cstart[first[sid]] - CUT_LEAD) for sid in sids}
        total = speech_end + TAIL
        ends = {sid: (t0[sids[j + 1]] if j + 1 < len(sids) else total) for j, sid in enumerate(sids)}
        changed = False
        for sid in sids:
            d = ends[sid] - t0[sid]
            if d < MIN_SHOT - 1e-3:
                last = max(i for i, s in enumerate(shot_of) if s == sid)
                for k, pc in enumerate(pieces):
                    if pc["chunks"][-1] == last:
                        gaps[k] += MIN_SHOT - d
                        changed = True
        if not changed:
            break
    shots = {}
    for sid in sids:
        ids = [i for i, s in enumerate(shot_of) if s == sid]
        caps = []
        for j, i in enumerate(ids):
            c0 = cstart[i] - t0[sid]
            c1 = (cstart[ids[j + 1]] - t0[sid]) if j + 1 < len(ids) else ends[sid] - t0[sid]
            caps.append([round(c0, 4), round(c1, 4), CHUNKS[i][0]])
        shots[sid] = dict(t0=round(t0[sid], 4), dur=round(ends[sid] - t0[sid], 4), caps=caps)
    return starts, shots, total


def main():
    os.makedirs(OUT, exist_ok=True)
    pieces = synth()
    starts, shots, total = layout(pieces)
    vo = np.zeros(int((total + 0.5) * SR), np.float32)
    for st, pc in zip(starts, pieces):
        i = int(st * SR)
        vo[i:i + len(pc["audio"])] += pc["audio"]
    vo = vo / (np.abs(vo).max() + 1e-9) * 0.8
    import soundfile as sf
    sf.write(os.path.join(OUT, "vo.wav"), vo, SR)
    with open(os.path.join(OUT, "vo_timing.json"), "w") as f:
        json.dump(dict(voice=VOICE, speed=SPEED, total=total, shots=shots), f, indent=1)
    n_words = sum(len(t.split()) for t, _ in CHUNKS)
    durs = [v["dur"] for v in shots.values()]
    print(f"total {total:.2f}s, {n_words} words, {n_words / (total - TAIL - LEAD_IN):.2f} words/s of speech; "
          f"shots {min(durs):.2f}-{max(durs):.2f}s, mean {np.mean(durs):.2f}s")


if __name__ == "__main__":
    main()

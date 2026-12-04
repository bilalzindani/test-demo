"""Cut the raw voiceover into phrases and re-time them onto the video grid.

Reads  assets/vo/edit.json + assets/vo/takeB_words.json + assets/vo/takeB.mp3
Writes public/audio/vo.wav       (edited voiceover, 48 kHz mono)
       src/data/vo.json          (word + phrase timings in output seconds)
"""
import json
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 48000


def load_audio(path: Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def envelope_db(y: np.ndarray) -> np.ndarray:
    """Energy in dB per 5 ms hop (index i covers [i*5ms, i*5ms+10ms])."""
    hop, win = int(0.005 * SR), int(0.010 * SR)
    n = (len(y) - win) // hop
    frames = np.lib.stride_tricks.as_strided(y, (n, win), (y.strides[0] * hop, y.strides[0]))
    return 10 * np.log10(np.mean(frames ** 2, axis=1) + 1e-12)


SILENT_DB, HOLD = -55.0, 5  # 5 hops = 25 ms of silence


def onset_before(env: np.ndarray, t: float, floor: float) -> float:
    """Latest silence->sound edge at or before ~t (searching back to `floor`)."""
    i = int(t / 0.005) + 4
    lo = int(max(0.0, floor) / 0.005)
    while i > lo:
        if np.all(env[max(0, i - HOLD):i] < SILENT_DB):
            return i * 0.005
        i -= 1
    return floor


def offset_after(env: np.ndarray, t: float, ceil: float) -> float:
    """Earliest point after ~t where 30 ms of silence begins (searching up to `ceil`)."""
    i = int(t / 0.005) - 10
    hi = min(len(env) - HOLD, int(ceil / 0.005))
    while i < hi:
        if np.all(env[i:i + HOLD] < SILENT_DB):
            return i * 0.005
        i += 1
    return ceil


def main() -> None:
    edit = json.loads((ROOT / "assets/vo/edit.json").read_text())
    words = json.loads((ROOT / "assets/vo/takeB_words.json").read_text())
    y = load_audio(ROOT / "assets/vo" / edit["source"])
    env = envelope_db(y)
    out = np.zeros(int(edit["duration"] * SR) + SR, dtype=np.float32)
    fade = int(0.008 * SR)

    out_words, out_phrases = [], []
    for pid, i0, i1, target in edit["phrases"]:
        first, last = words[i0], words[i1]
        prev_end = words[i0 - 1][2] if i0 > 0 else 0.0
        next_start = words[i1 + 1][1] if i1 + 1 < len(words) else len(y) / SR
        # Cut on real silence (timestamps can run late on a phrase's first word).
        onset = onset_before(env, first[1], prev_end - 0.25)
        s0 = max(0.0, onset - 0.015)
        if i1 + 1 < len(words):
            next_onset = onset_before(env, next_start, last[2])
            e0 = offset_after(env, last[2], next_onset)
            if e0 >= next_onset - 0.005:  # no 30 ms gap: cut at the quietest point before the next word
                a, b = int(max(last[2] - 0.06, s0) / 0.005), max(int(next_onset / 0.005), int(last[2] / 0.005) + 1)
                e0 = (a + int(np.argmin(env[a:b]))) * 0.005
            e = min(e0 + 0.03, next_onset - 0.005)
        else:
            e = offset_after(env, last[2], len(y) / SR) + 0.05
        clip = y[int(s0 * SR):int(e * SR)].copy()
        clip[:fade] *= np.linspace(0, 1, fade)
        clip[-fade:] *= np.linspace(1, 0, fade)
        place = target - (onset - s0)  # audible onset lands exactly on `target`
        p = int(place * SR)
        out[p:p + len(clip)] += clip
        shift = place - s0  # same mapping as the audio clip
        for k, (txt, ws, we) in enumerate(words[i0:i1 + 1]):
            start = target if k == 0 else ws + shift
            out_words.append({"text": txt, "start": round(start, 3), "end": round(we + shift, 3), "phrase": pid})
        out_phrases.append({"id": pid, "start": round(target, 3), "end": round(place + (e - s0), 3)})

    out = out[: int(edit["duration"] * SR)]
    pcm = (np.clip(out, -1, 1) * 32767).astype("<i2").tobytes()
    (ROOT / "public/audio").mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
         str(ROOT / "public/audio/vo.wav")],
        input=pcm, check=True,
    )
    data = {"duration": edit["duration"], "phrases": out_phrases, "words": out_words}
    (ROOT / "src/data/vo.json").write_text(json.dumps(data, indent=1))
    for ph in out_phrases:
        print(f"{ph['id']:12s} {ph['start']:6.2f} -> {ph['end']:6.2f}")


if __name__ == "__main__":
    main()

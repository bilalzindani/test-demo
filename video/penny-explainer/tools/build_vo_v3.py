"""Build the v3 voiceover: the v2 edit with two inserted bars, plus the new lines.

Reads  src/data/v3.json (inserts + clips from the new take) + public/audio/vo.wav (the v2 edit)
Writes public/audio/vo_v3.wav (48 kHz mono, v3 timeline)
       src/data/vo_v3.json    (word timings of the new lines, in v3 seconds)

Run tools/build_vo.py first if the v2 edit changed.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
SR = 48000


def load_mp3(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def insert_silence(y: np.ndarray, inserts: list[dict]) -> np.ndarray:
    """Insert `len` seconds of silence at each v2 time `at` (later inserts first, so earlier times stay valid)."""
    for ins in sorted(inserts, key=lambda x: -x["at"]):
        i = int(round(ins["at"] * SR))
        assert np.max(np.abs(y[i - 240:i + 240])) < 1e-3, f"insert at {ins['at']} s would cut through speech"
        y = np.concatenate([y[:i], np.zeros(int(round(ins["len"] * SR)), dtype=y.dtype), y[i:]])
    return y


def main() -> None:
    v3 = json.loads((ROOT / "src/data/v3.json").read_text())
    vo, sr = sf.read(ROOT / "public/audio/vo.wav", dtype="float32")
    assert sr == SR
    out = insert_silence(vo, v3["inserts"])
    out = np.pad(out, (0, max(0, int(v3["duration"] * SR) - len(out))))[: int(v3["duration"] * SR)]

    take = load_mp3(ROOT / "assets/vo" / v3["vo"]["source"])
    # match the new take's level to the v2 edit (RMS over speech)
    def speech_rms(y):
        hop = int(0.02 * SR)
        fr = y[: len(y) // hop * hop].reshape(-1, hop)
        r = np.sqrt(np.mean(fr ** 2, axis=1))
        return float(np.sqrt(np.mean(r[r > 0.01] ** 2)))
    gain = speech_rms(vo) / speech_rms(take)

    fade = int(0.008 * SR)
    phrases, words = [], []
    for c in v3["vo"]["clips"]:
        clip = take[int(c["from"] * SR): int(c["to"] * SR)].copy() * gain
        clip[:fade] *= np.linspace(0, 1, fade)
        clip[-int(0.04 * SR):] *= np.linspace(1, 0, int(0.04 * SR))
        shift = c["place"] - c["anchor"]  # source seconds -> v3 seconds
        p = int(round((c["from"] + shift) * SR))
        assert np.max(np.abs(out[p:p + len(clip)])) < 1e-3, f"clip {c['id']} overlaps existing speech"
        out[p:p + len(clip)] += clip
        for txt, a, b in c["words"]:
            words.append({"text": txt, "start": round(a + shift, 3), "end": round(b + shift, 3), "phrase": c["id"]})
        phrases.append({"id": c["id"], "start": round(c["words"][0][1] + shift, 3), "end": round(c["words"][-1][2] + shift, 3)})
        print(f"{c['id']:6s} {phrases[-1]['start']:6.2f} -> {phrases[-1]['end']:6.2f}")

    sf.write(ROOT / "public/audio/vo_v3.wav", np.clip(out, -1, 1), SR, subtype="PCM_16")
    (ROOT / "src/data/vo_v3.json").write_text(json.dumps({"duration": v3["duration"], "phrases": phrases, "words": words}, indent=1))
    print(f"gain {20 * np.log10(gain):+.1f} dB · wrote public/audio/vo_v3.wav ({len(out) / SR:.2f} s)")


if __name__ == "__main__":
    main()

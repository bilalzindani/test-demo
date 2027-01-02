#!/usr/bin/env python3
"""A scratch voice to time the cut with, until the real one is recorded.

    python3 tools/say.py projects/<slug>/vo.txt projects/<slug>/footage/voice.wav [--voice am_michael] [--speed 1.0]

vo.txt: one line is one breath; "|420" at the end of a line leaves 420 ms of silence after it (220 without it).

The model is Kokoro-82M (hexgrad, Apache-2.0: the speech may be used commercially), as ONNX from
huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX. Fetch these once into cache/models/kokoro/ (162 MB in all):
onnx/model_fp16.onnx (saved as model.onnx), tokenizer.json and the voices you want from voices/ (am_michael.bin,
am_fenrir.bin, bm_george.bin). The sounds of the words come from espeak through piper-tts (pip install piper-tts,
GPL-3.0: a tool we run, not code we ship). It is a computer's voice: say so to the client, and replace it when you can.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "cache" / "models" / "kokoro"
SR = 24000
# espeak's spelling of a sound → the one the model was trained on
SOUNDS = (("eɪ", "A"), ("aɪ", "I"), ("oʊ", "O"), ("aʊ", "W"), ("ɔɪ", "Y"), ("dʒ", "ʤ"), ("tʃ", "ʧ"), ("ɜːɹ", "ɜɹ"), ("ɚ", "əɹ"), ("r", "ɹ"), ("ː", ""))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("text", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--voice", default="am_michael")
    ap.add_argument("--speed", type=float, default=1.0)
    a = ap.parse_args()
    for f in ("model.onnx", "tokenizer.json", f"{a.voice}.bin"):
        if not (MODEL / f).exists():
            sys.exit(f"{MODEL / f} is missing: see the top of tools/say.py")
    import onnxruntime as ort
    import soundfile as sf
    try:
        from piper_tts.phonemize_espeak import EspeakPhonemizer
    except ImportError:  # its name before 1.9
        from piper.phonemize_espeak import EspeakPhonemizer
    vocab = json.loads((MODEL / "tokenizer.json").read_text())["model"]["vocab"]
    o = ort.SessionOptions()
    o.intra_op_num_threads = 2
    net = ort.InferenceSession(str(MODEL / "model.onnx"), o, providers=["CPUExecutionProvider"])
    style = np.fromfile(MODEL / f"{a.voice}.bin", np.float32).reshape(-1, 1, 256)
    say, parts = EspeakPhonemizer(), []
    for line in a.text.read_text().strip().splitlines():
        m = re.match(r"(.*?)(?:\|(\d+))?$", line)
        ph = " ".join("".join(x) for x in say.phonemize("en-us", m[1]))
        for old, new in SOUNDS:
            ph = ph.replace(old, new)
        ids = [vocab[c] for c in ph if c in vocab]
        for k in (1, 0.96, 1.04, 0.92, 1.08, 0.88):  # half precision overflows to silence now and then: another speed clears it
            y = net.run(None, {"input_ids": np.array([[0, *ids, 0]], np.int64), "style": style[len(ids)], "speed": np.array([a.speed * k], np.float32)})[0].ravel()
            if np.isfinite(y).all() and np.abs(y).max() > 0.05:
                break
        else:
            sys.exit(f"no sound for “{m[1]}”: reword the line")
        on = np.where(np.abs(y) > 0.01)[0]
        y = y[max(0, on[0] - 600): on[-1] + 1400]
        parts += [y, np.zeros(int(SR * float(m[2] or 220) / 1000), np.float32)]
        print(f"{len(y) / SR:5.2f} s  {m[1]}")
    a.out.parent.mkdir(parents=True, exist_ok=True)
    sf.write(a.out, np.concatenate(parts), SR)
    print(f"{a.out}: {sum(len(p) for p in parts) / SR:.1f} s, {a.voice}")


if __name__ == "__main__":
    main()

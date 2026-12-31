"""The Signature Combo reel's sound plan: music sections and sound cues on the 120 BPM grid, for tools/audio.py.

    python3 reels/signature-combo/timeline.py && python3 tools/audio.py signature-combo

The picture (src/reels/SignatureReel.tsx) cuts on the same seconds. There is no voice: a silent take is written so the
mixer has its usual input, and the bed plays at full level.
"""
import json
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
SLUG = "signature-combo"
DUR = 24.0

# 0–2.5 the crowned S · 2.5–4.5 the name · 4.5–12.5 made / tested / sealed / ready · 12.5–14.5 quality, trust, always
# (holographic boxes) · 14.5–16.5 the panel and its four promises · 16.5–18.5 the film's four · 18.5–24 the end card
SECTIONS = [
    {"kind": "tension", "from": 0.0, "to": 2.5},
    {"kind": "pickup", "from": 2.5, "to": 4.5},
    {"kind": "groove", "from": 4.5, "to": 12.5, "energy": "A"},
    {"kind": "breakdown", "from": 12.5, "to": 14.5},
    {"kind": "groove", "from": 14.5, "to": 18.5, "energy": "B"},
    {"kind": "final", "from": 18.5, "to": DUR},
]

CUES = [  # (seconds, kind, gain dB, extra)
    (0.55, "shimmerWhoosh", -11, {}),  # the gold line draws
    (1.0, "whooshSoft", -10, {}),  # the S opens out of the line
    (1.85, "sparkle", -9, {}),  # the crown lands
    (2.5, "riser", -7, {}),  # (ends here)
    (2.5, "impact", -4, {}),
    (2.5, "boom", -9, {}),
    (3.2, "whooshSoft", -13, {}),  # "Combo" is written
    (3.7, "twinkle", -15, {}),
    (4.0, "shimmerWhoosh", -13, {}),  # glint across the name
    (4.25, "lift", -10, {}),  # (ends here) into a beat of silence
    (4.5, "impact", -5, {}),
    (5.5, "whoosh", -11, {"pan": 0.3}),
    (6.5, "thud", -8, {}),
    (6.75, "scan", -13, {}),
    (7.5, "ding", -11, {"pitch": 2}),  # QC passed
    (7.5, "whoosh", -12, {"pan": -0.3}),
    (8.5, "thud", -8, {}),
    (9.0, "shutter", -13, {}),
    (9.5, "whoosh", -11, {"pan": 0.3}),
    (10.5, "thud", -8, {}),
    (11.0, "tick", -11, {"pitch": 0}),
    (11.5, "tick", -11, {"pitch": 3}),
    (12.0, "tick", -11, {"pitch": 5}),
    (12.45, "shimmerWhoosh", -9, {}),
    (12.5, "sparkle", -11, {}),
    (12.5, "ding", -13, {"pitch": 0}),  # QUALITY
    (13.0, "ding", -13, {"pitch": 3}),  # TRUST
    (13.5, "ding", -13, {"pitch": 7}),  # ALWAYS
    (14.0, "swish", -12, {}),
    (14.25, "lift", -9, {}),
    (14.5, "impact", -5, {}),
    (14.75, "pop", -13, {"pitch": 0}),
    (15.25, "pop", -13, {"pitch": 2}),
    (15.75, "pop", -13, {"pitch": 4}),
    (16.25, "pop", -13, {"pitch": 7}),
    (16.5, "thud", -9, {}),
    (16.5, "swish", -12, {"pan": -0.3}),
    (17.0, "swish", -12, {"pan": 0.3}),
    (17.5, "swish", -12, {"pan": -0.3}),
    (18.0, "swish", -12, {"pan": 0.3}),
    (18.5, "impact", -4, {}),
    (18.5, "boom", -8, {}),
    (19.1, "shimmerWhoosh", -10, {}),  # the holographic sweep
    (19.8, "twinkle", -15, {}),
    (22.5, "sparkle", -9, {}),
]


def main():
    cues = []
    for i, (t, kind, gain, extra) in enumerate(CUES):
        cues.append({"name": f"c{i:02d}.{kind}", "t": t, "sfx": kind, "gain": gain, **extra})
    tl = {
        "slug": SLUG,
        "duration": DUR,
        "fps": 30,
        "bpm": 120,
        "beats": [{"ev": {"fadeOut": DUR - 0.9}}],
        "music": {"bpm": 120, "grid0": 0.5, "sections": SECTIONS, "drops": [4.5, 14.5, 18.5],
                  "gates": [[4.25, 4.5], [14.25, 14.5], [18.44, 18.5]], "score": "luxe"},
        "sfx": {},
        "cues": cues,
    }
    build = ROOT / "projects" / SLUG / "build"
    build.mkdir(parents=True, exist_ok=True)
    (build / "timeline.json").write_text(json.dumps(tl, indent=1))
    pub = ROOT / "public/projects" / SLUG
    pub.mkdir(parents=True, exist_ok=True)
    sf.write(pub / "vo.wav", np.zeros(int(48000 * DUR), np.float32), 48000, subtype="PCM_16")
    print("wrote", build / "timeline.json", "and a silent take")


if __name__ == "__main__":
    main()

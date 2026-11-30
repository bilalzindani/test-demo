"""Build the effects track from the shot list and mux it onto the picture."""
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from kit import sfx  # noqa: E402
from lustig.film import build  # noqa: E402

OUT = os.path.join(ROOT, "lustig", "out")


def events():
    shots = build()
    ev = []
    for sh in shots:
        for t, name in sh.sfx:
            ev.append((sh.t0 + min(max(t, 0.0), sh.dur), name))
    total = shots[-1].t0 + shots[-1].dur
    ev.sort()
    # keep it to ~8 per 10 s: drop a soft swish that crowds another sound
    kept = []
    for t, n in ev:
        if n in ("swish", "flick", "tiptoe", "tap") and any(abs(t - t2) < 0.33 for t2, n2 in ev if (t2, n2) != (t, n)
                                                             and n2 not in ("train",)):
            continue
        kept.append((t, n))
    return kept, total


if __name__ == "__main__":
    ev, total = events()
    print(len(ev), "events over", round(total, 2), "s =", round(len(ev) / total * 10, 1), "per 10 s")
    wav = sfx.mix(ev, total, out_path=os.path.join(OUT, "sfx.wav"))
    silent = os.path.join(OUT, "video_silent.mp4")
    final = os.path.join(OUT, "He_Sold_the_Eiffel_Tower_for_Scrap_master.mp4")
    if os.path.exists(silent):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-i", wav, "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", final],
                       check=True)
        print("muxed", final)

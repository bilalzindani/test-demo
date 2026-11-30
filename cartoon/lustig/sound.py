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
    # keep it to ~8 per 10 s: accept by priority, nothing within 0.45 s of a more important sound
    prio = {"hit": 0, "sting": 0, "sting_end": 0, "crunch": 0, "laugh": 0, "whistle": 0, "clasp": 0, "bonk": 0,
            "chime": 1, "squeak": 1, "boing": 1, "sad": 1, "toll": 1, "coin": 1, "shh": 1, "flutter": 1, "slide": 1,
            "chime_soft": 1, "sting_small": 1, "steps": 2, "paper": 2, "whoosh": 2, "flap": 2, "train": 0,
            "swish": 3, "flick": 3, "tap": 3, "tiptoe": 3}
    kept = []
    for t, n in sorted(ev, key=lambda e: (prio.get(e[1], 2), e[0])):
        if n != "train" and any(abs(t - t2) < 0.45 for t2, n2 in kept if n2 != "train"):
            continue
        if n == "coin" and sum(1 for _, n2 in kept if n2 == "coin") >= 3:
            continue
        kept.append((t, n))
    kept.sort()
    return kept, total


if __name__ == "__main__":
    ev, total = events()
    print(len(ev), "events over", round(total, 2), "s =", round(len(ev) / total * 10, 1), "per 10 s")
    vo_path = os.path.join(OUT, "vo.wav")
    voice = None
    if os.path.exists(vo_path) and not os.environ.get("NO_VO"):
        import soundfile as sf
        voice, vsr = sf.read(vo_path)
        print("voiceover:", vo_path, round(len(voice) / vsr, 2), "s")
    wav = sfx.mix(ev, total, out_path=os.path.join(OUT, "mix.wav"), voice=voice, voice_sr=24000,
                  sfx_gain=0.7 if voice is not None else 1.0)
    silent = os.path.join(OUT, "video_silent.mp4")
    final = os.path.join(OUT, "He_Sold_the_Eiffel_Tower_for_Scrap_master.mp4")
    if os.path.exists(silent):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-i", wav, "-map", "0:v", "-map", "1:a",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", final],
                       check=True)
        print("muxed", final)

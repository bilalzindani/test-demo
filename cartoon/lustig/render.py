"""Render the film: per-shot mp4s (parallel), concat, sound, mux."""
import os
import subprocess
import sys
import time
from multiprocessing import Pool

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
OUT = os.path.join(ROOT, "lustig", "out")
SHOTS = os.path.join(OUT, "shots")


def work(ids):
    from lustig.film import build
    from kit.engine import encode_shot
    from kit.finish import Finisher
    shots = {s.id: s for s in build()}
    fin = Finisher()
    done = []
    for sid in ids:
        t = time.time()
        sh = shots[sid]
        encode_shot(sh, os.path.join(SHOTS, f"{sid}.mp4"), fin)
        done.append((sid, sh.nframes, round(time.time() - t, 1)))
        print(sid, sh.nframes, "frames", round(time.time() - t, 1), "s", flush=True)
    return done


def concat(ids, out):
    lst = os.path.join(SHOTS, "list.txt")
    with open(lst, "w") as f:
        for sid in ids:
            f.write(f"file '{os.path.join(SHOTS, sid + '.mp4')}'\n")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", out],
                   check=True)


if __name__ == "__main__":
    os.makedirs(SHOTS, exist_ok=True)
    from lustig.film import build
    all_ids = [s.id for s in build()]
    ids = sys.argv[1].split(",") if len(sys.argv) > 1 and sys.argv[1] != "all" else all_ids
    # longest shots first, spread across 4 workers
    durs = {s.id: s.nframes for s in build()}
    order = sorted(ids, key=lambda i: -durs[i])
    groups = [[] for _ in range(4)]
    loads = [0] * 4
    for sid in order:
        k = loads.index(min(loads))
        groups[k].append(sid)
        loads[k] += durs[sid]
    t = time.time()
    with Pool(4) as p:
        p.map(work, [g for g in groups if g])
    print("render", round(time.time() - t, 1), "s")
    if ids == all_ids:
        concat(all_ids, os.path.join(OUT, "video_silent.mp4"))
        print("concat ok")

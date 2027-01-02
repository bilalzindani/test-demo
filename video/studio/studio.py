#!/usr/bin/env python3
"""The content studio's one entry point: from an idea to a posted reel.

    python3 studio.py <command> <slug> [options]

The chain, and the command for each step (projects/<slug>/ holds everything a project needs):

  1  idea       new <slug> --style S [--format F]   start a project from templates/: brief.md (the idea, the audience, hook
                                                     options), script.md, shotlist.md, post.md and an edit.json for the style
                refs <style> [--n N]                 the library reels to study for that style, with what to steal from each
  2  script     (write script.md)                    voice-led styles: the voiceover, a line per shot; music-led: the beats
  3  shots      (write shotlist.md)                  every shot to film: framing, angle, lens, movement, fps, how long to
                                                     hold it, the light, the sound, and the edit move it is for
  4  shooting   footage <slug>                       log the clips: split into shots, measure motion, light and colour,
                                                     draw contact sheets to pick from (projects/<slug>/build/footage/)
                tracks [--style S]                   the music library (assets/music): recorded tracks, each with its
                                                     licence and how close it sounds to each style's reels
                music <slug> <track|song> [--from S] set the project's music: a library track's key or a song file;
                                                     reads its beat grid, sections, drop and stops
  5  editing    plan <slug>                          edit.json + footage + music (+ voice) → build/timeline.json, every
                                                     decision with its reason
                reframe <slug>                       draw each clip's crop on its source frame (render/<slug>/reframe.jpg)
                draft <slug>                         plan, render at half size, contact sheets: look before the final
                render <slug>                        the final, full size, −14 LUFS
                sheets <slug>                        contact sheets of the final
                measure <slug> [--draft]             our numbers against the library's reels of the same style
                listen <slug> [--draft]              hear the mix: stems, sound labels, the soundmap with our cuts on it
  6  posting    post <slug> [--draft]                cover candidates with the profile grid's crop marked; then post.md
                all <slug>                           footage → plan → draft → render → measure → listen → post

Music is always a recording: a song the user brings, or a track from assets/music (public domain or CC BY), picked for
the style when edit.json names none. The studio never generates music. New tracks: tools/find_music.py search.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TOOLS = ROOT / "tools"
LIB = ROOT.parent / "edit-inspiration"
PY = sys.executable
STYLES = [k for k in json.loads((TOOLS / "styles.json").read_text()) if not k.startswith("_")]
FORMAT_OF = {"kinetic": "9:16", "essay": "4:3", "joy": "9:16", "archive": "4:5", "founder": "9:16", "cinematic": "9:16", "daylife": "4:3", "manifesto": "16:9"}


def run(*args, cwd=ROOT):
    print("→", " ".join(str(a) for a in args[1:]), flush=True)
    r = subprocess.run([str(a) for a in args], cwd=cwd)
    if r.returncode:
        sys.exit(r.returncode)


def proj(slug: str) -> Path:
    p = ROOT / "projects" / slug
    if not (p / "edit.json").exists():
        sys.exit(f"no project {slug}: python3 studio.py new {slug} --style <{'|'.join(STYLES)}>")
    return p


# ---------------------------------------------------------------- 1. idea

def cmd_new(a):
    p = ROOT / "projects" / a.slug
    if p.exists():
        sys.exit(f"{p} exists")
    style = a.style
    fmt = a.format or FORMAT_OF.get(style, "9:16")
    (p / "footage").mkdir(parents=True)
    t = ROOT / "templates"
    for name in ("brief.md", "script.md", "shotlist.md", "post.md"):
        (p / name).write_text((t / name).read_text().replace("{slug}", a.slug).replace("{style}", style).replace("{format}", fmt))
    edit = json.loads((t / "edit" / f"{style}.json").read_text())
    edit.update(slug=a.slug, title=a.slug.replace("-", " ").capitalize(), format=fmt)
    (p / "edit.json").write_text(json.dumps(edit, indent=1, ensure_ascii=False) + "\n")
    print(f"projects/{a.slug}/: brief.md, script.md, shotlist.md, post.md, edit.json ({style}, {fmt}), footage/")
    print(f"Next: fill brief.md, then `python3 studio.py refs {style}` for the reels to study.")


def cmd_refs(a):
    cat = json.loads((LIB / "catalog.json").read_text())
    ns = [r for r in cat["reels"] if a.style in (r["notes"].get("styles") or []) and not r["notes"].get("repost_of")]
    ns.sort(key=lambda r: (-(r["notes"].get("relevance") or 0), -(r.get("plays") or 0)))
    b = cat["benchmarks"]["by_style"].get(a.style, {})

    def med(k, nd=2):
        v = (b.get(k) or {}).get("median")
        return "–" if v is None else round(v, nd)

    print(f"{a.style}: the library's {b.get('n', 0)} reels in this style cut every {med('avg_shot_s')} s (median), "
          f"{med('whips_per_10s')} whips / 10 s, music {med('tempo_bpm', 0)} BPM, VO {med('vo_wpm', 0)} wpm, "
          f"loudness range {med('lra', 1)} LU\n")
    for r in ns[:a.n]:
        n = r["notes"]
        plays = r.get("plays") or 0
        print(f"[{n.get('relevance', '–')}] {n.get('title', r['code'])}  ·  @{r['creator']} · {r.get('aspect')} · "
              f"{plays / 1e6:.1f}M plays · {r['url']}" if plays >= 1e6 else
              f"[{n.get('relevance', '–')}] {n.get('title', r['code'])}  ·  @{r['creator']} · {r.get('aspect')} · {plays:,} plays · {r['url']}")
        for s in (n.get("steal") or [])[:3]:
            print(f"      steal: {s}")
        if r.get("breakdown"):
            print(f"      shot by shot: edit-inspiration/{r['breakdown']}")
    hooks = LIB / "HOOKS.md"
    if hooks.exists():
        print(f"\nHooks that won and lost on the same edit: {hooks.relative_to(ROOT.parent)}")


# ---------------------------------------------------------------- 4–6. footage → post

def cmd_footage(a):
    proj(a.slug)
    run(PY, TOOLS / "footage.py", a.slug, *(["--force"] if a.force else []))


def cmd_music(a):
    """Point the project at a library track or a song and read its grid (the planner caches it in build/music.grid.json)."""
    p = proj(a.slug)
    spec = json.loads((p / "edit.json").read_text())
    keep = {k: v for k, v in (spec.get("music") or {}).items() if k in ("gain", "lyrics")}
    if Path(a.song).exists():
        spec["music"] = {"file": str(Path(a.song).resolve()), "from": a.start or 0.0, **keep}
    else:
        spec["music"] = {"track": a.song, **({"from": a.start} if a.start is not None else {}), **keep}
    if a.length:
        spec["music"]["length"] = a.length
    (p / "edit.json").write_text(json.dumps(spec, indent=1, ensure_ascii=False) + "\n")
    sys.path.insert(0, str(TOOLS))
    import plan as planner  # noqa: E402

    g, m = planner.music_grid(spec, p, planner.style_of(spec))
    if m.get("track"):
        print(f"{m['title']} ({m['artist']}, {m['license']}) from {m['from']:.1f} s")
    print(f"{g['bpm']} BPM · {len(g['downbeats'])} bars · drop at {g['drop']} s · stops {[s_['at'] for s_ in g['stops']]}")
    print(" → ".join(f"{s_['energy']} {s_['start']:.1f}–{s_['end']:.1f}" for s_ in g["sections"]))


def cmd_plan(a):
    proj(a.slug)
    run(PY, TOOLS / "plan.py", a.slug)


def cmd_reframe(a):
    cmd_plan(a)
    run(PY, TOOLS / "render.py", a.slug, "--reframe")


def cmd_draft(a):
    cmd_plan(a)
    extra = (["--from", a.t_from] if a.t_from is not None else []) + (["--to", a.t_to] if a.t_to is not None else [])
    run(PY, TOOLS / "render.py", a.slug, "--draft", *extra)


def cmd_render(a):
    cmd_plan(a)
    run(PY, TOOLS / "render.py", a.slug)


def cmd_sheets(a):
    run(PY, TOOLS / "render.py", a.slug, "--sheets")


def cmd_measure(a):
    run(PY, TOOLS / "measure.py", a.slug, *(["--draft"] if a.draft else []))


def cmd_listen(a):
    p = proj(a.slug)
    video = ROOT / "render" / a.slug / (f"{a.slug}_draft.mp4" if a.draft else f"{a.slug}.mp4")
    if not video.exists():
        sys.exit(f"no render at {video}")
    out = ROOT / "render" / a.slug / "listen"
    run(PY, LIB / "tools" / "listen.py", video, "--out", out, "--force", "--cuts", p / "build" / "timeline.json")
    print(f"look at render/{a.slug}/listen/soundmap.png; read render/{a.slug}/listen/listen.md")


def cmd_post(a):
    run(PY, TOOLS / "post.py", a.slug, *(["--draft"] if a.draft else []))


def cmd_all(a):
    a.force, a.draft, a.t_from, a.t_to = False, False, None, None
    cmd_footage(a)
    cmd_draft(a)
    cmd_render(a)
    cmd_measure(a)
    cmd_listen(a)
    cmd_post(a)


def cmd_tracks(a):
    run(PY, TOOLS / "find_music.py", "list", *(["--style", a.style] if a.style else []))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("new")
    p.add_argument("slug")
    p.add_argument("--style", choices=STYLES, required=True)
    p.add_argument("--format", choices=["9:16", "4:5", "1:1", "4:3", "16:9"])
    p.set_defaults(fn=cmd_new)
    p = sub.add_parser("refs")
    p.add_argument("style", choices=STYLES)
    p.add_argument("--n", type=int, default=8)
    p.set_defaults(fn=cmd_refs)
    p = sub.add_parser("footage")
    p.add_argument("slug")
    p.add_argument("--force", action="store_true")
    p.set_defaults(fn=cmd_footage)
    p = sub.add_parser("music")
    p.add_argument("slug")
    p.add_argument("song")
    p.add_argument("--from", dest="start", type=float)
    p.add_argument("--length", type=float)
    p.set_defaults(fn=cmd_music)
    p = sub.add_parser("tracks")
    p.add_argument("--style", choices=STYLES)
    p.set_defaults(fn=cmd_tracks)
    for name, fn in (("plan", cmd_plan), ("reframe", cmd_reframe), ("render", cmd_render), ("sheets", cmd_sheets), ("all", cmd_all)):
        p = sub.add_parser(name)
        p.add_argument("slug")
        p.set_defaults(fn=fn)
    p = sub.add_parser("draft")
    p.add_argument("slug")
    p.add_argument("--from", dest="t_from", type=float)
    p.add_argument("--to", dest="t_to", type=float)
    p.set_defaults(fn=cmd_draft)
    for name, fn in (("measure", cmd_measure), ("listen", cmd_listen), ("post", cmd_post)):
        p = sub.add_parser(name)
        p.add_argument("slug")
        p.add_argument("--draft", action="store_true")
        p.set_defaults(fn=fn)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()

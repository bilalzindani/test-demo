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
                music <slug> <song> [--from S]       read a song's beat grid, sections, drop and stops into the project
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

Match cuts (style matchcut: stills aligned on an anchor, tools/matchcut.py):
                match fetch <slug>                   download the plates listed in plates.json (footage replaces this step)
                match auto <slug>                    guess anchors (eyes, circles, else the centre)
                match anchors <slug>                 draw every plate with its anchor on a 0–1 grid: look, then fix
                match check <slug>                   every cut as A | A+B | B, before rendering
                (plan, draft, render, sheets, measure, listen and post work on it as on any project)

Music without a song: score <kind> <out.wav> generates a royalty-free bed (phonk, drill, pulse, bounce, epic) with an
intro, a build, a stop and a drop; edit.json {"music": {"generate": "<kind>"}} does it inside a project.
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
FORMAT_OF = {"kinetic": "9:16", "essay": "4:3", "joy": "9:16", "archive": "4:5", "founder": "9:16", "cinematic": "9:16", "matchcut": "9:16"}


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


def is_match(slug: str) -> bool:
    """A matchcut project is cut from plates by tools/matchcut.py instead of from footage by plan.py and render.py."""
    return json.loads((proj(slug) / "edit.json").read_text()).get("style") == "matchcut"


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
    if style == "matchcut":
        (p / "footage" / "plates").mkdir()
        (p / "plates.json").write_text((t / "plates.json").read_text())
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
    if is_match(a.slug):
        run(PY, TOOLS / "matchcut.py", "fetch", a.slug)
        return
    run(PY, TOOLS / "footage.py", a.slug, *(["--force"] if a.force else []))


def cmd_music(a):
    """Point the project at a song and read its grid (the planner caches the same read in build/music.grid.json)."""
    p = proj(a.slug)
    song = Path(a.song).resolve()
    spec = json.loads((p / "edit.json").read_text())
    spec["music"] = {"file": str(song), "from": a.start, **({"length": a.length} if a.length else {})}
    (p / "edit.json").write_text(json.dumps(spec, indent=1, ensure_ascii=False) + "\n")
    sys.path.insert(0, str(TOOLS))
    import plan as planner  # noqa: E402

    g, _ = planner.music_grid(spec, p, planner.style_of(spec))
    print(f"{g['bpm']} BPM · {len(g['downbeats'])} bars · drop at {g['drop']} s · stops {[s_['at'] for s_ in g['stops']]}")
    print(" → ".join(f"{s_['energy']} {s_['start']:.1f}–{s_['end']:.1f}" for s_ in g["sections"]))


def cmd_plan(a):
    proj(a.slug)
    if is_match(a.slug):
        run(PY, TOOLS / "matchcut.py", "plan", a.slug)
        return
    run(PY, TOOLS / "plan.py", a.slug)


def cmd_reframe(a):
    if is_match(a.slug):
        run(PY, TOOLS / "matchcut.py", "anchors", a.slug)
        return
    cmd_plan(a)
    run(PY, TOOLS / "render.py", a.slug, "--reframe")


def cmd_draft(a):
    extra = (["--from", a.t_from] if a.t_from is not None else []) + (["--to", a.t_to] if a.t_to is not None else [])
    if is_match(a.slug):
        run(PY, TOOLS / "matchcut.py", "render", a.slug, "--draft", *extra)
        return
    cmd_plan(a)
    run(PY, TOOLS / "render.py", a.slug, "--draft", *extra)


def cmd_render(a):
    if is_match(a.slug):
        run(PY, TOOLS / "matchcut.py", "render", a.slug)
        return
    cmd_plan(a)
    run(PY, TOOLS / "render.py", a.slug)


def cmd_sheets(a):
    if is_match(a.slug):
        sys.path.insert(0, str(TOOLS))
        import render as rnd  # noqa: E402
        for p in rnd.sheets(a.slug, ROOT / "render" / a.slug / f"{a.slug}.mp4"):
            print(p.relative_to(ROOT))
        return
    run(PY, TOOLS / "render.py", a.slug, "--sheets")


def cmd_match(a):
    """The steps only a matchcut project has: fetch the plates, guess anchors, draw them, check every cut."""
    proj(a.slug)
    run(PY, TOOLS / "matchcut.py", a.step, a.slug, *a.names)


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


def cmd_score(a):
    run(PY, TOOLS / "score.py", a.kind, a.out, *(["--bpm", a.bpm] if a.bpm else []), "--seed", a.seed)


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
    p.add_argument("--from", dest="start", type=float, default=0.0)
    p.add_argument("--length", type=float)
    p.set_defaults(fn=cmd_music)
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
    p = sub.add_parser("match", help="matchcut projects: fetch | auto | anchors | check")
    p.add_argument("step", choices=["fetch", "auto", "anchors", "check"])
    p.add_argument("slug")
    p.add_argument("names", nargs="*")
    p.set_defaults(fn=cmd_match)
    p = sub.add_parser("score")
    p.add_argument("kind", choices=["phonk", "drill", "pulse", "bounce", "epic"])
    p.add_argument("out")
    p.add_argument("--bpm", type=float)
    p.add_argument("--seed", type=int, default=1)
    p.set_defaults(fn=cmd_score)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()

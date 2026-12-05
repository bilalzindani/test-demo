#!/usr/bin/env python3
"""The soundtrack: music built from the timeline's sections, library sound effects on its cues, the
cut voice track, and the mix and master.

Reads  projects/<slug>/build/timeline.json   music sections, drops, gates, muffle, cues
       public/projects/<slug>/vo.wav          the voice, cut and placed by tools/plan.py
Writes public/projects/<slug>/mix.wav         -14 LUFS integrated, -1.2 dBTP

The music is one 120 BPM arrangement in F, re-cut to every film by its sections (it was written by
ear for the Penny explainer and generalised here):
  tension    the problem: a ticking clock on eighths, a nervous low pulse, a trembling Dm pad
  silence    "Until now.": nothing but the boom of the cut
  pickup     the riser line: Bbmaj9 → Csus4 → C, the pad filter opening, a rising pluck run into the drop
  groove     the product: kick, clap, hats, an arpeggio and bass over Fadd9 · C/E · Dm9 · Bbmaj9 per bar;
             energy B (after the breakdown) adds hats, shaker and a bell melody
  breakdown  the bar before the dashboard: Gm9 → Csus4 under a low filter, a snare roll into the drop
  dream      the payoff: bell arpeggios on Gm9 → Csus4 over a held bass
  final      the end card: Fadd9 · Bbmaj9, a last F chord with bells, ringing out under the fade
Every drop gets a crash, a reverse cymbal into it and a short silence before it. The bed is ducked
-6 dB under the voice, the sound effects -4 dB.

    python3 tools/audio.py <slug> [--stems DIR]
"""
from __future__ import annotations

import argparse
import json
import sys
import zlib
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import maximum_filter1d, uniform_filter1d

sys.path.insert(0, str(Path(__file__).resolve().parent))
from dsp import (  # noqa: E402
    ROOT, SR, Bus, N, _sos, auto, bass_note, clap, clock_tick, compress, crash, db, fm_bell, hat, kick, library_cue,
    limiter, lp, lufs, max_momentary, mtof, pad_note, pluck, reverb, reverse_cymbal, shaker, snare, true_peak, tt,
    tv_filter,
)

BEAT, STEP = 0.5, 0.125

CH = {  # pad voicing, bass root (MIDI)
    "Dm": ([50, 53, 57, 64], 38),
    "Bbmaj9": ([53, 57, 60, 62], 34),
    "Csus4": ([53, 55, 60, 65], 36),
    "C": ([52, 55, 60, 64], 36),
    "Fadd9": ([53, 57, 60, 67], 41),
    "C/E": ([52, 55, 60, 67], 40),
    "Dm9": ([53, 57, 60, 64], 38),
    "Gm9": ([53, 57, 58, 62], 43),
}
LOOP = ["Fadd9", "C/E", "Dm9", "Bbmaj9"]
ARP = [[(0, 0), (3, 1), (6, 2), (8, 3), (10, 2), (12, 1), (14, 2)],
       [(0, 3), (3, 2), (6, 1), (8, 0), (11, 1), (13, 2), (14, 3)]]
BASS = [(0, 1.5, 0, 0.55), (2, 1.7, 0, 1.0), (6, 1.7, 0, 1.0), (8, 1.5, 0, 0.55), (10, 1.7, 0, 1.0), (13, 1.0, 1, 0.6), (14, 1.7, 0, 1.0)]
LEAD = {
    "Fadd9": [(0, 81, 3), (4, 84, 2), (6, 81, 2), (8, 79, 5), (14, 77, 2)],
    "C/E": [(0, 79, 3), (4, 76, 2), (6, 79, 2), (8, 84, 6)],
    "Dm9": [(0, 81, 3), (4, 77, 2), (6, 81, 2), (8, 86, 4), (12, 84, 2), (14, 81, 2)],
    "Bbmaj9": [(0, 77, 3), (4, 81, 2), (6, 84, 2), (8, 86, 8)],
}


def chords_of(sections: list[dict], dur: float) -> list[tuple[float, float, str, str, float]]:
    """(from, to, chord, section kind, section energy) for the whole film."""
    out = []
    for s in sections:
        a, b, k = s["from"], s["to"], s["kind"]
        if k == "tension":
            out.append((a, b, "Dm", k, 0))
        elif k == "pickup":
            out += [(a, b - 1.0, "Bbmaj9", k, 0), (b - 1.0, b - 0.5, "Csus4", k, 0), (b - 0.5, b - 0.06, "C", k, 0)]
        elif k in ("groove", "final"):
            n = 0
            t = a
            while t < b - 1e-6:
                name = (LOOP if k == "groove" else ["Fadd9", "Bbmaj9"])[n % (4 if k == "groove" else 2)]
                out.append((t, min(t + 2.0, b), name, k, s.get("energy", "F")))
                t += 2.0
                n += 1
        elif k in ("breakdown", "dream"):
            out += [(a, max(a, b - 1.0), "Gm9", k, 0), (b - 1.0, b - 0.06, "Csus4", k, 0)]
    return [c for c in out if c[1] - c[0] > 0.05]


def build_music(m: dict, dur: float, transpose: int = 0):
    secs = m["sections"]
    pads, keys, low, drums = Bus(dur), Bus(dur), Bus(dur), Bus(dur)
    K, CL, HC, HO, SH, SN = kick(), clap(), hat(False), hat(True), shaker(), snare()
    kicks: list[float] = []
    T = lambda midi: mtof(midi + transpose)  # noqa: E731
    sec = lambda kind: [s for s in secs if s["kind"] == kind]  # noqa: E731

    # tension: the mess — a ticking clock, a nervous low pulse, a trembling pad, all growing
    for s in sec("tension"):
        a, b = s["from"], s["to"]
        n = int((b - a - 0.15) / 0.25) + 1
        for i in range(n):
            tk = a + i * 0.25
            x = (tk - a) / max(0.5, b - a)
            drums.add(clock_tick(2100 if i % 2 == 0 else 1550), tk, -22 + 6 * x, 0.25 if i % 2 else -0.25)
            low.add(lp(bass_note(T(38), 0.16), 380), tk, -9 + 4 * x)
        L = b - a
        intro = sum(pad_note(T(mm), L, att=0.5, rel=0.15, seed=mm) for mm in CH["Dm"][0])
        ti = tt(len(intro) / SR)
        intro = intro * (0.7 + 0.3 * np.sin(2 * np.pi * 8 * ti))[:, None] * np.minimum(1, ti / L + 0.4)[:, None]
        pads.add(lp(intro, 1300), a, -4, send=0.2)

    # chords, bass, arpeggio, lead
    first_bar = {s["from"] for s in secs}
    for ci, (a, b, name, kind, energy) in enumerate(chords_of(secs, dur)):
        notes, root = CH[name]
        if kind == "tension":
            continue
        last = b >= dur - 0.01
        att = 0.6 if (a in first_bar and kind in ("pickup", "breakdown", "dream")) else 0.08
        for mm in notes:
            pads.add(pad_note(T(mm), b - a + 0.04, att=att, rel=1.6 if last else 0.6, seed=ci * 10 + mm), a, -1, send=0.35)
        if kind == "groove" or (kind == "final" and energy == "F"):
            for st, ln, octv, vel in BASS:
                t0 = a + st * STEP
                if t0 < b - 1e-6:
                    low.add(bass_note(T(root + 12 * octv), ln * STEP), t0, -1 + 20 * np.log10(vel))
            for bar in range(max(1, int(round((b - a) / 2.0)))):
                arp = sorted(notes)
                for st, ni in ARP[(ci + bar) % 2]:
                    t0 = a + bar * 2.0 + st * STEP
                    if t0 < b - 1e-6:
                        keys.add(pluck(T(arp[ni] + 12), 0.2, bright=0.9), t0, -6 + (0 if st % 4 == 0 else -2.5), pan=(-0.28 if st % 3 else 0.28), send=0.3)
            if energy == "B" and name in LEAD:
                for st, mm, ln in LEAD[name]:
                    if a + st * STEP < b - 0.1:
                        keys.add(fm_bell(T(mm), ln * STEP + 0.6, ratio=2.0, index=1.0, idecay=0.15, decay=0.45), a + st * STEP, -15, pan=0.18, send=0.45)
        elif kind == "dream":
            arp = sorted(notes)
            for st in range(0, int((b - a) / STEP), 2):
                keys.add(fm_bell(T(arp[st // 2 % 4] + 24), 1.2, ratio=3.0, index=0.6, idecay=0.08, decay=0.5), a + st * STEP, -15, pan=(-0.3 if st % 4 else 0.3), send=0.55)
            low.add(lp(bass_note(T(root), b - a), 300), a, -5)
        elif kind == "breakdown":
            low.add(lp(bass_note(T(root), b - a), 260), a, -8)

    # pickup: a rising pluck run into the drop
    for s in sec("pickup"):
        for i, mm in enumerate([60, 65, 67, 72, 77, 79, 84]):
            keys.add(pluck(T(mm), 0.15, bright=1.2), s["to"] - 0.88 + i * 0.125, -16 + i * 1.3, pan=(-0.3 if i % 2 else 0.3), send=0.4)

    # drums
    grooves = [s for s in secs if s["kind"] == "groove"]
    finals = sec("final")
    fin_end = None
    if finals:
        f = finals[0]
        fin_end = min(f["from"] + 4.0, max(f["from"] + 2.0, f["to"] - 0.5))
    for s in grooves + ([{"from": finals[0]["from"], "to": fin_end, "energy": "F"}] if finals else []):
        a, b, g = s["from"], s["to"], s.get("energy", "A")
        t = a
        k = 0
        while t < b - 1e-6:
            fin = g == "F"
            kicks.append(t)
            drums.add(K, t, -2 - (2 if fin else 0))
            if k % 2 == 1:
                drums.add(CL, t, -9 - (2 if fin else 0), send=0.18)
            drums.add(HC, t + 2 * STEP, -15, pan=0.2)
            if g == "B":
                for st in (1, 3):
                    drums.add(HC, t + st * STEP, -23, pan=-0.25)
                if k % 4 == 3:
                    drums.add(HO, t + 2 * STEP, -19, pan=0.15)
            if (g == "A" and t - a >= 8.0) or g == "B":
                for st in range(4):
                    drums.add(SH, t + st * STEP, -24 + (2 if st == 2 else 0), pan=-0.35)
            t = round(t + BEAT, 6)
            k += 1
    # breakdown: a snare roll into the drop
    for s in sec("breakdown"):
        t0 = s["to"] - 1.0
        t = t0
        while t < s["to"] - 0.08:
            x = (t - t0) / 0.92
            drums.add(SN, t, -24 + 15 * x, send=0.15)
            t += STEP if t < t0 + 0.5 else STEP / 2
    # crashes and reverse cymbals on the drops; a small one where a contrast turns over
    for i, d in enumerate(m["drops"]):
        drums.add(crash(), d, -8 if i < 2 else -9, send=0.2)
        drums.add(reverse_cymbal(1.3 if i < 2 else 1.1), d - 0.03 - (1.3 if i < 2 else 1.1), -14, send=0.2)
    if m.get("muffle"):
        e = m["muffle"][1] + 0.03
        drums.add(crash(), e, -11, send=0.2)
        drums.add(reverse_cymbal(0.6), e - 0.63, -16, send=0.2)
    # the final chord
    if finals:
        for mm in (65, 72, 77, 81):
            keys.add(fm_bell(T(mm), 2.0, ratio=2.0, index=0.9, idecay=0.2, decay=0.8), fin_end, -12, send=0.5)
        for mm in CH["Fadd9"][0]:
            pads.add(pad_note(T(mm), max(0.5, dur - fin_end), att=0.08, rel=1.6, seed=mm), fin_end, -2, send=0.4)

    # filter automation
    pts_pad, pts_keys = [(0, 1300)], [(0, 9000)]
    for s in secs:
        a, b, k = s["from"], s["to"], s["kind"]
        if k == "tension":
            pts_pad += [(a, 1300), (b - 0.05, 1300)]
        elif k == "pickup":
            pts_pad += [(a, 600), (b - 0.1, 4200)]
        elif k == "groove":
            f = 2300 if s.get("energy") == "A" else 3000
            pts_pad += [(a, f), (b - 0.1, f)]
            pts_keys += [(a, 9000 if s.get("energy") == "A" else 11000), (b - 0.1, 9000 if s.get("energy") == "A" else 11000)]
        elif k == "breakdown":
            pts_pad += [(a, 700), (b - 0.1, 3600)]
            pts_keys += [(a, 1100), (b - 0.1, 6000)]
        elif k == "dream":
            pts_pad += [(a, 2200), (b - 0.1, 3200)]
        elif k == "final":
            pts_pad += [(a, 3200), (b, 2400)]
            pts_keys += [(a, 11000), (b, 11000)]
    pts_pad = sorted(pts_pad) + [(dur + 1, 2400)]
    pts_keys = sorted(pts_keys) + [(dur + 1, 11000)]
    pad_y = tv_filter(pads.y, auto(pts_pad))
    keys_y = tv_filter(keys.y, auto(pts_keys))

    def sidechain(depth, rel):
        g = np.ones(N(dur))
        s = tt(rel)
        shape = 1 - depth * np.where(s < 0.006, s / 0.006, 0.5 + 0.5 * np.cos(np.pi * np.clip((s - 0.006) / (rel - 0.006), 0, 1)))
        for k in kicks:
            i = N(k)
            j = min(i + len(shape), len(g))
            g[i:j] = np.minimum(g[i:j], shape[: j - i])
        return g[:, None]

    music = pad_y * sidechain(0.45, 0.3) + keys_y * sidechain(0.25, 0.22) + low.y * sidechain(0.7, 0.24) + drums.y
    send = pads.send * sidechain(0.45, 0.3) + keys.send + drums.send
    # contrast: the bed sinks behind a wall under sentence 1, then opens for sentence 2
    if m.get("muffle"):
        a, b = m["muffle"]
        cut = auto([(0, 60000), (a - 0.08, 60000), (a + 0.06, 420), (b - 0.32, 420), (b - 0.17, 1400), (b, 60000), (dur + 1, 60000)])
        music = tv_filter(music, cut, "lp", slope=2.5)
        send = tv_filter(send, cut, "lp", slope=2.5)
        music[N(a): N(b - 0.1)] *= db(-2.5)
    # silences: the bed stops for a beat of nothing before each drop, and for "Until now."
    gates = [tuple(g) for g in m["gates"]] + [(s["from"], s["to"]) for s in sec("silence")]
    for a, b in gates:
        i, j = N(a), N(b)
        ramp = np.linspace(1, 0, max(1, min(N(0.03), j - i)))
        music[i: i + len(ramp)] *= ramp[:, None]
        music[i + len(ramp): j] = 0
        send[i:j] *= 0
    return music, send


def sfx_bus(cues: list[dict], dur: float) -> Bus:
    cfg = json.loads((ROOT / "assets/sfx/library.json").read_text())
    bus = Bus(dur)
    send = {"notif": 0.18, "sparkle": 0.45, "chime": 0.4, "ding": 0.35, "twinkle": 0.45, "boom": 0.35, "impact": 0.22,
            "bloop": 0.2, "pop": 0.12, "whoosh": 0.15, "whooshSoft": 0.25, "shimmerWhoosh": 0.35, "riser": 0.15,
            "deflate": 0.2, "lift": 0.2, "drawUp": 0.2, "tick": 0.1, "send": 0.15}
    for c in cues:
        kind = c["sfx"]
        spec = {**cfg["kinds"][kind], **{k: c[k] for k in ("sample", "max", "lead", "align") if k in c}}
        x, start = library_cue(c["name"], c, spec, zlib.crc32(c["name"].encode()) % 100000)
        # level by loudness, so a long bell and a 5 ms click with the same gain feel alike; never past 0 dBFS
        x = x * min(db(-11.0 - max_momentary(x)), 1 / (np.max(np.abs(x)) + 1e-9))
        bus.add(x, start, c.get("gain", 0) + spec.get("trim", 0), c.get("pan", 0), send.get(kind, 0.08) * 0.5)
    return bus


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--stems", type=Path)
    args = ap.parse_args()
    proj = ROOT / "projects" / args.slug
    tl = json.loads((proj / "build/timeline.json").read_text())
    dur = float(tl["duration"])
    fade_at = dur - 0.7
    for b in tl["beats"]:
        if "fadeOut" in b["ev"]:
            fade_at = b["ev"]["fadeOut"]

    vo, sr = sf.read(ROOT / "public/projects" / args.slug / "vo.wav", always_2d=False)
    assert sr == SR
    vo = np.pad(vo, (0, max(0, N(dur) - len(vo))))[: N(dur)]
    silent = np.max(np.abs(vo)) < 1e-6
    if not silent:
        vo = vo * db(-16.5 - lufs(vo))
        vo = compress(vo)
        vo = vo * db(-16.5 - lufs(vo))
        vo = limiter(np.stack([vo, vo], axis=1), ceiling_db=-5.0, look=0.003, rel=0.05)[0][:, 0]
        vo = vo * db(-16.5 - lufs(vo))
    vo_st = np.stack([vo, vo], axis=1)
    # voice activity → ducking curve (looks ahead ~0.1 s, so the bed dips just before each phrase)
    env = signal.sosfilt(_sos("lowpass", 18), np.abs(vo))
    act = np.clip((20 * np.log10(np.maximum(env, 1e-9)) + 50) / 14, 0, 1)
    act = uniform_filter1d(maximum_filter1d(act, N(0.24)), N(0.14))[:, None]

    print("music…")
    music, music_send = build_music(tl["music"], dur, int(tl["music"].get("transpose", 0)))
    g = db(-23.0 - lufs(music))
    music, music_send = music * g, music_send * g
    print(f"sfx ({len(tl['cues'])} cues)…")
    sfx = sfx_bus(tl["cues"], dur)
    bed = (music + reverb(music_send) * 0.5) * db(-6.0) ** act
    fx = (sfx.y + reverb(sfx.send) * 0.55) * db(-4.0) ** act
    mix = vo_st + bed + fx

    t = tt(dur)
    fade = np.clip((dur - t) / max(0.1, dur - fade_at), 0, 1)
    mix *= (0.5 - 0.5 * np.cos(np.pi * fade))[:, None]

    target, trim = -14.0, 0.0
    base = db(target - lufs(mix))
    for _ in range(4):  # limiting costs a little loudness: push the pre-gain until the result lands on target
        lim, gr = limiter(mix * base * db(trim))
        err = target - lufs(lim)
        if abs(err) < 0.1:
            break
        trim += err
    mix = lim
    print(f"integrated {lufs(mix):.2f} LUFS · true peak {20 * np.log10(true_peak(mix)):.2f} dBTP · max GR {gr:.1f} dB")
    if not silent:
        print(f"vo {lufs(vo_st):.1f} · bed {lufs(bed):.1f} · sfx {lufs(fx):.1f} (pre-master)")
    out = ROOT / "public/projects" / args.slug / "mix.wav"
    sf.write(out, mix.astype(np.float32), SR, subtype="PCM_16")
    print("wrote", out)
    if args.stems:
        args.stems.mkdir(parents=True, exist_ok=True)
        for nm, y in (("vo", vo_st), ("bed", bed), ("sfx", fx)):
            sf.write(args.stems / f"{nm}.wav", y.astype(np.float32), SR, subtype="FLOAT")


if __name__ == "__main__":
    main()

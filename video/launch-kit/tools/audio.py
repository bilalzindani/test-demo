#!/usr/bin/env python3
"""The soundtrack: music built from the timeline's sections, library sound effects on its cues, the
cut voice track, and the mix and master.

Reads  projects/<slug>/build/timeline.json   music sections, drops, gates, muffle, cues
       public/projects/<slug>/vo.wav          the voice, cut and placed by tools/plan.py
Writes public/projects/<slug>/mix.wav         -14 LUFS integrated, -1.2 dBTP

The music is a score (SCORES below; the look picks one, a spec can override it) re-cut to every film by its
sections, on the 120 BPM bar grid the planner cuts to. Every score has the same parts; "bright" (written by ear
for the Penny explainer) plays them like this:
  tension    the problem: a ticking clock on eighths, a nervous low pulse, a trembling Dm pad
  silence    "Until now.": nothing but the boom of the cut
  pickup     the riser line: Bbmaj9 → Csus4 → C, the pad filter opening, a rising pluck run into the drop
  groove     the product: kick, clap, hats, an arpeggio and bass over Fadd9 · C/E · Dm9 · Bbmaj9 per bar;
             energy B (after the breakdown) adds hats, shaker and a bell melody
  breakdown  the bar before the dashboard: Gm9 → Csus4 under a low filter, a snare roll into the drop
  dream      the payoff: bell arpeggios on Gm9 → Csus4 over a held bass
  final      the end card: Fadd9 · Bbmaj9, a last F chord with bells, ringing out under the fade
The other scores change the chords, the instruments (mallet, electric piano, felt piano, saw), the groove
(half time, motorik, swung boom-bap, four on the floor with sixteenths, pop, brushes) and the tick of the
problem. Every drop gets a crash, a reverse cymbal into it and a short silence before it. The bed is ducked
-6 dB under the voice, the sound effects -4 dB; the look can swap sound effects for others (timeline "sfx").

    python3 tools/audio.py <slug> [--stems DIR]
"""
from __future__ import annotations

import argparse
import json
import sys
import zlib
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import maximum_filter1d, uniform_filter1d

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dsp  # noqa: E402
from dsp import (  # noqa: E402
    ROOT, SR, Bus, N, _sos, auto, bass_note, clap, clock_tick, compress, crackle, crash, db, epiano, felt, fm_bell, hat,
    kick, kick_soft, library_cue, limiter, loudest_at, lp, lufs, mallet, max_momentary, mtof, pad_note, pluck, reverb,
    reverse_cymbal, rim, saw_pluck, sfx_blip, sfx_clack, shaker, snare, true_peak, tt, tv_filter,
)

BEAT, STEP = 0.5, 0.125

# ───────────────────────────── scores ─────────────────────────────
# A score is the film's music: its chords and how every part is played. "bright" is the arrangement written by ear
# for Penny; the others go with the looks in tools/looks.json (a look names its score, a spec can override it). All
# share the 120 BPM bar grid the planner cuts to, and the same sections; a spec can transpose.
# Drum layers: (sound, 16 steps over one bar, gain dB, pan, reverb send, when, gain offset on the end card).
#   step marks: x hit · X accent (+2 dB) · o ghost (−5 dB) · . rest
#   when: * always · AB in the groove, not on the end card · B only after the breakdown · A8B in A after 8 s, and B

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
EIGHTHS = lambda pat: [(2 * i, n) for i, n in enumerate(pat)]  # noqa: E731

FOUR = [("kick", "x...x...x...x...", -2, 0, 0, "*", -2), ("clap", "....x.......x...", -9, 0, 0.18, "*", -2),
        ("hat", "..x...x...x...x.", -15, 0.2, 0, "*", 0), ("hat", ".x.x.x.x.x.x.x.x", -23, -0.25, 0, "B", 0),
        ("open", "..............x.", -19, 0.15, 0, "B", 0), ("shaker", "xxXxxxXxxxXxxxXx", -24, -0.35, 0, "A8B", 0)]
HALF = [("kick_soft", "x.........x.....", -3, 0, 0, "*", -2), ("rim", "........x.......", -12, 0.1, 0.25, "*", -2),
        ("hat", "x.x.x.x.x.x.x.x.", -21, 0.2, 0, "*", 0), ("hat", ".o.o.o.o.o.o.o.o", -24, -0.25, 0, "B", 0),
        ("shaker", "xxXxxxXxxxXxxxXx", -27, -0.35, 0, "B", 0)]
MOTORIK = [("kick", "x.......x.x.....", -3, 0, 0, "*", -2), ("snare", "....x.......x...", -11, 0, 0.12, "*", -2),
           ("hat", "x.x.x.x.x.x.x.x.", -17, 0.2, 0, "*", 0), ("shaker", "xxXxxxXxxxXxxxXx", -25, -0.35, 0, "A8B", 0),
           ("open", "......x.......x.", -21, 0.15, 0, "B", 0)]
BREAK = [("kick_soft", "x......x..x.....", -2, 0, 0, "*", -2), ("snare", "....x.......x...", -9, 0, 0.15, "*", -2),
         ("hat", "x.x.x.x.x.x.x.x.", -19, 0.2, 0, "*", 0), ("hat", "...o.......o....", -22, -0.2, 0, "B", 0),
         ("rim", "..........x.....", -20, 0.3, 0.1, "B", 0)]
SYNTH = [("kick", "x...x...x...x...", -2, 0, 0, "*", -2), ("clap", "....x.......x...", -10, 0, 0.2, "*", -2),
         ("hat", "..x...x...x...x.", -15, 0.2, 0, "*", 0), ("hat", "xx.xxx.xxx.xxx.x", -25, -0.25, 0, "AB", 0),
         ("open", "..x...x...x...x.", -22, 0.15, 0, "B", 0)]
POP = [("kick", "x...x...x...x...", -2, 0, 0, "*", -2), ("clap", "....x.......x...", -8, 0, 0.18, "*", -2),
       ("snare", "....x.......x...", -14, 0, 0.1, "*", -2), ("clap", "...........x....", -17, 0.2, 0.1, "B", 0),
       ("hat", "..x...x...x...x.", -15, 0.2, 0, "*", 0), ("shaker", "xxXxxxXxxxXxxxXx", -23, -0.35, 0, "AB", 0)]
TRAP = [("kick", "x......x..x.....", -2, 0, 0, "*", -2), ("clap", "........x.......", -7, 0, 0.2, "*", -2),
        ("snare", "........x.......", -13, 0, 0.12, "*", -2), ("hat", "x.x.x.x.x.x.xXx.", -18, 0.2, 0, "*", 0),
        ("hat", ".............x.x", -23, -0.25, 0, "B", 0), ("open", "......x.......x.", -22, -0.15, 0, "B", 0),
        ("rim", "...x......x.....", -21, 0.3, 0.1, "AB", 0)]
BRUSH = [("kick_soft", "x.......x.......", -6, 0, 0, "*", -2), ("rim", "....x.......x...", -16, 0.15, 0.25, "*", -2),
         ("shaker", "x.xXx.xXx.xXx.xX", -24, -0.3, 0.05, "*", 0), ("hat", "..x...x...x...x.", -25, 0.25, 0, "B", 0)]

SCORES: dict[str, dict] = {
    "bright": dict(
        about="Penny's: F major, plucked arpeggios over Fadd9 · C/E · Dm9 · Bbmaj9, four on the floor, a bell melody after the breakdown.",
        chords=CH, tension="Dm", pickup=["Bbmaj9", "Csus4", "C"], loop=LOOP, low=["Gm9", "Csus4"], final=["Fadd9", "Bbmaj9"], end="Fadd9",
        pad={"level": -1, "A": 2300, "B": 3000}, bass={"pattern": BASS, "level": -1},
        arp={"voice": "pluck", "d": 0.2, "oct": 12, "pattern": ARP, "level": -6},
        lead={"voice": "bell", "map": LEAD, "level": -15}, dream={"voice": "bell3", "oct": 24, "level": -15},
        run={"voice": "pluckhi", "notes": [60, 65, 67, 72, 77, 79, 84]}, bells={"voice": "bellend", "notes": [65, 72, 77, 81]},
        tick="clock", drums=FOUR, crash=0),
    "night": dict(
        about="Dark and spacious, for the keynote look: D minor, a soft mallet arpeggio, a sub pulsing on eighths, a half-time soft kick and rim, a sparse bell.",
        chords={"Dm": ([50, 53, 57, 64], 38), "Dm9": ([53, 57, 60, 64], 38), "Bbmaj7": ([53, 57, 58, 62], 34), "Gm9": ([50, 53, 57, 58], 43),
                "Asus": ([52, 57, 62, 64], 33), "A": ([49, 52, 57, 64], 33)},
        tension="Dm", pickup=["Bbmaj7", "Asus", "A"], loop=["Dm9", "Bbmaj7", "Gm9", "Asus"], low=["Gm9", "Asus"], final=["Dm9", "Bbmaj7"], end="Dm9",
        pad={"level": -3, "A": 1400, "B": 1900}, bass={"pattern": [(2 * i, 1.6, 0, 1.0 if i % 2 == 0 else 0.7) for i in range(8)], "lp": 320, "level": -2},
        arp={"voice": "mallet", "d": 0.3, "oct": 12, "pattern": [EIGHTHS([0, 1, 2, 3, 2, 1, 2, 3]), EIGHTHS([3, 2, 1, 0, 1, 2, 3, 2])], "level": -8},
        lead={"voice": "bell", "motif": [(0, 3, 6), (8, 2, 4), (12, 1, 4)], "oct": 24, "level": -17},
        dream={"voice": "mallet", "oct": 24, "level": -12}, run={"voice": "mallet"}, bells={"voice": "mallet"},
        tick="rim", drums=HALF, crash=-4),
    "motorik": dict(
        about="Motorik, for the swiss look: a straight driving beat, root and octave bass on eighths, a mallet ostinato, chords that barely move.",
        chords={"Dm": ([50, 53, 57, 64], 38), "Fadd9": ([53, 57, 60, 67], 41), "Dm7": ([50, 53, 57, 60], 38), "Bbmaj7#11": ([52, 53, 57, 62], 34),
                "Csus4": ([53, 55, 60, 65], 36), "C": ([52, 55, 60, 64], 36)},
        tension="Dm", pickup=["Bbmaj7#11", "Csus4", "C"], loop=["Fadd9", "Fadd9", "Dm7", "Bbmaj7#11"], low=["Dm7", "Csus4"], final=["Fadd9", "Bbmaj7#11"], end="Fadd9",
        pad={"level": -9, "A": 1800, "B": 2400}, bass={"pattern": [(2 * i, 1.7, i % 2, 1.0 if i % 2 == 0 else 0.8) for i in range(8)], "lp": 900, "level": -2},
        arp={"voice": "mallet", "d": 0.2, "oct": 12, "pattern": [EIGHTHS([0, 2, 1, 3, 0, 2, 1, 3])], "level": -7},
        lead={"voice": "mallet", "motif": [(1, 3, 1), (5, 2, 1), (9, 3, 1), (13, 1, 1)], "oct": 24, "level": -16},
        dream={"voice": "mallet", "oct": 24, "level": -12}, run={"voice": "mallet"}, bells={"voice": "mallet"},
        tick="clack", drums=MOTORIK, crash=-2),
    "lofi": dict(
        about="Lo-fi, for the riso look: ii–V–I–vi jazz chords on an electric piano, a swung boom-bap on a dusty kit, a round bass, vinyl crackle.",
        chords={"Dm9": ([53, 57, 60, 64], 38), "Gm9": ([53, 57, 58, 62], 43), "C13": ([52, 57, 58, 62], 36), "Fmaj9": ([52, 55, 57, 60], 41),
                "Bbmaj9": ([53, 57, 60, 62], 34), "C": ([52, 55, 60, 64], 36)},
        tension="Dm9", pickup=["Bbmaj9", "C13", "C"], loop=["Gm9", "C13", "Fmaj9", "Dm9"], low=["Gm9", "C13"], final=["Fmaj9", "Bbmaj9"], end="Fmaj9",
        pad={"level": -13, "A": 1500, "B": 1800}, bass={"pattern": [(0, 5, 0, 1.0), (6, 1.5, 0, 0.7), (10, 4, 0, 0.9), (14, 1.5, 1, 0.6)], "lp": 420, "level": -1},
        comp={"voice": "epiano", "hits": [(0, 5), (6, 2), (10, 5)], "level": -9, "strum": 0.012},
        lead={"voice": "epiano", "motif": [(2, 3, 3), (6, 2, 2), (10, 1, 4)], "oct": 12, "level": -14},
        dream={"voice": "epiano", "oct": 12, "level": -11}, run={"voice": "epiano"}, bells={"voice": "epiano"},
        tick="rim", drums=BREAK, swing8=0.05, dusty=True, crackle=-31, crash=-6),
    "synth": dict(
        about="Synth pulse, for the HUD look: D minor i–VI–III–VII, a sixteenth-note saw arpeggio, octave bass on eighths, four on the floor with sixteenth hats, a saw lead.",
        chords={"Dm": ([50, 53, 57, 62], 38), "Bb": ([50, 53, 58, 62], 34), "F": ([48, 53, 57, 60], 41), "C": ([48, 52, 55, 60], 36), "Csus4": ([48, 53, 55, 60], 36)},
        tension="Dm", pickup=["Bb", "Csus4", "C"], loop=["Dm", "Bb", "F", "C"], low=["Bb", "Csus4"], final=["Dm", "Bb"], end="Dm",
        pad={"level": -4, "A": 2000, "B": 2800}, bass={"pattern": [(2 * i, 1.5, i % 2, 1.0 if i % 2 == 0 else 0.75) for i in range(8)], "level": -2},
        arp={"voice": "saw", "d": 0.1, "oct": 12, "pattern": [[(i, [0, 1, 2, 3, 2, 1, 2, 3][i % 8]) for i in range(16)]], "level": -12},
        lead={"voice": "saw", "motif": [(0, 3, 3), (3, 2, 3), (6, 3, 2), (8, 1, 4), (12, 2, 4)], "oct": 24, "level": -16},
        dream={"voice": "saw", "oct": 24, "level": -15}, run={"voice": "saw"}, bells={"voice": "saw"},
        tick="blip", drums=SYNTH, crash=-1),
    "pop": dict(
        about="Bright pop, for the colour-block look: I–V–vi–IV in F, a bouncing octave bass, plucks, a bell hook after the breakdown, claps doubled with a snare.",
        chords={"Dm": ([50, 53, 57, 64], 38), "F": ([53, 57, 60, 65], 41), "C": ([52, 55, 60, 64], 36), "Dmin": ([53, 57, 62, 65], 38),
                "Bb": ([53, 58, 62, 65], 34), "Gm7": ([53, 55, 58, 62], 43), "Csus4": ([53, 55, 60, 65], 36)},
        tension="Dm", pickup=["Bb", "Csus4", "C"], loop=["F", "C", "Dmin", "Bb"], low=["Gm7", "Csus4"], final=["F", "Bb"], end="F",
        pad={"level": -5, "A": 2600, "B": 3400},
        bass={"pattern": [(0, 1.5, 0, 1), (3, 1, 1, 0.7), (4, 1.5, 0, 0.9), (7, 1, 1, 0.7), (8, 1.5, 0, 1), (11, 1, 1, 0.7), (12, 1.5, 0, 0.9), (14, 1, 1, 0.8)], "level": -1},
        arp={"voice": "pluck", "d": 0.18, "oct": 12, "pattern": [[(0, 0), (2, 1), (3, 2), (6, 3), (8, 2), (10, 1), (11, 2), (14, 3)]], "level": -7},
        lead={"voice": "bell", "motif": [(0, 2, 2), (2, 3, 2), (4, 2, 2), (6, 1, 2), (8, 3, 4), (12, 2, 2), (14, 1, 2)], "oct": 24, "level": -14},
        dream={"voice": "bell3", "oct": 24, "level": -15}, run={"voice": "pluckhi"}, bells={"voice": "bellend"},
        tick="clock", drums=POP, crash=0),
    "luxe": dict(
        about="Dark luxury, for black-and-gold product reels: D minor i–VI–iv–V, glassy bells over a long 808 sub, half-time trap drums (kick, clap on three, sixteenth hats), a watch ticking in the intro.",
        chords={"Dm9": ([53, 57, 60, 64], 38), "Bbmaj7": ([53, 57, 58, 62], 34), "Gm9": ([50, 53, 57, 58], 43), "Asus": ([52, 57, 62, 64], 33),
                "A": ([49, 52, 57, 64], 33), "Dm": ([50, 53, 57, 62], 38)},
        tension="Dm", pickup=["Bbmaj7", "Asus", "A"], loop=["Dm9", "Bbmaj7", "Gm9", "A"], low=["Gm9", "Asus"], final=["Dm9", "Bbmaj7"], end="Dm9",
        pad={"level": -5, "A": 1600, "B": 2300}, bass={"pattern": [(0, 6, 0, 1.0), (7, 1.5, 0, 0.8), (10, 5.5, 0, 0.92)], "lp": 230, "level": -1},
        arp={"voice": "bell", "d": 0.25, "oct": 12, "pattern": [[(0, 0), (3, 1), (6, 2), (8, 3), (11, 2), (14, 1)], [(0, 3), (3, 2), (6, 1), (8, 0), (11, 1), (14, 2)]], "level": -12},
        lead={"voice": "bell", "motif": [(0, 3, 4), (6, 2, 2), (8, 1, 6)], "oct": 24, "level": -16},
        dream={"voice": "bell3", "oct": 24, "level": -15}, run={"voice": "pluckhi", "notes": [62, 65, 69, 74, 77, 81, 86]},
        bells={"voice": "bellend", "notes": [62, 69, 74, 77]},
        tick="clock", drums=TRAP, crash=0),
    "keys": dict(
        about="Felt keys, for the editorial look: a felt piano on warm seventh chords, a soft sub, brushes (shaker, rim, a soft kick), a piano line after the breakdown.",
        chords={"Dm9": ([53, 57, 60, 64], 38), "Fmaj9": ([52, 55, 57, 60], 41), "Am7": ([52, 55, 60, 64], 33), "Bbmaj9": ([53, 57, 60, 62], 34),
                "Csus4": ([53, 55, 60, 65], 36), "C": ([52, 55, 60, 64], 36)},
        tension="Dm9", pickup=["Bbmaj9", "Csus4", "C"], loop=["Fmaj9", "Am7", "Bbmaj9", "Csus4"], low=["Dm9", "Csus4"], final=["Fmaj9", "Bbmaj9"], end="Fmaj9",
        pad={"level": -10, "A": 1600, "B": 2000}, bass={"pattern": [(0, 7.5, 0, 0.9), (8, 7.5, 0, 0.75)], "lp": 300, "level": -3},
        arp={"voice": "felt", "d": 0.35, "oct": 12, "pattern": [[(0, 0), (3, 2), (6, 1), (8, 3), (11, 2), (14, 1)]], "level": -12, "when": "B"},
        comp={"voice": "felt", "hits": [(0, 7), (8, 7)], "level": -8, "strum": 0.018},
        lead={"voice": "felt", "motif": [(0, 3, 4), (6, 2, 2), (8, 1, 6)], "oct": 24, "level": -13},
        dream={"voice": "felt", "oct": 24, "level": -11}, run={"voice": "felt"}, bells={"voice": "felt"},
        tick="rim", drums=BRUSH, crash=-7),
}

_BRIGHT_VOICES = {"pluck", "pluckhi", "bell", "bell3", "bellend"}


@lru_cache(maxsize=8192)
def _voice(kind: str, f: float, d: float) -> np.ndarray:
    if kind == "pluck":
        return pluck(f, d, bright=0.9)
    if kind == "pluckhi":
        return pluck(f, d, bright=1.2)
    if kind == "bell":
        return fm_bell(f, d + 0.6, ratio=2.0, index=1.0, idecay=0.15, decay=0.45)
    if kind == "bell3":
        return fm_bell(f, 1.2, ratio=3.0, index=0.6, idecay=0.08, decay=0.5)
    if kind == "bellend":
        return fm_bell(f, 2.0, ratio=2.0, index=0.9, idecay=0.2, decay=0.8)
    y = {"mallet": mallet, "epiano": epiano, "felt": felt, "saw": saw_pluck}[kind](f, d)
    return y * _trim(kind)


@lru_cache(maxsize=16)
def _trim(kind: str) -> float:
    """Level a new voice to the pluck's loudness on the same note, so swapping instruments keeps the balance."""
    ref = pluck(440.0, 0.3, bright=0.9)
    y = {"mallet": mallet, "epiano": epiano, "felt": felt, "saw": saw_pluck}[kind](440.0, 0.3)
    return float(np.sqrt(np.mean(ref ** 2)) / (np.sqrt(np.mean(y[: len(ref)] ** 2)) + 1e-9))


def voice(kind: str, f: float, d: float) -> np.ndarray:
    return _voice(kind, round(float(f), 3), round(float(d), 3))


def tick_sound(kind: str, i: int) -> np.ndarray:
    """The ticking of the problem section."""
    if kind == "clock":
        return clock_tick(2100 if i % 2 == 0 else 1550)
    y = {"rim": lambda: rim(8 + i % 3) * (1 if i % 2 == 0 else 0.7),
         "blip": lambda: sfx_blip({"pitch": 0 if i % 2 == 0 else -5}, 1),
         "clack": lambda: sfx_clack({"pitch": 0 if i % 2 == 0 else -3}, i % 5)}[kind]()
    return y * (np.max(np.abs(clock_tick(2100))) / (np.max(np.abs(y)) + 1e-9))


def drum_kit(S: dict) -> dict[str, np.ndarray]:
    k = {"kick": kick(), "kick_soft": kick_soft(), "clap": clap(), "snare": snare(), "rim": rim(), "hat": hat(False), "open": hat(True), "shaker": shaker()}
    if S.get("dusty"):
        k = {n: lp(y, 5200) for n, y in k.items()}
    return k


def chords_of(sections: list[dict], dur: float, S: dict) -> list[tuple[float, float, str, str, float]]:
    """(from, to, chord, section kind, section energy) for the whole film."""
    out = []
    p0, p1, p2 = S["pickup"]
    for s in sections:
        a, b, k = s["from"], s["to"], s["kind"]
        if k == "tension":
            out.append((a, b, S["tension"], k, 0))
        elif k == "pickup":
            out += [(a, b - 1.0, p0, k, 0), (b - 1.0, b - 0.5, p1, k, 0), (b - 0.5, b - 0.06, p2, k, 0)]
        elif k in ("groove", "final"):
            seq = S["loop"] if k == "groove" else S["final"]
            n, t = 0, a
            while t < b - 1e-6:
                out.append((t, min(t + 2.0, b), seq[n % len(seq)], k, s.get("energy", "F")))
                t += 2.0
                n += 1
        elif k in ("breakdown", "dream"):
            out += [(a, max(a, b - 1.0), S["low"][0], k, 0), (b - 1.0, b - 0.06, S["low"][1], k, 0)]
    return [c for c in out if c[1] - c[0] > 0.05]


def _tones(notes: list[int], idx: int, oct_: int) -> int:
    v = sorted(notes)
    return v[idx % len(v)] + 12 * (idx // len(v)) + oct_


def _run(S: dict) -> list[int]:
    if "notes" in S["run"]:
        return S["run"]["notes"]
    pcs = {n % 12 for n in S["chords"][S["pickup"][2]][0]}
    out, n = [], 57
    while len(out) < 7:
        if n % 12 in pcs:
            out.append(n)
        n += 1
    return out


def _active(when: str, energy: str, since: float) -> bool:
    return when == "*" or (when == "AB" and energy in ("A", "B")) or (when == "B" and energy == "B") or (when == "A8B" and ((energy == "A" and since >= 8.0) or energy == "B"))


def build_music(m: dict, dur: float, transpose: int = 0, score: str = "bright"):
    S = SCORES.get(score) or SCORES["bright"]
    C = S["chords"]
    secs = m["sections"]
    pads, keys, low, drums = Bus(dur), Bus(dur), Bus(dur), Bus(dur)
    KIT = drum_kit(S)
    kicks: list[float] = []
    T = lambda midi: mtof(midi + transpose)  # noqa: E731
    sec = lambda kind: [s for s in secs if s["kind"] == kind]  # noqa: E731
    bass_lp = S["bass"].get("lp")
    bassv = (lambda f, d: lp(bass_note(f, d), bass_lp)) if bass_lp else bass_note  # noqa: E731
    sw = lambda st: S.get("swing8", 0.0) if st % 4 == 2 else S.get("swing16", 0.0) if st % 2 == 1 else 0.0  # noqa: E731

    # tension: the mess — a ticking, a nervous low pulse, a trembling pad, all growing
    tv, troot = C[S["tension"]]
    for s in sec("tension"):
        a, b = s["from"], s["to"]
        n = int((b - a - 0.15) / 0.25) + 1
        for i in range(n):
            tk = a + i * 0.25
            x = (tk - a) / max(0.5, b - a)
            drums.add(tick_sound(S["tick"], i), tk, -22 + 6 * x, 0.25 if i % 2 else -0.25)
            low.add(lp(bass_note(T(troot), 0.16), 380), tk, -9 + 4 * x)
        L = b - a
        intro = sum(pad_note(T(mm), L, att=0.5, rel=0.15, seed=mm) for mm in tv)
        ti = tt(len(intro) / SR)
        intro = intro * (0.7 + 0.3 * np.sin(2 * np.pi * 8 * ti))[:, None] * np.minimum(1, ti / L + 0.4)[:, None]
        pads.add(lp(intro, 1300), a, -4 + (S["pad"]["level"] + 1) * 0.5, send=0.2)

    # chords, bass, arpeggio, comping, lead
    first_bar = {s["from"] for s in secs}
    arp, comp, lead, dream = S.get("arp"), S.get("comp"), S.get("lead"), S["dream"]
    for ci, (a, b, name, kind, energy) in enumerate(chords_of(secs, dur, S)):
        notes, root = C[name]
        if kind == "tension":
            continue
        last = b >= dur - 0.01
        att = 0.6 if (a in first_bar and kind in ("pickup", "breakdown", "dream")) else 0.08
        for mm in notes:
            pads.add(pad_note(T(mm), b - a + 0.04, att=att, rel=1.6 if last else 0.6, seed=ci * 10 + mm), a, S["pad"]["level"], send=0.35)
        if kind == "groove" or (kind == "final" and energy == "F"):
            for st, ln, octv, vel in S["bass"]["pattern"]:
                t0 = a + st * STEP
                if t0 < b - 1e-6:
                    low.add(bassv(T(root + 12 * octv), ln * STEP), t0, S["bass"]["level"] + 20 * np.log10(vel))
            bars = max(1, int(round((b - a) / 2.0)))
            if arp and (arp.get("when", "*") == "*" or energy == "B"):
                for bar in range(bars):
                    for st, ni in arp["pattern"][(ci + bar) % len(arp["pattern"])]:
                        t0 = a + bar * 2.0 + st * STEP + sw(st)
                        if t0 < b - 1e-6:
                            keys.add(voice(arp["voice"], T(_tones(notes, ni, arp["oct"])), arp["d"]), t0, arp["level"] + (0 if st % 4 == 0 else -2.5),
                                     pan=(-0.28 if st % 3 else 0.28), send=0.3)
            if comp:
                for bar in range(bars):
                    for st, ln in comp["hits"]:
                        t0 = a + bar * 2.0 + st * STEP + sw(st)
                        if t0 < b - 1e-6:
                            for j, mm in enumerate(sorted(notes)):
                                keys.add(voice(comp["voice"], T(mm), ln * STEP), t0 + j * comp["strum"], comp["level"] - (0 if st == 0 else 2),
                                         pan=(j - 1.5) * 0.16, send=0.35)
            if energy == "B" and lead:
                if "map" in lead:
                    for st, mm, ln in lead["map"].get(name, []):
                        if a + st * STEP < b - 0.1:
                            keys.add(voice(lead["voice"], T(mm), ln * STEP), a + st * STEP, lead["level"], pan=0.18, send=0.45)
                else:
                    for st, idx, ln in lead["motif"]:
                        if a + st * STEP < b - 0.1:
                            keys.add(voice(lead["voice"], T(_tones(notes, idx, lead["oct"])), ln * STEP), a + st * STEP + sw(st), lead["level"], pan=0.18, send=0.45)
        elif kind == "dream":
            v = sorted(notes)
            for st in range(0, int((b - a) / STEP), 2):
                keys.add(voice(dream["voice"], T(v[st // 2 % len(v)] + dream["oct"]), 0.3), a + st * STEP, dream["level"], pan=(-0.3 if st % 4 else 0.3), send=0.55)
            low.add(lp(bass_note(T(root), b - a), 300), a, -5)
        elif kind == "breakdown":
            low.add(lp(bass_note(T(root), b - a), 260), a, -8)

    # pickup: a rising run into the drop
    for s in sec("pickup"):
        for i, mm in enumerate(_run(S)):
            keys.add(voice(S["run"]["voice"], T(mm), 0.15), s["to"] - 0.88 + i * 0.125, -16 + i * 1.3, pan=(-0.3 if i % 2 else 0.3), send=0.4)

    # drums
    grooves = [s for s in secs if s["kind"] == "groove"]
    finals = sec("final")
    fin_end = None
    if finals:
        f = finals[0]
        fin_end = min(f["from"] + 4.0, max(f["from"] + 2.0, f["to"] - 0.5))
    for s in grooves + ([{"from": finals[0]["from"], "to": fin_end, "energy": "F"}] if finals else []):
        a, b, g = s["from"], s["to"], s.get("energy", "A")
        t, k = a, 0
        while t < b - 1e-6:
            for snd, ptn, gain, pan, send, when, fin in S["drums"]:
                if not _active(when, g, t - a):
                    continue
                for st in range(4):
                    c = ptn[(k * 4 + st) % 16]
                    if c == ".":
                        continue
                    te = t + st * STEP + sw(st)
                    drums.add(KIT[snd], te, gain + {"X": 2, "o": -5}.get(c, 0) + (fin if g == "F" else 0), pan, send)
                    if snd.startswith("kick"):
                        kicks.append(te)
            t = round(t + BEAT, 6)
            k += 1
    # breakdown: a snare roll into the drop
    for s in sec("breakdown"):
        t0 = s["to"] - 1.0
        t = t0
        while t < s["to"] - 0.08:
            x = (t - t0) / 0.92
            drums.add(KIT["snare"], t, -24 + 15 * x, send=0.15)
            t += STEP if t < t0 + 0.5 else STEP / 2
    # crashes and reverse cymbals on the drops; a small one where a contrast turns over
    cr = S.get("crash", 0)
    for i, d in enumerate(m["drops"]):
        drums.add(crash(), d, (-8 if i < 2 else -9) + cr, send=0.2)
        drums.add(reverse_cymbal(1.3 if i < 2 else 1.1), d - 0.03 - (1.3 if i < 2 else 1.1), -14 + cr, send=0.2)
    if m.get("muffle"):
        e = m["muffle"][1] + 0.03
        drums.add(crash(), e, -11 + cr, send=0.2)
        drums.add(reverse_cymbal(0.6), e - 0.63, -16 + cr, send=0.2)
    # the final chord
    if finals:
        ev, _ = C[S["end"]]
        bells = S["bells"]
        for mm in bells.get("notes") or [n + 12 for n in sorted(ev)]:
            keys.add(voice(bells["voice"], T(mm), 1.5), fin_end, -12, send=0.5)
        for mm in ev:
            pads.add(pad_note(T(mm), max(0.5, dur - fin_end), att=0.08, rel=1.6, seed=mm), fin_end, S["pad"]["level"] - 1, send=0.4)
    if S.get("crackle"):
        drums.add(crackle(dur), 0, S["crackle"])

    # filter automation
    pts_pad, pts_keys = [(0, 1300)], [(0, 9000)]
    for s in secs:
        a, b, k = s["from"], s["to"], s["kind"]
        if k == "tension":
            pts_pad += [(a, 1300), (b - 0.05, 1300)]
        elif k == "pickup":
            pts_pad += [(a, 600), (b - 0.1, 4200)]
        elif k == "groove":
            f = S["pad"]["A"] if s.get("energy") == "A" else S["pad"]["B"]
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


def sfx_bus(cues: list[dict], dur: float, flavour: dict | None = None) -> Bus:
    """The sound effects. `flavour` is the look's swap map (looks.json "sfx"): a kind → another library sample, or
    → "synth:<name>" for one of the short synthesized effects in dsp.py (sfx_<name>)."""
    cfg = json.loads((ROOT / "assets/sfx/library.json").read_text())
    flavour = flavour or {}
    bus = Bus(dur)
    send = {"notif": 0.18, "sparkle": 0.45, "chime": 0.4, "ding": 0.35, "twinkle": 0.45, "boom": 0.35, "impact": 0.22,
            "bloop": 0.2, "pop": 0.12, "whoosh": 0.15, "whooshSoft": 0.25, "shimmerWhoosh": 0.35, "riser": 0.15,
            "deflate": 0.2, "lift": 0.2, "drawUp": 0.2, "tick": 0.1, "send": 0.15}
    for c in cues:
        kind = c["sfx"]
        spec = {**cfg["kinds"][kind], **{k: c[k] for k in ("sample", "max", "lead", "align") if k in c}}
        seed = zlib.crc32(c["name"].encode()) % 100000
        swap = flavour.get(kind) if "sample" not in c else None
        if swap and swap.startswith("synth:"):
            x = getattr(dsp, "sfx_" + swap[6:])(c, seed)
            start = c["t"] + spec.get("lead", 0.1) - loudest_at(x) if spec.get("align") == "peak" else c["t"]
        else:
            if swap:
                spec = {**spec, "sample": swap}
            x, start = library_cue(c["name"], c, spec, seed)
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

    score = tl["music"].get("score", "bright")
    print(f"music ({score})…")
    music, music_send = build_music(tl["music"], dur, int(tl["music"].get("transpose", 0)), score)
    g = db(-23.0 - lufs(music))
    music, music_send = music * g, music_send * g
    print(f"sfx ({len(tl['cues'])} cues)…")
    sfx = sfx_bus(tl["cues"], dur, tl.get("sfx"))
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

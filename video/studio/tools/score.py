#!/usr/bin/env python3
"""Generate a royalty-free music bed with an editor's structure: intro, build, a stop, the drop, an outro.

Use it when the edit has no song yet (a draft, a demo, or a client who will license music later). Every edit in
the library is cut to a song whose structure the cuts follow, so the bed is built to the same plan: a quiet intro,
a build with a riser and a snare roll, one silent beat (the stop) and the drop on a downbeat.

    python3 tools/score.py <kind> <out.wav> [--bpm N] [--bars intro,build,drop,outro] [--key A] [--seed N]

Kinds (one per edit style, see styles.json):

    phonk    cowbell riff, distorted 808, half-time trap drums with hat rolls       (kinetic, 140 BPM)
    drill    dark lofi-drill under a voiceover: filtered minor piano, vinyl crackle, sliding 808s, half-time
             snare, 16th hats with triplet rolls                                     (essay, archive, founder, 144 BPM)
    pulse    felt piano chords, soft kick and rim, a sub pulse; a gentler documentary bed  (104 BPM)
    bounce   major-key plucks and bells, claps on 2 and 4, a bouncing bass          (joy, 118 BPM)
    epic     string pads, toms, a braam on the drop, impacts on the downbeats       (cinematic, 90 BPM)

Writes the wav (48 kHz stereo, −14 LUFS, −1 dBTP) and <out>.grid.json: bpm, beats, downbeats, sections with their
energy, the drop and the stop. The studio's planner reads the grid instead of guessing it from the audio.
Built from the instruments in tools/dsp.py (taken from the SaaS launch kit, tuned by ear there).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf

import dsp
from dsp import N, SR, Bus, bass_note, clap, crackle, crash, epiano, felt, fm_bell, hat, hp, kick, kick_soft, lp, bp
from dsp import mtof, noise, pad_note, pluck, reverse_cymbal, rim, shaker, snare, tom, tt, fade_tail

NOTES = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
DEFAULTS = {
    "phonk": {"bpm": 140, "bars": [4, 4, 8, 2], "key": "C#", "minor": True},
    "drill": {"bpm": 144, "bars": [4, 4, 12, 2], "key": "F#", "minor": True},
    "pulse": {"bpm": 104, "bars": [4, 4, 8, 2], "key": "D", "minor": True},
    "bounce": {"bpm": 122, "bars": [4, 4, 8, 2], "key": "F", "minor": False},
    "epic": {"bpm": 90, "bars": [4, 4, 6, 2], "key": "D", "minor": True},
}
MINOR_PROG = [0, 8, 3, 10]   # i – VI – III – VII
MAJOR_PROG = [0, 7, 9, 5]    # I – V – vi – IV


# ---------------------------------------------------------------- extra instruments

def cowbell(f: float, d: float = 0.18) -> np.ndarray:
    """The phonk cowbell: two square-ish partials a fifth-plus apart, band-passed, short and metallic."""
    t = tt(d + 0.15)
    y = np.sign(np.sin(2 * np.pi * f * t)) + 0.8 * np.sign(np.sin(2 * np.pi * f * 1.48 * t))
    y = bp(y, f * 0.9, f * 4.5) * np.exp(-t / 0.09) * np.minimum(t / 0.001, 1)
    return fade_tail(0.35 * y, 0.03)


def sub808(f: float, d: float, glide_from: float | None = None) -> np.ndarray:
    t = tt(d + 0.08)
    fr = f if glide_from is None else f + (glide_from - f) * np.exp(-t / 0.06)
    ph = np.cumsum(np.full(len(t), fr) if np.isscalar(fr) else fr) / SR
    y = np.sin(2 * np.pi * ph) * np.minimum(t / 0.003, 1) * np.exp(-t / max(0.35, d * 0.8))
    y *= np.clip((d + 0.08 - t) / 0.08, 0, 1)
    return np.tanh(2.6 * y) / np.tanh(2.6) * 0.8


def braam(f: float, d: float) -> np.ndarray:
    """A trailer braam: low detuned saws, distorted, opening filter."""
    t = tt(d)
    y = sum(dsp.osc_saw((f * 2 ** (c / 1200)) * t + c * 0.13, 40) for c in (-9, -3, 4, 11))
    y = dsp.tv_filter(y, lambda x: 180 + 1400 * np.minimum(x / 0.6, 1) * np.exp(-x / max(d, 0.1)), "lp")
    env = np.minimum(t / 0.04, 1) * np.exp(-t / (d * 0.55))
    return fade_tail(np.tanh(1.8 * y * env) * 0.5, 0.2)


def riser(d: float, seed: int = 11) -> np.ndarray:
    """Noise sweep plus a rising tone, ending at full level (cut it on the drop)."""
    t = tt(d)
    w = dsp.tv_filter(noise(d, seed), lambda x: 400 * (30 ** (x / d)), "lp")
    tone = np.sin(2 * np.pi * np.cumsum(220 * (4 ** (t / d))) / SR) * 0.25
    y = (0.7 * w / (np.abs(w).max() + 1e-9) + tone) * (t / d) ** 2.2
    return np.stack([y, np.roll(y, N(0.006))], axis=1) * 0.6


def impact() -> np.ndarray:
    t = tt(1.6)
    sub = np.sin(2 * np.pi * np.cumsum(38 + 60 * np.exp(-t / 0.05)) / SR) * np.exp(-t / 0.5)
    body = lp(noise(1.6, 21), 1800) * np.exp(-t / 0.12)
    return np.tanh(1.5 * (sub + 0.6 * body)) * 0.9


# ---------------------------------------------------------------- the score

def build(kind: str, bpm: float, bars: list[int], key: str, minor: bool, seed: int = 1):
    beat = 60.0 / bpm
    bar = 4 * beat
    n_intro, n_build, n_drop, n_outro = bars
    total = sum(bars)
    dur = total * bar + 2.5
    bus = Bus(dur)
    root = 36 + NOTES[key]  # bass octave
    prog = MINOR_PROG if minor else MAJOR_PROG
    scale = [0, 2, 3, 5, 7, 8, 10] if minor else [0, 2, 4, 5, 7, 9, 11]
    r = np.random.default_rng(seed)
    sec_of = []
    for name, n in zip(["intro", "build", "drop", "outro"], bars):
        sec_of += [name] * n
    drop_bar = n_intro + n_build
    stop_t = drop_bar * bar - beat  # the last beat before the drop is silent

    def chord(b: int) -> int:
        return prog[b % 4]

    for b in range(total):
        t0 = b * bar
        sec = sec_of[b]
        c = chord(b)
        last_of_build = sec == "build" and b == drop_bar - 1

        if kind == "phonk":
            # cowbell riff: eighths on a minor pentatonic figure over the chord
            riff = [0, 3, 7, 10, 7, 3, 12, 10] if b % 2 == 0 else [0, 3, 7, 3, 10, 7, 3, 0]
            g = {"intro": -10, "build": -7, "drop": -4, "outro": -12}[sec]
            for k, iv in enumerate(riff):
                tk = t0 + k * beat / 2
                if last_of_build and tk >= stop_t:
                    break
                y = cowbell(mtof(root + 36 + c + iv))
                if sec == "intro":
                    y = lp(y, 1600)
                bus.add(y, tk, g, pan=(-0.2 if k % 2 else 0.2), send=0.25)
            if sec in ("intro", "outro"):
                bus.add(crackle(bar, seed + b) * 2.0, t0, -14)
            if sec == "build":
                for k in range(8 if b < drop_bar - 1 else 6):
                    bus.add(hat(seed=b * 10 + k), t0 + k * beat / 2, -16)
                if last_of_build:  # snare roll into the stop
                    for k in range(12):
                        tk = t0 + 2 * beat + k * beat / 12 - beat
                        if tk < stop_t:
                            bus.add(snare(seed=k), tk, -20 + k)
            if sec == "drop":
                bus.add(kick(), t0, -3)
                bus.add(kick(), t0 + 2.5 * beat, -5)
                bus.add(clap(), t0 + 2 * beat, -6, send=0.2)
                bus.add(snare(), t0 + 2 * beat, -10)
                for k in range(8):
                    bus.add(hat(seed=k + b), t0 + k * beat / 2, -13, pan=0.15)
                if b % 2 == 1:  # a triplet hat roll at the end of every second bar
                    for k in range(6):
                        bus.add(hat(seed=40 + k), t0 + 3 * beat + k * beat / 6, -16 + k)
                bus.add(sub808(mtof(root + c - 12 + 12), 2 * beat, glide_from=mtof(root + c + 12)), t0, -4)
                bus.add(sub808(mtof(root + chord(b) - 12 + 12 + (7 if b % 2 else 0)), 1.5 * beat), t0 + 2.5 * beat, -6)

        elif kind == "drill":
            # the bed the library's voice-led reels run on (listen.py: drill / lofi / phonk, dark or tense, 118-162 BPM),
            # kept out of the voice's range: the piano is low-passed, the drums carry the energy
            g = {"intro": -8, "build": -7, "drop": -6, "outro": -9}[sec]
            dark = [0, 1, 8, 7] if b % 4 < 2 else [0, 1, 5, 3]  # a minor line with the flat second, drill's colour
            for k, iv in enumerate((0, 3, 7)):
                y = lp(felt(mtof(root + 24 + c + iv), bar * 0.95), 1400)
                bus.add(y, t0 + k * 0.02, g - 3, pan=-0.25 + 0.25 * k, send=0.4)
            for k, iv in enumerate(dark):  # a quarter-note bell figure, soft
                tk = t0 + k * beat
                if last_of_build and tk >= stop_t:
                    break
                bus.add(lp(fm_bell(mtof(root + 48 + iv), beat * 1.5, index=0.9), 3200), tk, g - 13, pan=0.3, send=0.5)
            bus.add(crackle(bar, seed + b) * 2.2, t0, -16 if sec != "drop" else -20)
            if sec in ("build", "drop"):
                # drill hats: 16ths with a triplet roll on beat 4 every other bar
                for k in range(16):
                    tk = t0 + k * beat / 4
                    if last_of_build and tk >= stop_t:
                        break
                    if sec == "build" and k % 2:
                        continue
                    if b % 2 == 1 and k >= 12:
                        continue
                    bus.add(hat(seed=b * 16 + k), tk, (-15 if k % 4 == 0 else -19) + (2 if sec == "drop" else 0), pan=0.2)
                if b % 2 == 1 and not last_of_build:
                    for k in range(6):
                        bus.add(hat(seed=70 + k), t0 + 3 * beat + k * beat / 6, -19 + k * 0.8, pan=0.2)
            if sec == "drop":
                # half-time: the snare on beat 3, kicks off the grid, the 808 sliding between roots
                bus.add(snare(seed=b), t0 + 2 * beat, -8, send=0.15)
                bus.add(clap(), t0 + 2 * beat, -12, send=0.2)
                for kb in ((0.0, -4), (1.5, -7), (2.75, -8) if b % 2 else (3.25, -8)):
                    bus.add(kick(), t0 + kb[0] * beat, kb[1])
                nxt = chord(b + 1)
                bus.add(sub808(mtof(root + c), 1.5 * beat, glide_from=mtof(root + c + 12)), t0, -5)
                bus.add(sub808(mtof(root + nxt), 1.25 * beat, glide_from=mtof(root + c)), t0 + 2.75 * beat, -7)
            if last_of_build:
                for k in range(8):
                    tk = t0 + 2 * beat + k * beat / 8 - beat
                    if tk < stop_t:
                        bus.add(snare(seed=30 + k), tk, -24 + 1.5 * k)

        elif kind == "pulse":
            g = {"intro": -9, "build": -7, "drop": -6, "outro": -10}[sec]
            notes = [root + 24 + c + iv for iv in ((0, 3, 7, 10) if minor else (0, 4, 7, 11))]
            for k, nn in enumerate(notes):
                bus.add(felt(mtof(nn), bar * 0.9), t0 + k * 0.012, g - 2, pan=-0.3 + 0.2 * k, send=0.35)
            for k in range(8):  # eighth-note piano pulse on the fifth
                tk = t0 + k * beat / 2
                if last_of_build and tk >= stop_t:
                    break
                bus.add(felt(mtof(root + 36 + c + 7), beat / 2), tk, g - 9 + (2 if k % 2 == 0 else 0), pan=0.25, send=0.2)
            if sec != "intro":
                bus.add(pad_note(mtof(root + 12 + c), bar, 0.5, 1.2, seed=b), t0, -20 if sec == "build" else -16, send=0.3)
            if sec in ("build", "drop"):
                for k in range(4):
                    tk = t0 + k * beat
                    if last_of_build and tk >= stop_t:
                        break
                    bus.add(kick_soft(), tk, -6 if sec == "drop" else -11)
                    bus.add(shaker(seed=k + b), tk + beat / 2, -19)
                if sec == "drop":
                    bus.add(rim(), t0 + beat, -15)
                    bus.add(rim(), t0 + 3 * beat, -15)
                    for k in range(8):
                        bus.add(bass_note(mtof(root + c + 12), beat / 2.2), t0 + k * beat / 2, -11)
            if sec == "outro":
                bus.add(fm_bell(mtof(root + 48 + c + 7), 2.0), t0, -18, send=0.5)

        elif kind == "bounce":
            g = {"intro": -9, "build": -7, "drop": -5, "outro": -10}[sec]
            chord_iv = (0, 4, 7) if not minor else (0, 3, 7)
            mel = [0, 2, 4, 7, 4, 2, 7, 9] if b % 2 == 0 else [7, 4, 2, 0, 2, 4, 9, 7]
            for k, iv in enumerate(mel):
                tk = t0 + k * beat / 2
                if last_of_build and tk >= stop_t:
                    break
                deg = scale[iv % 7] + 12 * (iv // 7)
                bus.add(pluck(mtof(root + 36 + c + deg), beat / 2.2, bright=1.4), tk, g - 2, pan=0.3 * (1 if k % 2 else -1), send=0.25)
            # offbeat piano stabs (house-style, the happiest thing a beat can do) instead of a held pad
            for k in range(4):
                tk = t0 + k * beat + beat / 2
                if last_of_build and tk >= stop_t:
                    break
                for iv in chord_iv:
                    bus.add(epiano(mtof(root + 36 + c + iv), beat / 2.5), tk, g - 8, pan=-0.15, send=0.15)
            if sec in ("drop", "outro"):  # a glockenspiel an octave over the plucks
                for k, iv in enumerate(mel[::2]):
                    deg = scale[iv % 7] + 12 * (iv // 7)
                    bus.add(fm_bell(mtof(root + 48 + c + deg), beat * 0.9, ratio=3.5, index=0.8), t0 + k * beat, g - 9, pan=0.35, send=0.3)
            if sec in ("build", "drop"):
                for k in range(4):
                    tk = t0 + k * beat
                    if last_of_build and tk >= stop_t:
                        break
                    if k % 2 == 1:
                        bus.add(clap(), tk, -9 if sec == "drop" else -14, send=0.2)
                    bus.add(shaker(seed=k), tk + beat / 2, -17)
            if sec == "drop":
                for k in range(4):
                    bus.add(kick(), t0 + k * beat, -6)
                    bus.add(bass_note(mtof(root + 12 + c), beat / 2.5), t0 + k * beat + beat / 2, -8)
                bus.add(fm_bell(mtof(root + 48 + c + 7), 0.8), t0, -17, send=0.4)
            if last_of_build:
                for k in range(8):
                    tk = t0 + 2 * beat + k * beat / 8 - beat
                    if tk < stop_t:
                        bus.add(clap(), tk, -22 + 1.5 * k)

        elif kind == "epic":
            g = {"intro": -14, "build": -10, "drop": -7, "outro": -14}[sec]
            for iv in (0, 7, 12, 15 if minor else 16):
                bus.add(pad_note(mtof(root + 24 + c + iv), bar, 0.8 if sec == "intro" else 0.2, 1.6, seed=b + iv), t0, g, send=0.45)
            if sec == "build":
                for k in range(4 if b < drop_bar - 1 else 3):
                    bus.add(tom(110 if k % 2 else 82), t0 + k * beat, -12 + (b - n_intro) * 1.5, send=0.3)
                if last_of_build:
                    for k in range(8):
                        tk = t0 + 1.0 * beat + k * beat / 4
                        if tk < stop_t:
                            bus.add(tom(130), tk, -16 + k, send=0.3)
            if sec == "drop":
                bus.add(impact(), t0, -6 if b == drop_bar else -11, send=0.3)
                if (b - drop_bar) % 2 == 0:
                    bus.add(braam(mtof(root + c), 2 * bar), t0, -8, send=0.25)
                for k, w in enumerate((1, 0, 0.6, 0, 1, 0.6, 0, 0.6)):
                    if w:
                        bus.add(tom(90 if k % 4 == 0 else 120), t0 + k * beat / 2, -9 - 4 * (1 - w), send=0.25)
                bus.add(fm_bell(mtof(root + 48 + c), 1.6), t0 + 2 * beat, -20, send=0.6)

    # transitions every style shares: a riser through the build, a reverse cymbal into the drop, a crash on it
    t_drop = drop_bar * bar
    build_len = n_build * bar
    bus.add(riser(build_len - beat), t_drop - build_len, -9)
    bus.add(reverse_cymbal(1.5 * beat), stop_t - 1.5 * beat + beat * 0.0, -14)
    bus.add(crash(), t_drop, -9, send=0.2)
    if kind != "epic":
        bus.add(impact(), t_drop, -9)
    out = bus.y + dsp.reverb(bus.send) * 0.35
    # the stop: one beat of silence before the drop (a short fade so it does not click)
    a, z = N(stop_t), N(t_drop)
    fade = N(0.02)
    out[a: a + fade] *= np.linspace(1, 0, fade)[:, None]
    out[a + fade: z] = 0
    # the outro rings out; then trim the tail
    end = N(total * bar + 2.0)
    out = out[:end]
    out[-N(1.5):] *= np.linspace(1, 0, N(1.5))[:, None]
    gain = dsp.db(-14 - dsp.lufs(out))
    out, _ = dsp.limiter(out * gain, -1.0)

    beats = [round(k * beat, 4) for k in range(total * 4)]
    secs, t = [], 0.0
    for name, n in zip(["intro", "build", "drop", "outro"], bars):
        secs.append({"name": name, "start": round(t, 4), "end": round(t + n * bar, 4),
                     "energy": {"intro": "low", "build": "mid", "drop": "high", "outro": "low"}[name]})
        t += n * bar
    grid = {"kind": kind, "bpm": bpm, "beat": round(beat, 5), "beats": beats, "downbeats": beats[::4],
            "sections": secs, "drop": round(t_drop, 4), "stops": [{"at": round(stop_t, 4), "len": round(beat, 4)}],
            "duration": round(len(out) / SR, 3), "source": "generated by tools/score.py"}
    return out, grid


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("kind", choices=list(DEFAULTS))
    ap.add_argument("out")
    ap.add_argument("--bpm", type=float)
    ap.add_argument("--bars", help="intro,build,drop,outro bar counts")
    ap.add_argument("--key")
    ap.add_argument("--major", action="store_true")
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args()
    d = DEFAULTS[a.kind]
    bars = [int(x) for x in a.bars.split(",")] if a.bars else d["bars"]
    y, grid = build(a.kind, a.bpm or d["bpm"], bars, a.key or d["key"], d["minor"] and not a.major, a.seed)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    sf.write(out, y, SR, subtype="PCM_24")
    out.with_suffix(".grid.json").write_text(json.dumps(grid, indent=1))
    print(f"{out}: {grid['duration']:.1f} s, {grid['bpm']} BPM, drop at {grid['drop']:.2f} s, stop at {grid['stops'][0]['at']:.2f} s")


if __name__ == "__main__":
    main()

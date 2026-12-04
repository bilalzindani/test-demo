import { Easing, interpolate, spring } from "remotion";
import events from "../data/events.json";
import vo from "../data/vo.json";

export const FPS = 30;
export const DURATION = vo.duration; // seconds

type Ev = { t: number };
const EV = events as unknown as Record<string, Ev>;

/** Time (seconds) of a named event from events.json. */
export const ev = (name: string): number => {
  const e = EV[name];
  if (!e) throw new Error(`Unknown event: ${name}`);
  return e.t;
};

export type Word = { text: string; start: number; end: number; phrase: string };
export const WORDS = vo.words as Word[];
export const phraseWords = (id: string): Word[] => WORDS.filter((w) => w.phrase === id);
export const phrase = (id: string) => {
  const p = vo.phrases.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown phrase: ${id}`);
  return p;
};
export const wordAt = (id: string, i: number): number => phraseWords(id)[i].start;

export const ease = {
  out: Easing.bezier(0.16, 1, 0.3, 1), // expo-ish out
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  in: Easing.bezier(0.7, 0, 0.84, 0),
  soft: Easing.bezier(0.33, 1, 0.68, 1),
  back: Easing.bezier(0.34, 1.56, 0.64, 1),
};

/** Clamped interpolate over time (seconds). */
export const tw = (
  t: number,
  range: [number, number],
  out: [number, number] = [0, 1],
  easing: (x: number) => number = ease.out,
): number =>
  interpolate(t, range, out, {
    easing,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

/** Multi-stop clamped interpolate (linear between stops). */
export const keys = (t: number, times: number[], values: number[], easing = ease.inOut): number =>
  interpolate(t, times, values, { easing, extrapolateLeft: "clamp", extrapolateRight: "clamp" });

/** Spring progress 0..1 starting at t0. */
export const spr = (
  t: number,
  t0: number,
  config: { stiffness?: number; damping?: number; mass?: number } = {},
): number => {
  if (t < t0) return 0;
  return spring({
    frame: (t - t0) * FPS,
    fps: FPS,
    config: { stiffness: 180, damping: 18, mass: 1, ...config },
  });
};

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Deterministic pseudo-random in [0,1). */
export const rand = (seed: number) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

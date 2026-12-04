// Single source of truth for time. Everything is on the music grid.
// Music: "Cat Walk" by Arulo (Mixkit), measured 129.99 BPM (least-squares grid, 17 ms residual).
export const FPS = 30;
export const BPM = 129.99;
export const BEAT = (60 / BPM) * FPS; // 13.847 frames
export const bf = (n: number) => Math.round(n * BEAT); // global frame of film beat n
export const TOTAL = 1560;

export type ShotKey =
  | 'prologue' | 'title' | 'stagger' | 'anticipate' | 'overshoot' | 'weight'
  | 'mask' | 'timing' | 'hold' | 'rhythm' | 'outro';

// beats: [startBeat, endBeat]
export const SHOT_BEATS: Record<ShotKey, [number, number]> = {
  prologue: [0, 24], // linear -> rewind -> bezier -> eased launch on the first downbeat (16)
  title: [24, 32],
  stagger: [32, 40],
  anticipate: [40, 48], // wind-up rides the riser, releases on the drop (48)
  overshoot: [48, 56],
  weight: [56, 64],
  mask: [64, 72],
  timing: [72, 80],
  hold: [80, 84], // music stops: one bar of silence
  rhythm: [84, 100], // drop 2, all principles together
  outro: [100, TOTAL / BEAT],
};

export const SHOTS = Object.fromEntries(
  Object.entries(SHOT_BEATS).map(([k, [a, b]]) => [k, { from: bf(a), to: k === 'outro' ? TOTAL : bf(b), b0: a, b1: b }]),
) as Record<ShotKey, { from: number; to: number; b0: number; b1: number }>;

// local frame (inside a shot that starts at beat b0) of film beat n
export const lf = (b0: number) => (n: number) => bf(n) - bf(b0);

export const CHAPTERS: Record<ShotKey, string> = {
  prologue: '00  LINEAR',
  title: 'STUDY Nº 01',
  stagger: '01 / 07  STAGGER',
  anticipate: '02 / 07  ANTICIPATE',
  overshoot: '03 / 07  OVERSHOOT',
  weight: '04 / 07  WEIGHT',
  mask: '05 / 07  MASK',
  timing: '06 / 07  TIMING',
  hold: '07 / 07  HOLD',
  rhythm: 'ALL  RHYTHM',
  outro: 'END',
};

// Chapter changes made as film pull-downs (see components/PullDown.tsx). Other cuts are hard, on the beat.
export const PULL_BEATS = [32, 40, 56, 64];

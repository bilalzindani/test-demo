import { Ground } from './tokens';
import { BEAT, PULL_BEATS, SHOTS, ShotKey, bf } from './timeline';

// The paper (or ink flood) on screen at a global frame; drives the margin notes' colour.
// Cream paper, a blue flood or a yellow flood. Pink is never a ground: it belongs to the dot.
export const SHOT_GROUND: Record<ShotKey, Ground> = {
  prologue: 'cream',
  title: 'blue',
  stagger: 'cream',
  anticipate: 'blue',
  overshoot: 'yellow',
  weight: 'cream',
  mask: 'blue',
  timing: 'cream',
  hold: 'blue',
  rhythm: 'yellow',
  outro: 'cream',
};

export const groundAt = (f0: number): Ground => {
  // during a sheet pull the incoming sheet covers most of the frame from its 4th frame: switch there
  const f = PULL_BEATS.some((b) => f0 >= bf(b) - 3 && f0 < bf(b)) ? f0 + 3 : f0;
  let key: ShotKey = 'prologue';
  for (const k of Object.keys(SHOTS) as ShotKey[]) if (f >= SHOTS[k].from) key = k;
  if (key === 'mask' && f >= bf(71.6)) return 'cream';
  if (key === 'timing' && f >= bf(76) && f < bf(76) + 2) return 'blue';
  if (key === 'rhythm') return rhythmGround(f);
  return SHOT_GROUND[key];
};

// climax: the ground changes on every bar line
export const RHYTHM_GROUNDS: Ground[] = ['yellow', 'blue', 'cream', 'yellow'];
export const rhythmBar = (f: number) => Math.max(0, Math.min(3, Math.floor((f - SHOTS.rhythm.from + 0.5) / (4 * BEAT))));
export const rhythmGround = (f: number): Ground => RHYTHM_GROUNDS[rhythmBar(f)];

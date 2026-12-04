import { Ground } from './tokens';
import { BEAT, PULL_BEATS, SHOTS, bf } from './timeline';

// The ground (background) on screen at a global frame; drives the HUD colour.
// Grounds are ink and bone only. Vermilion belongs to the dot.
export const groundAt = (f0: number): Ground => {
  // during a pull-down the incoming frame fills most of the gate from its 4th frame: switch there
  const f = PULL_BEATS.some((b) => f0 >= bf(b) - 3 && f0 < bf(b)) ? f0 + 3 : f0;
  if (f < SHOTS.stagger.from) return 'ink';
  if (f < SHOTS.anticipate.from) return 'bone';
  if (f < SHOTS.overshoot.from) return 'ink';
  if (f < SHOTS.weight.from) return 'bone';
  if (f < SHOTS.mask.from) return 'ink';
  if (f < SHOTS.timing.from) return f >= bf(71.6) ? 'bone' : 'ink';
  if (f < SHOTS.hold.from) return f >= bf(76) && f < bf(76) + 2 ? 'ink' : 'bone';
  if (f < SHOTS.rhythm.from) return 'ink';
  if (f < SHOTS.outro.from) return rhythmGround(f);
  return 'ink';
};

// climax: ground flips every bar (wipe handled inside the shot)
export const RHYTHM_GROUNDS: Ground[] = ['ink', 'bone', 'ink', 'bone'];
export const rhythmBar = (f: number) => Math.max(0, Math.min(3, Math.floor((f - SHOTS.rhythm.from + 0.5) / (4 * BEAT))));
export const rhythmGround = (f: number): Ground => RHYTHM_GROUNDS[rhythmBar(f)];

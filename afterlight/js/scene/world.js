// Builds the complete world (deterministic). Used by the browser and the baker.
import { Builder } from './builder.js';
import { Rng } from '../core/rng.js';
import { buildHall } from './hall.js';

export const LM = { density: 10, width: 2048, pad: 2 };

export function buildWorld() {
  const B = new Builder();
  const rng = new Rng(1934);
  const charts = buildHall(B, rng);
  B.charts_named = charts;
  B.pack(LM.density, LM.width, LM.pad);
  return B;
}

// irradiance probe volume (covers every walkable interior + forecourt)
export const PROBES = { min: [-28.0, -3.0, -13.0], max: [37.0, 14.5, 21.0], step: 0.6 };
export function probeDims() {
  return [0, 1, 2].map(i => Math.round((PROBES.max[i] - PROBES.min[i]) / PROBES.step) + 1);
}

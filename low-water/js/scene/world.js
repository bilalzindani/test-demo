// Builds the complete world (deterministic). Used by the browser and the baker.
import { Builder } from './builder.js';
import { Rng } from '../core/rng.js';
import { buildHall } from './hall.js';
import { buildRooms } from './rooms.js';
import { buildVestibule, buildGrounds } from './exterior.js';
import { dressHall } from './dressing.js';

export const LM = { density: 18, width: 4096, pad: 2 };

// lib: decoded photoscanned models (js/scene/models.js)
export function buildWorld(lib) {
  const B = new Builder(lib);
  const charts = buildHall(B, new Rng(1934));
  buildRooms(B, new Rng(1958), charts);
  buildVestibule(B, new Rng(1971), charts);
  buildGrounds(B, new Rng(1987), charts);
  dressHall(B, new Rng(2003));
  B.charts_named = charts;
  B.pack(LM.density, LM.width, LM.pad);
  return B;
}

// irradiance probe volume (covers the building, the forecourt and the yard)
export const PROBES = { min: [-36.0, -2.7, -26.0], max: [64.0, 15.3, 27.0], step: 0.75 };
export function probeDims() {
  return [0, 1, 2].map(i => Math.round((PROBES.max[i] - PROBES.min[i]) / PROBES.step) + 1);
}

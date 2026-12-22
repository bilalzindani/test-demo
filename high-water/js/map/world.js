// Builds the whole island, the same way every time: in the page, for the bots' path data and for the light baker.
import { MapBuilder } from './kit.js';
import { buildTerrain, paintGround } from './island.js';
import { plots, populate, SITES } from './places.js';
export const LM = { density: 7, width: 4096, pad: 2 };
let plotted = false;
export function buildWorld(lib, o = {}) {
  if (!plotted) { plots(); plotted = true; }
  const T = o.terrain || buildTerrain(); if (!o.terrain) paintGround(T);
  const B = new MapBuilder(lib); B.lenient = true; populate(B, T); if (o.pack !== false) B.pack(LM.density, LM.width, LM.pad);
  return { T, B, SITES };
}

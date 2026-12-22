// Material table shared by the renderer and the light baker.
//   tex    scanned texture key in assets/tex, or '@name' for one drawn in the browser
//   scale  metres covered by one repeat (the real size of the scan)
//   layer  what shows through where the surface has flaked away {tex, scale, tint, amt, soft, h}
//   tile   glazed tiles laid by the shader {w, h, g(rout width), bond, c1, c2, c3, miss, rough, tilt, band, lanes, grout}
//   grime / streak / moss / macro / wet   weathering strengths
const T = (tex, scale, o = {}) => Object.assign({ tex, scale, tint: [1, 1, 1], rough: 1, metal: 0, grime: 0.5, moss: 0, streak: 0.35, macro: 0.4, wet: 0, pom: 0, nrm: 1, emissive: null }, o);
const paint = (tint, layer, o = {}) => T('paint', 1.8, { tint, layer, pom: 0.004, ...o });
const over = (tex, scale, amt, tint = [1, 1, 1], soft = 0.025, h = 0.25) => ({ tex, scale, amt, tint, soft, h });
const tile = (t, layer, o = {}) => T('render_old', 1.5, { tint: [1, 1, 1], layer, grime: 0.4, streak: 0.5, macro: 0.25, tile: Object.assign({ g: 0.003, bond: false, miss: 0.24, rough: 0.10, tilt: 0.022, grout: [0.30, 0.28, 0.24] }, t), ...o });
const plain = (tint, o = {}) => T('painted_metal', 2.2, { tint, grime: 0, streak: 0, macro: 0.2, nrm: 0.3, ...o }); // tint divides out the scan's own colour
const pm = (r, g, b) => [r / 0.155, g / 0.044, b / 0.0245];
const fb = (r, g, b) => [r / 0.0306, g / 0.0245, b / 0.016];

const WHITE = [0.68, 0.665, 0.60], IVORY = [0.56, 0.53, 0.45], OXBLOOD = [0.105, 0.016, 0.013], NILE = [0.30, 0.42, 0.335], BLACK = [0.02, 0.021, 0.022];
const mortar = over('render_old', 1.5, 0, [1.05, 1.05, 1.05]);

export const MATS = {
  // ---- walls
  plaster:      paint([1.02, 0.97, 0.80], over('plaster_dmg', 1.85, 0.36, [1.1, 1.1, 1.08]), { streak: 0.6 }),
  plaster_hi:   paint([1.04, 1.0, 0.86], over('brick', 1.5, 0.30, [1.0, 1.0, 1.0]), { streak: 0.8, moss: 0.12 }),
  plaster_dark: paint([0.92, 0.88, 0.76], over('concrete', 2.0, 0.37, [1.4, 1.36, 1.28]), { streak: 0.2, grime: 0.0 }),
  plaster_nile: paint([0.58, 0.79, 0.66], over('plaster_dmg', 1.85, 0.36, [1.0, 1.0, 1.0]), { streak: 0.5 }),
  plaster_blue: T('plaster_blue', 2.0, { layer: over('brick', 1.5, 0.27), pom: 0.004, streak: 0.4 }),
  plaster_peel: paint([0.98, 0.80, 0.50], over('render_old', 1.5, 0.40), { streak: 0.5 }),
  plaster_dmg:  T('plaster_dmg', 1.85, { pom: 0.006, tint: [1.05, 1.05, 1.05] }),
  plaster_moss: T('plaster_moss', 1.8, { moss: 0.5 }),
  brick:        T('brick', 1.5, { pom: 0.008 }),
  brick_old:    T('brick_old', 1.5, { pom: 0.006, moss: 0.25 }),
  concrete:     T('concrete', 2.0, { tint: [1.45, 1.42, 1.38], pom: 0.004, grime: 0.35, streak: 0.55 }),
  concrete_lt:  paint([0.92, 0.89, 0.80], over('concrete', 2.0, 0.34, [1.55, 1.50, 1.40]), { streak: 0.75, moss: 0.1, grime: 0.2 }),
  concrete_dk:  T('concrete', 2.0, { tint: [0.8, 0.78, 0.76], pom: 0.004 }),
  conc_floor:   T('conc_floor', 5.0, { tint: [2.1, 2.3, 2.7], grime: 0.15, macro: 0.5, wet: 0.35, pom: 0.004 }),
  conc_crack:   T('conc_crack', 2.23, { tint: [1.5, 1.55, 1.6], grime: 0.1, wet: 0.25, pom: 0.006 }),
  rubble:       T('rubble', 2.0, { grime: 0, streak: 0, pom: 0.03, tint: [0.92, 0.94, 0.94] }),
  debris:       T('debris', 2.0, { grime: 0, streak: 0, pom: 0.02 }),
  mud:          T('mud', 1.3, { grime: 0, streak: 0, wet: 0.35, macro: 0.7, layer: over('lawn', 2.0, 0.42, [0.62, 0.72, 0.62], 0.06, 0.5) }),
  moss:         T('moss', 3.0, { grime: 0, streak: 0 }),
  // ---- glazed tile
  tile_wall:    tile({ w: 0.152, h: 0.076, bond: true, c1: WHITE, c2: IVORY, c3: OXBLOOD, band: [1.22, 1.375], miss: 0.27 }, mortar, { moss: 0.12 }),
  tile_wall_hi: tile({ w: 0.152, h: 0.076, bond: true, c1: WHITE, c2: IVORY, c3: OXBLOOD, band: [5.21, 5.36], miss: 0.25 }, mortar),
  tile_col:     tile({ w: 0.152, h: 0.076, bond: true, c1: WHITE, c2: IVORY, c3: OXBLOOD, band: [1.82, 1.98], miss: 0.24 }, mortar),
  tile_pool:    tile({ w: 0.152, h: 0.152, c1: WHITE, c2: [0.58, 0.60, 0.55], c3: BLACK, miss: 0.25, rough: 0.12 }, mortar, { moss: 0.2, macro: 0.35 }),
  tile_floor:   tile({ w: 0.152, h: 0.152, c1: WHITE, c2: [0.58, 0.60, 0.55], c3: BLACK, lanes: true, miss: 0.27, rough: 0.14 }, mortar, { moss: 0.35, macro: 0.5, wet: 0.35, grime: 0.8 }),
  tile_black:   tile({ w: 0.152, h: 0.152, c1: BLACK, c2: [0.03, 0.032, 0.035], miss: 0.23 }, mortar),
  tile_teal:    tile({ w: 0.152, h: 0.076, bond: true, c1: OXBLOOD, c2: [0.075, 0.013, 0.011], miss: 0.23 }, mortar),
  tile_deck:    tile({ w: 0.10, h: 0.10, g: 0.004, c1: [0.36, 0.32, 0.245], c2: [0.27, 0.235, 0.175], miss: 0.27, rough: 0.34, tilt: 0.014, grout: [0.12, 0.11, 0.095] }, over('conc_crack', 2.23, 0, [1.5, 1.5, 1.5]), { grime: 0.7, macro: 0.7, moss: 0.22, wet: 0.62, streak: 0 }),
  tile_white:   tile({ w: 0.152, h: 0.152, c1: WHITE, c2: IVORY, miss: 0.25 }, mortar),
  tile_nile:    tile({ w: 0.152, h: 0.152, c1: NILE, c2: [0.25, 0.36, 0.28], miss: 0.25 }, mortar),
  tile_blue:    tile({ w: 0.152, h: 0.152, c1: [0.13, 0.24, 0.33], c2: [0.10, 0.19, 0.27], miss: 0.24 }, mortar),
  tile_quarry:  tile({ w: 0.152, h: 0.152, g: 0.005, c1: [0.20, 0.075, 0.042], c2: [0.135, 0.050, 0.030], miss: 0.23, rough: 0.42, tilt: 0.012, grout: [0.15, 0.13, 0.11] }, over('conc_crack', 2.23, 0, [1.5, 1.5, 1.5]), { grime: 0.6, macro: 0.55, wet: 0.45, streak: 0 }),
  tile_mosaic:  tile({ w: 0.05, h: 0.05, g: 0.004, c1: [0.60, 0.585, 0.53], c2: [0.26, 0.30, 0.29], miss: 0.27, rough: 0.30, tilt: 0.02, grout: [0.2, 0.19, 0.17] }, over('conc_crack', 2.23, 0, [1.5, 1.5, 1.5]), { grime: 0.6, macro: 0.55, wet: 0.4, streak: 0 }),
  coping:       tile({ w: 0.61, h: 0.30, g: 0.006, c1: [0.50, 0.47, 0.41], c2: [0.40, 0.37, 0.31], miss: 0.0, rough: 0.52, tilt: 0.01, grout: [0.12, 0.11, 0.10] }, mortar, { grime: 0.3, macro: 0.6, moss: 0.2, wet: 0.3, streak: 0 }),
  mural:        T('@mural', 1.0, { grime: 0, streak: 0.5, macro: 0.3, rough: 1, albedo: [0.27, 0.28, 0.26] }),
  // ---- metals
  rust:         T('rust', 2.2, { tint: [1.1, 1.1, 1.1], grime: 0.1, streak: 0.1 }),
  rust_paint:   T('rust_paint', 1.0, { grime: 0.1 }),
  green_metal:  T('green_metal', 1.0, { grime: 0.1 }),
  iron:         T('green_metal', 1.0, { tint: [0.95, 0.90, 0.95], rough: 1.1, grime: 0 }),
  steel_white:  paint([1.05, 1.05, 0.98], over('rust', 2.2, 0.42, [1.2, 1.2, 1.2], 0.03, 0.35), { pom: 0, rough: 0.6, grime: 0.1, streak: 0.2 }),
  painted_metal:T('painted_metal', 2.2, {}),
  chrome_rust:  T('rust_paint', 0.6, { tint: [1.1, 1.3, 2.2], metal: 0.85, rough: 0.75, grime: 0, streak: 0, macro: 0.6 }),
  steel:        T('concrete', 1.0, { tint: [1.8, 1.9, 2.05], metal: 0.8, rough: 0.55, grime: 0.1, nrm: 0.3 }),
  lead:         T('concrete', 2.0, { tint: [0.72, 0.75, 0.80], metal: 0.2, rough: 0.7, grime: 0 }),
  // ---- wood and cloth
  planks:       T('planks', 2.0, { tint: [1.5, 1.45, 1.4], pom: 0.004 }),
  wood_peel:    T('wood_peel', 0.76, { tint: [1.3, 1.35, 1.35], grime: 0.2 }),
  door_green:   T('paint', 0.9, { tint: [0.13, 0.215, 0.165], layer: over('wood_peel', 0.76, 0.36, [1.5, 1.5, 1.5]), rough: 0.75, grime: 0.5 }),
  door_ox:      T('paint', 0.9, { tint: [0.30, 0.060, 0.046], layer: over('wood_peel', 0.76, 0.36, [1.5, 1.5, 1.5]), rough: 0.7, grime: 0.5 }),
  door_paint:   T('paint', 0.9, { tint: [1, 1, 1], layer: over('wood_peel', 0.76, 0.33, [1.5, 1.5, 1.5]), rough: 0.72, grime: 0.35 }),
  boarding:     T('siding', 0.9, { tint: [1.5, 1.5, 1.5], grime: 0.35, streak: 0.4, macro: 0.4 }),
  silver_cloth: T('fabric', 1.6, { tint: fb(0.40, 0.41, 0.42), rough: 0.62, grime: 0, streak: 0.5, macro: 0.4, nrm: 0.5 }),
  silk:         T('fabric', 0.8, { tint: fb(0.62, 0.60, 0.53), rough: 0.8, grime: 0, streak: 0, macro: 0.3, nrm: 0.3 }),
  wood_raw:     T('planks', 2.0, { tint: [2.6, 2.4, 2.2], grime: 0.2 }),
  fabric:       T('fabric', 0.6, { tint: [3.4, 3.4, 3.6], grime: 0, streak: 0 }),
  fabric_red:   T('fabric', 0.6, { tint: fb(0.20, 0.028, 0.022), grime: 0, streak: 0 }),
  fabric_blue:  T('fabric', 0.6, { tint: fb(0.045, 0.075, 0.115), grime: 0, streak: 0 }),
  stripe:       T('@stripe', 0.6, { grime: 0, streak: 0.3, albedo: [0.33, 0.24, 0.20], sway: 0.6 }),
  mattress:     T('fabric', 0.6, { tint: fb(0.33, 0.30, 0.24), grime: 0, macro: 0.8 }),
  cardboard:    T('fabric', 0.6, { tint: fb(0.27, 0.18, 0.10), grime: 0, nrm: 0.3 }),
  paper:        T('fabric', 0.6, { tint: fb(0.52, 0.50, 0.43), grime: 0, nrm: 0.25 }),
  rope:         T('fabric', 0.3, { tint: fb(0.30, 0.27, 0.21), grime: 0 }),
  // ---- outside
  lawn:         T('lawn', 2.0, { tint: [0.55, 0.68, 0.55], grime: 0, streak: 0, macro: 0.7 }),
  leaves:       T('leaves', 2.3, { tint: [2.2, 2.1, 2.0], grime: 0, streak: 0, pom: 0.02 }),
  forecourt:    T('asphalt', 2.0, { tint: [1.7, 1.9, 2.1], grime: 0, streak: 0, macro: 0.8, moss: 0.45, wet: 0.5, pom: 0.008, layer: over('leaves', 2.3, 0.44, [2.0, 1.95, 1.8], 0.05, 0.5) }),
  setts:        T('conc_crack', 2.23, { tint: [1.6, 1.65, 1.75], grime: 0, streak: 0, moss: 0.4, wet: 0.4, pom: 0.01 }),
  facade:       T('brick', 1.5, { moss: 0.12, streak: 0.8, pom: 0.008, tint: [1.0, 0.95, 0.92] }),
  facade_old:   T('brick', 1.5, { moss: 0.3, streak: 0.7, pom: 0.006, macro: 0.8, tint: [0.70, 0.60, 0.56], layer: over('brick_old', 1.5, 0.30, [0.8, 0.8, 0.8]) }),
  stone:        T('stone', 2.4, { pom: 0.012, grime: 0.3, streak: 0.5, moss: 0.3, macro: 0.5 }),
  roof_ext:     T('asphalt', 2.0, { tint: [1.3, 1.5, 1.8], grime: 0, streak: 0, moss: 0.5 }),
  far_block:    T('brick', 1.5, { tint: [0.60, 0.53, 0.52], streak: 0.6, macro: 1.0 }),
  // ---- the island
  render:       paint([1.02, 1.0, 0.94], over('render_old', 1.5, 0.31, [1.0, 1.0, 1.0]), { streak: 0.8, moss: 0.12, grime: 0.35 }),
  paint:        paint([1.0, 1.0, 1.0], over('plaster_dmg', 1.85, 0.31, [1.05, 1.03, 0.98]), { streak: 0.25, grime: 0.35 }),
  slate:        T('slate', 2.4, { tint: [1.0, 1.0, 1.02], pom: 0.006, moss: 0.3, grime: 0, streak: 0.2, macro: 0.6 }),
  corr:         T('corr', 2.0, { tint: [1.0, 1.0, 1.0], pom: 0, grime: 0.1, streak: 0.4, macro: 0.7 }),
  siding:       T('siding', 2.0, { tint: [1.0, 1.0, 1.0], grime: 0.3, streak: 0.5, macro: 0.5 }),
  siding_in:    T('planks', 2.0, { tint: [2.2, 2.0, 1.75], grime: 0.2, streak: 0, macro: 0.4 }),
  floor:        T('floor', 2.0, { tint: [1.0, 1.0, 1.0], grime: 0.2, streak: 0, macro: 0.5 }),
  ashlar:       T('ashlar', 2.0, { tint: [1.0, 1.0, 1.0], grime: 0.3, streak: 0.6, moss: 0.2, macro: 0.4 }),
  brick_dark:   T('brick_dark', 1.5, { pom: 0.006, moss: 0.15, streak: 0.5 }),
  hay:          T('fabric', 0.35, { tint: fb(0.36, 0.26, 0.10), grime: 0, macro: 0.5, nrm: 1.4 }),
  canvas:       T('fabric', 0.8, { tint: fb(0.19, 0.18, 0.12), grime: 0.2, streak: 0.4, macro: 0.5 }),
  hull:         T('siding', 1.2, { tint: [1.6, 1.6, 1.6], grime: 0.2, streak: 0.3, macro: 0.4 }),
  grate_plate:  T('green_metal', 1.0, { tint: [0.9, 0.82, 0.8], grime: 0.1, nrm: 1.2 }),
  // ---- small things
  dark:         plain(pm(0.012, 0.012, 0.012), {}),
  black_paint:  plain(pm(0.022, 0.022, 0.023), { rough: 0.6 }),
  white_paint:  paint([1.05, 1.03, 0.95], over('rust', 2.2, 0.34), { pom: 0, rough: 0.55 }),
  ceramic:      T('paint', 1.8, { tint: [1.35, 1.33, 1.28], rough: 0.14, nrm: 0.15, grime: 0.35, streak: 0.4 }),
  plastic_dark: plain(pm(0.03, 0.03, 0.033), { rough: 0.45 }),
  plastic_white:plain(pm(0.58, 0.56, 0.50), { rough: 0.5, grime: 0.2 }),
  plastic_red:  plain(pm(0.36, 0.025, 0.02), { rough: 0.45, grime: 0.2 }),
  tarp:         T('fabric', 0.6, { tint: fb(0.12, 0.13, 0.11), rough: 0.6, grime: 0, macro: 0.8 }),
  bottle_green: plain(pm(0.012, 0.055, 0.018), { rough: 0.10 }),
  bottle_brown: plain(pm(0.055, 0.022, 0.006), { rough: 0.10 }),
  can:          T('rust_paint', 0.3, { metal: 0.7, rough: 0.6, grime: 0 }),
  enamel_white: paint([1.25, 1.24, 1.18], over('rust', 2.2, 0.32), { pom: 0, rough: 0.35 }),
  enamel_blue:  paint([0.12, 0.25, 0.42], over('rust', 2.2, 0.33), { pom: 0, rough: 0.35 }),
  locker:       T('paint', 1.8, { tint: [0.30, 0.42, 0.36], layer: over('rust', 2.2, 0.40, [1.2, 1.2, 1.2]), rough: 0.55, grime: 0.4 }),
  roof_glass:   T('@roof_glass', 1.0, { grime: 0, macro: 0, streak: 0, rough: 0.3, emissive: 'roof', albedo: [0.05, 0.05, 0.05] }),
  tube_light:   T('paint', 1.8, { tint: [1.0, 1.1, 1.05], emissive: 3.2, grime: 0, streak: 0, albedo: [0.5, 0.5, 0.5] }),
  // ---- cut-outs and overlays
  chainlink:    T('@chainlink', 1.0, { alphaTest: true, metal: 0.5, rough: 0.7, grime: 0, macro: 0.2, streak: 0, albedo: [0.2, 0.2, 0.2] }),
  ivy:          T('ivy', 1, { atlas: true, alphaTest: true, leaf: true, thick: true, tint: [0.42, 0.44, 0.46], grime: 0, macro: 0.5, streak: 0, sway: 1, albedo: [0.06, 0.09, 0.03] }),
  grass:        T('grass', 1, { atlas: true, alphaTest: true, leaf: true, crown: true, grime: 0, macro: 0.7, streak: 0, sway: 1, albedo: [0.06, 0.08, 0.03] }),
  litter:       T('litter', 1, { atlas: true, alphaTest: true, leaf: true, grime: 0, macro: 0.3, streak: 0, albedo: [0.2, 0.13, 0.06] }),
  grate:        T('@grate', 0.5, { alphaTest: true, metal: 0.4, rough: 0.7, grime: 0, macro: 0.3, streak: 0, albedo: [0.05, 0.05, 0.05] }),
  signs:        T('@signs', 1, { atlas: true, alphaTest: true, grime: 0, macro: 0.2, streak: 0.2, albedo: [0.35, 0.35, 0.33] }),
  town:         T('@town', 1, { atlas: true, alphaTest: true, grime: 0, macro: 0.15, streak: 0.15, albedo: [0.3, 0.3, 0.28] }),
  graffiti:     T('@graffiti', 1, { atlas: true, blend: true, grime: 0, macro: 0, streak: 0, rough: 0.7, albedo: [0.2, 0.2, 0.2] }),
  grime_decal:  T('@stain', 1, { atlas: true, blend: true, grime: 0, macro: 0, streak: 0, rough: 1, albedo: [0.1, 0.1, 0.1] }),
  glass:        T('@none', 1, { special: 'glass', albedo: [0, 0, 0] }),
};

// thin things seen from both sides
export const TWO_SIDED = new Set(['fabric', 'fabric_red', 'fabric_blue', 'stripe', 'green_metal', 'white_paint', 'roof_glass', 'ivy', 'litter', 'grass', 'grate', 'chainlink', 'paper', 'cardboard', 'canvas', 'silk']);

// linear mean reflectance used by the baker. means: assets/tex/materials.json
export function meanAlbedo(key, means) {
  const M = MATS[key]; if (M.albedo) return M.albedo;
  const mul = (a, b) => a.map((v, i) => Math.min(0.85, v * b[i])), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const L = M.layer && mul(means[M.layer.tex].albedo, M.layer.tint);
  let c;
  if (M.tile) { c = mix(M.tile.c1, M.tile.c2, 0.33); c = mix(c.map(v => v * 0.84), M.tile.grout.map(v => v * 0.85), Math.min(0.3, M.tile.g * (M.tile.w + M.tile.h) / (M.tile.w * M.tile.h))); if (M.tile.lanes) c = c.map(v => v * 0.93); if (L) c = mix(c, L, M.tile.miss > 0.26 ? 0.08 : 0.03); }
  else { c = mul(means[M.tex].albedo, M.tint); if (L) c = mix(c, L, Math.max(0, Math.min(0.6, (M.layer.amt - 0.24) * 1.6))); }
  return c.map(v => +(v * (1 - 0.12 * M.grime)).toFixed(4));
}

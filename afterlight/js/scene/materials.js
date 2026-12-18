// Material table shared by renderer and baker.
// tex: packed texture key in assets/tex (or '@name' = generated in the browser)
// scale: meters covered by one texture repeat
// albedo: linear mean albedo used by the GI baker (already multiplied by tint)
// grime/moss/streak/macro: procedural weathering strengths (shader)
// spec: F0 for dielectric, metal: 0..1
const T = (tex, scale, albedo, o = {}) => Object.assign({ tex, scale, albedo, tint: [1, 1, 1], rough: 1, metal: 0, grime: 0.6, moss: 0.0, streak: 0.4, macro: 0.35, wet: 0, emissive: null }, o);

export const MATS = {
  // walls
  plaster:      T('plaster_moss', 2.6, [0.24, 0.195, 0.132], { tint: [1.0, 0.88, 0.72], streak: 0.7, moss: 0.15 }),
  plaster_y:    T('plaster_y', 1.6, [0.33, 0.22, 0.11], { streak: 0.6 }),
  plaster_dmg:  T('plaster_dmg', 3.2, [0.22, 0.17, 0.13], { tint: [0.78, 0.76, 0.74], streak: 0.5 }),
  plaster_peel: T('plaster_peel', 1.8, [0.28, 0.16, 0.11], { tint: [0.95, 0.95, 0.9] }),
  plaster_moss: T('plaster_moss', 2.2, [0.24, 0.22, 0.18], { moss: 0.5 }),
  plaster_blue: T('plaster_blue', 2.0, [0.20, 0.33, 0.37], { tint: [0.82, 1.0, 1.18] }),
  plaster_dark: T('plaster', 1.8, [0.12, 0.10, 0.08], { tint: [0.65, 0.6, 0.55], streak: 0.6 }),
  brick:        T('brick', 1.44, [0.25, 0.16, 0.11]),
  concrete:     T('concrete', 3.0, [0.25, 0.23, 0.19], { grime: 0.4 }),
  concrete_dk:  T('concrete', 3.0, [0.13, 0.12, 0.10], { tint: [0.55, 0.52, 0.5], grime: 0.4 }),
  conc_floor:   T('conc_floor', 3.0, [0.12, 0.11, 0.10], { tint: [1.2, 1.16, 1.06], grime: 0.2, macro: 0.55 }),
  deck:         T('concrete', 2.6, [0.15, 0.135, 0.11], { tint: [0.62, 0.59, 0.55], grime: 0.0, macro: 0.65, moss: 0.2, wet: 0.25 }),
  rubble:       T('rubble', 2.0, [0.33, 0.27, 0.23], { grime: 0.0 }),
  debris:       T('debris', 2.0, [0.29, 0.24, 0.19], { grime: 0.0 }),
  mud:          T('mud', 2.4, [0.14, 0.10, 0.04], { grime: 0.0, wet: 0.3 }),
  // metals
  rust:         T('rust', 1.5, [0.13, 0.045, 0.016], { metal: 0.2, grime: 0.2 }),
  rust_paint:   T('rust_paint', 1.0, [0.41, 0.29, 0.14], { metal: 0.1, grime: 0.2 }),
  green_metal:  T('green_metal', 1.2, [0.05, 0.075, 0.035], { tint: [1.1, 1.1, 1.0], metal: 0.15, grime: 0.1 }),
  iron:         T('green_metal', 1.2, [0.035, 0.04, 0.03], { tint: [0.6, 0.62, 0.6], metal: 0.3, grime: 0.0, rough: 0.9 }),
  painted_metal:T('painted_metal', 1.0, [0.16, 0.05, 0.026], { metal: 0.1 }),
  chrome_rust:  T('rust_paint', 0.6, [0.35, 0.28, 0.18], { metal: 0.6, rough: 0.7, grime: 0.0 }),
  // wood / fabric
  planks:       T('planks', 2.0, [0.08, 0.058, 0.044], { tint: [1.5, 1.45, 1.4] }),
  wood_peel:    T('wood_peel', 1.2, [0.076, 0.061, 0.045], { tint: [1.6, 1.6, 1.5] }),
  wood_raw:     T('planks', 1.4, [0.16, 0.11, 0.07], { tint: [2.2, 1.9, 1.6], grime: 0.2 }),
  fabric:       T('fabric', 0.8, [0.12, 0.10, 0.08], { tint: [3.0, 2.8, 2.5], grime: 0.0 }),
  fabric_red:   T('fabric', 0.8, [0.18, 0.05, 0.04], { tint: [4.5, 1.6, 1.4], grime: 0.0 }),
  fabric_blue:  T('fabric', 0.8, [0.06, 0.08, 0.10], { tint: [1.6, 2.4, 3.0], grime: 0.0 }),
  nylon:        T('fabric', 0.6, [0.08, 0.09, 0.06], { tint: [1.15, 1.3, 0.85], rough: 0.55, grime: 0.0, macro: 0.5 }),
  mattress:     T('fabric', 0.9, [0.30, 0.25, 0.20], { tint: [7.0, 6.3, 5.4], grime: 0.0 }),
  // exterior
  grass:        T('grass', 2.5, [0.30, 0.22, 0.10], { grime: 0.0, macro: 0.5 }),
  leaves:       T('leaves', 2.5, [0.29, 0.18, 0.06], { grime: 0.0, macro: 0.4 }),
  forecourt:    T('leaves', 3.2, [0.16, 0.11, 0.045], { tint: [0.62, 0.62, 0.56], grime: 0.0, macro: 0.7, moss: 0.35, wet: 0.15 }),
  far_block:    T('plaster_dmg', 4.0, [0.12, 0.10, 0.085], { tint: [0.52, 0.5, 0.48], streak: 0.9, macro: 0.6, grime: 0.5 }),
  asphalt:      T('asphalt', 4.0, [0.068, 0.041, 0.027], { tint: [1.8, 1.9, 2.0], grime: 0.0 }),
  bark:         T('bark', 1.2, [0.18, 0.12, 0.045], { grime: 0.0 }),
  facade:       T('plaster_moss', 2.4, [0.27, 0.25, 0.21], { tint: [1.15, 1.12, 1.08], moss: 0.4, streak: 0.8 }),
  roof_ext:     T('concrete', 3.0, [0.10, 0.09, 0.08], { tint: [0.45, 0.43, 0.42], grime: 0.0 }),
  // procedural (generated in browser)
  tile_pool:    T('@tile_pool', 1.2, [0.30, 0.30, 0.26], { tint: [0.72, 0.7, 0.64], grime: 0.85, moss: 0.45, streak: 0.6, macro: 0.4, rough: 0.55 }),
  tile_floor:   T('@tile_poolfloor', 1.2, [0.25, 0.25, 0.21], { tint: [0.62, 0.6, 0.55], grime: 0.45, moss: 0.55, macro: 0.65, rough: 0.6, wet: 0.35 }),
  tile_teal:    T('@tile_teal', 0.6, [0.08, 0.25, 0.22], { grime: 0.3, moss: 0.2, rough: 0.4 }),
  tile_wall:    T('@tile_wall', 1.2, [0.16, 0.24, 0.19], { tint: [0.8, 0.8, 0.8], grime: 0.7, moss: 0.25, streak: 0.5, rough: 0.45 }),
  tile_white:   T('@tile_white', 0.9, [0.36, 0.36, 0.34], { tint: [0.86, 0.86, 0.84], grime: 0.5, streak: 0.5, rough: 0.35 }),
  tile_blue:    T('@tile_blue', 0.9, [0.16, 0.26, 0.32], { grime: 0.6, streak: 0.5, rough: 0.4 }),
  tile_mosaic:  T('@tile_mosaic', 0.8, [0.40, 0.43, 0.43], { tint: [0.85, 0.85, 0.84], grime: 0.45, moss: 0.2, macro: 0.45, rough: 0.45, wet: 0.3 }),
  coping:       T('@coping', 1.2, [0.28, 0.25, 0.20], { tint: [0.68, 0.66, 0.64], grime: 0.4, macro: 0.45, rough: 0.7 }),
  mural:        T('@mural', 1.0, [0.25, 0.25, 0.25], { grime: 0.2, streak: 0.6, macro: 0.2, rough: 0.45 }),
  roof_glass:   T('@roof_glass', 1.0, [0.05, 0.05, 0.05], { grime: 0.0, macro: 0.0, streak: 0.0, rough: 0.3, emissive: 'roof' }),
  dark:         T('concrete', 2.0, [0.02, 0.02, 0.02], { tint: [0.1, 0.1, 0.1], grime: 0 }),
  black_paint:  T('painted_metal', 1.0, [0.02, 0.02, 0.02], { tint: [0.12, 0.12, 0.12], grime: 0, metal: 0.2, rough: 0.6 }),
  white_paint:  T('rust_paint', 1.0, [0.45, 0.42, 0.36], { tint: [1.1, 1.1, 1.05], grime: 0.3 }),
  ceramic:      T('@tile_white', 0.5, [0.55, 0.55, 0.52], { grime: 0.3, rough: 0.25 }),
  cardboard:    T('fabric', 0.6, [0.30, 0.20, 0.10], { tint: [9.0, 6.5, 4.0], grime: 0.0 }),
  paper:        T('fabric', 0.4, [0.55, 0.52, 0.45], { tint: [14, 13.5, 12], grime: 0.0 }),
  plastic_dark: T('painted_metal', 0.5, [0.03, 0.03, 0.035], { tint: [0.2, 0.2, 0.22], rough: 0.35, grime: 0 }),
  bottle_green: T('painted_metal', 0.5, [0.03, 0.10, 0.04], { tint: [0.2, 0.7, 0.3], rough: 0.12, grime: 0 }),
  bottle_brown: T('painted_metal', 0.5, [0.10, 0.05, 0.015], { tint: [0.6, 0.35, 0.12], rough: 0.12, grime: 0 }),
  can:          T('rust_paint', 0.3, [0.40, 0.30, 0.25], { metal: 0.8, rough: 0.35, grime: 0 }),
  van:          T('rust_paint', 2.2, [0.42, 0.36, 0.26], { tint: [1.12, 1.1, 1.04], metal: 0.15, grime: 0.0 }),
  tyre:         T('fabric', 0.5, [0.02, 0.02, 0.02], { tint: [0.4, 0.4, 0.4], grime: 0 }),
  flags:        T('fabric', 0.5, [0.25, 0.08, 0.06], { grime: 0, macro: 0.2, sway: 1 }),
  locker:       T('rust_paint', 1.0, [0.18, 0.25, 0.10], { tint: [0.45, 0.85, 0.6], metal: 0.15, grime: 0.3 }),
  plastic_white:T('rust_paint', 0.5, [0.50, 0.48, 0.44], { tint: [1.25, 1.25, 1.2], rough: 0.5, grime: 0.3, macro: 0.2 }),
  plastic_red:  T('painted_metal', 0.5, [0.30, 0.06, 0.04], { tint: [1.9, 1.2, 1.4], rough: 0.4, grime: 0.1 }),
  plastic_blue: T('painted_metal', 0.5, [0.05, 0.12, 0.25], { tint: [0.35, 2.3, 9.5], rough: 0.4, grime: 0.1 }),
  tarp:         T('fabric', 1.2, [0.05, 0.13, 0.25], { tint: [0.9, 2.2, 4.0], rough: 0.6, grime: 0.0 }),
  corkboard:    T('fabric', 0.4, [0.38, 0.25, 0.13], { tint: [10, 7, 4.5], grime: 0.0 }),
  steel:        T('rust_paint', 0.8, [0.30, 0.30, 0.28], { tint: [0.75, 0.9, 1.1], metal: 0.7, rough: 0.5, grime: 0.2 }),
  enamel_white: T('rust_paint', 0.8, [0.55, 0.54, 0.50], { tint: [1.35, 1.4, 1.4], rough: 0.3, grime: 0.4 }),
  enamel_blue:  T('rust_paint', 0.8, [0.12, 0.22, 0.35], { tint: [0.35, 0.8, 1.6], rough: 0.35, grime: 0.3 }),
  bigsign:      T('@bigsign', 1, [0.16, 0.20, 0.13], { atlas: true, metal: 0.1, grime: 0.0, macro: 0.3, streak: 0.4, rough: 0.5 }),
  chainlink:    T('@chainlink', 1.0, [0.2, 0.2, 0.2], { alphaTest: true, metal: 0.5, rough: 0.6, grime: 0, macro: 0.2 }),
  weeds:        T('@weeds', 1, [0.12, 0.15, 0.05], { atlas: true, alphaTest: true, grime: 0, macro: 0.3, streak: 0, sway: 1, rough: 0.8 }),
  litter:       T('@litter', 1, [0.25, 0.17, 0.08], { atlas: true, alphaTest: true, grime: 0, macro: 0.3, streak: 0, rough: 0.9 }),
  ivy:          T('@leafcard', 1, [0.08, 0.12, 0.04], { atlas: true, alphaTest: true, grime: 0, macro: 0.4, streak: 0, sway: 0.3, rough: 0.6 }),
  // special
  glass:        T('@none', 1, [0, 0, 0], { special: 'glass', grime: 0, macro: 0, streak: 0 }),
  grate:        T('@grate', 0.5, [0.03, 0.03, 0.03], { alphaTest: true, metal: 0.4, rough: 0.6, grime: 0, macro: 0.3 }),
  signs:        T('@signs', 1, [0.3, 0.3, 0.3], { atlas: true, alphaTest: true, grime: 0.0, macro: 0.25, streak: 0.3, rough: 0.35 }),
  graffiti:     T('@graffiti', 1, [0.3, 0.3, 0.3], { atlas: true, blend: true, grime: 0.0, macro: 0.0, streak: 0.0, rough: 0.6 }),
  water:        T('@none', 1, [0.02, 0.02, 0.02], { special: 'water' }),
  foliage:      T('@leafcard', 1, [0.10, 0.14, 0.04], { alphaTest: true, grime: 0, macro: 0.3, streak: 0, sway: 1, rough: 0.7 }),
};

export const MAT_KEYS = Object.keys(MATS);
export const matIndex = (k) => MAT_KEYS.indexOf(k);

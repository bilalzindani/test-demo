// Set dressing for the hall: the fallen bay and what grows in it, the camp in the
// north aisle, things left on the pool side, stains, and the metadata the runtime
// needs (start points, sound sources, emitters).
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from '../map/builder.js';
import { HALL, POOL, poolFloorY, COLON_Z, BAY, BAYS, GALLERY, FALL, WIN, ROOF, WATER_Y, archY, NROOMS } from './layout.js';
import { grafUV, signUV, posterUV, stainUV } from './atlas.js';
import * as PR from './props.js';
import { mound, scatterChunks } from './hall.js';
import { climbIvy, hangIvy, leaves, growth, plant } from './flora.js';

const P = { lm: false, collide: false };
const bayX = (k) => HALL.x0 + BAY * k;
export const inPool = (x, z, m = 0) => x > POOL.x0 - m && x < POOL.x1 + m && z > POOL.z0 - m && z < POOL.z1 + m;
const nearColumn = (x, z, r = 0.75) => { for (let k = 1; k < BAYS; k++) if (Math.abs(x - bayX(k)) < r && Math.abs(z - COLON_Z) < r) return true; return false; };
const inHall = (x, z) => x > HALL.x0 + 0.1 && x < HALL.x1 - 0.1 && z > HALL.z0 + 0.1 && z < HALL.z1 - 0.1;
const floorAt = (x, z) => !inHall(x, z) || nearColumn(x, z, 0.4) ? null : inPool(x, z) ? poolFloorY(x) : inPool(x, z, 0.62) ? null : 0;

// flat things on walls. axis is the way the wall faces
export function onWall(B, mat, uv, axis, x, y, z, w, h, opts = {}) {
  const A = { '-z': [V3(x + w / 2, y, z), V3(-w, 0, 0)], '+z': [V3(x - w / 2, y, z), V3(w, 0, 0)], '+x': [V3(x, y, z + w / 2), V3(0, 0, -w)], '-x': [V3(x, y, z - w / 2), V3(0, 0, w)] }[axis];
  B.decal(mat, opts.host || null, A[0], A[1], V3(0, h, 0), uv, { probe: !opts.host, offset: opts.offset ?? 0.006, color: opts.color });
}
const graf = (B, name, axis, x, y, z, w, h, o) => onWall(B, 'graffiti', grafUV(name), axis, x, y, z, w, h, o);
const stain = (B, name, axis, x, y, z, w, h, o) => onWall(B, 'grime_decal', stainUV(name), axis, x, y, z, w, h, { offset: 0.004, ...o });

export function dressHall(B, rng) {
  const C = B.charts_named || {};
  // ================================================================ the fallen bay
  const fy = (x) => poolFloorY(x);
  const top = mound(B, rng, FALL.cx, 0, FALL.cz, 3.5, 4.3, 1.25, { floor: fy, n: 34, chunks: 300 });
  const base = (x, z) => inPool(x, z, -0.05) ? top(x, z) : null;
  // pieces of the slab, tipped into the heap, bars still in them
  for (const [x, z, w, d, ry, rx, rz, y] of [[5.1, -3.5, 2.3, 1.5, 0.5, 0.42, 0.16, 0.42], [8.3, 0.6, 1.9, 1.7, -0.7, -0.35, 0.3, 0.34], [7.2, -4.7, 1.6, 1.1, 1.3, 0.2, -0.55, 0.28], [4.6, 1.4, 1.5, 1.2, 0.2, -0.62, 0.1, 0.22], [8.9, -2.6, 1.2, 0.9, 2.2, 0.7, 0.2, 0.3]]) {
    B.pushTRS(x, top(x, z) + y * 0.55, z, ry, rx, rz); B.box('concrete_lt', 0, 0, 0, w, 0.17, d, { lm: false, uvWorld: false, uo: x, vo: z, color: [1, 1, 1, 0.3] });
    for (let i = 0; i < 7; i++) { const s = rng.chance(0.5) ? 1 : -1, zz = rng.f(-d / 2, d / 2), l = rng.f(0.2, 0.75); B.tube('rust', [V3(s * (w / 2 - 0.1), 0, zz), V3(s * (w / 2 + l * 0.5), rng.f(-0.03, 0.05), zz), V3(s * (w / 2 + l), rng.f(-0.25, 0.3), zz + rng.f(-0.15, 0.15))], 0.007, 5); } B.pop();
  }
  // a length of arch lies across the south pool side
  for (const [id, x, z, s, ry] of [['boulder', 5.9, -2.2, 0.42, 0.4], ['boulder', 7.7, -1.4, 0.36, 2.1], ['boulder', 6.6, 1.6, 0.30, 4.0]]) B.model(id, { x, y: top(x, z) - 0.12, z, ry, rx: 0.3, s, tint: [0.85, 0.82, 0.78], far: 60 });
  B.model('tree_a', { x: 6.3, y: top(6.3, -0.9) - 0.12, z: -0.9, ry: 1.1, s: 1.12, far: 90 });
  B.colBox(6.3, 0.6, -0.9, 0.16, 2.4, 0.16);
  B.model('shrub_e', { x: 8.6, y: top(8.6, -0.7) - 0.05, z: -0.7, ry: 0.4, s: 1.0 }); B.model('shrub_e', { x: 4.6, y: top(4.6, -1.8) - 0.05, z: -1.8, ry: 2.4, s: 0.8 });
  growth(B, rng, FALL.cx, FALL.cz, 3.3, 4.1, { fern: 22, tall: 44, mid: 16, weed: 26, dry: 10 }, base);
  growth(B, rng, FALL.cx, FALL.cz, 4.9, 5.2, { weed: 22, mid: 10, tall: 14 }, base, 0.75);
  leaves(B, rng, FALL.cx, FALL.cz, 5.0, 5.2, 70, base, { pow: 0.5 });
  // the wall under the south window went too
  const gx = bayX(7.5); mound(B, rng, gx, 0, -10.1, 1.9, 1.35, 0.42, { n: 20, chunks: 90, floor: () => 0 });
  growth(B, rng, gx, -10.3, 1.8, 1.0, { fern: 7, tall: 16, weed: 10, nettle: 3 }, (x, z) => z < -10.95 ? null : 0.12);
  leaves(B, rng, gx, -9.9, 2.6, 1.7, 26, (x, z) => (inHall(x, z) ? 0.02 : null));
  // north side: what fell on the gallery front
  scatterChunks(B, rng, 6.6, 5.3, 2.2, 0.7, 40, () => 0.02); scatterChunks(B, rng, 6.8, -8.0, 3.2, 0.8, 34, () => 0.02);

  // ================================================================ ivy
  const winClear = (xc) => (s, y) => { const x = xc + s; if (y > WIN.sill - 0.1 && y < WIN.head + 0.05) { const k = Math.floor((x - HALL.x0) / BAY), c = bayX(k + 0.5); if (Math.abs(x - c) < WIN.w / 2 - 0.08) return rng.chance(0.25); } return true; };
  climbIvy(B, rng, V3(bayX(7) + 0.1, 0, HALL.z0 + 0.02), V3(1, 0, 0), V3(0, 0, 1), 7.4, 0.75, 1.2, winClear(bayX(7) + 0.1));
  climbIvy(B, rng, V3(bayX(8) - 0.1, 0, HALL.z0 + 0.02), V3(1, 0, 0), V3(0, 0, 1), 5.2, 0.7, 1.0, winClear(bayX(8) - 0.1));
  climbIvy(B, rng, V3(bayX(8), 1.0, HALL.z0 + 0.6), V3(1, 0, 0), V3(0, 0, 1), 4.0, 0.3, 1.3);
  hangIvy(B, rng, V3(FALL.x0 + 0.1, ROOF.yB, -5.4), V3(FALL.x0 + 0.3, ROOF.yB, -8.1), V3(1, 0, 0), 0.5, 3.6, 4);
  hangIvy(B, rng, V3(FALL.x1 - 0.2, ROOF.yB, -5.2), V3(FALL.x1 - 0.2, ROOF.yB, -8.1), V3(-1, 0, 0), 0.4, 2.4, 4);
  hangIvy(B, rng, V3(gx - 1.35, WIN.head + 0.05, HALL.z0 + 0.04), V3(gx + 1.3, WIN.head + 0.05, HALL.z0 + 0.04), V3(0, 0, 1), 0.4, 2.6, 5);
  hangIvy(B, rng, V3(bayX(7) + 0.4, GALLERY.y + 0.62, GALLERY.z0 - 0.12), V3(bayX(8) + 0.6, GALLERY.y + 0.62, GALLERY.z0 - 0.12), V3(0, 0, -1), 0.3, 1.9, 5);

  // ================================================================ blown leaves and damp corners
  for (const [x, z, rx, rz, n] of [[-20.2, -10.3, 3.5, 0.6, 26], [-4, -10.4, 5, 0.5, 30], [14, -10.2, 5, 0.7, 34], [24.8, -9, 1.0, 2.0, 26], [24.6, 4.2, 1.2, 1.6, 16], [14, -5.5, 2.5, 3, 22], [-24.8, 7.6, 1.0, 2.4, 14], [-2, 5.6, 7, 0.45, 26], [18, -3, 6, 5, 26], [-13, -8.6, 7, 1.2, 18]]) leaves(B, rng, x, z, rx, rz, n, floorAt);
  leaves(B, rng, 11.2, -1.5, 0.8, 5, 26, floorAt); leaves(B, rng, 2.2, -1, 3, 5, 26, (x, z) => (poolFloorY(x) > WATER_Y + 0.02 ? floorAt(x, z) : null));
  leaves(B, rng, -3, GALLERY.z0 + 0.7, 18, 0.5, 30, (x, z) => GALLERY.y); leaves(B, rng, 6.5, 7.2, 3, 1.0, 14, () => GALLERY.y);
  // afloat: gathered by the ropes and in the corners the draught pushes them to
  const afloat = (x, z) => (x > POOL.x0 + 0.1 && x < 0.9 && z > POOL.z0 + 0.1 && z < POOL.z1 - 0.1 ? WATER_Y - 0.002 : null);
  leaves(B, rng, -20.3, 3.6, 2.6, 1.2, 40, afloat, { s: 0.8 }); leaves(B, rng, -6, 3.9, 6, 0.7, 34, afloat, { s: 0.7 }); leaves(B, rng, -9, -4.6, 9, 0.5, 26, afloat, { s: 0.7 }); leaves(B, rng, -1.2, -1, 2, 5, 34, afloat, { s: 0.8 }); leaves(B, rng, -12, -1, 9, 5, 30, afloat, { s: 0.55 });
  B.model('duck', { x: -5.2, y: WATER_Y - 0.05, z: 2.5, ry: 2.2, collide: false }); B.model('lifebuoy', { x: -13.4, y: WATER_Y - 0.02, z: -2.9, rx: -Math.PI / 2 + 0.06, ry: 0.7, collide: false }); B.model('branch_a', { x: -8.2, y: WATER_Y - 0.12, z: -5.6, ry: 1.1, s: 1.5, collide: false });
  B.model('chair', { x: -10.6, y: poolFloorY(-10.6) - 0.05, z: 1.0, ry: 0.8, rx: -1.25, rz: 0.2, collide: false }); B.model('tyre', { x: -1.3, y: poolFloorY(-1.3) + 0.02, z: 3.4, rx: -Math.PI / 2 + 0.12, ry: 0.4, collide: false });
  growth(B, rng, 2.6, 4.2, 3.4, 0.25, { weed: 9, mid: 4 }, floorAt, 0.7); growth(B, rng, 11.6, -1.5, 0.3, 5, { weed: 10, fern: 3 }, floorAt, 0.7);

  // ================================================================ hung in the arches: pendant lamps, some down
  for (let k = 1; k < BAYS; k++) for (const z of [-4.3, 3.2]) {
    if (k === 8 || (k === 7 && z < 0)) continue; const x = bayX(k), ya = archY(z) - 0.25, drop = k === 7 ? 4.6 : k === 3 && z > 0 ? 3.9 : 2.1, tilt = drop > 3 ? 0.22 : rng.f(-0.03, 0.03);
    B.model('lamp_pendant', { x, y: ya - drop - 1.3, z, ry: rng.f(0, 6), rz: tilt, collide: false, far: 70 }); B.tube('dark', [V3(x, ya, z), V3(x + tilt * 0.3, ya - drop, z)], 0.007, 5);
  }
  B.model('lamp_pendant', { x: 9.4, y: 0.17, z: -9.0, rx: 1.42, ry: 0.7, collide: false }); B.model('lamp_pendant', { x: -2.6, y: poolFloorY(-2.6) + 0.14, z: -3.6, rx: 1.42, ry: 2.4, collide: false });
  for (let k = 0; k < BAYS; k++) if (k !== 7) B.model('lamp_caged', { x: bayX(k + 0.5), y: GALLERY.y - GALLERY.t - 0.42, z: 8.8, ry: 0, rx: Math.PI, s: 0.55, collide: false, far: 30 });

  // ================================================================ along the pool side
  for (const [k, id] of [[1.5, 'bench'], [2.5, 'bench'], [4.5, 'bench'], [9.5, 'bench'], [10.5, 'bench']]) B.model(id, { x: bayX(k) + rng.f(-0.4, 0.4), y: 0, z: HALL.z0 + 0.45, ry: rng.f(-0.07, 0.07), s: 1.15 });
  B.model('bench', { x: -11.2, y: 0, z: -9.0, ry: 2.5, s: 1.15 }); B.model('bench', { x: 21.4, y: 0.02, z: -4.6, ry: 1.2, rx: -1.45, s: 1.15 });
  B.model('chair', { x: -19.4, y: 0, z: -9.9, ry: 0.5 }); B.model('chair', { x: 13.2, y: 0.3, z: 5.4, ry: 1.7, rx: -1.5, collide: false }); B.model('ladder', { x: 15.2, y: 0, z: -9.6, ry: 0.6 });
  B.model('wetsign', { x: 0.4, y: 0, z: -8.7, ry: 0.5, s: 1.0, collide: false }); B.model('broom', { x: -15.2, y: 0.02, z: -10.66, rx: -0.17, ry: 0.1, collide: false }); PR.bucket(B, rng, -15.8, 0, -10.4, 'enamel_white');
  B.model('suitcase', { x: 22.6, y: 0, z: 2.6, ry: 0.8 }); B.model('boots', { x: -23.2, y: 0, z: 9.6, ry: 2.2, collide: false }); B.model('trashbag', { x: 24.9, y: 0, z: 8.6, ry: 1.0 }); B.model('trashbag', { x: 24.4, y: 0, z: 9.3, ry: 2.8, s: 0.85 });
  B.model('drum_blue', { x: -25.2, y: 0, z: 5.0 }); B.model('drum_blue', { x: -25.0, y: 0.31, z: 3.8, rx: Math.PI / 2, ry: 0.4 }); B.model('crate_red', { x: -24.4, y: 0, z: 5.7, ry: 0.5, s: 1.3 }); B.model('bin', { x: 25.2, y: 0, z: -3.4, ry: -1.4 });
  B.model('pipe_long', { x: 18.2, y: 0.1, z: -9.9, rz: Math.PI / 2, ry: 0.15, collide: false }); B.model('pipe_bend', { x: 19.6, y: 0.1, z: -9.4, rx: 1.2, ry: 0.6, collide: false });
  // lifebuoys on their hooks
  for (const k of [2, 5, 10]) { const x = bayX(k); B.box('planks', x, 2.0, HALL.z0 + 0.56, 0.5, 0.07, 0.03, P); B.model('lifebuoy', { x, y: 1.55, z: HALL.z0 + 0.64, collide: false, s: 0.86 }); }
  for (const k of [3, 9]) B.model('extinguisher', { x: bayX(k), y: 0.95, z: COLON_Z + 0.5, ry: 0, collide: false });
  // signs and posters
  onWall(B, 'signs', posterUV('RULES'), '+x', HALL.x0 + 0.005, 1.55, 8.4, 0.62, 1.24); onWall(B, 'signs', posterUV('GALA'), '-z', -14.9, 1.6, HALL.z1 - 0.005, 0.62, 1.24); onWall(B, 'signs', posterUV('HOURS'), '-x', HALL.x1 - 0.005, 1.6, 4.6, 0.66, 1.32); onWall(B, 'signs', posterUV('GALA'), '-z', 4.6, 1.55, HALL.z1 - 0.005, 0.62, 1.24);
  onWall(B, 'signs', signUV('DEEP END'), '+x', HALL.x0 + 0.005, 1.62, -9.0, 1.3, 0.325); onWall(B, 'signs', signUV('NO DIVING'), '+z', bayX(9), 2.3, HALL.z0 + 0.545, 0.66, 0.165); onWall(B, 'signs', signUV('SHALLOW END'), '+z', bayX(10), 2.35, HALL.z0 + 0.545, 0.66, 0.165);
  for (const [k, t] of [[4, 'SPECTATORS'], [6, 'NO DIVING'], [9, 'TO THE BATHS']]) onWall(B, 'signs', signUV(t), '+z', bayX(k), 2.25, COLON_Z - 0.335, 0.6, 0.15);

  // ================================================================ the camp, out of the wind in the north aisle
  const fire = { x: -2.7, z: 8.15 };
  B.model('drum_stove', { x: fire.x, y: 0, z: fire.z, ry: 0.9 }); B.lights.push({ type: 'fire', pos: [fire.x, 0.98, fire.z] }); B.emitters.push({ type: 'fire', pos: [fire.x, 0.80, fire.z] }); B.sounds.push({ id: 'fire', pos: [fire.x, 0.8, fire.z], ref: 1.2 });
  B.model('sofa', { x: -2.9, y: 0, z: 10.2, ry: Math.PI + 0.06, tint: [0.8, 0.78, 0.76] }); PR.drape(B, rng, -3.4, 0.42, 9.95, 0.05, 0.9, 1.0, 'fabric_red', (x, z) => (z > 0.1 ? 0.25 : 0) - Math.max(0, -z - 0.35) * 1.4, 12, 0.03);
  B.model('chair', { x: -4.6, y: 0, z: 8.7, ry: 1.9 }); B.model('crate_red', { x: -1.2, y: 0, z: 9.0, ry: 0.4, s: 1.35 }); B.model('tv', { x: -0.4, y: 0.35, z: 10.3, ry: -2.8 }); B.model('crate_red', { x: -0.4, y: 0, z: 10.3, ry: 0.2, s: 1.35 });
  B.model('suitcase', { x: 0.9, y: 0, z: 10.5, ry: 0.15 }); B.model('boots', { x: -1.7, y: 0, z: 9.7, ry: 0.8, collide: false }); B.model('box', { x: 1.7, y: 0, z: 10.3, ry: 0.3, s: 1.1 }); B.model('duck', { x: 1.7, y: 0.37, z: 10.3, ry: -2.6, collide: false, s: 0.8 });
  PR.mattress(B, rng, -6.6, 0, 9.9, Math.PI / 2 + 0.06); PR.drape(B, rng, -6.3, 0.17, 9.85, Math.PI / 2, 0.95, 1.3, 'fabric_blue', (x, z) => 0.05 * Math.cos(x * 3), 14, 0.035); PR.cardboard(B, rng, -5.4, 0, 8.2, 0.4, 1.0, 1.4);
  for (const [x, z] of [[-1.35, 8.5], [-3.9, 9.4], [-5.6, 9.2], [-1.0, 8.4], [-4.0, 7.6]]) PR.bottle(B, rng, x, 0, z, rng.chance(0.4)); PR.bottle(B, rng, -1.2, 0.35, 9.0); for (const [x, z] of [[-1.9, 7.6], [-3.6, 7.5], [-0.5, 9.0]]) PR.can(B, rng, x, 0, z);
  PR.candle(B, rng, -1.05, 0.35, 9.12); for (const [x, z, r, l] of [[-1.6, 6.95, 0.1, 1.0], [-1.55, 7.1, 0.3, 0.9], [-1.7, 7.02, -0.2, 1.1]]) B.model('branch_c', { x, y: 0.02, z, ry: r, s: l, collide: false });
  B.model('log', { x: -3.9, y: -0.02, z: 7.25, ry: 0.2, s: [0.28, 0.34, 0.34] }); // something to sit on
  // washing line between two columns
  { const a = V3(bayX(4) + 0.36, 2.35, COLON_Z), b = V3(bayX(5) - 0.36, 2.3, COLON_Z), at = (t) => a.clone().lerp(b, t).add(V3(0, -0.22 * 4 * t * (1 - t), 0)); B.tube('rope', [...Array(13)].map((_, i) => at(i / 12)), 0.004, 4); for (const [t, w, l, m] of [[0.2, 0.62, 0.95, 'fabric_blue'], [0.45, 0.5, 0.7, 'fabric'], [0.7, 0.7, 1.15, 'stripe']]) { const p = at(t); hung(B, rng, p, w, l, m); } }
  // stair foot and gallery
  B.model('box', { x: 17.2, y: 0, z: 10.4, ry: 0.4, s: 1.15 }); B.model('box', { x: 17.3, y: 0.39, z: 10.45, ry: 1.2, s: 1.0 }); B.model('trashbag', { x: 16.4, y: 0, z: 10.4, ry: 0.4 });
  B.model('chair', { x: -9.5, y: GALLERY.y, z: 6.9, ry: 3.0 }); B.model('chair', { x: -13.2, y: GALLERY.y, z: 6.95, ry: 3.3 }); B.model('bench', { x: -19.6, y: GALLERY.y, z: 6.9, ry: Math.PI, s: 1.15 }); B.model('bench', { x: 14.0, y: GALLERY.y, z: 6.9, ry: Math.PI + 0.1, s: 1.15 }); B.model('suitcase', { x: -8.8, y: GALLERY.y, z: 6.8, ry: 0.5 }); B.model('boots', { x: -17.0, y: GALLERY.y, z: 9.2, ry: 0.3, collide: false });
  PR.drape(B, rng, -16.6, GALLERY.y + 0.95, GALLERY.z0 + 0.05, 0, 1.4, 0.9, 'fabric', (x, z) => -Math.abs(z) * 1.0 + 0.3, 10, 0.02);
  for (let i = 0; i < 30; i++) { const x = rng.f(HALL.x0 + 0.6, 16.5), z = rng.f(GALLERY.z0 + 0.4, 9.2), r = rng.next(); if (r < 0.55) PR.paper(B, rng, x, GALLERY.y, z, 0.2); else if (r < 0.75) PR.bottle(B, rng, x, GALLERY.y, z, true); else PR.can(B, rng, x, GALLERY.y, z); }
  scatterChunks(B, rng, 6.5, 7.6, 2.6, 1.2, 40, () => GALLERY.y + 0.02);
  for (let i = 0; i < 26; i++) { const x = rng.f(HALL.x0 + 0.8, HALL.x1 - 0.8), z = rng.pick([rng.f(-10.6, -7.8), rng.f(5.3, 10.6)]); if (nearColumn(x, z) || inPool(x, z, 0.7)) continue; const r = rng.next(); if (r < 0.6) PR.paper(B, rng, x, 0, z, 0.2); else if (r < 0.8) PR.can(B, rng, x, 0, z); else PR.bottle(B, rng, x, 0, z, true); }
  for (const [x, z, rx, rz, n] of [[-8, -10.5, 4, 0.3, 26], [20, -10.4, 4, 0.4, 30], [-25.5, 0, 0.3, 5, 14], [13, 10.5, 3, 0.3, 14], [25.5, 0, 0.3, 6, 16]]) scatterChunks(B, rng, x, z, rx, rz, n, () => 0.01);

  // ================================================================ writing
  graf(B, 'LAST', '-z', -1.6, -0.98, POOL.z1 - 0.012, 1.5, 0.66); graf(B, 'ONE', '-z', -3.4, -1.0, POOL.z1 - 0.012, 1.5, 0.66); graf(B, 'IN', '-z', -4.9, -1.02, POOL.z1 - 0.012, 1.5, 0.66);
  graf(B, 'ripples', '+z', bayX(3), 2.1, HALL.z0 + 0.55, 0.66, 0.33); graf(B, 'QUILL', '-z', -17.4, 1.6, HALL.z1 - 0.01, 1.5, 0.75); graf(B, 'KESTREL', '-z', 7.2, 1.55, HALL.z1 - 0.01, 2.4, 1.2); graf(B, 'MOTH', '-z', 13.6, 1.6, HALL.z1 - 0.01, 1.4, 0.7); graf(B, 'HUSH', '-x', HALL.x1 - 0.01, 1.7, -7.4, 1.5, 0.75);
  graf(B, 'heron', '+x', HALL.x0 + 0.01, 1.5, 9.7, 0.9, 0.45); graf(B, 'tally', '-z', -5.9, 1.55, HALL.z1 - 0.01, 1.1, 0.55); graf(B, 'float', '+x', HALL.x0 + 0.01, 1.55, 6.9, 1.2, 0.6); graf(B, 'wren', '+z', bayX(6), 1.3, COLON_Z - 0.37, 0.6, 0.3); graf(B, 'PLUM', '+z', bayX(10), 1.2, COLON_Z - 0.37, 0.62, 0.31); graf(B, 'cross', '+z', bayX(8), 2.2, HALL.z0 + 0.55, 0.6, 0.3); graf(B, 'survey', '+z', bayX(7), 2.5, HALL.z0 + 0.55, 0.62, 0.31); graf(B, 'fish', '+z', 8.2, -0.92, POOL.z0 + 0.012, 1.1, 0.5);
  graf(B, 'OTTO', '-z', -10.6, GALLERY.y + 1.5, HALL.z1 - 0.01, 0.9, 0.45); graf(B, 'SALT 19', '+z', -15.6, -1.0, POOL.z0 + 0.012, 1.3, 0.6);

  // ================================================================ leaks
  for (let k = 0; k < BAYS; k++) { const x = bayX(k + 0.5); for (const s of [-1, 1]) if (rng.chance(0.75)) stain(B, rng.pick(['runs', 'runs2', 'drip']), '+z', x + s * rng.f(0.7, 1.3), rng.f(0.1, 0.5), HALL.z0, rng.f(0.5, 0.8), WIN.sill - 0.45); }
  for (let k = 1; k < BAYS; k++) { const x = bayX(k); if (rng.chance(0.8)) stain(B, rng.pick(['runs', 'rust', 'runs2']), '+z', x + rng.f(-0.12, 0.12), 1.4, HALL.z0 + 0.54, 0.42, rng.f(1.4, 2.1)); if (rng.chance(0.7)) stain(B, rng.pick(['rust2', 'runs']), '+z', x, 2.0, COLON_Z - 0.33, 0.44, rng.f(0.9, 1.25)); }
  for (const [z, w, h, n] of [[-9.6, 1.6, 4.2, 'runs'], [-8.0, 1.2, 3.4, 'runs2'], [8.6, 1.8, 4.6, 'runs2'], [10, 1.4, 5.0, 'runs']]) { stain(B, n, '+x', HALL.x0, 8.8 - h, z, w, h, { host: C.west }); stain(B, n === 'runs' ? 'runs2' : 'runs', '-x', HALL.x1, 8.8 - h, z, w, h, { host: C.east }); }
  for (const x of [-22, -16.5, -8.2, -2.4, 3.2, 12.4, 21.6]) stain(B, rng.pick(['runs', 'runs2', 'damp']), '-z', x, 8.15 - 2.7, HALL.z1, rng.f(1.2, 2.0), 2.6, { host: C.northHigh });
  stain(B, 'soot', '-z', -2.7, 1.4, HALL.z1, 1.9, 2.2, { host: C.northLow });
  for (const [x, z, s] of [[-16, 8.6, 2.4], [-7.8, 7.8, 1.8], [2.8, 9.2, 2.6], [12.5, 8.4, 2.2]]) B.decal('grime_decal', C.aisleCeil, V3(x - s / 2, GALLERY.y - GALLERY.t, z - s / 2), V3(s, 0, 0), V3(0, 0, s), stainUV('damp'), { offset: 0.004 });
  for (const [x, z, s] of [[-19, -9, 2.2], [-9.5, -8.9, 1.8], [16, -6, 3], [22.4, 1, 2.4], [-23.6, 1.6, 2], [1.5, 8.2, 1.8]]) B.decal('grime_decal', C.deck, V3(x - s / 2, 0, z + s / 2), V3(s, 0, 0), V3(0, 0, -s), stainUV(rng.pick(['damp', 'damp2'])), { offset: 0.003 });

  // ================================================================ water still finding its way in
  for (const [x, z] of [[-17.2, -3.0], [-11.4, 1.6], [-6.6, -5.2], [-3.2, 0.4], [-19.2, 2.4], [-14.0, -6.0], [1.0, -2.6], [15.6, -7.9], [-9.0, 8.4]]) { const wet = inPool(x, z) && poolFloorY(x) < WATER_Y, f = wet ? WATER_Y : floorAt(x, z) ?? 0; B.emitters.push({ type: 'drip', pos: [x, z > 6 ? GALLERY.y - 0.4 : Math.min(12.6, archY(z) - 0.3), z], floor: f, wet }); B.sounds.push({ id: 'drip', pos: [x, f, z], ref: 0.5 }); }
  for (const [x, z] of [[-11.0, 19.0], [-8.0, 19.0], [-13.3, 14.0]]) { B.emitters.push({ type: 'shower', pos: [x, 2.0, z - 0.25 * (z > 18 ? 1 : 0)], dir: z > 18 ? [0, -0.3, -1] : [1, -0.3, 0] }); B.sounds.push({ id: 'shower', pos: [x, 1.6, z], ref: 1.0 }); }
  B.sounds.push({ id: 'hum', pos: [-25, 1.2, 15.5], ref: 1.0 }); for (const p of [[-12, 10.5, 0], [8, 10.8, -4], [20, 10.2, 3]]) B.sounds.push({ id: 'pigeon', pos: p, ref: 2.0 });

  B.spawns = {
    '': { pos: [-21.8, 0, 2.0], yaw: -1.5, pitch: -0.13, name: 'The deep end' },
    shallow: { pos: [24.4, 0, 1.4], yaw: 1.36, pitch: 0.05, name: 'The shallow end' },
    windows: { pos: [-24.2, 0, -9.2], yaw: -1.32, pitch: 0.04, name: 'The long windows' },
    camp: { pos: [-6.3, 0, 7.3], yaw: -1.95, pitch: -0.08, name: 'The camp' },
    gallery: { pos: [-20.5, GALLERY.y, 7.2], yaw: -1.15, pitch: -0.10, name: 'The gallery' },
    board: { pos: [-18.75, 5.18, -1.25], yaw: -Math.PI / 2, pitch: -0.30, name: 'The five-metre board' },
    filter: { pos: [-15.4, 0, 12.8], yaw: 0.95 + Math.PI / 2, pitch: 0.0, name: 'The filter room' },
    showers: { pos: [-5.0, 0, 13.0], yaw: 2.2, pitch: -0.05, name: 'The showers' },
    firstaid: { pos: [15.0, 0, 12.8], yaw: 2.35, pitch: -0.02, name: 'First aid' },
    street: { pos: [51.6, 0, 2.6], yaw: 1.60, pitch: 0.06, name: 'Marrow Street' },
  };
}

// cloth over a line, creased, hanging in the y-x plane
export function hung(B, rng, p, w, l, mat) {
  const nx = 12, ny = 8, pos = [], nrm = [], uv = [], idx = [], ph = rng.f(0, 6); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx - 0.5, v = j / ny, dz = Math.sin(u * 14 + ph) * 0.018 * (0.4 + v) + Math.sin(u * 5 + ph + v * 2) * 0.03 * v; pos.push(p.x + u * w * (1 - 0.05 * v), p.y - v * l - 0.03 * Math.abs(Math.sin(u * 6)) * v, p.z + dz); const s = Math.cos(u * 14 + ph) * 0.25 * (0.4 + v), L = Math.hypot(s, 1); nrm.push(s / L, 0, -1 / L); uv.push(u * w * 1.6, -v * l * 1.6); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } B.mesh(mat, pos, nrm, uv, idx, { ...P, color: (_, i) => [1, 1, 1, Math.floor(i / (nx + 1)) / ny * 0.4] });
}

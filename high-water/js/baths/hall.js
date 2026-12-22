// The pool hall: concrete arches, stepped clerestory roof, steel windows, the pool itself.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from '../map/builder.js';
import { wall, stair } from '../map/arch.js';
import { HALL, BAY, BAYS, POOL, POOL_PROFILE, poolFloorY, COLON_Z, GALLERY, CABIN_Z, ROOF, ARCH, archY, FALL, WIN, WATER_Y } from './layout.js';
import { signUV, posterUV } from './atlas.js';

const P = { lm: false, collide: false };
const bayX = (k) => HALL.x0 + BAY * k;
export const DADO = 1.375;

export function buildHall(B, rng) {
  const charts = {}; B.floorY = 0;
  southWall(B, rng, charts); northWall(B, rng, charts); endWalls(B, rng, charts);
  deckAndPool(B, rng, charts); gallery(B, rng, charts); arches(B, rng, charts); roof(B, rng, charts);
  divingStage(B, rng); springboard(B); attendantChair(B, -6.6, -9.2); laneRopes(B, rng);
  return charts;
}

// ------------------------------------------------------------------ glazing
const tint = (rng) => { const g = rng.f(0.75, 1.0); return [0.95 * g, g, 0.95 * g, rng.f(0.25, 0.8)]; };
// steel window: o = lower left corner, U/V = full extents, n = columns x rows; keep = chance a pane survives
export function steelWindow(B, rng, o, U, Vv, nx, ny, keep, opts = {}) {
  const w = U.length(), h = Vv.length(), u = U.clone().normalize(), v = Vv.clone().normalize(), n = new THREE.Vector3().crossVectors(u, v);
  B.push(new THREE.Matrix4().makeBasis(u, v, n).setPosition(o)); const fr = opts.frame ?? 0.05, bar = opts.bar ?? 0.028, d = opts.depth ?? 0.05; const mat = opts.mat || 'iron';
  for (const x of [fr / 2, w - fr / 2]) B.box(mat, x, h / 2, 0, fr, h, d, P); for (const y of [fr / 2, h - fr / 2]) B.box(mat, w / 2, y, 0, w, fr, d, P);
  for (let i = 1; i < nx; i++) { const heavy = opts.mull && i % opts.mull === 0; if (opts.bent && rng.chance(0.4)) continue; B.box(mat, i * w / nx, h / 2, 0, heavy ? 0.055 : bar, h, heavy ? d * 1.2 : d * 0.75, P); }
  for (let j = 1; j < ny; j++) { const heavy = opts.trans && j % opts.trans === 0; if (opts.bent && rng.chance(0.4)) continue; B.box(mat, w / 2, j * h / ny, 0, w, heavy ? 0.055 : bar, heavy ? d * 1.2 : d * 0.75, P); }
  const pw = w / nx, ph = h / ny;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = i * pw, y = j * ph, r = rng.next(); if (r > keep + 0.14) continue;
    const a = V3(x, y, 0), c = tint(rng);
    if (r > keep) { // a shard still held by the putty
      const cx = rng.chance(0.5) ? 0 : pw, cy = rng.chance(0.65) ? 0 : ph, sx = cx ? -1 : 1, sy = cy ? -1 : 1, q = [[cx, cy], [cx + sx * pw * rng.f(0.4, 1), cy], [cx + sx * pw * rng.f(0.1, 0.5), cy + sy * ph * rng.f(0.25, 0.7)], [cx, cy + sy * ph * rng.f(0.5, 1)]];
      const pos = q.flatMap(([a1, b1]) => [x + a1, y + b1, 0]); B.mesh('glass', pos, [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], null, sx * sy > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2], { ...P, color: c }); continue;
    }
    B.quad('glass', a, V3(pw, 0, 0), V3(0, ph, 0), { ...P, uvWorld: false, color: c });
  }
  B.pop();
}

// ------------------------------------------------------------------ walls
function southWall(B, rng, charts) {
  const { x0, x1, z0, H, T } = HALL, wins = []; for (let i = 0; i < BAYS; i++) { const xc = bayX(i + 0.5); wins.push({ s0: xc - WIN.w / 2, s1: xc + WIN.w / 2, y0: WIN.sill, y1: WIN.head, xc }); }
  const gap = wins[7], g0 = gap.xc - 1.15, g1 = gap.xc + 1.3; // the wall under this window went out with the roof
  for (const [a, b] of [[x0, g0], [g1, x1]]) { B.quad('tile_wall', V3(a, 0, z0), V3(b - a, 0, 0), V3(0, DADO, 0)); B.quad('facade', V3(b, 0, z0 - T), V3(a - b, 0, 0), V3(0, DADO, 0), { density: 0.4 }); }
  charts.south = wall(B, 'plaster', V3(0, 0, z0), V3(1, 0, 0), x0, x1, DADO, H + 0.05, wins, { thick: T, back: 'facade', reveal: 'plaster_hi', backDensity: 0.35 });
  // the breach: ragged brick
  B.quad('brick', V3(g0, 0.12, z0), V3(0, 0, -T), V3(0, WIN.sill - 0.12, 0)); B.quad('brick', V3(g1, 0.12, z0 - T), V3(0, 0, T), V3(0, WIN.sill - 0.12, 0));
  B.quad('rubble', V3(g0, 0.12, z0), V3(g1 - g0, 0, 0), V3(0, 0, -T)); B.quad('brick', V3(g0, 0, z0), V3(g1 - g0, 0, 0), V3(0, 0.12, 0)); B.quad('facade', V3(g1, 0, z0 - T), V3(g0 - g1, 0, 0), V3(0, 0.12, 0), { density: 0.4 });
  for (const s of [0, 1]) for (let c = 0; c < 17; c++) { const L = rng.f(0.03, 0.26) * (1 - Math.abs(c - 9) / 26), x = s ? g1 - L / 2 : g0 + L / 2; for (let d = 0; d < 5; d++) if (rng.chance(0.8)) B.box('brick', x + rng.f(-0.02, 0.02), 0.16 + c * 0.077, z0 - 0.06 - d * 0.12, L + rng.f(0, 0.06), 0.07, 0.112, P); }
  // sills and the lintel band that ties the arches together
  for (const w of wins) if (w !== gap) B.box('tile_black', w.xc, WIN.sill - 0.035, z0 + 0.035, WIN.w + 0.16, 0.07, 0.15, { lm: false });
  B.box('concrete_lt', 0, 8.35, z0 + 0.11, x1 - x0, 0.34, 0.22, { skip: 'nz', density: 0.8 });
  // piers that take the feet of the arches
  for (let k = 1; k < BAYS; k++) { const x = bayX(k); B.box('tile_wall', x, DADO / 2, z0 + 0.3, 0.78, DADO, 0.6, { skip: 'nz,ny,py' }); B.box('concrete_lt', x, (DADO + 3.6) / 2, z0 + 0.27, 0.7, 3.6 - DADO, 0.54, { skip: 'nz,ny' }); }
  wins.forEach((w, i) => steelWindow(B, rng, V3(w.s0, WIN.sill, z0 - T * 0.5), V3(WIN.w, 0, 0), V3(0, WIN.head - WIN.sill, 0), 6, 11, i === 7 ? 0.0 : i === 6 || i === 8 ? 0.3 : rng.f(0.48, 0.72), { mull: 2, trans: 4, frame: 0.07, depth: 0.06, bent: i === 7 }));
}

function northWall(B, rng, charts) {
  const { x0, x1, z1, H, T } = HALL, dx = [-20, -10, 0, 10, 17.2], g = GALLERY.y - GALLERY.t, w = 0.85, dh = 2.45;
  let prev = x1; for (const x of [...dx].reverse()) { B.quad('tile_wall', V3(prev, 0, z1), V3(x + w - prev, 0, 0), V3(0, DADO, 0)); prev = x - w; } B.quad('tile_wall', V3(prev, 0, z1), V3(x0 - prev, 0, 0), V3(0, DADO, 0));
  charts.northLow = wall(B, 'plaster', V3(0, 0, z1), V3(-1, 0, 0), -x1, -x0, DADO, g, dx.map(x => ({ s0: -x - w, s1: -x + w, y0: DADO - 1e-3, y1: dh })), {});
  for (const x of dx) {
    B.quad('plaster', V3(x - w, 0, z1), V3(0, 0, T), V3(0, dh, 0)); B.quad('plaster', V3(x + w, 0, z1 + T), V3(0, 0, -T), V3(0, dh, 0)); B.quad('plaster', V3(x - w, dh, z1 + T), V3(2 * w, 0, 0), V3(0, 0, -T));
    for (const s of [-1, 1]) B.box('door_green', x + s * (w + 0.03), dh / 2, z1 - 0.02, 0.1, dh, 0.08, { lm: false }); B.box('door_green', x, dh + 0.05, z1 - 0.02, 2 * w + 0.16, 0.12, 0.08, { lm: false });
  }
  B.floorY = GALLERY.y; B.quad('tile_wall_hi', V3(x1, GALLERY.y, z1), V3(x0 - x1, 0, 0), V3(0, 1.36, 0));
  charts.northHigh = wall(B, 'plaster', V3(0, 0, z1), V3(-1, 0, 0), -x1, -x0, GALLERY.y + 1.36, H + 0.05, [], {}); B.floorY = 0;
  B.box('concrete_lt', 0, 8.35, z1 - 0.11, x1 - x0, 0.34, 0.22, { skip: 'pz', density: 0.8 });
  for (let k = 1; k < BAYS; k++) { const x = bayX(k); if (dx.some(d => Math.abs(d - x) < 1.3)) continue; B.box('tile_wall', x, DADO / 2, z1 - 0.2, 0.7, DADO, 0.4, { skip: 'pz,ny,py' }); B.box('concrete_lt', x, (DADO + g) / 2, z1 - 0.18, 0.62, g - DADO, 0.36, { skip: 'pz,ny,py' }); }
  ['FILTER ROOM', 'SHOWERS', 'CHANGING ROOMS', 'FIRST AID', 'OFFICE'].forEach((t, i) => B.decal('signs', null, V3(dx[i] + 0.68, 2.68, z1 - 0.025), V3(-1.36, 0, 0), V3(0, 0.34, 0), signUV(t), { probe: true }));
}

const gable = (sgn, up = 0) => { const R = ROOF, t = R.t + up, h = HALL.z1; const q = [[h, R.yA + t], [R.zA, R.yA + t], [R.zA, R.yB + t], [R.zB, R.yB + t], [R.zB, R.yC + t]]; const all = q.concat(q.map(([z, y]) => [-z, y]).reverse()); return sgn > 0 ? all : all; };
const SLOTS = [[-3.4, 11.2], [-1.7, 12.0], [0, 12.5], [1.7, 12.0], [3.4, 11.2]].map(([c, y1]) => ({ s0: c - 0.42, s1: c + 0.42, y0: 9.5, y1 }));

function endWalls(B, rng, charts) {
  const { x0, x1, z0, z1, T } = HALL, up = V3(0, 1, 0);
  // west: the heron
  B.quad('tile_wall', V3(x0, 0, z1), V3(0, 0, z0 - z1), V3(0, DADO, 0));
  charts.west = wall(B, 'plaster', V3(x0, 0, 0), V3(0, 0, -1), -z1, -z0, DADO, 9, SLOTS, { thick: T, back: 'facade', top: gable(1), backDensity: 0.35 });
  B.decal('mural', charts.west, V3(x0, 2.55, 6.0), V3(0, 0, -12.0), V3(0, 6.0, 0), [0, 0, 1, 1], { offset: 0.012 });
  for (const [y, h] of [[2.47, 0.16], [8.63, 0.16]]) B.box('tile_teal', x0 + 0.03, y, 0, 0.06, h, 12.3, { skip: 'nx', lm: false }); for (const z of [-6.07, 6.07]) B.box('tile_teal', x0 + 0.03, 5.55, z, 0.06, 6.3, 0.15, { skip: 'nx', lm: false });
  // east: the way in from the ticket hall
  const door = { s0: -2.2, s1: 2.2, y0: DADO - 1e-3, y1: 3.8 };
  for (const [a, b] of [[z0, -2.2], [2.2, z1]]) B.quad('tile_wall', V3(x1, 0, a), V3(0, 0, b - a), V3(0, DADO, 0));
  charts.east = wall(B, 'plaster', V3(x1, 0, 0), V3(0, 0, 1), z0, z1, DADO, 9, [door, ...SLOTS], { thick: T, top: gable(1), reveal: 'plaster' });
  B.quad('tile_wall', V3(x1, 0, -2.2), V3(T, 0, 0), V3(0, DADO, 0)); B.quad('tile_wall', V3(x1 + T, 0, 2.2), V3(-T, 0, 0), V3(0, DADO, 0));
  // stepped surround
  for (const [w, h, d] of [[5.3, 4.25, 0.10], [6.0, 3.9, 0.06]]) { for (const s of [-1, 1]) B.box('concrete_lt', x1 - d / 2, h / 2, s * (2.2 + (w / 2 - 2.2) / 2), d, h, w / 2 - 2.2, { lm: false, skip: 'px' }); B.box('concrete_lt', x1 - d / 2, (3.8 + h) / 2, 0, d, h - 3.8, w, { lm: false, skip: 'px' }); }
  for (const [x, u] of [[x0 - T / 2, 1], [x1 + T / 2, 1]]) for (const s of SLOTS) steelWindow(B, rng, V3(x, s.y0, s.s0), V3(0, 0, 0.84), V3(0, s.y1 - s.y0, 0), 2, 6, 0.62, { mat: 'iron' });
  for (const [x, s] of [[x0, 1], [x1, -1]]) B.box('concrete_lt', x + s * 0.1, 8.95, 0, 0.2, 0.3, z1 - z0, { skip: s > 0 ? 'nx' : 'px', density: 0.8 });
  clock(B, x1 - 0.1, 6.35, 0); B.decal('signs', null, V3(x1 - 0.11, 3.86, -0.9), V3(0, 0, 1.8), V3(0, 0.36, 0), signUV('WAY OUT'), { probe: true });
}

function clock(B, x, y, z) {
  B.push(new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x, y, z));
  const rim = new THREE.CylinderGeometry(0.72, 0.72, 0.14, 40, 1); rim.rotateX(Math.PI / 2); B.geo('black_paint', rim, P);
  const face = new THREE.CircleGeometry(0.66, 40); face.translate(0, 0, 0.075); B.geo('enamel_white', face, P);
  for (let i = 0; i < 12; i++) { B.push(new THREE.Matrix4().makeRotationZ(-i / 12 * Math.PI * 2)); B.box('black_paint', 0, 0.53, 0.08, i % 3 ? 0.03 : 0.06, 0.17, 0.008, P); B.pop(); }
  for (const [a, L, w] of [[-1.92, 0.34, 0.05], [0.9, 0.52, 0.032]]) { B.push(new THREE.Matrix4().makeRotationZ(a)); B.box('black_paint', 0, L / 2 - 0.06, 0.092, w, L, 0.008, P); B.pop(); } B.pop();
}

// ------------------------------------------------------------------ deck + pool
function deckAndPool(B, rng, charts) {
  const { x0, x1, z0, z1 } = HALL, L = POOL, E = 0.6, cw = 0.32, gy = -0.16, cy = 0.04;
  const F = { u: V3(1, 0, 0), v: V3(0, 0, -1) }, ring = (i) => [[L.x0 - i, L.z0 - i], [L.x1 + i, L.z0 - i], [L.x1 + i, L.z1 + i], [L.x0 - i, L.z1 + i]], neg = (r) => r.map(([x, z]) => [x, -z]);
  charts.deck = B.polygon('tile_deck', { o: V3(0, 0, 0), ...F }, neg([[x0, z1], [x1, z1], [x1, z0], [x0, z0]]), [neg(ring(E))]);
  const outer = ring(E), inner = ring(cw); B.polygon('concrete_dk', { o: V3(0, gy, 0), ...F }, neg(outer), [neg(inner)], { density: 0.6 });
  for (let i = 0; i < 4; i++) {
    const a = outer[i], b = outer[(i + 1) % 4], c = inner[(i + 1) % 4], d = inner[i];
    B.quad('concrete_dk', V3(a[0], gy, a[1]), V3(b[0] - a[0], 0, b[1] - a[1]), V3(0, -gy, 0), { density: 0.6 }); B.quad('coping', V3(c[0], gy, c[1]), V3(d[0] - c[0], 0, d[1] - c[1]), V3(0, cy - gy, 0), { density: 0.6 });
    B.mesh('grate', [a[0], -0.012, a[1], b[0], -0.012, b[1], c[0], -0.012, c[1], d[0], -0.012, d[1]], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], [0, 2, 1, 0, 3, 2], { lm: false, collide: true });
  }
  B.polygon('coping', { o: V3(0, cy, 0), ...F }, neg(inner), [neg(ring(0))], { density: 1.2 });
  // the tank
  const band = 0.305, prof = POOL_PROFILE; B.floorFn = (p) => poolFloorY(p.x);
  charts.poolS = B.polygon('tile_pool', { o: V3(0, 0, L.z0), u: V3(1, 0, 0), v: V3(0, 1, 0) }, [...prof].reverse().concat([[L.x1, cy - band], [L.x0, cy - band]]));
  charts.poolN = B.polygon('tile_pool', { o: V3(0, 0, L.z1), u: V3(-1, 0, 0), v: V3(0, 1, 0) }, prof.map(([x, y]) => [-x, y]).concat([[-L.x0, cy - band], [-L.x1, cy - band]]));
  B.floorFn = null; B.floorY = prof[0][1]; const D = L.z1 - L.z0;
  charts.poolE = B.quad('tile_pool', V3(L.x1, prof[0][1], L.z0), V3(0, 0, D), V3(0, cy - band - prof[0][1], 0)); B.floorY = L.deep;
  charts.poolW = B.quad('tile_pool', V3(L.x0, L.deep, L.z1), V3(0, 0, -D), V3(0, cy - band - L.deep, 0));
  for (const [o, U] of [[V3(L.x0, cy - band, L.z0), V3(L.x1 - L.x0, 0, 0)], [V3(L.x1, cy - band, L.z1), V3(L.x0 - L.x1, 0, 0)], [V3(L.x1, cy - band, L.z0), V3(0, 0, D)], [V3(L.x0, cy - band, L.z1), V3(0, 0, -D)]]) B.quad('tile_black', o, U, V3(0, band, 0));
  B.floorFn = (p) => poolFloorY(p.x); charts.poolFloor = B.strip('tile_floor', prof.map(([x, y]) => V3(x, y, L.z0)), V3(0, 0, D), { segV: 6 }); B.floorFn = null;
  // shallow-end steps with tube rails
  B.floorY = prof[0][1]; const sw = 3.4, sz = 1.9; for (let k = 1; k <= 3; k++) B.boxMM('tile_pool', L.x1 - 0.4 * k, prof[0][1], sz - sw / 2, L.x1 - 0.4 * (k - 1), -0.25 * k, sz + sw / 2, { skip: 'px,ny' });
  for (const z of [sz - sw / 2 - 0.05, sz + sw / 2 + 0.05]) B.tube('chrome_rust', arcPath([[L.x1 + 0.62, 0.04], [L.x1 + 0.62, 0.95], [L.x1 - 0.1, 0.95], [L.x1 - 1.45, -0.1], [L.x1 - 1.45, -1.0]], 0.22).map(([x, y]) => V3(x, y, z)), 0.024, 10);
  B.floorY = 0;
  for (const [x, s] of [[-18.5, -1], [-18.5, 1], [-3.6, -1], [-3.6, 1], [10.6, -1]]) ladder(B, x, s > 0 ? L.z1 : L.z0, s, poolFloorY(x));
  for (const [x, t] of [[9.4, '1.0 M'], [-1.4, '1.2 M'], [-8.6, '2.0 M'], [-16.6, '2.6 M']]) {
    B.decal('signs', null, V3(x - 0.5, -0.72, L.z0), V3(1.0, 0, 0), V3(0, 0.25, 0), signUV(t), { probe: true }); B.decal('signs', null, V3(x + 0.5, -0.72, L.z1), V3(-1.0, 0, 0), V3(0, 0.25, 0), signUV(t), { probe: true });
    B.decal('signs', null, V3(x - 0.6, 0, L.z0 - 0.92), V3(1.2, 0, 0), V3(0, 0, -0.3), signUV(t), { probe: true }); B.decal('signs', null, V3(x + 0.6, 0, L.z1 + 0.92), V3(-1.2, 0, 0), V3(0, 0, 0.3), signUV(t), { probe: true });
  }
}

// polyline with rounded corners (2D)
export function arcPath(pts, r, n = 6) {
  const out = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]]; const d1 = [a[0] - b[0], a[1] - b[1]], d2 = [c[0] - b[0], c[1] - b[1]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2), k = Math.min(r, l1 / 2, l2 / 2); const p = [b[0] + d1[0] / l1 * k, b[1] + d1[1] / l1 * k], q = [b[0] + d2[0] / l2 * k, b[1] + d2[1] / l2 * k]; for (let j = 0; j <= n; j++) { const t = j / n, s = 1 - t; out.push([s * s * p[0] + 2 * s * t * b[0] + t * t * q[0], s * s * p[1] + 2 * s * t * b[1] + t * t * q[1]]); } } out.push(pts[pts.length - 1]); return out;
}

function ladder(B, x, zw, side, floorY) {
  const into = -side, y1 = Math.max(floorY + 0.25, -1.9);
  for (const dx of [-0.26, 0.26]) B.tube('chrome_rust', arcPath([[-0.5, 0.04], [-0.5, 0.92], [0.17, 0.92], [0.17, y1]], 0.24).map(([z, y]) => V3(x + dx, y, zw + into * z)), 0.021, 10);
  for (const dx of [-0.26, 0.26]) B.cylinder('chrome_rust', x + dx, 0.04, zw - into * 0.5, 0.055, 0.015, 12, { ...P, caps: 1 });
  for (let y = -0.24; y > y1 + 0.08; y -= 0.3) B.box('chrome_rust', x, y, zw + into * 0.17, 0.52, 0.028, 0.09, P);
  B.ladders.push({ x, z: zw + into * 0.45, y0: floorY, y1: 0, out: [0, -into], top: [x, 0, zw - into * 0.5] });
}

// ------------------------------------------------------------------ gallery
function chamferColumn(B, mat, x, z, h, ch, y0, y1, o = {}) {
  const p = [[h, -h + ch], [h, h - ch], [h - ch, h], [-h + ch, h], [-h, h - ch], [-h, -h + ch], [-h + ch, -h], [h - ch, -h]]; const pts = p.concat([p[0]]).map(([a, b]) => V3(x + a, y0, z - b));
  B.strip(mat, pts, V3(0, y1 - y0, 0), { flat: true, ...o });
}
function gallery(B, rng, charts) {
  const { x0, x1, z1 } = HALL, G = GALLERY, gy = G.y - G.t, hole = { x0: 18, x1: 24.2, z0: 9.4, z1: 11 };
  for (let k = 1; k < BAYS; k++) {
    const x = bayX(k); chamferColumn(B, 'tile_col', x, COLON_Z, 0.36, 0.1, 0, 1.98); chamferColumn(B, 'plaster', x, COLON_Z, 0.33, 0.1, 1.98, gy - 0.72);
    for (let j = 0; j < 3; j++) { chamferColumn(B, 'concrete_lt', x, COLON_Z, 0.40 + j * 0.08, 0.1, gy - 0.72 + j * 0.16, gy - 0.56 + j * 0.16, { density: 0.7, collide: false }); B.box('concrete_lt', x, gy - 0.715 + j * 0.16, COLON_Z, 0.80 + j * 0.16, 0.01, 0.80 + j * 0.16, { ...P, skip: 'px,nx,pz,nz,py' }); }
  }
  B.box('concrete_lt', 0, gy - 0.12, COLON_Z, x1 - x0, 0.24, 0.62, { skip: 'py' });
  B.floorY = G.y; const F = { u: V3(1, 0, 0), v: V3(0, 0, -1) };
  charts.galleryFloor = B.polygon('tile_quarry', { o: V3(0, G.y, 0), ...F }, [[x0, -z1], [x1, -z1], [x1, -G.z0], [x0, -G.z0]], [[[hole.x0, -hole.z1], [hole.x1, -hole.z1], [hole.x1, -hole.z0], [hole.x0, -hole.z0]]]); B.floorY = 0;
  charts.aisleCeil = B.polygon('plaster_dark', { o: V3(0, gy, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, [[x0, G.z0], [x1, G.z0], [x1, z1], [x0, z1]], [[[hole.x0, hole.z0], [hole.x1, hole.z0], [hole.x1, hole.z1], [hole.x0, hole.z1]]], { collide: false });
  B.quad('concrete_lt', V3(hole.x0, gy, hole.z0), V3(hole.x1 - hole.x0, 0, 0), V3(0, G.t, 0)); B.quad('concrete_lt', V3(hole.x0, gy, hole.z1), V3(0, 0, hole.z0 - hole.z1), V3(0, G.t, 0)); B.quad('concrete_lt', V3(hole.x1, gy, hole.z0), V3(0, 0, hole.z1 - hole.z0), V3(0, G.t, 0));
  const steps = 22; stair(B, 'concrete_lt', V3(hole.x1, 0, (hole.z0 + hole.z1) / 2), V3(-1, 0, 0), hole.z1 - hole.z0, steps, G.y / steps, (hole.x1 - hole.x0) / steps, { skip: 'nz' });
  // stair rail and the guard round the well
  const rail = (pts, r = 0.022) => B.tube('steel_white', pts, r, 8); const z = hole.z0 - 0.03;
  rail(arcPath([[hole.x1 + 0.35, 0], [hole.x1 + 0.35, 1.0], [hole.x1, 1.05], [hole.x0 + 0.1, G.y + 1.0], [hole.x0 - 0.3, G.y + 1.0], [hole.x0 - 0.3, G.y]], 0.12).map(([x, y]) => V3(x, y, z)));
  for (let i = 0; i <= 10; i++) { const t = i / 10, x = hole.x1 - t * (hole.x1 - hole.x0); rail([V3(x, t * G.y, z), V3(x, t * G.y + 1.03, z)], 0.012); }
  for (const y of [0.55, 1.0]) rail([V3(hole.x0, G.y + y, hole.z0 - 0.12), V3(hole.x1 + 0.1, G.y + y, hole.z0 - 0.12), V3(hole.x1 + 0.1, G.y + y, hole.z1)], 0.02); for (let x = hole.x0; x <= hole.x1 + 0.2; x += 1.05) rail([V3(x, G.y, hole.z0 - 0.12), V3(x, G.y + 1.0, hole.z0 - 0.12)], 0.016);
  B.colQuad(V3(hole.x0 + 0.9, G.y, hole.z0 - 0.12), V3(hole.x1 + 0.1, G.y, hole.z0 - 0.12), V3(hole.x1 + 0.1, G.y + 1.1, hole.z0 - 0.12), V3(hole.x0 + 0.9, G.y + 1.1, hole.z0 - 0.12)); B.colQuad(V3(hole.x1 + 0.1, G.y, hole.z0 - 0.1), V3(hole.x1 + 0.1, G.y, hole.z1), V3(hole.x1 + 0.1, G.y + 1.1, hole.z1), V3(hole.x1 + 0.1, G.y + 1.1, hole.z0 - 0.1));
  // balcony front: a grooved concrete apron with three steel tubes above
  const f = G.z0; B.quad('concrete_lt', V3(x1, gy - 0.02, f - 0.08), V3(x0 - x1, 0, 0), V3(0, 0.98, 0)); B.quad('concrete_lt', V3(x0, gy - 0.02, f + 0.06), V3(x1 - x0, 0, 0), V3(0, 0.98, 0), { density: 0.7 }); B.quad('concrete_lt', V3(x0, gy + 0.96, f + 0.06), V3(x1 - x0, 0, 0), V3(0, 0, -0.14)); B.quad('concrete_lt', V3(x0, gy - 0.02, f - 0.08), V3(x1 - x0, 0, 0), V3(0, 0, 0.14));
  for (let j = 0; j < 3; j++) B.box('tile_teal', 0, gy + 0.34 + j * 0.16, f - 0.085, x1 - x0, 0.076, 0.03, { lm: false, collide: false, skip: 'pz' });
  for (const [y, r] of [[0.78, 0.02], [0.92, 0.02], [1.08, 0.03]]) rail([V3(x0, G.y + y, f - 0.01), V3(x1, G.y + y, f - 0.01)], r); for (let x = x0 + BAY / 4; x < x1; x += BAY / 2) rail([V3(x, G.y + 0.58, f - 0.01), V3(x, G.y + 1.07, f - 0.01)], 0.02);
  B.colQuad(V3(x0, G.y, f - 0.01), V3(x1, G.y, f - 0.01), V3(x1, G.y + 1.15, f - 0.01), V3(x0, G.y + 1.15, f - 0.01));
  cubicles(B, rng, hole.x0 - 0.4);
}

function curtain(B, rng, x, y, z, w, h) { // hangs in soft folds from a rail, along +x
  const nx = 18, ny = 6, pos = [], nrm = [], uv = [], idx = [], ph = rng.f(0, 6), k = rng.f(0.04, 0.07), hem = rng.f(0, 0.12); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, a = u * w * 24 + ph + v * 0.8, dz = Math.sin(a) * k * (0.6 + v * 0.7); pos.push(x + u * w, y - v * h * (1 - hem * Math.sin(u * 3)), z + dz); const s = Math.cos(a) * k * 24; const l = Math.hypot(s, 1); nrm.push(s / l, 0, -1 / l); uv.push(u * w * 1.5, -v * h); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } B.mesh('stripe', pos, nrm, uv, idx, { ...P, color: (p) => [1, 1, 1, Math.max(0, (y - p.y) / h) * 0.5] });
}
function cubicles(B, rng, xEnd) {
  const w = 1.16, zf = CABIN_Z, zb = HALL.z1, hgt = 2.05, y = GALLERY.y, lift = 0.14;
  for (let k = 0; k < BAYS; k++) {
    const xa = bayX(k + 0.5) - 1.5 * w; if (xa + 3 * w > xEnd) continue;
    for (let i = 0; i <= 3; i++) B.box('door_green', xa + i * w, y + lift + hgt / 2, (zf + zb) / 2, 0.04, hgt, zb - zf, { lm: false }); B.box('door_green', xa + 1.5 * w, y + lift + hgt + 0.05, zf, 3 * w + 0.06, 0.1, 0.07, { lm: false, collide: false }); B.tube('steel_white', [V3(xa, y + 1.98, zf + 0.06), V3(xa + 3 * w, y + 1.98, zf + 0.06)], 0.012, 6);
    for (let i = 0; i < 3; i++) {
      const x = xa + i * w; B.box('planks', x + w / 2, y + 0.46, zb - 0.22, w - 0.05, 0.04, 0.38, { lm: false }); const r = rng.next();
      if (r < 0.42) curtain(B, rng, x + 0.04 + (rng.chance(0.5) ? 0 : w * 0.45), y + 1.97, zf + 0.06, w * rng.f(0.3, 0.6), 1.55);
      else if (r < 0.85) { B.pushTRS(x + 0.03, y + lift + 0.12, zf, rng.chance(0.4) ? 0 : rng.f(0.2, 1.7), 0, 0); halfDoor(B, w - 0.08, 1.35); B.pop(); }
      else { B.pushTRS(x + 0.5, y + 0.03, zf - 0.75, rng.f(-0.5, 0.5), -Math.PI / 2 + 0.03, 0); halfDoor(B, w - 0.08, 1.35); B.pop(); }
    }
  }
}
export function halfDoor(B, w, h, mat = 'door_green') {
  B.box(mat, w / 2, h / 2, 0, w, h, 0.022, P); for (const x of [0.05, w - 0.05]) B.box(mat, x, h / 2, 0, 0.1, h, 0.036, P); for (const yy of [0.06, h * 0.5, h - 0.06]) B.box(mat, w / 2, yy, 0, w - 0.2, 0.12, 0.034, P); B.box('chrome_rust', w - 0.06, h * 0.55, 0, 0.035, 0.12, 0.05, P); B.colQuad(V3(0, 0, 0), V3(w, 0, 0), V3(w, h, 0), V3(0, h, 0));
}

// ------------------------------------------------------------------ arches + roof
function arches(B, rng, charts) {
  const N = 36, A = ARCH, d = A.d / 2;
  const at = (i, off) => { const t = Math.PI * (0.055 + 0.89 * i / N), z = -Math.cos(t) * A.half, y = A.y0 + Math.sin(t) * A.rise, nz = -Math.cos(t) / A.half, ny = Math.sin(t) / A.rise, l = Math.hypot(nz, ny); return [z + nz / l * off, y + ny / l * off]; };
  const mat = 'concrete_lt';
  for (let k = 1; k < BAYS; k++) {
    const x = bayX(k), out = [], inn = []; for (let i = 0; i <= N; i++) { out.push(at(i, d)); inn.push(at(i, -d)); }
    const ring = out.concat([...inn].reverse()); // (z, y)
    B.polygon(mat, { o: V3(x + A.w / 2, 0, 0), u: V3(0, 0, -1), v: V3(0, 1, 0) }, ring.map(([z, y]) => [-z, y]), [], { density: 0.5, collide: false }); B.polygon(mat, { o: V3(x - A.w / 2, 0, 0), u: V3(0, 0, 1), v: V3(0, 1, 0) }, ring, [], { density: 0.5, collide: false });
    B.strip(mat, inn.map(([z, y]) => V3(x - A.w / 2, y, z)), V3(A.w, 0, 0), { flip: true, density: 0.8, collide: false }); B.strip(mat, out.map(([z, y]) => V3(x - A.w / 2, y, z)), V3(A.w, 0, 0), { density: 0.4, collide: false });
    // legs through the gallery
    B.colBox(x, 5.0, 10.1, A.w, 2.0, 1.0);
  }
  // short posts between arch and top slab
  for (let k = 1; k < BAYS; k++) if (k !== 8) for (const z of [-2.6, 2.6]) { const y0 = archY(z) + 0.2; B.box(mat, bayX(k), (y0 + ROOF.yC) / 2, z, 0.3, ROOF.yC - y0, 0.3, { ...P }); }
}

const jag = (rng, x, a, b, n, amp) => [...Array(n + 1)].map((_, i) => [x + (i === 0 || i === n ? 0 : rng.f(-amp, amp)), a + (b - a) * i / n]); // [x, z]
function slab(B, rng, y, z0, z1, xa, xb, ja, jb, holes = [], mat = 'plaster_dark') { // ja/jb: ragged ends
  const L = ja ? jag(rng, xa, z1, z0, 9, 0.55) : [[xa, z1], [xa, z0]], R = jb ? jag(rng, xb, z0, z1, 9, 0.55) : [[xb, z0], [xb, z1]], c = L.concat(R), t = ROOF.t;
  const ch = B.polygon(mat, { o: V3(0, y, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, c, holes, { collide: false, density: 0.75 });
  B.polygon('roof_ext', { o: V3(0, y + t, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, c.map(([x, z]) => [x, -z]).reverse(), holes.map(h => h.map(([x, z]) => [x, -z]).reverse()), { density: 0.15, collide: false });
  for (const [on, e] of [[ja, L], [jb, R]]) if (on) {
    B.strip('rubble', e.map(([x, z]) => V3(x, y, z)), V3(0, t, 0), { ...P, flat: true, flip: true }); B.strip('rubble', e.map(([x, z]) => V3(x, y, z)), V3(0, t, 0), { ...P, flat: true });
    const s = e === L ? -1 : 1; for (let i = 0; i < 22; i++) { const q = rng.f(0, e.length - 1.01), j = Math.floor(q), f = q - j, x = e[j][0] + (e[j + 1][0] - e[j][0]) * f, z = e[j][1] + (e[j + 1][1] - e[j][1]) * f, l = rng.f(0.3, 1.5); B.tube('rust', [V3(x - s * 0.2, y + 0.1, z), V3(x + s * l * 0.5, y + 0.06 - l * 0.06, z + rng.f(-0.1, 0.1)), V3(x + s * l * rng.f(0.6, 0.95), y - l * rng.f(0.2, 0.7), z + rng.f(-0.3, 0.3))], 0.007, 5); }
  }
  return ch;
}
function roof(B, rng, charts) {
  const { x0, x1, z0, z1 } = HALL, R = ROOF, F0 = FALL.x0, F1 = FALL.x1, big = [x0, x1];
  const panes = (a, b) => { const hs = []; for (let k = 0; k < BAYS; k++) { const p = bayX(k) + 0.5, q = bayX(k + 1) - 0.5; if (p > a + 0.4 && q < b - 0.4) hs.push([[p, -R.light], [q, -R.light], [q, R.light], [p, R.light]]); } return hs; };
  slab(B, rng, R.yA, z0, -R.zA, x0, bayX(7) + 0.5, false, true); slab(B, rng, R.yA, z0, -R.zA, bayX(8) + 0.2, x1, true, false); slab(B, rng, R.yA, R.zA, z1, x0, x1, false, false);
  slab(B, rng, R.yB, -R.zA, -R.zB, x0, F0 + 0.5, false, true); slab(B, rng, R.yB, -R.zA, -R.zB, F1 - 0.6, x1, true, false); slab(B, rng, R.yB, R.zB, R.zA, x0, bayX(7) + 0.4, false, true); slab(B, rng, R.yB, R.zB, R.zA, bayX(8) - 0.5, x1, true, false);
  const h1 = panes(x0, F0), h2 = panes(F1, x1); slab(B, rng, R.yC, -R.zB, R.zB, x0, F0, false, true, h1); slab(B, rng, R.yC, -R.zB, R.zB, F1, x1, true, false, h2);
  // roof lights
  for (const h of h1.concat(h2)) { const [a, , c] = h, w = c[0] - a[0], n = 5, m = 3; for (let k = 0; k < 4; k++) { const p = h[k], q = h[(k + 1) % 4]; B.quad('concrete_lt', V3(p[0], R.yC, p[1]), V3(q[0] - p[0], 0, q[1] - p[1]), V3(0, 0.42, 0), { density: 0.4, collide: false }); } for (let i = 0; i <= n; i++) B.box('iron', a[0] + i * w / n, R.yC + 0.4, 0, 0.045, 0.06, 2 * R.light, P); for (let j = 0; j <= m; j++) B.box('iron', (a[0] + c[0]) / 2, R.yC + 0.4, -R.light + j * 2 * R.light / m, w, 0.05, 0.04, P); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (rng.chance(0.8)) B.quad('roof_glass', V3(a[0] + i * w / n, R.yC + 0.41, -R.light + j * 2 * R.light / m), V3(w / n, 0, 0), V3(0, 0, 2 * R.light / m), { ...P, uvWorld: false, color: [1, 1, 1, rng.next()] }); }
  // edge beams and clerestory windows
  const lost = (x, s, top) => x > F0 - 0.8 && x < F1 + 0.3 && (s < 0 || top || (x > bayX(7) - 0.1 && x < bayX(8) - 0.2));
  for (const s of [-1, 1]) for (const [z, y0, y1, top] of [[R.zA, R.yA, R.yB, false], [R.zB, R.yB, R.yC, true]]) for (let k = 0; k < BAYS; k++) {
    const a = bayX(k), b = bayX(k + 1); if (lost((a + b) / 2, s, top)) continue; const sill = y0 + 0.44, zz = s * z;
    B.box('concrete_lt', (a + b) / 2, y0 + 0.17, zz, b - a, 0.62, 0.24, { skip: 'px,nx', density: 0.7, collide: false }); B.box('concrete_lt', (a + b) / 2, y1 - 0.08, zz, b - a, 0.17, 0.24, { skip: 'px,nx,py', density: 0.5, collide: false });
    steelWindow(B, rng, s < 0 ? V3(a + 0.2, sill + 0.04, zz) : V3(b - 0.2, sill + 0.04, zz), V3((s < 0 ? 1 : -1) * (b - a - 0.4), 0, 0), V3(0, y1 - 0.17 - sill - 0.04, 0), 8, top ? 2 : 3, k > 5 && k < 10 ? 0.35 : rng.f(0.5, 0.85), { mull: 4, bar: 0.03 });
    B.box('concrete_lt', a, (y0 + y1) / 2 + 0.2, zz, 0.36, y1 - y0 - 0.4, 0.26, { ...P });
  }
}

// ------------------------------------------------------------------ fixtures
function roundedDeck(B, mat, xa, xb, z, hw, y0, y1, o) { // platform with a half-round nose towards +x
  const c = [[xa, z + hw], [xa, z - hw], [xb - hw, z - hw]]; for (let i = 1; i < 14; i++) { const a = -Math.PI / 2 + Math.PI * i / 14; c.push([xb - hw + Math.cos(a) * hw, z + Math.sin(a) * hw]); } c.push([xb - hw, z + hw]);
  B.polygon(mat, { o: V3(0, y0, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, c, [], o); B.polygon('tile_quarry', { o: V3(0, y1, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, c.map(([x, zz]) => [x, -zz]).reverse(), [], o); B.strip(mat, c.concat([c[0]]).map(([x, zz]) => V3(x, y0, zz)), V3(0, y1 - y0, 0), { flat: true, flip: true, ...o });
}
function divingStage(B, rng) {
  const z = -1.25, x0 = HALL.x0, o = { density: 0.9 }; B.floorY = 0;
  // one sweeping fin carries both boards
  const curve = (p, n = 8) => { const r = []; for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t; r.push([s * s * p[0] + 2 * s * t * p[2] + t * t * p[4], s * s * p[1] + 2 * s * t * p[3] + t * t * p[5]]); } return r; };
  const c = [[-24.75, 0], [-22.35, 0], ...curve([-22.75, 1.0, -22.7, 2.65, -19.9, 2.92]), [-19.9, 3.0], [-22.85, 3.0], ...curve([-22.95, 3.4, -22.6, 4.55, -19.2, 4.92]), [-19.2, 5.02], [-24.95, 5.02], ...curve([-24.95, 4.4, -24.5, 2.4, -24.75, 0.0], 6).slice(0, -1)];
  const w = 0.42; B.polygon('concrete_lt', { o: V3(0, 0, z + w / 2), u: V3(1, 0, 0), v: V3(0, 1, 0) }, c, [], o); B.polygon('concrete_lt', { o: V3(0, 0, z - w / 2), u: V3(-1, 0, 0), v: V3(0, 1, 0) }, c.map(([x, y]) => [-x, y]).reverse(), [], o); B.strip('concrete_lt', c.concat([c[0]]).map(([x, y]) => V3(x, y, z - w / 2)), V3(0, 0, w), { flat: true, density: 0.8 });
  roundedDeck(B, 'concrete_lt', -23.9, -18.7, z, 0.95, 2.92, 3.1, o); roundedDeck(B, 'concrete_lt', -25.0, -17.7, z, 1.15, 4.98, 5.18, o);
  const rail = (p, r = 0.024) => B.tube('steel_white', p, r, 10);
  for (const s of [-1, 1]) { const zz = z + s * 1.07; for (const h of [1.0, 0.55]) rail(arcPath([[-24.9, 5.18], [-24.9, 5.18 + h], [-19.4, 5.18 + h], [-19.4, 5.18]], 0.2).map(([x, y]) => V3(x, y, zz))); for (const x of [-23.1, -21.2]) rail([V3(x, 5.18, zz), V3(x, 6.18, zz)], 0.018); B.colQuad(V3(-24.9, 5.18, zz), V3(-19.4, 5.18, zz), V3(-19.4, 6.2, zz), V3(-24.9, 6.2, zz)); const z3 = z + s * 0.88; rail(arcPath([[-23.8, 3.1], [-23.8, 4.05], [-20.3, 4.05], [-20.3, 3.1]], 0.2).map(([x, y]) => V3(x, y, z3))); rail([V3(-22, 3.1, z3), V3(-22, 4.05, z3)], 0.018); }
  // steel ladder up the back
  for (const dz of [-0.27, 0.27]) rail(arcPath([[-25.22, 0], [-25.22, 6.1], [-24.7, 6.1], [-24.7, 5.18]], 0.22).map(([x, y]) => V3(x, y, z + dz))); for (let y = 0.3; y < 5.2; y += 0.28) B.tube('steel_white', [V3(-25.22, y, z - 0.27), V3(-25.22, y, z + 0.27)], 0.014, 8);
  B.ladders.push({ x: -25.55, z, y0: 0, y1: 5.18, out: [1, 0], top: [-24.2, 5.18, z] });
}
function springboard(B) {
  const z = 2.95, x = POOL.x0; for (const s of [-0.2, 0.2]) B.tube('steel_white', arcPath([[x - 2.0, 0], [x - 2.0, 0.72], [x - 0.35, 0.84], [x - 0.35, 0.04]], 0.15).map(([a, b]) => V3(a, b, z + s)), 0.028, 10); B.tube('steel_white', [V3(x - 0.35, 0.8, z - 0.32), V3(x - 0.35, 0.8, z + 0.32)], 0.05, 12); B.tube('steel_white', [V3(x - 2, 0.7, z - 0.3), V3(x - 2, 0.7, z + 0.3)], 0.03, 10);
  const pts = [...Array(9)].map((_, i) => { const t = i / 8; return V3(x - 2.15 + t * 4.2, 0.765 + 0.09 * t - 0.055 * t * t, z - 0.23); }); B.strip('planks', pts, V3(0, 0, 0.46), { ...P }); B.strip('planks', pts.map(p => p.clone().add(V3(0, -0.045, 0))), V3(0, 0, 0.46), { ...P, flip: true }); for (const s of [0, 1]) { const e = pts.map(p => p.clone().add(V3(0, -0.045, s * 0.46))); B.strip('planks', e, V3(0, 0.045, 0), { ...P, flip: !s }); }
  B.colBox(x - 0.05, 0.78, z, 4.2, 0.1, 0.46);
}
function attendantChair(B, x, z) {
  const t = (p, r = 0.022) => B.tube('steel_white', p, r, 8); for (const s of [-0.33, 0.33]) { t([V3(x + s * 1.35, 0, z + 0.55), V3(x + s, 1.75, z + 0.22), V3(x + s, 2.25, z + 0.18)]); t([V3(x + s * 1.35, 0, z - 0.5), V3(x + s, 1.75, z - 0.2), V3(x + s, 2.75, z - 0.32)]); t([V3(x + s, 2.25, z + 0.18), V3(x + s, 2.22, z - 0.26)]); }
  for (let k = 0; k < 5; k++) { const y = 0.3 + k * 0.32, q = y / 1.75; B.box('planks', x, y, z + 0.55 - 0.33 * q, 0.86 - 0.2 * q, 0.028, 0.09, P); } for (let k = 0; k < 4; k++) { B.box('planks', x, 1.78, z - 0.17 + k * 0.115, 0.66, 0.025, 0.095, P); if (k < 3) B.box('planks', x, 2.28 + k * 0.15, z - 0.265 - k * 0.022, 0.68, 0.1, 0.02, P); } B.colBox(x, 0.9, z, 0.8, 1.8, 0.9);
}
// lane ropes: some still floating, some gone slack on the slope
function laneRopes(B, rng) {
  const disc = new THREE.CylinderGeometry(0.052, 0.052, 0.085, 10, 1); disc.rotateZ(Math.PI / 2);
  for (const [z, xa, xb, drift] of [[-4.75, -20.6, 6.5, 0.35], [-2.4, -20.6, -6.5, 0.9], [2.2, -11.5, 4.6, 0.7]]) {
    const L = xb - xa, n = 160, pts = [], ph = rng.f(0, 6); for (let i = 0; i <= n; i++) { const t = i / n, x = xa + L * t, fy = poolFloorY(x) + 0.03; const zz = z + drift * (Math.sin(t * 7 + ph) * 0.6 + Math.sin(t * 17 + ph * 2) * 0.22) * Math.min(1, t * 5); pts.push(V3(x, Math.max(fy, WATER_Y + 0.012), zz)); } if (xa < -20) { pts.unshift(V3(POOL.x0 + 0.02, -0.18, z)); }
    B.tube('rope', pts, 0.008, 5);
    let acc = 0; for (let i = 2; i < pts.length; i++) { acc += pts[i].distanceTo(pts[i - 1]); if (acc < 0.17) continue; acc = 0; if (rng.chance(0.14)) continue; const d = pts[i].clone().sub(pts[i - 1]); B.pushTRS(pts[i].x, pts[i].y + 0.01, pts[i].z, Math.atan2(-d.z, d.x)); B.geo(Math.floor(i / 14) % 2 ? 'plastic_red' : 'plastic_white', disc, P); B.pop(); }
  }
}

// ------------------------------------------------------------------ rubble
// a mound: noisy height field over an ellipse, with scanned lumps on top
export function mound(B, rng, x, y, z, rx, rz, h, opts = {}) {
  const n = opts.n || 26, pos = [], idx = [], uv = [], g = [...Array(8)].map(() => [rng.f(-2.2, 2.2), rng.f(-2.2, 2.2), rng.f(0, 6.28), rng.f(0.35, 1)]);
  const hg = (u, v) => { const r = Math.hypot(u, v); let k = Math.max(0, 1 - r * r); k = k * k * (3 - 2 * k) * 0.6 + k * 0.4; let q = 0; for (const [a, b, c, w] of g) q += w * Math.sin(u * a * 3.1 + v * b * 3.1 + c); return h * k * (1 + q * 0.085) + h * 0.05 * Math.sin(u * 23 + v * 17) * k; };
  const base = opts.floor || (() => y); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = -1 + 2 * i / n, v = -1 + 2 * j / n, wx = x + u * rx, wz = z + v * rz; pos.push(wx, base(wx, wz) - 0.03 + hg(u, v), wz); uv.push(wx, -wz); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, u = -1 + 2 * (i + 0.5) / n, v = -1 + 2 * (j + 0.5) / n; if (u * u + v * v > 1.08) continue; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); geo.setIndex(idx); geo.computeVertexNormals(); const keep = B.floorY; B.floorY = y - 5; B.mesh(opts.mat || 'rubble', pos, geo.attributes.normal.array, uv, idx, { lm: false, collide: opts.collide ?? true }); B.floorY = keep;
  const top = (wx, wz) => { const u = (wx - x) / rx, v = (wz - z) / rz; return base(wx, wz) + (u * u + v * v < 1 ? Math.max(0, hg(u, v) - 0.03) : 0); };
  scatterChunks(B, rng, x, z, rx * 1.15, rz * 1.15, opts.chunks ?? Math.round(rx * rz * 14), top); return top;
}
export function scatterChunks(B, rng, x, z, rx, rz, n, top) {
  for (let i = 0; i < n; i++) { const a = rng.f(0, 6.283), r = Math.pow(rng.next(), 0.6), wx = x + Math.cos(a) * r * rx, wz = z + Math.sin(a) * r * rz, s = rng.f(0.5, 1) * (rng.chance(0.12) ? 3.0 : 1.35), y = top(wx, wz); if (rng.chance(0.62)) B.model(rng.chance(0.5) ? 'chunk_a' : 'chunk_b', { x: wx, y: y - 0.01 * s, z: wz, ry: rng.f(0, 6.28), rx: rng.f(-0.5, 0.5), rz: rng.f(-0.5, 0.5), s, collide: false, far: 14 + s * 12, bake: false }); else { B.pushTRS(wx, y + 0.02, wz, rng.f(0, 6.28), rng.f(-0.5, 0.5), rng.f(-0.6, 0.6)); B.box('brick', 0, 0, 0, 0.215 * rng.f(0.45, 1), 0.065, 0.102, { ...P, uo: rng.f(0, 1), vo: rng.f(0, 1) }); B.pop(); } }
}

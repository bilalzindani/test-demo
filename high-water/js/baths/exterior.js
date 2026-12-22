// Ticket hall, street front, overgrown forecourt and the grounds around the building.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from '../map/builder.js';
import { wall } from '../map/arch.js';
import { HALL, VEST, SITE, NROOMS, ROOF } from './layout.js';
import { signUV, grafUV, posterUV, stainUV } from './atlas.js';
import * as PR from './props.js';
import { mound, scatterChunks, steelWindow, arcPath } from './hall.js';
import { onWall } from './dressing.js';
import { climbIvy, hangIvy, leaves, growth, plant, grass, meadow } from './flora.js';

const P = { lm: false, collide: false }, FT = 0.4, FX = VEST.x1 + FT; // facade thickness, outer face
const sign = (B, t, axis, x, y, z, w) => onWall(B, 'signs', signUV(t), axis, x, y, z, w, w / 4), post = (B, t, axis, x, y, z, w) => onWall(B, 'signs', posterUV(t), axis, x, y, z, w, w * 2), graf = (B, t, axis, x, y, z, w) => onWall(B, 'graffiti', grafUV(t), axis, x, y, z, w, w / 2);
const stn = (B, t, axis, x, y, z, w, h, host) => onWall(B, 'grime_decal', stainUV(t), axis, x, y, z, w, h, { offset: 0.004, host });

export function buildVestibule(B, rng, C) {
  const V = VEST, T = FT, H = V.H, D = 1.375; B.floorY = 0;
  C.vestFloor = B.polygon('tile_mosaic', { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[HALL.x1, -2.2], [V.x0, -2.2], [V.x0, -V.z1], [V.x1, -V.z1], [V.x1, -V.z0], [V.x0, -V.z0], [V.x0, 2.2], [HALL.x1, 2.2]], []);
  const sk = [[29.6, -1.9], [33.4, -1.9], [33.4, 1.9], [29.6, 1.9]];
  C.vestCeil = B.polygon('plaster', { o: V3(0, H, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, [[V.x0, V.z0], [V.x1, V.z0], [V.x1, V.z1], [V.x0, V.z1]], [sk], { collide: false });
  sk.forEach((a, k) => { const b = sk[(k + 1) % 4]; B.quad('plaster_hi', V3(a[0], H, a[1]), V3(b[0] - a[0], 0, b[1] - a[1]), V3(0, 0.6, 0), { density: 0.7, collide: false }); });
  for (const [g, y] of [[0.25, 0.08], [0.5, 0.16]]) sk.forEach((a, k) => { const b = sk[(k + 1) % 4], n = [[0, -1], [1, 0], [0, 1], [-1, 0]][k], L = Math.hypot(b[0] - a[0], b[1] - a[1]) + 2 * g; B.box('concrete_lt', (a[0] + b[0]) / 2 + n[0] * (g - 0.125), H - y / 2, (a[1] + b[1]) / 2 + n[1] * (g - 0.125), n[0] ? 0.25 : L, y, n[0] ? L : 0.25, { lm: false, collide: false, skip: 'py' }); });
  for (let i = 0; i <= 5; i++) B.box('iron', 29.6 + i * 0.76, H + 0.56, 0, 0.045, 0.06, 3.8, P); for (let j = 0; j <= 4; j++) B.box('iron', 31.5, H + 0.56, -1.9 + j * 0.95, 3.8, 0.05, 0.04, P);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) if (rng.chance(0.55)) B.quad('roof_glass', V3(29.6 + i * 0.76, H + 0.57, -1.9 + j * 0.95), V3(0.76, 0, 0), V3(0, 0, 0.95), { ...P, uvWorld: false, color: [1, 1, 1, rng.next()] });
  B.polygon('roof_ext', { o: V3(0, H + 0.6, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[HALL.x1 + HALL.T, -(V.z1 + T)], [V.x1, -(V.z1 + T)], [V.x1, -(V.z0 - T)], [HALL.x1 + HALL.T, -(V.z0 - T)]], [sk.map(([x, z]) => [x, -z]).reverse()], { density: 0.2, collide: false });
  // side walls: glazed dado, plaster above, two tall windows to the south
  const sw = [28.7, 31.5, 34.3].map(x => ({ s0: x - 0.8, s1: x + 0.8, y0: 1.46, y1: 4.2 }));
  B.quad('tile_wall', V3(V.x0, 0, V.z0), V3(V.x1 - V.x0, 0, 0), V3(0, D, 0)); C.vestS = wall(B, 'plaster', V3(0, 0, V.z0), V3(1, 0, 0), V.x0, V.x1, D, H, sw, { thick: T, back: 'facade', reveal: 'plaster_hi', backDensity: 0.4 }); B.quad('facade', V3(V.x1, 0, V.z0 - T), V3(HALL.x1 + HALL.T - V.x1, 0, 0), V3(0, D, 0), { density: 0.4 });
  for (const w of sw) { steelWindow(B, rng, V3(w.s0, w.y0, V.z0 - T / 2), V3(1.6, 0, 0), V3(0, w.y1 - w.y0, 0), 4, 7, 0.6, { mull: 2, trans: 4, frame: 0.055 }); B.box('tile_black', (w.s0 + w.s1) / 2, 1.43, V.z0 + 0.03, 1.74, 0.06, 0.13, { lm: false, collide: false }); }
  B.quad('tile_wall', V3(V.x1, 0, V.z1), V3(V.x0 - V.x1, 0, 0), V3(0, D, 0)); C.vestN = wall(B, 'plaster', V3(0, 0, V.z1), V3(-1, 0, 0), -V.x1, -V.x0, D, H, [], { density: 1 });
  wall(B, 'facade', V3(0, 0, V.z1 + T), V3(1, 0, 0), HALL.x1 + HALL.T, V.x1, 0, H + 0.6, [], { density: 0.3 });
  // front wall
  const door = { s0: -1.7, s1: 1.7, y0: 0, y1: 3.9 }, ew = [-4.1, 4.1].map(c => ({ s0: c - 0.75, s1: c + 0.75, y0: 1.46, y1: 3.9 }));
  for (const [a, b] of [[V.z0, -1.7], [1.7, V.z1]]) B.quad('tile_wall', V3(V.x1, 0, a), V3(0, 0, b - a), V3(0, D, 0)); C.vestE = wall(B, 'plaster', V3(V.x1, 0, 0), V3(0, 0, 1), V.z0, V.z1, D, H, [{ ...door, y0: D - 1e-3 }, ...ew], { thick: T, reveal: 'plaster_hi' });
  B.quad('tile_wall', V3(V.x1, 0, -1.7), V3(T, 0, 0), V3(0, D, 0)); B.quad('tile_wall', V3(V.x1 + T, 0, 1.7), V3(-T, 0, 0), V3(0, D, 0)); B.quad('ashlar', V3(V.x1, 0.004, 1.7), V3(T, 0, 0), V3(0, 0, -3.4), { lm: false });
  for (const w of ew) steelWindow(B, rng, V3(V.x1 + T / 2, w.y0, w.s0), V3(0, 0, 1.5), V3(0, w.y1 - w.y0, 0), 4, 6, 0.5, { mull: 2, trans: 3 });
  // transom over the doors, one leaf open, one off its hinges
  B.box('door_ox', V.x1 + T / 2, 2.72, 0, 0.14, 0.14, 3.4, { lm: false }); steelWindow(B, rng, V3(V.x1 + T / 2, 2.8, -1.7), V3(0, 0, 3.4), V3(0, 1.1, 0), 9, 3, 0.55, { mull: 3 }); for (const s of [-1, 1]) B.box('door_ox', V.x1 + T / 2, 1.36, s * 1.63, 0.14, 2.72, 0.14, { lm: false });
  B.pushTRS(V.x1 + 0.12, 0, -1.55, Math.PI - 0.35); glazedDoor(B, rng, 1.52, 2.6); B.pop(); B.pushTRS(V.x1 + 0.1, 0.02, 1.55, Math.PI / 2 + 0.7); glazedDoor(B, rng, 1.52, 2.6); B.pop();
  // wall against the hall
  B.quad('tile_wall', V3(V.x0, 0, V.z1), V3(0, 0, 2.2 - V.z1), V3(0, D, 0)); B.quad('tile_wall', V3(V.x0, 0, -2.2), V3(0, 0, V.z0 + 2.2), V3(0, D, 0)); C.vestW = wall(B, 'plaster', V3(V.x0, 0, 0), V3(0, 0, -1), -V.z1, -V.z0, D, H, [{ s0: -2.2, s1: 2.2, y0: D - 1e-3, y1: 3.8 }], {});
  for (const [w, h, d] of [[0.42, 0.42, 0.10], [0.8, 0.2, 0.055]]) { for (const s of [-1, 1]) B.box('concrete_lt', V.x0 + d / 2, (3.8 + h) / 2, s * (2.2 + w / 2), d, 3.8 + h, w, { lm: false, skip: 'nx' }); B.box('concrete_lt', V.x0 + d / 2, 3.8 + h / 2, 0, d, h, 4.4 + 2 * w, { lm: false, skip: 'nx' }); }
  // ---------------------------------------------------------------- furniture
  kiosk(B, rng, 31.4, V.z1); for (const z of [-1.15, 0, 1.15]) turnstile(B, 28.7, z);
  for (const s of [-1, 1]) for (const y of [0.5, 0.95]) B.tube('chrome_rust', arcPath([[s * 1.5, 0], [s * 1.5, y], [s * 5.95, y]], 0.12).map(([z, yy]) => V3(28.7, yy, z)), 0.022, 10); for (const s of [-1, 1]) B.colBox(28.7, 0.5, s * 3.75, 0.08, 1.0, 4.4);
  B.model('bench', { x: 31.5, y: 0, z: -5.5, ry: 0, s: 1.2 }); B.model('bench', { x: 34.2, y: 0, z: -5.45, ry: 0.06, s: 1.2 }); B.model('suitcase', { x: 32.6, y: 0, z: -5.3, ry: 0.4 }); B.model('bin', { x: 27.4, y: 0, z: -5.4, ry: 0.2 }); B.model('trashbag', { x: 28.0, y: 0, z: -5.2, ry: 0.7 }); B.model('barrier', { x: 34.6, y: 0, z: 3.4, ry: 1.2 }); B.model('box', { x: 35.3, y: 0, z: 5.4, ry: 0.2, s: 1.1 }); B.model('chair', { x: 27.5, y: 0, z: 5.1, ry: 2.6 });
  for (const [t, x] of [['HOURS', 28.4], ['GALA', 34.6]]) { B.box('door_ox', x, 2.3, V.z1 - 0.012, 0.86, 1.6, 0.025, P); post(B, t, '-z', x, 1.58, V.z1 - 0.026, 0.72); } post(B, 'RULES', '+x', V.x0 + 0.01, 1.5, -4.4, 0.66); sign(B, 'POOL', '+x', V.x0 + 0.062, 3.86, 0, 1.2); sign(B, 'TOWELS 6D', '+z', 30.1, 2.6, V.z0 + 0.01, 0.8); sign(B, 'SLIPPERS ON HIRE', '+z', 32.9, 2.6, V.z0 + 0.01, 0.8); graf(B, 'OONA', '+x', V.x0 + 0.01, 1.7, 4.5, 1.9); graf(B, 'QUILL', '-x', V.x1 - 0.01, 1.7, -2.6, 0.9);
  for (const z of [-3.2, 3.2]) { B.model('lamp_pendant', { x: 28.7, y: 2.55, z, ry: z, collide: false }); B.tube('dark', [V3(28.7, 3.9, z), V3(28.7, H, z)], 0.007, 5); }
  for (const [x, w] of [[27.6, 1.2], [30.2, 1.4], [33.6, 1.6]]) stn(B, rng.pick(['runs', 'runs2']), '-z', x, 1.4, V.z1, w, 3.4, C.vestN); stn(B, 'runs', '+x', V.x0, 1.4, 4.2, 1.8, 3.5, C.vestW); stn(B, 'runs2', '-x', V.x1, 1.4, -5.2, 1.3, 3.5, C.vestE); for (const [x, z] of [[33.6, 0.5], [30, -3.6]]) B.decal('grime_decal', C.vestFloor, V3(x - 1.6, 0, z + 1.6), V3(3.2, 0, 0), V3(0, 0, -3.2), stainUV('damp2'), { offset: 0.003 });
  const f = (x, z) => (x > V.x0 && x < V.x1 + 0.3 && Math.abs(z) < 5.8 && !(z > 3.6 && x > 29.4 && x < 33.4) ? 0 : null);
  leaves(B, rng, 34.6, 0, 1.8, 2.6, 44, f); leaves(B, rng, 34.4, -5.2, 1.6, 0.7, 20, f); leaves(B, rng, 31, -1, 3, 4, 20, f); scatterChunks(B, rng, 31.5, 0.2, 1.8, 1.4, 34, () => 0.01); for (let i = 0; i < 26; i++) PR.paper(B, rng, rng.f(27, 35.5), 0, rng.f(-5.4, 3.4), 0.2); growth(B, rng, 35.6, 0, 0.5, 1.6, { weed: 5, tall: 4 }, f, 0.7);
  front(B, rng, door, ew, C);
}

function glazedDoor(B, rng, w, h) {
  const m = 'door_ox'; for (const x of [0.07, w - 0.07]) B.box(m, x, h / 2, 0, 0.14, h, 0.05, P); for (const [y, t] of [[0.2, 0.4], [1.0, 0.12], [h - 0.09, 0.18]]) B.box(m, w / 2, y, 0, w - 0.28, t, 0.048, P); B.box(m, w / 2, 0.67, 0, w - 0.28, 0.56, 0.02, P);
  for (let i = 1; i < 3; i++) B.box(m, 0.14 + i * (w - 0.28) / 3, 1.72, 0, 0.03, 1.32, 0.036, P); for (let j = 1; j < 4; j++) B.box(m, w / 2, 1.06 + j * 0.33, 0, w - 0.28, 0.03, 0.036, P);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) if (rng.chance(0.6)) B.quad('glass', V3(0.14 + i * (w - 0.28) / 3, 1.06 + j * 0.33, 0), V3((w - 0.28) / 3, 0, 0), V3(0, 0.33, 0), { ...P, uvWorld: false, color: [0.85, 0.9, 0.85, rng.f(0.3, 0.8)] });
  B.tube('chrome_rust', [V3(w - 0.12, 0.85, 0.02), V3(w - 0.12, 0.85, 0.09), V3(w - 0.12, 1.35, 0.09), V3(w - 0.12, 1.35, 0.02)], 0.014, 8); B.colBox(w / 2, h / 2, 0, w, h, 0.06);
}

function kiosk(B, rng, cx, zw) { // ticket booth with rounded corners, built against the north wall
  const hw = 1.55, d = 1.75, r = 0.55, h = 1.12, z0 = zw - d, pts = (e) => { const p = [[cx - hw - e, zw]], n = 8; for (let i = 0; i <= n; i++) { const a = Math.PI + Math.PI / 2 * i / n; p.push([cx - hw + r + Math.cos(a) * (r + e), z0 + r + Math.sin(a) * (r + e)]); } for (let i = 0; i <= n; i++) { const a = 1.5 * Math.PI + Math.PI / 2 * i / n; p.push([cx + hw - r + Math.cos(a) * (r + e), z0 + r + Math.sin(a) * (r + e)]); } p.push([cx + hw + e, zw]); return p; };
  const band = (mat, e, y, t, o = {}) => B.strip(mat, pts(e).map(([x, z]) => V3(x, y, z)), V3(0, t, 0), { ...P, flip: true, ...o }), cap = (mat, e, y, up) => { const s = new THREE.ShapeGeometry(new THREE.Shape(pts(e).map(([x, z]) => new THREE.Vector2(x, up ? -z : z)))); s.rotateX(up ? -Math.PI / 2 : Math.PI / 2); s.translate(0, y, 0); B.geo(mat, s, P); };
  band('door_ox', 0, 0, h, { collide: true }); band('dark', 0.012, 0, 0.12); for (const y of [0.35, 0.6, 0.85]) band('chrome_rust', 0.012, y, 0.025); band('planks', 0.12, h, 0.045); cap('planks', 0.12, h + 0.045, true); cap('planks', 0.12, h, false);
  for (const y of [2.35]) { band('door_ox', 0.1, y, 0.34); cap('door_ox', 0.1, y, false); cap('door_ox', 0.1, y + 0.34, true); band('chrome_rust', 0.112, y + 0.05, 0.02); band('chrome_rust', 0.112, y + 0.27, 0.02); }
  const g = pts(-0.03); for (let i = 1; i < g.length - 1; i += 2) B.box('door_ox', g[i][0], (h + 2.35) / 2, g[i][1], 0.05, 2.35 - h, 0.05, P);
  for (let i = 0; i < g.length - 1; i++) { if (i === 9 || rng.chance(0.25)) continue; const [a, b] = [g[i], g[i + 1]]; B.mesh('glass', [a[0], h + 0.05, a[1], b[0], h + 0.05, b[1], a[0], 2.35, a[1], b[0], 2.35, b[1]], [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], null, [0, 3, 1, 0, 2, 3], { ...P, color: [0.85, 0.9, 0.85, rng.f(0.4, 0.8)] }); }
  sign(B, 'TICKETS', '-z', cx, 2.38, z0 - 0.115, 1.12); B.box('steel', cx - 0.5, h + 0.2, z0 + 0.75, 0.42, 0.32, 0.4, P); B.box('black_paint', cx - 0.5, h + 0.42, z0 + 0.85, 0.36, 0.14, 0.2, P); B.colBox(cx, 1.6, zw - d / 2, 2 * hw, 1.0, d); for (let i = 0; i < 10; i++) PR.paper(B, rng, cx + rng.f(-1.2, 1.2), h + 0.05, z0 + rng.f(0.1, 0.5), 0.12);
}
function turnstile(B, x, z) { B.box('door_ox', x, 0.5, z + 0.42, 0.7, 1.0, 0.2, P); B.box('chrome_rust', x, 1.01, z + 0.42, 0.74, 0.03, 0.24, P); B.colBox(x, 0.5, z + 0.42, 0.7, 1.0, 0.22); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + z; B.tube('chrome_rust', [V3(x, 0.86, z + 0.32), V3(x + Math.cos(a) * 0.2, 0.86 + Math.sin(a) * 0.2, z + 0.24), V3(x + Math.cos(a) * 0.34, 0.86 + Math.sin(a) * 0.34, z - 0.1)], 0.017, 8); } }

function front(B, rng, door, wins, C) {
  // brick front with a stone centrepiece that steps up over the doors; outer face looks +x, s = -z
  const x = FX, V = VEST, za = V.z0 - FT, zb = V.z1 + FT, ops = [door, ...wins].map(o => ({ ...o, s0: -o.s1, s1: -o.s0 })); B.floorY = 0; const steps = [[2.3, 9.0], [3.2, 8.2], [zb, 6.6]];
  const top = [[-za, 6.6], [3.2, 6.6], [3.2, 8.2], [2.3, 8.2], [2.3, 9.0], [-2.3, 9.0], [-2.3, 8.2], [-3.2, 8.2], [-3.2, 6.6], [-zb, 6.6]];
  C.facade = wall(B, 'facade', V3(x, 0, 0), V3(0, 0, -1), -zb, -za, 0, 6.6, ops, { density: 0.7, top }); wall(B, 'facade', V3(x - 0.4, 0, 0), V3(0, 0, 1), za, zb, 5.6, 6.6, [], { density: 0.2, top: top.map(([s, y]) => [s, y]), collide: false });
  for (const [a, b, y] of [[-2.3, 2.3, 9.0], [-3.2, -2.3, 8.2], [2.3, 3.2, 8.2], [za, -3.2, 6.6], [3.2, zb, 6.6]]) B.box('ashlar', x - 0.17, y + 0.05, (a + b) / 2, 0.62, 0.12, b - a + 0.14, { lm: false, collide: false });
  // centrepiece: three receding fins each side of the door, carried up through the parapet
  for (const [i, z, h, d, w] of [[0, 1.86, 9.0, 0.42, 0.30], [1, 2.16, 8.7, 0.28, 0.28], [2, 2.46, 7.9, 0.15, 0.30]]) for (const s of [-1, 1]) B.box('ashlar', x + d / 2, h / 2, s * z, d, h, w, { density: 0.6, skip: 'nx,ny' });
  B.quad('ashlar', V3(x + 0.02, 3.9, 1.71), V3(0, 0, -3.42), V3(0, 5.1, 0), { density: 0.7, collide: false }); for (let k = 0; k < 7; k++) B.box('ashlar', x + 0.07, 7.0 + 0.75, -1.2 + k * 0.4, 0.1, 1.9, 0.14, { lm: false, collide: false });
  // canopy with a half-round lip, hung on rods
  const cz = 2.9, can = []; can.push([x, -cz]); for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + Math.PI / 2 * i / 10; can.push([x + 1.1 + Math.cos(a) * 0.7, -cz + 0.7 + Math.sin(a) * 0.7]); } for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 * i / 10; can.push([x + 1.1 + Math.cos(a) * 0.7, cz - 0.7 + Math.sin(a) * 0.7]); } can.push([x, cz]);
  B.polygon('concrete_lt', { o: V3(0, 4.02, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, can, [], { density: 0.8, collide: false }); B.polygon('roof_ext', { o: V3(0, 4.3, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, can.map(([a, b]) => [a, -b]).reverse(), [], { lm: false, collide: false }); B.strip('concrete_lt', can.map(([a, b]) => V3(a, 4.02, b)), V3(0, 0.28, 0), { ...P, flip: true }); for (const y of [4.08, 4.16]) B.strip('tile_teal', can.map(([a, b]) => V3(a + 0.012, y, b * 1.004)), V3(0, 0.035, 0), { ...P, flip: true });
  for (const s of [-1, 1]) B.tube('iron', [V3(x + 1.3, 4.3, s * 2.0), V3(x + 0.1, 5.9, s * 2.16)], 0.018, 6);
  // lettering above the canopy, plinth, sills, downpipes
  for (const [t, y, w, h] of [['MARROW STREET', 6.0, 3.2, 0.4], ['BATHS', 5.1, 4.6, 0.8]]) B.decal('signs', null, V3(x + 0.03, y, w / 2), V3(0, 0, -w), V3(0, h, 0), signUV(t), { probe: true }); for (const [a, b] of [[za, -2.61], [2.61, zb]]) B.box('ashlar', x + 0.04, 0.45, (a + b) / 2, 0.08, 0.9, b - a, { density: 0.5, skip: 'nx,ny' }); for (const w of wins) for (const y of [w.y0 - 0.06, w.y1 + 0.1]) B.box('ashlar', x + 0.05, y, (w.s0 + w.s1) / 2, 0.14, y > 2 ? 0.2 : 0.1, 1.8, { lm: false, collide: false });
  for (const z of [za + 0.3, zb - 0.3]) { B.tube('green_metal', [V3(x + 0.11, 0.1, z), V3(x + 0.11, 6.3, z)], 0.05, 10); for (const y of [1.2, 3.2, 5.2]) B.tube('iron', [V3(x + 0.11, y - 0.03, z), V3(x + 0.11, y + 0.03, z)], 0.062, 10); }
  for (let k = 0; k < 2; k++) B.box('ashlar', x + 0.75 + 0.35 * k, 0.12 - 0.06 * k - 0.03, 0, 1.5, 0.12, 5.2 + 0.7 * k, { lm: false });
  graf(B, 'KESTREL', '+x', x + 0.01, 1.0, 4.4, 2.6); graf(B, 'SALT 19', '+x', x + 0.01, 1.2, -4.9, 1.5); sign(B, 'SITE UNSAFE', '+x', x + 0.09, 2.0, 2.95, 0.7); for (const z of [-5.6, -3.4, 3.4, 5.4]) stn(B, rng.pick(['runs', 'runs2']), '+x', x, 3.2, z, 1.2, 3.3, C.facade); stn(B, 'runs', '+x', x + 0.022, 4.5, 0.6, 1.8, 3.2);
  climbIvy(B, rng, V3(x + 0.02, 0, 5.4), V3(0, 0, -1), V3(1, 0, 0), 6.8, 1.1, 1.25); climbIvy(B, rng, V3(x + 0.02, 0, -6.0), V3(0, 0, -1), V3(1, 0, 0), 4.0, 0.6, 1.0); hangIvy(B, rng, V3(x + 1.78, 4.24, 1.9), V3(x + 1.78, 4.24, -0.6), V3(1, 0, 0), 0.2, 1.1, 5);
  // outer faces of the hall's end wall beside and above the ticket hall
  const hx = HALL.x1 + HALL.T, R = ROOF, t = R.t; const prof = [[HALL.z1 + HALL.T, R.yA + t], [R.zA, R.yA + t], [R.zA, R.yB + t], [R.zB, R.yB + t], [R.zB, R.yC + t]], gt = prof.concat(prof.map(([z, y]) => [-z, y]).reverse()), slots = [[-3.4, 11.2], [-1.7, 12.0], [0, 12.5], [1.7, 12.0], [3.4, 11.2]].map(([c, y1]) => ({ s0: c - 0.42, s1: c + 0.42, y0: 9.5, y1 }));
  wall(B, 'facade', V3(hx, 0, 0), V3(0, 0, -1), -(HALL.z1 + HALL.T), HALL.z1 + HALL.T, V.H + 0.6, 9, slots, { density: 0.3, top: gt, collide: false }); for (const [a, b] of [[-(HALL.z1 + HALL.T), za], [zb, HALL.z1 + HALL.T]]) B.quad('facade', V3(hx, 0, b), V3(0, 0, a - b), V3(0, V.H + 0.6, 0), { density: 0.4 });
}

// ------------------------------------------------------------------ grounds
const inside = (x, z, m = 0.5) => (x > HALL.x0 - HALL.T - m && x < HALL.x1 + HALL.T + m && z > HALL.z0 - HALL.T - m && z < NROOMS.z1 + NROOMS.ext + m) || (x > VEST.x0 - m && x < FX + m && Math.abs(z) < VEST.z1 + FT + m);
export function buildGrounds(B, rng, C) {
  const S = SITE, fx = FX; { const h = 6, m = 0.4, c = [[S.x0 + m, S.z0 + m], [S.x1 - m, S.z0 + m], [S.x1 - m, S.z1 - m], [S.x0 + m, S.z1 - m]]; for (let k = 0; k < 4; k++) { const [ax, az] = c[k], [bx, bz] = c[(k + 1) % 4]; B.colQuad(V3(ax, -1, az), V3(bx, -1, bz), V3(bx, h, bz), V3(ax, h, az)); } }
  B.floorY = 0; const G = { u: V3(1, 0, 0), v: V3(0, 0, -1) }, nr = NROOMS.rooms[4].x1 + NROOMS.ext;
  C.forecourt = B.polygon('forecourt', { o: V3(0, 0, 0), ...G }, [[fx, -14], [S.x1, -14], [S.x1, 14], [fx, 14]], [], { density: 0.4 });
  const ring = [[S.x0, S.z0], [S.x1, S.z0], [S.x1, -14], [fx, -14], [fx, 14], [S.x1, 14], [S.x1, S.z1], [S.x0, S.z1]], e = fx - 0.05, bl = [[HALL.x0 - HALL.T, HALL.z0 - HALL.T], [HALL.x1 + HALL.T, HALL.z0 - HALL.T], [HALL.x1 + HALL.T, VEST.z0 - FT], [e, VEST.z0 - FT], [e, VEST.z1 + FT], [HALL.x1 + HALL.T, VEST.z1 + FT], [HALL.x1 + HALL.T, HALL.z1 + HALL.T], [nr, HALL.z1 + HALL.T], [nr, NROOMS.z1 + NROOMS.ext], [HALL.x0 - NROOMS.ext, NROOMS.z1 + NROOMS.ext], [HALL.x0 - NROOMS.ext, HALL.z1 + HALL.T], [HALL.x0 - HALL.T, HALL.z1 + HALL.T]];
  C.grounds = B.polygon('mud', { o: V3(0, 0, 0), ...G }, ring.map(([x, z]) => [x, -z]), [bl.map(([x, z]) => [x, -z])], { density: 0.2 });
  B.polygon('setts', { o: V3(0, 0, 0), ...G }, [[S.x1, S.z0 * -1], [96, S.z0 * -1], [96, -S.z1], [S.x1, -S.z1]].map(([x, z]) => [x, z]).reverse(), [], { density: 0.08, collide: false });
  // boundary: old brick wall, railings and gate to the street
  const bw = (a, b, h) => { const d = b.clone().sub(a), L = d.length(); d.normalize(); B.pushTRS((a.x + b.x) / 2, 0, (a.z + b.z) / 2, Math.atan2(-d.z, d.x)); B.box('facade_old', 0, h / 2, 0, L, h, 0.34, { density: 0.2, skip: 'ny,py' }); B.box('ashlar', 0, h + 0.05, 0, L + 0.1, 0.1, 0.46, { lm: false, collide: false }); for (let x = -L / 2 + 0.3; x < L / 2; x += 4.2) B.box('facade_old', x, h / 2 + 0.1, 0, 0.5, h + 0.2, 0.5, { density: 0.15, skip: 'ny' }); B.pop(); };
  bw(V3(S.x0, 0, S.z0), V3(S.x1, 0, S.z0), 2.5); bw(V3(S.x1, 0, S.z1), V3(S.x0, 0, S.z1), 2.5); bw(V3(S.x0, 0, S.z1), V3(S.x0, 0, S.z0), 2.5);
  for (const s of [-1, 1]) { const za = s * 3.0, zb = s < 0 ? S.z0 : S.z1; B.box('facade_old', S.x1, 1.45, za, 0.62, 2.9, 0.62, { density: 0.5, skip: 'ny' }); B.box('ashlar', S.x1, 2.97, za, 0.76, 0.16, 0.76, { lm: false }); B.box('ashlar', S.x1, 3.12, za, 0.5, 0.16, 0.5, { lm: false, collide: false }); railing(B, rng, S.x1, za + s * 0.32, zb); }
  // gate: one leaf chained, one pushed inward
  B.pushTRS(S.x1, 0.06, -2.66, -Math.PI / 2 + 0.1); gateLeaf(B, 2.6); B.pop(); B.pushTRS(S.x1, 0.06, 2.66, Math.PI / 2 + 1.0); gateLeaf(B, 2.6); B.pop(); sign(B, 'KEEP OUT', '-x', S.x1 - 0.04, 1.3, -1.5, 0.9);
  street(B, rng);
  // ---------------------------------------------------------------- what was left in the forecourt
  const M = (id, x, z, ry = 0, o = {}) => B.model(id, { x, y: 0, z, ry, ...o });
  M('car', 51.2, -5.6, 0.95); M('streetlamp', 44.6, 5.9, 0.2, { s: 1.15 }); M('streetlamp', 57.6, -8.8, 2.9, { s: 1.15 }); for (const [x, z, r] of [[40.6, 3.3, 1.4], [41.4, -3.5, 1.9], [60.4, 4.4, 0.4], [61.8, -4.2, -0.5]]) M('barrier', x, z, r); M('barrier', 58.2, 1.9, 0.6, { rx: -1.45, y: 0.1, collide: false });
  M('bin', 39.0, -5.6, -1.4); M('bin', 38.9, -4.8, -1.7); M('bin_lid', 39.9, -4.2, 0.3, { rz: 1.45, y: 0.12, collide: false }); for (const [x, z, s] of [[39.6, -6.5, 1.1], [38.8, -6.6, 0.95], [39.3, -7.2, 1.0], [40.3, -5.9, 0.85]]) M('trashbag', x, z, x * 3, { s }); M('utility', 38.4, 9.0, Math.PI / 2, { s: 1.35 });
  M('sofa', 46.0, 9.6, 2.5, { rx: 0.05, tint: [0.7, 0.72, 0.66] }); for (const [x, y, z, r] of [[48.4, 0.09, 8.7, 0], [48.5, 0.27, 8.75, 0.5], [49.2, 0.09, 9.2, 1]]) M('tyre', x, z, r, { y, rx: -Math.PI / 2 + 0.03, collide: false }); M('log', 54.2, 9.8, 0.5); M('roots', 45.2, -11.6, 0.4, { s: 0.8 }); M('drum_blue', 43.2, 10.8, 0); M('drum_blue', 42.4, 11.0, 0, { rx: Math.PI / 2, y: 0.31 }); M('bench', 47.4, 3.6, -1.6, { s: 1.2 });
  mound(B, rng, 55.4, 0, 0.4, 2.2, 1.7, 0.55, { n: 18, chunks: 110, floor: () => 0 }); M('boulder', 55.0, 0.8, 0.4, { y: 0.1, s: 0.34 }); for (const [x, z, r] of [[56.2, -0.6, 0.4], [54.4, -0.2, 2]]) { B.pushTRS(x, 0.35, z, r, 0.3, 0.2); B.box('concrete_lt', 0, 0, 0, 1.4, 0.16, 0.9, { lm: false, color: [1, 1, 1, 0.3] }); B.pop(); }
  // ---------------------------------------------------------------- trees, scrub, grass
  const gfree = (x, z) => (inside(x, z) || x < S.x0 + 0.5 || x > S.x1 - 0.5 || z < S.z0 + 0.5 || z > S.z1 - 0.5 ? null : 0), T = (id, x, z, s, r) => { B.model(id, { x, y: -0.05, z, ry: r, s, far: 160 }); B.colBox(x, 1, z, 0.35 * s, 2, 0.35 * s); };
  T('tree_c', 27.5, -23.5, 0.50, 0.3); T('tree_c', 50.5, 12.6, 0.52, 2.2); T('tree_c', 43.4, -12.4, 0.46, 4.2); T('tree_c', -33, 3, 0.55, 1.2); T('tree_c', 62.5, -13.5, 0.44, 5.0); T('tree_c', 8, 25.6, 0.42, 3.1); T('tree_c', -20, 25.4, 0.40, 0.8);
  for (const [id, x, z, s, r] of [['tree_a', 39.6, 7.6, 1.15, 0.4], ['tree_b', 57.6, 7.4, 1.1, 1.5], ['tree_b', -14, -20.5, 1.0, 0.3], ['tree_a', 2, -21.5, 1.0, 2.0], ['tree_b', 14.5, -21.0, 1.05, 4.0], ['tree_a', -25, -19.0, 1.1, 5.0], ['tree_a', 61.8, 9.6, 1.1, 3.0], ['tree_b', 47.0, -9.4, 0.9, 2.4]]) T(id, x, z, s, r);
  for (let x = -24; x < 26; x += rng.f(3.2, 6)) if (Math.abs(x - 6.5) > 2) B.model(rng.pick(['shrub_a', 'shrub_c', 'shrub_e']), { x, y: -0.03, z: rng.f(-15.2, -13.4), ry: rng.f(0, 6), s: rng.f(0.6, 0.95), far: 70 });
  for (const [x, z] of [[38.2, -8.8], [41, 9.8], [64, 5.4], [64.4, -7.2], [58.8, 12.4], [48, -13], [37.8, 12.6], [55.6, -12.2], [64.4, 11.6], [53, 12.9], [38.0, 7.2]]) B.model(rng.pick(['shrub_a', 'shrub_c', 'shrub_a']), { x, y: -0.03, z, ry: rng.f(0, 6), s: rng.f(0.8, 1.2), far: 80 });
  const path = (x, z) => Math.abs(z - (x - fx) * 0.05) < 1.5, court = (x, z) => (x < fx + 0.3 || path(x, z) && rng.chance(0.93) ? null : gfree(x, z));
  for (const [x, z, rx, rz, mix] of [[44, -9, 6, 4, { tall: 90, nettle: 26, fern: 10, dry: 26, weed: 20 }], [58, -9, 7, 4.5, { tall: 90, nettle: 18, dry: 24, weed: 18, mid: 14 }], [46, 10.5, 8, 3.2, { tall: 90, nettle: 26, fern: 12, dry: 20, weed: 18 }], [59, 9.5, 6.5, 4, { tall: 80, nettle: 16, dry: 24, weed: 16, mid: 12 }], [50, 2.6, 12, 3, { weed: 50, tall: 36, mid: 24, dry: 16 }], [50, -3, 13, 3, { weed: 46, tall: 34, mid: 24, dry: 14 }], [55.4, 0.4, 2.8, 2.2, { weed: 14, tall: 16, dry: 8, nettle: 4 }]]) growth(B, rng, x, z, rx, rz, mix, court);
  for (let z = -13; z < 13; z += 0.45) if (Math.abs(z) > 2.9) plant(B, rng, rng.pick(['tall', 'nettle', 'weed', 'fern', 'dry']), fx + rng.f(0.2, 0.5), 0, z, 0.9); for (let z = -13.5; z < 13.5; z += 0.4) if (Math.abs(z) > 3.4) plant(B, rng, rng.pick(['tall', 'tall', 'nettle', 'dry']), S.x1 - rng.f(0.45, 0.9), 0, z, 1.05);
  for (let x = -25.5; x < 26; x += 0.42) { plant(B, rng, rng.pick(['tall', 'nettle', 'dry', 'tall', 'fern']), x, 0, HALL.z0 - HALL.T - rng.f(0.25, 1.5), 1.1); if (rng.chance(0.5)) plant(B, rng, 'nettle', x, 0, HALL.z0 - HALL.T - rng.f(1.4, 3.4), 1.2); }
  for (let i = 0; i < 260; i++) { const x = rng.f(S.x0 + 1, S.x1 - 1), z = rng.pick([rng.f(S.z0 + 1, -14), rng.f(21, S.z1 - 1), rng.f(S.z0 + 1, -14)]); if (gfree(x, z) != null) plant(B, rng, rng.pick(['tall', 'dry', 'tall', 'mid', 'nettle']), x, 0, z, 1.2); }
  for (const [x, z, rx, rz, n] of [[50.5, 9, 9, 4, 130], [44, -8, 6, 4.5, 90], [60, -10, 5, 3.6, 60], [40, 0, 3.4, 5, 60], [50, 0, 13, 5, 90], [38, -11, 1.4, 2.6, 24], [65, 0, 0.8, 12, 50]]) leaves(B, rng, x, z, rx, rz, n, (x, z) => (x < fx + 1.9 && Math.abs(z) < 3 ? null : gfree(x, z)), { s: 1.1, pow: 0.55 });
  for (const [x, w, h] of [[-10, 3, 2.4], [18, 2.6, 2.3], [40, 3.5, 2.6], [56, 3, 2.5]]) { climbIvy(B, rng, V3(x, 0, S.z0 + 0.19), V3(1, 0, 0), V3(0, 0, 1), h, w, 0.8); climbIvy(B, rng, V3(x, 0, S.z1 - 0.19), V3(-1, 0, 0), V3(0, 0, -1), h, w, 0.7); }
  const lawn = (x, z) => (path(x, z) || Math.hypot((x - 55.4) / 2.2, (z - 0.4) / 1.7) < 1 || x < fx + 1.9 && Math.abs(z) < 3 ? null : gfree(x, z)); meadow(B, rng, fx + 0.3, S.x1 - 0.4, -13.8, 13.8, 5.2, lawn); meadow(B, rng, -30, fx, S.z0 + 0.5, HALL.z0 - HALL.T, 2.6, lawn, 1.15); meadow(B, rng, S.x0 + 1, S.x1 - 1, 20.6, S.z1 - 0.5, 1.4, lawn, 1.15); meadow(B, rng, fx, S.x1 - 0.5, S.z0 + 0.5, -14, 1.2, lawn, 1.2);
  scatterChunks(B, rng, 42, 0, 5, 6, 40, () => 0.01); scatterChunks(B, rng, 55, 0, 6, 5, 50, () => 0.01);
}

function railing(B, rng, x, za, zb) { // wrought spears on a low brick wall
  const a = Math.min(za, zb), b = Math.max(za, zb), L = b - a; B.box('facade_old', x, 0.35, (a + b) / 2, 0.34, 0.7, L, { density: 0.25, skip: 'ny' }); B.box('ashlar', x, 0.75, (a + b) / 2, 0.44, 0.1, L, { lm: false }); for (const y of [0.98, 2.05]) B.box('iron', x, y, (a + b) / 2, 0.016, 0.045, L, P);
  for (let z = a + 0.1; z < b; z += 0.16) { if (rng.chance(0.02)) continue; B.box('iron', x, 1.5, z, 0.02, 1.4, 0.02, P); B.mesh('iron', [x - 0.02, 2.2, z, x + 0.02, 2.2, z, x, 2.34, z, x, 2.2, z - 0.02, x, 2.2, z + 0.02], [0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0], null, [0, 1, 2, 3, 4, 2], P); } B.colQuad(V3(x, 0, a), V3(x, 0, b), V3(x, 2.4, b), V3(x, 2.4, a));
}
function gateLeaf(B, w) { const h = 2.3; for (const x of [0.03, w - 0.03]) B.box('iron', x, h / 2, 0, 0.055, h, 0.055, P); for (const y of [0.12, 0.8, h - 0.25]) B.box('iron', w / 2, y, 0, w, 0.05, 0.03, P); for (let x = 0.16; x < w - 0.1; x += 0.145) B.box('iron', x, h / 2 + 0.05, 0, 0.02, h - 0.1, 0.02, P); B.tube('iron', [V3(0.03, 0.12, 0), V3(w - 0.03, 0.8, 0)], 0.014, 6); B.colBox(w / 2, h / 2, 0, w, h, 0.08); }

function street(B, rng) { // brick terraces across the road and round the back, enough for a skyline
  const row = (x0, z0, ux, uz, n, w, h, d) => { // front line starts at (x0,z0), runs along u, faces u x up
    const ry = Math.atan2(-uz, ux); B.pushTRS(x0, 0, z0, ry); const L = n * w; const F = { lm: true, collide: false, density: 0.12 };
    B.box('far_block', L / 2, h / 2, -d / 2, L, h, d, { ...F, skip: 'ny,py' }); const rh = 2.3; // pitched slate roof
    B.quad('roof_ext', V3(0, h - 0.05, 0.25), V3(L, 0, 0), V3(0, rh, -d / 2 - 0.25), F); B.quad('roof_ext', V3(L, h - 0.05, -d - 0.25), V3(-L, 0, 0), V3(0, rh, d / 2 + 0.25), F); for (const s of [0, 1]) B.mesh('far_block', s ? [L, h, 0, L, h, -d, L, h + rh, -d / 2] : [0, h, -d, 0, h, 0, 0, h + rh, -d / 2], s ? [1, 0, 0, 1, 0, 0, 1, 0, 0] : [-1, 0, 0, -1, 0, 0, -1, 0, 0], s ? [0, h, d, h, d / 2, h + rh] : [0, h, d, h, d / 2, h + rh], [0, 1, 2], P);
    for (let i = 0; i < n; i++) { const cx = (i + 0.5) * w; B.box('far_block', i * w, h + rh * 0.75, -d / 2, 0.9, 2.0, 0.5, P); for (const q of [-0.25, 0.25]) B.cylinder('tile_quarry', i * w + q, h + rh * 0.75 + 1.0, -d / 2, 0.11, 0.42, 8, P);
      for (let y = 0.95; y < h - 1; y += 2.75) for (const q of [-w * 0.24, w * 0.24]) { const isDoor = y < 1 && q > 0; const ww = 1.0, wh = isDoor ? 2.15 : 1.6, yy = isDoor ? 0 : y; B.box('dark', cx + q, yy + wh / 2, 0.005, ww, wh, 0.03, P); B.box(isDoor ? rng.pick(['door_ox', 'door_green', 'enamel_blue']) : 'white_paint', cx + q, isDoor ? 1.0 : yy + wh / 2, 0.03, isDoor ? 0.9 : ww, isDoor ? 2.0 : 0.05, 0.03, P); if (!isDoor) for (const e of [-ww / 2, 0, ww / 2]) B.box('white_paint', cx + q + e, yy + wh / 2, 0.03, 0.05, wh, 0.03, P); B.box('ashlar', cx + q, yy + wh + 0.1, 0.03, ww + 0.3, 0.2, 0.08, P); if (!isDoor) B.box('ashlar', cx + q, yy - 0.05, 0.05, ww + 0.2, 0.1, 0.14, P); } }
    B.pop(); };
  row(80, -34, 0, 1, 13, 5.2, 6.3, 8); row(-44, 30, 0, -1, 11, 5.4, 6.2, 8); row(-40, -37, 1, 0, 20, 5.3, 6.3, 8); row(66, 38, -1, 0, 19, 5.4, 6.2, 8);
}

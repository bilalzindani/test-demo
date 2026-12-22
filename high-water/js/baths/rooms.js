// Rooms behind the north wall of the hall:
// filter room, showers, changing rooms, first aid, office.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from '../map/builder.js';
import { wall, openingOutline, threshold } from '../map/arch.js';
import { NROOMS, HALL } from './layout.js';
import { signUV, grafUV, posterUV, stainUV } from './atlas.js';
import * as PR from './props.js';
import { mound, scatterChunks, steelWindow, halfDoor } from './hall.js';
import { onWall, hung } from './dressing.js';
import { growth, leaves, hangIvy } from './flora.js';

const P = { lm: false, collide: false };

// reveal strip around an opening of a wall plane (o,u) with thickness T (behind the face)
function reveal(B, mat, o, u, op, T, density = 1) {
  const v = V3(0, 1, 0), n = new THREE.Vector3().crossVectors(u, v).normalize();
  const toW = (s, y) => o.clone().addScaledVector(u, s).addScaledVector(v, y);
  const ol = openingOutline(op);
  const pts = op.y0 <= 1e-3 ? [[op.s1, 0], ...ol.slice(2), [op.s0, 0]] : ol.concat([ol[0]]);
  B.strip(mat, pts.map(([s, y]) => toW(s, y)), n.clone().multiplyScalar(-T), { flat: true, density });
  if (op.y0 <= 1e-3) threshold(B, 'concrete_dk', toW(op.s0, 0.004), u.clone().multiplyScalar(op.s1 - op.s0), n.clone().multiplyScalar(-T));
}

// one inner face of a room: tiled band + upper wall, door notches + window holes
function face(B, spec, o, u, s0, s1, ops) {
  const H = spec.H, band = spec.band || 0;
  const doors = ops.filter(p => p.y0 <= 1e-3);
  const wins = ops.filter(p => p.y0 > 1e-3);
  B.floorY = 0;
  let chart;
  if (band > 0) {
    let s = s0;
    for (const d of [...doors].sort((a, b) => a.s0 - b.s0)) {
      if (d.s0 - s > 0.01) B.quad(spec.bandMat, o.clone().addScaledVector(u, s), u.clone().multiplyScalar(d.s0 - s), V3(0, band, 0));
      s = d.s1;
    }
    if (s1 - s > 0.01) B.quad(spec.bandMat, o.clone().addScaledVector(u, s), u.clone().multiplyScalar(s1 - s), V3(0, band, 0));
    const notches = doors.filter(d => d.y1 > band).map(d => Object.assign({}, d, { y0: band - 1e-3 }));
    chart = wall(B, spec.wallMat, o.clone().add(V3(0, 0, 0)), u, s0, s1, band, H, [...notches, ...wins], {});
  } else chart = wall(B, spec.wallMat, o, u, s0, s1, 0, H, ops, {});
  return chart;
}


// one window in the middle of the wall thickness, wall plane (o,u)
function windowIn(B, rng, o, u, op, T, keep) {
  const n = new THREE.Vector3().crossVectors(u, V3(0, 1, 0)).normalize(), w = op.s1 - op.s0, h = op.y1 - op.y0;
  steelWindow(B, rng, o.clone().addScaledVector(u, op.s0).addScaledVector(n, -T / 2).add(V3(0, op.y0, 0)), u.clone().multiplyScalar(w), V3(0, h, 0), Math.max(2, Math.round(w / 0.42)), Math.max(3, Math.round(h / 0.36)), keep, { mull: 2, frame: 0.05, bar: 0.026 });
}

const WINDOWS = { // [x, half width, sill, head]
  filter: [[-23.6, 1.1, 1.5, 3.2], [-19.9, 1.1, 1.5, 3.2], [-16.2, 1.1, 1.5, 3.2]],
  showers: [[-12.0, 0.8, 2.25, 3.25], [-9.0, 0.8, 2.25, 3.25], [-6.0, 0.8, 2.25, 3.25]],
  changing: [[-2.0, 1.0, 1.9, 3.25], [1.0, 1.0, 1.9, 3.25], [4.0, 1.0, 1.9, 3.25]],
  firstaid: [[8.4, 1.2, 1.0, 3.15], [12.6, 1.2, 1.0, 3.15]],
  office: [[18.6, 1.0, 1.0, 3.1], [22.4, 1.0, 1.0, 3.1]],
};
const KEEP = { filter: 0.6, showers: 0.55, changing: 0.6, firstaid: 0.7, office: 0.55 };
const HOLES = { filter: [], showers: [[-9.2, 14.2, 2.6, 1.9]], changing: [], firstaid: [], office: [[23.2, 14.6, 2.3, 1.7]] };
// glazed roof lanterns [x, z, width, depth]
const LANTERNS = { filter: [[-19.9, 13.9, 3.6, 1.9]], showers: [], changing: [[1.0, 13.85, 3.8, 1.9]], firstaid: [[11.0, 15.0, 3.6, 2.3]], office: [[19.4, 15.8, 2.8, 1.9]] };

export function buildRooms(B, rng, charts) {
  const R = NROOMS, z0 = R.z0, z1 = R.z1, H = R.H, T = R.T, E = R.ext, rooms = R.rooms;
  const specs = {
    filter: { wallMat: 'plaster', bandMat: 'brick', band: 0.0, floor: 'conc_floor', ceil: 'plaster_dark' },
    showers: { wallMat: 'plaster', bandMat: 'tile_white', band: 2.13, floor: 'tile_mosaic', ceil: 'plaster_dark' },
    changing: { wallMat: 'plaster_blue', bandMat: 'tile_nile', band: 1.37, floor: 'tile_quarry', ceil: 'plaster' },
    firstaid: { wallMat: 'plaster_nile', bandMat: 'tile_white', band: 1.37, floor: 'tile_mosaic', ceil: 'plaster' },
    office: { wallMat: 'plaster_peel', bandMat: 'wood_peel', band: 0.9, floor: 'planks', ceil: 'plaster' },
  };
  const partDoors = { '-14': { z: 16.8, w: 1.2, h: 2.2 }, '-4': { z: 17.5, w: 1.2, h: 2.2 }, '16': { z: 15.2, w: 1.2, h: 2.3 } };
  B.charts_rooms = {};
  rooms.forEach((rm, i) => {
    const S = Object.assign({ H }, specs[rm.id]), ix0 = rm.x0 + (i === 0 ? 0 : T / 2), ix1 = rm.x1 - (i === rooms.length - 1 ? 0 : T / 2), rc = (B.charts_rooms[rm.id] = {}); B.floorY = 0;
    rc.floor = B.polygon(S.floor, { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[ix0, -z1], [ix1, -z1], [ix1, -z0], [ix0, -z0]], []);
    const hl = HOLES[rm.id].map(([x, z, w, d]) => { const q = [], n = 5, a = w / 2, b = d / 2; for (const [sx, sz, ex, ez] of [[-a, -b, a, -b], [a, -b, a, b], [a, b, -a, b], [-a, b, -a, -b]]) for (let k = 0; k < n; k++) { const t = k / n, j = k ? rng.f(-0.14, 0.14) : 0; q.push([x + sx + (ex - sx) * t + (sx === ex ? j : 0), z + sz + (ez - sz) * t + (sz === ez ? j : 0)]); } return q; });
    const la = LANTERNS[rm.id].map(([x, z, w, d]) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]]); rc.holes = hl.concat(la); LANTERNS[rm.id].forEach(l => lantern(B, rng, ...l, H)); rc.ceil = B.polygon(S.ceil, { o: V3(0, H, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, [[ix0, z0], [ix1, z0], [ix1, z1], [ix0, z1]], rc.holes, { collide: false });
    for (const h of hl) {
      h.forEach((a, k) => { const b = h[(k + 1) % h.length]; B.quad('rubble', V3(a[0], H, a[1]), V3(b[0] - a[0], 0, b[1] - a[1]), V3(0, 0.3, 0), { lm: false, collide: false }); if (rng.chance(0.7)) { const c = h.reduce((s, p) => [s[0] + p[0] / h.length, s[1] + p[1] / h.length], [0, 0]), d = V3(c[0] - a[0], 0, c[1] - a[1]).normalize(), l = rng.f(0.2, 0.7); B.tube('rust', [V3(a[0], H + 0.12, a[1]), V3(a[0] + d.x * l * 0.6, H + 0.08, a[1] + d.z * l * 0.6), V3(a[0] + d.x * l, H - l * 0.6, a[1] + d.z * l)], 0.006, 5); } });
      const cx = h.reduce((s, p) => s + p[0], 0) / h.length, cz = h.reduce((s, p) => s + p[1], 0) / h.length; const top = mound(B, rng, cx, 0, cz, 1.5, 1.2, 0.34, { n: 18, chunks: 70 });
      growth(B, rng, cx, cz, 1.3, 1.0, { fern: rm.id === 'showers' ? 9 : 3, tall: 5, weed: 9 }, top, 0.9); leaves(B, rng, cx, cz, 2.0, 1.6, 16, (x, z) => (z < z0 + 0.1 ? null : top(x, z)));
    }
    const hd = rm.door, sOps = hd != null ? [{ s0: hd - 0.85, s1: hd + 0.85, y0: 0, y1: 2.45 }] : []; rc.south = face(B, S, V3(0, 0, z0), V3(1, 0, 0), ix0, ix1, sOps);
    const nOps = WINDOWS[rm.id].map(([x, w, a, b]) => ({ s0: -x - w, s1: -x + w, y0: a, y1: b })); rc.north = face(B, S, V3(0, 0, z1), V3(-1, 0, 0), -ix1, -ix0, nOps);
    for (const op of nOps) { reveal(B, S.wallMat, V3(0, 0, z1), V3(-1, 0, 0), op, E, 0.7); windowIn(B, rng, V3(0, 0, z1), V3(-1, 0, 0), op, E, KEEP[rm.id]); B.box('tile_black', -(op.s0 + op.s1) / 2, op.y0 - 0.03, z1 - 0.03, op.s1 - op.s0 + 0.12, 0.06, 0.12, { lm: false, collide: false }); }
    const pw = partDoors[String(rm.x0)], pe = partDoors[String(rm.x1)];
    const wOps = pw ? [{ s0: -pw.z - pw.w / 2, s1: -pw.z + pw.w / 2, y0: 0, y1: pw.h }] : [], eOps = pe ? [{ s0: pe.z - pe.w / 2, s1: pe.z + pe.w / 2, y0: 0, y1: pe.h }] : [];
    if (rm.id === 'office') eOps.push({ s0: 13.0, s1: 15.0, y0: 1.0, y1: 3.1 }, { s0: 16.4, s1: 18.4, y0: 1.0, y1: 3.1 });
    rc.west = face(B, S, V3(ix0, 0, 0), V3(0, 0, -1), -z1, -z0, wOps); rc.east = face(B, S, V3(ix1, 0, 0), V3(0, 0, 1), z0, z1, eOps);
    if (pe) { reveal(B, 'plaster_dmg', V3(ix1, 0, 0), V3(0, 0, 1), eOps[0], T, 1); for (const [xx, s] of [[ix1, -1], [ix1 + T, 1]]) { for (const q of [-1, 1]) B.box('door_green', xx + s * 0.015, pe.h / 2, pe.z + q * (pe.w / 2 + 0.04), 0.04, pe.h, 0.1, { lm: false, collide: false }); B.box('door_green', xx + s * 0.015, pe.h + 0.05, pe.z, 0.04, 0.12, pe.w + 0.18, { lm: false, collide: false }); } }
    if (rm.id === 'office') for (const op of eOps) if (op.y0 > 0) { reveal(B, S.wallMat, V3(ix1, 0, 0), V3(0, 0, 1), op, E, 1); windowIn(B, rng, V3(ix1, 0, 0), V3(0, 0, 1), op, E, 0.6); }
    // cove where the ceiling meets the walls
    for (const [x, z, w, d] of [[(ix0 + ix1) / 2, z0 + 0.05, ix1 - ix0, 0.1], [(ix0 + ix1) / 2, z1 - 0.05, ix1 - ix0, 0.1], [ix0 + 0.05, (z0 + z1) / 2, 0.1, z1 - z0], [ix1 - 0.05, (z0 + z1) / 2, 0.1, z1 - z0]]) B.box(S.ceil, x, H - 0.05, z, w, 0.1, d, { lm: false, collide: false, skip: 'py' });
    rc.S = S; rc.x = [ix0, ix1];
  });
  // outer shell
  B.floorY = 0; const xa = rooms[0].x0 - E, xb = rooms[rooms.length - 1].x1 + E;
  const rh = Object.values(B.charts_rooms).flatMap(r => r.holes.map(h => h.map(([x, z]) => [x, -z]).reverse()));
  B.polygon('roof_ext', { o: V3(0, H + 0.3, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[xa, -(z1 + E)], [xb, -(z1 + E)], [xb, -(HALL.z1 + HALL.T)], [xa, -(HALL.z1 + HALL.T)]], rh, { density: 0.25, collide: false });
  const allWins = rooms.flatMap(rm => WINDOWS[rm.id].map(([x, w, a, b]) => ({ s0: x - w, s1: x + w, y0: a, y1: b })));
  wall(B, 'facade', V3(0, 0, z1 + E), V3(1, 0, 0), xa, xb, 0, H + 0.6, allWins, { density: 0.3 }); B.box('ashlar', (xa + xb) / 2, H + 0.6, z1 + E - 0.15, xb - xa + 0.1, 0.12, 0.45, { density: 0.3, lm: false });
  wall(B, 'facade', V3(xa, 0, 0), V3(0, 0, 1), HALL.z1 + HALL.T, z1 + E, 0, H + 0.6, [], { density: 0.3 });
  wall(B, 'facade', V3(xb, 0, 0), V3(0, 0, -1), -(z1 + E), -(HALL.z1 + HALL.T), 0, H + 0.6, [{ s0: -15.0, s1: -13.0, y0: 1.0, y1: 3.1 }, { s0: -18.4, s1: -16.4, y0: 1.0, y1: 3.1 }], { density: 0.3 });
  wall(B, 'facade', V3(0, 0, HALL.z1 + HALL.T), V3(1, 0, 0), HALL.x0 - HALL.T, HALL.x1 + HALL.T, H + 0.3, HALL.H + 0.6, [], { density: 0.2, collide: false });
  furnish(B, rng, B.charts_rooms);
}

const sign = (B, t, axis, x, y, z, w) => onWall(B, 'signs', signUV(t), axis, x, y, z, w, w / 4), post = (B, t, axis, x, y, z, w) => onWall(B, 'signs', posterUV(t), axis, x, y, z, w, w * 2), graf = (B, t, axis, x, y, z, w) => onWall(B, 'graffiti', grafUV(t), axis, x, y, z, w, w / 2);
const stn = (B, t, axis, x, y, z, w, h, host) => onWall(B, 'grime_decal', stainUV(t), axis, x, y, z, w, h, { offset: 0.004, host });

// timber upstand with a gabled glass roof on it, some panes gone
function lantern(B, rng, x, z, w, d, H) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * w / 2, z + b * d / 2]), y1 = H + 0.72, yr = y1 + d * 0.3, nx = Math.round(w / 0.45);
  c.forEach((a, k) => { const b = c[(k + 1) % 4]; B.quad('plaster_hi', V3(a[0], H, a[1]), V3(b[0] - a[0], 0, b[1] - a[1]), V3(0, 0.72, 0), { density: 0.8, collide: false }); });
  for (const s of [-1, 1]) { B.box('white_paint', x, H - 0.02, z + s * (d / 2 + 0.05), w + 0.2, 0.05, 0.1, P); B.box('white_paint', x + s * (w / 2 + 0.05), H - 0.02, z, 0.1, 0.05, d + 0.2, P); B.box('facade', x, H + 0.51, z + s * (d / 2 + 0.06), w + 0.24, 0.42, 0.1, P); B.box('facade', x + s * (w / 2 + 0.06), H + 0.51, z, 0.1, 0.42, d, P); }
  B.box('white_paint', x, yr, z, w + 0.1, 0.07, 0.06, P); const sl = Math.hypot(d / 2, yr - y1), an = Math.atan2(yr - y1, d / 2);
  for (const s of [-1, 1]) for (let i = 0; i <= nx; i++) { const px = x - w / 2 + i * w / nx; B.pushTRS(px, (y1 + yr) / 2, z + s * d / 4, 0, s * an); B.box('white_paint', 0, 0, 0, 0.035, 0.05, sl, P); B.pop(); if (i < nx) for (let j = 0; j < 2; j++) if (rng.chance(0.66)) B.quad('glass', V3(s > 0 ? px : px + w / nx, y1 + (yr - y1) * j / 2, z + s * d / 2 * (1 - j / 2)), V3(s * w / nx, 0, 0), V3(0, (yr - y1) / 2, -s * d / 4), { ...P, uvWorld: false, color: [0.8, 0.85, 0.8, rng.f(0.5, 1)] }); }
  for (const s of [-1, 1]) B.mesh('white_paint', [x + s * w / 2, y1, z - d / 2, x + s * w / 2, y1, z + d / 2, x + s * w / 2, yr, z], [s, 0, 0, s, 0, 0, s, 0, 0], null, s > 0 ? [0, 2, 1] : [0, 1, 2], P);
}

function furnish(B, rng, C) {
  const z0 = NROOMS.z0, z1 = NROOMS.z1, H = NROOMS.H; const M = (id, x, z, ry = 0, o = {}) => B.model(id, { x, y: 0, z, ry, ...o });
  // doors standing open into the rooms
  for (const [x, a] of [[-20.85, 1.9], [-10.85, 1.5], [-0.85, 2.2], [9.15, 1.75], [16.35, 1.6]]) { B.pushTRS(x + 0.03, 0.01, z0 + 0.03, -a); fullDoor(B, 1.62, 2.4); B.pop(); }
  // ---------------------------------------------------------------- filter room: three pressure vessels, pipework overhead
  for (const x of [-24.2, -21.0, -17.8]) {
    PR.sandFilter(B, rng, x, 0, 17.6, 0.9, 1.9); B.tube('green_metal', bend([[x, 2.6, 17.6], [x, 3.05, 17.6], [x, 3.05, 15.4]], 0.2), 0.075, 12); B.tube('green_metal', bend([[x, 0.62, 16.7], [x, 0.62, 16.2], [x + 1.1, 0.62, 16.2], [x + 1.1, 3.05, 16.2], [x + 1.1, 3.05, 15.4]], 0.16), 0.055, 12);
    PR.valveWheel(B, x + 1.1, 1.35, 16.08, 0, 0.17); B.tube('iron', [V3(x + 1.1, 1.35, 16.2), V3(x + 1.1, 1.35, 16.05)], 0.03, 8); PR.gauge(B, x + 0.55, 1.5, 16.76, 0);
  }
  PR.pipeRun(B, [V3(-26, 3.05, 15.4), V3(-14.4, 3.05, 15.4)], 0.13, 'green_metal'); PR.pipeRun(B, [V3(-26, 3.28, 12.3), V3(-14.4, 3.28, 12.3)], 0.10, 'rust');
  for (let x = -25; x < -14.5; x += 2.1) for (const [y, z] of [[3.05, 15.4], [3.28, 12.3]]) B.tube('iron', [V3(x, H, z - 0.16), V3(x, y - 0.14, z - 0.16), V3(x, y - 0.14, z + 0.16), V3(x, H, z + 0.16)], 0.012, 6);
  M('compressor', -23.6, 13.5, 1.45); M('compressor', -17.4, 13.2, -1.4, { tint: [0.8, 0.85, 0.85] }); B.tube('green_metal', bend([[-23.6, 0.9, 13.0], [-23.6, 3.28, 13.0], [-23.6, 3.28, 12.3]], 0.2), 0.05, 10); B.tube('green_metal', bend([[-17.2, 0.9, 12.9], [-17.2, 3.28, 12.9], [-17.2, 3.28, 12.3]], 0.2), 0.05, 10);
  M('utility', -25.7, 15.0, Math.PI / 2, { s: 1.25 }); M('utility', -25.7, 15.8, Math.PI / 2, { s: 1.25 }); sign(B, 'DANGER 415 V', '+x', -25.98, 1.9, 15.4, 0.8);
  M('rack', -14.45, 13.0, -Math.PI / 2); M('box', -14.5, 13.1, 0.3, { y: 0.98, s: 0.8, collide: false }); M('drum_blue', -14.8, 18.8, 0.5); M('drum_blue', -15.5, 19.0, 1.5); M('drum_blue', -15.0, 17.9, 2.2, { rx: Math.PI / 2, y: 0.31 }); M('ladder', -19.4, 12.2, 0.4); PR.bucket(B, rng, -18.8, 0, 15.0, 'enamel_white'); M('chair', -15.8, 14.8, 2.0); M('boots', -16.6, 12.2, 0.5, { collide: false });
  M('pipe_long', -21.4, 14.6, 0.2, { y: 0.11, rz: Math.PI / 2, collide: false }); M('pipe_valve', -20.4, 14.9, 1.1, { y: 0.15, rx: 1.3, collide: false }); M('pipe_bend', -22.3, 15.2, 2.0, { y: 0.11, rx: 1.4, collide: false }); M('lamp_caged', -20, 14.0, 0, { y: H - 0.42, rx: Math.PI, s: 0.55, collide: false });
  sign(B, 'PLANT 2', '-z', -21.95, 0.4, z1 - 0.01, 1.4); graf(B, 'survey', '+x', -25.99, 1.4, 18.6, 1.0); for (const x of [-25, -22, -18.2, -14.8]) stn(B, rng.pick(['runs', 'rust', 'runs2']), '-z', x, 0.6, z1, 1.2, 2.6, C.filter.north); stn(B, 'rust2', '+z', -24.5, 0.8, z0, 1.6, 2.6, C.filter.south); stn(B, 'runs', '+z', -16.4, 0.8, z0, 1.8, 2.6, C.filter.south);
  floorStain(B, C.filter.floor, -21, 15.4, 3); floorStain(B, C.filter.floor, -16.4, 16, 2.4);
  for (let i = 0; i < 12; i++) PR.paper(B, rng, rng.f(-25, -15), 0, rng.f(12.5, 19), 0.2); scatterChunks(B, rng, -20, 12.4, 5, 0.5, 30, () => 0.01);
  // ---------------------------------------------------------------- showers
  for (let k = 0; k < 6; k++) { const x = -13.0 + k * 1.5; PR.showerHead(B, x + 0.5, 2.1, 19.45, Math.PI); if (k > 0) B.box('tile_white', x - 0.25, 0.95, 18.65, 0.1, 1.9, 1.6); stn(B, rng.pick(['rust', 'rust2', 'runs']), '-z', x + 0.5, 0.15, z1 - 0.002, 0.8, 1.9); }
  B.tube('chrome_rust', [V3(-13.6, 1.98, 17.95), V3(-4.4, 1.98, 17.95)], 0.014, 8); for (const [x, w, l] of [[-12.7, 0.5, 1.6], [-9.6, 0.9, 1.7], [-6.9, 0.35, 1.6]]) hung(B, rng, V3(x, 1.97, 17.95), w, l, 'stripe');
  for (let k = 0; k < 4; k++) PR.showerHead(B, -13.85, 2.1, 12.8 + k * 1.2, Math.PI / 2); B.tube('chrome_rust', bend([[-13.86, 2.72, 12.4], [-13.86, 2.72, 16.0]], 0.1), 0.022, 8);
  B.box('grate', -9, 0.006, 16.6, 0.4, 0.01, 0.4, P); M('bench', -4.5, 14.6, -Math.PI / 2, { s: 1.1 }); M('wetsign', -11.6, 15.4, 0.6, { collide: false }); PR.bucket(B, rng, -5.0, 0, 13.0, 'plastic_red'); graf(B, 'tide', '+z', -12.6, 0.95, z0 + 0.01, 1.5); graf(B, 'wren', '-x', -4.12, 1.0, 13.0, 1.1);
  hangIvy(B, rng, V3(-10.4, H + 0.05, 13.3), V3(-8.0, H + 0.05, 13.3), V3(0, 0, 1), 0.4, 2.0, 5); hangIvy(B, rng, V3(-7.95, H + 0.05, 13.4), V3(-7.95, H + 0.05, 15.0), V3(-1, 0, 0), 0.3, 1.5, 5);
  floorStain(B, C.showers.floor, -11.5, 16.6, 3); floorStain(B, C.showers.floor, -6.6, 15.2, 2.6);
  // ---------------------------------------------------------------- changing rooms
  PR.lockers(B, rng, -1.5, 0, 12.0, 0, 5); PR.lockers(B, rng, 4.0, 0, 12.0, 0, 6); PR.lockers(B, rng, 1.0, 0, 15.75, 0, 7); PR.lockers(B, rng, 1.0, 0, 15.25, Math.PI, 7);
  M('bench', 0.4, 17.5, 0, { s: 1.15 }); M('bench', 1.9, 17.6, 0.05, { s: 1.15 }); M('bench', 3.6, 14.0, Math.PI, { s: 1.15 }); M('bench', -1.7, 14.0, Math.PI + 0.1, { s: 1.15 });
  for (let k = 0; k < 12; k++) { const x = -3.2 + k * 0.75; B.box('planks', x, 1.62, z1 - 0.012, 0.75, 0.1, 0.022, P); B.tube('chrome_rust', [V3(x, 1.63, z1 - 0.02), V3(x, 1.6, z1 - 0.11), V3(x, 1.66, z1 - 0.13)], 0.008, 6); }
  hung(B, rng, V3(-1.6, 1.6, z1 - 0.12), 0.42, 0.95, 'fabric_blue'); hung(B, rng, V3(2.9, 1.6, z1 - 0.12), 0.5, 1.0, 'fabric'); M('suitcase', 2.6, 18.9, 0.4); M('boots', -1.0, 17.9, 0.7, { collide: false }); M('trashbag', 5.3, 18.9, 1.1); M('chair', -3.1, 13.0, 0.9);
  sign(B, 'MEN', '+x', -3.89, 2.05, 14.0, 0.8); sign(B, 'TOWELS 6D', '-x', 5.89, 1.9, 16.8, 1.0); post(B, 'RULES', '-x', 5.89, 1.2, 14.6, 0.6); graf(B, 'mind your head', '+x', -3.89, 1.5, 19.0, 0.9); graf(B, 'JB + RM', '-z', 5.1, 1.42, z1 - 0.01, 0.9);
  for (const [x, w] of [[-0.5, 1.1], [2.5, 1.2]]) stn(B, 'runs', '-z', x, 1.0, z1, w, 2.4, C.changing.north); stn(B, 'damp', '+x', -3.9, 1.6, 15.8, 2.0, 1.9, C.changing.west); floorStain(B, C.changing.floor, 3.6, 17.4, 2.8);
  for (let i = 0; i < 8; i++) PR.paper(B, rng, rng.f(-3.5, 5.5), 0, rng.f(13, 19), 0.2); M('lamp_pendant', 1.0, 17.0, 0, { y: H - 1.36, collide: false });
  // ---------------------------------------------------------------- first aid
  M('bed_frame', 7.2, 18.0, 0.0); PR.mattress(B, rng, 7.2, 0.52, 18.0, 0, 0.82, 1.85, 0.12); M('bed_frame', 9.9, 18.05, 0.08); PR.mattress(B, rng, 9.9, 0.52, 18.05, 0.08, 0.82, 1.85, 0.12); PR.drape(B, rng, 9.9, 0.66, 17.7, 0.1, 0.9, 1.0, 'fabric_blue', (x, z) => 0.03 * Math.cos(x * 3) - Math.max(0, Math.abs(x) - 0.4) * 1.5, 14, 0.03); M('bed_frame', 14.3, 18.2, Math.PI / 2 + 0.15);
  M('wheelchair', 12.4, 15.6, 2.5); PR.curtainScreen(B, rng, 8.55, 0, 16.2, 0.08, 2.0); M('cabinet', 6.45, 14.4, Math.PI / 2); M('medbox', 6.45, 14.2, 1.3, { y: 1.18, collide: false }); M('desk', 12.9, 12.35, Math.PI, { s: 0.92 }); M('chair', 12.7, 13.4, 0.3); M('rack', 15.6, 13.9, -Math.PI / 2, { tint: [1.2, 1.2, 1.15] });
  for (let i = 0; i < 7; i++) PR.bottle(B, rng, 15.55 + rng.f(-0.12, 0.12), [0.52, 0.98, 1.44][i % 3], 13.6 + rng.f(-0.1, 0.8), false, i % 2 ? 'bottle_brown' : 'bottle_green'); basin(B, 11.3, 0.82, z1); basin(B, 10.6 + 5.0, 0.82, 0, 'x');
  post(B, 'CHART', '-x', 15.89, 0.95, 16.6, 0.66); post(B, 'RULES', '+z', 14.6, 1.45, z0 + 0.01, 0.6); sign(B, 'FIRST AID', '+x', 6.11, 2.2, 16.4, 1.3); M('lamp_pendant', 8.0, 14.4, 0.5, { y: H - 1.36, collide: false }); M('box', 14.9, 12.2, 0.5);
  for (const x of [7.0, 10.6, 14.4]) stn(B, rng.pick(['runs', 'runs2']), '-z', x, 0.9, z1, 1.0, 2.5, C.firstaid.north); stn(B, 'damp', '-x', 15.9, 1.7, 18.4, 1.8, 1.8, C.firstaid.east); floorStain(B, C.firstaid.floor, 9, 14, 3);
  for (let i = 0; i < 14; i++) PR.paper(B, rng, rng.f(6.8, 15.2), 0, rng.f(12.2, 18.6), 0.2);
  // ---------------------------------------------------------------- office
  M('desk', 20.6, 16.4, 0.12); M('chair', 20.8, 17.5, Math.PI - 0.3); M('tv', 21.2, 16.5, 0.3, { y: 0.79, s: 0.8, collide: false }); PR.filingCabinet(B, rng, 26.2, 0, 12.1, -Math.PI / 2); PR.filingCabinet(B, rng, 26.2, 0, 12.65, -Math.PI / 2 + 0.05); PR.filingCabinet(B, rng, 26.2, 0, 19.1, -Math.PI / 2);
  M('cabinet', 16.5, 17.6, Math.PI / 2); M('rack', 16.45, 19.0, Math.PI / 2); M('chest', 24.9, 19.2, Math.PI / 2 + 0.05); M('suitcase', 17.0, 13.2, 0.6); for (const [x, y, z, r] of [[19.6, 0, 19.1, 0.2], [20.1, 0, 19.2, 1.3], [19.8, 0.34, 19.15, 0.6]]) M('box', x, z, r, { y }); M('box', 16.5, 19.0, 0.2, { y: 1.42, s: 0.8, collide: false }); M('clock', 16.13, 14.0, Math.PI / 2, { y: 2.45, collide: false });
  post(B, 'HOURS', '-z', 20.5, 1.2, z1 - 0.01, 0.6); post(B, 'GALA', '+z', 19.6, 1.3, z0 + 0.01, 0.62); post(B, 'GALA', '+z', 20.6, 1.36, z0 + 0.012, 0.62); graf(B, 'MOTH', '+z', 23.6, 1.3, z0 + 0.01, 1.6);
  for (let i = 0; i < 46; i++) PR.paper(B, rng, rng.f(16.6, 26), 0, rng.f(12.2, 19.2), 0.21); for (let i = 0; i < 8; i++) PR.paper(B, rng, 20.6 + rng.f(-0.8, 0.5), 0.795, 16.4 + rng.f(-0.35, 0.35), 0.2); stn(B, 'runs2', '-z', 24.6, 0.6, z1, 1.6, 2.8, C.office.north); floorStain(B, C.office.floor, 23.4, 15.4, 3);
  M('lamp_pendant', 17.4, 15.4, 0.5, { y: H - 1.36, collide: false });
}

const bend = (pts, r) => { const o = [V3(...pts[0])]; for (let i = 1; i < pts.length - 1; i++) { const a = V3(...pts[i - 1]), b = V3(...pts[i]), c = V3(...pts[i + 1]), p = b.clone().add(a.clone().sub(b).normalize().multiplyScalar(r)), q = b.clone().add(c.clone().sub(b).normalize().multiplyScalar(r)); for (let k = 0; k <= 6; k++) { const t = k / 6, s = 1 - t; o.push(p.clone().multiplyScalar(s * s).addScaledVector(b, 2 * s * t).addScaledVector(q, t * t)); } } o.push(V3(...pts[pts.length - 1])); return o; };
function fullDoor(B, w, h) { // two-panel door with a wired glass light
  const m = 'door_green'; B.box(m, w / 2, h * 0.21, 0, w, h * 0.42, 0.024, P); for (const x of [0.06, w - 0.06]) B.box(m, x, h / 2, 0, 0.12, h, 0.045, P); for (const [y, t] of [[0.11, 0.22], [h * 0.44, 0.16], [h - 0.07, 0.14]]) B.box(m, w / 2, y, 0, w - 0.24, t, 0.043, P); B.box(m, w / 2, h * 0.7, 0, 0.05, h * 0.42, 0.04, P);
  B.box('chrome_rust', w - 0.08, 1.05, 0, 0.05, 0.2, 0.06, P); B.tube('chrome_rust', [V3(w - 0.08, 1.08, 0.03), V3(w - 0.08, 1.08, 0.08), V3(w - 0.2, 1.08, 0.08)], 0.01, 6); B.colBox(w / 2, h / 2, 0, w, h, 0.05);
  for (const x of [0.12, w / 2 + 0.025]) B.quad('glass', V3(x, h * 0.48, 0), V3(w / 2 - 0.145, 0, 0), V3(0, h * 0.4, 0), { ...P, uvWorld: false, color: [0.8, 0.86, 0.8, 0.7] });
}
function basin(B, x, y, z, axis = 'z') { // earthenware washbasin on the north wall
  if (axis === 'x') B.pushTRS(15.9, y, 15.4, -Math.PI / 2); else B.pushTRS(x, y, z, Math.PI);
  const s = new THREE.Shape(); s.moveTo(-0.29, 0); s.lineTo(0.29, 0); s.lineTo(0.29, 0.28); s.quadraticCurveTo(0.27, 0.43, 0, 0.44); s.quadraticCurveTo(-0.27, 0.43, -0.29, 0.28); const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 14 }); g.rotateX(Math.PI / 2); B.geo('ceramic', g, P);
  const bowl = new THREE.SphereGeometry(0.21, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); bowl.scale(1.1, 0.75, 0.9); bowl.translate(0, -0.02, 0.23); B.geo('ceramic', bowl, P); B.box('ceramic', 0, 0.09, 0.025, 0.58, 0.18, 0.045, P); const well = new THREE.CircleGeometry(0.17, 24); well.rotateX(-Math.PI / 2); well.scale(1.15, 1, 0.9); well.translate(0, 0.014, 0.24); B.geo('dark', well, P);
  for (const q of [-0.12, 0.12]) B.tube('chrome_rust', [V3(q, 0.1, 0.05), V3(q, 0.13, 0.1), V3(q, 0.11, 0.14)], 0.012, 8); B.tube('chrome_rust', [V3(0, -0.15, 0.23), V3(0, -0.4, 0.23), V3(0, -0.44, 0.1), V3(0, -0.44, 0)], 0.02, 8); B.pop();
}
function floorStain(B, host, x, z, s) { B.decal('grime_decal', host, V3(x - s / 2, 0, z + s / 2), V3(s, 0, 0), V3(0, 0, -s), stainUV('damp'), { offset: 0.003 }); }

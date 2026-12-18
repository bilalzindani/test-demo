// Service rooms behind the north wall of the hall:
// filtration plant -> showers -> changing rooms -> infirmary -> office.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from './builder.js';
import { wall, openingOutline, threshold } from './arch.js';
import { NROOMS, HALL } from './layout.js';
import { signUV, grafUV } from './atlas.js';
import * as PR from './props.js';
import { rubblePile } from './hall.js';

const P = { lm: false, collide: false };

// reveal strip around an opening of a wall plane (o,u) with thickness T (behind the face)
function reveal(B, mat, o, u, op, T, density = 1) {
  const v = V3(0, 1, 0), n = new THREE.Vector3().crossVectors(u, v).normalize();
  const toW = (s, y) => o.clone().addScaledVector(u, s).addScaledVector(v, y);
  const ol = openingOutline(op);
  const pts = op.y0 <= 1e-3 ? [[op.s1, 0], ...ol.slice(2), [op.s0, 0]] : ol.concat([ol[0]]);
  B.strip(mat, pts.map(([s, y]) => toW(s, y)), n.clone().multiplyScalar(-T), { flat: true, density });
  if (op.y0 <= 1e-3) threshold(B, 'concrete', toW(op.s0, 0.004), u.clone().multiplyScalar(op.s1 - op.s0), n.clone().multiplyScalar(-T));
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

function windowIn(B, rng, o, u, op, T, broken = 0.4) {
  // simple steel frame with 2x3 panes in the middle of the wall thickness
  const n = new THREE.Vector3().crossVectors(u, V3(0, 1, 0)).normalize();
  const c = o.clone().addScaledVector(u, (op.s0 + op.s1) / 2).addScaledVector(n, -T / 2);
  const w = op.s1 - op.s0, h = op.y1 - op.y0;
  const ry = Math.atan2(-u.z, u.x);
  B.pushTRS(c.x, op.y0, c.z, ry);
  for (const xx of [-w / 2, 0, w / 2]) B.box('iron', xx, h / 2, 0, 0.05, h, 0.05, P);
  for (const yy of [0, h / 3, 2 * h / 3, h]) B.box('iron', 0, yy, 0, w, 0.05, 0.05, P);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
    if (rng.chance(broken)) continue;
    const x0 = -w / 2 + i * w / 2, y0 = j * h / 3;
    const g = rng.f(0.5, 1);
    B.quad('glass', V3(x0 + 0.025, y0 + 0.025, 0), V3(w / 2 - 0.05, 0, 0), V3(0, h / 3 - 0.05, 0), { lm: false, collide: false, uvWorld: false, color: [0.85 * g, 0.9 * g, 0.82 * g, rng.f(0.5, 0.95)] });
  }
  B.pop();
}

export function buildRooms(B, rng, charts) {
  const R = NROOMS, z0 = R.z0, z1 = R.z1, H = R.H, T = R.T, E = R.ext;
  const rooms = R.rooms;
  const specs = {
    filtration: { wallMat: 'concrete', bandMat: 'concrete_dk', band: 1.2, floor: 'conc_floor', ceil: 'concrete_dk' },
    douches: { wallMat: 'plaster', bandMat: 'tile_white', band: 2.1, floor: 'tile_floor', ceil: 'plaster_dark' },
    vestiaires: { wallMat: 'plaster_blue', bandMat: 'tile_white', band: 1.5, floor: 'tile_mosaic', ceil: 'plaster' },
    infirmerie: { wallMat: 'plaster_blue', bandMat: 'tile_blue', band: 1.7, floor: 'tile_white', ceil: 'plaster' },
    bureau: { wallMat: 'plaster_peel', bandMat: 'wood_peel', band: 0.9, floor: 'planks', ceil: 'plaster' },
  };
  // openings between rooms (in partition at x = boundary), and roof holes
  const partDoors = { '-14': { z: 16.8, w: 1.2, h: 2.2 }, '-4': { z: 17.5, w: 1.2, h: 2.2 }, '16': { z: 15.2, w: 1.2, h: 2.3 } };
  const holes = { filtration: [[-21.2, 14.6, 1.3, 1.3]], douches: [[-9.4, 13.9, 2.2, 1.6]], vestiaires: [], infirmerie: [], bureau: [[22.5, 17.6, 1.0, 0.8]] };
  const winX = { filtration: [-23.5, -17.5], douches: [-12, -9, -6], vestiaires: [-1.5, 3.5], infirmerie: [8.5, 13.5], bureau: [19.5] };
  const hallDoors = { filtration: -20, douches: -10, vestiaires: 0, infirmerie: 10, bureau: 17.2 };
  B.charts_rooms = {};
  rooms.forEach((rm, i) => {
    const S = Object.assign({ H }, specs[rm.id]);
    const ix0 = rm.x0 + (i === 0 ? 0 : T / 2), ix1 = rm.x1 - (i === rooms.length - 1 ? 0 : T / 2);
    const rc = (B.charts_rooms[rm.id] = {});
    B.floorY = 0;
    // floor + ceiling
    rc.floor = B.polygon(S.floor, { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[ix0, -z1], [ix1, -z1], [ix1, -z0], [ix0, -z0]], []);
    const hl = holes[rm.id].map(([x, z, w, d]) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]]);
    rc.ceil = B.polygon(S.ceil, { o: V3(0, H, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, [[ix0, z0], [ix1, z0], [ix1, z1], [ix0, z1]], hl, { collide: false });
    for (const h of hl) {
      // hole reveal through roof slab + broken edge rubble below
      for (let k = 0; k < 4; k++) {
        const a = h[k], b = h[(k + 1) % 4];
        B.quad('concrete_dk', V3(a[0], H, a[1]), V3(b[0] - a[0], 0, b[1] - a[1]), V3(0, 0.3, 0), { density: 0.5, collide: false });
      }
      const cx = (h[0][0] + h[2][0]) / 2, cz = (h[0][1] + h[2][1]) / 2;
      rubblePile(B, rng, cx + rng.f(-0.3, 0.3), 0, cz + rng.f(-0.3, 0.3), 0.9, 0.35);
      for (let k = 0; k < 4; k++) B.tube('rust', [V3(cx + rng.f(-0.6, 0.6), H, cz + rng.f(-0.5, 0.5)), V3(cx + rng.f(-0.8, 0.8), H - rng.f(0.3, 1.2), cz + rng.f(-0.6, 0.6))], 0.006, 3);
    }
    // south face (hall side) at z0 facing +z, s = x
    const hd = hallDoors[rm.id];
    const sOps = hd != null ? [{ s0: hd - 0.8, s1: hd + 0.8, y0: 0, y1: 2.5 }] : [];
    rc.south = face(B, S, V3(0, 0, z0), V3(1, 0, 0), ix0, ix1, sOps);
    // north exterior face at z1 facing -z, s = -x
    const nOps = winX[rm.id].map(x => ({ s0: -x - 0.65, s1: -x + 0.65, y0: 2.3, y1: 3.25 }));
    rc.north = face(B, S, V3(0, 0, z1), V3(-1, 0, 0), -ix1, -ix0, nOps);
    for (const op of nOps) { reveal(B, 'concrete', V3(0, 0, z1), V3(-1, 0, 0), op, E, 0.6); windowIn(B, rng, V3(0, 0, z1), V3(-1, 0, 0), op, E, rm.id === 'douches' ? 0.6 : 0.4); }
    // west face at ix0 facing +x, s = -z ; east face at ix1 facing -x, s = z
    const pw = partDoors[String(rm.x0)], pe = partDoors[String(rm.x1)];
    const wOps = pw ? [{ s0: -pw.z - pw.w / 2, s1: -pw.z + pw.w / 2, y0: 0, y1: pw.h }] : [];
    const eOps = pe ? [{ s0: pe.z - pe.w / 2, s1: pe.z + pe.w / 2, y0: 0, y1: pe.h }] : [];
    if (rm.id === 'filtration') wOps.push({ s0: -16.6, s1: -15.4, y0: 2.2, y1: 3.1 });
    if (rm.id === 'bureau') { eOps.push({ s0: 13.2, s1: 14.6, y0: 1.0, y1: 2.9 }, { s0: 16.6, s1: 18.0, y0: 1.0, y1: 2.9 }); }
    rc.west = face(B, S, V3(ix0, 0, 0), V3(0, 0, -1), -z1, -z0, wOps);
    rc.east = face(B, S, V3(ix1, 0, 0), V3(0, 0, 1), z0, z1, eOps);
    if (pe) reveal(B, 'plaster_dmg', V3(ix1, 0, 0), V3(0, 0, 1), eOps[0], T, 1);
    if (rm.id === 'filtration') { const op = wOps[wOps.length - 1]; reveal(B, 'concrete', V3(ix0, 0, 0), V3(0, 0, -1), op, E, 0.6); windowIn(B, rng, V3(ix0, 0, 0), V3(0, 0, -1), op, E, 0.5); }
    if (rm.id === 'bureau') for (const op of eOps.slice(pe ? 1 : 0)) { reveal(B, 'plaster_dmg', V3(ix1, 0, 0), V3(0, 0, 1), op, E, 1); windowIn(B, rng, V3(ix1, 0, 0), V3(0, 0, 1), op, E, 0.5); }
    // door reveal from hall: the hall wall reveal covers z 11..11.6 already
  });
  // exterior shell: roof slab top, north facade, west + east end facades
  B.floorY = 0;
  const xa = rooms[0].x0 - E, xb = rooms[rooms.length - 1].x1 + E;
  const rh = [].concat(...Object.values(holes).map(l => l.map(([x, z, w, d]) => [[x - w / 2, -(z - d / 2)], [x - w / 2, -(z + d / 2)], [x + w / 2, -(z + d / 2)], [x + w / 2, -(z - d / 2)]])));
  B.polygon('roof_ext', { o: V3(0, H + 0.3, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[xa, -(z1 + E)], [xb, -(z1 + E)], [xb, -(HALL.z1 + HALL.T)], [xa, -(HALL.z1 + HALL.T)]], rh.map(h => h.slice().reverse()), { density: 0.25, collide: false });
  const allWins = [].concat(...rooms.map(rm => winX[rm.id].map(x => ({ s0: x - 0.65, s1: x + 0.65, y0: 2.3, y1: 3.25 }))));
  wall(B, 'facade', V3(0, 0, z1 + E), V3(1, 0, 0), xa, xb, 0, H + 0.6, allWins, { density: 0.3 });
  B.box('concrete', (xa + xb) / 2, H + 0.6, z1 + E - 0.15, xb - xa + 0.1, 0.12, 0.45, { density: 0.3, lm: false });
  wall(B, 'facade', V3(xa, 0, 0), V3(0, 0, 1), HALL.z1 + HALL.T, z1 + E, 0, H + 0.6, [{ s0: 15.4, s1: 16.6, y0: 2.2, y1: 3.1 }], { density: 0.3 });
  wall(B, 'facade', V3(xb, 0, 0), V3(0, 0, -1), -(z1 + E), -(HALL.z1 + HALL.T), 0, H + 0.6, [{ s0: -14.6, s1: -13.2, y0: 1.0, y1: 2.9 }, { s0: -18.0, s1: -16.6, y0: 1.0, y1: 2.9 }], { density: 0.3 });
  // hall north wall exterior above the rooms roof
  wall(B, 'facade', V3(0, 0, HALL.z1 + HALL.T), V3(1, 0, 0), HALL.x0 - HALL.T, HALL.x1 + HALL.T, H + 0.3, HALL.H + 0.6, [], { density: 0.2, collide: false });

  furnish(B, rng);
}

function furnish(B, rng) {
  const H = NROOMS.H, z0 = NROOMS.z0, z1 = NROOMS.z1;
  // ---------------- filtration
  for (const [x, i] of [[-24.2, 0], [-21.3, 1], [-18.4, 2]]) PR.sandFilter(B, rng, x, 0, 18.2, 0.85, 2.1);
  PR.pipeRun(B, [V3(-25.6, 2.95, 17.0), V3(-15.0, 2.95, 17.0), V3(-15.0, 2.95, 13.0), V3(-15.0, 0.6, 13.0)], 0.09);
  PR.pipeRun(B, [V3(-25.6, 3.25, 12.2), V3(-14.6, 3.25, 12.2)], 0.12, 'rust');
  for (const x of [-24.2, -21.3, -18.4]) { PR.pipeRun(B, [V3(x, 2.75, 18.2), V3(x, 2.95, 17.0)], 0.07, 'green_metal', false); PR.valveWheel(B, x + 0.3, 1.4, 17.35, 0); B.tube('green_metal', [V3(x, 0.7, 17.35), V3(x, 0.7, 17.0), V3(x + 1.2, 0.7, 17.0)], 0.06, 8); }
  PR.pump(B, rng, -23.0, 0, 13.4, 0); PR.pump(B, rng, -18.6, 0, 13.4, 0);
  PR.pipeRun(B, [V3(-22.3, 0.6, 13.4), V3(-22.3, 0.6, 12.4), V3(-22.3, 3.25, 12.4)], 0.08, 'green_metal', false);
  PR.pipeRun(B, [V3(-17.9, 0.6, 13.4), V3(-17.9, 0.6, 12.4), V3(-17.9, 3.25, 12.4)], 0.08, 'green_metal', false);
  PR.valveWheel(B, -22.3, 1.6, 12.25, 0, 0.2); PR.valveWheel(B, -17.9, 1.6, 12.25, 0, 0.2);
  PR.gauge(B, -16.0, 1.7, 12.0, 0); PR.gauge(B, -16.4, 1.7, 12.0, 0);
  // electrical cabinet
  B.box('steel', -25.7, 1.2, 15.5, 0.5, 2.0, 1.4, P); B.pushTRS(-25.7, 0, 15.5, 0); B.colBox(0, 1.1, 0, 0.5, 2.2, 1.4); B.pop();
  B.decal('signs', null, V3(-25.44, 1.8, 15.0), V3(0, 0, 1.0), V3(0, 0.25, 0), signUV('DANGER'), { probe: true, offset: 0.002 });
  PR.desk(B, rng, -15.4, 0, 18.6, -Math.PI / 2);
  PR.bucket(B, rng, -16.2, 0, 15.2, 'steel'); PR.barrel(B, rng, -25.3, 0, 19.0, 0.3, { mat: 'painted_metal' });
  B.decal('signs', null, V3(-14.12, 2.35, 17.4), V3(0, 0, -1.2), V3(0, 0.3, 0), signUV('DOUCHES'), { probe: true });
  for (let i = 0; i < 12; i++) PR.paper(B, rng, rng.f(-25, -15), 0, rng.f(12.5, 19), 0.2);
  // ---------------- douches: stalls + heads along the north wall, partition walls
  for (let k = 0; k < 6; k++) {
    const x = -13.0 + k * 1.5;
    PR.showerHead(B, x + 0.5, 2.1, 19.45, Math.PI);
    if (k > 0) { B.box('tile_white', x - 0.25, 0.95, 18.65, 0.1, 1.9, 1.6, { lm: false }); }
  }
  for (let k = 0; k < 4; k++) PR.showerHead(B, -13.85, 2.1, 12.8 + k * 1.2, Math.PI / 2);
  B.box('steel', -9, 0.02, 16.0, 0.3, 0.02, 0.3, P); // drain
  B.decal('graffiti', null, V3(-13.2, 1.0, 11.65), V3(1.6, 0, 0), V3(0, 0.8, 0), grafUV('tag3'), { probe: true });
  B.decal('graffiti', null, V3(-6, 1.2, 19.55), V3(-2.4, 0, 0), V3(0, 1.2, 0), grafUV('eye2'), { probe: true });
  // ---------------- vestiaires: locker banks + benches + a squatter corner
  PR.lockers(B, rng, -1.0, 0, 19.3, Math.PI, 8);
  PR.lockers(B, rng, 3.8, 0, 19.3, Math.PI, 5);
  PR.lockers(B, rng, 1.0, 0, 15.6, 0, 6);
  PR.lockers(B, rng, 1.0, 0, 15.05, Math.PI, 6);
  PR.bench(B, rng, 1.0, 0, 17.4, 0, 3.0); PR.bench(B, rng, 1.0, 0, 13.4, 0, 3.0);
  B.tube('steel', [V3(-3.85, 1.75, 12.2), V3(-3.85, 1.75, 19.2)], 0.015, 4);
  for (let k = 0; k < 14; k++) B.tube('steel', [V3(-3.85, 1.75, 12.4 + k * 0.5), V3(-3.75, 1.7, 12.4 + k * 0.5), V3(-3.72, 1.78, 12.4 + k * 0.5)], 0.008, 3);
  PR.drape(B, rng, -3.7, 1.0, 14.4, Math.PI / 2, 0.5, 1.2, 'fabric_red', (x, z) => -Math.abs(z) * 0.2, 6, 0.02);
  PR.mattress(B, rng, 4.6, 0, 13.2, 0.1, 0.9, 1.9, 0.14);
  PR.drape(B, rng, 4.6, 0.15, 13.3, 0.2, 1.0, 1.4, 'fabric_blue', (x, z) => 0.05 * Math.cos(x * 3), 12, 0.03);
  PR.candle(B, rng, 5.5, 0, 12.2); PR.bottle(B, rng, 5.3, 0, 12.0); PR.can(B, rng, 3.8, 0, 12.1);
  B.decal('graffiti', null, V3(-3.9, 1.6, 12.6), V3(0, 0, 2.4), V3(0, 1.2, 0), grafUV('NOX'), { probe: true });
  for (let i = 0; i < 10; i++) PR.paper(B, rng, rng.f(-3.5, 5.5), 0, rng.f(12, 19), 0.2);
  // ---------------- infirmerie
  PR.hospitalBed(B, rng, 7.4, 0, 17.4, 0); PR.hospitalBed(B, rng, 9.6, 0, 17.4, 0.15);
  PR.curtainScreen(B, rng, 8.5, 0, 15.6, 0.05, 2.0);
  PR.hospitalBed(B, rng, 13.2, 0, 18.2, Math.PI / 2 + 0.2);
  PR.hospitalBed(B, rng, 12.5, 0, 13.5, 0.06);
  B.box('enamel_white', 15.55, 0.9, 13.0, 0.5, 1.8, 1.0, P); B.pushTRS(15.55, 0, 13.0, 0); B.colBox(0, 0.9, 0, 0.5, 1.8, 1.0); B.pop();
  B.decal('signs', null, V3(15.86, 2.1, 13.95), V3(0, -1.2, 0), V3(0, 0, 0.3), signUV('EYECHART'), { probe: true });
  // reception: ACCUEIL over the door to the pool hall, the BASSIN plate hanging beyond it
  B.decal('signs', null, V3(9.2, 2.58, 11.62), V3(1.6, 0, 0), V3(0, 0.4, 0), signUV('ACCUEIL'), { probe: true });
  B.box('enamel_white', 10.0, 3.3, 7.0, 1.5, 0.38, 0.025, P);
  B.decal('signs', null, V3(9.3, 3.13, 7.016), V3(1.4, 0, 0), V3(0, 0.34, 0), signUV('BASSIN'), { probe: true });
  for (const cx of [9.4, 10.6]) B.tube('steel', [V3(cx, 3.48, 7.0), V3(cx, 3.66, 7.0)], 0.006, 4, { collide: false });
  // north windows boarded from inside: light leaks through the gaps only
  for (const wx of [8.5, 13.5]) for (let i = 0; i < 4; i++) {
    if (i !== (wx === 13.5 ? 1 : 3)) continue;
    B.pushTRS(wx + rng.f(-0.05, 0.05), 2.42 + i * 0.25, 19.5, 0, 0, rng.f(-0.06, 0.06));
    B.box('planks', 0, 0, 0, 1.6, 0.17, 0.025, { lm: false, collide: false, density: 1 / 1.6 });
    B.pop();
  }
  PR.desk(B, rng, 7.7, 0, 12.6, Math.PI);
  for (let i = 0; i < 8; i++) PR.paper(B, rng, rng.f(6.5, 15.5), 0, rng.f(12, 19), 0.2);
  PR.bucket(B, rng, 6.8, 0, 13.8, 'enamel_white');
  // lab coat hanging
  PR.drape(B, rng, 6.25, 1.3, 13.6, Math.PI / 2, 0.55, 1.0, 'enamel_white', (x, z) => -Math.abs(z) * 0.1, 6, 0.02);
  // ---------------- bureau
  PR.desk(B, rng, 21.0, 0, 15.6, 0.1);
  PR.chair(B, rng, 21.2, 0, 14.8, Math.PI + 0.4);
  PR.filingCabinet(B, rng, 25.9, 0, 12.3, -Math.PI / 2); PR.filingCabinet(B, rng, 25.9, 0, 12.9, -Math.PI / 2 + 0.05);
  PR.filingCabinet(B, rng, 18.0, 0, 19.2, Math.PI);
  PR.corkboard(B, rng, null, 21.5, 1.65, 19.57, Math.PI);
  B.decal('signs', null, V3(16.4, 2.62, 11.65), V3(1.6, 0, 0), V3(0, 0.4, 0), signUV('BASSIN'), { probe: true });
  B.decal('signs', null, V3(16.12, 2.45, 15.8), V3(0, 0, -1.2), V3(0, 0.3, 0), signUV('INFIRMERIE'), { probe: true });
  for (let i = 0; i < 30; i++) PR.paper(B, rng, rng.f(16.5, 26.2), 0, rng.f(12, 19.4), 0.22);
  PR.chair(B, rng, 24.5, 0, 17.8, 2.0, Math.PI / 2);
}

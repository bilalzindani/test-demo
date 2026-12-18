// The main pool hall of the Piscine des Ormes.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from './builder.js';
import { wall, stair } from './arch.js';
import { HALL, BAY, BAYS, POOL, POOL_PROFILE, poolFloorY, COLON_Z, GALLERY, CABIN_Z, VAULT, vaultPoint, WIN } from './layout.js';
import { signUV } from './atlas.js';

const NOLM = { lm: false, collide: false };

export function buildHall(B, rng) {
  const charts = {};
  B.floorY = 0;
  southWall(B, rng, charts);
  northWall(B, rng, charts);
  endWalls(B, rng, charts);
  deckAndPool(B, rng, charts);
  colonnadeAndGallery(B, rng, charts);
  roof(B, rng, charts);
  divingTower(B, rng);
  lifeguardChair(B, rng, -6.5, -9.3);
  bunting(B, rng);
  pendantLamps(B, rng);
  return charts;
}

// ------------------------------------------------------------------ walls
function southWall(B, rng, charts) {
  const { x0, x1, z0, H, T } = HALL;
  const o = V3(0, 0, z0), u = V3(1, 0, 0);
  const wins = [];
  for (let i = 0; i < BAYS; i++) {
    const xc = x0 + BAY * (i + 0.5);
    wins.push({ s0: xc - WIN.w / 2, s1: xc + WIN.w / 2, y0: WIN.sill, y1: WIN.spring + WIN.w / 2, arch: true, spring: WIN.spring, xc });
  }
  // a couple of collapsed wall breaches below windows (light leaks)
  const breach = [3, 8];
  B.floorY = 0;
  // lower tiled band, split around breaches
  let s = x0;
  for (const bi of breach) {
    const xc = wins[bi].xc;
    B.quad('tile_wall', V3(s, 0, z0), V3(xc - 0.9 - s, 0, 0), V3(0, 1.2, 0));
    s = xc + 0.9;
  }
  B.quad('tile_wall', V3(s, 0, z0), V3(x1 - s, 0, 0), V3(0, 1.2, 0));
  // breach openings merge into window: irregular hole from 0.25 to sill
  charts.south = wall(B, 'plaster', o, u, x0, x1, 1.2, H, wins, { thick: T, back: 'facade', reveal: 'plaster_dmg' });
  for (const bi of breach) {
    const xc = wins[bi].xc;
    // ragged breach in the tile band: brick rubble edges
    B.quad('brick', V3(xc - 0.9, 0.25, z0), V3(0, 0, -T), V3(0, 0.95, 0));
    B.quad('brick', V3(xc + 0.9, 0.25, z0 - T), V3(0, 0, T), V3(0, 0.95, 0));
    B.quad('facade', V3(xc + 0.9, 0, z0 - T), V3(-1.8, 0, 0), V3(0, 0.25, 0), { density: 0.3 });
    B.quad('rubble', V3(xc - 0.9, 0.25, z0), V3(1.8, 0, 0), V3(0, 0, -T));
    B.quad('brick', V3(xc - 0.9, 0, z0), V3(1.8, 0, 0), V3(0, 0.25, 0));
    B.quad('brick', V3(xc + 0.9, 1.2, z0), V3(-1.8, 0, 0), V3(0, 0, -T));
    rubblePile(B, rng, xc + rng.f(-0.4, 0.4), 0, z0 + 0.6, 1.4, 0.45);
    rubblePile(B, rng, xc, 0, z0 - T - 0.6, 1.2, 0.4);
  }
  // facade below band (outer face of the tile band), split around breaches
  let e = x1;
  for (const bi of [...breach].reverse()) {
    const xc = wins[bi].xc;
    B.quad('facade', V3(e, 0, z0 - T), V3(xc + 0.9 - e, 0, 0), V3(0, 1.2, 0), { density: 0.3 });
    e = xc - 0.9;
  }
  B.quad('facade', V3(e, 0, z0 - T), V3(x0 - e, 0, 0), V3(0, 1.2, 0), { density: 0.3 });
  // pilasters + cornice
  for (let k = 1; k < BAYS; k++) {
    const x = x0 + BAY * k;
    B.box('plaster', x, H / 2, z0 + 0.14, 0.72, H, 0.28, { skip: 'nz' });
    B.box('tile_wall', x, 0.6, z0 + 0.17, 0.8, 1.2, 0.34, { skip: 'nz,ny' });
  }
  B.box('plaster', 0, H - 0.25, z0 + 0.22, x1 - x0, 0.5, 0.44, { skip: 'nz' });
  B.box('plaster', 0, H + 0.3, z0 - T / 2, x1 - x0, 0.6, T, { skip: 'ny', density: 0.4 });
  // window frames + glass
  for (const w of wins) windowFrame(B, rng, w.xc, z0 - T * 0.45);
  // sills: slanted ledge
  for (const w of wins) B.box('concrete', w.xc, WIN.sill - 0.04, z0 + 0.05, WIN.w + 0.2, 0.08, 0.3, { skip: 'ny' });
}

function windowFrame(B, rng, xc, zm) {
  const w = WIN.w, y0 = WIN.sill, ys = WIN.spring, r = w / 2;
  const nV = 6, nH = 7, bar = 0.045, d = 0.07;
  const xs = [...Array(nV + 1)].map((_, i) => xc - r + 0.04 + i * (w - 0.08) / nV);
  const ys_ = [...Array(nH + 1)].map((_, j) => y0 + 0.04 + j * (ys - y0 - 0.04) / nH);
  for (let i = 0; i <= nV; i++) B.box('iron', xs[i], (y0 + ys) / 2, zm, i === 0 || i === nV ? 0.08 : bar, ys - y0, d, NOLM);
  for (let j = 0; j <= nH; j++) B.box('iron', xc, ys_[j], zm, w - 0.06, j === 0 ? 0.08 : bar, d, NOLM);
  // fan light
  const arc = (rad, a0 = 0, a1 = Math.PI, n = 18) => [...Array(n + 1)].map((_, i) => { const a = a0 + (a1 - a0) * i / n; return V3(xc + Math.cos(a) * rad, ys + Math.sin(a) * rad, zm); });
  B.tube('iron', arc(r - 0.05), 0.045, 4);
  B.tube('iron', arc(r * 0.36, 0, Math.PI, 10), 0.03, 4);
  B.tube('iron', arc(r * 0.68, 0, Math.PI, 14), 0.025, 4);
  const nR = 7;
  for (let k = 1; k < nR; k++) {
    const a = (k / nR) * Math.PI;
    B.tube('iron', [V3(xc + Math.cos(a) * r * 0.36, ys + Math.sin(a) * r * 0.36, zm), V3(xc + Math.cos(a) * (r - 0.05), ys + Math.sin(a) * (r - 0.05), zm)], 0.022, 4);
  }
  // glass panes
  const gz = zm - 0.005;
  for (let i = 0; i < nV; i++) for (let j = 0; j < nH; j++) {
    const xa = xs[i], xb = xs[i + 1], ya = ys_[j], yb = ys_[j + 1];
    const q = rng.next();
    if (q < 0.42) continue; // missing pane
    if (q < 0.62) { // shard
      const cx = rng.chance(0.5) ? xa : xb, cy = rng.chance(0.6) ? ya : yb;
      const ex = cx === xa ? xa + (xb - xa) * rng.f(0.4, 1) : xb - (xb - xa) * rng.f(0.4, 1);
      const ey = cy === ya ? ya + (yb - ya) * rng.f(0.4, 1) : yb - (yb - ya) * rng.f(0.4, 1);
      glassTri(B, V3(cx, cy, gz), V3(ex, cy, gz), V3(cx, ey, gz), rng);
      continue;
    }
    B.quad('glass', V3(xa, ya, gz), V3(xb - xa, 0, 0), V3(0, yb - ya, 0), { lm: false, collide: false, uvWorld: false, color: glassTint(rng) });
  }
  // fan light glass sectors
  for (let k = 0; k < nR; k++) {
    if (rng.chance(0.45)) continue;
    const a0 = (k / nR) * Math.PI, a1 = ((k + 1) / nR) * Math.PI;
    const p = (a, rr) => V3(xc + Math.cos(a) * rr, ys + Math.sin(a) * rr, gz);
    const pos = [], nrm = [], idx = [];
    const ring = [[r * 0.36, a0], [r * 0.36, a1], [r - 0.05, a1], [r - 0.05, a0]];
    for (const [rr, a] of ring) { const q = p(a, rr); pos.push(q.x, q.y, q.z); nrm.push(0, 0, 1); }
    idx.push(0, 3, 2, 0, 2, 1);
    B.mesh('glass', pos, nrm, null, idx, { lm: false, collide: false, color: glassTint(rng) });
  }
}
function glassTint(rng) { const g = rng.f(0.5, 1.0); return [0.85 * g, 0.9 * g, 0.82 * g, rng.f(0.3, 0.9)]; }
function glassTri(B, a, b, c, rng) {
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  if (n.z < 0) { const t = b; b = c; c = t; }
  B.mesh('glass', [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], [0, 0, 1, 0, 0, 1, 0, 0, 1], null, [0, 1, 2], { lm: false, collide: false, color: glassTint(rng) });
}

function northWall(B, rng, charts) {
  const { x0, x1, z1, H, T } = HALL;
  const o = V3(0, 0, z1), u = V3(-1, 0, 0); // s = -x
  const doorsX = [-20, -10, 0, 10, 17.2];
  const doors = doorsX.map(x => ({ s0: -x - 0.8, s1: -x + 0.8, y0: 0, y1: 2.5 }));
  B.floorY = 0;
  // lower tile band between doors
  let prev = x1;
  for (const x of [...doorsX].sort((a, b) => b - a)) {
    B.quad('tile_wall', V3(prev, 0, z1), V3(-(prev - (x + 0.8)), 0, 0), V3(0, 1.5, 0));
    prev = x - 0.8;
  }
  B.quad('tile_wall', V3(prev, 0, z1), V3(-(prev - x0), 0, 0), V3(0, 1.5, 0));
  // upper wall with door notches above 1.5
  const notch = doorsX.map(x => ({ s0: -x - 0.8, s1: -x + 0.8, y0: 1.5, y1: 2.5 }));
  charts.northLow = wall(B, 'plaster', o, u, -x1, -x0, 1.5, GALLERY.y - GALLERY.t, notch.map(n => Object.assign({}, n, { y0: 1.5 - 1e-3 })), {});
  // door reveals through thickness
  for (const x of doorsX) {
    B.quad('plaster_dmg', V3(x - 0.8, 0, z1), V3(0, 0, T), V3(0, 2.5, 0));
    B.quad('plaster_dmg', V3(x + 0.8, 0, z1 + T), V3(0, 0, -T), V3(0, 2.5, 0));
    B.quad('plaster_dmg', V3(x - 0.8, 2.5, z1 + T), V3(1.6, 0, 0), V3(0, 0, -T));
    B.box('wood_peel', x, 2.58, z1 - 0.03, 1.9, 0.16, 0.06, { lm: false });
  }
  // gallery level wall
  B.floorY = GALLERY.y;
  B.quad('tile_wall', V3(x1, GALLERY.y, z1), V3(x0 - x1, 0, 0), V3(0, 1.3, 0));
  charts.northHigh = wall(B, 'plaster', o, u, -x1, -x0, GALLERY.y + 1.3, H, [], {});
  B.floorY = 0;
  // cornice
  B.box('plaster', 0, H - 0.25, z1 - 0.22, x1 - x0, 0.5, 0.44, { skip: 'pz' });
  // pilasters at gallery level
  for (let k = 1; k < BAYS; k++) {
    const x = x0 + BAY * k;
    B.floorY = GALLERY.y;
    B.box('plaster', x, (GALLERY.y + H) / 2, z1 - 0.12, 0.6, H - GALLERY.y, 0.24, { skip: 'pz' });
  }
  B.floorY = 0;
  // signs over doors
  const names = ['LOCAL TECHNIQUE', 'DOUCHES', 'VESTIAIRES', 'INFIRMERIE', 'ACCUEIL'];
  doorsX.forEach((x, i) => B.decal('signs', charts.northLow, V3(x + 0.9, 2.75, z1 - 0.02), V3(-1.8, 0, 0), V3(0, 0.45, 0), signUV(names[i]), { probe: true, offset: 0.01 }));
}

function endWalls(B, rng, charts) {
  const { x0, x1, z0, z1, H, T } = HALL;
  const topArc = (sign) => {
    // top edge from s1 to s0 following the vault; s = sign*z
    const pts = [];
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const phi = VAULT.phi0 - 2 * VAULT.phi0 * i / N; // z from +half to -half
      const [z, y] = vaultPoint(phi);
      pts.push([sign * z, y]);
    }
    if (sign < 0) pts.reverse();
    return pts;
  };
  // west wall (mural end): s = -z
  const fanW = { s0: -3.6, s1: 3.6, y0: H + 0.25, y1: H + 0.25 + 3.6, arch: true, spring: H + 0.25 };
  B.floorY = 0;
  const wo = V3(x0, 0, 0), wu = V3(0, 0, -1);
  B.quad('tile_wall', V3(x0, 0, z1), V3(0, 0, z0 - z1), V3(0, 1.2, 0));
  charts.west = wall(B, 'plaster', wo, wu, -z1, -z0, 1.2, H, [fanW], { thick: T, back: 'facade', top: topArc(-1) });
  fanWindow(B, rng, x0 - T * 0.5, 'x', H + 0.25, 3.6);
  // mural
  B.decal('mural', charts.west, V3(x0, 3.0, 6.2), V3(0, 0, -12.4), V3(0, 5.6, 0), [0, 0, 1, 1], { offset: 0.012 });
  B.box('tile_teal', x0 + 0.06, 2.92, 0, 0.12, 0.16, 12.8, { skip: 'nx', lm: false });
  B.box('tile_teal', x0 + 0.06, 8.68, 0, 0.12, 0.16, 12.8, { skip: 'nx', lm: false });
  B.box('plaster', x0 + 0.2, H - 0.25, 0, 0.4, 0.5, z1 - z0, { skip: 'nx' });
  // east wall (entrance): s = z
  const eo = V3(x1, 0, 0), eu = V3(0, 0, 1);
  const door = { s0: -2.2, s1: 2.2, y0: 0, y1: 5.0, arch: true, spring: 2.8 };
  const fanE = { s0: -3.6, s1: 3.6, y0: H + 0.25, y1: H + 0.25 + 3.6, arch: true, spring: H + 0.25 };
  B.quad('tile_wall', V3(x1, 0, z0), V3(0, 0, -2.2 - z0), V3(0, 1.2, 0));
  B.quad('tile_wall', V3(x1, 0, 2.2), V3(0, 0, z1 - 2.2), V3(0, 1.2, 0));
  const doorUp = Object.assign({}, door, { y0: 1.2 - 1e-3 });
  charts.east = wall(B, 'plaster', eo, eu, z0, z1, 1.2, H, [doorUp, fanE], { thick: T, top: topArc(1), reveal: 'plaster_dmg' });
  // door reveal lower part (below the band line)
  B.quad('plaster_dmg', V3(x1, 0, -2.2), V3(T, 0, 0), V3(0, 1.2, 0));
  B.quad('plaster_dmg', V3(x1 + T, 0, 2.2), V3(-T, 0, 0), V3(0, 1.2, 0));
  fanWindow(B, rng, x1 + T * 0.5, 'x', H + 0.25, 3.6);
  B.box('plaster', x1 - 0.2, H - 0.25, 0, 0.4, 0.5, z1 - z0, { skip: 'px' });
  // clock above the entrance
  clock(B, x1 - 0.06, 6.6, 0, -1);
  B.decal('signs', charts.east, V3(x1 - 0.02, 5.25, -1.2), V3(0, 0, 2.4), V3(0, 0.6, 0), signUV('BASSIN'), { probe: true, offset: 0.0 });
}

function fanWindow(B, rng, xm, axis, ys, r) {
  const P = (zz, y) => V3(xm, y, zz);
  const arc = (rad, n = 24) => [...Array(n + 1)].map((_, i) => { const a = Math.PI * i / n; return P(Math.cos(a) * rad, ys + Math.sin(a) * rad); });
  B.tube('iron', arc(r - 0.06), 0.06, 4);
  B.tube('iron', arc(r * 0.33, 12), 0.04, 4);
  B.tube('iron', arc(r * 0.66, 18), 0.03, 4);
  B.tube('iron', [P(-r, ys + 0.03), P(r, ys + 0.03)], 0.06, 4);
  for (let k = 1; k < 10; k++) {
    const a = Math.PI * k / 10;
    B.tube('iron', [P(Math.cos(a) * r * 0.33, ys + Math.sin(a) * r * 0.33), P(Math.cos(a) * (r - 0.06), ys + Math.sin(a) * (r - 0.06))], 0.025, 4);
  }
  for (let k = 0; k < 10; k++) for (let ring = 0; ring < 2; ring++) {
    if (rng.chance(0.5)) continue;
    const a0 = Math.PI * k / 10, a1 = Math.PI * (k + 1) / 10, r0 = ring ? r * 0.66 : r * 0.33, r1 = ring ? r - 0.06 : r * 0.66;
    const pts = [[r0, a0], [r0, a1], [r1, a1], [r1, a0]].map(([rr, a]) => P(Math.cos(a) * rr, ys + Math.sin(a) * rr));
    const pos = []; pts.forEach(p => pos.push(p.x, p.y, p.z));
    B.mesh('glass', pos, [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], null, [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2], { lm: false, collide: false, color: glassTint(rng) });
  }
}

function clock(B, x, y, z, facing) {
  B.push(new THREE.Matrix4().makeRotationY(facing > 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(x, y, z));
  // local: facing +z
  const geo = new THREE.CylinderGeometry(0.6, 0.6, 0.12, 32, 1); geo.rotateX(Math.PI / 2);
  B.geo('iron', geo, { lm: false, collide: false });
  const face = new THREE.CircleGeometry(0.52, 32); face.translate(0, 0, 0.065);
  B.geo('white_paint', face, { lm: false, collide: false, uvScale: 0.5 });
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; B.box('black_paint', Math.cos(a) * 0.43, Math.sin(a) * 0.43, 0.07, 0.03, 0.1, 0.01, { lm: false, collide: false }); }
  B.push(new THREE.Matrix4().makeRotationZ(-0.9)); B.box('black_paint', 0, 0.16, 0.08, 0.035, 0.32, 0.01, { lm: false, collide: false }); B.pop();
  B.push(new THREE.Matrix4().makeRotationZ(-2.6)); B.box('black_paint', 0, 0.2, 0.085, 0.025, 0.42, 0.01, { lm: false, collide: false }); B.pop();
  B.pop();
}

// ------------------------------------------------------------------ deck + pool
function deckAndPool(B, rng, charts) {
  const { x0, x1, z0, z1 } = HALL;
  const P = POOL, E = 0.6;
  // deck: y=0 with hole for pool+gutter. frame coords (x, -z)
  B.floorY = 0;
  charts.deck = B.polygon('deck', { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) },
    [[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]].reverse().reverse(),
    [[[P.x0 - E, -(P.z1 + E)], [P.x1 + E, -(P.z1 + E)], [P.x1 + E, -(P.z0 - E)], [P.x0 - E, -(P.z0 - E)]]]);
  // gutter channel: floor at -0.16, walls
  const gy = -0.16, cw = 0.32;
  const ring = (inset) => [[P.x0 - inset, P.z0 - inset], [P.x1 + inset, P.z0 - inset], [P.x1 + inset, P.z1 + inset], [P.x0 - inset, P.z1 + inset]];
  const outer = ring(E), inner = ring(cw);
  B.polygon('concrete_dk', { o: V3(0, gy, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, outer.map(([x, z]) => [x, -z]), [inner.map(([x, z]) => [x, -z])], { density: 0.6 });
  // channel outer wall (deck edge) facing pool, inner wall (coping back) facing out
  for (let i = 0; i < 4; i++) {
    const a = outer[i], b = outer[(i + 1) % 4];
    B.quad('concrete_dk', V3(a[0], gy, a[1]), V3(b[0] - a[0], 0, b[1] - a[1]), V3(0, -gy, 0), { density: 0.6 });
    const c = inner[(i + 1) % 4], d = inner[i];
    B.quad('coping', V3(c[0], gy, c[1]), V3(d[0] - c[0], 0, d[1] - c[1]), V3(0, 0.04 - gy, 0), { density: 0.6 });
  }
  // grates over the channel
  for (let i = 0; i < 4; i++) {
    const a = outer[i], b = outer[(i + 1) % 4], c = inner[(i + 1) % 4], d = inner[i];
    // trapezoid strip between rings
    const pos = [a[0], -0.012, a[1], b[0], -0.012, b[1], c[0], -0.012, c[1], d[0], -0.012, d[1]];
    const uv = [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]];
    B.mesh('grate', pos, [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv, [0, 2, 1, 0, 3, 2], { lm: false, collide: true });
  }
  // coping slabs (top y=0.04)
  const cy = 0.04;
  B.polygon('coping', { o: V3(0, cy, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, inner.map(([x, z]) => [x, -z]), [[[P.x0, -P.z0], [P.x1, -P.z0], [P.x1, -P.z1], [P.x0, -P.z1]]], { density: 1.2 });
  // pool walls
  const band = 0.28, top = -0.0;
  B.floorFn = (p) => poolFloorY(p.x);
  const prof = POOL_PROFILE.map(([x, y]) => [x, y]);
  // south side wall z=P.z0 facing +z: s = x
  const sideTopY = cy;
  {
    const cont = [...prof.map(([x, y]) => [x, y]).reverse(), ...[]];
    // contour CCW in (x,y): bottom from x0 to x1 along profile, then top
    const bottom = [...prof].reverse(); // x ascending
    const c = bottom.concat([[P.x1, cy - band], [P.x0, cy - band]]);
    charts.poolS = B.polygon('tile_pool', { o: V3(0, 0, P.z0), u: V3(1, 0, 0), v: V3(0, 1, 0) }, c, [], {});
    B.quad('tile_teal', V3(P.x0, cy - band, P.z0), V3(P.x1 - P.x0, 0, 0), V3(0, band, 0));
    const c2 = bottom.map(([x, y]) => [-x, y]).reverse().concat([]);
    const cN = [...prof].map(([x, y]) => [-x, y]); // -x ascending
    charts.poolN = B.polygon('tile_pool', { o: V3(0, 0, P.z1), u: V3(-1, 0, 0), v: V3(0, 1, 0) }, cN.concat([[-P.x0, cy - band], [-P.x1, cy - band]]), [], {});
    B.quad('tile_teal', V3(P.x1, cy - band, P.z1), V3(P.x0 - P.x1, 0, 0), V3(0, band, 0));
  }
  // end walls
  B.floorY = POOL_PROFILE[0][1];
  B.floorFn = null;
  charts.poolE = B.quad('tile_pool', V3(P.x1, POOL_PROFILE[0][1], P.z0), V3(0, 0, P.z1 - P.z0), V3(0, cy - band - POOL_PROFILE[0][1], 0));
  B.quad('tile_teal', V3(P.x1, cy - band, P.z0), V3(0, 0, P.z1 - P.z0), V3(0, band, 0));
  B.floorY = P.deep;
  charts.poolW = B.quad('tile_pool', V3(P.x0, P.deep, P.z1), V3(0, 0, P.z0 - P.z1), V3(0, cy - band - P.deep, 0));
  B.quad('tile_teal', V3(P.x0, cy - band, P.z1), V3(0, 0, P.z0 - P.z1), V3(0, band, 0));
  // pool floor: profile strip along -x, extruded +z
  B.floorFn = (p) => poolFloorY(p.x);
  const pts = POOL_PROFILE.map(([x, y]) => V3(x, y, P.z0));
  charts.poolFloor = B.strip('tile_floor', pts, V3(0, 0, P.z1 - P.z0), { segV: 6 });
  B.floorFn = null;
  // shallow-end steps (east wall), 3 steps of 0.25
  B.floorY = POOL_PROFILE[0][1];
  const sw = 4.2, sz = (P.z0 + P.z1) / 2;
  for (let k = 1; k <= 3; k++) {
    const top = -0.25 * k + 0.0, xb = P.x1 - 0.4 * (k - 1), xa = P.x1 - 0.4 * k;
    B.boxMM('tile_pool', xa, POOL_PROFILE[0][1], sz - sw / 2, xb, top, sz + sw / 2, { skip: 'px,ny' });
  }
  // stair handrails
  for (const zz of [sz - sw / 2 - 0.05, sz + sw / 2 + 0.05]) {
    B.tube('chrome_rust', [V3(P.x1 + 0.7, 0.04, zz), V3(P.x1 + 0.7, 0.9, zz), V3(P.x1 + 0.35, 1.0, zz), V3(P.x1 - 0.2, 0.75, zz), V3(P.x1 - 1.0, -0.1, zz), V3(P.x1 - 1.4, -0.35, zz), V3(P.x1 - 1.4, -1.0, zz)], 0.025, 8);
  }
  B.floorY = 0;
  // ladders
  for (const [x, side] of [[-18.5, -1], [-18.5, 1], [-4, -1], [-4, 1], [7.5, 1]]) ladder(B, x, side > 0 ? P.z1 : P.z0, side, poolFloorY(x));
  // depth markers on pool walls near top
  const marks = [[10.5, '1m00'], [-2, '1m20'], [-10, '2m20'], [-18, '2m60']];
  for (const [x, t] of marks) {
    B.decal('signs', charts.poolS, V3(x - 0.45, -0.95, P.z0 + 0.003), V3(0.9, 0, 0), V3(0, 0.225, 0), signUV(t), { probe: true, offset: 0.004 });
    B.decal('signs', charts.poolN, V3(x + 0.45, -0.95, P.z1 - 0.003), V3(-0.9, 0, 0), V3(0, 0.225, 0), signUV(t), { probe: true, offset: 0.004 });
    // painted on deck too
    B.decal('signs', charts.deck, V3(x - 0.55, 0.0, P.z0 - 0.95), V3(1.1, 0, 0), V3(0, 0, 0.275), signUV(t), { probe: true, offset: 0.003, color: [0.8, 0.8, 0.8, 0] });
  }
  // DÉFENSE DE PLONGER sign
  B.decal('signs', charts.south, V3(9.0, 2.6, HALL.z0 + 0.01), V3(2.0, 0, 0), V3(0, 0.5, 0), signUV('DÉFENSE DE PLONGER'), { probe: true, offset: 0.02 });
}

function ladder(B, x, zw, side, floorY) {
  // side=+1: wall at z=zw faces -z (north wall); pool is at z<zw
  const into = -side; // direction into pool along z
  for (const dx of [-0.25, 0.25]) {
    const path = [];
    path.push(V3(x + dx, 0.04, zw - into * 0.55));
    path.push(V3(x + dx, 0.75, zw - into * 0.55));
    for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; path.push(V3(x + dx, 0.75 + Math.sin(a) * 0.35, zw - into * 0.55 + into * (1 - Math.cos(a)) * 0.38)); }
    path.push(V3(x + dx, 0.3, zw + into * 0.2));
    path.push(V3(x + dx, Math.max(floorY + 0.2, -1.7), zw + into * 0.18));
    B.tube('chrome_rust', path, 0.022, 8);
  }
  B.ladders.push({ x, z: zw + into * 0.45, y0: floorY, y1: 0, out: [0, -into], top: [x, 0, zw - into * 0.5] });
  for (let y = -0.2; y > Math.max(floorY + 0.3, -1.6); y -= 0.32) B.box('chrome_rust', x, y, zw + into * 0.14, 0.5, 0.035, 0.08, { lm: false, collide: false });
}

// ------------------------------------------------------------------ colonnade + gallery
function colonnadeAndGallery(B, rng, charts) {
  const { x0, x1, z1, H } = HALL;
  const G = GALLERY, gy0 = G.y - G.t;
  B.floorY = 0;
  // ground columns
  for (let k = 1; k < BAYS; k++) {
    const x = x0 + BAY * k;
    B.box('tile_wall', x, 0.65, COLON_Z, 0.86, 1.3, 0.86, { skip: 'ny' });
    B.box('plaster', x, (1.3 + gy0) / 2, COLON_Z, 0.76, gy0 - 1.3, 0.76, { skip: 'ny,py' });
    B.box('plaster', x, gy0 - 0.2, COLON_Z, 0.98, 0.4, 0.98, { skip: '' });
  }
  // beam under gallery edge
  B.box('plaster', 0, gy0 - 0.25, COLON_Z, x1 - x0, 0.5, 0.6, { skip: 'py' });
  // gallery slab: top floor, underside ceiling, front edge
  const stairHole = { x0: 18, x1: 24.2, z0: 9.4, z1: 11 };
  B.floorY = G.y;
  charts.galleryFloor = B.polygon('conc_floor', { o: V3(0, G.y, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) },
    [[x0, -z1], [x1, -z1], [x1, -G.z0], [x0, -G.z0]],
    [[[stairHole.x0, -stairHole.z1], [stairHole.x1, -stairHole.z1], [stairHole.x1, -stairHole.z0], [stairHole.x0, -stairHole.z0]]]);
  B.floorY = 0;
  charts.aisleCeil = B.polygon('plaster', { o: V3(0, gy0, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) },
    [[x0, G.z0], [x1, G.z0], [x1, z1], [x0, z1]],
    [[[stairHole.x0, stairHole.z0], [stairHole.x1, stairHole.z0], [stairHole.x1, stairHole.z1], [stairHole.x0, stairHole.z1]]]);
  B.quad('plaster', V3(x1, gy0, G.z0), V3(x0 - x1, 0, 0), V3(0, G.t, 0));
  // stair hole sides
  B.quad('plaster', V3(stairHole.x0, gy0, stairHole.z0), V3(stairHole.x1 - stairHole.x0, 0, 0), V3(0, G.t, 0));
  B.quad('plaster', V3(stairHole.x0, gy0, stairHole.z1), V3(0, 0, stairHole.z0 - stairHole.z1), V3(0, G.t, 0));
  B.quad('plaster', V3(stairHole.x1, gy0, stairHole.z0), V3(0, 0, stairHole.z1 - stairHole.z0), V3(0, G.t, 0));
  // stair up to gallery along the back wall (rising westward)
  const steps = 18, rise = G.y / steps, run = (stairHole.x1 - stairHole.x0) / steps;
  stair(B, 'concrete', V3(stairHole.x1, 0, (stairHole.z0 + stairHole.z1) / 2), V3(-1, 0, 0), stairHole.z1 - stairHole.z0, steps, rise, run, { skip: 'nz' });
  B.tube('rust', [V3(stairHole.x1 + 0.2, 1.0, stairHole.z0 - 0.02), V3(stairHole.x0, G.y + 1.0, stairHole.z0 - 0.02), V3(stairHole.x0 - 0.3, G.y + 1.0, stairHole.z0 - 0.02)], 0.025, 6);
  for (let i = 0; i <= 6; i++) { const t = i / 6; const x = stairHole.x1 - t * (stairHole.x1 - stairHole.x0); B.tube('rust', [V3(x, t * G.y, stairHole.z0 - 0.02), V3(x, t * G.y + 1.0, stairHole.z0 - 0.02)], 0.015, 4); }
  // gallery railing (wrought iron) along z = G.z0 + 0.05
  B.floorY = G.y;
  const rz = G.z0 + 0.05;
  B.tube('iron', [V3(x0, G.y + 1.02, rz), V3(x1, G.y + 1.02, rz)], 0.035, 6);
  B.tube('iron', [V3(x0, G.y + 0.12, rz), V3(x1, G.y + 0.12, rz)], 0.022, 4);
  B.tube('iron', [V3(x0, G.y + 0.88, rz), V3(x1, G.y + 0.88, rz)], 0.018, 4);
  const panel = 1.0833;
  for (let x = x0 + 0.2; x < x1 - 0.2; x += panel) railingPanel(B, x, x + panel, G.y, rz);
  // upper cast-iron columns at railing line
  for (let k = 1; k < BAYS; k++) {
    const x = x0 + BAY * k;
    B.cylinder('rust_paint', x, G.y, COLON_Z - 0.25, 0.13, H - G.y - 0.3, 10, { lm: false, collide: true });
    B.box('rust_paint', x, G.y + 0.12, COLON_Z - 0.25, 0.4, 0.24, 0.4, { lm: false });
    B.box('rust_paint', x, H - 0.25, COLON_Z - 0.25, 0.5, 0.18, 0.5, { lm: false, collide: false });
    B.box('rust_paint', x, H - 0.4, COLON_Z - 0.25, 0.34, 0.14, 0.34, { lm: false, collide: false });
  }
  // cabins on gallery
  cabins(B, rng, x0 + 0.6, stairHole.x0 - 0.5, G.y);
  B.floorY = 0;
}

function railingPanel(B, xa, xb, y, z) {
  const xm = (xa + xb) / 2, w = xb - xa;
  B.tube('iron', [V3(xa, y, z), V3(xa, y + 1.02, z)], 0.02, 4);
  const circ = (cx, cy, r, n = 14) => [...Array(n + 1)].map((_, i) => { const a = i / n * Math.PI * 2; return V3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z); });
  B.tube('iron', circ(xm, y + 0.5, 0.28), 0.012, 3);
  B.tube('iron', circ(xm, y + 0.5, 0.1, 10), 0.012, 3);
  // S scrolls
  for (const sgn of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; const a = t * Math.PI * 1.5; pts.push(V3(xm + sgn * (0.3 + 0.12 * Math.sin(a) + t * 0.1), y + 0.14 + t * 0.72, z)); }
    B.tube('iron', pts, 0.011, 3);
  }
  B.tube('iron', [V3(xa + 0.05, y + 0.14, z), V3(xm - 0.2, y + 0.3, z)], 0.01, 3);
  B.tube('iron', [V3(xb - 0.05, y + 0.14, z), V3(xm + 0.2, y + 0.3, z)], 0.01, 3);
  B.tube('iron', [V3(xa + 0.05, y + 0.86, z), V3(xm - 0.2, y + 0.7, z)], 0.01, 3);
  B.tube('iron', [V3(xb - 0.05, y + 0.86, z), V3(xm + 0.2, y + 0.7, z)], 0.01, 3);
  // collision: invisible plane is handled by a thin box
  B.col.push(xa, y, z, xb, y, z, xb, y + 1.1, z, xa, y, z, xb, y + 1.1, z, xa, y + 1.1, z);
}

function cabins(B, rng, xa, xb, y) {
  const w = 1.15, zf = CABIN_Z, zb = HALL.z1, hgt = 2.2, lift = 0.12;
  const n = Math.floor((xb - xa) / w);
  for (let i = 0; i <= n; i++) {
    const x = xa + i * w;
    if (i % 1 === 0) B.box('wood_peel', x, y + lift + hgt / 2, (zf + zb) / 2, 0.04, hgt, zb - zf, { lm: false, collide: true });
    B.box('wood_peel', x, y + lift / 2, zf, 0.08, lift, 0.08, { lm: false, collide: false });
  }
  // top frieze rail along cabin fronts
  B.box('wood_peel', (xa + xa + n * w) / 2, y + lift + hgt + 0.06, zf, n * w + 0.1, 0.12, 0.08, { lm: false, collide: false });
  for (let i = 0; i < n; i++) {
    const x = xa + i * w + 0.03;
    const r = rng.next();
    if (r < 0.12) continue; // door gone
    let ang = r < 0.35 ? 0 : rng.f(0.2, 1.9);
    const fallen = r > 0.93;
    if (fallen) {
      B.pushTRS(x + 0.55, y + 0.04, zf - 0.8, rng.f(-0.5, 0.5), -Math.PI / 2 + 0.05, 0);
      louverDoor(B, 0, 0, 1.0, 1.9, rng);
      B.pop();
      continue;
    }
    B.pushTRS(x, y + lift + 0.05, zf, ang, 0, 0);
    louverDoor(B, 0, 0, 1.06, 1.95, rng);
    B.pop();
  }
  // cabin benches inside
  for (let i = 0; i < n; i += 1) B.box('planks', xa + (i + 0.5) * w, y + 0.45, zb - 0.25, w - 0.1, 0.05, 0.35, { lm: false, collide: false });
}

function louverDoor(B, x0, y0, w, h, rng) {
  // door in local space hinged at origin, extends along +x, faces -z
  const o = { lm: false, collide: false };
  B.box('wood_peel', w / 2, h / 2, 0, w, 0.08, 0.04, o);
  B.box('wood_peel', w / 2, 0.04, 0, w, 0.08, 0.04, o);
  B.box('wood_peel', w / 2, h - 0.04, 0, w, 0.08, 0.04, o);
  B.box('wood_peel', 0.04, h / 2, 0, 0.08, h, 0.04, o);
  B.box('wood_peel', w - 0.04, h / 2, 0, 0.08, h, 0.04, o);
  B.box('wood_peel', w / 2, h * 0.32, 0.0, w - 0.1, h * 0.55, 0.02, o);
  for (let yy = h * 0.62; yy < h - 0.1; yy += 0.075) {
    if (rng.chance(0.07)) continue;
    B.pushTRS(w / 2, yy, 0, 0, 0.6, 0); B.box('wood_peel', 0, 0, 0, w - 0.14, 0.07, 0.012, o); B.pop();
  }
  B.colQuad(V3(0, 0, 0), V3(w, 0, 0), V3(w, h, 0), V3(0, h, 0));
}

// ------------------------------------------------------------------ roof
function roof(B, rng, charts) {
  const { x0, x1 } = HALL;
  const NS = 30, phi0 = VAULT.phi0;
  const phis = [...Array(NS + 1)].map((_, i) => -phi0 + 2 * phi0 * i / NS);
  const isGlazed = (i) => { const [za] = vaultPoint(phis[i]), [zb] = vaultPoint(phis[i + 1]); return Math.abs(za) < 6.3 && Math.abs(zb) < 6.3; };
  B.floorY = 0;
  // solid runs per side across full length (one chart per run)
  const runs = []; let cur = null;
  for (let i = 0; i < NS; i++) { if (!isGlazed(i)) { if (!cur) cur = [i, i]; cur[1] = i; } else if (cur) { runs.push(cur); cur = null; } }
  if (cur) runs.push(cur);
  for (const [a, b] of runs) {
    const pts = []; for (let i = a; i <= b + 1; i++) { const [z, y] = vaultPoint(phis[i]); pts.push(V3(x0, y, z)); }
    B.strip('plaster_dark', pts, V3(x1 - x0, 0, 0), { flip: true, density: 0.7, collide: false });
    const pto = []; for (let i = a; i <= b + 1; i++) { const [z, y] = vaultPoint(phis[i], -0.25); pto.push(V3(x0, y, z)); }
    B.strip('roof_ext', pto, V3(x1 - x0, 0, 0), { density: 0.15, collide: false });
  }
  // glazing: panes per bay (3 per bay) per glazed segment
  for (let bay = 0; bay < BAYS; bay++) {
    for (let i = 0; i < NS; i++) {
      if (!isGlazed(i)) continue;
      const [za, ya] = vaultPoint(phis[i]), [zb, yb] = vaultPoint(phis[i + 1]);
      for (let k = 0; k < 3; k++) {
        const xa = x0 + bay * BAY + k * BAY / 3, xb = xa + BAY / 3;
        const broken = rng.chance(bay === 2 || bay === 7 || bay === 9 ? 0.32 : 0.07);
        if (broken) {
          if (rng.chance(0.5)) {
            // shard left in a broken pane
            const pos = [xa, ya, za, xb, ya, za, xa + rng.f(0.2, 0.9) * (xb - xa), ya + (yb - ya) * rng.f(0.3, 0.8), za + (zb - za) * rng.f(0.3, 0.8)];
            const n = new THREE.Vector3(0, -1, 0);
            B.mesh('roof_glass', pos, [0, -1, 0, 0, -1, 0, 0, -1, 0], [0, 0, 1, 0, 0.5, 1], [0, 2, 1, 0, 1, 2], { lm: false, collide: false });
          }
          continue;
        }
        B.quad('roof_glass', V3(xa, ya, za), V3(xb - xa, 0, 0), V3(0, yb - ya, zb - za), { lm: false, collide: false, uvWorld: false, color: [1, 1, 1, rng.f(0, 1)] });
      }
    }
  }
  // lattice ribs
  for (let k = 1; k < BAYS; k++) {
    const x = x0 + BAY * k;
    const N = 40;
    const inner = [], outer = [];
    for (let i = 0; i <= N; i++) {
      const phi = -phi0 + 2 * phi0 * i / N;
      const [zi, yi] = vaultPoint(phi, 0.62), [zo, yo] = vaultPoint(phi, 0.08);
      inner.push(V3(x, yi, zi)); outer.push(V3(x, yo, zo));
    }
    B.tube('iron', inner, 0.065, 4);
    B.tube('iron', outer, 0.055, 4);
    for (let i = 0; i < N; i++) {
      const a = (i % 2 === 0) ? inner[i] : outer[i], b = (i % 2 === 0) ? outer[i + 1] : inner[i + 1];
      B.tube('iron', [a, b], 0.026, 4);
    }
    // springing bracket down the pilaster
    for (const zs of [HALL.z0 + 0.3, HALL.z1 - 0.3]) B.box('iron', x, HALL.H - 0.9, zs, 0.18, 1.2, 0.18, NOLM);
  }
  // purlins
  const purl = [-0.95, -0.8, -0.62, -0.42, -0.22, 0, 0.22, 0.42, 0.62, 0.8, 0.95];
  for (const f of purl) {
    const [z, y] = vaultPoint(f * phi0, 0.1);
    B.tube('iron', [V3(x0, y, z), V3(x1, y, z)], 0.05, 4);
  }
  // glazing bars along x between panes (thin)
  for (let i = 0; i <= NS; i++) {
    const [z, y] = vaultPoint(phis[i], 0.02);
    if (Math.abs(z) > 6.4) continue;
    B.tube('iron', [V3(x0, y, z), V3(x1, y, z)], 0.018, 3);
  }
}

// ------------------------------------------------------------------ fixtures
function divingTower(B, rng) {
  const x = HALL.x0 + 2.6, z = -1.25;
  B.floorY = 0;
  B.boxMM('concrete', x - 1.1, 0, z - 1.0, x + 0.9, 5.0, z + 1.0, { density: 0.8 });
  // 3m platform cantilever
  B.boxMM('concrete', x + 0.9, 2.75, z - 0.9, POOL.x0 + 2.2, 3.0, z + 0.9, { density: 0.8 });
  // 5m platform
  B.boxMM('concrete', x - 1.1, 5.0, z - 1.1, POOL.x0 + 3.4, 5.3, z + 1.1, { density: 0.8 });
  // springboard 1m
  B.boxMM('tile_teal', POOL.x0 - 0.6, 0.8, 3.2 - 0.25, POOL.x0 + 3.2, 0.86, 3.2 + 0.25, { lm: false });
  B.box('rust', POOL.x0 - 0.3, 0.4, 3.2, 0.3, 0.8, 0.4, { lm: false });
  // railings
  for (const zz of [z - 1.05, z + 1.05]) {
    B.tube('rust_paint', [V3(x - 1.0, 5.3, zz), V3(x - 1.0, 6.3, zz), V3(POOL.x0 + 2.6, 6.3, zz), V3(POOL.x0 + 2.6, 5.3, zz)], 0.03, 6);
    B.tube('rust_paint', [V3(x - 1.0, 5.8, zz), V3(POOL.x0 + 2.6, 5.8, zz)], 0.022, 6);
  }
  for (const zz of [z - 0.85, z + 0.85]) B.tube('rust_paint', [V3(x + 0.9, 3.0, zz), V3(x + 0.9, 3.9, zz), V3(POOL.x0 + 1.6, 3.9, zz), V3(POOL.x0 + 1.6, 3.0, zz)], 0.028, 6);
  // ladder at back
  for (const dz of [-0.3, 0.3]) B.tube('rust_paint', [V3(x - 1.25, 0, z + dz), V3(x - 1.25, 6.0, z + dz)], 0.025, 6);
  for (let y = 0.3; y < 5.2; y += 0.3) B.box('rust_paint', x - 1.25, y, z, 0.04, 0.04, 0.6, { lm: false, collide: false });
  B.ladders.push({ x: x - 1.6, z, y0: 0, y1: 5.3, out: [1, 0], top: [x - 0.6, 5.3, z] });
}

function lifeguardChair(B, rng, x, z) {
  const o = { lm: false, collide: false };
  B.floorY = 0;
  for (const [dx, dz] of [[-0.4, -0.35], [0.4, -0.35], [-0.4, 0.35], [0.4, 0.35]]) B.tube('rust_paint', [V3(x + dx, 0, z + dz), V3(x + dx * 0.6, 2.0, z + dz * 0.6)], 0.03, 6);
  for (let y = 0.35; y < 1.9; y += 0.35) B.box('planks', x, y, z + 0.33 * (1 - y / 2.6), 0.75, 0.04, 0.12, o);
  B.box('planks', x, 2.0, z, 0.6, 0.06, 0.5, o);
  B.box('planks', x, 2.35, z - 0.25, 0.6, 0.6, 0.04, o);
  B.tube('rust', [V3(x + 0.2, 1.5, z - 0.2), V3(x + 0.2, 3.4, z - 0.2)], 0.02, 5);
  // tattered parasol
  const geo = new THREE.ConeGeometry(1.0, 0.45, 10, 1, true); geo.translate(0, 0, 0);
  B.pushTRS(x + 0.2, 3.25, z - 0.2, 0.3, 0.15, 0.08);
  B.geo('fabric_red', geo, Object.assign({ uvScale: 2 }, o));
  const g2 = new THREE.ConeGeometry(1.0, 0.45, 10, 1, true); g2.scale(0.995, 0.995, 0.995); const ix = g2.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } const nn = g2.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
  B.geo('fabric_red', g2, Object.assign({ uvScale: 2 }, o));
  B.pop();
  // life ring on the chair
  const ring = new THREE.TorusGeometry(0.3, 0.07, 8, 18);
  B.pushTRS(x - 0.46, 1.2, z + 0.1, Math.PI / 2, 0, 0.2); B.geo('fabric_red', ring, Object.assign({ uvScale: 1 }, o)); B.pop();
}

function bunting(B, rng) {
  const cols = [[0.55, 0.08, 0.07], [0.12, 0.18, 0.1], [0.75, 0.62, 0.42], [0.35, 0.05, 0.08], [0.1, 0.1, 0.16], [0.6, 0.35, 0.08]];
  const lines = [
    [V3(-19.5, 7.2, -10.6), V3(-15.2, 7.6, 6.25)], [V3(-6.5, 7.0, -10.6), V3(-10.8, 7.5, 6.25)],
    [V3(2.2, 7.2, -10.6), V3(-2.2, 7.4, 6.25)], [V3(10.8, 7.1, -10.6), V3(6.5, 7.6, 6.25)],
    [V3(-24, 6.2, -10.6), V3(-23.8, 6.4, 6.25)], [V3(-25.6, 6.0, -8), V3(19, 6.6, -10.6)],
    [V3(-15.2, 6.6, 6.25), V3(10.8, 6.4, 6.25)],
  ];
  for (const [a, b] of lines) {
    const L = a.distanceTo(b), sag = 0.6 + L * 0.04;
    const N = Math.floor(L / 0.42);
    const pts = [];
    for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(a.clone().lerp(b, t).add(V3(0, -sag * 4 * t * (1 - t), 0))); }
    B.tube('black_paint', pts, 0.006, 3, { color: [1, 1, 1, 1] });
    const dir = b.clone().sub(a).normalize();
    for (let i = 1; i < N; i++) {
      if (rng.chance(0.08)) continue;
      const t = i / N;
      const p = a.clone().lerp(b, t).add(V3(0, -sag * 4 * t * (1 - t), 0));
      const w = 0.32, h = rng.f(0.36, 0.44);
      const c = rng.pick(cols);
      const tw = rng.f(-0.25, 0.25);
      const side = new THREE.Vector3().crossVectors(dir, V3(0, 1, 0)).normalize();
      const p0 = p.clone().addScaledVector(dir, -w / 2), p1 = p.clone().addScaledVector(dir, w / 2), p2 = p.clone().add(V3(0, -h, 0)).addScaledVector(side, tw).addScaledVector(dir, rng.f(-0.05, 0.05));
      const nrm = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).normalize();
      const col = [c[0] * 2.2, c[1] * 2.2, c[2] * 2.2, 1];
      B.mesh('flags', [p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z], [nrm.x, nrm.y, nrm.z, nrm.x, nrm.y, nrm.z, nrm.x, nrm.y, nrm.z], [0, 0, 0.3, 0, 0.15, 0.4], [0, 1, 2], { lm: false, collide: false, color: col });
      const off = nrm.clone().multiplyScalar(-0.002);
      const q0 = p0.clone().add(off), q1 = p1.clone().add(off), q2 = p2.clone().add(off);
      B.mesh('flags', [q0.x, q0.y, q0.z, q1.x, q1.y, q1.z, q2.x, q2.y, q2.z], [-nrm.x, -nrm.y, -nrm.z, -nrm.x, -nrm.y, -nrm.z, -nrm.x, -nrm.y, -nrm.z], [0, 0, 0.3, 0, 0.15, 0.4], [0, 2, 1], { lm: false, collide: false, color: col });
    }
  }
}

function pendantLamps(B, rng) {
  for (let k = 1; k < BAYS; k += 2) {
    const x = HALL.x0 + BAY * k;
    for (const z of [-4, 4]) {
      if (rng.chance(0.25)) continue;
      const [, yv] = vaultPoint(Math.asin(z / VAULT.R), 0.62);
      const len = rng.f(2.0, 3.2);
      const y = yv - len;
      B.tube('black_paint', [V3(x, yv, z), V3(x + rng.f(-0.05, 0.05), y + 0.3, z)], 0.006, 3);
      const shade = new THREE.ConeGeometry(0.32, 0.26, 14, 1, true);
      B.pushTRS(x, y + 0.13, z, 0, rng.f(-0.1, 0.1), rng.f(-0.1, 0.1));
      B.geo('green_metal', shade, { lm: false, collide: false, uvScale: 1 });
      const s2 = shade.clone(); const ix = s2.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } const nn = s2.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
      B.geo('white_paint', s2, { lm: false, collide: false, uvScale: 1 });
      B.pop();
    }
  }
}

export function rubblePile(B, rng, x, y, z, r, h) {
  const geo = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const k = 0.75 + 0.5 * rng.next();
    p.setXYZ(i, vx * r * (0.8 + 0.4 * rng.next()), vy * h * k, vz * r * (0.8 + 0.4 * rng.next()));
  }
  geo.computeVertexNormals();
  B.pushTRS(x, y - 0.02, z, rng.f(0, 6.28));
  B.geo('rubble', geo, { lm: false, collide: false, uvScale: r * 1.5 });
  B.pop();
  // chunks
  for (let i = 0; i < Math.floor(r * 8); i++) {
    const a = rng.f(0, 6.28), d = rng.f(0.3, 1.5) * r;
    const s = rng.f(0.05, 0.22);
    B.pushTRS(x + Math.cos(a) * d, y + s * 0.3, z + Math.sin(a) * d, rng.f(0, 6), rng.f(-0.4, 0.4), rng.f(-0.4, 0.4));
    B.box(rng.chance(0.3) ? 'brick' : 'debris', 0, 0, 0, s * rng.f(1, 2), s * 0.6, s, { lm: false, collide: false });
    B.pop();
  }
}

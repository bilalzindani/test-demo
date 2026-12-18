// Library of procedural props. Every prop is built in a local frame (pushTRS)
// and lit by the irradiance probes (lm:false). Big ones get collision boxes.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from './builder.js';
import { grafUV } from './atlas.js';

const P = { lm: false, collide: false };
const lump = (geo, rng, amt) => {
  const p = geo.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let d = seen.get(k); if (!d) seen.set(k, d = [rng.f(-amt, amt), rng.f(-amt, amt), rng.f(-amt, amt)]);
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  geo.computeVertexNormals();
  return geo;
};

export function crate(B, rng, x, y, z, ry, s = 0.5, collide = true) {
  B.pushTRS(x, y, z, ry);
  const t = 0.02, h = s * 0.8;
  for (const sy of [0.15, 0.5, 0.85]) {
    B.box('wood_raw', 0, h * sy, s / 2 - t / 2, s, h * 0.26, t, P); B.box('wood_raw', 0, h * sy, -s / 2 + t / 2, s, h * 0.26, t, P);
    B.box('wood_raw', s / 2 - t / 2, h * sy, 0, t, h * 0.26, s - 2 * t, P); B.box('wood_raw', -s / 2 + t / 2, h * sy, 0, t, h * 0.26, s - 2 * t, P);
  }
  B.box('wood_raw', 0, 0.01, 0, s - 0.04, 0.02, s - 0.04, P);
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) B.box('wood_raw', cx * (s / 2 - 0.03), h / 2, cz * (s / 2 - 0.03), 0.04, h, 0.04, P);
  if (collide) B.colBox(0, h / 2, 0, s, h, s);
  B.pop();
  return h;
}

export function pallet(B, rng, x, y, z, ry, collide = true) {
  B.pushTRS(x, y, z, ry);
  const w = 1.2, d = 0.8;
  for (let i = 0; i < 7; i++) if (!rng.chance(0.08)) B.box('wood_raw', 0, 0.135, -d / 2 + 0.05 + i * (d - 0.1) / 6, w, 0.02, 0.1, P);
  for (const zz of [-d / 2 + 0.05, 0, d / 2 - 0.05]) B.box('wood_raw', 0, 0.105, zz, w, 0.022, 0.1, P);
  for (const xx of [-w / 2 + 0.05, 0, w / 2 - 0.05]) for (const zz of [-d / 2 + 0.05, 0, d / 2 - 0.05]) B.box('wood_raw', xx, 0.047, zz, 0.1, 0.094, 0.1, P);
  for (let i = 0; i < 3; i++) B.box('wood_raw', 0, 0.01, -d / 2 + 0.05 + i * (d - 0.1) / 2, w, 0.02, 0.1, P);
  if (collide) B.colBox(0, 0.075, 0, w, 0.15, d);
  B.pop();
  return 0.145;
}

export function mattress(B, rng, x, y, z, ry, w = 0.9, l = 1.9, t = 0.16, mat = 'mattress') {
  B.pushTRS(x, y + t / 2, z, ry, rng.f(-0.03, 0.03), rng.f(-0.03, 0.03));
  const g = lump(new THREE.BoxGeometry(w, t, l, 6, 2, 12), rng, 0.018);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // sag + rounded edges
    const X = p.getX(i) / (w / 2), Z = p.getZ(i) / (l / 2), Y = p.getY(i);
    if (Y > 0) p.setY(i, Y - 0.03 * (1 - X * X) * (1 - Z * Z) - 0.02 * Math.max(Math.abs(X), Math.abs(Z)) ** 6);
  }
  g.computeVertexNormals();
  B.geo(mat, g, { lm: false, collide: false, uvScale: 1 });
  B.colBox(0, 0, 0, w, t, l);
  B.pop();
}

// draped cloth over a height function (blankets, tarps, sleeping bags)
export function drape(B, rng, x, y, z, ry, w, l, mat, hfn = () => 0, segs = 12, wav = 0.04) {
  B.pushTRS(x, y, z, ry);
  const g = new THREE.PlaneGeometry(w, l, segs, Math.round(segs * l / w)); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const ph = rng.f(0, 6);
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Z = p.getZ(i);
    p.setY(i, hfn(X, Z) + Math.sin(X * 9 + ph) * Math.cos(Z * 7 + ph) * wav + rng.f(-0.006, 0.006));
  }
  g.computeVertexNormals();
  B.geo(mat, g, { lm: false, collide: false, uvScale: 1 });
  B.pop();
}

export function bottle(B, rng, x, y, z, lying = false, mat) {
  mat ||= rng.pick(['bottle_green', 'bottle_green', 'bottle_brown', 'bottle_brown', 'plastic_white']);
  const prof = [[0, 0], [0.034, 0], [0.036, 0.01], [0.036, 0.19], [0.03, 0.22], [0.014, 0.26], [0.013, 0.3], [0.015, 0.305], [0, 0.31]].map(([r, h]) => new THREE.Vector2(r, h));
  const g = new THREE.LatheGeometry(prof, 8);
  if (lying) B.pushTRS(x, y + 0.035, z, rng.f(0, 6.28), 0, Math.PI / 2 + rng.f(-0.05, 0.05)); else B.pushTRS(x, y, z, rng.f(0, 6.28));
  if (lying) B.push(new THREE.Matrix4().makeTranslation(0, -0.15, 0));
  B.geo(mat, g, { lm: false, collide: false, uvScale: 1 });
  if (lying) B.pop();
  B.pop();
}

export function can(B, rng, x, y, z, lying = rng.chance(0.6)) {
  const g = new THREE.CylinderGeometry(0.033, 0.033, 0.115, 10);
  if (lying) { g.rotateZ(Math.PI / 2); B.pushTRS(x, y + 0.033, z, rng.f(0, 6.28), 0, 0); }
  else { g.translate(0, 0.0575, 0); B.pushTRS(x, y, z, 0); }
  if (rng.chance(0.4)) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (Math.abs(p.getX(i)) < 0.03 ? 0.6 : 1)); g.computeVertexNormals(); }
  B.geo(rng.pick(['can', 'can', 'plastic_red', 'plastic_blue']), g, { lm: false, collide: false, uvScale: 1 });
  B.pop();
}

export function trashBag(B, rng, x, y, z, r = 0.3) {
  const g = lump(new THREE.SphereGeometry(r, 10, 7), rng, r * 0.18);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const yy = p.getY(i); p.setY(i, yy < 0 ? yy * 0.35 : yy * 0.9); }
  g.computeVertexNormals(); g.translate(0, r * 0.33, 0);
  B.pushTRS(x, y, z, rng.f(0, 6.28));
  B.geo('plastic_dark', g, { lm: false, collide: false, uvScale: 1 });
  // knot
  B.cylinder('plastic_dark', 0, r * 1.15, 0, 0.03, 0.1, 6, P);
  B.colBox(0, r * 0.5, 0, r * 1.6, r, r * 1.6);
  B.pop();
}

export function cardboard(B, rng, x, y, z, ry, w = 0.6, l = 0.8, flat = true) {
  if (flat) { drape(B, rng, x, y + 0.006, z, ry, w, l, 'cardboard', () => 0, 3, 0.004); return; }
  B.pushTRS(x, y, z, ry, rng.f(-0.05, 0.05), 0);
  const h = rng.f(0.25, 0.45);
  B.box('cardboard', 0, h / 2, 0, w * 0.7, h, l * 0.6, P);
  // open flaps
  B.pushTRS(0, h, l * 0.3, 0, -0.9 - rng.f(0, 0.5), 0); B.box('cardboard', 0, 0, 0.1, w * 0.7, 0.004, 0.2, P); B.pop();
  B.pushTRS(0, h, -l * 0.3, 0, 0.9 + rng.f(0, 0.5), 0); B.box('cardboard', 0, 0, -0.1, w * 0.7, 0.004, 0.2, P); B.pop();
  B.colBox(0, h / 2, 0, w * 0.7, h, l * 0.6);
  B.pop();
}

export function paper(B, rng, x, y, z, s = 0.25) {
  drape(B, rng, x, y + 0.004, z, rng.f(0, 6.28), s * rng.f(0.7, 1), s * rng.f(1, 1.4), rng.chance(0.8) ? 'paper' : 'cardboard', (X, Z) => Math.abs(X) * rng.f(0, 0.06), 2, 0.003);
}

export function tire(B, rng, x, y, z, lying = true) {
  const g = new THREE.TorusGeometry(0.28, 0.1, 8, 16);
  if (lying) { g.rotateX(Math.PI / 2); B.pushTRS(x, y + 0.1, z, 0, rng.f(-0.1, 0.1), 0); }
  else B.pushTRS(x, y + 0.38, z, rng.f(0, 6.28), 0, rng.f(-0.25, 0.25));
  g.scale(1, lying ? 1 : 1, lying ? 1 : 1.6);
  B.geo('tyre', g, { lm: false, collide: false, uvScale: 1 });
  B.colBox(0, 0, 0, 0.76, lying ? 0.2 : 0.76, lying ? 0.76 : 0.32);
  B.pop();
}

export function barrel(B, rng, x, y, z, ry = 0, opts = {}) {
  B.pushTRS(x, y, z, ry, opts.tilt || 0, 0);
  const r = 0.29, h = 0.88;
  B.cylinder(opts.mat || 'rust', 0, 0, 0, r, h, 16, P);
  for (const yy of [0.02, 0.3, 0.58, 0.86]) B.cylinder(opts.mat || 'rust', 0, yy, 0, r + 0.012, 0.03, 16, P);
  if (!opts.open) B.polygon(opts.mat || 'rust', { o: V3(0, h - 0.03, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [...Array(16)].map((_, i) => [Math.cos(i / 16 * 6.283) * r, Math.sin(i / 16 * 6.283) * r]), [], P);
  else {
    // inside wall + ash bed
    const pts = []; for (let i = 0; i <= 16; i++) { const a = -i / 16 * Math.PI * 2; pts.push(V3(Math.cos(a) * (r - 0.01), 0.35, -Math.sin(a) * (r - 0.01))); }
    B.strip('rust', pts, V3(0, h - 0.35, 0), P);
    B.polygon('dark', { o: V3(0, 0.55, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [...Array(12)].map((_, i) => [Math.cos(i / 12 * 6.283) * r * 0.95, Math.sin(i / 12 * 6.283) * r * 0.95]), [], P);
    // punched air holes
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; B.box('dark', Math.cos(a) * (r + 0.005), 0.18, Math.sin(a) * (r + 0.005), 0.07, 0.07, 0.07, P); }
  }
  B.colBox(0, h / 2, 0, r * 2, h, r * 2);
  B.pop();
}

export function chair(B, rng, x, y, z, ry, tip = 0) {
  B.pushTRS(x, y, z, ry, tip, 0);
  const m = 'plastic_white';
  B.box(m, 0, 0.44, 0, 0.44, 0.03, 0.42, P);
  B.pushTRS(0, 0.44, -0.2, 0, -0.18, 0); B.box(m, 0, 0.24, 0, 0.42, 0.42, 0.03, P); B.pop();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.tube(m, [V3(sx * 0.2, 0.44, sz * 0.19), V3(sx * 0.24, 0.0, sz * 0.24)], 0.02, 5);
  for (const sx of [-1, 1]) B.tube(m, [V3(sx * 0.22, 0.44, -0.18), V3(sx * 0.24, 0.62, -0.05), V3(sx * 0.22, 0.6, 0.15)], 0.015, 4);
  if (!tip) B.colBox(0, 0.4, 0, 0.5, 0.8, 0.5);
  B.pop();
}

export function shoppingCart(B, rng, x, y, z, ry, fallen = false) {
  B.pushTRS(x, y + (fallen ? 0.3 : 0), z, ry, 0, fallen ? Math.PI / 2 - 0.1 : 0);
  const m = 'steel';
  const box = [[-0.27, 0.45, -0.45], [0.27, 0.45, -0.45], [0.3, 0.9, -0.5], [-0.3, 0.9, -0.5]];
  const L = 0.9;
  for (let i = 0; i <= 6; i++) { const t = i / 6; B.tube(m, [V3(-0.28 - t * 0.02, 0.45 + t * 0.45, -0.45 - t * 0.05), V3(-0.28 - t * 0.02, 0.45 + t * 0.45, 0.45)], 0.006, 3); B.tube(m, [V3(0.28 + t * 0.02, 0.45 + t * 0.45, -0.45 - t * 0.05), V3(0.28 + t * 0.02, 0.45 + t * 0.45, 0.45)], 0.006, 3); }
  for (let i = 0; i <= 8; i++) { const zz = -0.45 + i * 0.9 / 8; B.tube(m, [V3(-0.28, 0.45, zz), V3(0.28, 0.45, zz)], 0.006, 3); }
  for (let i = 0; i <= 6; i++) { const t = i / 6; B.tube(m, [V3(-0.3, 0.45 + t * 0.45, 0.45), V3(0.3, 0.45 + t * 0.45, 0.45)], 0.006, 3); B.tube(m, [V3(-0.3, 0.45 + t * 0.45, -0.45 - t * 0.05), V3(0.3, 0.45 + t * 0.45, -0.45 - t * 0.05)], 0.006, 3); }
  B.tube('plastic_red', [V3(-0.3, 1.02, 0.6), V3(0.3, 1.02, 0.6)], 0.018, 6);
  for (const sx of [-0.28, 0.28]) { B.tube(m, [V3(sx, 0.9, 0.45), V3(sx, 1.02, 0.6)], 0.01, 4); B.tube(m, [V3(sx, 0.08, -0.4), V3(sx, 0.45, -0.4)], 0.012, 4); B.tube(m, [V3(sx, 0.08, 0.4), V3(sx, 0.45, 0.4)], 0.012, 4); B.tube(m, [V3(sx, 0.08, -0.4), V3(sx, 0.08, 0.4)], 0.012, 4); }
  for (const sx of [-0.28, 0.28]) for (const sz of [-0.38, 0.38]) B.cylinder('tyre', sx, 0.0, sz, 0.05, 0.03, 8, P);
  B.colBox(0, 0.5, 0, 0.6, 1.0, 1.0);
  B.pop();
}

export function boombox(B, rng, x, y, z, ry) {
  B.pushTRS(x, y, z, ry);
  B.box('plastic_dark', 0, 0.12, 0, 0.5, 0.24, 0.14, P);
  for (const sx of [-0.15, 0.15]) { const g = new THREE.CylinderGeometry(0.07, 0.07, 0.02, 14); g.rotateX(Math.PI / 2); g.translate(sx, 0.11, 0.07); B.geo('steel', g, P); }
  B.tube('steel', [V3(-0.2, 0.24, 0), V3(-0.18, 0.32, 0), V3(0.18, 0.32, 0), V3(0.2, 0.24, 0)], 0.01, 4);
  B.pop();
}

export function stove(B, rng, x, y, z) {
  B.pushTRS(x, y, z, rng.f(0, 6));
  B.cylinder('plastic_blue', 0, 0, 0, 0.09, 0.14, 12, Object.assign({ caps: 1 }, P));
  B.cylinder('steel', 0, 0.14, 0, 0.05, 0.04, 8, P);
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283; B.box('steel', Math.cos(a) * 0.08, 0.19, Math.sin(a) * 0.08, 0.06, 0.01, 0.015, P); }
  // pot
  B.cylinder('steel', 0, 0.2, 0, 0.1, 0.11, 14, Object.assign({ caps: 2 }, P));
  B.tube('steel', [V3(0.1, 0.29, 0), V3(0.24, 0.3, 0)], 0.008, 4);
  B.pop();
}

export function candle(B, rng, x, y, z) {
  B.cylinder('plastic_white', x, y, z, 0.022, rng.f(0.03, 0.12), 8, Object.assign({ caps: 1 }, P));
}

export function bucket(B, rng, x, y, z, mat = 'plastic_red') {
  B.pushTRS(x, y, z, rng.f(0, 6));
  const pts = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * 6.283; pts.push([Math.cos(a), Math.sin(a)]); }
  B.strip(mat, pts.map(([c, s]) => V3(c * 0.13, 0, -s * 0.13)), V3(0, 0.001, 0), P);
  const g = new THREE.CylinderGeometry(0.16, 0.13, 0.3, 14, 1, true); g.translate(0, 0.15, 0);
  B.geo(mat, g, { lm: false, collide: false, uvScale: 1 });
  const g2 = g.clone(); const ix = g2.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } const nn = g2.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
  B.geo(mat, g2, { lm: false, collide: false, uvScale: 1 });
  B.pop();
}

export function lifebuoy(B, rng, x, y, z, ry, rx = 0) {
  B.pushTRS(x, y, z, ry, rx, 0);
  for (let k = 0; k < 8; k++) {
    const g = new THREE.TorusGeometry(0.3, 0.075, 8, 6, Math.PI / 4); g.rotateZ(k * Math.PI / 4);
    B.geo(k % 2 ? 'white_paint' : 'plastic_red', g, { lm: false, collide: false, uvScale: 1 });
  }
  B.pop();
}

export function lockers(B, rng, x, y, z, ry, n = 6) {
  B.pushTRS(x, y, z, ry);
  const w = 0.4, h = 1.85, d = 0.5;
  for (let i = 0; i < n; i++) {
    const cx = (i - (n - 1) / 2) * w;
    B.box('locker', cx - w / 2 + 0.01, h / 2 + 0.1, 0, 0.02, h, d, P);
    const ang = rng.chance(0.4) ? rng.f(0.4, 2.0) : 0;
    if (rng.chance(0.1)) continue;
    B.pushTRS(cx - w / 2 + 0.02, 0.12, d / 2, -ang);
    B.box('locker', w / 2 - 0.01, h / 2, 0.01, w - 0.03, h - 0.04, 0.02, P);
    for (let k = 0; k < 4; k++) B.box('dark', w / 2, h - 0.15 - k * 0.04, 0.022, w * 0.5, 0.012, 0.004, P);
    B.pop();
  }
  B.box('locker', 0, h + 0.11, 0, n * w, 0.02, d, P);
  B.box('locker', 0, 0.11, 0, n * w, 0.02, d, P);
  B.box('locker', 0, h / 2 + 0.1, -d / 2, n * w, h, 0.02, P);
  B.box('locker', n * w / 2 - 0.01, h / 2 + 0.1, 0, 0.02, h, d, P);
  B.box('dark', 0, 0.05, 0, n * w, 0.1, d - 0.05, P);
  B.colBox(0, (h + 0.12) / 2, 0, n * w, h + 0.12, d);
  B.pop();
}

export function bench(B, rng, x, y, z, ry, L = 2.0) {
  B.pushTRS(x, y, z, ry);
  for (let i = 0; i < 3; i++) if (!rng.chance(0.1)) B.box('planks', 0, 0.44, -0.12 + i * 0.12, L, 0.03, 0.1, P);
  for (const sx of [-L / 2 + 0.15, L / 2 - 0.15]) { B.box('iron', sx, 0.22, 0, 0.04, 0.44, 0.3, P); }
  B.colBox(0, 0.23, 0, L, 0.46, 0.36);
  B.pop();
}

export function hospitalBed(B, rng, x, y, z, ry) {
  B.pushTRS(x, y, z, ry);
  const m = 'enamel_white', L = 2.0, W = 0.9;
  for (const sx of [-W / 2, W / 2]) for (const sz of [-L / 2, L / 2]) B.tube(m, [V3(sx, 0, sz), V3(sx, sz < 0 ? 1.0 : 0.75, sz)], 0.02, 6);
  for (const sz of [-L / 2, L / 2]) { const top = sz < 0 ? 1.0 : 0.75; B.tube(m, [V3(-W / 2, top, sz), V3(W / 2, top, sz)], 0.02, 6); for (let k = 1; k < 6; k++) B.tube(m, [V3(-W / 2 + k * W / 6, 0.45, sz), V3(-W / 2 + k * W / 6, top, sz)], 0.01, 4); }
  for (const sx of [-W / 2, W / 2]) B.tube(m, [V3(sx, 0.42, -L / 2), V3(sx, 0.42, L / 2)], 0.02, 6);
  B.box('steel', 0, 0.42, 0, W, 0.02, L, P);
  if (rng.chance(0.8)) mattress(B, rng, 0, 0.43, 0, 0, W - 0.05, L - 0.1, 0.12, rng.chance(0.5) ? 'mattress' : 'fabric_blue');
  B.colBox(0, 0.5, 0, W, 1.0, L);
  B.pop();
}

export function curtainScreen(B, rng, x, y, z, ry, L = 2.0) {
  B.pushTRS(x, y, z, ry);
  B.tube('enamel_white', [V3(-L / 2, 1.8, 0), V3(L / 2, 1.8, 0)], 0.012, 5);
  for (const sx of [-L / 2, L / 2]) { B.tube('enamel_white', [V3(sx, 0, 0), V3(sx, 1.8, 0)], 0.015, 5); B.tube('enamel_white', [V3(sx - 0.2, 0.0, 0), V3(sx + 0.2, 0.0, 0)], 0.015, 4); }
  const g = new THREE.PlaneGeometry(L - 0.1, 1.4, 24, 4);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 18) * 0.03 + rng.f(-0.005, 0.005));
  g.computeVertexNormals(); g.translate(0, 1.05, 0);
  B.geo(rng.chance(0.5) ? 'fabric' : 'tarp', g, { lm: false, collide: false, uvScale: 1 });
  B.pop();
}

export function desk(B, rng, x, y, z, ry) {
  B.pushTRS(x, y, z, ry);
  B.box('wood_peel', 0, 0.74, 0, 1.4, 0.04, 0.7, P);
  B.box('wood_peel', -0.5, 0.36, 0, 0.4, 0.72, 0.66, P);
  B.box('wood_peel', 0.68, 0.36, 0, 0.03, 0.72, 0.66, P);
  for (let k = 0; k < 3; k++) B.box('dark', -0.5, 0.15 + k * 0.22, 0.335, 0.3, 0.01, 0.01, P);
  B.colBox(0, 0.38, 0, 1.4, 0.76, 0.7);
  B.pop();
}

export function filingCabinet(B, rng, x, y, z, ry) {
  B.pushTRS(x, y, z, ry, 0, 0);
  B.box('steel', 0, 0.66, 0, 0.47, 1.32, 0.62, P);
  for (let k = 0; k < 4; k++) {
    const out = rng.chance(0.25) ? rng.f(0.1, 0.4) : 0;
    B.box('steel', 0, 0.17 + k * 0.32, 0.31 + out / 2, 0.44, 0.3, 0.01 + out, P);
    B.box('dark', 0, 0.25 + k * 0.32, 0.32 + out, 0.12, 0.02, 0.02, P);
  }
  B.colBox(0, 0.66, 0, 0.47, 1.32, 0.62);
  B.pop();
}

export function corkboard(B, rng, host, x, y, z, ry) {
  // board on a wall facing local +z
  B.pushTRS(x, y, z, ry);
  B.box('wood_peel', 0, 0, 0, 1.6, 1.0, 0.04, P);
  B.box('corkboard', 0, 0, 0.022, 1.5, 0.9, 0.004, P);
  for (let i = 0; i < 26; i++) {
    const bx = rng.f(-0.68, 0.68), by = rng.f(-0.38, 0.38), s = rng.f(0.05, 0.09);
    B.decal('graffiti', null, V3(bx - s, by - s / 2, 0.026), V3(s * 2, 0, 0), V3(0, s, 0), grafUV('butterfly'), { probe: true, offset: 0.001 });
  }
  for (let i = 0; i < 6; i++) { const bx = rng.f(-0.6, 0.6), by = rng.f(-0.3, 0.3); B.box('paper', bx, by, 0.026, rng.f(0.12, 0.22), rng.f(0.15, 0.3), 0.002, P); }
  B.pop();
}

// ---------------------------------------------------------------- filtration plant
export function sandFilter(B, rng, x, y, z, r = 0.8, h = 2.2) {
  B.cylinder('green_metal', x, y + 0.25, z, r, h, 20, P);
  const dome = new THREE.SphereGeometry(r, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.35, 1);
  B.pushTRS(x, y + 0.25 + h, z, 0); B.geo('green_metal', dome, { lm: false, collide: false, uvScale: 1 }); B.pop();
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.4; B.box('iron', x + Math.cos(a) * r * 0.8, y + 0.125, z + Math.sin(a) * r * 0.8, 0.12, 0.25, 0.12, P); }
  for (const yy of [0.35, h + 0.15]) B.cylinder('green_metal', x, y + yy, z, r + 0.03, 0.06, 20, P);
  // manhole + gauge
  const g = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14); g.rotateX(Math.PI / 2);
  B.pushTRS(x, y + 0.8, z + r, 0); B.geo('iron', g, { lm: false, collide: false, uvScale: 1 }); B.pop();
  gauge(B, x + r * 0.7, y + h - 0.1, z + r * 0.7, Math.PI / 4);
  B.col.length; B.pushTRS(x, y, z, 0); B.colBox(0, (h + 0.5) / 2, 0, r * 2, h + 0.5, r * 2); B.pop();
}

export function gauge(B, x, y, z, ry) {
  B.pushTRS(x, y, z, ry);
  const g = new THREE.CylinderGeometry(0.08, 0.08, 0.04, 16); g.rotateX(Math.PI / 2);
  B.geo('steel', g, P);
  const f = new THREE.CircleGeometry(0.068, 16); f.translate(0, 0, 0.021);
  B.geo('enamel_white', f, P);
  B.pushTRS(0, 0, 0.024, 0, 0, (x * 7.3 + z * 3.1) % 3); B.box('dark', 0, 0.025, 0, 0.006, 0.05, 0.002, P); B.pop();
  B.pop();
}

export function valveWheel(B, x, y, z, ry, r = 0.16) {
  B.pushTRS(x, y, z, ry);
  const g = new THREE.TorusGeometry(r, 0.014, 6, 16); B.geo('plastic_red', g, P);
  for (let i = 0; i < 4; i++) { B.push(new THREE.Matrix4().makeRotationZ(i * Math.PI / 4)); B.box('plastic_red', 0, 0, 0, r * 2, 0.02, 0.02, P); B.pop(); }
  B.pop();
}

export function pump(B, rng, x, y, z, ry) {
  B.pushTRS(x, y, z, ry);
  B.box('concrete', 0, 0.15, 0, 1.6, 0.3, 0.7, P);
  B.colBox(0, 0.5, 0, 1.6, 1.0, 0.7);
  const motor = new THREE.CylinderGeometry(0.24, 0.24, 0.7, 16); motor.rotateZ(Math.PI / 2); motor.translate(-0.35, 0.58, 0);
  B.geo('painted_metal', motor, P);
  for (let i = 0; i < 9; i++) { const g = new THREE.CylinderGeometry(0.26, 0.26, 0.015, 16); g.rotateZ(Math.PI / 2); g.translate(-0.62 + i * 0.07, 0.58, 0); B.geo('painted_metal', g, P); }
  const vol = new THREE.SphereGeometry(0.3, 14, 10); vol.scale(0.8, 1, 1); vol.translate(0.35, 0.6, 0);
  B.geo('green_metal', vol, P);
  B.box('painted_metal', -0.35, 0.33, 0, 0.5, 0.1, 0.4, P);
  B.pop();
}

export function pipeRun(B, pts, r = 0.08, mat = 'green_metal', flanges = true) {
  B.tube(mat, pts, r, 10);
  if (!flanges) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = a.distanceTo(b); const n = Math.floor(L / 1.6);
    for (let k = 1; k <= n; k++) {
      const p = a.clone().lerp(b, k / (n + 1));
      const d = b.clone().sub(a).normalize();
      B.tube(mat, [p.clone().addScaledVector(d, -0.02), p.clone().addScaledVector(d, 0.02)], r * 1.35, 10);
    }
  }
}

export function showerHead(B, x, y, z, facing) {
  // pipe down from ceiling along wall, head pointing into the room (facing = rotation of +z)
  B.pushTRS(x, y, z, facing);
  B.tube('steel', [V3(0, 0.6, 0.06), V3(0, 0, 0.06), V3(0, -0.05, 0.22)], 0.015, 6);
  const g = new THREE.ConeGeometry(0.07, 0.06, 12, 1, true); g.rotateX(Math.PI * 0.75); g.translate(0, -0.08, 0.26);
  B.geo('steel', g, P);
  valveWheel(B, 0, -0.75, 0.08, 0, 0.05);
  B.pop();
}

// ---------------------------------------------------------------- exterior
export function tree(B, rng, x, y, z, h = 9, leafy = true) {
  const trunk = [];
  let px = x, pz = z;
  const lean = [rng.f(-0.12, 0.12), rng.f(-0.12, 0.12)];
  for (let i = 0; i <= 6; i++) { const t = i / 6; trunk.push(V3(px + lean[0] * t * h, y + t * h * 0.62, pz + lean[1] * t * h)); }
  const r0 = 0.14 + h * 0.018;
  B.tube('bark', trunk, (t) => r0 * (1 - t * 0.65), 8, { collide: false });
  B.pushTRS(x, y, z, 0); B.colBox(0, 1.2, 0, r0 * 2, 2.4, r0 * 2); B.pop();
  const top = trunk[trunk.length - 1];
  const clusters = [];
  for (let k = 0; k < 7; k++) {
    const a = rng.f(0, 6.28), up = rng.f(0.35, 0.85);
    const start = trunk[rng.i(3, 5)];
    const L = rng.f(0.25, 0.45) * h;
    const end = start.clone().add(V3(Math.cos(a) * L * (1 - up), L * up, Math.sin(a) * L * (1 - up)));
    const mid = start.clone().lerp(end, 0.5).add(V3(rng.f(-0.3, 0.3), rng.f(0, 0.4), rng.f(-0.3, 0.3)));
    B.tube('bark', [start, mid, end], (t) => r0 * 0.45 * (1 - t * 0.7), 6, { collide: false });
    clusters.push(end, mid);
  }
  clusters.push(top);
  if (leafy) for (const c of clusters) leafCluster(B, rng, c.x, c.y, c.z, h * rng.f(0.14, 0.22));
}

export function leafCluster(B, rng, x, y, z, s) {
  for (let i = 0; i < 4; i++) {
    const ry = rng.f(0, 3.14), rx = rng.f(-0.6, 0.6);
    B.pushTRS(x + rng.f(-s, s) * 0.5, y + rng.f(-s, s) * 0.4, z + rng.f(-s, s) * 0.5, ry, rx, rng.f(-0.4, 0.4));
    const q = rng.f(0.8, 1.3) * s;
    B.quad('foliage', V3(-q, -q, 0), V3(2 * q, 0, 0), V3(0, 2 * q, 0), { lm: false, collide: false, uvWorld: false, uvScale: 1 / (2 * q), color: [rng.f(0.8, 1.15), rng.f(0.85, 1.15), rng.f(0.75, 1), 0.6] });
    B.pop();
  }
}

export function weeds(B, rng, x, y, z, s = 0.5, n = 3) {
  for (let i = 0; i < n; i++) {
    B.pushTRS(x + rng.f(-s, s) * 0.4, y, z + rng.f(-s, s) * 0.4, rng.f(0, 3.14));
    const w = s * rng.f(0.6, 1.2), h = s * rng.f(0.5, 1.1);
    const cell = rng.i(0, 3);
    const uv = [cell * 0.25, 0, cell * 0.25 + 0.25, 1];
    B.mesh('weeds', [-w, 0, 0, w, 0, 0, -w, h, 0, w, h, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [uv[0], 0, uv[2], 0, uv[0], 1, uv[2], 1], [0, 1, 3, 0, 3, 2], { lm: false, collide: false, color: [rng.f(0.8, 1.2), rng.f(0.8, 1.1), rng.f(0.7, 1), 0.8] });
    B.pop();
  }
}

export function litter(B, rng, x, y, z, s = 1) {
  // flat leaf/twig scatter decal on the ground
  B.pushTRS(x, y + 0.006 + rng.f(0, 0.004), z, rng.f(0, 6.28));
  const cell = rng.i(0, 3); const u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5;
  B.mesh('litter', [-s, 0, -s, s, 0, -s, -s, 0, s, s, 0, s], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [u0, v0, u0 + 0.5, v0, u0, v0 + 0.5, u0 + 0.5, v0 + 0.5], [0, 2, 3, 0, 3, 1], { lm: false, collide: false, color: [1, 1, 1, 0] });
  B.pop();
}

export function fence(B, rng, a, b, h = 2.2, opts = {}) {
  const L = a.distanceTo(b), n = Math.max(1, Math.round(L / 2.5));
  const d = b.clone().sub(a).normalize();
  for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); B.cylinder('steel', p.x, 0, p.z, 0.03, h + 0.05, 6, P); }
  B.tube('steel', [V3(a.x, h, a.z), V3(b.x, h, b.z)], 0.02, 4);
  // mesh panel (sags in places)
  const sag = opts.sag ?? 0;
  const g = new THREE.PlaneGeometry(L, h - 0.1, Math.ceil(L), 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = (p.getX(i) + L / 2) / L; p.setZ(i, Math.sin(t * Math.PI) * sag * (p.getY(i) / h + 0.5)); p.setY(i, p.getY(i) - Math.sin(t * Math.PI) * sag * 0.6 * (p.getY(i) / h + 0.5)); }
  g.computeVertexNormals();
  const ang = Math.atan2(-d.z, d.x);
  B.pushTRS((a.x + b.x) / 2, (h - 0.1) / 2 + 0.05, (a.z + b.z) / 2, ang);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 0.5, uv.getY(i) * h / 0.5);
  B.geo('chainlink', g, { lm: false, collide: false });
  B.colQuad(V3(-L / 2, -h / 2, 0), V3(L / 2, -h / 2, 0), V3(L / 2, h / 2, 0), V3(-L / 2, h / 2, 0));
  B.pop();
}

// generic boxy van (rusted, flat tyres)
export function van(B, rng, x, y, z, ry) {
  B.pushTRS(x, y, z, ry, 0, 0.03);
  const L = 4.3, W = 1.9, H = 2.05;
  const m = 'van';
  // body
  B.box(m, -0.3, 0.45 + (H - 0.45) / 2, 0, L - 0.9, H - 0.45, W, P);
  // cab with sloped windscreen
  const cab = new THREE.BufferGeometry();
  const xf = L / 2 - 0.75, xn = L / 2;
  const vtx = [[xf, 0.45, -W / 2], [xn, 0.45, -W / 2], [xn, 1.15, -W / 2], [xn - 0.45, 1.85, -W / 2], [xf, 1.85, -W / 2]];
  const shape = new THREE.Shape(vtx.map(v => new THREE.Vector2(v[0], v[1])));
  const ex = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false }); ex.translate(0, 0, -W / 2);
  B.geo(m, ex, { lm: false, collide: false, uvScale: 0.5 });
  // windows (dark glass)
  B.pushTRS(xn - 0.225, 1.5, 0, 0, 0, -0.785 + Math.PI / 2 - 0.785);
  B.pop();
  B.box('plastic_dark', xn - 0.2, 1.5, 0, 0.02, 0.5, W - 0.2, P);
  for (const s of [-1, 1]) B.box('plastic_dark', xf + 0.35, 1.45, s * (W / 2 + 0.005), 0.55, 0.45, 0.01, P);
  // bumper, lights
  B.box('steel', xn + 0.05, 0.5, 0, 0.1, 0.15, W + 0.05, P);
  for (const s of [-1, 1]) B.box('enamel_white', xn + 0.01, 0.85, s * (W / 2 - 0.25), 0.02, 0.15, 0.2, P);
  // wheels (flat)
  for (const wx of [-L / 2 + 0.85, L / 2 - 0.8]) for (const s of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.34, 0.34, 0.2, 14); g.rotateX(Math.PI / 2); g.scale(1, 0.85, 1);
    B.pushTRS(wx, 0.29, s * (W / 2 - 0.05), 0); B.geo('tyre', g, P); B.pop();
  }
  B.box('dark', 0, 0.3, 0, L - 0.4, 0.3, W - 0.3, P);
  B.colBox(0, 1.0, 0, L, 2.0, W);
  B.pop();
}

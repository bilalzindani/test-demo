// Library of procedural props. Every prop is built in a local frame (pushTRS)
// and lit by the irradiance probes (lm:false). Big ones get collision boxes.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from '../map/builder.js';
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
  B.geo(rng.pick(['can', 'can', 'plastic_red', 'enamel_blue']), g, { lm: false, collide: false, uvScale: 1 });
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


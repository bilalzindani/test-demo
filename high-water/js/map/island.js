// Marrow island: the shape of the ground. Pure data + maths, shared by the game, the bots and the light baker.
// x = east, z = south, metres. Height 0 = the sea at the start of a match.
import { clamp, smoothstep, vnoise3 } from '../core/rng.js';

export const N = 641, HALF = 320;                       // height samples, one per metre
export const SUN_DIR = (() => { const e = 18 * Math.PI / 180, b = 238 * Math.PI / 180; return [Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e)]; })(); // late sun in the west-south-west

// coastline, clockwise from the north: x, z, how cliffy (0 beach .. 1 cliff)
const COAST = [[-40, -262, 0.9], [30, -250, 0.6], [92, -238, 0.5], [150, -256, 0.8], [203, -266, 1], [240, -240, 1], [231, -196, 1], [194, -152, 0.6], [206, -98, 0.35], [231, -52, 0.3], [226, -14, 0.1], [207, 14, 0.05], [204, 44, 0.05], [208, 78, 0.05], [230, 102, 0.15], [238, 134, 0.4], [206, 182, 0.2], [152, 220, 0], [82, 237, 0], [12, 231, 0.05], [-48, 250, 0.4], [-108, 268, 0.8], [-170, 262, 1], [-226, 228, 1], [-256, 172, 1], [-238, 112, 0.8], [-206, 62, 0.2], [-226, 10, 0.3], [-250, -48, 0.7], [-240, -108, 0.8], [-202, -166, 0.6], [-164, -216, 0.7], [-108, -248, 1]];
function spline(P, per) { const out = [], n = P.length; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n]; for (let k = 0; k < per; k++) { const t = k / per, t2 = t * t, t3 = t2 * t; out.push([0, 1, 2].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } } return out; }
export const COASTLINE = spline(COAST, 8);

// hills: x, z, height of the top, flat radius, foot radius
export const HILLS = [
  { id: 'town', x: 84, z: 40, h: 13, r0: 40, r1: 130 },
  { id: 'light', name: 'Lantern Head', x: 213, z: -230, h: 24.5, r0: 15, r1: 74 },
  { id: 'church', name: 'St Brannock’s', x: 104, z: -122, h: 26, r0: 24, r1: 100 },
  { id: 'farm', name: 'Tower Farm', x: -132, z: -30, h: 27, r0: 34, r1: 112 },
  { id: 'quarry', name: 'The Quarry', x: -66, z: -186, h: 26.5, r0: 42, r1: 92 },
  { id: 'mast', name: 'Mast Hill', x: -12, z: 142, h: 28, r0: 13, r1: 108 },
  { id: 'fort', name: 'Grim Battery', x: -196, z: 176, h: 29, r0: 40, r1: 112 },
];
// places shown on the map
export const PLACES = [
  ['Marrow Street', 150, 40], ['The Baths', 52, 44], ['Quay', 214, 44], ['Tern Beach', 96, 214], ['Chalets', 66, 196], ['Holt Wood', -10, -78], ['Camp', -96, 214], ['Boatyard', 214, 118], ['Allotments', 60, -30],
];

// ---- roads: points, half width, layer (9 asphalt, 7 gravel, 3 earth, 10 setts)
export const ROADS = [
  { id: 'marrow', w: 3.6, layer: 9, pts: [[199, 40], [180, 40], [150, 40], [120, 40], [98, 40]] },
  { id: 'west', w: 2.6, layer: 9, pts: [[98, 40], [92, 28], [84, 12], [60, 4], [24, -2], [-20, -4], [-60, -10], [-92, -20], [-112, -22]] },
  { id: 'quay', w: 4.6, layer: 10, pts: [[199, -14], [197, 10], [197, 40], [197, 70], [201, 96], [212, 116]] },
  { id: 'baths', w: 2.2, layer: 9, pts: [[60, 4], [40, 12], [24, 24], [14, 38], [12, 48]] },
  { id: 'church', w: 2.4, layer: 9, pts: [[126, 40], [126, 20], [124, -4], [118, -40], [108, -70], [104, -94]] },
  { id: 'light', w: 1.9, layer: 7, pts: [[112, -96], [132, -128], [150, -160], [172, -190], [196, -214], [206, -222]] },
  { id: 'fort', w: 2.2, layer: 7, pts: [[-112, -22], [-124, 8], [-132, 50], [-140, 96], [-158, 134], [-176, 158]] },
  { id: 'south', w: 2.0, layer: 7, pts: [[92, 60], [84, 92], [72, 130], [62, 168], [52, 190]] },
  { id: 'camp', w: 1.8, layer: 3, pts: [[52, 190], [16, 206], [-34, 214], [-70, 210], [-110, 206], [-150, 190], [-176, 170]] },
  { id: 'mast', w: 1.6, layer: 3, pts: [[72, 130], [44, 122], [16, 128], [-6, 138]] },
  { id: 'quarry', w: 2.0, layer: 7, pts: [[-112, -40], [-104, -80], [-84, -120], [-58, -150], [-50, -172], [-56, -190]] },
  { id: 'wood', w: 1.3, layer: 3, pts: [[104, -94], [70, -92], [30, -84], [-14, -86], [-54, -100], [-84, -120]] },
];
// ---- flat plots: x, z, half extents, rotation, height above the ground there (or fixed y), layer under the building
export const PADS = [];
export function pad(id, x, z, hx, hz, ry = 0, o = {}) { const p = { id, x, z, hx, hz, ry, c: Math.cos(ry), s: Math.sin(ry), soft: o.soft ?? 5, y: o.y, dy: o.dy ?? 0, layer: o.layer ?? -1 }; PADS.push(p); return p; }

// ---- noise
const fbm = (x, z, o) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * (vnoise3(x * f + 31.7 * i, 3.1 * i, z * f - 17.3 * i) * 2 - 1); a *= 0.5; f *= 2.07; } return s; };

export class Terrain {
  constructor() { this.h = new Float32Array(N * N); this.splat = new Uint8Array(N * N * 4); this.grass = new Uint8Array(N * N); this.coast = null; }
  at(i, j) { return this.h[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)]; }
  // exact height of the drawn surface: the two triangles of every metre square
  height(x, z) {
    const fx = clamp(x + HALF, 0, N - 1.001), fz = clamp(z + HALF, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i, h = this.h;
    const a = h[k], b = h[k + 1], c = h[k + N], d = h[k + N + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  normal(x, z, out = [0, 1, 0]) { const e = 0.7, dx = this.height(x + e, z) - this.height(x - e, z), dz = this.height(x, z + e) - this.height(x, z - e), l = Math.hypot(dx, 2 * e, dz); out[0] = -dx / l; out[1] = 2 * e / l; out[2] = -dz / l; return out; }
  slope(x, z) { const n = this.normal(x, z); return Math.sqrt(Math.max(0, 1 - n[1] * n[1])) / Math.max(n[1], 1e-3); }
  coastDist(x, z) { const fx = clamp((x + HALF) / 4, 0, 159.99), fz = clamp((z + HALF) / 4, 0, 159.99), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, c = this.coast, k = j * 161 + i; return (c[k] * (1 - u) + c[k + 1] * u) * (1 - v) + (c[k + 161] * (1 - u) + c[k + 162] * u) * v; }
}

function coastField() { // signed distance (positive inland) and cliffiness on a 4 m grid
  const D = new Float32Array(161 * 161), C = new Float32Array(161 * 161), P = COASTLINE, n = P.length;
  for (let j = 0; j < 161; j++) for (let i = 0; i < 161; i++) {
    const x = i * 4 - HALF, z = j * 4 - HALF; let best = 1e9, cl = 0, inside = false, ws = 0, cs = 0;
    for (let k = 0, m = n - 1; k < n; m = k++) {
      const a = P[m], b = P[k], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)), dx = x - a[0] - ex * t, dz = z - a[1] - ez * t, d = dx * dx + dz * dz;
      if (d < best) { best = d; cl = a[2] + (b[2] - a[2]) * t; } const w = 1 / (d * d + 400); ws += w; cs += w * (a[2] + (b[2] - a[2]) * t);
      if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    const k = j * 161 + i; D[k] = Math.sqrt(best) * (inside ? 1 : -1); C[k] = clamp(cs / ws);
  }
  return [D, C];
}
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function resample(pts, step) { // evenly spaced smooth line through the points
  const P = pts, out = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], L = Math.hypot(c[0] - b[0], c[1] - b[1]), n = Math.max(1, Math.round(L / step)); for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } } out.push(P[P.length - 1].slice(0, 2)); return out;
}

export function buildTerrain() {
  const T = new Terrain(), H = T.h, [D, C] = coastField(); T.coast = D; T.cliff = C;
  const bil = (F, x, z) => { const fx = clamp((x + HALF) / 4, 0, 159.99), fz = clamp((z + HALF) / 4, 0, 159.99), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * 161 + i; return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + 161] * (1 - u) + F[k + 162] * u) * v; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i - HALF, z = j - HALF, n1 = fbm(x / 58, z / 58, 4), n2 = fbm(x / 17 + 9, z / 17, 3); let d = bil(D, x, z) + n2 * 5 + n1 * 5; const c = smoothstep(0.25, 0.75, bil(C, x, z) + n1 * 0.18);
    // two profiles: a beach that shelves gently, and a cliff
    const beach = d < 0 ? Math.max(-10, d * 0.085) : d < 26 ? d * 0.075 : 1.95 + 6.6 * (1 - Math.exp(-(d - 26) / 34));
    const ct = 11 + n1 * 5; const cliff = d < -7 ? Math.max(-14, -3.5 + (d + 7) * 0.22) : d < 0 ? -3.5 + (d + 7) * 0.62 : 0.84 + ct * smoothstep(0, 11 + n2 * 4, d) + Math.max(0, d - 9) * 0.012;
    let y = beach + (cliff - beach) * c;
    if (d > 0) y += n1 * 1.7 * smoothstep(10, 60, d);
    for (const h of HILLS) { const dx = x - h.x, dz = z - h.z, r = Math.hypot(dx, dz) * (1 + n1 * 0.16); if (r < h.r1) { const w = ease(1 - clamp((r - h.r0) / (h.r1 - h.r0))) * smoothstep(-2, h.id === 'light' || h.id === 'fort' ? 15 : 34, d); y += (h.h - y) * w; } }
    if (d > 6) y += (n2 * 0.55 + fbm(x / 5, z / 5, 2) * 0.10) * smoothstep(6, 20, d);
    // quarry: an amphitheatre cut into the hill, benches on three sides, open to the south
    { const qx = x + 58, qz = z + 196, a = Math.atan2(qx, qz), r = Math.hypot(qx, qz * 1.12) + n2 * 2.6 + n1 * 2; const mouth = smoothstep(0.75, 0.2, Math.abs(a)); const R = 37 + mouth * 40; if (r < R + 14) { const f0 = 10.2 + fbm(x / 9, z / 9, 2) * 0.35; const b1 = smoothstep(21, 24, r) * 7.2, b2 = smoothstep(31, 34.5, r) * 9.4; const pit = f0 + (b1 + b2) * (1 - mouth) + mouth * smoothstep(20, 74, r) * 3.5; const k = smoothstep(R + 12, R - 2, r); y = Math.min(y, y + (pit - y) * k); } }
    H[j * N + i] = y;
  }
  // the harbour basin is dredged square with the quay wall
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i - HALF, z = j - HALF; if (x > 196 && x < 262 && z > -24 && z < 104) { const k = j * N + i; if (x > 203.5) H[k] = Math.min(H[k], -3.6 + smoothstep(84, 102, z) * 4 + smoothstep(-8, -24, z) * 4.4); } }
  const get = (x, z) => T.height(x, z);
  // ---- roads: an even gradient lengthways, flat across
  const paint = (i, j, layer, a) => { const k = (j * N + i) * 4; if (a * 255 > T.splat[k + 1]) { T.splat[k] = layer; T.splat[k + 1] = Math.round(a * 255); } };
  T.roads = [];
  for (const r of ROADS) {
    const L = resample(r.pts, 1.5), ys = L.map(p => get(p[0], p[1])); for (let it = 0; it < 26; it++) { const q = ys.slice(); for (let i = 1; i < ys.length - 1; i++) ys[i] = (q[i - 1] + q[i] * 2 + q[i + 1]) / 4; }
    if (r.id === 'marrow') { const a = 2.25, b = 13; ys.forEach((_, i) => { const x = L[i][0]; ys[i] = x > 188 ? a : a + (b - a) * smoothstep(188, 104, x); }); }
    if (r.id === 'quay') ys.forEach((_, i) => { const z = L[i][1]; ys[i] = 2.25 + smoothstep(92, 116, z) * 0.6; });
    const W = new Float32Array(N * N), acc = new Float32Array(N * N), near = new Float32Array(N * N).fill(1e9), out = r.w + 7;
    for (let q = 0; q < L.length; q++) { const [x, z] = L[q]; for (let j = Math.max(0, Math.floor(z + HALF - out)); j <= Math.min(N - 1, z + HALF + out); j++) for (let i = Math.max(0, Math.floor(x + HALF - out)); i <= Math.min(N - 1, x + HALF + out); i++) { const d = Math.hypot(i - HALF - x, j - HALF - z); if (d > out) continue; const w = 1 / (d * d * d + 0.2), k = j * N + i; W[k] += w; acc[k] += w * ys[q]; if (d < near[k]) near[k] = d; } }
    for (let k = 0; k < N * N; k++) if (W[k] > 0) { const t = 1 - smoothstep(r.w + 0.4, out, near[k]); H[k] += (acc[k] / W[k] - H[k]) * t; paint(k % N, (k / N) | 0, r.layer, smoothstep(r.w + 0.9, r.w - 0.6, near[k])); }
    T.roads.push({ ...r, line: L.map((p, i) => [p[0], ys[i], p[1]]) });
  }
  // ---- plots
  for (const p of PADS) {
    if (p.y === undefined) { let s = 0, n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { s += get(p.x + p.c * a * p.hx * 0.8 + p.s * b * p.hz * 0.8, p.z - p.s * a * p.hx * 0.8 + p.c * b * p.hz * 0.8); n++; } p.y = s / n; }
    p.y += p.dy; const R = Math.hypot(p.hx, p.hz) + p.soft;
    for (let j = Math.max(0, Math.floor(p.z + HALF - R)); j <= Math.min(N - 1, p.z + HALF + R); j++) for (let i = Math.max(0, Math.floor(p.x + HALF - R)); i <= Math.min(N - 1, p.x + HALF + R); i++) {
      const dx = i - HALF - p.x, dz = j - HALF - p.z, lx = Math.abs(dx * p.c - dz * p.s) - p.hx, lz = Math.abs(dx * p.s + dz * p.c) - p.hz, d = lx > 0 && lz > 0 ? Math.hypot(lx, lz) : Math.max(lx, lz); if (d > p.soft) continue;
      const k = j * N + i; H[k] += (p.y - H[k]) * (1 - smoothstep(0.8, p.soft, d)); if (p.layer >= 0) paint(i, j, p.layer, smoothstep(1.2, -0.6, d + (vnoise3(i * 0.7, 1, j * 0.7) - 0.5) * 1.6)); if (d < 0.4) T.grass[k] = 1;
    }
  }
  for (const h of HOLES) for (let j = Math.ceil(h.z0 + HALF); j <= h.z1 + HALF; j++) for (let i = Math.ceil(h.x0 + HALF); i <= h.x1 + HALF; i++) H[j * N + i] = Math.min(H[j * N + i], h.y);
  return T;
}
export const HOLES = [];                                // cellars and pools: the ground is lowered under them

// what covers the ground: up to two layers per sample. splat = [road/plot layer, its weight, natural layer A | B<<4, mix A->B]
export function paintGround(T) {
  const S = T.splat, G = T.grass;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i - HALF, z = j - HALF, y = T.h[k], nx = T.at(i + 1, j) - T.at(i - 1, j), nz = T.at(i, j + 1) - T.at(i, j - 1), sl = Math.hypot(nx, nz) / 2, n = fbm(x / 23, z / 23, 3), n2 = fbm(x / 6 + 50, z / 6, 2);
    let a = 0, b = 11, m = smoothstep(-0.15, 0.4, n + n2 * 0.4); // turf <-> heath
    const wood = woodland(x, z); if (wood > 0.05) { a = m > 0.5 ? 11 : 0; b = 2; m = smoothstep(0.1, 0.5, wood + n2 * 0.25); }
    const beachy = smoothstep(2.6, 1.5, y + n * 0.9 + n2 * 0.3); if (beachy > 0) { if (beachy < 1) { a = 0; b = 4; m = beachy; } else { a = 4; b = 5; m = smoothstep(0.0, 0.35, n + n2 * 0.5 + smoothstep(0.9, -0.2, y) * 0.35); } }
    if (y < -0.35 + n2 * 0.4) { a = b === 5 && m > 0.5 ? 5 : 4; b = 8; m = smoothstep(-0.1, 0.35, n2 + n + smoothstep(-0.4, -2.5, y) * 0.4); }
    const rock = smoothstep(0.75, 1.15, sl + n2 * 0.25); if (rock > 0) { if (rock < 0.5) { a = m > 0.5 ? b : a; b = 6; m = rock; } else { b = 6; m = rock; } }
    { const q = Math.hypot(x + 58, (z + 196) * 1.12); if (q < 50 && y < 24 && sl < 0.9) { a = 3; b = 7; m = smoothstep(-0.2, 0.3, n + n2 * 0.6); } }
    const p = k * 4; S[p + 2] = a | (b << 4); S[p + 3] = Math.round(clamp(m) * 255);
    // how much grass grows: 0 none .. 255 thick
    const cover = (l) => ({ 0: 1, 11: 0.95, 2: 0.62, 3: 0.12, 1: 0.45 })[l] ?? 0;
    let g = cover(a) * (1 - m) + cover(b) * m; g *= 1 - S[p + 1] / 255; if (G[k]) g = 0; g *= smoothstep(0.95, 0.6, sl) * smoothstep(1.7, 2.9, y + n2 * 0.5) * (1 - 0.38 * wood); G[k] = Math.round(clamp(g * (0.62 + 0.5 * smoothstep(-0.35, 0.35, n))) * 255);
  }
}
// woods: soft-edged ellipses  x, z, rx, rz
export const WOODS = [[-12, -74, 62, 40], [40, -160, 44, 34], [-112, -118, 34, 30], [-60, 62, 46, 34], [34, 88, 26, 24], [160, -96, 24, 34], [-150, 118, 16, 34], [118, 122, 34, 26]];
export function woodland(x, z) { let m = 0; for (const w of WOODS) { const d = Math.hypot((x - w[0]) / w[2], (z - w[1]) / w[3]); if (d < 1.25) m = Math.max(m, smoothstep(1.25, 0.7, d + (vnoise3(x / 14, 5, z / 14) - 0.5) * 0.5)); } return m; }

// ---- the tide. The gale heaps water up on one side of the island, so the same tide floods one shore metres before the other.
export const SETUP = 0.0135;                             // metres of extra depth per metre downwind
export function seaLevel(level, wind, x, z) { return level + (wind[0] * x + wind[1] * z) * SETUP * (1 - smoothstep(330, 900, Math.hypot(x, z))); }

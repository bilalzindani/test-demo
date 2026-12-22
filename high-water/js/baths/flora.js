// Things that grew or blew in: ivy, fallen leaves, scanned ferns, grasses and trees.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from '../map/builder.js';

const P = { lm: false, collide: false };
const cell = (c, flip) => { const u = (c % 2) / 2, v = 0.5 - Math.floor(c / 2) / 2; return flip ? [u + 0.5, v, u, v + 0.5] : [u, v, u + 0.5, v + 0.5]; };

// one alpha-cut card; o centre, U/V half extents, a = [root sway, tip sway]
function card(B, mat, o, U, V, c, flip, a, tint) {
  const [u0, v0, u1, v1] = cell(c, flip), n = new THREE.Vector3().crossVectors(U, V).normalize(); const p = [o.clone().sub(U).sub(V), o.clone().add(U).sub(V), o.clone().add(U).add(V), o.clone().sub(U).add(V)];
  B.mesh(mat, p.flatMap(q => [q.x, q.y, q.z]), [n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z], [u0, v0, u1, v0, u1, v1, u0, v1], [0, 1, 2, 0, 2, 3], { ...P, color: (_, i) => [tint, tint, tint, i < 2 ? a[0] : a[1]] });
}

// ivy climbing a wall. o = foot on the wall, u along the wall, n out of it; clear(s, y) keeps it off openings
export function climbIvy(B, rng, o, u, n, H, spread, density = 1, clear = () => true) {
  const up = V3(0, 1, 0), at = (s, y, d) => o.clone().addScaledVector(u, s).addScaledVector(up, y).addScaledVector(n, d);
  const vine = (s, y, dir, len, r, depth) => {
    const pts = [at(s, y, 0.015)]; let L = 0; while (L < len && y < H) {
      const st = 0.14; dir += rng.g(0, 0.16) - dir * 0.05; s += Math.sin(dir) * st; y += Math.cos(dir) * st; L += st; if (Math.abs(s) > spread * 1.5 || y < 0.05) break; if (!clear(s, y)) { dir = -dir - 0.4 * Math.sign(dir || 1); s += Math.sin(dir) * st; if (!clear(s, y)) break; }
      pts.push(at(s, y, 0.015 + 0.01 * rng.next())); const f = Math.min(1, (len - L) / (len * 0.35)), e = density * (0.35 + 0.65 * f);
      for (let k = 0; k < 2; k++) if (rng.chance(0.62 * e)) {
        const sz = rng.f(0.15, 0.27) * (0.55 + 0.45 * f), a = rng.f(-0.9, 0.9), tilt = rng.f(0.05, 0.5), ss = s + rng.g(0, 0.13), yy = y + rng.g(0, 0.10); if (!clear(ss, yy)) continue;
        const U = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).multiplyScalar(sz), Vv = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, -Math.sin(a)).multiplyScalar(Math.cos(tilt)).addScaledVector(n, -Math.sin(tilt)).multiplyScalar(sz);
        card(B, 'ivy', at(ss, yy, 0.05 + rng.f(0, 0.09)), U, Vv, f > 0.6 ? rng.pick([0, 1, 0]) : rng.pick([1, 3]), rng.chance(0.5), [0.12, 0.04], rng.f(0.7, 1.12));
      }
      if (depth < 2 && rng.chance(0.055)) vine(s, y, dir + rng.pick([-1, 1]) * rng.f(0.5, 1.1), len * rng.f(0.3, 0.6), r * 0.6, depth + 1);
    }
    if (pts.length > 2) B.tube('wood_raw', pts, (t) => r * (1 - 0.75 * t), 5, { color: [0.55, 0.48, 0.4, 0.4] });
  };
  const N = Math.round(spread * 3.2 * density) + 1; for (let i = 0; i < N; i++) vine(rng.f(-spread, spread), 0, rng.f(-0.5, 0.5), H * rng.f(0.35, 1.15), rng.f(0.008, 0.02), 0);
}

// ivy trailing down from an edge a -> b
export function hangIvy(B, rng, a, b, n, lmin, lmax, per = 5) {
  const L = a.distanceTo(b), N = Math.round(L * per); for (let i = 0; i < N; i++) {
    const p = a.clone().lerp(b, (i + rng.next()) / N), len = lmin + (lmax - lmin) * Math.pow(rng.next(), 1.7), pts = [p.clone().add(V3(0, 0.05, 0))]; let y = 0, ph = rng.f(0, 6.28); const yaw = Math.atan2(n.x, n.z) + rng.f(-1.3, 1.3);
    while (y < len) { const s = rng.f(0.17, 0.26), t = y / Math.max(len, 0.01), q = p.clone().add(V3(Math.sin(ph + y * 2.1) * 0.05 * t, -y - s * 0.7, Math.cos(ph + y * 1.7) * 0.05 * t)), ry = yaw + rng.f(-0.7, 0.7); card(B, 'ivy', q, V3(Math.cos(ry), 0, -Math.sin(ry)).multiplyScalar(s * 0.75), V3(rng.f(-0.03, 0.03), s, rng.f(-0.03, 0.03)), y < 0.5 ? rng.pick([0, 1]) : 2, rng.chance(0.5), [Math.min(1, 0.25 + t), Math.min(0.9, 0.1 + t)], rng.f(0.7, 1.1)); pts.push(q); y += s * 1.35; }
    B.tube('wood_raw', pts, 0.005, 4, { color: [0.5, 0.45, 0.35, 0] });
  }
}

// fallen leaves lying flat. floor(x, z) -> height, or null to skip the spot
export function leaves(B, rng, x, z, rx, rz, n, floor, o = {}) {
  for (let i = 0; i < n; i++) {
    const a = rng.f(0, 6.283), r = Math.pow(rng.next(), o.pow ?? 0.7), wx = x + Math.cos(a) * r * rx, wz = z + Math.sin(a) * r * rz, y = floor(wx, wz); if (y == null) continue;
    const s = rng.f(0.22, 0.42) * (o.s || 1), ry = rng.f(0, 6.283), U = V3(Math.cos(ry), rng.f(-0.05, 0.05), Math.sin(ry)).multiplyScalar(s), Vv = V3(Math.sin(ry), rng.f(-0.05, 0.05), -Math.cos(ry)).multiplyScalar(s);
    card(B, 'litter', V3(wx, y + 0.006 + rng.f(0, 0.012), wz), U, Vv, r < 0.45 ? rng.pick([0, 0, 1]) : rng.pick([1, 2, 2, 3]), false, [0, 0], rng.f(0.6, 1.1));
  }
}

const FERN = ['fern_a', 'fern_b', 'fern_c', 'fern_d'], TALL = ['grass_tall_a', 'grass_tall_b', 'grass_tall_c'], MID = ['grass_mid_a', 'grass_mid_b', 'grass_large_a'], DRY = ['dry_b', 'dry_c', 'dry_d', 'dry_e'], WEED = ['weed_a', 'weed_b', 'weed_c', 'celandine_a', 'celandine_b'], NETTLE = ['nettle_a', 'nettle_b', 'nettle_c'];
export const KINDS = { fern: [FERN, 0.8, 1.7], tall: [TALL, 1.5, 3.2], mid: [MID, 1.2, 2.2], dry: [DRY, 1.1, 2.0], weed: [WEED, 1.4, 2.6], nettle: [NETTLE, 3.2, 5.2] };
const tone = { fern: [1, 1, 1], tall: [0.9, 0.95, 0.85], mid: [0.9, 0.95, 0.85], dry: [1, 1, 1], weed: [0.95, 1, 0.95], nettle: [0.95, 1, 0.95] };
export function plant(B, rng, kind, x, y, z, k = 1) {
  const [ids, a, b] = KINDS[kind], g = rng.f(0.72, 1.1), t = tone[kind], s = rng.f(a, b) * k; B.model(rng.pick(ids), { x, y: y - 0.015, z, ry: rng.f(0, 6.283), rx: rng.f(-0.12, 0.12), rz: rng.f(-0.12, 0.12), s, tint: t.map(v => v * g), far: kind === 'fern' || kind === 'nettle' ? 34 : 24 });
}
// scatter over an ellipse; mix = {fern: 3, tall: 5, ...} counts
export function growth(B, rng, x, z, rx, rz, mix, floor, k = 1) {
  for (const [kind, n] of Object.entries(mix)) for (let i = 0; i < n; i++) { const a = rng.f(0, 6.283), r = Math.sqrt(rng.next()), wx = x + Math.cos(a) * r * rx, wz = z + Math.sin(a) * r * rz, y = floor(wx, wz); if (y != null) { plant(B, rng, kind, wx, y, wz, k); if (kind === 'tall') grass(B, rng, wx + rng.f(-0.15, 0.15), y, wz + rng.f(-0.15, 0.15), 0.75 * k); } }
}

// tufts of long grass: two crossed cards each, shaded like the ground they stand on
export function grass(B, rng, x, y, z, s = 1, kind = null) {
  const c = kind ?? rng.pick([0, 0, 1, 2, 3]), h = [0.52, 0.62, 0.58, 0.46][c] * s * rng.f(0.8, 1.25), a = rng.f(0, 3.14), t = rng.f(0.72, 1.12), warm = rng.f(0.9, 1.15);
  for (let k = 0; k < 2; k++) {
    const b = a + k * 1.57 + rng.f(-0.3, 0.3), ux = Math.cos(b) * h * 0.5, uz = Math.sin(b) * h * 0.5, lx = rng.f(-0.12, 0.12) * h, lz = rng.f(-0.12, 0.12) * h, u0 = (c % 2) / 2 + 0.003, v0 = 0.5 - Math.floor(c / 2) / 2 + 0.004, f = rng.chance(0.5), ua = f ? u0 + 0.494 : u0, ub = f ? u0 : u0 + 0.494;
    B.mesh('grass', [x - ux, y - 0.03, z - uz, x + ux, y - 0.03, z + uz, x + ux + lx, y + h, z + uz + lz, x - ux + lx, y + h, z - uz + lz], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [ua, v0, ub, v0, ub, v0 + 0.492, ua, v0 + 0.492], [0, 1, 2, 0, 2, 3], { ...P, color: (_, i) => [t * warm, t, t * 0.9, i < 2 ? 0 : 0.75] });
  }
}
// a meadow: tufts gather in drifts. dens(x, z) thins it out, floor gives the height or null
export function meadow(B, rng, x0, x1, z0, z1, per, floor, s = 1) {
  const w = [0, 1, 2, 3].map(() => [rng.f(0.25, 0.6), rng.f(0.25, 0.6), rng.f(0, 6)]), n = Math.round((x1 - x0) * (z1 - z0) * per);
  for (let i = 0; i < n; i++) { const x = rng.f(x0, x1), z = rng.f(z0, z1), d = 0.5 + 0.19 * w.reduce((q, [a, b, p], k) => q + Math.sin((k % 2 ? a * x + b * z : a * x - b * z) * 1.3 + p), 0); if (rng.next() > d * d * 1.7) continue; const y = floor(x, z); if (y != null) grass(B, rng, x, y, z, s * (0.7 + 0.5 * d), d > 0.62 ? rng.pick([0, 1, 1, 2]) : rng.pick([0, 3, 3, 2])); }
}

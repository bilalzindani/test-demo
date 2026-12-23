// Skiffs with an outboard motor. They lie along the waterline, float up with the tide and are washed inland by it.
// Like the rest of the match: no drawing or sound, only `events`.
import { clamp } from '../core/rng.js';
import { SU } from './space.js';

const G = 9.81, lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
// the hull: half length, half width, how deep it sits, top of the side amidships; the seat and where the motor hangs. Bow is -z
export const HULL = { L: 2.35, W: 0.84, draft: 0.19, side: 0.60, seat: [0.20, 0.155, 1.33], motor: [0, 0.62, 2.36], hp: 240 };
const PROBES = [[0, -1.75], [0, 1.75], [-0.62, 0.1], [0.62, 0.1]], BALLS = [[-1.62, 0.52], [-0.6, 0.74], [0.6, 0.78], [1.68, 0.70]];
// the long waves of the sea shader, for things that ride on them. w: { x, z: wind; a: strength; t: time }
const W = [[0.0, 31, 0.34], [0.5, 19, 0.20], [-0.62, 13.5, 0.14], [0.95, 8.3, 0.075], [-1.1, 6.1, 0.05], [0.2, 4.2, 0.034]].map(([a, L, h]) => ({ c: Math.cos(a), s: Math.sin(a), k: 2 * Math.PI / L, w: Math.sqrt(G * 2 * Math.PI / L), h }));
export function swell(w, x, z, depth) {
  const a = w.a * lerp(0.10, 1, sm(0.2, 7, depth)); if (a < 0.002) return 0; let px = x, pz = z, y = 0; for (let n = 0; n < 2; n++) { let ox = 0, oz = 0; y = 0; for (const q of W) { const dx = q.c * w.x - q.s * w.z, dz = q.s * w.x + q.c * w.z, ph = (dx * px + dz * pz) * q.k - q.w * w.t, h = q.h * a, s = Math.sin(ph) * h * 0.85; y += h * Math.cos(ph); ox -= dx * s; oz -= dz * s; } px = x - ox; pz = z - oz; } return y;
}

export class Boat {
  constructor(id, x, z, yaw) { this.id = id; this.x = x; this.y = 0; this.z = z; this.yaw = yaw; this.pitch = this.roll = 0; this.v = 0; this.slip = 0; this.yr = 0; this.vy = 0; this.vp = this.vr = 0; this.thr = 0; this.steer = 0; this.who = null; this.hp = HULL.hp; this.sunk = 0; this.fill = 0; this.on = 0; this.wash = 0; this.air = 0; this.dyaw = 0; this.o = [x, 0, z, yaw, 0, 0]; this.cool = 0; this.gone = false; }
  keep() { const o = this.o; o[0] = this.x; o[1] = this.y; o[2] = this.z; o[3] = this.yaw; o[4] = this.pitch; o[5] = this.roll; }
  // a point of the hull out in the world
  at(lx, ly, lz, o = [0, 0, 0]) { const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cr = Math.cos(this.roll), sr = Math.sin(this.roll); const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr, y2 = y1 * cp - lz * sp, z2 = y1 * sp + lz * cp; o[0] = this.x + x1 * cy - z2 * sy; o[1] = this.y + y2; o[2] = this.z + x1 * sy + z2 * cy; return o; }
  // and a point of the world as the hull sees it (level hull)
  local(x, z) { const dx = x - this.x, dz = z - this.z, c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [dx * c + dz * s, -dx * s + dz * c]; }
  // how far away the side of the hull is
  gap(x, z) { const [a, b] = this.local(x, z); return Math.hypot(Math.max(0, Math.abs(a) - HULL.W), Math.max(0, Math.abs(b) - HULL.L)); }
}

export class Boats {
  constructor(sim, n = 9) {
    this.sim = sim; this.wave = { x: sim.wind[0], z: sim.wind[1], a: 0.35, t: 0 }; const sp = sim.sp, r = sim.rng, L = this.list = []; this.q = [0, 0, 0];
    for (let k = 0; k < 6000 && L.length < n; k++) { const x = r.f(-285, 285), z = r.f(-285, 285), d = sp.seaAt(x, z) - sp.ground(x, z); if (d < 0.35 || d > 1.1) continue; const far = k < 3000 ? 95 : 55; if (L.some(b => Math.hypot(b.x - x, b.z - z) < far)) continue; if (sp.floor(x, z, 30) > sp.ground(x, z) + 0.05 || !this.room(x, z, 2.1) || !this.gentle(x, z)) continue; const g = this.up(x, z); if (!g) continue; L.push(new Boat(L.length, x, z, Math.atan2(g[0], -g[1]) + r.f(-0.9, 0.9))); }
    for (const b of L) { this.settle(b); b.keep(); }
  }
  gentle(x, z) { const sp = this.sim.sp, g = sp.ground(x, z); for (let i = 0; i < 10; i++) { const a = i * 0.628, r = i & 1 ? 2.4 : 4.6; if (Math.abs(sp.ground(x + Math.cos(a) * r, z + Math.sin(a) * r) - g) > 0.30 * r) return false; } return true; }
  room(x, z, r) { const sp = this.sim.sp, q = this.q; for (let i = 0; i < 6; i++) { const a = i * 1.047; q[0] = x + Math.cos(a) * r; q[1] = sp.seaAt(x, z) + 0.4; q[2] = z + Math.sin(a) * r; if (sp.resolve(q, 0.6, { flat: 1 })) return false; } return true; }
  // the way to higher ground
  up(x, z, e = 5) { const sp = this.sim.sp, a = sp.ground(x + e, z) - sp.ground(x - e, z), b = sp.ground(x, z + e) - sp.ground(x, z - e), l = Math.hypot(a, b); return l < 0.02 ? null : [a / l, b / l]; }
  water(x, z) { const sp = this.sim.sp, s = sp.seaAt(x, z), d = s - sp.ground(x, z); return s + (d > 0.1 ? swell(this.wave, x, z, d) : 0); }
  settle(b) { const sp = this.sim.sp; b.y = Math.max(sp.seaAt(b.x, b.z) - HULL.draft, sp.ground(b.x, b.z) + 0.02); }
  near(s, reach = 1.9) { let best = null, bd = reach; if (s.boat) return null; for (const b of this.list) { if (b.who || b.sunk || b.gone || Math.abs(b.y - s.p[1]) > 2.2) continue; const d = b.gap(s.p[0], s.p[2]); if (d < bd) { bd = d; best = b; } } return best; }

  board(s, b) { if (b.who || b.sunk) return false; b.who = s; s.boat = b; s.mode = 'boat'; s.act = null; s.ads = 0; s.sprint = 0; s.lean = 0; s.hop = { t: 0, a: [...s.p] }; s.v[0] = s.v[1] = s.v[2] = 0; s.ground = true; b.on = 0; b.cool = 0.9; this.sim.ev('board', { s, b }); return true; }
  // over the side, towards where they are looking if there is room
  leave(s, thrown = false) {
    const b = s.boat, S = this.sim, sp = S.sp; if (!b) return; b.who = null; s.boat = null; s.hop = null; const cs = []; for (const [a, z] of [[1.35, 0.6], [-1.35, 0.6], [1.3, -0.9], [-1.3, -0.9], [0, -2.9], [0, 2.9]]) { const p = b.at(a, 0, z); const dx = p[0] - b.x, dz = p[2] - b.z, l = Math.hypot(dx, dz); const sea = sp.seaAt(p[0], p[2]), f = sp.floor(p[0], p[2], Math.max(sea, b.y) + 0.7), dep = sea - f; cs.push([(dx * Math.sin(s.yaw) - dz * Math.cos(s.yaw)) / l + (dep < 1.2 ? 1.6 : 0) - Math.max(0, f - b.y - 0.8) * 4, p, f, sea]); } cs.sort((a, b) => b[0] - a[0]);
    for (const [, p, f, sea] of cs) { const y = Math.max(f, sea - 1.36), q = [p[0], y + 1.1, p[2]]; if (sp.resolve(q, 0.29, { flat: 1 }) && Math.hypot(q[0] - p[0], q[2] - p[2]) > 0.5) continue; s.p[0] = q[0]; s.p[1] = y; s.p[2] = q[2]; s.mode = sea - y > 1.3 ? 'swim' : 'foot'; s.ground = true; const k = thrown ? 0.7 : 0.45; s.v[0] = Math.sin(b.yaw) * b.v * k; s.v[1] = 0; s.v[2] = -Math.cos(b.yaw) * b.v * k; if (sea - y > 0.35) S.ev('splash', { x: q[0], y: sea, z: q[2], big: 1, s }); S.ev('leave', { s, b }); return; }
    s.p[1] = Math.max(b.y, sp.floor(b.x, b.z, b.y + 1)); s.mode = 'foot'; S.ev('leave', { s, b });
  }

  hurt(b, d, by) { if (b.sunk || b.gone) return; b.hp -= d; b.by = by || b.by; if (b.hp <= 0) this.sink(b); }
  sink(b) { b.sunk = 0.001; this.sim.ev('sink', { b, x: b.x, y: b.y, z: b.z }); if (b.who) this.leave(b.who, true); }

  step(dt) { const L = this.list; this.wave.t += dt; for (const b of L) if (!b.gone) { b.keep(); this.move(b, dt); } // hull against hull
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.gone || b.gone || Math.abs(a.x - b.x) > 5.5 || Math.abs(a.z - b.z) > 5.5) continue; for (const u of [-1.3, 0, 1.3]) for (const w of [-1.3, 0, 1.3]) { const ax = a.x - Math.sin(a.yaw) * u, az = a.z + Math.cos(a.yaw) * u, bx = b.x - Math.sin(b.yaw) * w, bz = b.z + Math.cos(b.yaw) * w, dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz), m = 1.62; if (d >= m || d < 1e-3) continue; const k = (m - d) / 2 / d; a.x += dx * k; a.z += dz * k; b.x -= dx * k; b.z -= dz * k; const hit = Math.abs(a.v) + Math.abs(b.v); if (hit > 3 && a.cool <= 0) { a.cool = b.cool = 0.7; this.sim.ev('bump', { x: (ax + bx) / 2, y: a.y + 0.4, z: (az + bz) / 2, v: hit }); this.hurt(a, hit * 5, b.who); this.hurt(b, hit * 5, a.who); } const e = 0.82; const t = a.v; a.v = a.v * (1 - e * 0.5) + b.v * 0.1; b.v = b.v * (1 - e * 0.5) + t * 0.1; } }
  }
  move(b, dt) {
    const S = this.sim, sp = S.sp, s = b.who, c = s && s.c, sin = Math.sin(b.yaw), cos = Math.cos(b.yaw); b.cool = Math.max(0, b.cool - dt); b.on += dt; if (s) b.near = 0;
    // which parts float and which stand on the ground
    const hs = this.hs ||= [0, 0, 0, 0]; let dry = 0, deep = 0; for (let i = 0; i < 4; i++) { const [lx, lz] = PROBES[i], x = b.x + lx * cos - lz * sin, z = b.z + lx * sin + lz * cos, g = sp.ground(x, z), w = this.water(x, z), f = w - HULL.draft - b.fill; if (g + 0.02 > f) dry++; deep += w - g; hs[i] = Math.max(f, g + 0.02); } dry /= 4; deep /= 4; b.dry = dry; b.deep = deep; const afloat = dry < 1;
    // motor
    const go = s && !s.hop && !b.sunk && b.on > 0.7; let mz = go ? clamp(c.mz, -1, 1) : 0, mx = go ? clamp(c.mx, -1, 1) : 0; if (go && c.run && mz > 0) mz = 1; else if (mz > 0) mz *= 0.94; const weak = b.hp < HULL.hp * 0.35 ? 0.72 : 1; b.thr += (mz - b.thr) * (1 - Math.exp(-dt * 3.2)); b.steer += (mx - b.steer) * (1 - Math.exp(-dt * 6)); const wet = 1 - sm(0.5, 1, dry) * 0.94; const push = b.thr > 0 ? 5.6 * b.thr * weak : 3.2 * b.thr;
    b.v += push * wet * dt; const drag = (0.17 + 0.030 * Math.abs(b.v)) * (s ? 1 : 1.6) * b.v; b.v -= drag * dt; if (dry > 0) { const f = (dry > 0.6 ? 11 : 6.5 * dry * dry + 0.6) * dt * (mz && Math.abs(b.v) < 0.8 ? 0.45 : 1); b.v = Math.abs(b.v) <= f ? 0 : b.v - Math.sign(b.v) * f; }
    const turn = b.steer * (clamp(b.v / 4.2, -1, 1) * 1.12 + (b.thr > 0.15 ? 0.32 * b.thr : 0)) * (afloat ? 1 : 0.1) * (1 - 0.6 * dry); b.yr += (turn - b.yr) * (1 - Math.exp(-dt * 2.8)); b.slip += (b.yr * b.v * 0.42 - b.slip) * (1 - Math.exp(-dt * 2.4)); const y0 = b.yaw; b.yaw += b.yr * dt;
    let dx = sin * b.v + cos * -b.slip * 0.55, dz = -cos * b.v + sin * -b.slip * 0.55;
    // nobody aboard: the tide and the wind carry it towards the shore, and it swings about
    if (!s && !b.sunk && afloat) { const T = S.tide; if ((S.frame + b.id * 7) % 20 === 0) b.home = this.up(b.x, b.z, 7); const h = b.home, k = sm(0.8, 2.2, deep) * (T.rising ? 1.5 : 0.55); b.dx = lerp(b.dx || 0, (h ? h[0] * k : 0) + S.wind[0] * 0.08, dt * 0.6); b.dz = lerp(b.dz || 0, (h ? h[1] * k : 0) + S.wind[1] * 0.08, dt * 0.6); if (dry < 0.5) { dx += b.dx; dz += b.dz; b.yaw += Math.sin(S.t * 0.13 + b.id * 2) * 0.03 * dt; } } else b.dx = b.dz = 0;
    b.x += dx * dt; b.z += dz * dt; b.x = clamp(b.x, -314, 314); b.z = clamp(b.z, -314, 314);
    // walls, posts and trees push the hull away and turn it
    { const q = this.q; let hit = 0, nx = 0, nz = 0, tq = 0; if (b.v || b.dx || b.dz || (S.frame + b.id) % 8 === 0) for (const [lz, r] of BALLS) { const x = b.x - Math.sin(b.yaw) * lz, z = b.z + Math.cos(b.yaw) * lz; q[0] = x; q[1] = b.y + 0.42; q[2] = z; if (!sp.resolve(q, r, { flat: 1 })) continue; const ex = q[0] - x, ez = q[2] - z; if (Math.hypot(ex, ez) > 1.2) continue; b.x += ex; b.z += ez; nx += ex; nz += ez; tq += -(Math.cos(b.yaw) * ex + Math.sin(b.yaw) * ez) * lz; hit = 1; }
      if (hit) { const l = Math.hypot(nx, nz) || 1, vn = -(dx * nx + dz * nz) / l; b.yr += clamp(tq * 5, -1.4, 1.4) * Math.min(1, Math.abs(b.v) * 0.4); if (vn > 0) { const fw = (sin * nx - cos * nz) / l; b.v += fw * vn * 1.15; b.v *= 0.985; if (vn > 2.6 && b.cool <= 0) { b.cool = 0.6; S.ev('bump', { x: b.x - nx / l * 0.9, y: b.y + 0.4, z: b.z - nz / l * 0.9, v: vn, s }); this.hurt(b, (vn - 2) * 9, s); } } } }
    // up and down, nose and side: springs to where the water holds it, with the bow lifting under power
    const v = Math.abs(b.v), fit = (hs[0] + hs[1] + hs[2] + hs[3]) / 4, planing = sm(4.5, 9.5, v) * (1 - dry), lift = 0.09 * planing, tp = Math.atan2(hs[0] - hs[1], 3.5) + (0.035 + 0.10 * sm(1.5, 5, b.v) * (1 - 0.55 * planing)) * clamp(b.thr, 0, 1) * (1 - dry) - (b.thr < -0.2 ? 0.03 : 0), tr = Math.atan2(hs[3] - hs[2], 1.24) - clamp(b.yr * b.v * 0.030, -0.3, 0.3);
    const stiff = 46, damp = 9; b.vy += ((fit + lift - b.y) * stiff - b.vy * damp) * dt; b.y += b.vy * dt; b.vp += ((tp - b.pitch) * 38 - b.vp * 7.5) * dt; b.pitch += b.vp * dt; b.vr += ((tr - b.roll) * 34 - b.vr * 5.5) * dt; b.roll += b.vr * dt; if (b.y < fit - 0.12) { const k = -b.vy; b.y = fit - 0.12; if (k > 1.3 && v > 5) S.ev('slam', { b, v: k, s }); b.vy = Math.max(b.vy, 0); } b.pitch = clamp(b.pitch, -0.5, 0.5); b.roll = clamp(b.roll, -0.6, 0.6);
    b.dyaw = b.yaw - y0; b.wash += ((1 - dry) * clamp(v / 9) - b.wash) * (1 - Math.exp(-dt * 2));
    if (s && S.frame % 24 === 0 && b.on > 0.7) S.noise(s, b.x, b.z, 60 + 60 * Math.abs(b.thr), 0);
    // run somebody over
    if (v > 3.4) for (const o of S.soldiers) { if (!o.alive || o === s || o.mode !== 'foot' && o.mode !== 'swim' || Math.abs(o.p[0] - b.x) > 3 || Math.abs(o.p[2] - b.z) > 3 || o.p[1] > b.y + 1 || o.p[1] < b.y - 1.9 || S.t < (o.ranT || 0)) continue; if (b.gap(o.p[0], o.p[2]) > 0.22) continue; o.ranT = S.t + 0.8; const k = Math.sign(b.v); S.hurt(o, (v - 2) * 11, 'legs', s, 'boat', [sin * k, 0.2, -cos * k], 0); S.ev('bump', { x: o.p[0], y: b.y + 0.4, z: o.p[2], v: 3, soft: 1, s }); o.v[0] += sin * b.v * 0.9; o.v[2] -= cos * b.v * 0.9; b.v *= 0.86; }
    if (b.hp < HULL.hp * 0.5 && !b.sunk) b.fill = Math.min(0.13, b.fill + dt * 0.01); if (b.sunk) { b.sunk += dt; b.fill += dt * (b.sunk < 3 ? 0.10 : 0.30); b.v *= 1 - dt; if (b.sunk > 16) b.gone = true; }
  }
  // the person aboard goes where the boat goes
  ride(s, dt) {
    const b = s.boat, S = this.sim, p = s.p, c = s.c; s.yaw += b.dyaw; const q = b.at(...HULL.seat, this.q); if (s.hop) { s.hop.t += dt / 0.5; const u = clamp(s.hop.t), k = u * u * (3 - 2 * u), a = s.hop.a; p[0] = lerp(a[0], q[0], k); p[1] = lerp(a[1], q[1], k) + Math.sin(u * Math.PI) * 0.34; p[2] = lerp(a[2], q[2], k); if (u >= 1) s.hop = null; } else { p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; }
    s.v[0] = Math.sin(b.yaw) * b.v; s.v[1] = 0; s.v[2] = -Math.cos(b.yaw) * b.v; s.ground = true; s.sprint = 0; s.lean += (0 - s.lean) * Math.min(1, dt * 9); s.speed = Math.abs(b.v) * 0.42; s.surf = SU.wood; s.stamina = Math.min(1, s.stamina + dt * 0.1); s.cold = Math.max(0, s.cold - dt * 1.5); s.wet = Math.max(0.15 * b.wash, s.wet - dt * 0.02); s.crouch = Math.min(1, s.crouch + dt * 3.2);
    if ((c.use || c.jump) && !s.hop && b.on > 0.8) { c.use = c.jump = false; this.leave(s); } c.jump = false;
  }
  // does a bullet meet a hull?  returns the distance or -1 (hull taken as a level box)
  ray(b, ox, oy, oz, dx, dy, dz, L) { const [x, z] = b.local(ox, oz), c = Math.cos(b.yaw), s = Math.sin(b.yaw), ux = dx * c + dz * s, uz = -dx * s + dz * c, y = oy - b.y; let t0 = 0, t1 = L; for (const [o, d, a, e] of [[x, ux, -HULL.W, HULL.W], [y, dy, 0.02, HULL.side], [z, uz, -HULL.L, HULL.L]]) { if (Math.abs(d) < 1e-9) { if (o < a || o > e) return -1; continue; } let m = (a - o) / d, n = (e - o) / d; if (m > n) [m, n] = [n, m]; t0 = Math.max(t0, m); t1 = Math.min(t1, n); if (t0 > t1) return -1; } return t0 > 0 ? t0 : -1; }
}

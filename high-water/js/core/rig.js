// The skeleton: rotations as flat quaternions, gait clips, arms that reach for things, hands that close round them.
// Model space: the person stands on the origin and faces +z, their left is +x.
export const PAR = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20, 9, 22, 23, 9, 25, 26, 9, 28, 29, 9, 31, 32, 9, 34, 35, 13, 37, 38, 13, 40, 41, 13, 43, 44, 13, 46, 47, 13, 49, 50, 5, 5], NB = 54, FACE = NB * 3, TW = FACE + 6; // two eyes at the end; a row of the bone table: 3 texels a bone, eight face weights, how wet someone is and three wounds
export const B = { pelvis: 0, sp1: 1, sp2: 2, sp3: 3, neck: 4, head: 5, clL: 6, uaL: 7, laL: 8, haL: 9, clR: 10, uaR: 11, laR: 12, haR: 13, thL: 14, caL: 15, foL: 16, baL: 17, thR: 18, caR: 19, foR: 20, baR: 21, fL: 22, fR: 37, eyL: 52, eyR: 53 };
const { sin, cos, sqrt, abs, min, max, PI, acos, atan2, hypot } = Math;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
// ---- quaternions [x, y, z, w]
export const Q = {
  id: () => [0, 0, 0, 1], ax: (x, y, z, a) => { const s = sin(a / 2); return [x * s, y * s, z * s, cos(a / 2)]; }, rx: (a) => [sin(a / 2), 0, 0, cos(a / 2)], ry: (a) => [0, sin(a / 2), 0, cos(a / 2)], rz: (a) => [0, 0, sin(a / 2), cos(a / 2)],
  mul: (a, b, o = [0, 0, 0, 1]) => { const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3]; o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o; },
  inv: (a) => [-a[0], -a[1], -a[2], a[3]], rot: (q, v, o = [0, 0, 0]) => { const x = q[0], y = q[1], z = q[2], w = q[3], vx = v[0], vy = v[1], vz = v[2], tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx); o[0] = vx + w * tx + y * tz - z * ty; o[1] = vy + w * ty + z * tx - x * tz; o[2] = vz + w * tz + x * ty - y * tx; return o; },
  slerp: (a, b, t, o = [0, 0, 0, 1]) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; } let u = 1 - t, v = t * s; if (d < 0.9995) { const h = acos(d), k = 1 / sin(h); u = sin((1 - t) * h) * k; v = sin(t * h) * k * s; } const x = a[0] * u + b[0] * v, y = a[1] * u + b[1] * v, z = a[2] * u + b[2] * v, w = a[3] * u + b[3] * v, l = 1 / hypot(x, y, z, w); o[0] = x * l; o[1] = y * l; o[2] = z * l; o[3] = w * l; return o; },
  // rotation that carries the frame (a, b) onto (c, d): a -> c exactly, b as near d as it will go
  frame: (a, b, c, d) => Q.mul(Q.basis(c, d), Q.inv(Q.basis(a, b))),
  basis: (x, y) => { const X = V.norm(x), Z = V.norm(V.cross(X, y)), Y = V.cross(Z, X); const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2], t = m00 + m11 + m22; let q; if (t > 0) { const s = sqrt(t + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; } else if (m00 > m11 && m00 > m22) { const s = sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; } else if (m11 > m22) { const s = sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; } else { const s = sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; } return q; },
  // the part of q that turns about the unit axis a
  twist: (q, a, k = 1) => { const p = q[0] * a[0] + q[1] * a[1] + q[2] * a[2]; let g = 2 * atan2(p, q[3]); if (g > PI) g -= 2 * PI; if (g < -PI) g += 2 * PI; return Q.ax(a[0], a[1], a[2], g * k); },
};
export const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => hypot(a[0], a[1], a[2]), norm: (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)] };

// ---- measurements of one person, worked out once
export class Build {
  constructor(joints) {
    this.J = joints.map(j => j.slice(0, 3)); this.T = joints.map(j => j.slice(3)); this.O = this.J.map((p, b) => PAR[b] < 0 ? p : V.sub(p, this.J[PAR[b]])); const J = this.J; this.leg = J[14][1] - J[16][1]; this.ankle = J[16][1]; this.hip = J[0][1];
    this.hand = [0, 1].map(k => { const h = k ? 13 : 9, f = k ? 37 : 22, F = V.norm(V.sub(J[f + 6], J[h])), s = V.sub(J[f + 3], J[f + 12]), S = V.norm(V.mad(s, F, -V.dot(s, F))), N = k ? V.cross(S, F) : V.cross(F, S), L = V.len(V.sub(J[f + 6], J[h])); return { F, S, N, L, palm: V.add(V.mul(F, L * 0.82), V.mul(N, 0.018)), curl: V.cross(F, N) }; });
    this.arm = [0, 1].map(k => { const u = k ? 11 : 7, r1 = V.sub(J[u + 1], J[u]), r2 = V.sub(J[u + 2], J[u + 1]); return { a: V.len(r1), b: V.len(r2), r1: V.norm(r1), r2: V.norm(r2), h: V.norm(V.cross(r1, r2)) }; });
    this.legs = [0, 1].map(k => { const u = k ? 18 : 14, r1 = V.sub(J[u + 1], J[u]), r2 = V.sub(J[u + 2], J[u + 1]); return { a: V.len(r1), b: V.len(r2), r1: V.norm(r1), r2: V.norm(r2), h: [1, 0, 0] }; });
    this.thumb = [0, 1].map(k => { const f = k ? 37 : 22, H = this.hand[k], d = V.norm(V.sub(J[f + 1], J[f])); return { d, bend: V.norm(V.cross(d, V.norm(V.mad(H.N, V.mul(H.F, 1), 0.2)))) }; });
  }
}

// ---- motion capture: walks, runs, limps, idles.  A gait holds c.m strides of 32 pictures each; every stride starts with the left foot furthest forward
export class Clips {
  constructor(json, buf) { const d = this.d = new Int16Array(buf); this.c = json.clips; this.leg = json.leg; // mean pose of the legs, for shortening or lengthening the stride
    for (const c of Object.values(this.c)) { c.i = c.o / 2; c.spd = hypot(...c.v); if (!c.m) continue; c.mean = [14, 15, 16, 17, 18, 19, 20, 21].map(b => { const m = [0, 0, 0, 0]; let r = null; for (let f = 0; f < c.n; f++) { const k = c.i + (f * 22 + b) * 4, q = [d[k], d[k + 1], d[k + 2], d[k + 3]]; r ||= q; const s = q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3] < 0 ? -1 : 1; for (let j = 0; j < 4; j++) m[j] += q[j] * s; } const l = hypot(...m); return m.map(v => v / l); }); } }
  // adds clip `name` with weight w to the accumulator. u: strides for a gait, seconds for an idle. amp lengthens the stride
  add(A, name, u, w, amp = 1) {
    if (w < 0.002) return; const c = this.c[name], d = this.d; u /= c.m || c.dur; u -= Math.floor(u); const x = u * c.n, f0 = Math.floor(x) % c.n, f1 = (f0 + 1) % c.n, t = x - Math.floor(x), a = A.q; if (!A.w) a.fill(0); A.w += w;
    const q = this._q ||= [0, 0, 0, 1]; for (let b = 0; b < 22; b++) { const k0 = c.i + (f0 * 22 + b) * 4, k1 = c.i + (f1 * 22 + b) * 4, s = d[k0] * d[k1] + d[k0 + 1] * d[k1 + 1] + d[k0 + 2] * d[k1 + 2] + d[k0 + 3] * d[k1 + 3] < 0 ? -t : t; let X = d[k0] * (1 - t) + d[k1] * s, Y = d[k0 + 1] * (1 - t) + d[k1 + 1] * s, Z = d[k0 + 2] * (1 - t) + d[k1 + 2] * s, W = d[k0 + 3] * (1 - t) + d[k1 + 3] * s, l = 1 / sqrt(X * X + Y * Y + Z * Z + W * W); X *= l; Y *= l; Z *= l; W *= l;
      if (amp !== 1 && c.mean && (b === 14 || b === 15 || b === 18 || b === 19)) { const m = c.mean[b - 14], k = b === 14 || b === 18 ? amp : 1 + (amp - 1) * 0.35; q[0] = X; q[1] = Y; q[2] = Z; q[3] = W; const r = Q.mul(Q.inv(m), q); if (r[3] < 0) { r[0] = -r[0]; r[1] = -r[1]; r[2] = -r[2]; r[3] = -r[3]; } const h = hypot(r[0], r[1], r[2]), g = 2 * atan2(h, r[3]) * k; if (h > 1e-6) { const z = Q.mul(m, Q.ax(r[0] / h, r[1] / h, r[2] / h, g)); X = z[0]; Y = z[1]; Z = z[2]; W = z[3]; } }
      const i = 4 * b, g = a[i] * X + a[i + 1] * Y + a[i + 2] * Z + a[i + 3] * W < 0 ? -w : w; a[i] += X * g; a[i + 1] += Y * g; a[i + 2] += Z * g; a[i + 3] += W * g; }
    const h0 = c.i + c.n * 88 + f0 * 3, h1 = c.i + c.n * 88 + f1 * 3; for (let j = 0; j < 3; j++) A.h[j] += w * (d[h0 + j] * (1 - t) + d[h1 + j] * t) / 10000;
  }
}

// ---- one posed skeleton
export class Pose {
  constructor(build) { this.b = build; this.L = new Float32Array(NB * 4); this.G = Array.from({ length: NB }, () => [0, 0, 0, 1]); this.P = Array.from({ length: NB }, () => [0, 0, 0]); this.A = { q: new Float32Array(22 * 4), h: [0, 0, 0], w: 0 }; this.gun = { q: [0, 1, 0, 0], p: [0, 1.3, 0.3], on: false }; }
  begin() { const A = this.A; A.w = 0; A.h[0] = A.h[1] = A.h[2] = 0; }
  // accumulated clips -> local rotations; returns the wanted hip position
  end(leg) { const A = this.A, a = A.q, L = this.L; for (let b = 0; b < 22; b++) { const i = 4 * b, l = 1 / (hypot(a[i], a[i + 1], a[i + 2], a[i + 3]) || 1); for (let j = 0; j < 4; j++) L[i + j] = a[i + j] * l; } const k = this.b.leg / leg / (A.w || 1); return [A.h[0] * k, A.h[1] * k, A.h[2] * k]; }
  loc(b) { const i = 4 * b, L = this.L; return [L[i], L[i + 1], L[i + 2], L[i + 3]]; }
  set(b, q) { this.L.set(q, 4 * b); }
  // forward kinematics for a range of bones; `turn[b]`, if given, is an extra rotation in model space
  fk(a, b, turn) { const { G, P } = this, O = this.b.O; for (let i = a; i <= b; i++) { const p = PAR[i]; if (p < 0) continue; Q.mul(G[p], this.loc(i), G[i]); if (turn && turn[i]) Q.mul(turn[i], G[i].slice(), G[i]); Q.rot(G[p], O[i], P[i]); P[i][0] += P[p][0]; P[i][1] += P[p][1]; P[i][2] += P[p][2]; } }
  // where the eyes look, against the head: yaw to the right, pitch up
  eyes(yaw, pitch) { const { G, P } = this, O = this.b.O, q = Q.mul(Q.ry(-yaw), Q.rx(-pitch)); for (const b of [52, 53]) { Q.mul(G[5], q, G[b]); const p = Q.rot(G[5], O[b]); P[b][0] = P[5][0] + p[0]; P[b][1] = P[5][1] + p[1]; P[b][2] = P[5][2] + p[2]; } }
  // two bones to a target. k: 0 left, 1 right. pole: which way the elbow or knee points
  limb(root, m, target, pole, end) {
    const { G, P } = this, S = P[root]; let d = V.sub(target, S), L = V.len(d); const R = (m.a + m.b) * 0.997; let T = target; if (L > R) { T = V.mad(S, d, R / L); d = V.sub(T, S); L = R; } L = max(L, abs(m.a - m.b) + 0.02); const n = V.norm(d), al = clamp((m.a * m.a - m.b * m.b + L * L) / (2 * L), -m.a, m.a), h = sqrt(max(0, m.a * m.a - al * al)), pp = V.norm(V.mad(pole, n, -V.dot(pole, n))), E = V.add(S, V.add(V.mul(n, al), V.mul(pp, h))), d1 = V.norm(V.sub(E, S)), d2 = V.norm(V.sub(T, E)); let hx = V.cross(d1, d2); if (V.len(hx) < 1e-3) hx = V.cross(pp, n); hx = V.norm(hx);
    if (end === 'leg') { hx = V.norm(V.cross(pp, n)); G[root] = Q.frame(m.r1, m.h, d1, hx); G[root + 1] = Q.frame(m.r2, m.h, d2, hx); } else { G[root] = Q.frame(m.r1, m.h, d1, hx); G[root + 1] = Q.frame(m.r2, m.h, d2, hx); }
    P[root + 1] = E; P[root + 2] = T; return T;
  }
  // arm: palm to a point, fingers along F, thumb side along S
  reach(k, point, F, S, pole, give = 0.07) {
    const H = this.b.hand[k], m = this.b.arm[k], u = k ? 11 : 7, { G, P } = this, q = Q.frame(H.F, H.S, F, S), w = V.sub(point, Q.rot(q, H.palm)); const d = V.sub(w, P[u]), L = V.len(d), R = (m.a + m.b) * 0.985; if (L > R) P[u] = V.mad(P[u], d, min(give, L - R) / L); // the shoulder gives a little
    this.limb(u, m, w, pole); const rel = Q.mul(Q.inv(G[u + 1]), q), tw = Q.twist(rel, m.r2, 0.55); G[u + 1] = Q.mul(G[u + 1], tw); G[u + 2] = q; return q;
  }
  // the player's own arm: only the forearm shows, so it is laid behind the hand and the shoulder follows
  own(k, point, F, S, sh, along, pole) {
    const H = this.b.hand[k], m = this.b.arm[k], u = k ? 11 : 7, { G, P } = this, q = Q.frame(H.F, H.S, F, S), w = V.sub(point, Q.rot(q, H.palm)), nat = V.sub(w, sh), L = V.len(nat), nd = V.norm(nat), al = clamp((m.b * m.b - m.a * m.a + L * L) / (2 * L), 0, m.b), h = sqrt(max(0, m.b * m.b - al * al)), pp = V.norm(V.mad(pole, nd, -V.dot(pole, nd))), En = V.add(w, V.add(V.mul(nd, -al), V.mul(pp, h))), dn = V.norm(V.sub(w, En)), d2 = V.norm(V.mix(dn, V.norm([F[0], max(F[1], 0) * 0.5 + 0.22, F[2]]), along)), E = V.mad(w, d2, -m.b), d1 = V.norm(V.sub(E, sh)); let hx = V.cross(d1, d2); if (V.len(hx) < 0.05) hx = V.cross(pp, d2); hx = V.norm(hx);
    P[u] = V.mad(E, d1, -m.a); P[u + 1] = E; P[u + 2] = w; G[u] = Q.frame(m.r1, m.h, d1, hx); G[u + 1] = Q.frame(m.r2, m.h, d2, hx); const rel = Q.mul(Q.inv(G[u + 1]), q); G[u + 1] = Q.mul(G[u + 1], Q.twist(rel, m.r2, 0.7)); G[u + 2] = q; return q;
  }
  // close the fingers. c: [index, middle, ring, pinky] curl 0..1.6, thumb: [in, bend]
  fingers(k, c, thumb = [0.5, 0.5]) {
    const f = k ? 37 : 22, H = this.b.hand[k], T = this.b.thumb[k], a = H.curl, L = this.L, put = (b, q) => L.set(q, 4 * b); for (let i = 0; i < 4; i++) { const g = c[i], sp = (i - 1.2) * -0.05 * (1 - min(1, g)); put(f + 3 + 3 * i, Q.mul(Q.ax(H.N[0], H.N[1], H.N[2], k ? -sp : sp), Q.ax(a[0], a[1], a[2], g * 0.95))); put(f + 4 + 3 * i, Q.ax(a[0], a[1], a[2], g * 1.15)); put(f + 5 + 3 * i, Q.ax(a[0], a[1], a[2], g * 0.75)); }
    put(f, Q.ax(...V.mul(H.F, k ? -1 : 1), thumb[0])); put(f + 1, Q.ax(...T.bend, thumb[1])); put(f + 2, Q.ax(...T.bend, thumb[1] * 1.2)); this.fk(f, f + 14);
  }
  // skin matrices, 3 rows of 4, for root turn `th` about y, scale-free, standing at (x, y, z)
  write(out, o, th, x, y, z, from = 0, to = NB - 1) { const c = cos(th), s = sin(th), { G, P } = this, J = this.b.J; for (let b = from; b <= to; b++) { const q = G[b], X = q[0], Y = q[1], Z = q[2], W = q[3], j = J[b], p = P[b]; const a0 = 1 - 2 * (Y * Y + Z * Z), a1 = 2 * (X * Y - Z * W), a2 = 2 * (X * Z + Y * W), b0 = 2 * (X * Y + Z * W), b1 = 1 - 2 * (X * X + Z * Z), b2 = 2 * (Y * Z - X * W), c0 = 2 * (X * Z - Y * W), c1 = 2 * (Y * Z + X * W), c2 = 1 - 2 * (X * X + Y * Y), tx = p[0] - a0 * j[0] - a1 * j[1] - a2 * j[2], ty = p[1] - b0 * j[0] - b1 * j[1] - b2 * j[2], tz = p[2] - c0 * j[0] - c1 * j[1] - c2 * j[2]; let i = o + 12 * b; out[i++] = c * a0 + s * c0; out[i++] = c * a1 + s * c1; out[i++] = c * a2 + s * c2; out[i++] = c * tx + s * tz + x; out[i++] = b0; out[i++] = b1; out[i++] = b2; out[i++] = ty + y; out[i++] = -s * a0 + c * c0; out[i++] = -s * a1 + c * c1; out[i++] = -s * a2 + c * c2; out[i] = -s * tx + c * tz + z; } }
}

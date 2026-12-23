// The shot that settled it, once more and slowly: over the shoulder, along with the bullet, and round whoever it was meant for
import * as THREE from '../../vendor/three.module.min.js';
import { V } from '../core/rig.js';
import { GUNS, MELEE } from '../game/weapons.js';
import { Slug } from './slug.js';

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, v3 = new THREE.Vector3();
const turn = (yaw, a) => [Math.sin(yaw + a), 0, -Math.cos(yaw + a)];

export class Director {
  constructor(view, actors, fx, replay, sound) { this.v = view; this.a = actors; this.x = fx; this.r = replay; this.snd = sound; this.slug = new Slug(view); this.on = false; }
  // e: the 'kill' to show. false when there is nothing to see
  begin(S, e, t1, clock) {
    const R = this.r, by = e.by, s = e.s; if (!by || !by.p || R.n < 40) return false; const gun = GUNS[e.k], P = this.P = { e, by, s, gun, t1, ride: 0 }; let t0 = t1;
    if (gun) { const L = R.E.filter(q => q[1].t === 'shot' && q[1].s === by && q[0] <= t1 + 1e-4 && q[0] > t1 - 3).map(q => [Math.abs(q[0] + (e.dist || 0) / gun.v - t1), q]).sort((a, b) => a[0] - b[0]); if (L.length) { t0 = L[0][1][0]; P.shot = L[0][1][1]; } const F = R.E.filter(q => q[1].t === 'flesh' && q[1].o === s && q[0] <= t1 + 1e-4).pop(); P.hit = F?.[1]; if (P.shot && F && (e.dist || 0) > 4) P.ride = clamp(1.5 + e.dist / 55, 1.6, 3.4); }
    P.t0 = t0; P.from = Math.max(R.first + 0.05, t0 - 2.3); P.end = Math.min(R.last - 0.04, t1 + 2.1); if (P.end - P.from < 0.8) return false; R.from = P.from; const f = R.leave(S, clock, { di: this.x.di }); this.S = S; this.t = P.from; this.x.unmark(f.di);
    for (const a of this.a.list) if (a.w && R.E.some(q => q[0] > P.from && q[1].t === 'flesh' && q[1].o === a.s)) a.w.cuts = [];
    this.phase = 0; this.u = 0; this.on = true; this.cut(); return true;
  }
  man(s, t) { const f = this.r.find(t)[0]; return f.men[s.id]; }
  // somewhere with a clear view of a point: the first of a few places round it that is
  place(c, yaw, L, d, h) { const sp = this.S.sp; for (const a of L) { const q = turn(yaw, a), p = [c[0] + q[0] * d, c[1] + h, c[2] + q[2] * d]; if (sp.clear(c[0], c[1], c[2], p[0], p[1], p[2], true) && p[1] > sp.seaAt(p[0], p[2]) + 0.3 && p[1] > sp.ground(p[0], p[2]) + 0.25) return [a, d]; } return [L[0], d * 0.45]; }
  cut() {
    const P = this.P, S = this.S; this.v.pipe.reset = true; if (this.phase === 0) { const m = this.man(P.by, P.t0), c = [m.p[0], m.p[1] + 1.5, m.p[2]]; P.cam = this.place(c, m.yaw, P.ride ? [2.62, -2.62, 2.2, -2.2, 0.75, -0.75, 3.1] : [2.4, -2.4, 1.8, -1.8, 0.8, -0.8], 1.75, 0.10); }
    else if (this.phase === 1) { const m = this.a.list[P.by.id]?.muzzle || P.shot.e, h = [P.hit.x, P.hit.y, P.hit.z], d = V.sub(h, m); P.a = [...m]; P.L = V.len(d); P.d = V.mul(d, 1 / P.L); P.side = V.norm(V.cross(P.d, [0, 1, 0])); const sp = S.sp, q = V.mad(P.a, P.d, Math.min(1.2, P.L * 0.3)); P.lr = sp.clear(q[0], q[1], q[2], q[0] + P.side[0] * 0.8, q[1], q[2] + P.side[2] * 0.8) ? 1 : -1; this.snd.on && this.snd.play('ramp', null, { g: 0.55, wet: 0.2, rate: 4.1 / (P.ride + 1.4) }); }
    else { const m = this.man(P.s, P.t1), c = [m.p[0], m.p[1] + 1.2, m.p[2]], d = P.hit ? [P.hit.dx, 0, P.hit.dz] : [m.p[0] - P.by.p[0], 0, m.p[2] - P.by.p[2]], y = Math.atan2(d[0], -d[2]); P.cam = this.place(c, y, [1.35, -1.35, 0.9, -0.9, 1.9, -1.9, 0.4, 2.6, 3.14], P.e.hat ? 3.0 : 2.6, 0.25); P.yaw = y; P.c = c; }
  }
  // moves on by dt seconds of the watcher's time. null when it is over
  step(dt) {
    const P = this.P, S = this.S, before = this.t; this.u += dt; let T; if (this.phase === 0) { T = P.ride ? 1.9 : 2.3; const u = clamp(this.u / T); this.t = mix(P.from, P.t0, 1 - (1 - u) ** (P.ride ? 1.9 : 1.35)); } else if (this.phase === 1) { T = P.ride; this.t = mix(P.t0, P.t1, clamp(this.u / T)); } else { T = 4.2; const u = clamp(this.u / T); this.t = mix(P.t1, P.end, 0.16 * u + 0.84 * u ** 2.6); }
    let next = false; if (this.u >= T) { if (this.phase === 2) return null; next = true; }
    const w = this.r.show(S, this.t); this.a.raise(); const was = this.r.E, dw = Math.max(1e-5, this.t - before); for (const [t, e] of was) if (t > before && t <= this.t) this.happen(e); S.bullets = P.ride && this.t >= P.t0 - 1e-3 ? S.bullets.filter(b => b.s !== P.by) : S.bullets; S.tumble(dw); const ev = S.events; S.events = []; for (const e of ev) { this.x.on(e, null); if (this.snd.on) this.snd.event(e, S); }
    if (this.snd.on) { this.snd.slow = clamp(dw / dt, 0.42, 1); if (this.phase) this.snd.deaf = Math.max(this.snd.deaf || 0, this.phase === 1 ? 0.62 : 0.62 * (1 - this.u / 2.4)); } this.next = next; return { ...w, dt: dw };
  }
  happen(e) { if (e.t === 'glass') return; if (e.t === 'kill' && e.hat) this.S.hats.push({ ...e.hat, v: [...e.hat.v], w: [...e.hat.w] }); this.x.on(e, null); if (e.t === 'flesh') this.a.wound(e.o, e.x, e.y, e.z); if (this.snd.on) this.snd.event(e, this.S); }
  // after the people have been posed for this moment
  camera(cam, dt) {
    const P = this.P, S = this.S, pipe = this.v.pipe; let at, k, fov = 40;
    if (this.phase === 0) { const s = P.by, al = this.r.find(this.t)[2], c = [mix(s.q[0], s.p[0], al), mix(s.q[1], s.p[1], al) + s.eyeY - 0.12, mix(s.q[2], s.p[2], al)], u = this.u / 2, q = turn(P.y0 ??= s.yaw, P.cam[0] + 0.10 * u), d = P.cam[1] * (1.1 - 0.16 * u), f = turn(s.yaw, 0); cam.position.set(c[0] + q[0] * d, c[1] + 0.14, c[2] + q[2] * d); const ahead = Math.cos(P.cam[0]) < 0 ? 0.9 : 0.1; v3.set(c[0] + f[0] * ahead, c[1] + 0.02 + Math.sin(s.pitch) * ahead, c[2] + f[2] * ahead); at = Math.hypot(cam.position.x - c[0], cam.position.z - c[2]); k = 6; fov = 44 - 5 * u; }
    else if (this.phase === 1) { const u = clamp(this.u / P.ride), s = P.L * mix(u, u * u * (3 - 2 * u), 0.55), p = V.mad(P.a, P.d, s); p[1] -= 0.0; const b = sm(0.08, 0.42, u) * (1 - sm(0.62, 0.90, u)), az = 0.30 + 1.62 * b, cd = 0.135 + 0.055 * b, o = [0, 1, 2].map(i => (-P.d[i] * Math.cos(az) + P.side[i] * P.lr * Math.sin(az)) * cd); o[1] += 0.022 + 0.006 * b; const c = V.add(p, o); cam.position.set(...c); const w = 0.30 * (1 - b); v3.set(p[0] + P.d[0] * w, p[1] + P.d[1] * w, p[2] + P.d[2] * w); const far = Math.max(1, P.L - s), pull = sm(0.80, 0.94, u); at = 1 / mix(1 / V.len(o), 1 / far, pull); k = mix(15, 9, pull); fov = mix(46, 34, b); this.slug.show(P.gun.pellets ? 'shot' : P.gun.v > 500 ? 'rifle' : 'pistol', p, P.d, s, dt); }
    else { const a = this.a.list[P.s.id], r = a?.rag ? a.pup.root : P.s.p, u = this.u / 4.2, c = P.look ||= [P.c[0], P.c[1] + (P.e.hat ? 0.42 : 0.1), P.c[2]], K = 1 - Math.exp(-dt * (this.u < 0.9 ? 1.2 : 4)); c[0] += (r[0] - c[0]) * K; c[2] += (r[2] - c[2]) * K; const y = a?.rag ? r[1] : P.c[1]; c[1] += (y - c[1]) * K; const q = turn(P.yaw, P.cam[0] + 0.35 * u), d = P.cam[1] * (1.0 + 0.10 * u); cam.position.set(P.c[0] + q[0] * d, P.c[1] + 0.25 - 0.25 * u, P.c[2] + q[2] * d); const g = Math.max(S.sp.ground(cam.position.x, cam.position.z), S.sp.seaAt(cam.position.x, cam.position.z)) + 0.25; if (cam.position.y < g) cam.position.y = g; v3.set(...c); at = Math.hypot(cam.position.x - c[0], cam.position.y - c[1], cam.position.z - c[2]); k = 5; fov = 44; }
    if (this.phase !== 1) this.slug.hide(); cam.fov = innerHeight > innerWidth ? Math.min(78, fov * 1.55) : fov; cam.up.set(0, 1, 0); cam.lookAt(v3); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); pipe.lens = { at, k };
    if (this.next) { this.next = false; this.phase += this.phase === 0 && !P.ride ? 2 : 1; this.u = 0; this.t = this.phase === 1 ? P.t0 : P.t1; this.cut(); }
  }
  end() { if (!this.on) return null; this.on = false; this.slug.hide(); this.v.pipe.lens = null; this.v.pipe.reset = true; this.snd.slow = 1; const c = this.r.back(this.S); this.S = null; return c; }
  static words(e, me) { const n = (s) => s === me ? 'You' : s.name, g = GUNS[e.k] || MELEE[e.k], far = GUNS[e.k] && e.dist > 3 ? `, ${Math.round(e.dist)} m` : ''; return [e.by === me ? `The last one: ${e.s.name}` : e.s === me ? `How ${e.by.name} got you` : `${n(e.by)} got ${n(e.s)}, and you were left`, `${g ? g.name : e.k === 'grenade' ? 'Grenade' : e.k === 'boat' ? 'Boat' : ''}${far}${e.z === 'head' && g ? ', in the head' : ''}`]; }
}

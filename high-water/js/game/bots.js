// What the other people on the island do: they loot, listen, look, shoot, take cover, patch themselves up and keep ahead of the water.
// They see only what a player could: every sighting is a line of sight test, it takes them time to notice, and they aim with a shaking hand.
import { clamp, smoothstep } from '../core/rng.js';
import { GUNS, MELEE, USE, AMMO, kindOf } from './weapons.js';
const A = Math.atan2, H = Math.hypot, PI = Math.PI, wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
// react: seconds before the first shot; err: degrees off at first; settle: how fast the aim closes in; see: eyesight in metres; brave: fights rather than runs
export const SKILL = {
  easy: { react: 0.85, err: 5.6, base: 1.65, settle: 0.8, see: 105, turn: 3.6, brave: 0.4, dmg: 0.62, burst: 0.8, fight: 0.8 },
  normal: { react: 0.52, err: 4.2, base: 0.95, settle: 1.15, see: 145, turn: 5.0, brave: 0.55, dmg: 0.8, burst: 1, fight: 1 },
  hard: { react: 0.30, err: 3.0, base: 0.55, settle: 1.7, see: 185, turn: 7.0, brave: 0.7, dmg: 1, burst: 1.15, fight: 1.15 },
};
const BEST = { pistol: [4, 26], m1911: [4, 24], smg: [4, 40], shotgun: [2, 14], akm: [10, 110], l1a1: [25, 170], rifle: [45, 260] };

export class Brain {
  constructor(sim, s, k) {
    this.sim = sim; this.s = s; const Q = sim.skill; this.k = k; this.see = Q.see * k; this.react = Q.react / k; this.err = Q.err / k; this.base = Q.base / k; this.settle = Q.settle * k; this.turn = Q.turn * k; this.brave = clamp(Q.brave * k); this.r = sim.rng; this.t = this.r.f(0, 1); this.foe = null; this.known = new Map(); // id -> {x,y,z,t,vis,seen}
    this.path = null; this.pi = 0; this.goal = null; this.gt = 0; this.stuck = 0; this.look = { yaw: 0, pitch: 0 }; this.aimE = [0, 0]; this.aimT = 0; this.burst = 0; this.pause = 0; this.strafe = 1; this.strT = 0; this.state = 'drop'; this.scan = 0; this.next = 0; this.item = null; this.skip = new Map(); this.alarm = 0; this.cover = null; this.rest = 0; this.sway = this.r.f(0, 9); this.fled = null; this.wp = this.r.f(0, 100);
  }
  // ---- senses
  hear(o, x, z, q, shot) { if (!this.s.alive || this.s.mode !== 'foot') return; const j = 4 + 22 * q, e = this.known.get(o.id); if (e && e.vis > 0.5) return; if (!shot && q > 0.8 && this.r.next() < 0.5) return; this.known.set(o.id, { x: x + this.r.f(-j, j), y: o.p[1], z: z + this.r.f(-j, j), t: this.sim.t, vis: e ? e.vis : 0, snd: 1 }); if (!this.foe && (q < 0.6 || !shot)) { this.heard = { x: x + this.r.f(-j, j), z: z + this.r.f(-j, j), t: this.sim.t, q }; } }
  shotAt(o, m) { this.alarm = this.sim.t; this.struck(o, 0.6); }
  struck(o, w = 1) { if (!this.s.alive) return; this.alarm = this.sim.t; const e = this.known.get(o.id) || {}; const d = H(o.p[0] - this.s.p[0], o.p[2] - this.s.p[2]), j = d * 0.06; this.known.set(o.id, { ...e, x: o.p[0] + this.r.f(-j, j), y: o.p[1], z: o.p[2] + this.r.f(-j, j), t: this.sim.t, vis: Math.max(e.vis || 0, 0.45 * w) }); if (!this.foe || w >= 1 && this.foe !== o && this.r.next() < 0.6) this.engage(o); }
  flee(n) { this.fled = { x: n.x, z: n.z, t: this.sim.t }; }
  // is this a fight worth having?  empty hands and early days make people careful
  keen(o, d) { const S = this.sim, s = this.s; if (!this.armed()) return d < 5 && s.hurtT < 4; if (s.hurtT < 5 || S.t - this.alarm < 2) return true; const early = clamp(S.tide.stage / 3 + (S.t > 75 ? 0.25 : 0)); return d < 13 + 170 * early * (0.4 + this.brave) + (S.soldiers.length - S.alive) * 1.8; }
  engage(o) { if (this.foe === o) return; if (!this.keen(o, H(o.p[0] - this.s.p[0], o.p[2] - this.s.p[2]))) return; this.foe = o; this.aimT = 0; this.wait = this.react * this.r.f(0.8, 1.4); const a = this.r.f(0, 2 * PI); this.aimE = [Math.cos(a), Math.sin(a) * 0.6]; this.cover = null; this.burst = 0; this.pause = 0; this.rethink = 0; }
  watch(dt) { // one or two people a tick
    const s = this.s, S = this.sim, L = S.soldiers; for (let n = 0; n < 2; n++) { const o = L[this.scan = (this.scan + 1) % L.length]; if (o === s || !o.alive || o.mode === 'ship') { this.known.delete(o.id); if (this.foe === o) this.foe = null; continue; } this.glance(o, dt * L.length / 2); } if (this.foe && this.foe.alive) this.glance(this.foe, dt * 2); }
  glance(o, dt) {
    const s = this.s, S = this.sim, e = s.eye(this._e ||= [0, 0, 0]), q = o.eye(this._q ||= [0, 0, 0]), dx = q[0] - e[0], dy = q[1] - e[1], dz = q[2] - e[2], d = H(dx, dy, dz); let K = this.known.get(o.id); const storm = 1 - 0.35 * clamp(S.tide.stage / 6), R = this.see * storm * (s.gun && GUNS[s.gun.k].scope ? 1.4 : 1); let v = 0;
    if (d < R) { const a = Math.abs(wrap(A(dx, -dz) - s.yaw)), fov = d < 9 ? 2.2 : this.foe === o ? 1.5 : 1.05; if (a < fov) { let ex = 1; const c1 = S.sp.clear(e[0], e[1], e[2], q[0], q[1] - 0.05, q[2]); const c2 = c1 || S.sp.clear(e[0], e[1], e[2], o.p[0], o.p[1] + (o.crouch > 0.5 ? 0.5 : 0.95), o.p[2]); if (c2 && !S.fogged(e[0], e[1], e[2], q[0], q[1], q[2])) { ex = c1 ? 1 : 0.6; const mv = clamp((o.speed || 0) / 4), hush = o.crouch > 0.5 ? 0.45 : 1, grass = S.T.grass ? (o.crouch > 0.5 && d > 14 ? 0.55 : 1) : 1, lit = o.fireT < 1.5 ? 3 : 1; v = (0.35 + mv * 0.9) * hush * grass * lit * ex * (1 - a / fov * 0.55) * (d < 12 ? 6 : 1.9 * (1 - d / R) + 0.25) * (o.mode === 'chute' || o.mode === 'fall' ? 0.5 : 1); } } }
    if (v > 0) { if (!K) this.known.set(o.id, K = { x: 0, y: 0, z: 0, t: 0, vis: 0 }); K.vis = Math.min(1.2, K.vis + v * dt * 1.4 * this.k); if (K.vis > 0.5) { K.x = o.p[0]; K.y = o.p[1]; K.z = o.p[2]; K.t = S.t; K.seen = S.t; K.d = d; } } else if (K) { K.vis = Math.max(0, K.vis - dt * 0.55); if (S.t - K.t > 14) this.known.delete(o.id); }
    if (K) K.los = v > 0;
  }
  pickFoe() { const s = this.s, S = this.sim; let best = null, bs = -1e9; for (const [id, K] of this.known) { const o = S.soldiers[id]; if (!o.alive || K.vis < 0.5 || S.t - (K.seen || 0) > 5) continue; const d = K.d || 50; if (o !== this.foe && !this.keen(o, d)) continue; const sc = -d + (o === this.foe ? 18 : 0) + (K.los ? 25 : 0) + (100 - o.hp) * 0.15 + (s.hurtT < 3 ? 5 : 0); if (sc > bs) { bs = sc; best = o; } } if (best && best !== this.foe) this.engage(best); if (this.foe && (!this.foe.alive || !this.known.has(this.foe.id) || S.t - this.known.get(this.foe.id).t > 9)) this.foe = best; }

  // ---- plans
  pickDrop() { // spread out over the island, a few to each place
    const S = this.sim, L = S.B.loot, r = this.r; const h = S.ship; let best = null, bs = -1e9; for (let k = 0; k < 22; k++) { const l = r.pick(L).p; if (S.sp.ground(l[0], l[2]) < 1.5) continue; const along = l[0] * h.dx + l[2] * h.dz, off = Math.abs(l[0] * -h.dz + l[2] * h.dx); let crowd = 0; for (const o of S.soldiers) if (o.brain?.dropAt) { const q = H(o.brain.dropAt[0] - l[0], o.brain.dropAt[2] - l[2]); if (q < 60) crowd += 1.5 - q / 60; } const sc = r.f(0, 34) - crowd * 26 - Math.max(0, off - 130) * 0.5; if (sc > bs) { bs = sc; best = l; } } this.dropAt = best || [0, 0, 0]; this.leapAt = this.dropAt[0] * h.dx + this.dropAt[2] * h.dz - r.f(15, 45); }
  landed() { this.state = 'loot'; this.path = null; this.gt = 0; }
  go(x, y, z, why) { const s = this.s, S = this.sim; const t = S.tide, wet = (px, py, pz) => { const w = S.sp.seaAt(px, pz) - py; return w > 1.2 ? 6 : w > 0.3 ? 1.2 : 0; }; this.path = S.nav.path(s.p[0], s.p[1], s.p[2], x, y, z, wet); this.pi = 1; this.goal = this.path ? { x, y, z, why } : null; this.stuck = 0; this.legT = S.t; return !!this.path; }
  bestGun(d) { const s = this.s; let b = -1, bs = -1e9; s.guns.forEach((g, i) => { if (!g) return; const G = GUNS[g.k], [n, f] = BEST[g.k], am = g.mag + (s.ammo[G.ammo] || 0); let sc = d < n ? -(n - d) * 1.4 : d > f ? -(d - f) * 0.5 : 6; sc += { pistol: 0, m1911: 1, smg: 8, shotgun: 7, akm: 13, l1a1: 13, rifle: 9 }[g.k]; if (am <= 0) sc -= 1000; else if (g.mag <= 0) sc -= 9; if (i === s.slot) sc += 4; if (sc > bs) { bs = sc; b = i; } }); return bs < -500 ? -1 : b; }
  armed() { const s = this.s; return s.guns.some(g => g && g.mag + (s.ammo[GUNS[g.k].ammo] || 0) > 0); }

  think(dt) {
    const s = this.s, S = this.sim, c = s.c, r = this.r; this.t += dt; c.fire = false; c.jump = false; c.use = false; c.reload = false; c.lean = 0; c.walk = false;
    if (s.mode === 'ship') { const h = S.ship; if (h.x * h.dx + h.z * h.dz > this.leapAt) c.jump = true; s.yaw = A(h.dx, -h.dz); return; }
    if (s.mode === 'fall' || s.mode === 'chute') { const dx = this.dropAt[0] - s.p[0], dz = this.dropAt[2] - s.p[2], d = H(dx, dz), w = A(dx, -dz); s.yaw += wrap(w - s.yaw) * Math.min(1, dt * 1.5); s.pitch = -0.4; c.mz = clamp(d / 14); c.mx = 0; c.run = false; return; }
    this.watch(dt); if (this.t > this.next) { this.next = this.t + 0.25; this.pickFoe(); this.plan(); }
    if (this.foe) this.fight(dt); else this.roam(dt); this.steer(dt);
  }
  plan() {
    const s = this.s, S = this.sim, r = this.r, t = S.tide; if (this.fled && S.t - this.fled.t < 2.2) { if (this.state !== 'flee') { this.state = 'flee'; const a = A(s.p[0] - this.fled.x, s.p[2] - this.fled.z); this.path = null; this.away = a; } return; } else if (this.state === 'flee') { this.state = 'loot'; this.path = null; }
    // the water comes first
    const here = S.dry(s.p[0], s.p[2], s.p[1]), eta = t.rising ? 0 : t.left, wet = S.sp.seaAt(s.p[0], s.p[2]) > s.p[1] - 0.6; const need = here < 1.2 && (eta < 26 + (this.wp % 20) || t.rising) || wet && s.mode === 'swim' || wet && !this.foe; if (need && this.state !== 'safe') { if (this.toSafety()) { this.state = 'safe'; this.item = null; } } else if (this.state === 'safe' && (!this.path || here > 1.5 && !wet)) { this.state = 'loot'; this.gt = 0; }
    if (this.foe) return; // patch up when it is quiet
    if (s.hp < 72 && !s.act && S.t - this.alarm > 3.5 && this.state !== 'safe' && s.mode === 'foot') { const k = s.hp < 55 && s.use.medbox ? 'medbox' : s.use.bandage ? 'bandage' : s.use.medbox ? 'medbox' : ''; if (k && s.hp < USE[k].cap) { s.c.heal = k; this.rest = S.t + USE[k].t + 0.2; } }
    const g = s.gun; if (g && !s.act) { const G = GUNS[g.k]; if (g.mag < G.mag * 0.7 && s.ammo[G.ammo] > 0) s.c.reload = true; } if (!g && !s.act && this.armed()) s.c.swap = Math.max(0, this.bestGun(30));
    if (this.state === 'loot' || this.state === 'hunt' || this.state === 'hold') { if (!this.path || this.pi >= this.path.length) this.newGoal(); }
  }
  toSafety() { const s = this.s, S = this.sim, r = this.r; let best = null, bs = -1e9; const stage = S.tide.stage; for (let k = 0; k < 26; k++) { let x, z; if (k < 8) { x = s.p[0] + r.f(-45, 45); z = s.p[2] + r.f(-45, 45); } else { const h = S.hill, R = k < 18 ? 130 : 60; x = h.x + r.f(-R, R); z = h.z + r.f(-R, R); } const d1 = S.dry(x, z), d2 = S.dry(x, z, undefined, 1); if (d1 < 1.5) continue; const d = H(x - s.p[0], z - s.p[2]), sc = -d * 0.8 + Math.min(d2, 4) * 9 + r.f(0, 22) - (S.nav.inside(x, z) ? 30 : 0); if (sc > bs) { bs = sc; best = [x, z]; } } if (!best) { const h = S.hill; best = [h.x + r.f(-14, 14), h.z + r.f(-14, 14)]; } return this.go(best[0], S.sp.ground(best[0], best[1]), best[1], 'safe'); }
  newGoal() {
    const s = this.s, S = this.sim, r = this.r; const time = S.tide.left;
    if ((S.alive <= 6 || S.tide.stage >= 3) && this.armed() && s.hp > 55 && r.next() < 0.55) { // few left: go looking for them
      const L = S.soldiers.filter(o => o.alive && o !== s && o.mode !== 'ship'), o = L.length && r.pick(L); if (o) { const x = o.p[0] + r.f(-26, 26), z = o.p[2] + r.f(-26, 26); if (S.dry(x, z) > 0.8 && this.go(x, S.sp.ground(x, z), z, 'hunt')) { this.state = 'hunt'; return; } } }
    for (const q of S.crates) if (q.land && q.t < 90 && !(this.saw ||= new Set()).has(q.id)) { this.saw.add(q.id); const d = H(q.x - s.p[0], q.z - s.p[2]); if (d < 170 && s.hp > 45 && r.next() < 0.5 * this.brave && S.dry(q.x, q.z, q.y) > 0.8 && this.go(q.x + r.f(-2, 2), q.y, q.z + r.f(-2, 2), 'hunt')) { this.state = 'hunt'; return; } }
    let best = null, bs = 0; const R = this.armed() ? 60 : 110; for (const i of S.items) { if (i.dead || this.skip.get(i.id) > S.t) continue; const d = H(i.p[0] - s.p[0], i.p[2] - s.p[2]) + Math.abs(i.p[1] - s.p[1]) * 3; if (d > R) continue; if (S.dry(i.p[0], i.p[2], i.p[1]) < 0.5 && time < 25 || S.sp.seaAt(i.p[0], i.p[2]) > i.p[1] - 0.2) continue; const w = S.want(s, i); if (w <= 0) continue; const sc = w * 10 / (7 + d); if (sc > bs) { bs = sc; best = i; } }
    if (best && bs > 0.45 && (this.go(...best.p, 'item'))) { this.item = best; this.state = 'loot'; return; } if (best) this.skip.set(best.id, S.t + 30);
    // someone was shooting over there: go and see, or get up high and wait
    const h = this.heard; if (h && S.t - h.t < 12 && this.armed() && s.hp > 60 && r.next() < this.brave) { this.heard = null; if (S.dry(h.x, h.z) > 1 && this.go(h.x + r.f(-14, 14), S.sp.ground(h.x, h.z), h.z + r.f(-14, 14), 'hunt')) { this.state = 'hunt'; return; } }
    for (let k = 0; k < 8; k++) { const l = r.next() < 0.65 ? r.pick(S.B.loot).p : [S.hill.x + r.f(-90, 90), 0, S.hill.z + r.f(-90, 90)]; const y = l[1] || S.sp.ground(l[0], l[2]), d = H(l[0] - s.p[0], l[2] - s.p[2]); if (d < 12 || d > 170 || S.dry(l[0], l[2], y) < 1.5 || S.dry(l[0], l[2], y, 1) < 0 && r.next() < 0.6) continue; if (this.go(l[0], y, l[2], 'roam')) { this.state = 'hunt'; return; } }
    this.state = 'hold'; this.path = null; this.rest = S.t + r.f(2, 5);
  }
  // somewhere near by where the enemy cannot see
  findCover(o, K) { const s = this.s, S = this.sim, r = this.r; let best = null, bs = -1e9; const ex = K.x, ey = K.y + 1.5, ez = K.z; for (let k = 0; k < 14; k++) { const a = r.f(0, 2 * PI), d = r.f(2.5, 13), x = s.p[0] + Math.cos(a) * d, z = s.p[2] + Math.sin(a) * d; if (!S.nav.free(x, z)) continue; const y = S.sp.ground(x, z); if (Math.abs(y - s.p[1]) > 3 || S.sp.seaAt(x, z) > y - 0.2) continue; const lo = !S.sp.clear(ex, ey, ez, x, y + 0.7, z), hi = !S.sp.clear(ex, ey, ez, x, y + 1.55, z); if (!lo) continue; const sc = (hi ? 4 : 8) - d * 0.45 + r.f(0, 3) - (S.nav.walk(s.p[0], s.p[2], x, z, 1) ? 0 : 6); if (sc > bs) { bs = sc; best = { x, y, z, low: !hi, t: S.t }; } } return best; }

  fight(dt) {
    const s = this.s, S = this.sim, c = s.c, r = this.r, o = this.foe, K = this.known.get(o.id); if (!K) { this.foe = null; return; } const los = K.los && K.vis > 0.5, e = s.eye([0, 0, 0]); let d = H(K.x - e[0], K.z - e[2]);
    if (s.act && s.act.k === 'use' && (los || S.t - this.alarm < 1)) { c.fire = true; s.trig = false; } // drop the bandage
    const w = this.bestGun(d); if (w >= 0 && w !== s.slot && !s.act) c.swap = w; else if (w < 0 && s.slot !== 2 && !s.act) c.swap = 2; const g = s.gun, G = g && GUNS[g.k];
    // where to point: at the body, ahead of a runner, above for the drop
    const lagT = los ? 0 : S.t - K.t, tz = o.crouch > 0.5 ? 0.62 : d < 40 && this.k > 1.02 ? 1.42 : 1.18; let tx = los ? o.p[0] : K.x, ty = (los ? o.p[1] : K.y) + tz, tq = los ? o.p[2] : K.z; if (G) { const tf = d / G.v; if (los) { tx += o.v[0] * tf * 0.9; tq += o.v[2] * tf * 0.9; ty += o.v[1] * tf * 0.7; } ty += 4.9 * tf * tf - 9.81 * 100 / (2 * G.v * G.v) * d; }
    this.aimT += los ? dt : -dt * 0.6; this.aimT = clamp(this.aimT, 0, 6); const amp = (this.base + (this.err - this.base) * Math.exp(-this.aimT * this.settle)) * PI / 180, sw = this.sway + this.t; const mvE = clamp(H(o.v[0], o.v[2]) / 5) * 0.55 + clamp((s.speed || 0) / 4) * 0.5 + (S.t - this.alarm < 0.6 ? 0.35 : 0), near = d < 8 ? 0.55 : 1; const ox = (this.aimE[0] * Math.exp(-this.aimT * this.settle * 0.8) + Math.sin(sw * 1.9) * 0.55 + Math.sin(sw * 3.7 + 1) * 0.35) * amp * (1 + mvE) / near * Math.min(1, near + 0.2), oy = (this.aimE[1] * Math.exp(-this.aimT * this.settle * 0.8) + Math.cos(sw * 2.3) * 0.40 + Math.sin(sw * 4.4) * 0.25) * amp * (1 + mvE * 0.6);
    const yw = A(tx - e[0], -(tq - e[2])), pt = A(ty - e[1], H(tx - e[0], tq - e[2])); this.aim(yw + ox, pt + oy, dt, 1.7); const off = H(wrap(s.yaw - yw), s.pitch - pt);
    // range decides how to move
    const hurt = s.hp < 42, dry = g && g.mag <= 0, busy = s.act && (s.act.k === 'reload' || s.act.k === 'use'); if (this.t > this.rethink) { this.rethink = this.t + r.f(0.7, 1.4); if (this.state !== 'safe') { const wantCover = (hurt || busy || s.hurtT < 1.2 && r.next() > this.brave || d > 45 && r.next() < 0.5) && d > 7; if (wantCover && (!this.cover || S.t - this.cover.t > 5)) { this.cover = this.findCover(o, K); if (this.cover) this.path = [{ x: s.p[0], y: s.p[1], z: s.p[2] }, this.cover], this.pi = 1, this.legT = S.t; } else if (!wantCover) this.cover = null; } this.strafe = r.next() < 0.5 ? -1 : 1; this.duck = d > 18 && r.next() < 0.45; }
    c.run = false; c.ads = !!G && d > (G.cls === 'Shotgun' ? 7 : 5) && los; c.crouch = this.duck && los && !this.cover || this.cover?.low && this.at(this.cover, 1); c.mx = 0; c.mz = 0;
    if (this.state === 'safe' && this.path) this.follow(dt, d > 25 || !los); else if (this.cover && !this.at(this.cover, 0.7)) { this.follow(dt, d > 14); } else if (this.cover && busy) { c.crouch = true; }
    else if (!los) { // lost sight: press on, or sit tight
      if (S.t - K.t > 1.1 && !hurt && this.armed() && this.brave > 0.35) { if ((!this.path || this.goal?.why !== 'chase' || this.pi >= this.path.length) && S.t > (this.chT || 0)) { this.chT = S.t + 2; if (S.dry(K.x, K.z, K.y) > 0.3) this.go(K.x, K.y, K.z, 'chase'); } if (this.path && this.goal?.why === 'chase') { this.follow(dt, d > 30); c.ads = false; c.walk = d < 14; } } }
    else { const [n, f] = g ? BEST[g.k] : [0, 1.2]; let fw = d > f * 0.9 ? 1 : d < n ? -0.8 : 0; if (!g) fw = d > 1.3 ? 1 : 0; const st = d < 45 && !c.crouch ? this.strafe * (d < 20 ? 0.9 : 0.55) : 0; const x = Math.cos(s.yaw) * st + Math.sin(s.yaw) * fw, z = Math.sin(s.yaw) * st - Math.cos(s.yaw) * fw; if (S.nav.free(s.p[0] + x * 1.2, s.p[2] + z * 1.2) || S.nav.inside(s.p[0], s.p[2])) { c.mx = st; c.mz = fw; } else this.strafe *= -1; if (s.bump && this.r.next() < 0.1) this.strafe *= -1; if (!g && d > 4) c.run = true; }
    // shoot in bursts, with a pause to steady
    this.wait -= los ? dt : 0; this.pause -= dt; if (g && los && this.wait <= 0) { const tol = Math.max(0.013, 0.34 / Math.max(d, 1)) * (this.aimT > 1.2 ? 1.2 : 2.0); if (dry) { if (!s.act) c.reload = true; const alt = s.guns[1 - s.slot]; if (d < 18 && alt && alt.mag > 0 && !s.act) c.swap = 1 - s.slot; } else if (this.pause <= 0 && off < tol && s.ads > (c.ads ? 0.75 : -1)) { if (G.auto) { if (this.burst <= 0) this.burst = d < 12 ? r.i(6, 14) : d < 40 ? r.i(3, 7) : r.i(2, 4); c.fire = true; if (s.fireT < dt * 1.5) { this.burst--; if (this.burst <= 0) this.pause = (d < 12 ? 0.15 : 0.35 + d * 0.004) * r.f(0.7, 1.4) / S.skill.burst; } } else { c.fire = !s.trig; if (s.fireT < dt * 1.5) this.pause = (G.bolt ? 0.5 : d < 15 ? 0.13 : 0.24 + d * 0.0035) * r.f(0.7, 1.6) / S.skill.burst; } } } else if (!g && d < 1.9 && off < 0.5) c.fire = !s.trig;
    if (g && !los && !s.act && g.mag < G.mag * 0.4 && s.ammo[G.ammo] > 0) c.reload = true;
    // flush them out
    if (s.thr.grenade > 0 && !los && !s.act && d > 10 && d < 32 && S.t - K.t < 4 && S.t - K.t > 1 && r.next() < 0.25 * dt) { c.swap = 3; this.lob = S.t + 2.5; } if (s.slot === 3 && !s.act) { s.pitch = clamp(0.28 + (d - 15) * 0.012, 0.1, 0.75); c.fire = !s.trig; }
    if (hurt && !los && s.hurtT > 2.5 && !s.act && S.t - K.t > 2) { const k = s.use.bandage ? 'bandage' : s.use.medbox ? 'medbox' : ''; if (k) c.heal = k; }
  }
  at(p, r) { return H(p.x - this.s.p[0], p.z - this.s.p[2]) < r; }
  roam(dt) {
    const s = this.s, S = this.sim, c = s.c, r = this.r; c.ads = false; c.crouch = false; c.mx = c.mz = 0; c.run = false;
    if (this.state === 'flee') { const a = this.away; c.run = true; this.aim(A(Math.sin(a), -Math.cos(a)), 0, dt, 1.4); c.mz = 1; return; }
    if (S.t < this.rest || s.act && s.act.k === 'use') { c.crouch = true; this.gaze(dt); return; }
    if (this.path && this.pi < this.path.length) { const far = this.pi < this.path.length - 2 || H(this.path.at(-1).x - s.p[0], this.path.at(-1).z - s.p[2]) > 9; this.follow(dt, far && (this.state === 'safe' || !this.armed() || S.t - this.alarm < 6 || (this.wp + this.t * 0.05) % 3 < 1.9)); }
    else this.gaze(dt);
    const i = this.item; if (i) { if (i.dead) { this.item = null; this.path = null; } else { const d = H(i.p[0] - s.p[0], i.p[2] - s.p[2]); if (d < 1.35 && Math.abs(i.p[1] - s.p[1]) < 1.6) { c.mz = 0; this.pickT = (this.pickT || 0) + dt; if (this.pickT > 0.35) { this.pickT = 0; c.pick = i; this.item = null; this.path = null; this.skip.set(i.id, S.t + 40); // sweep up what lies beside it
        for (const q of S.items) if (!q.dead && q !== i && H(q.p[0] - s.p[0], q.p[2] - s.p[2]) < 1.5 && Math.abs(q.p[1] - s.p[1]) < 1.5 && S.want(s, q) > 0) { this.item = q; this.path = [{ x: s.p[0], y: s.p[1], z: s.p[2] }, { x: q.p[0], y: q.p[1], z: q.p[2] }]; this.pi = 1; this.legT = S.t; break; } } } else if (!this.path || this.pi >= this.path.length) { this.skip.set(i.id, S.t + 40); this.item = null; } } }
  }
  gaze(dt) { if (this.t > (this.gzT || 0)) { this.gzT = this.t + this.r.f(1.2, 3); const h = this.heard; this.gz = h && this.sim.t - h.t < 6 ? A(h.x - this.s.p[0], -(h.z - this.s.p[2])) : this.s.yaw + this.r.f(-1.6, 1.6); } this.aim(this.gz, 0, dt, 0.6); }
  aim(y, p, dt, k) { const s = this.s, m = this.turn * k * dt, dy = wrap(y - s.yaw), dp = p - s.pitch, e = 1 - Math.exp(-dt * 11 * k); s.yaw += clamp(dy * e, -m, m); s.pitch = clamp(s.pitch + clamp(dp * e, -m, m), -1.4, 1.4); }
  // walk the path. while fighting the eyes stay on the enemy and the feet go sideways
  follow(dt, run) {
    const s = this.s, S = this.sim, c = s.c, P = this.path; if (!P || this.pi >= P.length) return; let w = P[this.pi]; let dx = w.x - s.p[0], dz = w.z - s.p[2], d = H(dx, dz); const last = this.pi === P.length - 1; if (d < (last ? 0.45 : w.in ? 0.42 : 0.75) && Math.abs(w.y - s.p[1]) < 2) { this.pi++; this.legT = S.t; this.stuck = 0; if (this.pi >= P.length) return; w = P[this.pi]; dx = w.x - s.p[0]; dz = w.z - s.p[2]; d = H(dx, dz); }
    let yw = A(dx, -dz); // keep apart from each other
    for (const o of S.soldiers) if (o !== s && o.alive && Math.abs(o.p[0] - s.p[0]) < 1 && Math.abs(o.p[2] - s.p[2]) < 1 && Math.abs(o.p[1] - s.p[1]) < 1.5) yw += 0.7;
    if (this.foe) { const a = wrap(yw - s.yaw); c.mz = Math.cos(a); c.mx = Math.sin(a); c.run = run && Math.abs(a) < 0.9; } else { const lk = this.heard && S.t - this.heard.t < 3 && !run ? A(this.heard.x - s.p[0], -(this.heard.z - s.p[2])) : yw + (run ? 0 : Math.sin(this.t * 0.6 + this.wp) * 0.35); this.aim(lk, clamp((w.y - s.p[1]) / Math.max(d, 2), -0.4, 0.4), dt, 1.1); const a = wrap(yw - s.yaw); c.mz = Math.cos(a); c.mx = Math.sin(a); if (Math.abs(a) > 1.2 && !w.in) { c.mz *= 0.4; c.mx *= 0.4; } c.run = run && Math.abs(a) < 0.5 && !w.in && d > 1.2; if (w.in && d < 1.2) c.walk = true; }
    // doors in the way
    if (((this.t * 60) | 0) % 6 === 0) { const l = d || 1, h = S.sp.ray(s.p[0], s.p[1] + 1, s.p[2], dx / l, 0, dz / l, Math.min(1.3, l)); if (h && h.door && h.door.want === 0) { S.sp.toggleDoor(h.door, s.p[0], s.p[2]); S.ev('door', { d: h.door, open: true }); } }
    if ((s.speed || 0) < 0.5 && s.mode !== 'ship') this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2); if (this.stuck > 0.45 && this.r.next() < dt * 5) c.jump = true; if (this.stuck > 1.4 || S.t - this.legT > 14 + d) { this.stuck = 0; if (this.item) this.skip.set(this.item.id, S.t + 60); this.item = null; this.path = null; this.cover = null; if (this.state !== 'safe') { const a = this.r.f(0, 2 * PI); this.path = [{ x: s.p[0], y: s.p[1], z: s.p[2] }, { x: s.p[0] + Math.cos(a) * 2.2, y: s.p[1], z: s.p[2] + Math.sin(a) * 2.2 }]; this.pi = 1; this.legT = S.t - 11; } else this.state = 'loot'; }
  }
  steer() { const s = this.s; if (s.mode === 'swim') { s.c.crouch = false; if (!this.path && !this.foe) this.plan(); } }
}

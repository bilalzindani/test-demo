// The match itself: people, bullets, grenades, loot and the tide. Runs at a fixed 60 steps a second, with no drawing or sound:
// whatever the page should show or play is pushed on `events`.
import { Rng, clamp } from '../core/rng.js';
import { HILLS, SETUP } from '../map/island.js';
import { GUNS, MELEE, AMMO, USE, THROW, GEAR, CARRY, rollLoot, kindOf, weightOf, itemName } from './weapons.js';
import { SU } from './space.js';
import { Brain, SKILL } from './bots.js';

const D2R = Math.PI / 180, G = 9.81, lerp = (a, b, t) => a + (b - a) * t;
export const STAGES = [ // seconds to wait, seconds to rise, level reached (m above the sea at the start)
  { wait: 80, rise: 30, to: 3.4 }, { wait: 62, rise: 30, to: 6.8 }, { wait: 56, rise: 28, to: 10.6 }, { wait: 50, rise: 28, to: 14.4 }, { wait: 44, rise: 26, to: 18.2 }, { wait: 38, rise: 26, to: 22.0 }, { wait: 30, rise: 90, to: 38 }];
export const PEOPLE = ['keel', 'marl', 'harrow', 'rook', 'sorrel', 'petra', 'tamsin', 'wren'];
const NAMES = ['Ansel', 'Brock', 'Cass', 'Dunmore', 'Edda', 'Fitch', 'Greaves', 'Holt', 'Isolde', 'Jory', 'Kestrel', 'Lomax', 'Maude', 'Nye', 'Osric', 'Pike', 'Quill', 'Ravenna', 'Silas', 'Thorne', 'Una', 'Voss', 'Wick', 'Yarrow', 'Zeb', 'Bramwell', 'Corin', 'Hester', 'Lark', 'Merrow'];
export const STAND = 1.64, CROUCH = 1.06;

export class Soldier {
  constructor(id, name, person) {
    this.id = id; this.name = name; this.person = person; this.p = [0, 0, 0]; this.q = [0, 0, 0]; this.v = [0, 0, 0]; this.yaw = 0; this.pitch = 0; this.mode = 'ship'; this.crouch = 0; this.lean = 0; this.ground = true; this.hp = 100; this.alive = true; this.breath = 1; this.wet = 0; this.air = 0; this.stepAcc = 0; this.surf = 0;
    this.guns = [null, null]; this.melee = 'fists'; this.ammo = {}; this.use = {}; this.thr = {}; this.vest = null; this.helmet = null; this.pack = null; this.slot = 2; this.last = 0; this.act = null; this.ads = 0; this.sprint = 0; this.cool = 0; this.bloom = 0; this.kick = [0, 0]; this.fireT = 9; this.hurtT = 9; this.shots = 0; this.trig = false;
    this.c = { mx: 0, mz: 0, run: false, crouch: false, jump: false, fire: false, ads: false, reload: false, use: false, lean: 0, swap: -1, heal: '', chute: false }; this.st = { kills: 0, dmg: 0, shots: 0, hits: 0, heads: 0, long: 0, t: 0, place: 0 }; this.brain = null; this.deathT = 0; this.eyeY = STAND; this.stamina = 1; this.cold = 0; this.assist = null;
  }
  get gun() { return this.slot < 2 ? this.guns[this.slot] : null; }
  get held() { return this.slot < 2 ? this.guns[this.slot]?.k : this.slot === 2 ? this.melee : this.slot === 3 ? 'grenade' : 'smoke'; }
  load() { let w = 0; for (const [k, n] of Object.entries(this.ammo)) w += weightOf(k, n / AMMO[k].box * 10); for (const [k, n] of Object.entries(this.use)) w += weightOf(k, n); for (const [k, n] of Object.entries(this.thr)) w += weightOf(k, n); return w; }
  cap() { return CARRY + (this.pack ? GEAR[this.pack.k].cap : 0); }
  eye(o = [0, 0, 0]) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), l = this.lean * 0.34; o[0] = this.p[0] + c * l; o[1] = this.p[1] + this.eyeY - Math.abs(this.lean) * 0.06; o[2] = this.p[2] + s * l; return o; }
  dir(o = [0, 0, 0]) { const c = Math.cos(this.pitch); o[0] = Math.sin(this.yaw) * c; o[1] = Math.sin(this.pitch); o[2] = -Math.cos(this.yaw) * c; return o; }
}

export class Sim {
  constructor({ world, space, nav, seed = 1, bots = 23, skill = 'normal', person = 0, name = 'You', spectate = false }) {
    this.T = world.T; this.B = world.B; this.sites = world.SITES; this.sp = space; this.nav = nav; this.rng = new Rng(seed); this.t = 0; this.events = []; this.bullets = []; this.nades = []; this.clouds = []; this.items = []; this.iid = 1; this.over = false; this.skill = SKILL[skill]; this.noises = []; this.frame = 0;
    for (const d of space.doors) { d.want = d.a = d.open ? d.open * 1.9 : 0; } for (const p of space.panes) p.broken = false;
    // the hill that stays dry the longest, and a wind that keeps it so
    { const r = this.rng, L = HILLS.filter(h => h.h > 20); const top = (h, w) => h.h - SETUP * (w[0] * h.x + w[1] * h.z); let h, w; for (let k = 0; k < 60; k++) { h = r.pick(L); const l = Math.hypot(h.x, h.z) || 1, a = Math.atan2(-h.z / l, -h.x / l) + r.f(-0.7, 0.7); w = [Math.cos(a), Math.sin(a)]; if (L.every(o => o === h || top(o, w) < top(h, w) - 0.8)) break; } this.hill = h; this.wind = w; space.sea.wx = w[0]; space.sea.wz = w[1]; space.sea.level = 0; this.tide = { stage: 0, rising: false, left: STAGES[0].wait + 40, level: 0, from: 0, to: 0, next: STAGES[0].to }; }
    this.ship = (() => { const a = this.rng.f(0, 6.283), r = 380, off = this.rng.f(-60, 60), dx = Math.cos(a), dz = Math.sin(a); return { x: -dx * r - dz * off, z: -dz * r + dx * off, y: 175, dx, dz, v: 27, len: 2 * r }; })();
    const names = NAMES.slice(); for (let i = names.length - 1; i > 0; i--) { const j = this.rng.i(0, i);[names[i], names[j]] = [names[j], names[i]]; }
    this.soldiers = []; for (let i = 0; i <= bots; i++) { const bot = i > 0 || spectate, s = new Soldier(i, bot ? names[i % names.length] : name, bot ? this.rng.i(0, 7) : person); if (bot) s.brain = new Brain(this, s, this.rng.f(0.8, 1.2)); this.soldiers.push(s); } this.player = spectate ? null : this.soldiers[0]; this.alive = this.soldiers.length;
    this.spawnLoot(); for (const s of this.soldiers) if (s.brain) s.brain.pickDrop();
  }
  ev(t, o) { this.events.push({ t, ...o }); }

  // ---------------- loot
  spawnLoot() { const r = this.rng; for (const l of this.B.loot) { if (r.next() < 0.10) continue; const q = rollLoot(l.k, r); this.drop(q.k, q.n, l.p, r.f(0, 6.28)); if (GUNS[q.k]) { const a = GUNS[q.k].ammo; this.drop(a, AMMO[a].box, this.beside(l.p, 0.34, r), r.f(0, 6.28)); if (r.next() < 0.6) this.drop(a, AMMO[a].box, this.beside(l.p, 0.36, r), r.f(0, 6.28)); } else if (r.next() < 0.35) { const q2 = rollLoot(l.k, r); if (!GUNS[q2.k]) this.drop(q2.k, q2.n, this.beside(l.p, 0.36, r), r.f(0, 6.28)); } } }
  beside(p, d, r) { for (let k = 0; k < 8; k++) { const a = r.f(0, 6.28), x = p[0] + Math.cos(a) * d, z = p[2] + Math.sin(a) * d, y = this.sp.floor(x, z, p[1] + 0.15); if (Math.abs(y - p[1]) < 0.12 && this.sp.clear(p[0], p[1] + 0.12, p[2], x, y + 0.12, z, false)) return [x, y + 0.01, z]; } return [p[0], p[1], p[2]]; }
  drop(k, n, p, ry = 0, o = {}) { const it = { id: this.iid++, k, n, p: [p[0], p[1], p[2]], ry, dead: false, ...o }; this.items.push(it); return it; }
  // what the soldier is looking at: an item or a door
  focus(s, reach = 2.3) { const e = s.eye(this._e ||= [0, 0, 0]), d = s.dir(this._d ||= [0, 0, 0]); let best = null, bs = 0.86; for (const i of this.items) { if (i.dead) continue; const dx = i.p[0] - e[0], dy = i.p[1] + 0.08 - e[1], dz = i.p[2] - e[2]; if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue; const l = Math.hypot(dx, dy, dz); if (l > reach) continue; const c = (dx * d[0] + dy * d[1] + dz * d[2]) / l + 0.05 * (1 - l / reach); if (c > bs) { bs = c; best = i; } }
    let door = null, dt = 2.4; const h = this.sp.ray(e[0], e[1], e[2], d[0], d[1], d[2], 2.4); if (h && h.door) { door = h.door; dt = h.t; } if (!best && !door) this.sp.near(s.p[0], s.p[2], 1.8, c => { for (const q of c.d) { const dx = q.p[0] - e[0], dz = q.p[2] - e[2], l = Math.hypot(dx, dz); if (l < dt && Math.abs(q.p[1] - s.p[1]) < 1.4 && (l < 0.5 || (dx * d[0] + dz * d[2]) / l > 0.55)) { dt = l; door = q; } } }); if (best && door && bs < 0.97) best = null; return { item: best, door: best ? null : door }; }
  // is it worth having?  used by the bots and by the label on screen
  want(s, i) {
    const k = i.k, kd = kindOf(k), have = s.guns.filter(Boolean); if (kd === 'gun') { const V = { pistol: 1, m1911: 1.2, smg: 3, shotgun: 2.6, akm: 5, l1a1: 5.2, rifle: 4.4 }; if (have.length < 2) return have.some(g => g.k === k) ? 0.5 : 3 + V[k]; const w = Math.min(...have.map(g => V[g.k])); return V[k] > w + 0.5 && !have.some(g => g.k === k) ? 2 + V[k] - w : 0; }
    if (kd === 'ammo') { const uses = have.some(g => GUNS[g.k].ammo === k), n = s.ammo[k] || 0; return uses && n < AMMO[k].box * 4 ? 3.2 - n / AMMO[k].box * 0.6 : 0; } if (kd === 'use') { const n = s.use[k] || 0; return n < (k === 'bandage' ? 5 : 2) ? 2.6 - n * 0.3 : 0; } if (kd === 'throw') return (s.thr[k] || 0) < 2 ? 1.6 : 0; if (kd === 'melee') return s.melee === 'fists' ? 1.2 : 0; const g = GEAR[k], cur = s[g.slot]; return !cur || g.lv > GEAR[cur.k].lv || g.dur && cur.dur < i.dur * 0.6 ? 3.4 + g.lv : 0;
  }
  take(s, i) {
    if (i.dead) return false; const k = i.k, kd = kindOf(k); const back = (kk, n, o) => this.drop(kk, n, this.beside(s.p, 0.5, this.rng), s.yaw, o);
    if (kd === 'gun') { let j = s.guns[0] ? s.guns[1] ? s.slot < 2 ? s.slot : 0 : 1 : 0; const old = s.guns[j]; if (old) back(old.k, 1, { mag: old.mag }); s.guns[j] = { k, mag: i.mag ?? GUNS[k].mag }; s.act = null; if (s.slot >= 2 || s.slot === j) { s.slot = j; s.act = { k: 'swap', t: 0, T: 0.5, half: true }; } }
    else if (kd === 'melee') { if (s.melee !== 'fists') back(s.melee, 1); s.melee = k; }
    else if (kd === 'gear') { const g = GEAR[k], cur = s[g.slot]; if (cur) back(cur.k, 1, { dur: cur.dur }); s[g.slot] = { k, dur: i.dur ?? g.dur ?? 0 }; }
    else { const bag = kd === 'ammo' ? s.ammo : kd === 'use' ? s.use : s.thr, unit = kd === 'ammo' ? weightOf(k, 10 / AMMO[k].box) : weightOf(k), room = Math.floor((s.cap() - s.load()) / unit + 1e-6), n = Math.min(i.n, room); if (n <= 0) { this.ev('full', { s }); return false; } bag[k] = (bag[k] || 0) + n; i.n -= n; if (i.n > 0) { this.ev('pick', { s, k, n }); return true; } }
    i.dead = true; this.ev('pick', { s, k, n: i.n || 1 }); return true;
  }
  tidy() { this.items = this.items.filter(i => !i.dead); }

  // ---------------- one step
  step(dt) {
    this.t += dt; this.frame++; const sp = this.sp; this.tick_tide(dt); sp.tickDoors(dt); if ((this.frame & 255) === 0) this.tidy(); { const S = this.ship; S.x += S.dx * S.v * dt; S.z += S.dz * S.v * dt; }
    for (const s of this.soldiers) { s.q[0] = s.p[0]; s.q[1] = s.p[1]; s.q[2] = s.p[2]; if (!s.alive) { s.deathT += dt; this.fallDead(s, dt); continue; } if (s.brain) s.brain.think(dt); this.move(s, dt); if (s.alive) this.hands(s, dt); }
    this.fly(dt); this.lob(dt); for (const c of this.clouds) c.t += dt; this.clouds = this.clouds.filter(c => c.t < c.T);
  }
  tick_tide(dt) {
    const q = this.tide, S = STAGES[q.stage]; if (!S) return; q.left -= dt;
    if (!q.rising) { q.next = S.to; if (q.left < 10 && q.left + dt >= 10) this.ev('siren', { stage: q.stage }); if (q.left <= 0) { q.rising = true; q.left = S.rise; q.from = q.level; this.ev('tide', { stage: q.stage }); } }
    else { const u = clamp(1 - q.left / S.rise); q.level = lerp(q.from, S.to, u * u * (3 - 2 * u)); if (q.left <= 0) { q.level = S.to; q.stage++; q.rising = false; q.left = STAGES[q.stage]?.wait ?? 0; } } this.sp.sea.level = q.level;
  }
  // how far a spot will stand above the water once the coming rise is done
  dry(x, z, y = this.sp.ground(x, z), ahead = 0) { const q = STAGES[Math.min(STAGES.length - 1, this.tide.stage + ahead)].to; return y - q - (this.wind[0] * x + this.wind[1] * z) * SETUP; }

  move(s, dt) {
    const c = s.c, sp = this.sp, p = s.p, v = s.v, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw); s.fireT += dt; s.hurtT += dt; s.cool = Math.max(0, s.cool - dt); s.bloom = Math.max(0, s.bloom - dt * 2.2);
    if (s.mode === 'ship') { const S = this.ship; p[0] = S.x; p[1] = S.y - 3; p[2] = S.z; s.q[0] = p[0]; s.q[1] = p[1]; s.q[2] = p[2]; const out = (S.x * S.dx + S.z * S.dz) > S.len / 2 - 90; if (c.jump && Math.hypot(S.x, S.z) < 350 || out) { s.mode = 'fall'; s.air = 0; v[0] = S.dx * S.v * 0.7; v[1] = -4; v[2] = S.dz * S.v * 0.7; this.ev('leap', { s }); } c.jump = false; return; }
    if (s.mode === 'fall' || s.mode === 'chute') {
      s.air += dt; const ch = s.mode === 'chute', H = 15.5, max = ch ? 9.5 : 15, wx = (sin * c.mz + cos * c.mx), wz = (-cos * c.mz + sin * c.mx), l = Math.max(1, Math.hypot(wx, wz)), k = 1 - Math.exp(-dt * (ch ? 1.6 : 1.1)); v[0] += (wx / l * max - v[0]) * k; v[2] += (wz / l * max - v[2]) * k; v[1] += ((ch ? -6.4 : -42) - v[1]) * (1 - Math.exp(-dt * (ch ? 2.2 : 0.55))); p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt; p[0] = clamp(p[0], -318, 318); p[2] = clamp(p[2], -318, 318);
      const g = Math.max(sp.floor(p[0], p[2], p[1] + 1), sp.seaAt(p[0], p[2]) - 0.5), h = p[1] - g; if (!ch && (h < 78 || (c.chute && s.air > 1.2))) { s.mode = 'chute'; this.ev('chute', { s }); } if (h < 9) { const q = [p[0], p[1] + 1, p[2]]; if (sp.resolve(q, 0.4, { flat: 1 })) { p[0] = q[0]; p[2] = q[2]; } }
      if (h <= 0.05) { p[1] = g; v[0] *= 0.4; v[2] *= 0.4; v[1] = 0; s.mode = 'foot'; s.ground = true; s.landT = this.t; this.ev('land', { s, v: 6, chute: true }); if (s.brain) s.brain.landed(); } return;
    }
    if (s.act && s.act.k === 'vault') { const a = s.act; a.t += dt; const u = clamp(a.t / a.T), w = u * u * (3 - 2 * u); p[0] = lerp(a.a[0], a.b[0], clamp((u - 0.25) / 0.75)); p[2] = lerp(a.a[2], a.b[2], clamp((u - 0.25) / 0.75)); p[1] = lerp(a.a[1], a.b[1], clamp(w * 1.35)); v[0] = v[1] = v[2] = 0; if (u >= 1) { s.act = null; s.ground = true; v[0] = sin * 1.8; v[2] = -cos * 1.8; } this.stance(s, dt); return; }
    const sea = sp.seaAt(p[0], p[2]), deep = sea - p[1]; let sw = s.mode === 'swim'; if (!sw && deep > 1.36) { sw = true; s.mode = 'swim'; this.ev('splash', { x: p[0], y: sea, z: p[2], big: 1, s }); if (s.act && s.act.k !== 'use') s.act = null; } 
    let mx = c.mx, mz = c.mz; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; } const gun = s.gun ? GUNS[s.gun.k] : null, use = s.act && s.act.k === 'use'; const run = c.run && mz > 0.4 && !c.crouch && s.crouch < 0.3 && !(c.ads && s.gun) && !use && s.stamina > 0.02 && (s.ground || s.sprint > 0.3) && !sw; s.sprint += ((run ? 1 : 0) - s.sprint) * (1 - Math.exp(-dt * 9)); s.stamina = clamp(s.stamina + dt * (run ? -0.045 : ml > 0.1 ? 0.05 : 0.11));
    let sp_ = run ? 6.0 : lerp(4.0, 2.0, s.crouch); if (!run && s.ads > 0.3) sp_ *= 0.55; if (use) sp_ *= 0.45; if (c.walk) sp_ *= 0.45; if (mz < 0) sp_ *= 0.8; sp_ *= gun ? gun.move : 1.05; if (s.hp < 25) sp_ *= 0.92;
    if (sw) { const fl = sp.floor(p[0], p[2], p[1] + 0.9); sp_ = run || c.run ? 2.35 : 1.8; if (sea - fl < 1.22) { s.mode = 'foot'; sw = false; p[1] = Math.max(p[1], fl); } else { const tgt = sea - 1.38 + Math.sin(this.t * 1.7 + s.id) * 0.05; v[1] += ((tgt - p[1]) * 6 - v[1]) * (1 - Math.exp(-dt * 6)); p[1] = Math.max(p[1] + v[1] * dt, fl); } } else if (deep > 0.15) sp_ *= 1 - 0.55 * clamp(deep / 1.3);
    // up a slope is slower
    let wx = sin * mz + cos * mx, wz = -cos * mz + sin * mx; if (s.ground && !sw) { const h1 = sp.ground(p[0] + wx * 0.6, p[2] + wz * 0.6) - sp.ground(p[0], p[2]); if (sp.fk === -1 && h1 > 0.12) sp_ *= clamp(1 - (h1 / 0.6 - 0.2) * 0.55, 0.35, 1); }
    const acc = 1 - Math.exp(-dt * (sw ? 2.5 : s.ground ? 11 : 1.3)); v[0] += (wx * sp_ - v[0]) * acc; v[2] += (wz * sp_ - v[2]) * acc; const want = Math.hypot(v[0], v[2]);
    if (c.jump && !sw) { if (s.ground && !use) { if (!this.vault(s, sin, cos) && s.crouch < 0.5) { v[1] = 4.35; s.ground = false; this.ev('jump', { s }); } } c.jump = false; } else if (c.jump && sw) { this.vault(s, sin, cos, 1); c.jump = false; }
    p[0] += v[0] * dt; p[2] += v[2] * dt; p[0] = clamp(p[0], -318, 318); p[2] = clamp(p[2], -318, 318);
    // shoulders, chest and head against the walls
    const hs = sw ? [1.3] : s.crouch > 0.5 ? [0.78, 1.0] : [0.78, 1.18, 1.52], q = this._q3 ||= [0, 0, 0]; let hitw = 0; for (let k = 0; k < 2; k++) for (const h of hs) { q[0] = p[0]; q[1] = p[1] + h; q[2] = p[2]; if (sp.resolve(q, 0.29, { flat: 1 })) { p[0] = q[0]; p[2] = q[2]; hitw = 1; } } if (hitw) { const mvx = (p[0] - s.q[0]) / dt, mvz = (p[2] - s.q[2]) / dt, l = Math.hypot(mvx, mvz); if (l < want) { v[0] = mvx; v[2] = mvz; } } s.bump = hitw;
    if (!sw) { v[1] -= G * 1.12 * dt; const ny = p[1] + v[1] * dt, f = sp.floor(p[0], p[2], p[1] + (s.ground ? 0.5 : 0.25)); const fk = sp.fk; if (v[1] <= 0 && (ny <= f || (s.ground && p[1] - f < 0.42))) { if (!s.ground && v[1] < -4.2) { const vv = -v[1]; this.ev('land', { s, v: vv }); if (vv > 9.5) this.hurt(s, (vv - 9.5) * 13, 'legs', null, 'fall'); } const d = f - p[1]; p[1] = d > 0 ? Math.min(f, p[1] + Math.max(d * Math.min(1, dt * 16), dt * 1.2)) : f; v[1] = 0; s.ground = true; s.surf = fk >= 0 ? sp.mat[fk] : sp.layer(p[0], p[2]); if (fk === -1) { const n = sp.T.normal(p[0], p[2]); if (n[1] < 0.62) { v[0] += n[0] * 30 * dt; v[2] += n[2] * 30 * dt; } } } else { p[1] = ny; s.ground = false; if (p[1] < -40) { p[1] = sp.ground(p[0], p[2]) + 0.1; } } }
    // cold water: a few strokes are free
    if (sw) { s.cold += dt; s.wet = 1; if (s.cold > 9) this.hurt(s, dt * (1.6 + this.tide.stage * 0.9) * (s.vest ? 0.85 : 1), 'cold', s.assist, 'sea'); } else { s.cold = Math.max(0, s.cold - dt * 1.5); s.wet = Math.max(deep > 0.1 ? 0.8 : 0, s.wet - dt * 0.02); }
    this.stance(s, dt); const sd = Math.hypot(p[0] - s.q[0], p[2] - s.q[2]); s.speed = sd / dt; if (s.ground || sw) { s.stepAcc += sd; const L = sw ? 1.5 : run ? 1.55 : s.crouch > 0.5 ? 0.95 : 1.15; if (s.stepAcc > L) { s.stepAcc = 0; s.foot = !s.foot; this.ev('step', { s, surf: deep > 0.1 ? SU.water : s.surf, run, sw, soft: s.crouch > 0.5 || c.walk || s.ads > 0.5 }); if (run && !sw) this.noise(s, s.p[0], s.p[2], 26, 0); } }
  }
  stance(s, dt) { const c = s.c, low = c.crouch && s.mode === 'foot'; if (!low && s.crouch > 0.5 && s.mode === 'foot') { const h = this.sp.ray(s.p[0], s.p[1] + 1.0, s.p[2], 0, 1, 0, 0.75); if (h) { s.crouch = Math.min(1, s.crouch + dt * 6); s.eyeY = lerp(STAND, CROUCH, s.crouch); return; } } s.crouch = clamp(s.crouch + (low ? 1 : -1) * dt * 5.5); s.eyeY = lerp(STAND, CROUCH, s.crouch * s.crouch * (3 - 2 * s.crouch)); let L = s.mode === 'foot' && s.sprint < 0.3 ? c.lean : 0; if (L) { const e = [s.p[0], s.p[1] + s.eyeY, s.p[2]], x = Math.cos(s.yaw) * L, z = Math.sin(s.yaw) * L, h = this.sp.ray(e[0], e[1], e[2], x, 0, z, 0.55); if (h) L *= clamp((h.t - 0.2) / 0.35); } s.lean += (L - s.lean) * (1 - Math.exp(-dt * 9)); }
  // over a wall or up on a ledge
  vault(s, sin, cos, sw = 0) { const p = s.p, sp = this.sp; for (const d of [0.55, 0.85]) { const x = p[0] + sin * d, z = p[2] - cos * d, top = sp.floor(x, z, p[1] + (sw ? 2.6 : 1.55)), h = top - p[1]; if (h < 0.55 || h > (sw ? 2.6 : 1.5)) continue; if (sp.ray(p[0], p[1] + 1.6, p[2], 0, 1, 0, Math.max(0.1, h - 0.4))) return false; let bx = x + sin * 0.12, bz = z - cos * 0.12, by = top; for (const e of [0.7, 0.5]) { const x2 = x + sin * e, z2 = z - cos * e, y2 = sp.floor(x2, z2, top + 0.3); if (y2 < top - 0.4 && sp.clear(p[0], top + 0.9, p[2], x2, top + 0.9, z2, false)) { bx = x2; bz = z2; by = Math.max(y2, top - 0.9); break; } } if (sp.ray(bx, by + 0.3, bz, 0, 1, 0, 0.75)) return false; if (!sp.clear(p[0], top + 0.45, p[2], x, top + 0.45, z, false)) return false; s.act = { k: 'vault', t: 0, T: 0.42 + h * 0.18, a: [...p], b: [bx, by, bz], h }; this.ev('vault', { s }); s.mode = 'foot'; return true; } return false; }

  // ---------------- hands: shooting, loading, throwing, mending
  hands(s, dt) {
    const c = s.c; if (s.mode !== 'foot') { s.ads = 0; s.trig = c.fire; if (s.act && s.act.k !== 'vault' && s.act.k !== 'use') s.act = null; if (!(s.mode === 'swim' && s.act)) return; } const g = s.gun, G_ = g && GUNS[g.k]; if (c.swap >= 0) { this.select(s, c.swap); c.swap = -1; }
    if (c.use) { c.use = false; if (!c.pick) { const f = this.focus(s); if (f.item) this.take(s, f.item); else if (f.door) { const o = this.sp.toggleDoor(f.door, s.p[0], s.p[2]); this.ev('door', { d: f.door, open: o }); this.noise(s, s.p[0], s.p[2], 16, 0); } } }
    if (c.pick) { this.take(s, c.pick); c.pick = null; }
    if (c.heal && (!s.act || s.act.k === 'bolt')) { const k = c.heal; if ((s.use[k] || 0) > 0 && s.hp < USE[k].cap) { s.act = { k: 'use', t: 0, T: USE[k].t, item: k }; this.ev('use', { s, k }); } c.heal = ''; } c.heal = '';
    const aiming = c.ads && G_ && s.sprint < 0.45 && (!s.act || s.act.k === 'bolt') && s.ground; s.ads = clamp(s.ads + (aiming ? dt / G_.ads : -dt / 0.18));
    const a = s.act; if (a && a.k !== 'vault') { a.t += dt; if (a.k === 'reload') { const S = GUNS[g?.k]; if (!g) s.act = null; else { if (!a.done && a.t > a.T * 0.68) { a.done = 1; const n = Math.min(S.mag + (a.tac && S.cls !== 'Shotgun' && !S.bolt ? 1 : 0) - g.mag, s.ammo[S.ammo] || 0); g.mag += n; s.ammo[S.ammo] -= n; } if (c.fire && !s.trig && g.mag > 0 && a.t < a.T * 0.3) s.act = null; } }
      else if (a.k === 'swap') { if (!a.half && a.t > a.T * 0.45) { a.half = true; s.last = s.slot; s.slot = a.to; } } else if (a.k === 'throw') { if (!a.out && a.t > a.T * 0.55) { a.out = 1; this.hurl(s, a.item, a.pw); } } else if (a.k === 'melee') { if (!a.out && a.t > a.T * 0.42) { a.out = 1; this.swing(s); } } else if (a.k === 'use') { if (c.fire && !s.trig) { s.act = null; this.ev('stop', { s }); } else if (a.t >= a.T) { const u = USE[a.item]; s.use[a.item]--; s.hp = Math.min(Math.max(s.hp, u.cap), s.hp + u.hp); this.ev('mended', { s, k: a.item }); } }
      if (s.act && a.t >= a.T) { s.act = null; if (a.k === 'throw' && !(s.thr[a.item] > 0)) this.select(s, s.guns[s.last] ? s.last : s.guns[0] ? 0 : s.guns[1] ? 1 : 2); } }
    const press = c.fire && !s.trig; s.trig = c.fire; const free = !s.act && s.sprint < 0.5; if (c.fire && s.sprint >= 0.3 && !s.act) { s.c.run = false; }
    if (s.slot < 2 && g) { if (c.reload && !s.act) this.reload(s); c.reload = false; if (free && s.cool <= 0 && c.fire && (G_.auto || press)) { if (g.mag > 0) this.shoot(s, g, G_); else if (press) { this.ev('click', { s }); if (!this.reload(s)) s.cool = 0.25; } } }
    else if (s.slot === 2) { c.reload = false; if (free && press) { s.act = { k: 'melee', t: 0, T: MELEE[s.melee].t }; s.alt = !s.alt; this.ev('swing', { s }); } }
    else if (free && press) { const k = s.slot === 3 ? 'grenade' : 'smoke'; if (s.thr[k] > 0) { s.act = { k: 'throw', t: 0, T: 0.95, item: k, pw: c.pw ?? 1 }; this.ev('pin', { s }); } }
    // sights settle after a shot
    const rk = Math.exp(-dt * 7); if (s.kick[0] || s.kick[1]) { const a0 = s.kick[0], a1 = s.kick[1]; s.kick[0] *= rk; s.kick[1] *= rk; if (!s.brain) { s.pitch -= (a0 - s.kick[0]) * 0.55; s.yaw -= (a1 - s.kick[1]) * 0.55; } }
  }
  select(s, k) { if (k === s.slot && !(s.act && s.act.k === 'swap')) return; if (k < 2 && !s.guns[k] || k === 3 && !(s.thr.grenade > 0) || k === 4 && !(s.thr.smoke > 0)) return; if (s.act && s.act.k === 'vault') return; s.act = { k: 'swap', t: 0, T: k < 2 && GUNS[s.guns[k].k].cls === 'Pistol' ? 0.55 : 0.75, to: k }; this.ev('swap', { s, k }); }
  reload(s) { const g = s.gun; if (!g || s.act) return false; const S = GUNS[g.k], n = s.ammo[S.ammo] || 0, cap = S.mag + (g.mag > 0 && S.cls !== 'Shotgun' && !S.bolt ? 1 : 0); if (g.mag >= cap || g.mag >= S.mag && g.mag > 0 || n <= 0) return false; const T = S.load[g.mag > 0 ? 0 : 1]; s.act = { k: 'reload', t: 0, T, tac: g.mag > 0, gun: g.k }; this.ev('reload', { s, gun: g.k, tac: g.mag > 0, T }); return true; }
  spread(s, S) { const mv = clamp((s.speed || 0) / 5), h = S.hip * (0.75 + mv * 0.9 + s.bloom * 0.9) * (s.crouch > 0.5 ? 0.75 : 1), a = S.aim * (1 + mv * 2.2 + s.bloom * 1.6) * (s.crouch > 0.5 ? 0.85 : 1); return lerp(h, a, s.ads) * (s.ground ? 1 : 2.4); }
  shoot(s, g, S) {
    const r = this.rng, e = s.eye([0, 0, 0]); g.mag--; s.cool = 60 / S.rpm; s.fireT = 0; s.shots++; s.st.shots++; const sd = this.spread(s, S) * D2R, zero = G * 100 / (2 * S.v * S.v), y0 = s.yaw, p0 = s.pitch + zero, n = S.pellets || 1, dirs = []; const a0 = r.f(0, 6.283), q0 = Math.sqrt(r.next()) * sd;
    for (let i = 0; i < n; i++) { let ox = Math.cos(a0) * q0, oy = Math.sin(a0) * q0; if (n > 1) { const a = r.f(0, 6.283), q = Math.sqrt(r.next()) * S.choke * D2R; ox += Math.cos(a) * q; oy += Math.sin(a) * q; } const yw = y0 + ox / Math.max(0.3, Math.cos(p0)), pt = p0 + oy, c = Math.cos(pt), d = [Math.sin(yw) * c, Math.sin(pt), -Math.cos(yw) * c]; dirs.push(d); this.bullets.push({ x: e[0], y: e[1], z: e[2], vx: d[0] * S.v, vy: d[1] * S.v, vz: d[2] * S.v, s, k: g.k, d: 0, w: 1, tr: n > 1 ? i < 3 : S.auto ? s.shots % 3 === 0 || !!s.brain : true, near: 0, n: 0, id: this.iid++ }); }
    s.bloom = Math.min(1.6, s.bloom + (S.auto ? 0.16 : 0.45)); const m = (s.crouch > 0.5 ? 0.72 : 1) * (s.ads > 0.6 ? 1 : 1.25), kp = S.rec[0] * m * r.f(0.85, 1.15) * D2R, ky = S.rec[1] * m * r.g(0, 1) * D2R; s.pitch = Math.min(1.5, s.pitch + kp); s.yaw += ky; s.kick[0] += kp; s.kick[1] += ky; if (S.bolt && g.mag >= 0) { s.act = { k: 'bolt', t: -0.12, T: S.bolt }; }
    this.ev('shot', { s, k: g.k, e, d: dirs[0], last: g.mag === 0 }); this.noise(s, e[0], e[2], S.loud, 1);
  }
  noise(s, x, z, r, shot) { for (const o of this.soldiers) if (o.brain && o !== s && o.alive) { const d = Math.hypot(o.p[0] - x, o.p[2] - z); if (d < r) o.brain.hear(s, x, z, d / r, shot); } }

  // closest approach of the segment to an upright capsule; returns distance along the segment or -1
  static cap(ox, oy, oz, dx, dy, dz, L, ax, ay, az, bx, by, bz, r) { const ux = bx - ax, uy = by - ay, uz = bz - az, wx = ox - ax, wy = oy - ay, wz = oz - az, b = dx * ux + dy * uy + dz * uz, c = ux * ux + uy * uy + uz * uz, d = dx * wx + dy * wy + dz * wz, e = ux * wx + uy * wy + uz * wz, D = c - b * b; let t = D > 1e-9 ? (b * e - c * d) / D : 0, v = c > 1e-9 ? (e + t * b) / c : 0; v = clamp(v); t = clamp(b * v - d, 0, L); const X = wx + dx * t - ux * v, Y = wy + dy * t - uy * v, Z = wz + dz * t - uz * v, m = X * X + Y * Y + Z * Z; return m < r * r ? Math.max(0, t - Math.sqrt(r * r - m)) : -1; }
  // which part of a body does the line meet first
  body(o, ox, oy, oz, dx, dy, dz, L) {
    const p = o.p, cx = p[0] - ox, cz = p[2] - oz, cy = p[1] + 0.95 - oy, a = clamp(cx * dx + cy * dy + cz * dz, 0, L), ex = cx - dx * a, ey = cy - dy * a, ez = cz - dz * a; if (ex * ex + ey * ey + ez * ez > 1.7) return null; const c = Math.cos(o.yaw), s = Math.sin(o.yaw), l = o.lean * 0.34, H = o.eyeY, air = o.mode === 'fall', f = o.crouch * 0.12 + (o.sprint || 0) * 0.16, hx = p[0] + c * l + s * f, hz = p[2] + s * l - c * f, hy = p[1] + H + 0.04, hipY = p[1] + lerp(0.96, 0.46, o.crouch), mx = p[0] + c * l * 0.35, mz = p[2] + s * l * 0.35; let best = null, bt = 1e9; const t = (z, v) => { if (v >= 0 && v < bt) { bt = v; best = z; } };
    t('head', Sim.cap(ox, oy, oz, dx, dy, dz, L, hx, hy, hz, hx, hy + 0.05, hz, 0.125)); t('chest', Sim.cap(ox, oy, oz, dx, dy, dz, L, mx, hipY, mz, lerp(mx, hx, 0.8), hy - 0.33, lerp(mz, hz, 0.8), 0.215)); if (o.mode !== 'swim') for (const k of [-0.11, 0.11]) t('legs', Sim.cap(ox, oy, oz, dx, dy, dz, L, p[0] + c * k * 1.3, p[1] + 0.08, p[2] + s * k * 1.3, mx + c * k * 0.8, hipY - 0.05, mz + s * k * 0.8, 0.10)); return best ? { z: best, t: bt } : null;
  }
  fly(dt) {
    const sp = this.sp, out = this.bullets; let w = 0; for (const b of out) {
      const v = Math.hypot(b.vx, b.vy, b.vz), dx = b.vx / v, dy = b.vy / v, dz = b.vz / v, L = v * dt; b.px = b.x; b.py = b.y; b.pz = b.z; let end = L, hit = null, who = null; const h = sp.ray(b.x, b.y, b.z, dx, dy, dz, L); if (h) end = h.t;
      for (const o of this.soldiers) { if (!o.alive || o === b.s || o.mode === 'ship') continue; const q = this.body(o, b.x, b.y, b.z, dx, dy, dz, end); if (q && q.t < end) { end = q.t; who = o; hit = q; } }
      const P = this.player; if (P && P.alive && b.s !== P && !b.near && who !== P) { const e = P.eye(this._e ||= [0, 0, 0]), t = clamp((e[0] - b.x) * dx + (e[1] - b.y) * dy + (e[2] - b.z) * dz, 0, end), m = Math.hypot(b.x + dx * t - e[0], b.y + dy * t - e[1], b.z + dz * t - e[2]); if (m < 3.2 && b.d + t > 12) { b.near = 1; this.ev('whizz', { x: b.x + dx * t, y: b.y + dy * t, z: b.z + dz * t, m, k: b.k }); } }
      if (!b.tr2 && b.s.brain === null) b.tr2 = 1; for (const o of this.soldiers) if (o.brain && o.alive && o !== b.s && !who && (b.heard ||= new Set()).size < 4 && !b.heard.has(o.id)) { const t = clamp((o.p[0] - b.x) * dx + (o.p[1] + 1.3 - b.y) * dy + (o.p[2] - b.z) * dz, 0, end), m = Math.hypot(b.x + dx * t - o.p[0], b.y + dy * t - o.p[1] - 1.3, b.z + dz * t - o.p[2]); if (m < 2.4) { b.heard.add(o.id); o.brain.shotAt(b.s, m); } }
      const wl = sp.seaAt(b.x, b.z), y1 = b.y + dy * end; if (y1 < wl && b.y > wl) { const t = (b.y - wl) / -dy; if (t < end + 0.01) { this.ev('splash', { x: b.x + dx * t, y: wl, z: b.z + dz * t, big: 0 }); continue; } }
      const S = GUNS[b.k]; b.d += end; if (who) { const fall = lerp(1, S.far, clamp((b.d - S.r0) / (S.r1 - S.r0))), dmg = S.dmg * fall * b.w; this.ev('flesh', { x: b.x + dx * end, y: b.y + dy * end, z: b.z + dz * end, dx, dy, dz, o: who, z_: hit.z, by: b.s }); this.hurt(who, dmg, hit.z, b.s, b.k, [dx, dy, dz], b.d); continue; }
      if (h) { const e = { x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz, surf: h.s, dx, dy, dz, k: b.k, tree: h.kind === 3 }; if (h.pane) { this.smash(h.pane, dx, dz); b.w *= 0.94; b.x = h.x + dx * 0.02; b.y = h.y + dy * 0.02; b.z = h.z + dz * 0.02; if (b.n++ < 6) { out[w++] = b; } continue; } if (h.door && b.n++ < 2 && b.w > 0.4) { this.ev('hit', e); b.w *= 0.62; b.x = h.x + dx * 0.08; b.y = h.y + dy * 0.08; b.z = h.z + dz * 0.08; out[w++] = b; continue; } this.ev('hit', e); continue; }
      b.x += dx * L; b.y += dy * L; b.z += dz * L; b.vy -= G * dt; const k = 1 - 0.00055 * L * (S.pellets ? 3 : 1); b.vx *= k; b.vy *= k; b.vz *= k; if (b.d < 900 && Math.abs(b.x) < 420 && Math.abs(b.z) < 420) out[w++] = b;
    } out.length = w;
  }
  smash(g, dx, dz) { if (g.broken) return; g.broken = true; this.ev('glass', { g, dx, dz }); }

  hurt(s, dmg, z, by, k, dir = null, dist = 0) {
    if (!s.alive || this.over && s === this.player) return; let m = 1; if (z === 'head') { m = 2.35; if (s.helmet) { const c = GEAR[s.helmet.k].cut; m *= 1 - c; s.helmet.dur -= dmg * 0.6; if (s.helmet.dur <= 0) { s.helmet = null; this.ev('armour', { s, k: 'helmet' }); } } } else if (z === 'chest') { if (s.vest) { m *= 1 - GEAR[s.vest.k].cut; s.vest.dur -= dmg * 0.5; if (s.vest.dur <= 0) { s.vest = null; this.ev('armour', { s, k: 'vest' }); } } } else if (z === 'legs') m = 0.62;
    const d = Math.min(s.hp, dmg * m); s.hp -= d; if (z !== 'cold') s.hurtT = 0; if (by && by !== s) { by.st.dmg += d; if (z !== 'cold') { by.st.hits++; if (z === 'head') by.st.heads++; s.assist = by; } if (s.brain && by.p && z !== 'cold') s.brain.struck(by); } this.ev('hurt', { s, by, d, z, dir, k }); if (s.hp <= 0.01) this.die(s, by, k, z, dir, dist);
  }
  die(s, by, k, z, dir, dist) {
    s.hp = 0; s.alive = false; s.deathT = 0; s.act = null; s.ads = 0; s.dz = z; s.ddir = dir; s.dk = k; s.st.place = this.alive--; s.st.t = this.t; if (by && by !== s) { by.st.kills++; by.st.long = Math.max(by.st.long, dist); } this.ev('kill', { s, by: by && by !== s ? by : null, k, z, dist, left: this.alive });
    const y = this.sp.floor(s.p[0], s.p[2], s.p[1] + 0.5), r = this.rng, L = []; for (const g of s.guns) if (g) L.push([g.k, 1, { mag: g.mag }]); for (const [a, n] of Object.entries(s.ammo)) if (n > 0) L.push([a, n]); for (const [a, n] of Object.entries(s.use)) if (n > 0) L.push([a, n]); for (const [a, n] of Object.entries(s.thr)) if (n > 0) L.push([a, n]); for (const g of ['vest', 'helmet', 'pack']) if (s[g]) L.push([s[g].k, 1, { dur: s[g].dur }]); if (s.melee !== 'fists') L.push([s.melee, 1]); const sea = this.sp.seaAt(s.p[0], s.p[2]);
    if (s.mode !== 'fall' && s.mode !== 'ship' && y > sea - 1.2) L.forEach(([a, n, o], i) => { const an = i * 2.4 + r.f(0, 0.5), rr = 0.45 + 0.13 * Math.sqrt(i) + r.f(0, 0.15); this.drop(a, n, this.beside([s.p[0], y + 0.01, s.p[2]], rr, r), an, o); }); s.loadout = L;
    if (this.alive <= 1 && !this.over) { this.over = true; const w = this.soldiers.find(q => q.alive); if (w) { w.st.place = 1; w.st.t = this.t; } this.winner = w; this.ev('end', { w }); }
  }
  fallDead(s, dt) { const f = this.sp.floor(s.p[0], s.p[2], s.p[1] + 0.4), sea = this.sp.seaAt(s.p[0], s.p[2]); if (s.p[1] > f + 0.02) { s.v[1] = Math.max(s.v[1] - G * dt, s.mode === 'chute' ? -6 : -40); s.p[1] = Math.max(f, s.p[1] + s.v[1] * dt); if (s.p[1] < sea - 0.35 && f < sea - 0.4) { s.p[1] += (sea - 0.35 - s.p[1]) * Math.min(1, dt * 1.2); s.v[1] = 0; } } else s.p[1] = f; if (f < sea - 0.4 && s.p[1] < sea - 0.3) s.p[1] = Math.min(sea - 0.3, s.p[1] + dt * 0.5); }

  // ---------------- things that fly slower than bullets
  hurl(s, k, pw = 1) { s.thr[k]--; const e = s.eye([0, 0, 0]), pt = Math.min(1.35, s.pitch + 0.16), c = Math.cos(pt), v = 17.5 * pw; this.nades.push({ k, x: e[0] + Math.cos(s.yaw) * 0.2 + Math.sin(s.yaw) * 0.3, y: e[1] + 0.05, z: e[2] + Math.sin(s.yaw) * 0.2 - Math.cos(s.yaw) * 0.3, vx: Math.sin(s.yaw) * c * v + s.v[0] * 0.6, vy: Math.sin(pt) * v, vz: -Math.cos(s.yaw) * c * v + s.v[2] * 0.6, t: k === 'smoke' ? 2.2 : 3.6, s, r: 0, id: this.iid++, rest: 0 }); this.ev('throw', { s, k }); }
  lob(dt) {
    const sp = this.sp; this.nades = this.nades.filter(n => {
      n.t -= dt; n.r += Math.hypot(n.vx, n.vy, n.vz) * dt * 2; if (!n.rest) { n.vy -= G * dt; const v = Math.hypot(n.vx, n.vy, n.vz), L = v * dt; if (v > 1e-3) { const h = sp.ray(n.x, n.y, n.z, n.vx / v, n.vy / v, n.vz / v, L + 0.06); if (h && h.pane) { this.smash(h.pane, n.vx, n.vz); n.vx *= 0.6; n.vz *= 0.6; } else if (h) { const t = Math.max(0, h.t - 0.06); n.x += n.vx / v * t + h.nx * 0.01; n.y += n.vy / v * t + h.ny * 0.01; n.z += n.vz / v * t + h.nz * 0.01; const d = n.vx * h.nx + n.vy * h.ny + n.vz * h.nz, e = 1.38; n.vx = (n.vx - d * h.nx * e) * 0.62; n.vy = (n.vy - d * h.ny * e) * 0.62; n.vz = (n.vz - d * h.nz * e) * 0.62; if (v > 2) this.ev('bounce', { x: n.x, y: n.y, z: n.z, v, surf: h.s }); if (Math.hypot(n.vx, n.vy, n.vz) < 0.7 && h.ny > 0.6) n.rest = 1; } else { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; } } const w = sp.seaAt(n.x, n.z); if (n.y < w && !n.wet) { n.wet = 1; this.ev('splash', { x: n.x, y: w, z: n.z, big: 0.5 }); n.vx *= 0.2; n.vz *= 0.2; n.vy *= 0.2; } }
      for (const o of this.soldiers) if (o.brain && o.alive && n.k === 'grenade' && n.t < 2.6 && Math.hypot(o.p[0] - n.x, o.p[2] - n.z) < 8) o.brain.flee(n);
      if (n.t > 0) return true; if (n.k === 'smoke') { this.clouds.push({ x: n.x, y: n.y, z: n.z, t: 0, T: 24, R: 5.5 }); this.ev('smoke', { x: n.x, y: n.y, z: n.z }); } else this.boom(n); return false; });
  }
  boom(n) {
    const sp = this.sp, wet = n.y < sp.seaAt(n.x, n.z) - 0.4; this.ev('boom', { x: n.x, y: n.y, z: n.z, wet }); this.noise(n.s, n.x, n.z, 200, 1); if (!wet) { for (const g of sp.panes) if (!g.broken && Math.hypot(g.p[0] - n.x, g.p[2] - n.z) < 9 && Math.abs(g.p[1] - n.y) < 6) this.smash(g, g.p[0] - n.x, g.p[2] - n.z); for (const d of sp.doors) if (d.want === 0 && Math.hypot(d.p[0] - n.x, d.p[2] - n.z) < 3.5) sp.toggleDoor(d, n.x, n.z); }
    for (const o of this.soldiers) { if (!o.alive || o.mode === 'ship') continue; const dx = o.p[0] - n.x, dy = o.p[1] + 0.8 - n.y, dz = o.p[2] - n.z, d = Math.hypot(dx, dy, dz); if (d > 9) continue; if (!sp.clear(n.x, n.y + 0.25, n.z, o.p[0], o.p[1] + 0.9, o.p[2], false) && !sp.clear(n.x, n.y + 0.25, n.z, o.p[0], o.p[1] + 0.25, o.p[2], false)) continue; const k = clamp(1 - (d - 1.6) / 7.2); this.hurt(o, 150 * k * k * (wet ? 0.4 : 1), 'chest', n.s, 'grenade', [dx / d, 0.4, dz / d], d); if (o.alive) { o.v[0] += dx / d * 5 * k; o.v[2] += dz / d * 5 * k; } }
  }
  swing(s) { const M = MELEE[s.melee], e = s.eye([0, 0, 0]), d = s.dir([0, 0, 0]); let best = null, bt = M.reach; for (const o of this.soldiers) { if (o === s || !o.alive) continue; for (const [a, b] of [[0, 0], [0.18, 0], [-0.18, 0], [0, -0.25]]) { const c = Math.cos(a), n = Math.sin(a), q = this.body(o, e[0], e[1], e[2], d[0] * c - d[2] * n, d[1] + b, d[2] * c + d[0] * n, M.reach); if (q && q.t < bt) { bt = q.t; best = { o, z: q.z }; } } } const h = this.sp.ray(e[0], e[1], e[2], d[0], d[1], d[2], bt); if (h) { if (h.pane) this.smash(h.pane, d[0], d[2]); else this.ev('hit', { x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz, surf: h.s, dx: d[0], dy: d[1], dz: d[2], k: 'melee' }); return; } if (best) { const x = e[0] + d[0] * bt, y = e[1] + d[1] * bt, z = e[2] + d[2] * bt; this.ev('flesh', { x, y, z, dx: d[0], dy: d[1], dz: d[2], o: best.o, z_: best.z, by: s }); this.hurt(best.o, M.dmg * (best.z === 'head' ? 0.75 : 1), best.z, s, s.melee, [d[0], d[1], d[2]], bt); } }
  // smoke between two points?
  fogged(ax, ay, az, bx, by, bz) { for (const c of this.clouds) { const r = c.R * clamp(c.t / 2.5) * 0.85; if (r < 0.5) continue; const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz || 1, t = clamp(((c.x - ax) * dx + (c.y + 1.5 - ay) * dy + (c.z - az) * dz) / l2), m = Math.hypot(ax + dx * t - c.x, ay + dy * t - c.y - 1.5, az + dz * t - c.z); if (m < r) return true; } return false; }
}

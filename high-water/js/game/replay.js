// The last seconds of the match, kept thirty times a second, so that they can be seen again from anywhere and as slowly as you like
const STEP = 1 / 30, KEEP = 285;
const LIN = ['pitch', 'crouch', 'lean', 'ads', 'sprint', 'speed', 'eyeY', 'stamina', 'breath', 'sl'], AGE = ['fireT', 'hurtT', 'deathT', 'air'], SAME = ['mode', 'ground', 'alive', 'vest', 'helmet', 'pack', 'melee', 'hit', 'boat', 'slot', 'shots', 'surf', 'hp', 'alt', 'dz', 'dk', 'ddir', 'over'], BOAT = ['pitch', 'roll', 'x', 'y', 'z', 'v', 'steer', 'on', 'who', 'wash', 'dry', 'sunk', 'gone'];
const mix = (a, b, t) => a + (b - a) * t, wrap = (a) => a - 6.2831853 * Math.round(a / 6.2831853);
const set3 = (o, a) => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; };

export class Replay {
  constructor() { this.F = []; this.E = []; this.n = 0; }
  clear() { this.n = 0; this.E.length = 0; this.t = -1; }
  // e happened just now
  note(e, t) { this.E.push([t, e]); while (this.E.length && this.E[0][0] < t - KEEP * STEP) this.E.shift(); }
  shot(S, f, clock, extra) {
    f.t = S.t; f.vt = clock; Object.assign(f, extra); f.iid = S.iid; f.men ||= []; f.boats ||= [];
    S.soldiers.forEach((s, i) => { const r = f.men[i] ||= { p: [0, 0, 0], v: [0, 0, 0], kick: [0, 0], act: null, hop: null }; for (const k of LIN) r[k] = s[k]; for (const k of AGE) r[k] = s[k]; for (const k of SAME) r[k] = s[k]; r.yaw = s.yaw; set3(r.p, s.p); set3(r.v, s.v); r.kick[0] = s.kick[0]; r.kick[1] = s.kick[1]; r.g0 = s.guns[0]; r.g1 = s.guns[1]; r.act = s.act ? { ...s.act } : null; r.hop = s.hop ? { ...s.hop } : null; r.foe = s.brain?.foe; });
    S.boats.list.forEach((b, i) => { const r = f.boats[i] ||= {}; for (const k of BOAT) r[k] = b[k]; r.yaw = b.yaw; }); f.air = S.bullets.filter(b => b.tr).map(b => [b, b.x, b.y, b.z, b.vx, b.vy, b.vz, b.d]); return f;
  }
  // after every step of the match
  keep(S, clock, extra) { if (S.t - this.t < STEP * 0.9 && this.t >= 0) return; this.t = S.t; this.shot(S, this.F[this.n % KEEP] ||= {}, clock, extra); this.n++; }
  at(i) { return this.F[i % KEEP]; }
  get first() { return this.at(Math.max(0, this.n - KEEP)).t; } get last() { return this.at(this.n - 1).t; }
  // the frame before t, and how far we are to the one after it
  find(t) { let i = this.n - 2; const lo = Math.max(0, this.n - KEEP); while (i > lo && this.at(i).t > t) i--; const a = this.at(i), b = this.at(i + 1); return [a, b, Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t)))]; }

  // put the world as it was at t. al is for whoever draws it
  show(S, t) {
    const [a, b, k] = this.find(t); S.soldiers.forEach((s, i) => this.man(s, a.men[i], b.men[i], k)); S.boats.list.forEach((q, i) => { const m = a.boats[i], n = b.boats[i]; q.o[0] = m.x; q.o[1] = m.y; q.o[2] = m.z; q.o[3] = m.yaw; q.o[4] = m.pitch; q.o[5] = m.roll; for (const w of BOAT) q[w] = n[w]; q.yaw = n.yaw; q.who = m.who; q.v = mix(m.v, n.v, k); });
    S.t = t; const L = []; for (const q of b.air) { const p = a.air.find(z => z[0] === q[0]); if (p) L.push({ ...q[0], x: mix(p[1], q[1], k), y: mix(p[2], q[2], k), z: mix(p[3], q[3], k), vx: p[4], vy: p[5], vz: p[6], d: mix(p[7], q[7], k) }); } S.bullets = L; return { al: k, clock: mix(a.vt, b.vt, k) };
  }
  man(s, a, b, k) {
    set3(s.q, a.p); set3(s.p, b.p); for (let i = 0; i < 3; i++) s.v[i] = mix(a.v[i], b.v[i], k); s.yaw = a.yaw + wrap(b.yaw - a.yaw) * k; for (const f of LIN) s[f] = mix(a[f] ?? 0, b[f] ?? 0, k); for (const f of AGE) s[f] = b[f] < a[f] ? a[f] + k * STEP : mix(a[f] ?? 0, b[f] ?? 0, k); for (const f of SAME) s[f] = a[f]; if (a.mode !== b.mode) set3(s.p, a.p);
    s.kick[0] = a.kick[0]; s.kick[1] = a.kick[1]; s.guns[0] = a.g0; s.guns[1] = a.g1; s.act = a.act && b.act && a.act.k === b.act.k ? { ...a.act, t: mix(a.act.t, b.act.t, k) } : a.act; s.hop = a.hop && b.hop ? { ...a.hop, t: mix(a.hop.t, b.hop.t, k) } : a.hop;
  }
  // step out of the present, and back into it
  leave(S, clock, extra) { this.now = this.shot(S, {}, clock, extra); this.was = { items: S.items, bullets: S.bullets, nades: S.nades, hats: S.hats, events: S.events, over: S.over }; const f = this.find(this.from)[0]; S.items = S.items.filter(i => i.id < f.iid); S.nades = []; S.hats = []; S.events = []; return f; }
  back(S) { const f = this.now; S.soldiers.forEach((s, i) => { this.man(s, f.men[i], f.men[i], 0); set3(s.q, s.p); }); S.boats.list.forEach((q, i) => { const n = f.boats[i]; for (const w of BOAT) q[w] = n[w]; q.yaw = n.yaw; q.keep(); }); S.t = f.t; Object.assign(S, this.was); this.now = this.was = null; return f.vt; }
  between(a, b) { return this.E.filter(e => e[0] > a && e[0] <= b).map(e => e[1]); }
}

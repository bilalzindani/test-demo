// Every sound in the game is a recording from Freesound (CC0), cut by tools/cut_sounds.py.
// Nothing is synthesised here: WebAudio only plays, places, filters and mixes the recordings.
import { SU, SURF } from '../game/space.js';
import { WOMEN } from '../game/sim.js';
import { GUNS } from '../game/weapons.js';
import { woodland } from '../map/island.js';
import { BATHS } from '../map/places.js';

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, pick = (a) => a[Math.random() * a.length | 0], rnd = (a, b) => a + Math.random() * (b - a);
const STEP = { concrete: 'st_concrete', tile: 'st_tile', wood: 'st_wood', dirt: 'st_dirt', grass: 'grass', gravel: 'st_gravel', metal: 'st_metal', soft: 'dirt2', sand: 'dirt2', water: 'st_water', stone: 'st_concrete', glass: 'st_glass', flesh: 'dirt2', leaf: 'grass' };
const HIT = { concrete: 'concrete', tile: 'concrete', stone: 'concrete', wood: 'wood', dirt: 'dirt', grass: 'dirt', gravel: 'dirt', metal: 'metal', soft: 'dirt', sand: 'dirt', water: 'water', glass: 'glass', leaf: 'dirt', flesh: 'flesh' };
// beds are not looped: two takes at a time wander about in a long recording and melt into each other. [shortest, longest, blend] in seconds
const WANDER = { storm: [15, 27, 4], wind_trees: [14, 26, 4], grasswind: [12, 24, 4], sea: [15, 26, 4], surf: [14, 24, 3], amb_hall: [16, 30, 4], rain: [6, 10, 1.6], roof: [8, 15, 2], rush: [6, 11, 1.5], flap: [3.6, 6.5, 0.8] };
// a bird is one call from one place: [how loud, near, far, height]
const BIRD = { gull: [0.62, 35, 110, 24], mew: [0.42, 45, 130, 20], crow: [0.5, 45, 130, 12], song: [0.34, 16, 42, 5] };
const LOUD = { pistol: 0.62, m1911: 0.68, smg: 0.6, shotgun: 0.95, akm: 0.85, l1a1: 0.92, rifle: 1.0 };
// the takes an outboard is mixed from, and the water along the hull
const MOTOR = { eng_idle: 0, eng_low: 1, eng_high: 2, bow: 3 };
// [seconds after the start of loading (as a share of the time), clip]
const LOADS = { pistol: [[.10, 'pisout'], [.52, 'pisin'], [.84, 'slide', 1]], m1911: [[.10, 'pisout'], [.52, 'pisin'], [.84, 'slide', 1]], smg: [[.10, 'smgout'], [.48, 'smgin'], [.84, 'smgbolt', 1]], akm: [[.10, 'magout'], [.50, 'magin'], [.80, 'charge', 1]], l1a1: [[.10, 'magout'], [.50, 'magin'], [.80, 'charge', 1]], shotgun: [[.08, 'sgopen'], [.34, 'shellcase'], [.46, 'shell'], [.62, 'shell'], [.84, 'sgclose']], rifle: [[.06, 'magout'], [.44, 'magin'], [.72, 'bolt', 1]] };

const RISE = Float32Array.from({ length: 33 }, (_, i) => Math.sin(i / 32 * Math.PI / 2)), FALL = Float32Array.from({ length: 33 }, (_, i) => Math.cos(i / 32 * Math.PI / 2));

export class Sound {
  constructor() { this.buf = {}; this.raw = {}; this.on = false; this.vol = 0.9; this.voices = 0; this.last = {}; this.beds = {}; this.env = { inn: 0, big: 0, sea: 0, wood: 0, baths: 0 }; this.tick = 0; this.later = []; this.eye = [0, 0, 0]; this.t = 0; this.bag = {}; this.air = { next: 6, hush: 0 }; this.slow = 1; }
  get running() { return this.on && (this.ctx.state === 'running' || this.offline); }
  async load(base, tick = () => {}) {
    this.meta = await (await fetch(base + '/sfx.json')).json(); const names = [...Object.keys(this.meta.sheets), ...Object.keys(this.meta.loops)];
    await Promise.all(names.map(async n => { try { this.raw[n] = await (await fetch(`${base}/${n}.mp3`)).arrayBuffer(); } catch (e) { console.warn('sound', n, e); } tick(); if (this.ctx) await this.decode(n); }));
  }
  async decode(n) {
    const ab = this.raw[n]; if (!ab) return; delete this.raw[n]; try { const b = this.buf[n] = await this.ctx.decodeAudioData(ab), s = this.meta.sheets[n]; if (s) { const d = b.getChannelData(0); let i = 0; const N = Math.min(d.length, b.sampleRate); while (i < N && Math.abs(d[i]) < 0.3) i++; b.shift = i < N ? i / b.sampleRate - s[1] : 0; if (n === 'rooms') this.halls(); } else this.bed(n); } catch (e) { console.warn('decode', n, e); }
  }
  // has to run inside a click
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const C = this.ctx = this.offline || new (self.AudioContext || self.webkitAudioContext)({ latencyHint: 'interactive' }), G = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const lim = C.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 8; lim.attack.value = 0.002; lim.release.value = 0.16; lim.connect(C.destination); this.master = G(this.vol, lim); this.ring = C.createBiquadFilter(); this.ring.type = 'lowpass'; this.ring.frequency.value = 21000; this.ring.connect(this.master);
    this.bus = { world: G(1, this.ring), own: G(1, this.ring), amb: G(1, this.ring), ui: G(0.8, this.master) }; this.send = {}; for (const k of ['room', 'hall', 'out']) { const c = C.createConvolver(), out = G(0, this.ring); c.normalize = true; c.connect(out); this.send[k] = { c, out, in: G(1, c) }; }
    this.wet = G(1); for (const k in this.send) this.wet.connect(this.send[k].in); for (const n of Object.keys(this.raw)) this.decode(n); this.on = true;
  }
  halls() { const cut = (k, i) => { const [sh, L] = this.meta.clips[k], b = this.buf[sh], [t, l] = L[i], n = l * b.sampleRate | 0, o = this.ctx.createBuffer(1, n, b.sampleRate); o.copyToChannel(b.getChannelData(0).subarray((t + b.shift) * b.sampleRate | 0, ((t + b.shift) * b.sampleRate | 0) + n), 0); return o; }; this.send.room.c.buffer = cut('ir_room', 0); this.send.hall.c.buffer = cut('ir_hall', 1); this.send.out.c.buffer = cut('ir_out', 0); }
  volume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  // the world falls quiet while somebody takes its picture
  still(p) { if (!this.on) return; const t = this.ctx.currentTime; for (const [k, v] of [['world', 0], ['own', 0], ['amb', 0.45]]) { const g = this.bus[k].gain; g.cancelScheduledValues(t); g.setTargetAtTime(p ? v : 1, t, 0.12); } }
  pause(p) { if (!this.ctx) return; p ? this.ctx.suspend() : this.ctx.resume(); }

  // ---- one-shots. p: where it is (none = in the listener's head)
  play(k, p, o = {}) {
    const C = this.ctx, c = this.meta?.clips[k]; if (!this.running || !c) return null; const b = this.buf[c[0]]; if (!b) return null; const { g = 1, ref = 2, lag = true, rate = rnd(0.96, 1.04), at = 0, lp = 0, wet = 0.35, i = -1, max = 220, bus = p ? 'world' : 'own', roll = 1 } = o;
    let gain = g, d = 0, low = lp || 20000, delay = at; if (p) { const e = this.eye; d = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]); if (d > max) return null; gain *= Math.pow(ref / (ref + Math.max(0, d - ref)), roll); if (lag) delay += d / 343; low = Math.min(low, 20000 / (1 + (d / 70) ** 1.5)); if (d > 1 && d < 140 && !o.clear && this.space) { const hid = this.hidden(p); gain *= 1 - 0.45 * hid; low = mix(low, Math.min(low, 1400), hid); } }
    if (gain < 0.004 || this.voices > 46 && gain < 0.12) return null; const L = c[1]; const j = i >= 0 ? i : this.draw(k, L.length); const [t, l] = L[j], s = C.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (bus === 'world' ? this.slow : 1); const G = C.createGain(); G.gain.value = gain; let n = s; if (low < 16000) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(180, low); f.Q.value = 0.3; n.connect(f); n = f; } n.connect(G); n = G;
    if (p) { const q = C.createPanner(); q.panningModel = d < 45 && this.voices < 22 ? 'HRTF' : 'equalpower'; q.distanceModel = 'linear'; q.rolloffFactor = 0; this.put(q, p); n.connect(q); n = q; } n.connect(this.bus[bus]); if (wet > 0 && bus !== 'ui') { const w = C.createGain(); w.gain.value = wet; G.connect(w); w.connect(this.wet); }
    const T = C.currentTime + delay + 0.001; s.start(T, Math.max(0, t + b.shift), l); this.voices++; s.onended = () => { this.voices--; }; return s;
  }
  // every take of a sound is heard once before any comes round again
  draw(k, n) { let b = this.bag[k]; if (!b?.length) { b = this.bag[k] = Array.from({ length: n }, (_, i) => i); for (let i = n; --i > 0;) { const j = Math.random() * (i + 1) | 0; [b[i], b[j]] = [b[j], b[i]]; } if (n > 1 && b[n - 1] === this.last[k]) b.unshift(b.pop()); } return this.last[k] = b.pop(); }
  put(q, p) { if (q.positionX) { q.positionX.value = p[0]; q.positionY.value = p[1]; q.positionZ.value = p[2]; } else q.setPosition(p[0], p[1], p[2]); }
  hidden(p) { const e = this.eye, S = this.space; if (S.clear(e[0], e[1], e[2], p[0], p[1] + 0.25, p[2], false)) return 0; return S.clear(e[0], e[1] + 0.9, e[2], p[0], p[1] + 1.6, p[2], false) ? 0.5 : 1; }
  // a long file, once
  long(n, g = 1, o = {}) { const b = this.buf[n], C = this.ctx; if (!this.on || !b) return null; const s = C.createBufferSource(), G = C.createGain(); s.buffer = b; G.gain.value = g; s.playbackRate.value = o.rate || 1; let q = s; if (o.lp) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; s.connect(f); q = f; } q.connect(G); let e = G; if (o.dir) { const P = C.createPanner(); P.panningModel = 'equalpower'; P.rolloffFactor = 0; this.put(P, [this.eye[0] + o.dir[0] * 10, this.eye[1] + 3, this.eye[2] + o.dir[1] * 10]); G.connect(P); e = P; } e.connect(this.bus.amb); if (o.wet) { const w = C.createGain(); w.gain.value = o.wet; G.connect(w); w.connect(this.wet); } s.start(C.currentTime + (o.at || 0)); return { s, G }; }

  // ---- beds that never stop, only fade
  bed(n) {
    const m = this.meta.loops[n]; if (!m || !m[1] || this.beds[n] || n in MOTOR) return; const C = this.ctx, g = C.createGain(), f = C.createBiquadFilter(); let s = null, pan = null; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 20000; f.connect(g);
    if (!WANDER[n]) { s = C.createBufferSource(); s.buffer = this.buf[n]; s.loop = true; if (m[0]) { s.loopStart = m[0]; s.loopEnd = m[0] + m[1]; } s.connect(f); s.start(0, m[0] + Math.random() * m[1] * 0.9); }
    if (n === 'ship' || n === 'hiss') { pan = C.createPanner(); pan.panningModel = 'HRTF'; pan.rolloffFactor = 0; g.connect(pan); pan.connect(this.bus.world); } else g.connect(this.bus.amb); this.beds[n] = { s, g, f, pan, v: 0, next: 0, been: [] };
  }
  wander(t) {
    const C = this.ctx; for (const n in WANDER) { const b = this.beds[n]; if (!b || !(b.v > 0.003) || t < b.next - 2.5) continue; const [lo, hi, x] = WANDER[n], [m0, L] = this.meta.loops[n], late = t > b.next, T = late ? t + 0.03 : b.next, d = Math.min(rnd(lo, hi), L - 0.5), room = L - d; let o = 0, best = -1; for (let i = 0; i < 9; i++) { const q = Math.random() * room, gap = Math.min(...b.been.map(e => Math.abs(e - q)), 99); if (gap > best) { best = gap; o = q; } } b.been.push(o); if (b.been.length > 3) b.been.shift();
      const s = C.createBufferSource(), g = C.createGain(); s.buffer = this.buf[n]; s.playbackRate.value = rnd(0.97, 1.03); const D = d / s.playbackRate.value; g.gain.value = 0; g.gain.setValueCurveAtTime(RISE, T, late ? Math.min(x, 1.2) : x); g.gain.setValueCurveAtTime(FALL, T + D - x, x - 0.01); s.connect(g); g.connect(b.f); s.start(T, m0 + o, d); b.next = T + D - x; }
  }
  // birds call one at a time, seldom, from somewhere, and hold their tongues when there is shooting or a gale
  birds(dt, st, air) {
    const B = this.air, E = this.env, e = this.eye; B.hush = Math.max(0, B.hush - dt); if (B.hush > 0 || air || (B.next -= dt) > 0) return; B.next = 9 - Math.log(1 - Math.random() * 0.96) * 17; const calm = 1 - sm(0.35, 0.7, st); if (Math.random() > calm) return;
    const W = { gull: 0.25 + E.sea, mew: 0.12 + 0.3 * E.sea, crow: 0.25 + 0.35 * E.wood, song: 1.7 * E.wood * (1 - sm(0.2, 0.5, st)) }; let r = Math.random() * Object.values(W).reduce((a, b) => a + b), k = 'gull'; for (const q in W) if ((r -= W[q]) <= 0) { k = q; break; }
    const call = (at) => { const [g, d0, d1, h] = BIRD[k]; let x = 0, z = 0; for (let i = 0; i < 8; i++) { const a = Math.random() * 6.283, d = rnd(d0, d1); x = e[0] + Math.cos(a) * d; z = e[2] + Math.sin(a) * d; if (k !== 'song' || woodland(x, z) > 0.45) break; } const own = k !== 'song' && this.flock?.(k === 'crow' ? 1 : 0, e, d1); this.play(k, own || [x, Math.max(e[1], this.space.ground(x, z)) + h * rnd(0.7, 1.3), z], { g: g * (1 - 0.8 * E.inn) * rnd(0.6, 1), ref: 22, roll: 1.1, max: 200, clear: true, wet: 0.8, at, rate: rnd(0.94, 1.06), lp: mix(12000, 1100, E.inn) }); };
    call(0); if (k !== 'song' && Math.random() < 0.3) { call(rnd(1.4, 3.6)); if (Math.random() < 0.3) call(rnd(4.2, 7)); }
  }
  level(n, v, tc = 0.4, lp = 0, rate = 0) { const b = this.beds[n]; if (!b) return; const t = this.ctx.currentTime; if (Math.abs(v - b.v) > 0.003 || v === 0 && b.v) { b.v = v; b.g.gain.setTargetAtTime(v, t, tc); } if (lp) b.f.frequency.setTargetAtTime(lp, t, 0.25); if (rate) b.s.playbackRate.setTargetAtTime(rate, t, 0.2); }

  // every running outboard near by is three recordings of one, idling, slow and fast, that melt into each other with the throttle
  motors(dt, sim, me) {
    const C = this.ctx, t = C.currentTime, e = this.eye, M = this.mot ||= new Map(), E = this.env, L = sim.boats?.list || []; for (const b of L) {
      const d = Math.hypot(b.x - e[0], b.y - e[1], b.z - e[2]), v = Math.abs(b.v), run = b.who && b.on > 0.75 && !b.gone && !b.sunk; let m = M.get(b); if (!m) { if (d > 260 || !run && !(v > 1 && d < 60) || M.size > 4 || !this.buf.eng_high) continue; m = { s: [], g: [], out: C.createGain(), f: C.createBiquadFilter(), p: C.createPanner(), r: 0.2, k: 0 }; m.out.gain.value = 0; m.f.type = 'lowpass'; m.f.frequency.value = 20000; m.p.panningModel = 'HRTF'; m.p.distanceModel = 'linear'; m.p.rolloffFactor = 0; for (const n in MOTOR) { const q = this.meta.loops[n], s = C.createBufferSource(), g = C.createGain(); s.buffer = this.buf[n]; s.loop = true; s.loopStart = q[0]; s.loopEnd = q[0] + q[1]; g.gain.value = 0; s.connect(g); g.connect(m.f); s.start(0, q[0] + Math.random() * q[1] * 0.9); m.s.push(s); m.g.push(g); } m.f.connect(m.out); m.out.connect(m.p); m.p.connect(this.bus.world); const w = C.createGain(); w.gain.value = 0.12; m.out.connect(w); w.connect(this.wet); M.set(b, m); }
      const own = me && me.boat === b, thr = Math.abs(b.thr), load = clamp(Math.max(thr * 0.55, v / 10.5) + 0.12 * thr * (b.dry > 0.3 ? 2 : 1)), K = 1 - Math.exp(-dt * (load > m.r ? 2.6 : 3.4)); m.r += ((run ? load : 0) - m.r) * K; m.k += ((run ? 1 : 0) - m.k) * (1 - Math.exp(-dt * (run ? 5 : 7))); const r = m.r, w = 0.012 * Math.sin(this.t * 2.1 + b.id) + 0.02 * (b.vy || 0), i = 1 - sm(0.10, 0.34, r), h = sm(0.42, 0.86, r), l = Math.sqrt(Math.max(0, 1 - i * i - h * h)), G = [i * 0.62 * m.k, l * 0.80 * m.k, h * 0.95 * m.k, (own ? 0.60 : 0.42) * sm(0.8, 8, v) * (b.dry < 0.7 ? 1 : 0)], R = [0.94 + 0.5 * r + w, 0.80 + 0.52 * r + w, 0.74 + 0.36 * r + w, 0.86 + 0.02 * v]; for (let j = 0; j < 4; j++) { m.g[j].gain.setTargetAtTime(G[j], t, 0.06); m.s[j].playbackRate.setTargetAtTime(R[j], t, 0.08); }
      this.put(m.p, [b.x - Math.sin(b.yaw) * 2, b.y + 0.4, b.z + Math.cos(b.yaw) * 2]); const hid = own || d < 4 ? 0 : (m.hid = (m.hid || 0) + ((sim.frame % 12 === b.id % 12 ? (m.h1 = this.hidden([b.x, b.y + 0.8, b.z])) : m.h1 || 0) - (m.hid || 0)) * (1 - Math.exp(-dt * 6))); m.out.gain.setTargetAtTime((own ? 0.52 : 1.0) * Math.pow(6 / (6 + Math.max(0, d - 4)), 0.95) * (1 - 0.4 * hid) * (d > 250 ? 0 : 1), t, 0.08); m.f.frequency.setTargetAtTime(Math.min(own ? 9500 : 20000, mix(20000 / (1 + (d / 60) ** 1.4), 1500, hid)) * (1 - 0.75 * E.inn), t, 0.12);
      if (!run && m.k < 0.01 && (v < 0.6 || d > 60) || d > 280 || b.gone) { m.out.gain.setTargetAtTime(0, t, 0.05); for (const s of m.s) s.stop(t + 0.4); setTimeout(() => m.p.disconnect(), 700); M.delete(b); }
    }
    // small waves knock against the planks; at speed the hull claps on them
    for (const b of L) { if (b.gone || b.sunk || b.dry > 0.9) continue; const d = Math.hypot(b.x - e[0], b.z - e[2]); if (d > 26 || (b.lapT = (b.lapT ?? rnd(0, 2)) - dt) > 0) continue; const v = Math.abs(b.v); if (v > 4) { b.lapT = rnd(0.35, 1.5) * 9 / v; this.play('slap', b.at(rnd(-0.4, 0.4), 0.1, -1.2), { g: rnd(0.18, 0.5) * v / 10, ref: 4, max: 60, rate: rnd(0.85, 1.12) }); } else { b.lapT = rnd(1.6, 4.6); this.play('lap', b.at(rnd(0, 1) < 0.5 ? 0.8 : -0.8, 0.1, rnd(-1.4, 1.4)), { g: rnd(0.16, 0.34) * (1 + 0.8 * (this.sim?.boats.wave.a || 0)), ref: 2.2, max: 28, rate: rnd(0.85, 1.12) }); } }
  }
  hush() { if (this.mot) { for (const m of this.mot.values()) { for (const s of m.s) try { s.stop(); } catch {} m.p.disconnect(); } this.mot.clear(); } }

  // where are we: how closed in, how large the room, how near the water and the woods
  look(dt) {
    const S = this.space, e = this.eye, E = this.env, r = this._r ||= { up: 0, acc: [], k: 0 }; const n = 14, k = r.k++ % n; let v = 1; if (k < 6) { const a = k * 1.047 + 0.3, h = S.ray(e[0], e[1], e[2], Math.cos(a) * 0.55, 0.83, Math.sin(a) * 0.55, 26); r.acc[k] = h && h.kind !== 3 ? h.t : 40; } else { const a = (k - 6) * 0.785 + 0.2, h = S.ray(e[0], e[1], e[2], Math.cos(a), 0.03, Math.sin(a), 30); r.acc[k] = h && h.kind !== 3 ? h.t : 40; }
    let up = 0, sz = 0, wall = 0; for (let i = 0; i < n; i++) { const q = r.acc[i] ?? 40; if (i < 6) up += q < 30 ? 1 : 0; else { sz += Math.min(q, 30); wall += q < 22 ? 1 : 0; } } const inn = sm(0.35, 0.95, up / 6 * 0.75 + wall / 8 * 0.3), big = sm(3.2, 11, sz / 8); const K = 1 - Math.exp(-dt * 4); E.inn += (inn - E.inn) * K; E.big += (big - E.big) * K;
    let near = 40; const a = r.k * 2.4; for (const d of [6, 14, 26, 44]) { const x = e[0] + Math.cos(a) * d, z = e[2] + Math.sin(a) * d; if (S.ground(x, z) < S.seaAt(x, z)) { near = d; break; } } const hi = Math.max(0, e[1] - S.seaAt(e[0], e[2]) - 2); r.sea ||= Array(8).fill(40); r.sea[r.k % 8] = near; const m = Math.min(...r.sea); E.sea += (clamp(1 - (m - 4) / 40) * clamp(1 - hi / 22) - E.sea) * K; E.wood += (woodland(e[0], e[2]) - E.wood) * K; E.baths += ((Math.abs(e[0] - BATHS.x) < 28 && Math.abs(e[2] - BATHS.z) < 28 && e[1] < 32 ? inn : 0) - E.baths) * K;
    const t = this.ctx.currentTime, o = this.send; o.room.out.gain.setTargetAtTime(1.1 * E.inn * (1 - E.big), t, 0.15); o.hall.out.gain.setTargetAtTime(1.5 * E.inn * E.big, t, 0.15); o.out.out.gain.setTargetAtTime(0.55 * (1 - E.inn), t, 0.15);
  }
  // cam: camera; me: whoever we follow; w: weather
  update(dt, cam, sim, me, w) {
    if (!this.running || !this.send.room.c) return; this.t += dt; const C = this.ctx, e = this.eye, t = C.currentTime, L = C.listener, m = cam.matrixWorld.elements; e[0] = cam.position.x; e[1] = cam.position.y; e[2] = cam.position.z; const F = [-m[8], -m[9], -m[10]], U = [m[4], m[5], m[6]]; if (L.positionX) { L.positionX.value = e[0]; L.positionY.value = e[1]; L.positionZ.value = e[2]; L.forwardX.value = F[0]; L.forwardY.value = F[1]; L.forwardZ.value = F[2]; L.upX.value = U[0]; L.upY.value = U[1]; L.upZ.value = U[2]; } else { L.setPosition(...e); L.setOrientation(...F, ...U); }
    this.space = sim.sp; this.look(dt); for (let i = this.later.length; i--;) { const q = this.later[i]; if (sim.t >= q.t) { this.later.splice(i, 1); if (!q.if || q.if()) q.f(); } }
    const E = this.env, air = me && (me.mode === 'fall' || me.mode === 'chute' || me.mode === 'ship') ? 1 : 0, out = 1 - 0.86 * E.inn, st = w.storm, hi = clamp((e[1] - 12) / 26), LP = mix(20000, 850, E.inn), V = me?.v || [0, 0, 0], sp = Math.hypot(V[0], V[1], V[2]);
    const gu = 0.8 + 0.13 * Math.sin(this.t * 0.31) + 0.12 * Math.sin(this.t * 0.173 + 2) + 0.08 * Math.sin(this.t * 0.71 + 1), open = (1 - E.wood) * (1 - 0.7 * E.sea); // the wind comes and goes
    this.level('storm', (0.07 + 0.85 * st * st + 0.16 * hi) * out * (air ? 0.7 : 1) * mix(gu, 1, st), 0.5, LP); this.level('wind_trees', (0.07 + 0.62 * E.wood) * (0.35 + st) * out * (air ? 0.1 : 1) * gu, 0.8, LP); this.level('grasswind', 0.34 * open * (0.5 + 0.6 * st) * out * (air ? 0 : 1) * gu, 0.8, LP); this.level('sea', (0.16 + 0.22 * st) * out * (1 - hi * 0.6), 0.8, LP); this.level('surf', 0.52 * E.sea * out, 0.8, LP); this.level('amb_hall', 0.7 * E.baths, 0.8); this.level('rain', 0.75 * w.rain * (1 - 0.9 * E.inn), 0.8, LP); this.level('roof', 0.8 * w.rain * E.inn, 0.8);
    this.wander(t); this.birds(dt, st, air); this.motors(dt, sim, me);
    this.level('rush', me?.mode === 'fall' ? clamp(sp / 45) * 0.95 : me?.mode === 'chute' ? 0.12 : 0, 0.25, mix(500, 9000, clamp(sp / 45))); this.level('flap', me?.mode === 'chute' ? 0.55 : 0, 0.3);
    const S = sim.ship, sd = Math.hypot(S.x - e[0], S.y - e[1], S.z - e[2]), sb = this.beds.ship; if (sb) { this.put(sb.pan, [S.x, S.y, S.z]); this.level('ship', me?.mode === 'ship' ? 0.6 : 1.1 * 30 / (30 + sd) * (sd > 500 ? 0 : 1), 0.4, 9000 / (1 + sd / 90), 0.92 + 0.06 * clamp((S.x - e[0]) * -S.dx + (S.z - e[2]) * -S.dz, -100, 100) / 100); }
    let hb = 0; const h = this.beds.hiss; if (h) { let best = 60, at = null; for (const c of sim.clouds) { const d = Math.hypot(c.x - e[0], c.y - e[1], c.z - e[2]); if (d < best && c.t < c.T * 0.7) { best = d; at = c; } } if (at) { this.put(h.pan, [at.x, at.y, at.z]); hb = 0.7 * 2.5 / (2.5 + best); } this.level('hiss', hb, 0.4); }
    const live = me && me.alive, tired = live ? 1 - me.stamina : 0, run = live ? me.sprint : 0; this.tired = mix(this.tired || 0, Math.max(run * 0.55, tired), 1 - Math.exp(-dt * 0.8)); const hurt = live ? clamp((40 - me.hp) / 40) : 0, ads = live ? me.ads : 0; this.level('breath_run', live ? sm(0.25, 0.8, this.tired) * 0.42 * (1 - ads * 0.5) : 0, 0.5); this.level('breath_heavy', live ? 0.36 * hurt : 0, 0.6); this.level('breath_calm', live && !air ? 0.055 * (1 - sm(0.1, 0.4, this.tired)) * (1 - hurt) * (0.4 + 0.6 * E.inn) : 0, 0.6); this.level('heart', live ? 0.95 * sm(0.45, 0.95, hurt) : 0, 0.5, 0, 1 + 0.35 * hurt);
    this.deaf = Math.max(0, (this.deaf || 0) - dt * 0.35); this.ring.frequency.setTargetAtTime(this.deaf > 0.02 ? mix(20000, 420, Math.min(1, this.deaf * 1.4)) : 21000, t, 0.06); this.me = me; this.sim = sim;
  }

  // ---- what happened in the match
  at(s, h = 1) { return s === this.me ? null : [s.p[0], s.p[1] + h, s.p[2]]; }
  shot(k, e, own, dir) {
    const far = own ? 0 : Math.hypot(e[0] - this.eye[0], e[2] - this.eye[2]); if (far < 220) this.air.hush = Math.max(this.air.hush, rnd(14, 26) * (1 - far / 300)); // birds go quiet
    if (own) { this.play(k, null, { g: LOUD[k] * 0.78, wet: 0.65, rate: rnd(0.975, 1.025) }); const E = this.env; if (E.inn < 0.6) this.play('far', null, { g: 0.13 * LOUD[k] * (1 - E.inn), at: 0.07, wet: 0.5, lp: 3200 }); this.ducks(0.25); return; }
    const q = this.eye, d = Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2]), n = 1 - sm(35, 170, d), f = sm(25, 140, d); const o = { ref: 9, roll: 0.92, max: 480 }; if (n > 0.02) this.play(k, e, { ...o, g: 1.25 * LOUD[k] * Math.sqrt(n), wet: 0.5 }); if (f > 0.02) this.play('far', e, { ...o, ref: 26, g: 1.0 * LOUD[k] * Math.sqrt(f), wet: 0.2, clear: d > 120, i: k === 'rifle' || k === 'l1a1' ? pick([1, 2]) : k === 'shotgun' ? 0 : pick([0, 3, 4]) });
  }
  ducks(a) { const g = this.bus.amb.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1 - a * 0.6, t, 0.01); g.setTargetAtTime(1, t + 0.12, 0.5); }
  soon(sim, dt, f, cond) { this.later.push({ t: sim.t + dt, f, if: cond }); }
  event(e, sim) {
    if (!this.running) return; const me = this.me, own = e.s && e.s === me, P = (h) => this.at(e.s, h), v3 = [e.x, e.y, e.z];
    switch (e.t) {
      case 'shot': this.shot(e.k, e.e, own); if (own && !GUNS[e.k].bolt && e.k !== 'shotgun') { const sf = SURF[e.s.surf]; if (!/grass|sand|soft|water|dirt/.test(sf)) this.play('case', null, { g: 0.16, at: rnd(0.42, 0.6), wet: 0.4 }); } if (GUNS[e.k].bolt && !e.last) this.soon(sim, 0.12, () => this.play('bolt', this.at(e.s), { g: own ? 0.5 : 0.35, ref: 1.6, max: 40, rate: 1.12 }), () => e.s.alive && e.s.act?.k === 'bolt'); break;
      case 'reload': { const a = e.s.act; for (const [u, k, empty] of LOADS[e.gun]) if (!empty || !e.tac || e.gun === 'rifle') this.soon(sim, u * e.T, () => this.play(k, this.at(e.s), { g: own ? 0.55 : 0.45, ref: 1.5, max: 35 }), () => e.s.act === a); break; }
      case 'click': this.play('dry', P(1.3), { g: own ? 0.5 : 0.3, max: 20 }); break;
      case 'swap': this.play(e.k < 2 ? 'gunup' : 'cloth', P(1.2), { g: own ? 0.35 : 0.25, max: 18 }); break;
      case 'swing': this.play('swing', P(1.3), { g: 0.5, max: 25, rate: rnd(0.85, 1.05) }); break;
      case 'pin': this.play('pin', P(1.3), { g: own ? 0.55 : 0.5, max: 30, ref: 1.6 }); break; case 'throw': this.play('swing', P(1.5), { g: 0.4, max: 25, rate: 0.8 }); break;
      case 'bounce': this.play('tink', v3, { g: 0.7 * clamp(e.v / 8, 0.2, 1), ref: 2, max: 60, rate: rnd(0.75, 0.95) }); break; case 'smoke': this.play('zip', v3, { g: 0.6, max: 60, rate: 0.8 }); break;
      case 'boom': { const d = Math.hypot(e.x - this.eye[0], e.y - this.eye[1], e.z - this.eye[2]); if (d < 130) this.play('boom', v3, { g: 1.7 * (e.wet ? 0.6 : 1), ref: 12, roll: 0.9, max: 900, wet: 0.6, lp: e.wet ? 1200 : 0 }); if (d > 50) this.play('boomfar', v3, { g: 1.6 * sm(50, 130, d), ref: 45, max: 900, clear: true }); if (d < 14) { this.deaf = Math.min(1.5, (this.deaf || 0) + 1.35 * (1 - d / 14)); } this.ducks(0.8); if (e.wet) this.play('splash', v3, { g: 1.2, ref: 8 }); break; }
      case 'hit': if (e.k === 'melee') { this.play(HIT[SURF[e.surf]] || 'wood', v3, { g: 0.8, ref: 2, max: 50 }); break; } this.play(e.tree ? 'wood' : HIT[SURF[e.surf]] || 'concrete', v3, { g: 0.75, ref: 2.6, max: 110 }); if (/concrete|metal|stone|tile/.test(SURF[e.surf]) && Math.random() < 0.3) this.play('ric', v3, { g: 0.6, ref: 4, max: 120, rate: rnd(0.9, 1.15) }); break;
      case 'flesh': if (e.o === me) this.play('flesh', null, { g: 0.85, wet: 0 }); else { this.play('flesh', v3, { g: 0.9, ref: 2.5, max: 70 }); if (e.by === me) this.play(e.z_ === 'head' ? 'metal' : 'flesh', null, { g: e.z_ === 'head' ? 0.22 : 0.26, wet: 0, at: 0.02, i: e.z_ === 'head' ? 3 : 1, bus: 'ui', rate: e.z_ === 'head' ? 1.4 : 1.15 }); } break;
      case 'whizz': this.play('crack', v3, { g: clamp(1.25 - e.m * 0.28, 0.3, 1.1), ref: 3, lag: false, wet: 0.2, i: e.m < 1.4 ? pick([0, 2]) : pick([1, 2]) }); break;
      case 'glass': this.play('glass', e.g.p, { g: 0.9, ref: 3.5, max: 120 }); break; case 'splash': if (e.big >= 1) this.play('splash', v3, { g: 0.85, ref: 4, max: 120 }); else this.play(e.big ? 'plip' : 'water', v3, { g: 0.65, ref: 3, max: 90 }); break;
      case 'door': { const m = /iron|metal|steel/.test(e.d.style || ''), p = [e.d.p[0], e.d.p[1] + 1, e.d.p[2]]; this.play('latch', p, { g: 0.4, ref: 2, max: 40 }); this.play((e.open ? 'dooro' : 'doorc') + (m ? '_m' : ''), p, { g: 0.6, ref: 2.4, max: 55, at: e.open ? 0.06 : 0.3 }); break; }
      case 'step': this.step(e, own); break;
      case 'slide': { const f = STEP[SURF[e.surf]] || 'st_dirt', q = { ref: 2.2, max: 40 }; this.play('cloth', P(0.6), { ...q, g: own ? 0.5 : 0.45, rate: 0.85 }); this.play('st_debris', P(0.05), { ...q, g: own ? 0.34 : 0.5, rate: 0.72, lp: 5200 }); for (const [t, r] of [[0, 0.62], [0.13, 0.55], [0.29, 0.5]]) this.play(f, P(0.05), { ...q, g: (own ? 0.42 : 0.55) * (1 - t), at: t, rate: r }); break; }
      case 'jump': case 'vault': this.play('cloth', P(1), { g: own ? 0.35 : 0.3, max: 25 }); break;
      case 'land': if (e.chute) { this.play('cloth', P(0.5), { g: 0.6, max: 50 }); this.play('chute', P(1), { g: 0.4, max: 60, rate: 0.8 }); } this.play('fall', P(0.1), { g: clamp((e.v - 3) / 7, 0.15, 0.9) * (own ? 0.6 : 0.8), i: 1, max: 50 }); this.play(STEP[SURF[e.s.surf]] || 'st_concrete', P(0.1), { g: own ? 0.5 : 0.7, max: 45, ref: 2.2 }); break;
      case 'chute': this.play('chute', P(4), { g: own ? 0.9 : 0.9, ref: 5, max: 160 }); break; case 'leap': this.play('cloth', P(1), { g: 0.5, max: 60 }); break;
      case 'pick': { if (!own && !(me && Math.hypot(e.s.p[0] - me.p[0], e.s.p[2] - me.p[2]) < 14)) break; const k = GUNS[e.k] ? 'gunup' : /^\d|^\./.test(e.k) || e.k === '12 bore' ? 'ammo' : e.k === 'medbox' || e.k === 'bandage' ? 'pills' : /vest|pack|helmet/.test(e.k) ? 'zip' : 'cloth'; this.play(k, P(0.8), { g: own ? 0.45 : 0.35, max: 14 }); break; }
      case 'use': { const a = e.s.act; if (!a) break; if (e.k === 'medbox') this.play('pills', P(1), { g: 0.5, max: 16 }); this.play('zip', P(1), { g: 0.4, max: 16 }); for (let u = 0.7; u < a.T - 0.5; u += rnd(0.55, 0.9)) this.soon(sim, u, () => this.play(Math.random() < 0.5 ? 'tape' : 'cloth', this.at(e.s), { g: 0.5, max: 16 }), () => e.s.act === a); break; }
      case 'clank': this.play(e.v > 2.2 ? 'metal' : 'tink', v3, { g: Math.min(0.75, 0.16 + e.v * 0.13), ref: 2.2, max: 45, rate: rnd(0.8, 1.0), i: e.v > 2.2 ? 0 : -1 }); break;
      case 'armour': this.play('metal', P(1.4), { g: 0.7, i: 0, max: 60 }); break;
      case 'hurt': if (e.z === 'cold' || e.d < 4) break; { const w = WOMEN.has(e.s.person); if (this.t - (e.s._cry || -9) > 0.55 && e.s.hp > 0) { e.s._cry = this.t; this.play(w ? 'painf' : 'painm', P(1.5), { g: own ? 0.5 : 0.75, ref: 2.4, max: 60, rate: this.pitch(e.s) }); } } break;
      case 'kill': { const w = WOMEN.has(e.s.person); if (e.z !== 'head') this.play(w ? 'dief' : 'diem', P(1.3), { g: own ? 0.55 : 0.85, ref: 2.8, max: 70, rate: this.pitch(e.s) }); this.soon(sim, 0.55, () => this.play('fall', [e.s.p[0], e.s.p[1] + 0.1, e.s.p[2]], { g: 0.7, ref: 2.4, max: 45, i: pick([0, 2]) })); if (e.by === me && me) this.play('bell', null, { g: 0.10, wet: 0, bus: 'ui', rate: 1.9, i: 0 }); break; }
      case 'board': this.play('st_wood', P(0.1), { g: own ? 0.6 : 0.7, max: 45 }); this.play('cloth', P(0.8), { g: 0.3, max: 20 }); this.soon(sim, 0.5, () => this.play('engstart', [e.b.x, e.b.y + 0.5, e.b.z], { g: own ? 0.55 : 0.9, ref: 5, max: 200, rate: rnd(0.96, 1.04) }), () => e.b.who === e.s); break;
      case 'leave': this.play('st_wood', P(0.1), { g: 0.6, max: 40 }); break;
      case 'hull': this.play('wood', v3, { g: 0.85, ref: 2.8, max: 120 }); break;
      case 'bump': if (e.soft) { this.play('fall', v3, { g: 0.9, ref: 3, max: 60 }); break; } this.play('wood', v3, { g: clamp(e.v / 6, 0.25, 1), ref: 4, max: 110, rate: 0.75 }); if (e.v > 4.5) this.play('planks', v3, { g: clamp((e.v - 3) / 8, 0.1, 0.7), ref: 4, max: 110 }); break;
      case 'slam': this.play('slap', [e.b.x, e.b.y + 0.2, e.b.z], { g: clamp(e.v / 3, 0.3, 1.1), ref: 4, max: 90, rate: rnd(0.75, 0.95) }); break;
      case 'sink': this.play('planks', v3, { g: 1, ref: 5, max: 160 }); this.play('splash', v3, { g: 0.9, ref: 5, max: 120, at: 0.25 }); break;
      case 'supply': this.long('horn', 0.5, { lp: mix(4200, 1200, this.env.inn), dir: [0.2, -0.9], wet: 0.2 }); break; case 'crate': this.play('chute', [e.c.x, e.c.y, e.c.z], { g: 1.6 }); break; case 'crateland': this.play('fall', [e.c.x, e.c.y, e.c.z], { g: 2.2 }); this.play('wood', [e.c.x, e.c.y, e.c.z], { g: 2 }); break;
      case 'siren': this.long('siren', 0.55, { lp: mix(5200, 1500, this.env.inn), wet: 0.2, dir: [0.5, -0.86] }); break; case 'tide': this.long('horn', 0.35, { lp: mix(2600, 900, this.env.inn), dir: [0.9, 0.3], wet: 0.2 }); break;
      case 'end': this.soon(sim, 1.2, () => this.play('bell', null, { g: 0.6, i: 1, bus: 'ui' })); break;
    }
  }
  pitch(s) { return 0.93 + ((s.id * 37) % 13) / 100; }
  step(e, own) {
    const sf = SURF[e.surf], q = e.soft ? 0.38 : e.run ? 1 : 0.68; if (e.sw) { this.play('swim', this.at(e.s, 1.2), { g: own ? 0.4 : 0.6, ref: 2.5, max: 45 }); return; } const deep = sf === 'water', k = e.s.act?.k === 'climb' ? 'st_ladder' : deep && Math.random() < 0.4 ? 'st_water2' : STEP[sf] || 'st_concrete';
    this.play(k, this.at(e.s, 0.05), { g: (own ? 0.34 : 0.95) * q, ref: 2.3, roll: 1.15, max: 46, wet: 0.45, rate: rnd(0.93, 1.07) }); if (own && e.run && Math.random() < 0.6) this.play('cloth', null, { g: 0.09, wet: 0 });
  }
  thunder(d, dir) { const n = d < 900 ? pick(['thunder1', 'thunder2']) : pick(['thunder2', 'thunder3', 'thunder4']); this.long(n, mix(1.15, 0.4, clamp(d / 2600)) * mix(1, 0.55, this.env.inn), { at: d / 343, lp: mix(9000, 900, clamp(d / 2600)) * mix(1, 0.3, this.env.inn), dir, wet: 0.25 }); }
  ui(k, g = 0.4, o = {}) { this.play(k, null, { g, wet: 0, bus: 'ui', ...o }); }
  // a new match
  clear() { this.hush(); this.air = { next: rnd(4, 14), hush: 0 }; this.later.length = 0; this.deaf = 0; this.tired = 0; }
}

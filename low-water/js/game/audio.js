// Sound: every sound is a recording from Freesound (CC0), cut by
// tools/process_audio.py. Nothing is synthesised here; WebAudio only plays,
// pans (HRTF), filters and mixes the recordings.
import { HALL, NROOMS, VEST } from '../scene/layout.js';

const STEP_FILES = ['step_concrete', 'step_hall', 'step_tile', 'step_gravel', 'step_debris', 'step_dirt', 'step_metal', 'step_ladder', 'step_water', 'step_water2', 'step_wood', 'step_glass'];
const LOOPS = ['amb_hall', 'amb_room', 'amb_out', 'amb_birds', 'amb_sparrows', 'wind_trees', 'breath_calm', 'breath_mid', 'breath_run', 'breath_heavy', 'shower_a', 'shower_b', 'fire_a', 'fire_b', 'hum', 'bunting', 'cloth', 'pigeons'];
const CLIPS = ['flap1', 'flap2', 'creak', 'squeak', 'torch_on', 'torch_off', 'land', 'land2', 'glass', 'drips'];

// which space a point is in: used for ambience and a crude occlusion model
export function zoneOf(x, y, z) {
  if (x > HALL.x0 - 0.3 && x < HALL.x1 + 0.3 && z > HALL.z0 - 0.3 && z < HALL.z1 + 0.3 && y < 14) return 'hall';
  if (x > -26 && x < 26.6 && z > NROOMS.z0 && z < NROOMS.z1 && y < NROOMS.H + 0.5) return 'rooms';
  if (x > VEST.x0 - 0.4 && x < VEST.x1 + 0.4 && z > VEST.z0 && z < VEST.z1 && y < VEST.H + 0.5) return 'vest';
  return 'out';
}

export class Audio {
  constructor() {
    this.ready = false; this.enabled = true; this.volume = 0.9;
    this.buffers = {}; this.sources = []; this.raw = {};
    this.zone = 'hall'; this.zoneMix = { hall: 1, rooms: 0, vest: 0, out: 0 };
    this.t = 0; this.nextCreak = 12; this.nextFlap = 25; this.nextGlass = 40; this.lastStep = {};
  }
  // fetch while the page loads (no AudioContext needed yet)
  async prefetch(base, onProgress = () => {}) {
    this.base = base;
    this.meta = await (await fetch(`${base}/sfx.json`)).json();
    const all = [...STEP_FILES, ...LOOPS, ...CLIPS];
    let done = 0;
    await Promise.all(all.map(async (n) => {
      try { this.raw[n] = await (await fetch(`${base}/${n}.mp3`)).arrayBuffer(); } catch (e) { console.warn('sfx', n, e); }
      onProgress(++done / all.length);
    }));
  }
  // must run from a user gesture
  async start(B) {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? this.volume : 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    this.master.connect(comp).connect(ctx.destination);
    this.bus = { amb: ctx.createGain(), world: ctx.createGain(), body: ctx.createGain() };
    for (const g of Object.values(this.bus)) g.connect(this.master);
    this.bus.amb.gain.value = 0.9; this.bus.world.gain.value = 1.0; this.bus.body.gain.value = 0.85;
    await Promise.all(Object.entries(this.raw).map(async ([n, ab]) => {
      try { this.buffers[n] = await ctx.decodeAudioData(ab.slice(0)); } catch (e) { console.warn('decode', n, e); }
    }));
    this.raw = {};
    this.buildAmbience();
    this.buildWorld(B);
    this.buildBody();
    this.ready = true;
  }
  loopNode(name, out, gain = 0, rate = 1, offset) {
    const buf = this.buffers[name]; if (!buf) return null;
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = gain;
    s.connect(g).connect(out);
    s.start(0, offset ?? Math.random() * buf.duration);
    return { s, g };
  }
  buildAmbience() {
    const c = this.ctx;
    // indoor room tones
    this.amb = {
      hall: this.loopNode('amb_hall', this.bus.amb, 0),
      room: this.loopNode('amb_room', this.bus.amb, 0),
    };
    // outdoor beds, heard muffled from inside through a low-pass
    this.outLP = c.createBiquadFilter(); this.outLP.type = 'lowpass'; this.outLP.frequency.value = 900; this.outLP.Q.value = 0.4;
    this.outGain = c.createGain(); this.outGain.gain.value = 0.3;
    this.outLP.connect(this.outGain).connect(this.bus.amb);
    this.amb.out = this.loopNode('amb_out', this.outLP, 0.55);
    this.amb.birds = this.loopNode('amb_birds', this.outLP, 0.5);
    this.amb.sparrows = this.loopNode('amb_sparrows', this.outLP, 0.35);
    this.amb.trees = this.loopNode('wind_trees', this.outLP, 0.45);
  }
  // positional sources placed by the level
  buildWorld(B) {
    const c = this.ctx;
    const pick = { fire: ['fire_b', 'fire_a'], shower: ['shower_a', 'shower_b'], hum: ['hum'], pigeon: ['pigeons'], bunting: ['bunting'] };
    let k = 0;
    const add = (id, pos, ref, gain) => {
      const names = pick[id]; if (!names) return;
      const name = names[k++ % names.length];
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.maxDistance = 80;
      p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2];
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
      p.connect(lp).connect(this.bus.world);
      const n = this.loopNode(name, p, gain, 0.94 + Math.random() * 0.12);
      if (n) this.sources.push({ id, pos, lp, g: n.g, base: gain, zone: zoneOf(...pos) });
    };
    for (const s of B.sounds) if (s.id !== 'drip') add(s.id, s.pos, s.ref, s.id === 'pigeon' ? 0.35 : s.id === 'hum' ? 0.5 : 0.9);
    add('bunting', [-8, 5.6, 9.6], 1.6, 0.30); add('bunting', [6.7, 11.5, -1.0], 2.5, 0.25); // cabin curtains and loose roofing felt in the wind
    this.drips = B.sounds.filter(s => s.id === 'drip');
    this.pigeonSpots = B.sounds.filter(s => s.id === 'pigeon').map(s => s.pos);
  }
  buildBody() {
    this.breath = {
      calm: this.loopNode('breath_calm', this.bus.body, 0),
      mid: this.loopNode('breath_mid', this.bus.body, 0),
      run: this.loopNode('breath_run', this.bus.body, 0),
      heavy: this.loopNode('breath_heavy', this.bus.body, 0),
    };
    this.cloth = this.loopNode('cloth', this.bus.body, 0);
  }
  // one-shot, optionally positional; sprite = [slot index, slot length]
  play(name, { pos = null, gain = 1, rate = 1, sprite = null, ref = 1.5, lp = 0, out } = {}) {
    if (!this.ready) return;
    const buf = this.buffers[name]; if (!buf) return;
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = c.createGain(); g.gain.value = gain;
    let node = s;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
    node.connect(g);
    if (pos) {
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.2;
      p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2];
      g.connect(p).connect(out || this.bus.world);
    } else g.connect(out || this.bus.body);
    if (sprite) s.start(0, sprite[0] * sprite[1], sprite[1] - 0.02); else s.start();
  }
  spriteIndex(name) {
    const m = this.meta[name]; let i;
    do { i = Math.floor(Math.random() * m.n); } while (m.n > 2 && i === this.lastStep[name]);
    this.lastStep[name] = i;
    return [i, m.slot];
  }
  step(surface, intensity, zone) {
    if (!this.ready) return;
    let name = 'step_concrete', gain = 0.55 + 0.45 * intensity, lp = 0;
    switch (surface) {
      case 'tile': name = 'step_tile'; break;
      case 'gravel': name = Math.random() < 0.5 ? 'step_debris' : 'step_gravel'; break;
      case 'dirt': name = 'step_dirt'; gain *= 1.1; break;
      case 'metal': name = intensity > 0.55 && intensity < 0.7 ? 'step_ladder' : 'step_metal'; gain *= 0.8; break;
      case 'water': name = Math.random() < 0.7 ? 'step_water' : 'step_water2'; break;
      case 'wood': name = 'step_wood'; break;
      case 'soft': name = 'step_concrete'; gain *= 0.45; lp = 1200; break;
      default: name = zone === 'hall' ? 'step_hall' : 'step_concrete';
    }
    this.play(name, { gain: gain * 0.9, rate: 0.93 + Math.random() * 0.12, sprite: this.spriteIndex(name), lp });
    if (this.glassZone && Math.random() < 0.5) this.play('step_glass', { gain: 0.35, rate: 0.95 + Math.random() * 0.1, sprite: this.spriteIndex('step_glass') });
  }
  land(strength, surface, zone) {
    this.play(strength > 0.5 ? 'land' : 'land2', { gain: 0.4 + strength * 0.6, rate: 0.95 + Math.random() * 0.1 });
    this.step(surface, 1, zone);
  }
  drip(pos, big = false) {
    if (!this.ready) return;
    this.play('drips', { pos, gain: big ? 0.9 : 0.6, rate: 0.9 + Math.random() * 0.25, sprite: this.spriteIndex('drips'), ref: 1.2 });
  }
  torch(on) { this.play(on ? 'torch_on' : 'torch_off', { gain: 0.6 }); }
  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.05); }
  update(dt, cam, player) {
    if (!this.ready) return;
    const c = this.ctx, now = c.currentTime, L = c.listener;
    this.t += dt;
    const p = cam.position;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, now, 0.02); L.positionY.setTargetAtTime(p.y, now, 0.02); L.positionZ.setTargetAtTime(p.z, now, 0.02);
      L.forwardX.setTargetAtTime(fx, now, 0.02); L.forwardY.setTargetAtTime(0, now, 0.02); L.forwardZ.setTargetAtTime(fz, now, 0.02);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
    // ambience zones
    const zone = this.zone = zoneOf(p.x, p.y, p.z);
    for (const k of Object.keys(this.zoneMix)) this.zoneMix[k] += ((k === zone ? 1 : 0) - this.zoneMix[k]) * Math.min(1, dt * 1.2);
    const Z = this.zoneMix;
    const set = (n, v) => n && n.g.gain.setTargetAtTime(v, now, 0.2);
    set(this.amb.hall, 0.55 * Z.hall + 0.2 * Z.vest);
    set(this.amb.room, 0.45 * Z.rooms + 0.25 * Z.vest);
    const outside = Z.out + Z.vest * 0.45;
    this.outLP.frequency.setTargetAtTime(700 + 17000 * outside * outside, now, 0.2);
    this.outGain.gain.setTargetAtTime(0.28 + 0.72 * outside, now, 0.2);
    // sources in another space are muffled
    for (const s of this.sources) {
      const same = s.zone === zone || (s.zone === 'hall' && zone === 'vest') || (s.zone === 'vest' && zone === 'hall');
      const near = Math.hypot(p.x - s.pos[0], p.z - s.pos[2]) < 4;
      s.lp.frequency.setTargetAtTime(same || near ? 16000 : 650, now, 0.15);
      s.g.gain.setTargetAtTime(s.base * (same || near ? 1 : 0.45), now, 0.15);
    }
    // body: breathing follows exertion, cloth follows speed
    const hs = Math.hypot(player.vel.x, player.vel.z), ex = player.exert;
    const run = hs > 2.6 ? 1 : 0;
    const w = { calm: Math.max(0, 1 - hs / 1.5) * (1 - ex) * 0.55, mid: Math.min(1, hs / 1.75) * (1 - run) * (1 - ex * 0.7) * 0.5, run: run * 0.65, heavy: Math.max(0, ex - 0.25) * (1 - run) * 0.9 };
    for (const k of Object.keys(w)) set(this.breath[k], w[k]);
    set(this.cloth, Math.min(1, hs / 3) * 0.35 + (player.ladder ? 0.3 : 0));
    // occasional structure creaks and pigeons taking off
    this.glassZone = zone === 'hall' && p.z < HALL.z0 + 2.3 && p.y < 1.8;
    if ((this.nextCreak -= dt) < 0) {
      this.nextCreak = 14 + Math.random() * 30;
      const q = zone === 'hall' ? [p.x + (Math.random() - 0.5) * 30, 9 + Math.random() * 3, (Math.random() - 0.5) * 16] : [p.x + (Math.random() - 0.5) * 14, p.y + 2.5, p.z + (Math.random() - 0.5) * 8];
      this.play(Math.random() < 0.7 ? 'creak' : 'squeak', { pos: q, gain: 0.55, rate: 0.8 + Math.random() * 0.3, ref: 4 });
    }
    if ((this.nextGlass -= dt) < 0) { // now and then a loose pane lets go at the edge of the hole
      this.nextGlass = 70 + Math.random() * 110;
      if (zone === 'hall') this.play('glass', { pos: [3 + Math.random() * 8, 0, -7 + Math.random() * 11], gain: 0.5, rate: 0.9 + Math.random() * 0.25, ref: 2.5 });
    }
    if ((this.nextFlap -= dt) < 0 && this.pigeonSpots.length) {
      this.nextFlap = 30 + Math.random() * 50;
      const q = this.pigeonSpots[Math.floor(Math.random() * this.pigeonSpots.length)];
      this.play(Math.random() < 0.5 ? 'flap1' : 'flap2', { pos: q, gain: 0.7, ref: 4 });
    }
  }
  // a sprint near the roosts startles the pigeons
  startle(p) {
    if (!this.ready || this.nextFlap < 8) return;
    for (const q of this.pigeonSpots) if (Math.hypot(p.x - q[0], p.z - q[2]) < 10) { this.nextFlap = 25 + Math.random() * 30; this.play('flap1', { pos: q, gain: 0.85, ref: 4 }); return; }
  }
}

// What makes a body look inhabited: where the eyes go, when they blink, what the face does, how hard somebody breathes.
import { clamp, mix, smooth } from './rig.js';
const E = Math.exp, PI = Math.PI, wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), R = (a, b) => a + (b - a) * Math.random();
// the eight ways a face can move, in the order they are stored
export const BLINK = 0, SQUINT = 1, FROWN = 2, BROWS = 3, JAW = 4, GRIT = 5, PRESS = 6, SMILE = 7;

export class Life {
  constructor(id = 0) {
    this.f = new Float32Array(8); this.g = new Float32Array(8); this.t = R(0, 9); this.nextBlink = R(0.3, 4); this.blink = -1; this.twice = false; this.look = [0, 0]; this.aim = [0, 0]; this.next = 0; this.head = [0, 0]; this.hv = [0, 0]; this.eye = [0, 0]; this.dart = [0, 0]; this.dartT = 0; this.ex = 0; this.br = R(0, 1); this.breath = 0; this.start = 0; this.pain = 0; this.mood = R(0, 1); this.hits = 0; this.foe = null; this.id = id; this.dead = 0; this.yaw = null; this.glad = 0;
  }
  // s: the soldier, eye: where this person's eyes are, o.at: something worth looking at (the camera in the lobby)
  update(s, dt, eye, o = {}) {
    const g = this.g, f = this.f; this.t += dt; g.fill(0); const foe = s.brain?.foe || null, aiming = s.gun && (s.ads > 0.4 || s.fireT < 1.2), run = s.sprint > 0.4;
    // ---- breath: comes back slowly after a run, a fight or a wound
    const want = clamp(Math.max(1 - (s.stamina ?? 1), run ? 0.55 : 0, s.hp < 40 ? 0.45 : 0, foe ? 0.35 : 0)); this.ex += (want - this.ex) * (1 - E(-dt * (want > this.ex ? 0.5 : 0.16))); const ex = this.ex; this.br += dt * mix(0.24, 0.72, ex); const p = this.br - Math.floor(this.br), up = p < 0.42 ? 0.5 - 0.5 * Math.cos(p / 0.42 * PI) : 0.5 + 0.5 * Math.cos((p - 0.42) / 0.58 * PI); this.breath = (up - 0.45) * mix(0.012, 0.050, ex);
    // ---- something hit, somebody turned up
    if (s.hit && s.hit.n !== this.hits) { this.hits = s.hit.n; if (s.hit.d > 3) this.pain = Math.min(1.2, 0.55 + s.hit.d / 60); this.nextBlink = 0; } this.pain *= E(-dt * (this.pain > 0.6 ? 2.6 : 0.9)); if (foe !== this.foe) { this.foe = foe; if (foe) this.start = 1; } if (s.brain && s.brain.sim.t - s.brain.alarm < 0.15) this.start = Math.max(this.start, 0.8); this.start *= E(-dt * 2.2);
    // ---- what to look at, as angles away from where the head points
    const free = !foe && !aiming && !run; let tx = 0, ty = 0, hold = false; if (o.at) { const dx = o.at[0] - eye[0], dy = o.at[1] - eye[1], dz = o.at[2] - eye[2]; this.cam = [clamp(wrap(Math.atan2(dx, -dz) - s.yaw), -1.3, 1.3), Math.atan2(dy, Math.hypot(dx, dz)) - s.pitch]; }
    if (foe && s.mode === 'foot') { const e = foe.p, dx = e[0] - eye[0], dz = e[2] - eye[2], K = s.brain.known.get(foe.id); if (K && K.vis > 0.3) { tx = clamp(wrap(Math.atan2(dx, -dz) - s.yaw), -1.1, 1.1); ty = clamp(Math.atan2(e[1] + 1.5 - eye[1], Math.hypot(dx, dz)) - s.pitch, -0.6, 0.6); hold = true; } }
    if (!hold) { if ((this.next -= dt) < 0) { const h = s.brain?.heard, m = Math.random(); this.keep = false; if (h && s.brain.sim.t - h.t < 4 && free) { this.aim = [clamp(wrap(Math.atan2(h.x - eye[0], -(h.z - eye[2])) - s.yaw), -1.2, 1.2), 0]; this.next = R(1, 2); } else if (o.at && m < 0.42) { this.keep = true; this.next = R(1.4, 4); } else if (!free) { this.aim = [R(-0.16, 0.16), R(-0.08, 0.05)]; this.next = R(0.4, 1.6); } else if (m < 0.35) { this.aim = [R(-0.12, 0.12), R(-0.12, 0.04)]; this.next = R(0.8, 2.5); } else { this.aim = [R(-0.95, 0.95) * (o.at ? 0.8 : 1), R(-0.22, 0.10)]; this.next = R(0.9, 3.2); } if (Math.abs(this.aim[0] - this.look[0]) > 0.4 && Math.random() < 0.6) this.nextBlink = Math.min(this.nextBlink, 0.02); } if (this.keep && this.cam) this.aim = [this.cam[0], clamp(this.cam[1], -0.5, 0.5)]; tx = this.aim[0]; ty = this.aim[1]; }
    // the eyes jump, the head follows on a spring; when the body turns the eyes are there first
    const w = s.yaw - (this.yaw ?? s.yaw); this.yaw = s.yaw; const lead = clamp(wrap(w) / Math.max(dt, 0.008) * 0.10, -0.45, 0.45); this.look[0] += (tx - this.look[0]) * (1 - E(-dt * 40)); this.look[1] += (ty - this.look[1]) * (1 - E(-dt * 40)); const far = Math.abs(tx) > 0.22 || hold ? 0.78 : 0.35, k = aiming ? 0 : 1, W = 7.5; for (const j of [0, 1]) { const goal = (j ? ty * 0.6 : tx) * far * k, st = Math.max(1, Math.ceil(dt * 90)), h = dt / st; for (let i = 0; i < st; i++) { this.hv[j] += (W * W * (goal - this.head[j]) - 2 * 0.85 * W * this.hv[j]) * h; this.head[j] += this.hv[j] * h; } }
    if ((this.dartT -= dt) < 0) { this.dartT = R(0.25, 1.1); this.dart = [R(-0.028, 0.028), R(-0.016, 0.016)]; } this.eye[0] = clamp(this.look[0] - this.head[0] + lead + this.dart[0], -0.62, 0.62); this.eye[1] = clamp(this.look[1] - this.head[1] + this.dart[1], -0.42, 0.34);
    // ---- lids
    if ((this.nextBlink -= dt) < 0 && this.blink < 0) { this.blink = 0; this.twice = !this.twice && Math.random() < 0.18; this.nextBlink = this.twice ? 0.24 : aiming ? R(3, 7) : R(1.6, 6); } let lid = 0; if (this.blink >= 0) { this.blink += dt; const b = this.blink; lid = b < 0.07 ? b / 0.07 : b < 0.10 ? 1 : 1 - (b - 0.10) / 0.13; if (b > 0.23) { this.blink = -1; lid = 0; } }
    // ---- the rest of the face
    const pn = clamp(this.pain), st = this.start, m = this.mood, wv = Math.sin(this.t * 0.37 + m * 9) * 0.5 + 0.5, wv2 = Math.sin(this.t * 0.23 + m * 5) * 0.5 + 0.5, hot = foe || aiming ? 1 : 0, shot = s.gun && s.fireT < 0.09 ? 1 : 0, hit = act(s);
    g[SQUINT] = 0.10 + 0.10 * wv + 0.30 * hot + 0.55 * shot + 0.75 * pn + 0.15 * (run ? 1 : 0); g[FROWN] = 0.08 + 0.14 * wv2 + 0.50 * hot + 0.95 * pn + 0.4 * hit - 0.5 * st; g[BROWS] = 0.85 * st * (1 - pn) + 0.10 * (1 - hot) * wv; g[JAW] = 0.55 * smooth((pn - 0.45) / 0.4) + 0.24 * st + ex * mix(0.08, 0.26, up) * (1 - 0.4 * hot); g[GRIT] = 0.85 * smooth(pn * 1.4) * (1 - 0.5 * smooth((pn - 0.6) / 0.4)) + 0.55 * hit + 0.18 * shot + (run ? 0.12 + 0.15 * ex : 0); g[PRESS] = (0.10 + 0.30 * wv2 * (1 - hot) + 0.35 * hot) * (1 - pn) * (1 - ex); this.glad += ((o.glad || 0) - this.glad) * (1 - E(-dt * 2)); g[SMILE] = (o.at ? 0.10 + 0.22 * wv : 0.05 * m) * (1 - pn) * (1 - hot) + this.glad * 0.8;
    for (let i = 1; i < 8; i++) { const r = i === GRIT || i === JAW || i === SQUINT ? 16 : 9; f[i] += (clamp(g[i]) - f[i]) * (1 - E(-dt * (g[i] > f[i] ? r : r * 0.45))); } const drop = clamp(-this.eye[1] * 0.8, 0, 0.30); f[BLINK] = Math.max(lid, 0.05 + drop + 0.12 * ex * (1 - hot)) * (1 - 0.7 * f[BROWS] * (1 - lid)) + 0.25 * pn * (1 - lid); return this;
  }
  // the face lets go of everything
  gone(dt) { const f = this.f, k = 1 - E(-dt * 2.4); this.dead += dt; for (let i = 0; i < 8; i++) f[i] += ([0.48 + 0.3 * this.mood, 0, 0, 0.05, 0.30 + 0.25 * this.mood, 0, 0, 0][i] - f[i]) * k; this.eye[0] *= 1 - k; this.eye[1] += (0.12 - this.eye[1]) * k; }
}
const act = (s) => s.act && (s.act.k === 'melee' || s.act.k === 'throw' || s.act.k === 'vault') ? 1 : 0;

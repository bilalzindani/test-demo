// First-person body: capsule-ish collision against the level triangles,
// gravity, jumping, crouching, sprinting, ladders and mantling out of the pool.
// Camera motion is that of someone filming as they walk: step bob, sway, breath.
import * as THREE from '../../vendor/three.module.min.js';
import { POOL, WATER_Y, SITE } from '../scene/layout.js';
const inPool = (x, z) => x > POOL.x0 && x < POOL.x1 && z > POOL.z0 && z < POOL.z1;

const CELL = 2.0;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();

// footstep surface families
export function surfaceOf(mat) {
  if (!mat) return 'concrete';
  if (/^tile|coping|ceramic|mosaic|enamel/.test(mat)) return 'tile';
  if (/planks|wood|door|crate|pallet/.test(mat)) return 'wood';
  if (/grass|mud|moss|litter|leaves/.test(mat)) return 'dirt';
  if (/rubble|debris|brick|forecourt|roof_ext/.test(mat)) return 'gravel';
  if (/iron|rust|metal|steel|grate|chrome|locker|lead|can$/.test(mat)) return 'metal';
  if (/mattress|fabric|stripe|cardboard|paper|tarp|rope/.test(mat)) return 'soft';
  return 'concrete';
}

class Grid {
  constructor(col, mats) {
    this.t = new Float32Array(col);
    this.n = col.length / 9;
    this.mats = mats;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < col.length; i += 3) { x0 = Math.min(x0, col[i]); x1 = Math.max(x1, col[i]); z0 = Math.min(z0, col[i + 2]); z1 = Math.max(z1, col[i + 2]); }
    this.x0 = x0 - 1; this.z0 = z0 - 1;
    this.nx = Math.ceil((x1 - x0 + 2) / CELL); this.nz = Math.ceil((z1 - z0 + 2) / CELL);
    const cells = Array.from({ length: this.nx * this.nz }, () => []);
    this.nrm = new Float32Array(this.n * 3);
    const t = this.t;
    for (let k = 0; k < this.n; k++) {
      const o = k * 9;
      _a.set(t[o], t[o + 1], t[o + 2]); _b.set(t[o + 3], t[o + 4], t[o + 5]); _c.set(t[o + 6], t[o + 7], t[o + 8]);
      _p.subVectors(_b, _a).cross(_q.subVectors(_c, _a));
      const l = _p.length(); if (l < 1e-9) continue;
      _p.multiplyScalar(1 / l); this.nrm.set([_p.x, _p.y, _p.z], k * 3);
      const ax = Math.min(_a.x, _b.x, _c.x), bx = Math.max(_a.x, _b.x, _c.x), az = Math.min(_a.z, _b.z, _c.z), bz = Math.max(_a.z, _b.z, _c.z);
      const i0 = Math.floor((ax - this.x0) / CELL), i1 = Math.floor((bx - this.x0) / CELL), j0 = Math.floor((az - this.z0) / CELL), j1 = Math.floor((bz - this.z0) / CELL);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * this.nx + i].push(k);
    }
    this.cells = cells.map(c => Int32Array.from(c));
    this.stamp = new Int32Array(this.n); this.frame = 1;
  }
  // triangles whose cells overlap the xz box
  query(x0, z0, x1, z1, out) {
    out.length = 0; this.frame++;
    const i0 = Math.max(0, Math.floor((x0 - this.x0) / CELL)), i1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / CELL));
    const j0 = Math.max(0, Math.floor((z0 - this.z0) / CELL)), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      for (const k of this.cells[j * this.nx + i]) if (this.stamp[k] !== this.frame) { this.stamp[k] = this.frame; out.push(k); }
    }
    return out;
  }
  // closest point on triangle k to p (Ericson)
  closest(k, p, out) {
    const t = this.t, o = k * 9;
    const ax = t[o], ay = t[o + 1], az = t[o + 2];
    const abx = t[o + 3] - ax, aby = t[o + 4] - ay, abz = t[o + 5] - az;
    const acx = t[o + 6] - ax, acy = t[o + 7] - ay, acz = t[o + 8] - az;
    const apx = p.x - ax, apy = p.y - ay, apz = p.z - az;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return out.set(ax, ay, az);
    const bpx = p.x - t[o + 3], bpy = p.y - t[o + 4], bpz = p.z - t[o + 5];
    const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return out.set(t[o + 3], t[o + 4], t[o + 5]);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return out.set(ax + abx * v, ay + aby * v, az + abz * v); }
    const cpx = p.x - t[o + 6], cpy = p.y - t[o + 7], cpz = p.z - t[o + 8];
    const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return out.set(t[o + 6], t[o + 7], t[o + 8]);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return out.set(ax + acx * w, ay + acy * w, az + acz * w); }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
      const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
      return out.set(t[o + 3] + (t[o + 6] - t[o + 3]) * w, t[o + 4] + (t[o + 7] - t[o + 4]) * w, t[o + 5] + (t[o + 8] - t[o + 5]) * w);
    }
    const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
    return out.set(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
  }
  // downward ray: highest surface below `top` at (x,z), returns {y, k} or null
  floor(x, z, top, bottom, list) {
    this.query(x - 0.01, z - 0.01, x + 0.01, z + 0.01, list);
    let best = -Infinity, bk = -1;
    const t = this.t;
    for (const k of list) {
      if (this.nrm[k * 3 + 1] < 0.35 && this.nrm[k * 3 + 1] > -0.35) continue;
      const o = k * 9;
      // barycentric in xz
      const x0 = t[o], z0 = t[o + 2], x1 = t[o + 3], z1 = t[o + 5], x2 = t[o + 6], z2 = t[o + 8];
      const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
      if (Math.abs(d) < 1e-10) continue;
      const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / d;
      const l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / d;
      const l2 = 1 - l0 - l1;
      if (l0 < -1e-4 || l1 < -1e-4 || l2 < -1e-4) continue;
      const y = l0 * t[o + 1] + l1 * t[o + 4] + l2 * t[o + 7];
      if (y <= top && y >= bottom && y > best) { best = y; bk = k; }
    }
    return bk < 0 ? null : { y: best, k: bk };
  }
}

export class Player {
  constructor(B, camera) {
    this.B = B; this.camera = camera;
    this.grid = new Grid(B.col, B.colMat);
    this.pos = new THREE.Vector3();     // feet
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.height = 1.68; this.eye = 1.6;
    this.crouch = 0; this.grounded = false; this.ladder = null;
    this.input = { f: 0, s: 0, run: false, crouch: false, jump: false, use: false };
    this.list = []; this.list2 = [];
    this.bob = 0; this.stepPhase = 0; this.exert = 0; this.landKick = 0; this.time = 0;
    this.smoothY = 0; this.lean = 0; this.yawVel = 0;
    this.onStep = () => {}; this.onLand = () => {}; this.onJump = () => {}; this.onLadder = () => {};
    this.surface = 'concrete';
    this.settings = { body: 1 };
    this.mantle = null;
  }
  spawn(s) {
    this.pos.set(s.pos[0], s.pos[1] + 0.05, s.pos[2]);
    const f = this.grid.floor(this.pos.x, this.pos.z, this.pos.y + 0.6, this.pos.y - 3, this.list);
    if (f) this.pos.y = f.y;
    this.vel.set(0, 0, 0); this.yaw = s.yaw; this.pitch = s.pitch || 0; this.smoothY = this.pos.y; this.ladder = null; this.mantle = null;
  }
  look(dx, dy) {
    this.yaw -= dx; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy));
    this.yawVel += dx;
  }
  // push spheres out of geometry
  resolve(radius, heights) {
    const g = this.grid;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const h of heights) {
        _p.set(this.pos.x, this.pos.y + h, this.pos.z);
        g.query(_p.x - radius, _p.z - radius, _p.x + radius, _p.z + radius, this.list);
        for (const k of this.list) {
          g.closest(k, _p, _q);
          const dx = _p.x - _q.x, dy = _p.y - _q.y, dz = _p.z - _q.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= radius * radius) continue;
          let d = Math.sqrt(d2), nx, ny, nz;
          if (d < 1e-5) { nx = g.nrm[k * 3]; ny = g.nrm[k * 3 + 1]; nz = g.nrm[k * 3 + 2]; d = 0; }
          else { nx = dx / d; ny = dy / d; nz = dz / d; }
          // keep the body upright: walls push sideways; low ledges are handled by the step logic
          const push = radius - d;
          if (ny > 0.7) continue;                  // floors are handled by the ground probe
          if (ny < -0.5) { this.pos.y -= push * -ny; if (this.vel.y > 0) this.vel.y = 0; moved = true; continue; }
          const hl = Math.hypot(nx, nz) || 1;
          this.pos.x += nx / hl * push; this.pos.z += nz / hl * push;
          const vn = this.vel.x * nx / hl + this.vel.z * nz / hl;
          if (vn < 0) { this.vel.x -= vn * nx / hl; this.vel.z -= vn * nz / hl; }
          _p.set(this.pos.x, this.pos.y + h, this.pos.z);
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  // highest support under the body: centre plus a ring (a body cannot drop through a crack)
  ground(top, bottom) {
    let best = this.grid.floor(this.pos.x, this.pos.z, top, bottom, this.list2);
    if (best && best.y > this.pos.y - 0.05) return best;
    const r = 0.2;
    for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const f = this.grid.floor(this.pos.x + dx, this.pos.z + dz, top, bottom, this.list2);
      if (f && (!best || f.y > best.y + 0.02)) best = f;
    }
    return best;
  }
  nearLadder() {
    for (const L of this.B.ladders) {
      const d = Math.hypot(this.pos.x - L.x, this.pos.z - L.z);
      if (d < 0.75 && this.pos.y > L.y0 - 0.5 && this.pos.y < L.y1 + 0.2) return L;
    }
    return null;
  }
  tryMantle() {
    // a ledge in front, within reach: climb onto it (pool walls, low walls)
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    for (const reach of [0.45, 0.65]) {
      const x = this.pos.x + fx * reach, z = this.pos.z + fz * reach;
      const f = this.grid.floor(x, z, this.pos.y + 2.75, this.pos.y + 0.45, this.list2);
      if (!f) continue;
      // room for the body above the ledge?
      const save = this.pos.clone();
      this.pos.set(x, f.y + 0.02, z);
      let free = true;
      for (const h of [0.6, 1.2]) {
        _p.set(x, f.y + h, z); this.grid.query(x - 0.28, z - 0.28, x + 0.28, z + 0.28, this.list);
        for (const k of this.list) { this.grid.closest(k, _p, _q); if (_q.distanceToSquared(_p) < 0.27 * 0.27) { free = false; break; } }
        if (!free) break;
      }
      this.pos.copy(save);
      if (free) { this.mantle = { from: this.pos.clone(), to: new THREE.Vector3(x, f.y, z), t: 0, dur: 0.55 + (f.y - this.pos.y) * 0.25 }; this.onJump('mantle'); return true; }
    }
    return false;
  }
  update(dt) {
    this.time += dt;
    const I = this.input;
    const wantCrouch = I.crouch;
    this.crouch += ((wantCrouch ? 1 : 0) - this.crouch) * Math.min(1, dt * 8);
    // mantle animation
    if (this.mantle) {
      const M = this.mantle; M.t += dt / M.dur;
      const t = Math.min(1, M.t), e = t * t * (3 - 2 * t);
      this.pos.lerpVectors(M.from, M.to, e); this.pos.y = M.from.y + (M.to.y - M.from.y) * Math.min(1, e * 1.6);
      this.vel.set(0, 0, 0); this.exert = Math.min(1, this.exert + dt * 1.2);
      if (t >= 1) { this.mantle = null; this.grounded = true; this.onLand(0.6, this.surface); }
      return this.updateCamera(dt, 0);
    }
    // ladders
    if (I.use) { I.use = false; if (this.ladder) this.ladder = null; else { const L = this.nearLadder(); if (L) { this.ladder = L; this.vel.set(0, 0, 0); this.onLadder(); } } }
    if (this.ladder) {
      const L = this.ladder;
      this.pos.x += (L.x - this.pos.x) * Math.min(1, dt * 6); this.pos.z += (L.z - this.pos.z) * Math.min(1, dt * 6);
      const climb = I.f * 1.1;
      const prevY = this.pos.y;
      this.pos.y += climb * dt;
      if (Math.floor(prevY / 0.3) !== Math.floor(this.pos.y / 0.3)) this.onStep('metal', 0.6);
      this.exert = Math.min(1, this.exert + Math.abs(climb) * dt * 0.25);
      if (this.pos.y >= L.y1) { this.pos.set(L.top[0], L.top[1], L.top[2]); this.ladder = null; this.grounded = true; }
      else if (this.pos.y <= L.y0 + 0.01 && climb < 0) { this.pos.y = L.y0; this.ladder = null; }
      else if (I.jump) { I.jump = false; this.ladder = null; this.vel.set(-L.out[0] * 1.5, 1, -L.out[1] * 1.5); }
      return this.updateCamera(dt, Math.abs(climb) * 0.5);
    }
    // walking
    const run = I.run && !wantCrouch && I.f > 0;
    // standing water in the deep end: the deeper, the slower
    const wet = this.wade = inPool(this.pos.x, this.pos.z) ? Math.max(0, WATER_Y - this.pos.y) : 0;
    const speed = (wantCrouch ? 1.05 : run ? 3.7 : 1.75) * (1 - 0.62 * Math.min(1, wet / 1.1));
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    let wx = fx * I.f + -fz * I.s, wz = fz * I.f + fx * I.s;
    const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
    const accel = this.grounded ? 10 : 1.5;
    this.vel.x += (wx * speed - this.vel.x) * Math.min(1, dt * accel);
    this.vel.z += (wz * speed - this.vel.z) * Math.min(1, dt * accel);
    if (I.jump) {
      I.jump = false;
      if (this.grounded || this.coyote > 0) {
        if (!this.tryMantle()) { this.vel.y = 3.7; this.grounded = false; this.coyote = 0; this.onJump('jump'); }
      } else this.tryMantle();
    }
    this.vel.y -= 9.81 * dt;
    if (this.vel.y < -20) this.vel.y = -20;
    const prevGround = this.grounded, vy = this.vel.y;
    this.pos.addScaledVector(this.vel, dt);
    // walls / ceilings
    const H = this.height - 0.55 * this.crouch;
    this.resolve(0.3, [0.62, Math.max(0.9, H - 0.45), H - 0.3]);
    // ground probe (also climbs steps and follows ramps)
    const stepUp = 0.42;
    const f = this.ground(this.pos.y + stepUp, this.pos.y - (prevGround ? 0.38 : 0.02) + Math.min(0, this.vel.y * dt));
    if (f && this.vel.y <= 0.5) {
      if (!prevGround && vy < -2.5) { this.onLand(Math.min(1, -vy / 8), this.wade > 0.02 ? 'water' : surfaceOf(this.grid.mats[f.k])); this.landKick = Math.min(0.12, -vy * 0.012); }
      this.pos.y = f.y; this.vel.y = 0; this.grounded = true; this.coyote = 0.12;
      this.surface = surfaceOf(this.grid.mats[f.k]);
      if (inPool(this.pos.x, this.pos.z) && f.y < WATER_Y - 0.02) this.surface = 'water';
    } else { this.grounded = false; this.coyote = Math.max(0, (this.coyote || 0) - dt); }
    // nobody climbs out over the boundary wall
    this.pos.x = Math.min(SITE.x1 - 0.4, Math.max(SITE.x0 + 0.4, this.pos.x)); this.pos.z = Math.min(SITE.z1 - 0.4, Math.max(SITE.z0 + 0.4, this.pos.z));
// squeezed through a gap in the floor somehow: back to the last solid footing
    if (this.pos.y < (inPool(this.pos.x, this.pos.z) ? -3 : -0.6)) { this.pos.copy(this.safe || this.pos.fromArray(this.B.spawns[''].pos)); this.vel.set(0, 0, 0); this.smoothY = this.pos.y; }
    else if (this.grounded && this.wade < 0.01 && this.safeT !== Math.floor(this.time)) { this.safeT = Math.floor(this.time); (this.safe ||= new THREE.Vector3()).copy(this.pos); }
    // step cadence -> footstep events
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hs > 0.3) {
      const cad = run ? 2.6 : wantCrouch ? 1.25 : 1.85; // steps per second
      const prev = this.stepPhase;
      this.stepPhase += dt * cad * Math.min(1, hs / speed + 0.2);
      if (Math.floor(prev) !== Math.floor(this.stepPhase)) this.onStep(this.surface, run ? 1 : wantCrouch ? 0.35 : 0.65);
    }
    this.exert = Math.max(0, Math.min(1, this.exert + (run && hs > 2 ? dt * 0.09 : -dt * 0.035)));
    return this.updateCamera(dt, this.grounded ? hs : 0);
  }
  updateCamera(dt, hs) {
    const cam = this.camera, k = this.settings.body;
    this.smoothY += (this.pos.y - this.smoothY) * Math.min(1, dt * (Math.abs(this.pos.y - this.smoothY) > 0.6 ? 30 : 14));
    const eye = this.eye - 0.55 * this.crouch;
    const ph = this.stepPhase * Math.PI;
    const amp = Math.min(1.4, hs / 1.75);
    const bobY = Math.abs(Math.sin(ph)) * 0.035 * amp * k;
    const bobX = Math.cos(ph) * 0.022 * amp * k;
    const breath = Math.sin(this.time * (1.4 + this.exert * 1.6)) * (0.004 + this.exert * 0.012) * k;
    this.landKick *= Math.exp(-dt * 7);
    this.yawVel *= Math.exp(-dt * 10);
    this.lean += ((-this.yawVel * 0.9) - this.lean) * Math.min(1, dt * 5);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    cam.position.set(this.pos.x - fz * bobX, this.smoothY + eye - bobY + breath - this.landKick, this.pos.z + fx * bobX);
    if (this.pos.y < WATER_Y && inPool(this.pos.x, this.pos.z)) cam.position.y = Math.max(cam.position.y, WATER_Y + 0.14); // chin above water, even crouching
    // slow handheld drift (held against a chest that breathes)
    const t = this.time;
    const driftP = (Math.sin(t * 0.71) * 0.006 + Math.sin(t * 1.37 + 1) * 0.003) * k + Math.sin(ph * 2) * 0.006 * amp * k;
    const driftY = (Math.sin(t * 0.53 + 2) * 0.006 + Math.sin(t * 1.13) * 0.002) * k;
    const roll = (Math.cos(ph) * 0.012 * amp + Math.sin(t * 0.37) * 0.004) * k + Math.max(-0.05, Math.min(0.05, this.lean * 0.04)) * k;
    cam.rotation.set(this.pitch + driftP - this.landKick * 0.6, this.yaw + driftY, roll);
    cam.updateMatrixWorld();
  }
}

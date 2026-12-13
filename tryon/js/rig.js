// Body rig + garment mesh + secondary cloth motion.
//
// Turns 2D pose landmarks into a deformable garment mesh whose vertices carry
// sewing-pattern (atlas) coordinates. The torso panel is a Coons-style sheet
// hung from the shoulder line and steered by the hips; each sleeve is a tube
// swept along a smooth shoulder→elbow→wrist spline. Loose parts (hem, cuffs)
// follow their targets through damped springs, so fabric lags, swings and
// settles instead of being glued to the skeleton. Raising the arms lifts the
// hem and slides the sleeves down the forearm, as real knitwear does.

import { ATLAS, BODY, SLEEVE } from './layout.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- grid definitions
function range(a, b, n) { const r = []; for (let i = 0; i <= n; i++) r.push(a + (b - a) * (i / n)); return r; }
const BODY_U = [-0.3, -0.14, ...range(0, 1, 18), 1.14, 1.3];
const BODY_V = [-0.07, ...range(0, 1, 28), 1.05];
const SLV_U = [-0.45, -0.2, ...range(0, 1, 8), 1.2, 1.45];
const SLV_A = [-0.07, ...range(0, 1.02, 26), 1.09];

export const FLOATS_PER_VERT = 7; // x, y, atlasX, atlasY, localU, localV, part

function gridIndices(nu, nv, base, out) {
  for (let j = 0; j < nv - 1; j++) {
    for (let i = 0; i < nu - 1; i++) {
      const a = base + j * nu + i, b = a + 1, c = a + nu, d = c + 1;
      out.push(a, b, c, b, d, c);
    }
  }
}

export function meshTopology() {
  const idx = [];
  const nb = BODY_U.length * BODY_V.length;
  const ns = SLV_U.length * SLV_A.length;
  gridIndices(BODY_U.length, BODY_V.length, 0, idx);
  gridIndices(SLV_U.length, SLV_A.length, nb, idx);
  gridIndices(SLV_U.length, SLV_A.length, nb + ns, idx);
  return { indices: new Uint16Array(idx), vertexCount: nb + 2 * ns };
}

// ---------------------------------------------------------------- spline helpers
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [0, 1].map((k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
}

// dense polyline through pts, returns sampler(a in [0,1] by arc length) -> {p, tan}
function arcSampler(pts) {
  const ext = [add(pts[0], sub(pts[0], pts[1])), ...pts, add(pts[pts.length - 1], sub(pts[pts.length - 1], pts[pts.length - 2]))];
  const poly = [];
  for (let i = 1; i < ext.length - 2; i++) {
    for (let k = 0; k < 16; k++) poly.push(catmull(ext[i - 1], ext[i], ext[i + 1], ext[i + 2], k / 16));
  }
  poly.push(pts[pts.length - 1]);
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + len(sub(poly[i], poly[i - 1])));
  const total = cum[cum.length - 1] || 1;
  const t0 = norm(sub(poly[1], poly[0]));
  const t1 = norm(sub(poly[poly.length - 1], poly[poly.length - 2]));
  return (a) => {
    if (a <= 0) return { p: add(poly[0], mul(t0, a * total)), tan: t0 };
    if (a >= 1) return { p: add(poly[poly.length - 1], mul(t1, (a - 1) * total)), tan: t1 };
    const d = a * total;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < d) lo = m; else hi = m; }
    const f = (d - cum[lo]) / ((cum[hi] - cum[lo]) || 1);
    const i0 = Math.max(0, lo - 1), i1 = Math.min(poly.length - 1, hi + 1);
    return { p: lerp(poly[lo], poly[hi], f), tan: norm(sub(poly[i1], poly[i0])) };
  };
}

// ---------------------------------------------------------------- rig
// L: array of 33 {x,y,v} in image pixels (already smoothed)
export function computeRig(L, fit) {
  const P = (i) => [L[i].x, L[i].y];
  const vis = (i) => L[i].v;
  if (vis(11) < 0.3 || vis(12) < 0.3) return null;
  const RS = P(12), LS = P(11);
  const SM = lerp(RS, LS, 0.5);
  const acrossRaw = sub(LS, RS);
  const swRaw = len(acrossRaw);
  if (swRaw < 8) return null;
  let across = norm(acrossRaw);
  let downPerp = [-across[1], across[0]];
  if (downPerp[1] < 0) { downPerp = mul(downPerp, -1); across = mul(across, -1); }

  const hv = smooth(0.35, 0.75, Math.min(vis(23), vis(24)));
  const RH = P(24), LH = P(23);
  const HM = lerp(RH, LH, 0.5);
  const tHip = len(sub(HM, SM));
  const downHip = norm(sub(HM, SM));
  const swEff = Math.max(swRaw, hv > 0 ? 0.52 * tHip * hv + swRaw * (1 - hv) : swRaw);
  let T = 1.32 * swEff * (1 - hv) + clamp(tHip, 1.05 * swEff, 1.75 * swEff) * hv;
  const down = norm(lerp(downPerp, downHip, 0.55 * hv));
  const acrossHip = hv > 0 ? norm(sub(LH, RH)) : across;
  const fixedAcrossHip = dot(acrossHip, across) > 0 ? acrossHip : mul(acrossHip, -1);

  const arm = (s, e, w) => {
    const up = mul(down, -1);
    const elev = dot(norm(sub(e, s)), up);              // >0 upper arm above shoulder line
    const fore = dot(norm(sub(w, e)), up);              // >0 forearm pointing up
    return { s, e, w, elev, fore, ok: vis(s === RS ? 14 : 13) > 0.2 };
  };
  const armR = arm(RS, P(14), P(16));
  const armL = arm(LS, P(13), P(15));

  // fabric rides up when arms go overhead
  const lift = 0.085 * ((smooth(-0.35, 0.9, armR.elev) + smooth(-0.35, 0.9, armL.elev)) / 2);

  // hand occluder: pose hand points cluster at the base of a fist, so the
  // circle is pushed out along the forearm and never smaller than a fist
  const hand = (wi, ii, pi, ti, ei) => {
    const w = P(wi), i = P(ii), p = P(pi), t = P(ti);
    const knuckles = lerp(i, p, 0.5);
    const fwd = norm(sub(w, P(ei)));
    const c = lerp(lerp(w, knuckles, 0.75), add(w, mul(fwd, 0.15 * swEff)), 0.5);
    const r = Math.max(Math.max(len(sub(c, w)), len(sub(c, i)), len(sub(c, p)), len(sub(c, t)) * 0.8) * 1.75 + 0.03 * swEff, 0.19 * swEff);
    const ok = Math.min(vis(wi), vis(ii)) > 0.2;
    return { c: ok ? c : [-1e4, -1e4], r: ok ? r : 1 };
  };

  // face capsule (nose -> chin): a lowered chin is skin over the neckline and
  // must stay in front of the garment
  const face = () => {
    if (Math.min(vis(0), vis(9), vis(10)) < 0.4) return { a: [-1e4, -1e4], b: [-1e4, -1e4], r: 1 };
    const eye = lerp(P(2), P(5), 0.5), mouth = lerp(P(9), P(10), 0.5);
    const chin = add(mouth, mul(sub(mouth, eye), 0.9));
    const ear = len(sub(P(7), P(8)));
    const r = Math.max(0.36 * ear, 0.55 * len(sub(mouth, eye)), 0.08 * swEff);
    return { a: P(0), b: chin, r };
  };

  return {
    RS, LS, SM, HM, across, acrossHip: fixedAcrossHip, down, sw: swEff, T, hv, lift,
    armR, armL,
    handR: hand(16, 20, 18, 22, 14),
    handL: hand(15, 19, 17, 21, 13),
    nose: P(0),
    face: face(),
    fit,
  };
}

function bodyPoint(rig, x, t) {
  const tb = t - rig.lift * smooth(0.2, 1.2, t);
  const spine = add(rig.SM, mul(rig.down, tb * rig.T));
  const tw = clamp(tb, 0, 1.2) * rig.hv * 0.65;
  const acr = norm(lerp(rig.across, rig.acrossHip, tw));
  return add(spine, mul(acr, x * rig.sw));
}

// ---------------------------------------------------------------- cloth state
export class GarmentMesh {
  constructor() {
    const topo = meshTopology();
    this.indices = topo.indices;
    this.n = topo.vertexCount;
    this.data = new Float32Array(this.n * FLOATS_PER_VERT);
    this.pos = new Float32Array(this.n * 2);
    this.vel = new Float32Array(this.n * 2);
    this.target = new Float32Array(this.n * 2);
    this.flex = new Float32Array(this.n);
    this.fresh = true;
    this.lastT = 0;
  }

  reset() { this.fresh = true; }

  // Build targets from the rig, step the springs, write the vertex buffer.
  update(rig, opts, timeSec) {
    const { mirror, sleeveEnd, ease } = opts;
    const d = this.data;
    let vi = 0;
    const put = (p, ax, ay, lu, lv, part, flex) => {
      this.target[vi * 2] = p[0];
      this.target[vi * 2 + 1] = p[1];
      this.flex[vi] = flex;
      const o = vi * FLOATS_PER_VERT;
      d[o + 2] = ax; d[o + 3] = ay; d[o + 4] = lu; d[o + 5] = lv; d[o + 6] = part;
      vi++;
    };

    // ---- torso panel
    const bx = (u) => {
      const uu = clamp(u, 0, 1);
      const m = mirror ? 1 - uu : uu;
      return (ATLAS.bodyX0 + m * (ATLAS.bodyX1 - ATLAS.bodyX0)) / ATLAS.W;
    };
    for (const v of BODY_V) {
      const t = BODY.tMin + v * (BODY.tMax - BODY.tMin);
      for (const u of BODY_U) {
        const x = BODY.xMin + u * (BODY.xMax - BODY.xMin);
        put(bodyPoint(rig, x, t), bx(u), clamp(v, 0, 1), u, v, 1, smooth(0.42, 1.0, v));
      }
    }

    // ---- sleeves
    const sx = (u) => {
      const uu = clamp(u, 0, 1);
      const m = mirror ? 1 - uu : uu;
      return (ATLAS.sleeveX0 + m * (ATLAS.sleeveX1 - ATLAS.sleeveX0)) / ATLAS.W;
    };
    const sleeves = [];
    for (const [arm, part, sideSign] of [[rig.armR, 2, -1], [rig.armL, 3, 1]]) {
      const dirSE = norm(sub(arm.e, arm.s));
      const start = add(arm.s, mul(dirSE, -0.11 * rig.sw));
      const dirEW = norm(sub(arm.w, arm.e));
      const end = add(arm.w, mul(dirEW, 0.02 * rig.sw));
      const sample = arcSampler([start, arm.e, end]);
      // sleeves slide down a raised forearm and bunch at the elbow
      const slide = 0.13 * smooth(0.0, 0.85, arm.fore) + 0.05 * smooth(0.2, 1.0, arm.elev);
      sleeves.push({ part, slide });
      for (const a of SLV_A) {
        const { p, tan } = sample(a);
        // normal is continuous along the arm (never flip per row: that would twist the tube)
        const nrm = mul([-tan[1], tan[0]], sideSign);
        const prof = a < 0.45 ? 0.245 + (0.165 - 0.245) * Math.sqrt(a / 0.45) : 0.165 + (0.12 - 0.165) * ((a - 0.45) / 0.55);
        const hw = rig.sw * (clamp(prof, 0.11, 0.25) + 0.55 * ease + 0.01);
        const s = a / (1 - slide);
        const ay = clamp((s - SLEEVE.sMin) / (SLEEVE.sMax - SLEEVE.sMin), 0, 1);
        for (const u of SLV_U) {
          const q = add(p, mul(nrm, (u - 0.5) * 2 * hw));
          put(q, sx(u), ay, u, (a - SLEEVE.sMin) / (SLEEVE.sMax - SLEEVE.sMin), part, 0.55 * smooth(0.25, 1.0, a));
        }
      }
    }
    this.sleeves = sleeves;

    // ---- springs: loose fabric trails its target and settles
    let dt = this.lastT ? timeSec - this.lastT : 1 / 30;
    this.lastT = timeSec;
    dt = clamp(dt, 1 / 120, 1 / 15);
    const k = 380, c = 2 * 0.42 * Math.sqrt(k);
    const snap = 0.22 * rig.sw;
    for (let i = 0; i < this.n; i++) {
      const tx = this.target[i * 2], ty = this.target[i * 2 + 1];
      const f = this.flex[i];
      if (this.fresh || f <= 0) {
        this.pos[i * 2] = tx; this.pos[i * 2 + 1] = ty;
        this.vel[i * 2] = 0; this.vel[i * 2 + 1] = 0;
      } else {
        let x = this.pos[i * 2], y = this.pos[i * 2 + 1];
        let vx = this.vel[i * 2], vy = this.vel[i * 2 + 1];
        // sub-step for stability
        const steps = 2, h = dt / steps;
        for (let s = 0; s < steps; s++) {
          const ax = k * (tx - x) - c * vx;
          const ay = k * (ty - y) - c * vy + 140 * f; // a touch of gravity on loose parts
          vx += ax * h; vy += ay * h;
          x += vx * h; y += vy * h;
        }
        if (Math.hypot(x - tx, y - ty) > snap) { x = tx; y = ty; vx = vy = 0; }
        this.pos[i * 2] = x; this.pos[i * 2 + 1] = y;
        this.vel[i * 2] = vx; this.vel[i * 2 + 1] = vy;
      }
      const o = i * FLOATS_PER_VERT;
      // blend: rigid near the shoulders, fully simulated at hem / cuffs
      d[o] = tx + (this.pos[i * 2] - tx) * f;
      d[o + 1] = ty + (this.pos[i * 2 + 1] - ty) * f;
    }
    this.fresh = false;
    return d;
  }
}

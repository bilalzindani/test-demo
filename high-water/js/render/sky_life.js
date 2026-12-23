// What moves in the air: gulls and crows on the wing, and dust and seeds that light up where the sun gets in.
import * as THREE from '../../vendor/three.module.min.js';
import { COMMON, PROBE, GROUND, SHADOW, CLOUDS, ENV, AIR } from './glsl.js';
import { SKY_GLSL } from '../core/sky.js';
import { still } from './world.js';
import { woodland } from '../map/island.js';
import { Rng } from '../core/rng.js';

const BVERT = /* glsl */`
in vec4 iP, iQ; out vec3 vW, vN; out vec4 vK; uniform vec3 uEye;
void main() { // iP: place, heading   iQ: wing beat phase, how hard it beats (0 glides), bank, kind (0 gull, 1 crow)
  vec3 p = position; float s = abs(p.x), sg = sign(p.x), a = iQ.y, w1 = mix(0.16, 0.10 + 0.62 * sin(iQ.x), a), w2 = mix(-0.30, -0.18 + 0.75 * sin(iQ.x - 0.95), a), in_ = min(s, 0.34), out_ = max(s - 0.34, 0.0); float ry = 0.0;
  if (s > 0.06) { p.x = sg * (cos(w1) * in_ + cos(w1 + w2) * out_); p.y += sin(w1) * in_ + sin(w1 + w2) * out_; ry = s > 0.34 ? w1 + w2 : w1; } else p.y -= 0.03 * a * sin(iQ.x);
  vec3 n = normal; if (s > 0.06) { float c = cos(ry * sg), e = sin(ry * sg); n = vec3(n.x * c - n.y * e, n.x * e + n.y * c, n.z); } float cb = cos(iQ.z), sb = sin(iQ.z); p.xy = mat2(cb, sb, -sb, cb) * p.xy; n.xy = mat2(cb, sb, -sb, cb) * n.xy; float c = cos(iP.w), e = sin(iP.w); mat3 H = mat3(c, 0.0, e, 0.0, 1.0, 0.0, -e, 0.0, c); float k = iQ.w > 0.5 ? 0.86 : 1.30;
  vW = iP.xyz + H * p * k; vN = H * n; vK = vec4(position, iQ.w); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
const BFRAG = /* glsl */`
precision highp float; precision highp sampler3D; layout(location = 0) out vec4 outColor; in vec3 vW, vN; in vec4 vK; uniform float uAmb; uniform vec3 uEye; uniform sampler2D tNoise;
${SKY_GLSL}
${COMMON}
${GROUND}
${PROBE}
${SHADOW}
${CLOUDS}
${ENV}
${AIR}
void main() { vec3 n = normalize(vN); bool under = !gl_FrontFacing; if (under) n = -n; float s = abs(vK.x); vec3 c = vec3(0.66, 0.66, 0.64); if (s > 0.07 && !under) c = vec3(0.30, 0.32, 0.34); c = mix(c, vec3(0.02), smoothstep(0.52, 0.60, s)); if (vK.z < -0.23 && s < 0.03) c = vec3(0.55, 0.36, 0.05); if (vK.w > 0.5) c = vec3(0.016, 0.016, 0.019);
  vec3 A, D; probeFetch(vW, A, D); vec3 E = stormGrade(probeE(A, D, n)) * uAmb, sun = sunE() * cloudSun(vW) * shadowStatic(vW); float nl = dot(n, uSunDir); vec3 col = c * (E + sun * (max(nl, 0.0) + (s > 0.07 && vK.w < 0.5 ? 0.45 * max(-nl, 0.0) : 0.0)));
  vec3 d = vW - uEye; float L = length(d); d /= L; float ft = fogT(uEye, d, L); outColor = vec4(col * ft + fogCol(d) * (1.0 - ft), -L); }`; // minus: nothing of the last frame is kept here
function bird() { // body, tail and two wings; x across, -z forward, one metre and a bit from tip to tip
  const P = [], I = [], v = (x, y, z) => P.push(x, y, z) / 3 - 1, ring = [[-0.27, 0.004, 0.006], [-0.22, 0.022, 0.024], [-0.13, 0.044, 0.046], [0.0, 0.052, 0.050], [0.12, 0.034, 0.030], [0.20, 0.022, 0.010]], n = 7; ring.forEach(([z, rx, ry]) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832; v(Math.cos(a) * rx, Math.sin(a) * ry, z); } }); for (let r = 0; r < ring.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
  { const a = v(-0.02, 0, 0.17), b = v(0.02, 0, 0.17), c = v(-0.075, 0, 0.33), d = v(0.075, 0, 0.33); I.push(a, c, b, b, c, d); } for (const s of [-1, 1]) { const sp = [[0.03, -0.075, 0.075], [0.18, -0.115, 0.070], [0.34, -0.135, 0.045], [0.46, -0.085, 0.040], [0.57, -0.015, 0.045], [0.64, 0.055, 0.062]], q = sp.map(([x, a, b]) => [v(s * x, 0.02, a), v(s * x, 0.02, b)]); for (let i = 0; i < sp.length - 1; i++) { const [a, b] = q[i], [c, d] = q[i + 1]; if (s > 0) I.push(a, b, c, c, b, d); else I.push(a, c, b, c, d, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const NG = 16, NC = 6;
export class Birds {
  constructor(view, space) {
    this.v = view; this.sp = space; const g0 = bird(), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', g0.attributes.position); g.setAttribute('normal', g0.attributes.normal); g.setIndex(g0.index); this.P = new THREE.InstancedBufferAttribute(new Float32Array((NG + NC) * 4), 4); this.Q = new THREE.InstancedBufferAttribute(new Float32Array((NG + NC) * 4), 4); g.setAttribute('iP', this.P); g.setAttribute('iQ', this.Q); g.instanceCount = NG + NC; const U = view.U;
    this.m = still(new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BVERT, fragmentShader: BFRAG, side: THREE.DoubleSide, uniforms: { ...U } }))); view.sc.fwd.add(this.m); const r = new Rng(77); this.b = []; this.t = 0;
    for (let i = 0; i < NG + NC; i++) this.b.push({ k: i < NG ? 0 : 1, x: 0, y: 40, z: 0, cx: 0, cz: 0, R: r.f(9, 34), w: r.f(0.10, 0.20) * (r.next() < 0.5 ? -1 : 1), a: r.f(0, 6.28), h: r.f(13, 34), hh: 20, ph: r.f(0, 6), beat: 0, go: r.f(0, 9), yaw: 0, bank: 0, far: 1 }); this.r = r;
  }
  // somewhere new to turn above: gulls keep to the shore, crows to the trees
  roost(b, e) { const r = this.r; for (let i = 0; i < 14; i++) { const a = r.f(0, 6.283), d = r.f(25, 130), x = Math.max(-330, Math.min(330, e.x + Math.cos(a) * d)), z = Math.max(-330, Math.min(330, e.z + Math.sin(a) * d)), y = this.sp.ground(x, z); if (i > 11 || (b.k ? woodland(x, z) > 0.4 : y < 3.5)) { b.cx = x; b.cz = z; b.hh = Math.max(0, y); return; } } }
  update(dt, eye, storm) {
    this.t += dt; const P = this.P.array, Q = this.Q.array; this.b.forEach((b, i) => {
      if ((b.go -= dt) < 0 || Math.hypot(b.x - eye.x, b.z - eye.z) > 260) { b.go = this.r.f(14, 45); this.roost(b, eye); if (b.far) { b.far = 0; b.x = b.cx; b.z = b.cz; b.y = b.hh + b.h; } }
      b.a += b.w * dt; const tx = b.cx + Math.cos(b.a) * b.R, tz = b.cz + Math.sin(b.a) * b.R, ty = b.hh + b.h * (b.k ? 0.62 : 1) + Math.sin(this.t * 0.23 + b.ph) * 3, dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz) || 1, want = Math.atan2(dx, -dz); let q = want - b.yaw; q -= Math.round(q / 6.2832) * 6.2832; const turn = Math.max(-0.9, Math.min(0.9, q * 1.6)); b.yaw += turn * dt; b.bank += (-turn * 0.75 - b.bank) * Math.min(1, dt * 2.5);
      const v = b.k ? 8.5 : 7.5 + Math.min(4, d * 0.03); b.x += Math.sin(b.yaw) * v * dt; b.z -= Math.cos(b.yaw) * v * dt; const up = Math.max(-1.6, Math.min(1.8, (ty - b.y) * 0.4)); b.y += up * dt; const flap = b.k ? 1 : Math.max(0, Math.min(1, 0.5 + up * 0.9 + 1.4 * Math.sin(this.t * 0.37 + b.ph * 3) - 0.35)); b.beat += (flap - b.beat) * Math.min(1, dt * 3); b.ph += dt * (b.k ? 21 : 14) * (0.35 + 0.65 * b.beat);
      P.set([b.x, b.y, b.z, b.yaw], 4 * i); Q.set([b.ph, b.beat, b.bank, b.k], 4 * i); }); this.P.needsUpdate = this.Q.needsUpdate = true; this.m.visible = storm < 0.75;
  }
  near(kind, eye, far) { let best = null, n = 0; for (const b of this.b) { if (b.k !== kind || b.far) continue; const d = Math.hypot(b.x - eye[0], b.y - eye[1], b.z - eye[2]); if (d < far && this.r.next() < 1 / ++n) best = b; } return best && [best.x, best.y, best.z]; }
}

const MVERT = /* glsl */`
in vec4 iS; out vec2 vUv; out vec3 vL; uniform vec3 uEye; uniform vec4 uWind; uniform float uTime, uMote; uniform sampler2D tNoise; uniform vec2 uRes;
${SKY_GLSL}
${COMMON}
${SHADOW}
${CLOUDS}
void main() { vec3 B = vec3(13.0, 6.0, 13.0); vec3 o = iS.xyz * B + vec3(uWind.x, 0.0, uWind.y) * uTime * (0.15 + 0.35 * iS.w) + vec3(sin(uTime * 0.31 + iS.w * 50.0), sin(uTime * 0.23 + iS.x * 40.0) * 0.6 - uTime * 0.02, cos(uTime * 0.27 + iS.z * 45.0)) * 0.35; vec3 p = uEye + (fract((o - uEye) / B + 0.5) - 0.5) * B; vec4 v = viewMatrix * vec4(p, 1.0); float z = -v.z; vUv = position.xy; vL = vec3(0.0); gl_Position = vec4(0.0, 0.0, 2.0, 1.0); if (z < 0.35) return;
  float sh = shadowSoft(p, vec3(0.0, 1.0, 0.0), uSunDir, 0.5); if (sh < 0.02) return; float mu = dot(normalize(p - uEye), uSunDir), big = iS.w > 0.965 ? 2.6 : 1.0, s = 0.0016 * (0.7 + iS.w) * big, px = 1.1 / (uRes.y * projectionMatrix[1][1] * 0.5) * z, k = min(1.0, s * s / (px * px)); s = max(s, px);
  vL = sunE() * cloudSun(p) * sh * k * (0.10 + 1.5 * pow(max(mu, 0.0), 5.0)) * smoothstep(0.35, 0.9, z) * (1.0 - smoothstep(4.0, 6.2, length(p - uEye))) * uMote * (0.55 + 0.45 * sin(uTime * (1.0 + 3.0 * iS.y) + iS.x * 60.0)); v.xy += position.xy * s; gl_Position = projectionMatrix * v; }`;
const MFRAG = /* glsl */`precision highp float; layout(location = 0) out vec4 outColor; in vec2 vUv; in vec3 vL; void main() { float a = exp(-dot(vUv, vUv) * 2.2); outColor = vec4(vL * a, 0.0); }`;
export class Motes {
  constructor(view) { const n = 900, r = new Rng(5), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = new Float32Array(n * 4).map(() => r.next()); g.setAttribute('iS', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = n; this.u = { value: 1 };
    this.m = still(new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: MVERT, fragmentShader: MFRAG, uniforms: { ...view.U, ...view.pipe.fwdU, uMote: this.u }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }))); this.m.renderOrder = 6.5; view.sc.fwd.add(this.m); }
  update(storm, k = 1) { this.u.value = k * Math.max(0, 1 - storm * 1.6); this.m.visible = this.u.value > 0.02; }
}

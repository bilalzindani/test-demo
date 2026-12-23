// A single bullet, close enough to see the rifling on it, and the air it leaves shaking behind it
import * as THREE from '../../vendor/three.module.min.js';
import { Set_, rigid, P_, mat4 } from './things.js';
import { still } from './world.js';
import { Q } from '../core/rig.js';

// half outlines from tail to tip, millimetres: [along, radius]
const SHAPES = {
  rifle: [[-14.4, 0], [-14.4, 2.9], [-14.1, 3.15], [-10.2, 3.90], [-9.8, 3.91], [-1.9, 3.91], [-1.6, 3.74], [-0.7, 3.74], [-0.4, 3.91], [1.5, 3.88], [4, 3.66], [6.5, 3.22], [9, 2.55], [11.2, 1.75], [13, 0.95], [14.1, 0.42], [14.4, 0]],
  pistol: [[-7.4, 0], [-7.4, 4.1], [-7.0, 4.48], [-0.8, 4.51], [1, 4.40], [3, 4.0], [4.8, 3.3], [6.1, 2.4], [7.0, 1.3], [7.4, 0]],
  shot: [[-4.2, 0], [-3.9, 1.6], [-3, 2.95], [-1.6, 3.9], [0, 4.2], [1.6, 3.9], [3, 2.95], [3.9, 1.6], [4.2, 0]],
};
const SEG = 60;
function turn(shape, k) {
  const L = SHAPES[shape], pos = [], nrm = [], uv = [], col = [], idx = []; const n = L.length; for (let j = 0; j < n; j++) { const [y, r] = L[j], a = L[Math.max(0, j - 1)], b = L[Math.min(n - 1, j + 1)]; let ny = -(b[1] - a[1]), nr = b[0] - a[0]; const l = Math.hypot(ny, nr) || 1; ny /= l; nr /= l; if (j === 0) { ny = -1; nr = 0; } if (j === n - 1) { ny = 1; nr = 0; }
    for (let i = 0; i <= SEG; i++) { const t = i / SEG * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); pos.push(c * r * 0.001, y * 0.001, s * r * 0.001); nrm.push(c * nr, ny, s * nr); uv.push(i / SEG * 0.05, y * 0.002); const g = shape !== 'shot' && y > -11 && y < 2.2 && ((i + Math.round(y * 0.9) + 60) % 10) < 2 ? 0.36 : 1; const lead = shape === 'shot' || y < -14; col.push(...(lead ? [0.42, 0.43, 0.46] : [0.96 * g, 0.58 * g, 0.40 * g]), 0); } }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b = a + SEG + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } const N = pos.length / 3, g = new THREE.BufferGeometry(), A = (q, v, s) => g.setAttribute(q, new THREE.BufferAttribute(new Float32Array(v), s)); A('position', pos.map(v => v * k), 3); A('normal', nrm, 3); A('uv', uv, 2); A('uvl', new Float32Array(N * 2), 2); A('col4', col, 4); A('aux', new Float32Array(N), 1); g.setIndex(idx); return g;
}
const RV = /* glsl */`in vec4 iA, iB; out vec2 vQ; out float vS; void main() { vec3 n = iB.xyz, u = normalize(abs(n.y) > 0.9 ? cross(n, vec3(1.0, 0.0, 0.0)) : cross(n, vec3(0.0, 1.0, 0.0))), v = cross(n, u); vQ = position.xy; vS = iB.w; gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + (u * position.x + v * position.y) * iA.w, 1.0); }`;
const RF = /* glsl */`precision highp float; layout(location = 0) out vec4 outColor; in vec2 vQ; in float vS; uniform sampler2D tLit; uniform vec2 uRes; void main() { float d = length(vQ), x = (d - 0.74) / 0.20, e = exp(-x * x * 2.2); vec2 g = vec2(dFdx(d), dFdy(d)); float l = length(g); if (e < 0.03 || l < 1e-6 || d > 1.0) discard; g /= l; vec2 uv = gl_FragCoord.xy / uRes + g * x * e * vS * 0.115 * vec2(uRes.y / uRes.x, 1.0); vec3 c = min(textureLod(tLit, uv, 0.0).rgb, vec3(30.0)); float a = smoothstep(0.03, 0.35, e) * min(1.0, vS * 1.6); outColor = vec4(c * (1.0 + 0.9 * x * e * vS) * a, a); }`;
const NR = 38;

export class Slug {
  constructor(view) {
    this.sets = {}; for (const k in SHAPES) { const p = rigid(B => B.cylinder('steel', 0, 0, 0, 0.004, 0.02, 8, { ...P_, caps: 2 }), view, true, { SLUG: 1 }); p[0].g = turn(k, k === 'rifle' ? 1.15 : 1.25); this.sets[k] = new Set_([p[0]], 1, view.sc, false); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.A = new THREE.InstancedBufferAttribute(new Float32Array(NR * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(NR * 4), 4); g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.instanceCount = 0;
    this.m = still(new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: RV, fragmentShader: RF, uniforms: { ...view.pipe.fwdU }, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }))); this.m.renderOrder = 8; this.m.visible = false; this.sc = new THREE.Scene(); this.sc.add(this.m); this.pipe = view.pipe; this.t = 0;
  }
  // the shaken air is drawn last of all, over the picture as the lens sees it
  hide() { this.pipe.after = null; for (const k in this.sets) { this.sets[k].begin(); this.sets[k].end(); } this.m.visible = false; }
  // p: where, d: which way, run: how far it has come; the rings drift back from it at their own pace
  show(shape, p, d, run, dt) {
    this.t += dt; const S = this.sets[shape], yaw = Math.atan2(d[0], d[2]), pit = Math.acos(Math.max(-1, Math.min(1, d[1]))); for (const k in this.sets) this.sets[k].begin(); S.add(mat4(Q.mul(Q.ry(yaw), Q.mul(Q.rx(pit), Q.ry(this.t * 26))), p)); for (const k in this.sets) this.sets[k].end();
    let n = 0; const f = this.t * 2.6 % 1; for (let i = NR - 1; i >= 0; i--) { const q = i + f, s = 0.014 + q * 0.026 + q * q * 0.0022; if (s > run - 0.05) continue; const r = 0.005 + 0.060 * Math.pow(s, 0.62), k = Math.min(1, q * 0.9) * Math.pow(1 - q / NR, 1.3), o = 4 * n++; this.A.array.set([p[0] - d[0] * s, p[1] - d[1] * s, p[2] - d[2] * s, r], o); this.B.array.set([d[0], d[1], d[2], k * 0.85], o); } this.A.needsUpdate = this.B.needsUpdate = true; this.m.geometry.instanceCount = n; this.m.visible = n > 0; this.pipe.after = this.sc;
  }
}

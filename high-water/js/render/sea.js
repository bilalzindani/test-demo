// The sea: a mesh centred on the camera, moved by a handful of long waves and textured with short ones.
import * as THREE from '../../vendor/three.module.min.js';
import { COMMON, GROUND, SEA, PROBE, SHADOW, ENV, AIR, f, CLOUDS } from './glsl.js';
import { SKY_GLSL } from '../core/sky.js';
import { still } from './world.js';
import { BATHS } from '../map/places.js';
import { WAKE, wakeTarget } from './wake.js';

export const CAM = /* glsl */`
uniform mat4 uInvProj, uCamWorld, uView, uProj;
vec3 viewPos(vec2 uv, float d) { vec4 c = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return c.xyz / c.w; }
vec3 viewRay(vec2 uv) { vec4 c = uInvProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0); return c.xyz / -c.z; } // z = -1
vec3 worldZ(vec2 uv, float z) { return (uCamWorld * vec4(viewRay(uv) * z, 1.0)).xyz; }
`;
// march a view-space ray through the picture; returns uv + confidence
export const SSR = /* glsl */`
vec3 trace(vec3 P, vec3 R, float j, int NS, float LEN) {
  if (R.z > 0.35) return vec3(0.0); vec3 E = P + R * LEN; if (E.z > -0.1) E = P + R * ((-0.1 - P.z) / R.z);
  vec4 c0 = uProj * vec4(P, 1.0), c1 = uProj * vec4(E, 1.0); vec2 s0 = c0.xy / c0.w * 0.5 + 0.5, s1 = c1.xy / c1.w * 0.5 + 0.5; float k0 = 1.0 / c0.w, k1 = 1.0 / c1.w, q0 = P.z * k0, q1 = E.z * k1, prevT = 0.0;
  for (int i = 1; i <= NS; i++) { float t = (float(i) - j) / float(NS); t = t * t; vec2 s = mix(s0, s1, t); if (any(lessThan(s, vec2(0.0))) || any(greaterThan(s, vec2(1.0)))) return vec3(0.0);
    float rz = -mix(q0, q1, t) / mix(k0, k1, t), sz = textureLod(tLit, s, 0.0).a, thick = 0.2 + 0.05 * rz + 0.6 * abs(rz + mix(q0, q1, prevT) / mix(k0, k1, prevT));
    if (rz > sz && rz < sz + thick && sz < 3000.0) { float lo = prevT, hi = t; for (int k = 0; k < 4; k++) { float m = 0.5 * (lo + hi), rzm = -mix(q0, q1, m) / mix(k0, k1, m); if (rzm > textureLod(tLit, mix(s0, s1, m), 0.0).a) hi = m; else lo = m; } vec2 h = mix(s0, s1, hi), e = smoothstep(0.0, 0.07, h) * smoothstep(1.0, 0.93, h); return vec3(h, e.x * e.y * (1.0 - smoothstep(0.0, 0.35, R.z))); }
    prevT = t; }
  return vec3(0.0);
}
`;
// long waves: direction (relative to the wind), length, height, steepness
const W = [[0.0, 31, 0.34], [0.5, 19, 0.20], [-0.62, 13.5, 0.14], [0.95, 8.3, 0.075], [-1.1, 6.1, 0.05], [0.2, 4.2, 0.034]];
export const WAVES = /* glsl */`
uniform vec4 uWave; // wind x, z, strength, flat
const vec3 WV[6] = vec3[](${W.map(w => `vec3(${w.map(f).join(', ')})`).join(', ')});
vec2 rot2(vec2 d, float a) { float c = cos(a), s = sin(a); return vec2(c * d.x - s * d.y, s * d.x + c * d.y); }
// xyz offset, and slope in s
vec3 waves(vec2 xz, float amp, float cut, out vec2 s) { vec3 o = vec3(0.0); s = vec2(0.0); for (int i = 0; i < 6; i++) { float L = WV[i].y; float k = 6.2831853 / L; float a = WV[i].z * amp * smoothstep(cut * 1.6, cut * 4.0, L); if (a < 0.001) continue; vec2 d = rot2(uWave.xy, WV[i].x); float ph = dot(d, xz) * k - sqrt(9.81 * k) * uTime; float sn = sin(ph), cs = cos(ph); o.y += a * cs; o.xz -= d * a * 0.85 * sn; s += d * (-a * k * sn); } return o; }
`;
const VERT = /* glsl */`
uniform vec3 uEye; uniform float uTime; out vec3 vW; out vec2 vX; out float vAmp; out float vCrest;
${GROUND}
${SEA}
${WAVES}
void main() { vec2 xz = position.xz; float r = length(xz); if (uWave.w < 0.5) xz += uEye.xz; float y = uWave.w < 0.5 ? seaAt(xz) : position.y; float inside = 1.0 - smoothstep(300.0, 322.0, max(abs(xz.x), abs(xz.y))); float depth = mix(9.0, y - groundH(xz), inside); vAmp = uWave.w < 0.5 ? uWave.z * mix(0.10, 1.0, smoothstep(0.2, 7.0, depth)) : 0.0; vec2 s; vec3 o = vec3(0.0); if (vAmp > 0.0) o = waves(xz, vAmp, r * 0.022, s) * smoothstep(2200.0, 500.0, r); o.xz *= smoothstep(0.0, 3.0, depth); vX = xz; vCrest = o.y; vW = vec3(xz.x + o.x, y + o.y, xz.y + o.z); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
const FRAG = /* glsl */`
precision highp float; precision highp sampler3D; layout(location = 0) out vec4 outColor; in vec3 vW; in vec2 vX; in float vAmp; in float vCrest;
uniform sampler2D tLit, tWave, tNoise; uniform vec2 uRes; uniform float uFrame, uTime, uSSR, uAmb; uniform vec3 uEye;
${SKY_GLSL}
${COMMON}
${CAM}
${GROUND}
${SEA}
${PROBE}
${SHADOW}
${CLOUDS}
${ENV}
${AIR}
${SSR}
${WAVES}
${WAKE}
void main() {
  vec2 hull = vec2(0.0); vec3 wk = vec3(0.0); if (uWave.w < 0.5) { hull = hulls(vW); if (hull.x > 0.5) discard; wk = wakeAt(vX); }
  vec2 uv = gl_FragCoord.xy / uRes; vec3 vd = uEye - vW; float dist = length(vd); vec3 V = vd / dist; float z = -(uView * vec4(vW, 1.0)).z; vec4 behind = textureLod(tLit, uv, 0.0); float flat_ = uWave.w;
  vec2 s; waves(vX, vAmp, dist * 0.004, s); vec2 wd = uWave.xy; float str = flat_ > 0.5 ? 0.05 : 0.30 + 0.55 * uWave.z; mat2 M = mat2(wd.x, -wd.y, wd.y, wd.x);
  vec2 q = M * vX; vec2 a = texture(tWave, q * 0.071 - vec2(uTime * 0.045, 0.0)).rg * 2.0 - 1.0, b = texture(tWave, q * 0.23 + vec2(-uTime * 0.11, 0.31)).rg * 2.0 - 1.0, c = texture(tWave, q.yx * 0.9 + vec2(0.17, -uTime * 0.21)).rg * 2.0 - 1.0;
  float ff = 1.0 / (1.0 + dist * 0.006); vec2 dt = (a * 0.30 + b * 0.24 * ff + c * 0.16 * ff * ff) * str; dt = vec2(dot(dt, vec2(wd.x, -wd.y)), dot(dt, vec2(wd.y, wd.x))); vec2 g = s + dt * (1.0 - 0.5 * min(1.0, length(wk.gb) * 2.0)) + wk.gb; g *= mix(1.0, 0.45, smoothstep(150.0, 1500.0, dist)); vec3 N = normalize(vec3(-g.x, 1.0, -g.y)); if (dot(N, V) < 0.02) N = normalize(N + V * (0.05 - dot(N, V)));
  float NoV = max(dot(N, V), 0.02), F = 0.02 + 0.98 * pow(1.0 - NoV, 5.0) * mix(1.0, 0.72, smoothstep(40.0, 600.0, dist));
  // what is under it
  vec2 off = g * vec2(-0.30, 0.30) * vec2(uProj[0][0], uProj[1][1]) * min(1.0, 0.2 + (behind.a - z)) / max(z, 1.0); vec4 rf = textureLod(tLit, uv + off, 0.0); if (rf.a < z) rf = behind;
  float along = (rf.a - z) * dist / max(z, 0.05); vec3 bed = worldZ(uv + off, min(rf.a, 4000.0)); float depthV = max(0.0, vW.y - bed.y); if (rf.a > 3000.0) { depthV = 30.0; along = 60.0; } float edge = flat_ > 0.5 ? 0.0 : smoothstep(255.0, 312.0, max(abs(vX.x), abs(vX.y))); along = mix(along, 60.0, edge * smoothstep(0.6, 3.0, depthV)); /* the sea bed fades out before the map ends */ vec3 ext = flat_ > 0.5 ? vec3(1.09, 0.48, 0.60) : vec3(0.62, 0.27, 0.30); vec3 T = exp(-along * ext);
  vec3 A, D; float open = 1.0; vec3 E = vec3(0.383, 0.43, 0.497); if (flat_ > 0.5 || max(abs(vW.x), abs(vW.z)) < 318.0) { probeFetch(vW + vec3(0.0, 0.5, 0.0), A, D); E = probeE(A, D, vec3(0.0, 1.0, 0.0)); open = smoothstep(0.02, 0.35, luma(E)); E = mix(E, vec3(0.383, 0.43, 0.497), edge); open = mix(open, 1.0, edge); } E = stormGrade(E) * uAmb;
  float rnd = ign(gl_FragCoord.xy, uFrame), sh = shadowSoft(vW, vec3(0.0, 1.0, 0.0), uSunDir, rnd); vec3 sun = sunE() * cloudSun(vW);
  float thin = smoothstep(-0.1, 0.7, vCrest) * pow(max(dot(-V, uSunDir), 0.0), 3.0); vec3 scat = (flat_ > 0.5 ? vec3(0.034, 0.062, 0.040) : vec3(0.022, 0.060, 0.058)) * (E * 1.1 + sun * uSunDir.y * sh * 0.9) + vec3(0.03, 0.10, 0.075) * sun * thin * sh * 0.5;
  vec3 body = rf.rgb * T + scat * (1.0 - T);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.01; R = normalize(R); float rr = clamp(0.08 + dist * 0.0012, 0.0, 0.42); vec3 refl = mix(E * 0.9, envLook(R, rr), open);
  if (uSSR > 0.5) { vec3 Rv = (uView * vec4(R, 0.0)).xyz, Pv = (uView * vec4(vW, 1.0)).xyz; vec3 h = trace(Pv, Rv, rnd, 28, 40.0 + dist); if (h.z > 0.0) refl = mix(refl, min(textureLod(tLit, h.xy, 0.0).rgb, vec3(20.0)), h.z); }
  vec3 H = normalize(V + uSunDir); float NoH = max(dot(N, H), 0.0), al = 0.010 + 0.05 * smoothstep(5.0, 400.0, dist), a2 = al * al, dd = NoH * NoH * (a2 - 1.0) + 1.0, spec = min(a2 / (3.14159 * dd * dd), 300.0) * (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * 0.25 / max(NoV * 0.9 + 0.1, 0.05) * max(dot(N, uSunDir) * 4.0, 0.0);
  vec3 col = mix(body, refl, F) + sun * min(spec * sh, 24.0);
  // foam: the wash on the shore, broken crests out at sea
  if (flat_ < 0.5) {
    vec4 n1 = texture(tNoise, vX * 0.06), n2 = texture(tNoise, vX * 0.33 + n1.ra * 0.1); float web = texture(tWave, vX * 0.12 + g * 0.05 + n1.rg * 0.12).a, web2 = texture(tWave, vX * 0.37 - n1.gr * 0.1 + vec2(uTime * 0.01)).a; float d0 = depthV;
    float run = 0.5 + 0.5 * sin(uTime * 0.55 + n1.r * 9.0 + dot(vX, vec2(0.05, 0.07))); float shore = smoothstep(0.16 + 0.75 * run, 0.0, d0) * (0.35 + 0.65 * n2.g) + smoothstep(1.6, 0.2, d0) * 0.55 * smoothstep(0.35, 0.8, web * 0.7 + web2 * 0.5);
    float cap = smoothstep(0.34, 0.80, vCrest / max(vAmp, 0.15) * 0.75 + (n1.g - 0.5) * 1.1 + (n2.r - 0.5) * 0.5) * smoothstep(0.35, 0.95, uWave.z) * (0.35 + 0.65 * max(web, web2)) * smoothstep(700.0, 60.0, dist); float trail = smoothstep(0.55, 0.8, n1.g) * smoothstep(0.5, 0.95, web2 * 0.55 + web * 0.55) * 0.35 * uWave.z * smoothstep(250.0, 20.0, dist);
    float churn = max(wk.r * (0.55 + 0.75 * max(web, web2)), hull.y * (0.45 + 0.75 * n2.g)), fo = clamp(shore + cap + trail + churn, 0.0, 1.0); fo *= 0.55 + 0.45 * smoothstep(0.2, 0.7, n2.a + web2 * 0.4); vec3 fc = vec3(0.62, 0.65, 0.64) * (E + sun * sh * max(dot(N, uSunDir), 0.0) * 0.8); col = mix(col, fc, fo * 0.9); col = mix(col, behind.rgb, smoothstep(0.03, 0.0, depthV) * step(behind.a - z, 0.6));
  } else { float n = texture(tNoise, vX * 0.11 + g * 0.2).r * 0.6 + texture(tNoise, vX * 0.7 + g * 0.4).g * 0.4, film = smoothstep(0.54, 0.74, n) * (0.65 + 0.35 * texture(tNoise, vX * 4.0).a); col = mix(col, mix(vec3(0.17, 0.15, 0.09), vec3(0.10, 0.12, 0.05), n) * (E + sun * uSunDir.y * sh), clamp(film * 0.5, 0.0, 0.8)); col = mix(col, behind.rgb, smoothstep(0.015, 0.0, depthV) * step(behind.a - z, 0.4)); }
  float ft = fogT(uEye, -V, dist); col = col * ft + fogCol(-V) * (1.0 - ft); outColor = vec4(col, z);
}`;
export class Sea {
  constructor(shared, camU, scene, extra) {
    this.wk = wakeTarget(); const RINGS = 128, SEG = 176, P = [], I = []; for (let r = 0; r <= RINGS; r++) { const R = r === 0 ? 0 : 0.35 * (Math.exp(r / RINGS * 9.35) - 1) + r * 0.09; for (let s = 0; s < SEG; s++) { const a = (s + (r & 1) * 0.5) / SEG * 2 * Math.PI; P.push(Math.cos(a) * R, 0, Math.sin(a) * R); } }
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) { const a = r * SEG + s, b = r * SEG + (s + 1) % SEG, c = a + SEG, d = b + SEG; if (r & 1) I.push(a, d, c, a, b, d); else I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); this.wave = { value: new THREE.Vector4(1, 0, 0.4, 0) };
    const mk = (geo, w) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { ...shared, ...camU, ...extra, uWave: w, tWake: { value: this.wk.rt.texture }, uWk: this.wk.wk, uBoatI: this.wk.I, uBoatV: this.wk.V, uBoatN: this.wk.n } }), q = still(new THREE.Mesh(geo, m)); scene.add(q); return q; }; this.mesh = mk(g, this.wave);
    const y = 13 - 1.16, bx = BATHS.x, bz = BATHS.z, pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([bx - 3.2, y, bz - 4.5, bx + 21, y, bz - 4.5, bx - 3.2, y, bz + 7, bx + 21, y, bz + 7]), 3)); pg.setIndex([0, 2, 1, 1, 2, 3]); this.pool = mk(pg, { value: new THREE.Vector4(1, 0, 0, 1) }); this.pool.renderOrder = 1;
  }
}

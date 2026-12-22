// Frame pipeline
//   flashlight shadow -> G-buffer (direct | indirect | normal+rough | F0) -> GTAO -> lit
//   -> reflections (screen-space + captured probes) -> water (mirror pass, ripples, refraction)
//   -> volumetric light -> particles -> TAA -> bloom + auto exposure -> AgX
// From "lit" on, alpha carries the linear view distance so later passes know where water is.
import * as THREE from '../../vendor/three.module.min.js';
import { COMMON_GLSL, PROBE_GLSL, SHADOW_GLSL, WATER_GLSL } from './shaders.js';
import { WORLD } from './world.js';
import { SKY_GLSL } from '../core/sky.js';
import { POOL, WATER_Y, HALL, NROOMS, VEST } from '../scene/layout.js';

const FS_VERT = /* glsl */`out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const CAM_GLSL = /* glsl */`
uniform mat4 uInvProj, uCamWorld, uView, uProj;
vec3 viewPos(vec2 uv, float d) { vec4 c = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return c.xyz / c.w; }
vec3 viewRay(vec2 uv) { vec4 c = uInvProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0); return c.xyz / -c.z; } // z = -1
vec3 worldZ(vec2 uv, float z) { return (uCamWorld * vec4(viewRay(uv) * z, 1.0)).xyz; }
`;
const HEAD = /* glsl */`precision highp float; precision highp sampler3D; layout(location = 0) out vec4 outColor; in vec2 vUv;
${COMMON_GLSL}
${CAM_GLSL}
`;
const FAR_Z = 5000;
function pass(frag, uniforms, opts = {}) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false, ...opts });
}
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }, o));

// ------------------------------------------------------------------ captured reflections
const NP = 14, PT = 128, PR = 5; // probes, tile size, roughness rows
const ENV_GLSL = /* glsl */`
uniform sampler2D tEnv; uniform vec4 uPPos[${NP}], uPMin[${NP}], uPMax[${NP}];
vec2 envTile(vec3 d, float probe, float row) {
  vec2 o = encodeN(d) * 0.5 + 0.5; o = (o * ${PT - 4}.0 + 2.0) / ${PT}.0;
  return (vec2(probe, row) + o) / vec2(${NP}.0, ${PR}.0);
}
vec3 envOne(int i, vec3 p, vec3 r, float rough) {
  vec3 inv = 1.0 / (r + sign(r) * 1e-5 + 1e-7); vec3 a = (uPMin[i].xyz - p) * inv, b = (uPMax[i].xyz - p) * inv; vec3 m = max(a, b);
  float t = max(min(m.x, min(m.y, m.z)), 0.0); vec3 d = uPPos[i].w > 0.5 ? normalize(p + r * t - uPPos[i].xyz) : r;
  float lr = clamp(rough, 0.0, 1.0) * ${PR - 1}.0; float r0 = floor(lr), r1 = min(r0 + 1.0, ${PR - 1}.0);
  return mix(textureLod(tEnv, envTile(d, float(i), r0), 0.0).rgb, textureLod(tEnv, envTile(d, float(i), r1), 0.0).rgb, lr - r0);
}
vec4 envSample(vec3 p, vec3 r, float rough) { // rgb, a: weight found
  vec3 acc = vec3(0.0); float w = 0.0;
  for (int i = 0; i < ${NP}; i++) {
    vec3 d = min(p - uPMin[i].xyz, uPMax[i].xyz - p); float m = min(d.x, min(d.y, d.z)); if (m < -0.35) continue;
    float k = clamp((m + 0.35) / 1.6, 0.02, 1.0) * uPMin[i].w; if (k * (1.0 - min(w, 1.0)) < 0.01) continue;
    acc += envOne(i, p, r, rough) * k; w += k; if (w > 1.5) break;
  }
  return w > 0.0 ? vec4(acc / w, 1.0) : vec4(0.0);
}
`;
const ENV_BRDF = /* glsl */`
vec3 envBRDF(vec3 f0, float r, float NoV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022); const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 rr = r * c0 + c1; float a004 = min(rr.x * rr.x, exp2(-9.28 * NoV)) * rr.x + rr.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + rr.zw; return f0 * AB.x + AB.y;
}
`;

// ------------------------------------------------------------------ shaders
const GTAO = /* glsl */`
uniform sampler2D tDepth, tNormal; uniform float uRadius, uFrame; uniform vec2 uRes;
void main() {
  float d = texture(tDepth, vUv).r;
  if (d >= 1.0) { outColor = vec4(1.0, ${FAR_Z}.0, 0.0, 1.0); return; }
  vec3 P = viewPos(vUv, d); vec3 V = normalize(-P);
  vec3 N = normalize((uView * vec4(decodeN(texture(tNormal, vUv).xy), 0.0)).xyz);
  P += N * 0.004 * -P.z;
  float pr = clamp(uRadius * uProj[1][1] * 0.5 * uRes.y / -P.z, 6.0, 110.0);
  float r1 = ign(gl_FragCoord.xy, uFrame), r2 = hash12(gl_FragCoord.xy + uFrame * 1.7);
  float vis = 0.0; const int SL = 2; const int ST = 5;
  for (int s = 0; s < SL; s++) {
    float phi = (float(s) + r1) * 3.14159265 / float(SL); vec2 dir = vec2(cos(phi), sin(phi));
    vec3 dv = vec3(dir, 0.0); vec3 ortho = dv - dot(dv, V) * V; vec3 axis = normalize(cross(ortho, V));
    vec3 pn = N - axis * dot(N, axis); float pl = length(pn) + 1e-5; float cn = clamp(dot(pn, V) / pl, -1.0, 1.0);
    float n = sign(dot(ortho, pn)) * acos(cn); float hz[2];
    for (int q = 0; q < 2; q++) {
      float sg = q == 0 ? -1.0 : 1.0; float lowH = cos(n + sg * 1.5707963); float ch = lowH;
      for (int k = 0; k < ST; k++) {
        float t = (float(k) + r2) / float(ST); t = t * t + 1.3 / pr;
        vec2 uv = vUv + sg * dir * t * pr / uRes; vec3 S = viewPos(uv, texture(tDepth, uv).r) - P; float l2 = dot(S, S); float l = sqrt(l2);
        float fall = clamp(1.6 - l / uRadius * 1.6, 0.0, 1.0); ch = max(ch, mix(lowH, dot(S / l, V), fall));
      }
      hz[q] = sg * acos(clamp(ch, -1.0, 1.0));
    }
    float h0 = n + clamp(hz[0] - n, -1.5707963, 1.5707963), h1 = n + clamp(hz[1] - n, -1.5707963, 1.5707963);
    vis += pl * 0.25 * ((cn + 2.0 * h0 * sin(n) - cos(2.0 * h0 - n)) + (cn + 2.0 * h1 * sin(n) - cos(2.0 * h1 - n)));
  }
  outColor = vec4(clamp(vis / float(SL), 0.03, 1.0), -P.z, 0.0, 1.0);
}`;
const AOBLUR = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel;
void main() {
  vec4 c = texture(tSrc, vUv); float s = c.r * 1.5, w = 1.5;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { if (x == 0 && y == 0) continue; vec4 a = texture(tSrc, vUv + vec2(x, y) * uTexel); float k = exp(-abs(a.g - c.g) / (0.03 + c.g * 0.02)) * (1.0 - 0.12 * float(x * x + y * y)) + 1e-5; k = max(k, 1e-5); s += a.r * k; w += k; }
  outColor = vec4(s / w, c.g, 0.0, 1.0);
}`;

const LIT = /* glsl */`
uniform sampler2D tDirect, tIndirect, tDepth, tAO; uniform vec2 uHalfTexel; uniform float uAOOn;
${SKY_GLSL}
void main() {
  float d = texture(tDepth, vUv).r;
  if (d >= 1.0) {
    vec3 dir = normalize((uCamWorld * vec4(viewRay(vUv), 0.0)).xyz);
    vec3 col = skyRadiance(dir); float mu = dot(dir, uSunDir);
    col += uSunColor * (smoothstep(0.99996, 0.999985, mu) * 700.0 + pow(max(mu, 0.0), 1200.0) * 4.0);
    vec4 G = texture(tDirect, vUv); // glass in front of the sky
    outColor = vec4(col * (1.0 - G.a) + G.rgb, ${FAR_Z}.0); return;
  }
  float z = -viewPos(vUv, d).z; float ws = 0.0, ao = 0.0;
  for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) { vec4 a = texture(tAO, vUv + (vec2(x, y) - 0.5) * uHalfTexel); float w = exp(-abs(a.g - z) / (0.03 + z * 0.02)) + 1e-4; ao += a.r * w; ws += w; }
  ao = mix(1.0, ao / ws, uAOOn);
  vec3 I = texture(tIndirect, vUv).rgb; vec3 D = texture(tDirect, vUv).rgb;
  ao = pow(ao, 1.35);
  outColor = vec4(D * mix(1.0, ao, 0.12) + I * ao, z);
}`;

const SSR_FN = /* glsl */`
// march a view-space ray through the depth buffer; returns uv + confidence
vec3 trace(vec3 P, vec3 R, float j, int NS) {
  if (R.z > 0.35) return vec3(0.0);
  vec3 E = P + R * 28.0; if (E.z > -0.05) E = P + R * ((-0.05 - P.z) / R.z);
  vec4 c0 = uProj * vec4(P, 1.0), c1 = uProj * vec4(E, 1.0); vec2 s0 = c0.xy / c0.w * 0.5 + 0.5, s1 = c1.xy / c1.w * 0.5 + 0.5;
  float k0 = 1.0 / c0.w, k1 = 1.0 / c1.w, q0 = P.z * k0, q1 = E.z * k1; float prevT = 0.0;
  for (int i = 1; i <= NS; i++) {
    float t = (float(i) - j) / float(NS); t = t * t; vec2 s = mix(s0, s1, t);
    if (any(lessThan(s, vec2(0.0))) || any(greaterThan(s, vec2(1.0)))) return vec3(0.0);
    float rz = -mix(q0, q1, t) / mix(k0, k1, t); float sz = texture(tLit, s).a; float thick = 0.12 + 0.035 * rz + 0.5 * abs(rz + mix(q0, q1, prevT) / mix(k0, k1, prevT));
    if (rz > sz && rz < sz + thick && sz < 900.0) {
      float lo = prevT, hi = t;
      for (int k = 0; k < 5; k++) { float m = 0.5 * (lo + hi); float rzm = -mix(q0, q1, m) / mix(k0, k1, m); if (rzm > texture(tLit, mix(s0, s1, m)).a) hi = m; else lo = m; }
      vec2 h = mix(s0, s1, hi); vec2 e = smoothstep(0.0, 0.07, h) * smoothstep(1.0, 0.93, h);
      return vec3(h, e.x * e.y * (1.0 - smoothstep(0.7, 1.0, t)) * (1.0 - smoothstep(0.0, 0.35, R.z)));
    }
    prevT = t;
  }
  return vec3(0.0);
}
`;
const REFLECT = /* glsl */`
uniform sampler2D tLit, tDepth, tNormal, tSpec, tAO; uniform vec2 uRes; uniform float uFrame, uOn;
${PROBE_GLSL}
${ENV_GLSL}
${ENV_BRDF}
${SSR_FN}
void main() {
  vec4 base = texture(tLit, vUv); float d = texture(tDepth, vUv).r;
  if (d >= 1.0) { outColor = base; return; }
  vec4 nb = texture(tNormal, vUv); vec3 f0 = texture(tSpec, vUv).rgb; float rough = nb.z;
  vec3 P = viewPos(vUv, d); vec3 Nw = decodeN(nb.xy); vec3 N = normalize((uView * vec4(Nw, 0.0)).xyz); vec3 V = normalize(-P);
  float NoV = max(dot(N, V), 1e-3);
  vec3 F = envBRDF(f0, rough, NoV); vec3 W = worldZ(vUv, -P.z);
  vec3 R = reflect(-V, N); vec3 Rw = normalize((uCamWorld * vec4(R, 0.0)).xyz);
  vec3 A, D; probeFetch(W + Nw * 0.25, A, D);
  vec4 env = envSample(W + Nw * 0.02, normalize(mix(Rw, Nw, rough * rough * 0.6)), rough);
  vec3 lob = probeE(A, D, Rw); vec3 col = lob;
  if (env.a > 0.0) { // keep the capture honest: scale it to the light that reaches this very spot
    float le = luma(env.rgb) + 1e-3; float target = luma(lob); col = env.rgb * clamp(mix(1.0, target / le, 0.25 + 0.6 * rough), 0.15, 2.0);
  }
  float ao = texture(tAO, vUv).r; float so = clamp(pow(NoV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
  float horizon = clamp(1.0 + 1.4 * dot(R, N), 0.0, 1.0);
  if (uOn > 0.5 && rough < 0.5 && luma(F) > 0.012) {
    float r1 = ign(gl_FragCoord.xy, uFrame), r2 = hash12(gl_FragCoord.xy + uFrame * 3.1); float al = rough * rough;
    vec3 T = normalize(cross(N, abs(N.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))), B = cross(N, T);
    float ct = sqrt((1.0 - r1 * 0.85) / (1.0 + (al * al - 1.0) * r1 * 0.85)), st = sqrt(max(0.0, 1.0 - ct * ct)); vec3 H = normalize(T * cos(6.2831853 * r2) * st + B * sin(6.2831853 * r2) * st + N * ct);
    vec3 Rj = reflect(-V, H); if (dot(Rj, N) > 0.0) { vec3 h = trace(P + N * 0.012 * (1.0 + 0.1 * -P.z), Rj, r2, 36); if (h.z > 0.0) { vec3 hc = min(texture(tLit, h.xy).rgb, vec3(30.0)); float c = h.z * smoothstep(0.5, 0.34, rough); col = mix(col, hc, c); so = mix(so, 1.0, c * 0.7); } }
  }
  outColor = vec4(base.rgb + col * F * so * horizon, base.a);
}`;

// ---- water: height-field ripples, then a refracting and reflecting surface
const PW = POOL.x1 - POOL.x0, PD = POOL.z1 - POOL.z0, SIMW = 512, SIMH = Math.round(512 * PD / PW), CELL = PW / SIMW;
const RIPPLE = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform vec4 uDrop[8];
void main() {
  vec2 c = texture(tSrc, vUv).rg; float n = texture(tSrc, vUv + vec2(uTexel.x, 0.0)).r + texture(tSrc, vUv - vec2(uTexel.x, 0.0)).r + texture(tSrc, vUv + vec2(0.0, uTexel.y)).r + texture(tSrc, vUv - vec2(0.0, uTexel.y)).r;
  float v = c.g + (n * 0.25 - c.r) * 0.62; v *= 0.992; float h = (c.r + v) * 0.9992;
  vec2 p = vec2(${POOL.x0.toFixed(2)}, ${POOL.z0.toFixed(2)}) + vUv * vec2(${PW.toFixed(2)}, ${PD.toFixed(2)});
  for (int i = 0; i < 8; i++) if (uDrop[i].w != 0.0) { float r = length(p - uDrop[i].xy) / uDrop[i].z; h += uDrop[i].w * exp(-r * r * 3.0) * (1.0 - r * r * 1.2); }
  outColor = vec4(clamp(h, -0.2, 0.2), clamp(v, -0.2, 0.2), 0.0, 1.0);
}`;
const WATER_VERT = /* glsl */`out vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const WATER_FRAG = /* glsl */`
precision highp float; precision highp sampler3D; layout(location = 0) out vec4 outColor; in vec3 vW;
uniform sampler2D tLit, tMirror, tRipple, tNoise; uniform vec2 uRes; uniform float uMirrorOn, uFrame; uniform vec3 uCamPos;
${COMMON_GLSL}
${CAM_GLSL}
${SKY_GLSL}
${PROBE_GLSL}
${SHADOW_GLSL}
${WATER_GLSL}
${ENV_GLSL}
${SSR_FN}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes; vec3 vd = uCamPos - vW; float dist = length(vd); vec3 V = vd / dist;
  float z = -(uView * vec4(vW, 1.0)).z; vec4 behind = texture(tLit, uv);
  if (behind.a < z) discard;
  vec2 suv = (vW.xz - vec2(${POOL.x0.toFixed(2)}, ${POOL.z0.toFixed(2)})) / vec2(${PW.toFixed(2)}, ${PD.toFixed(2)}); vec2 st = 1.0 / vec2(${SIMW}.0, ${SIMH}.0);
  vec2 g = vec2(texture(tRipple, suv + vec2(st.x, 0.0)).r - texture(tRipple, suv - vec2(st.x, 0.0)).r, texture(tRipple, suv + vec2(0.0, st.y)).r - texture(tRipple, suv - vec2(0.0, st.y)).r) / ${(2 * CELL).toFixed(5)};
  vec2 b1 = texture(tNoise, vW.xz * 0.21 + vec2(uTime * 0.012, uTime * 0.007)).ra - 0.5, b2 = texture(tNoise, vW.zx * 0.53 - vec2(uTime * 0.017, 0.0)).ga - 0.5;
  float fadeN = 1.0 / (1.0 + dist * 0.05);
  g = g * 0.55 * fadeN + (b1 * 0.010 + b2 * 0.008);
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  float NoV = max(dot(N, V), 0.001); float F = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  // refraction
  vec2 off = g * vec2(-0.55, 0.55) * vec2(uProj[0][0], uProj[1][1]) * min(1.0, 0.35 + (behind.a - z)) / max(z, 0.6); vec4 rf = texture(tLit, uv + off); if (rf.a < z) rf = behind;
  float along = (rf.a - z) * dist / max(z, 0.05); // metres of water looked through
  vec3 bed = worldZ(uv + off, rf.a); float depthV = max(0.0, uWaterY - bed.y); along = min(along, depthV / max(V.y * 0.75 + 0.15, 0.1) );
  vec3 T = exp(-along * vec3(0.95, 0.42, 0.52) * 1.15);
  vec3 A, D; probeFetch(vW + vec3(0.0, 0.35, 0.0), A, D); vec3 E = probeE(A, D, vec3(0.0, 1.0, 0.0));
  float sh = shadowSoft(vW + vec3(0.0, 0.01, 0.0), vec3(0.0, 1.0, 0.0), uSunDir, ign(gl_FragCoord.xy, uFrame)); vec3 sun = uSunColor * uSunIntensity;
  vec3 scat = vec3(0.034, 0.062, 0.040) * (E + sun * uSunDir.y * sh * 0.9);
  vec3 body = rf.rgb * T + scat * (1.0 - T);
  // reflection: mirrored render, or probes and screen space on lighter settings
  vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 refl;
  if (uMirrorOn > 0.5) { vec2 ro = g * vec2(-0.32, 0.55) / (0.4 + 0.10 * dist); vec4 m = texture(tMirror, clamp(uv + ro, 0.001, 0.999)); refl = m.rgb + skyRadiance(R) * (1.0 - clamp(m.a, 0.0, 1.0)); }
  else { refl = envSample(vW + vec3(0.0, 0.05, 0.0), R, 0.02).rgb; vec3 P = (uView * vec4(vW, 1.0)).xyz, Rv = (uView * vec4(R, 0.0)).xyz; vec3 h = trace(P, Rv, ign(gl_FragCoord.xy, uFrame), 40); if (h.z > 0.0) refl = mix(refl, texture(tLit, h.xy).rgb, h.z); }
  vec3 H = normalize(V + uSunDir); float NoH = max(dot(N, H), 0.0); float a2 = 0.00012; float dd = NoH * NoH * (a2 - 1.0) + 1.0; float spec = min(a2 / (3.14159 * dd * dd), 900.0) * F * sh * 0.25 / max(NoV, 0.05);
  vec3 col = mix(body, refl, F) + sun * min(spec, 40.0);
  // dust, pollen and leaf scum that gathers in the still corners
  vec2 e = min(vW.xz - POOLR.xz, POOLR.yw - vW.xz); float n = texture(tNoise, vW.xz * 0.11 + g * 0.2).r * 0.6 + texture(tNoise, vW.xz * 0.7 + g * 0.4).g * 0.4;
  float shore = 1.0 - smoothstep(0.0, 0.12, depthV); float film = smoothstep(0.50, 0.72, n + 0.20 * exp(-min(e.x, e.y) * 1.3) + 0.22 * exp(-max(0.0, vW.x + 21.0) * 0.25)); film *= 0.65 + 0.35 * texture(tNoise, vW.xz * 4.0).a; float speck = step(0.80, texture(tNoise, vW.xz * 6.3 + 0.3).a * 0.75 + n * 0.45);
  vec3 fc = mix(vec3(0.17, 0.15, 0.09), vec3(0.10, 0.12, 0.05), n) * (E + sun * uSunDir.y * sh); float fa = clamp(film * 0.42 + speck * 0.25 * film, 0.0, 0.8) * (0.35 + 0.65 * NoV);
  col = mix(col, fc, fa);
  col = mix(col, behind.rgb, smoothstep(0.015, 0.0, depthV) * step(behind.a - z, 0.4));
  outColor = vec4(col, z);
}`;

const VOL = /* glsl */`
uniform sampler2D tLit, tNoise; uniform vec3 uSunDir, uSunColor; uniform float uSunIntensity, uDensity, uFrame, uTime, uOn; uniform vec2 uRes;
${PROBE_GLSL}
${SHADOW_GLSL}
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
void main() {
  float z = texture(tLit, vUv).a;
  if (uOn < 0.5) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec3 camP = uCamWorld[3].xyz; vec3 ray = worldZ(vUv, min(z, 90.0)) - camP; float L = length(ray); vec3 rd = ray / L; L = min(L, 62.0);
  const int NS = 30; float dt = L / float(NS); float jit = ign(gl_FragCoord.xy, uFrame);
  float c = dot(rd, uSunDir); float phase = mix(hg(c, 0.72), 0.0796, 0.35); vec3 sun = uSunColor * uSunIntensity * 3.14159;
  vec3 acc = vec3(0.0); float trans = 1.0;
  for (int i = 0; i < NS; i++) {
    vec3 p = camP + rd * ((float(i) + jit) * dt);
    vec4 n = texture(tNoise, p.xz * 0.05 + vec2(uTime * 0.005, 0.0) + p.y * 0.03);
    bool in_ = p.x < 26.6 && p.x > -26.6 && p.z > -11.6 && p.z < 20.0;
    float dens = uDensity * (in_ ? (0.45 + 1.3 * n.g * n.r + 0.25 * n.a) : 0.20) * (1.0 - smoothstep(9.0, 14.0, p.y) * 0.6);
    vec3 A, D; probeFetch(p, A, D);
    acc += trans * (sun * shadowHard(p) * phase + A * 0.16) * dens * dt; trans *= exp(-dens * dt);
  }
  outColor = vec4(acc, trans);
}`;
const FOG = /* glsl */`
uniform sampler2D tLit, tVol; uniform vec2 uHalfTexel;
void main() {
  vec4 c = texture(tLit, vUv); float z = c.a; vec4 v = vec4(0.0); float ws = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y) * uHalfTexel; float zz = texture(tLit, vUv + o).a; float w = exp(-abs(zz - z) / (0.1 + z * 0.06)) * (x == 0 && y == 0 ? 2.0 : 1.0) + 1e-4; v += texture(tVol, vUv + o) * w; ws += w; }
  v /= ws; outColor = vec4(c.rgb * v.a + v.rgb, z);
}`;

const TAA = /* glsl */`
uniform sampler2D tCur, tHist; uniform mat4 uPrevVP, uCurVP; uniform vec2 uTexel; uniform float uReset, uFeedback;
vec3 toYC(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 fromYC(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }
vec3 tm(vec3 c) { c = max(c, 0.0); return c / (1.0 + luma(c)); }
vec3 itm(vec3 c) { return c / max(1.0 - luma(c), 1e-3); }
vec3 histCR(vec2 uv) { // 5-tap Catmull-Rom keeps history crisp
  vec2 sp = uv / uTexel, tc = floor(sp - 0.5) + 0.5, f = sp - tc; vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, o12 = w2 / w12; vec2 t0 = (tc - 1.0) * uTexel, t3 = (tc + 2.0) * uTexel, t12 = (tc + o12) * uTexel;
  vec4 r = vec4(tm(texture(tHist, vec2(t12.x, t0.y)).rgb), 1.0) * (w12.x * w0.y) + vec4(tm(texture(tHist, vec2(t0.x, t12.y)).rgb), 1.0) * (w0.x * w12.y) + vec4(tm(texture(tHist, t12).rgb), 1.0) * (w12.x * w12.y)
    + vec4(tm(texture(tHist, vec2(t3.x, t12.y)).rgb), 1.0) * (w3.x * w12.y) + vec4(tm(texture(tHist, vec2(t12.x, t3.y)).rgb), 1.0) * (w12.x * w3.y);
  return max(r.rgb / r.a, 0.0);
}
void main() {
  vec4 c0 = texture(tCur, vUv); vec3 cur = tm(c0.rgb);
  if (uReset > 0.5) { outColor = vec4(itm(cur), 1.0); return; }
  float zmin = c0.a; vec2 duv = vUv; vec3 m1 = vec3(0.0), m2 = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y) * uTexel; vec4 s = texture(tCur, vUv + o); if (s.a < zmin) { zmin = s.a; duv = vUv + o; }
    vec3 c = toYC(tm(s.rgb)); m1 += c; m2 += c * c;
  }
  vec3 W = worldZ(duv, zmin); vec4 pc = uPrevVP * vec4(W, 1.0), cc = uCurVP * vec4(W, 1.0);
  vec2 vel = cc.xy / cc.w * 0.5 - pc.xy / pc.w * 0.5; vec2 puv = vUv - vel;
  vec3 mu = m1 / 9.0, sig = sqrt(max(m2 / 9.0 - mu * mu, 0.0)); float sp = length(vel / uTexel);
  float gm = mix(1.6, 1.0, clamp(sp * 0.2, 0.0, 1.0));
  vec3 h = toYC(histCR(puv)); vec3 lo = mu - sig * gm, hi = mu + sig * gm; vec3 cc_ = 0.5 * (lo + hi), ex = 0.5 * (hi - lo) + 1e-4; vec3 dv = (h - cc_) / ex; float mx = max(abs(dv.x), max(abs(dv.y), abs(dv.z))); if (mx > 1.0) h = cc_ + (h - cc_) / mx;
  float fb = uFeedback; if (any(lessThan(puv, vec2(0.0))) || any(greaterThan(puv, vec2(1.0)))) fb = 0.0;
  outColor = vec4(itm(fromYC(mix(toYC(cur), h, fb))), 1.0);
}`;

const DOWN = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 s(vec2 o) { vec3 c = texture(tSrc, vUv + o * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + luma(c) * 0.02) : c; }
void main() {
  vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), k = s(vec2(1, 1)), l = s(vec2(-1, -1)), m = s(vec2(1, -1));
  outColor = vec4(max(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 0.0), 1.0);
}`;
const UP = /* glsl */`uniform sampler2D tSrc, tPrev; uniform vec2 uTexel; uniform float uMix;
void main() {
  vec2 t = uTexel; vec3 s = texture(tSrc, vUv).rgb * 4.0;
  s += (texture(tSrc, vUv + t * vec2(-1, 0)).rgb + texture(tSrc, vUv + t * vec2(1, 0)).rgb + texture(tSrc, vUv + t * vec2(0, 1)).rgb + texture(tSrc, vUv + t * vec2(0, -1)).rgb) * 2.0;
  s += texture(tSrc, vUv + t * vec2(-1, -1)).rgb + texture(tSrc, vUv + t * vec2(1, -1)).rgb + texture(tSrc, vUv + t * vec2(-1, 1)).rgb + texture(tSrc, vUv + t * vec2(1, 1)).rgb;
  outColor = vec4(mix(texture(tPrev, vUv).rgb, s / 16.0, uMix), 1.0);
}`;
const LUM = /* glsl */`uniform sampler2D tSrc;
void main() { vec3 c = texture(tSrc, vUv).rgb; float w = 1.0 - 0.7 * length(vUv - vec2(0.5, 0.45)); vec3 q = log(max(c, vec3(1e-4))); outColor = vec4(log(clamp(luma(c), 1e-4, 6.0)) * w, w, clamp(q.r - q.g, -1.5, 1.5) * w, clamp(q.b - q.g, -1.5, 1.5) * w); }`;
const ADAPT = /* glsl */`uniform sampler2D tLum, tPrev; uniform float uDt, uLod, uReset;
void main() {
  vec4 s = textureLod(tLum, vec2(0.5), uLod); float target = clamp(exp(s.r / max(s.g, 1e-4)), 0.004, 4.0); vec3 was = texture(tPrev, vec2(0.5)).rgb; float prev = was.r; vec2 tint = s.ba / max(s.g, 1e-4);
  float k = 1.0 - exp(-uDt * (target > prev ? 2.6 : 1.3)); outColor = uReset > 0.5 ? vec4(target, tint, 1.0) : vec4(mix(prev, target, k), mix(was.gb, tint, 1.0 - exp(-uDt * 1.1)), 1.0);
}`;

const FINAL = /* glsl */`
uniform sampler2D tHDR, tBloom, tExpo, tZ, tNoise; uniform mat4 uPrevVP, uCurVP;
uniform vec2 uRes; uniform float uTime, uEV, uLens, uMotionBlur, uFrame, uSharp, uBloomI, uGrain; uniform vec3 uSunScreen; uniform float uSunVis;
vec3 agx(vec3 v) {
  const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  v = clamp((log2(max(m * v, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); vec3 x2 = v * v, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
}
vec3 agxOut(vec3 v) {
  const mat3 m = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return clamp(m * v, 0.0, 1.0);
}
// barrel lens; the picture corners map to themselves, so nothing is ever read from outside the frame. ca pulls blue in slightly towards the rim
vec2 distort(vec2 uv, float k, float ca) { vec2 c = uv - 0.5; float as = uRes.x / uRes.y; float r2 = dot(c * vec2(as, 1.0), c * vec2(as, 1.0)), rm = 0.25 * as * as + 0.25; return c * (1.0 + k * r2) / (1.0 + k * rm) * (1.0 - ca * r2) + 0.5; }
vec3 sampleMB(vec2 uv) {
  vec3 col = texture(tHDR, uv).rgb; if (uMotionBlur <= 0.0) return col;
  vec3 W = worldZ(uv, texture(tZ, uv).a); vec4 pc = uPrevVP * vec4(W, 1.0), cc = uCurVP * vec4(W, 1.0);
  vec2 vel = (cc.xy / cc.w - pc.xy / pc.w) * 0.25 * uMotionBlur; float l = length(vel * uRes); if (l < 1.0) return col; vel *= min(1.0, 26.0 / l);
  float j = ign(uv * uRes, uFrame); vec3 acc = col; for (int i = 0; i < 7; i++) acc += texture(tHDR, uv - vel * ((float(i) + j) / 7.0 - 0.5)).rgb; return acc / 8.0;
}
void main() {
  float k = 0.10 * uLens, ca = 0.0012 * uLens; vec2 uv = distort(vUv, k, ca); vec2 px = 1.0 / uRes; vec3 col;
  if (uLens > 0.01) { col.r = sampleMB(distort(vUv, k, 0.0)).r; col.g = sampleMB(uv).g; col.b = sampleMB(distort(vUv, k, ca * 2.0)).b; } else col = sampleMB(uv);
  if (uSharp > 0.0) { // contrast-adaptive sharpening on compressed values
    vec3 a = texture(tHDR, uv + vec2(px.x, 0)).rgb, b = texture(tHDR, uv - vec2(px.x, 0)).rgb, c = texture(tHDR, uv + vec2(0, px.y)).rgb, d = texture(tHDR, uv - vec2(0, px.y)).rgb;
    float lc = luma(col), l0 = min(lc, min(min(luma(a), luma(b)), min(luma(c), luma(d)))), l1 = max(lc, max(max(luma(a), luma(b)), max(luma(c), luma(d))));
    float amt = sqrt(clamp(l0 / max(l1, 1e-4), 0.0, 1.0)) * uSharp * 0.55; col = max(col + (col - (a + b + c + d) * 0.25) * amt, 0.0);
  }
  col = mix(col, texture(tBloom, uv).rgb, uBloomI);
  if (uSunVis > 0.0 && uSunScreen.z > 0.5) { // veiling glare when the sun itself is in view
    float sv = 0.0; for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996; vec2 o = vec2(cos(a) * uRes.y / uRes.x, sin(a)) * sqrt(float(i) / 12.0) * 0.010; sv += step(900.0, texture(tZ, uSunScreen.xy + o).a); }
    sv = sv / 12.0 * uSunVis; vec2 dv = uv - uSunScreen.xy; dv.x *= uRes.x / uRes.y; float r = length(dv);
    col += vec3(1.0, 0.84, 0.62) * sv * (exp(-r * 16.0) * 1.6 + exp(-r * 4.0) * 0.22);
  }
  vec3 meter = texture(tExpo, vec2(0.5)).rgb; float expo = meter.r; float key = max(expo, 1e-4) / 0.12, ev = 0.172 * pow(key, key < 1.0 ? 0.02 : 0.12) / max(expo, 1e-4) * exp2(uEV);
  // part-way white balance, as a camera left on auto would do: skylit rooms lose most of their blue, warm light is left alone
  vec3 wb = vec3(-meter.g, 0.0, -meter.b) * (meter.b > 0.0 ? 0.50 : 0.08); wb = exp(wb); wb /= luma(wb);
  vec3 t = agx(col * ev * wb);
  float L = luma(t); t = pow(max(t, 0.0), vec3(1.22)); t = max(mix(vec3(luma(t)), t, 1.28), 0.0);
  t *= mix(vec3(0.975, 1.0, 1.02), vec3(1.02, 1.0, 0.975), smoothstep(0.1, 0.8, L));
  t = agxOut(t);
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y; t *= 1.0 - smoothstep(0.35, 1.15, length(q)) * 0.28;
  float n = hash12(gl_FragCoord.xy + fract(uTime * 13.0) * 300.0) + hash12(gl_FragCoord.yx + fract(uTime * 7.0) * 170.0) - 1.0;
  t += n * uGrain * 0.022 * (1.0 - 0.6 * L); t += (hash12(gl_FragCoord.xy + 7.0) - 0.5) / 255.0;
  outColor = vec4(t, 1.0);
}`;
const COPY = /* glsl */`uniform sampler2D tSrc; void main() { outColor = texture(tSrc, vUv); }`;

// ------------------------------------------------------------------ pipeline
const val = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' && 'value' in v ? v : { value: v }]));
const pick = (U, keys) => Object.fromEntries(keys.map(k => [k, U[k]]));
const K_PROBE = ['tProbeA', 'tProbeD', 'uProbeMin', 'uProbeDims', 'uProbeStep'], K_SH = ['tShadow', 'tShadowB', 'uShadowMat', 'uShadowMatB', 'uShadowInfo', 'uShadowInfoB', 'uShadowOn'], K_SKY = ['tSky', 'uSkyPhi', 'uSunDir', 'uSunColor', 'uSunIntensity', 'uGround'];

export class Pipeline {
  constructor(renderer, U, world, scene) {
    this.r = renderer; this.U = U; this.world = world; this.scene = scene;
    renderer.autoClear = false;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.quad);
    this.frame = 0; this.time = 0;
    this.settings = { ev: 0, lens: 0, motionBlur: 1, ao: 1, shafts: 1, ssr: 1, mirror: 1, sharp: 0.5, bloom: 0.045, grain: 1, taa: 1, scale: 1 };
    this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4();
    this.resetHistory = true; this.resetExpo = true;
    const C = this.camU = val({ uInvProj: new THREE.Matrix4(), uCamWorld: new THREE.Matrix4(), uView: new THREE.Matrix4(), uProj: new THREE.Matrix4() });
    const PR_ = pick(U, K_PROBE), SH = pick(U, K_SH), SK = pick(U, K_SKY), v2 = () => new THREE.Vector2();
    const nil = () => [...Array(NP)].map(() => new THREE.Vector4());
    const E = this.envU = val({ tEnv: null, uPPos: nil(), uPMin: nil(), uPMax: nil() });
    const mk = (src, u) => pass(src, { ...C, ...val(u) });
    this.mAO = mk(GTAO, { tDepth: null, tNormal: null, uRadius: 0.85, uFrame: 0, uRes: v2() });
    this.mAOB = mk(AOBLUR, { tSrc: null, uTexel: v2() });
    this.mLit = mk(LIT, { ...SK, tDirect: null, tIndirect: null, tDepth: null, tAO: null, uHalfTexel: v2(), uAOOn: 1 });
    this.mRefl = mk(REFLECT, { ...PR_, ...E, tLit: null, tDepth: null, tNormal: null, tSpec: null, tAO: null, uRes: v2(), uFrame: 0, uOn: 1 });
    this.mVol = mk(VOL, { ...PR_, ...SH, ...pick(U, ['uSunDir', 'uSunColor', 'uSunIntensity', 'uTime', 'tNoise']), tLit: null, uDensity: 0.0027, uFrame: 0, uOn: 1, uRes: v2() });
    this.mFog = mk(FOG, { tLit: null, tVol: null, uHalfTexel: v2() });
    this.mTAA = mk(TAA, { tCur: null, tHist: null, uPrevVP: this.prevVP, uCurVP: this.curVP, uTexel: v2(), uReset: 1, uFeedback: 0.92 });
    this.mDown = mk(DOWN, { tSrc: null, uTexel: v2(), uFirst: 0 }); this.mUp = mk(UP, { tSrc: null, tPrev: null, uTexel: v2(), uMix: 0.6 });
    this.mLum = mk(LUM, { tSrc: null }); this.mAdapt = mk(ADAPT, { tLum: null, tPrev: null, uDt: 0.016, uLod: 0, uReset: 1 });
    this.mCopy = mk(COPY, { tSrc: null });
    this.mFinal = mk(FINAL, { tHDR: null, tBloom: null, tExpo: null, tZ: null, tNoise: U.tNoise, uPrevVP: this.prevVP, uCurVP: this.curVP, uRes: v2(), uTime: U.uTime, uEV: 0, uLens: 0, uMotionBlur: 1, uFrame: 0, uSharp: 0.5, uBloomI: 0.05, uGrain: 1, uSunScreen: new THREE.Vector3(), uSunVis: 0 });
    // water
    this.ripple = [rt(SIMW, SIMH), rt(SIMW, SIMH)]; this.rippleI = 0; this.drops = [];
    this.mRipple = mk(RIPPLE, { tSrc: null, uTexel: new THREE.Vector2(1 / SIMW, 1 / SIMH), uDrop: [...Array(8)].map(() => new THREE.Vector4()) });
    const wg = new THREE.BufferGeometry(); const [x0, x1, z0, z1, y] = [POOL.x0, 3.2, POOL.z0, POOL.z1, WATER_Y];
    wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z0]), 3)); wg.setIndex([0, 1, 3, 0, 3, 2]);
    this.waterMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...C, ...PR_, ...SH, ...SK, ...E, ...pick(U, ['uTime', 'uWaterY', 'tNoise']), ...val({ tLit: null, tMirror: null, tRipple: null, uRes: v2(), uMirrorOn: 1, uFrame: 0, uCamPos: new THREE.Vector3() }) } });
    this.waterMesh = new THREE.Mesh(wg, this.waterMat); this.waterMesh.frustumCulled = false; this.waterScene = new THREE.Scene(); this.waterScene.add(this.waterMesh); this.waterScene.matrixWorldAutoUpdate = false;
    this.waterBox = new THREE.Box3(new THREE.Vector3(x0, y - 0.05, z0), new THREE.Vector3(x1, y + 0.05, z1));
    // flashlight shadow
    const fd = new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType); fd.minFilter = fd.magFilter = THREE.NearestFilter;
    this.flashRT = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: true, depthTexture: fd, format: THREE.RedFormat, type: THREE.UnsignedByteType }); U.tFlashSh.value = fd;
    this.flashCam = new THREE.PerspectiveCamera(95, 1, 0.08, 40); this.flashCam.matrixWorldAutoUpdate = true;
    this.lumRT = rt(128, 128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const ex = () => rt(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.expo = [ex(), ex()]; this.expoI = 0;
    this.halton = []; for (let i = 1; i <= 16; i++) this.halton.push([this.hal(i, 2) - 0.5, this.hal(i, 3) - 0.5]);
    this.size = new THREE.Vector2(); this.frustum = new THREE.Frustum(); this.tmpM = new THREE.Matrix4();
  }
  hal(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }

  setSize(w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h);
    for (const k of ['gbuf', 'ao', 'ao2', 'vol', 'litA', 'litB', 'hist0', 'hist1', 'mirror']) this[k]?.dispose();
    [...(this.bloom || []), ...(this.bloomUp || [])].forEach(b => b.dispose());
    const depth = new THREE.DepthTexture(w, h, THREE.FloatType); depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.gbuf = new THREE.WebGLRenderTarget(w, h, { count: 4, type: THREE.HalfFloatType, depthBuffer: true, depthTexture: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.gbuf.textures[3].type = THREE.UnsignedByteType;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.ao = rt(hw, hh); this.ao2 = rt(hw, hh); this.vol = rt(hw, hh);
    const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.litA = rt(w, h); this.litB = rt(w, h); this.hist0 = rt(w, h); this.hist1 = rt(w, h);
    this.mirror = rt(Math.ceil(w * 0.6), Math.ceil(h * 0.6), { depthBuffer: true });
    this.bloom = []; let bw = w, bh = h;
    for (let i = 0; i < 7; i++) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); this.bloom.push(rt(bw, bh)); }
    this.bloomUp = this.bloom.map(b => rt(b.width, b.height));
    this.resetHistory = true;
  }
  draw(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsScene, this.cam); }
  set(m, o) { for (const [k, v] of Object.entries(o)) { const u = m.uniforms[k]; if (u.value && u.value.isVector2 && Array.isArray(v)) u.value.set(...v); else u.value = v; } }

  jitter(camera) {
    camera.updateProjectionMatrix(); this.unjitteredProj = camera.projectionMatrix.clone();
    if (!this.settings.taa) return;
    const [jx, jy] = this.halton[this.frame % 16];
    camera.projectionMatrix.elements[8] += jx * 2 / this.size.x; camera.projectionMatrix.elements[9] += jy * 2 / this.size.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  drop(x, z, radius, strength) { if (this.drops.length < 32) this.drops.push([x, z, radius, strength]); }

  swapShadow(on) { for (const m of this.world.meshes) { if (on) { m.userData.mat = m.material; m.material = m.userData.shadowMat; m.userData.vis = m.visible; m.visible = m.visible && m.userData.cast; } else { m.material = m.userData.mat; m.visible = m.userData.vis; } } }

  // one forward view of the world into a single target (mirror and reflection captures)
  forward(camera, target, face) {
    const U = this.U; U.uSingle.value = 1; this.r.setRenderTarget(target, face); this.r.setClearColor(0x000000, 0); this.r.clear(true, true, false); this.r.render(this.scene, camera); U.uSingle.value = 0;
  }

  render(scene, camera, dt, sunScreen) {
    const r = this.r, S = this.settings, U = this.U, inst = this.world.inst;
    this.frame++; this.time += dt; const W = this.size.x, H = this.size.y, fr = this.frame % 64;
    camera.updateMatrixWorld(); U.uFrame.value = S.taa ? fr : 0; U.uEye.value.copy(camera.position);
    this.prevVP.copy(this.curVP); this.curVP.multiplyMatrices(this.unjitteredProj, camera.matrixWorldInverse); if (this.resetHistory) this.prevVP.copy(this.curVP);
    const C = this.camU; C.uInvProj.value.copy(camera.projectionMatrixInverse); C.uCamWorld.value.copy(camera.matrixWorld); C.uView.value.copy(camera.matrixWorldInverse); C.uProj.value.copy(camera.projectionMatrix);

    if (U.uFlash.value > 0.05) {
      const fc = this.flashCam; fc.position.copy(U.uFlashPos.value); fc.up.set(0, 1, 0); fc.lookAt(fc.position.clone().add(U.uFlashDir.value)); fc.updateMatrixWorld();
      this.tmpM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); U.uFlashMat.value.copy(this.tmpM).multiply(fc.projectionMatrix).multiply(fc.matrixWorldInverse);
      inst?.select(fc, { eye: fc.position, maxD: 16, small: 0.01 }); this.swapShadow(true); r.setRenderTarget(this.flashRT); r.clear(true, true, false); r.render(scene, fc); this.swapShadow(false);
    }
    // G-buffer
    inst?.select(camera, { lodScale: S.lodScale || 1 });
    r.setRenderTarget(this.gbuf); r.setClearColor(0x000000, 0); r.clear(true, true, false); r.render(scene, camera);
    const depth = this.gbuf.depthTexture, tex = this.gbuf.textures, hw = this.ao.width, hh = this.ao.height;
    if (S.ao) { this.set(this.mAO, { tDepth: depth, tNormal: tex[2], uFrame: fr, uRes: [hw, hh] }); this.draw(this.mAO, this.ao2); this.set(this.mAOB, { tSrc: this.ao2.texture, uTexel: [1 / hw, 1 / hh] }); this.draw(this.mAOB, this.ao); }
    else { r.setRenderTarget(this.ao); r.setClearColor(0xffffff, 1); r.clear(); r.setClearColor(0, 0); }
    this.set(this.mLit, { tDirect: tex[0], tIndirect: tex[1], tDepth: depth, tAO: this.ao.texture, uHalfTexel: [1 / hw, 1 / hh], uAOOn: S.ao }); this.draw(this.mLit, this.litA);
    this.set(this.mRefl, { tLit: this.litA.texture, tDepth: depth, tNormal: tex[2], tSpec: tex[3], tAO: this.ao.texture, uRes: [W, H], uFrame: fr, uOn: S.ssr }); this.draw(this.mRefl, this.litB);
    let lit = this.litB, other = this.litA;
    // water
    this.frustum.setFromProjectionMatrix(this.curVP); const wet = camera.position.x < 30 && this.frustum.intersectsBox(this.waterBox);
    { // ripples keep running so wakes are there when you look back
      const n = Math.min(3, Math.max(1, Math.round(dt * 60)));
      for (let s = 0; s < n; s++) { const u = this.mRipple.uniforms.uDrop.value; for (let i = 0; i < 8; i++) { const d = this.drops.shift(); u[i].set(d ? d[0] : 0, d ? d[1] : 0, d ? d[2] : 1, d ? d[3] : 0); } this.mRipple.uniforms.tSrc.value = this.ripple[this.rippleI].texture; this.rippleI ^= 1; this.draw(this.mRipple, this.ripple[this.rippleI]); }
    }
    if (wet) {
      if (S.mirror) {
        WORLD.set(1, 0, 0, 0, 0, -1, 0, 2 * WATER_Y, 0, 0, 1, 0, 0, 0, 0, 1); U.uClipY.value = WATER_Y + 0.002; U.uEye.value.set(camera.position.x, 2 * WATER_Y - camera.position.y, camera.position.z);
        const fl = U.uFlash.value; U.uFlash.value = 0; inst?.select(camera, { eye: camera.position, lodScale: 2.2, small: 0.012, maxD: 60 }); this.forward(camera, this.mirror); WORLD.identity(); U.uClipY.value = -1e3; U.uEye.value.copy(camera.position); U.uFlash.value = fl;
      }
      this.mCopy.uniforms.tSrc.value = lit.texture; this.draw(this.mCopy, other);
      const w = this.waterMat.uniforms; w.tLit.value = lit.texture; w.tMirror.value = this.mirror.texture; w.tRipple.value = this.ripple[this.rippleI].texture; w.uRes.value.set(W, H); w.uMirrorOn.value = S.mirror; w.uFrame.value = fr; w.uCamPos.value.copy(camera.position);
      r.setRenderTarget(other); r.render(this.waterScene, camera); [lit, other] = [other, lit];
    }
    // light in the air
    this.set(this.mVol, { tLit: lit.texture, uFrame: fr, uOn: S.shafts, uRes: [hw, hh] }); this.draw(this.mVol, this.vol);
    this.set(this.mFog, { tLit: lit.texture, tVol: this.vol.texture, uHalfTexel: [1 / hw, 1 / hh] }); this.draw(this.mFog, other); [lit, other] = [other, lit];
    if (this.fx && S.fx !== 0) this.fx.render(r, lit, camera, depth, W, H);
    // temporal resolve
    const hw_ = this.frame % 2 ? this.hist0 : this.hist1, hr = this.frame % 2 ? this.hist1 : this.hist0;
    this.set(this.mTAA, { tCur: lit.texture, tHist: hr.texture, uTexel: [1 / W, 1 / H], uReset: (this.resetHistory || !S.taa) ? 1 : 0 }); this.draw(this.mTAA, hw_); this.resetHistory = false;
    // bloom
    let src = hw_; this.bloom.forEach((b, i) => { this.set(this.mDown, { tSrc: src.texture, uTexel: [1 / src.width, 1 / src.height], uFirst: i === 0 ? 1 : 0 }); this.draw(this.mDown, b); src = b; });
    let up = this.bloom[this.bloom.length - 1]; for (let i = this.bloom.length - 2; i >= 0; i--) { this.set(this.mUp, { tSrc: up.texture, tPrev: this.bloom[i].texture, uTexel: [1 / up.width, 1 / up.height], uMix: 0.62 }); this.draw(this.mUp, this.bloomUp[i]); up = this.bloomUp[i]; }
    // exposure
    this.mLum.uniforms.tSrc.value = this.bloom[1].texture; this.draw(this.mLum, this.lumRT);
    const ea = this.expo[this.expoI], eb = this.expo[1 - this.expoI]; this.expoI = 1 - this.expoI;
    this.set(this.mAdapt, { tLum: this.lumRT.texture, tPrev: ea.texture, uDt: dt, uLod: 7, uReset: this.resetExpo ? 1 : 0 }); this.draw(this.mAdapt, eb); this.resetExpo = false;
    this.set(this.mFinal, { tHDR: hw_.texture, tBloom: up.texture, tExpo: eb.texture, tZ: lit.texture, uRes: [W, H], uEV: S.ev, uLens: S.lens, uMotionBlur: S.motionBlur, uFrame: fr, uSharp: S.sharp, uBloomI: S.bloom, uGrain: S.grain, uSunVis: sunScreen ? sunScreen.vis : 0 });
    if (sunScreen) this.mFinal.uniforms.uSunScreen.value.copy(sunScreen.p);
    this.draw(this.mFinal, null);
  }

  // photograph the finished building from a few standpoints and blur it into roughness levels
  captureEnv() {
    const H0 = HALL, list = []; const add = (p, a, b, k = 1, box = 1) => list.push({ p, a, b, k, box });
    for (const [i, x] of [-19.5, -6.5, 6.5, 19.5].entries()) add([x, i === 3 ? 1.7 : 1.4, -1.2], [H0.x0 + i * 13 - 0.1, -2.7, H0.z0], [H0.x0 + (i + 1) * 13 + 0.1, 12.5, 6.6]);
    for (const s of [-13, 13]) add([s, 1.6, 8.8], [s - 13.1, -0.1, 6.3], [s + 13.1, 4.0, 11.0]);
    for (const rm of NROOMS.rooms) add([(rm.x0 + rm.x1) / 2, 1.6, 15.4], [rm.x0, -0.1, NROOMS.z0 - 0.7], [rm.x1, NROOMS.H, NROOMS.z1]);
    add([31.2, 1.7, 0.2], [H0.x1, -0.1, VEST.z0], [VEST.x1 + 0.4, VEST.H, VEST.z1]);
    add([46, 2.0, 0], [VEST.x1, -0.5, -30], [70, 30, 30], 1, 0); add([-10, 3.0, -19], [-40, -0.5, -30], [VEST.x1, 30, -11.2], 1, 0);
    const E = this.envU; list.forEach((q, i) => { E.uPPos.value[i].set(...q.p, q.box); E.uPMin.value[i].set(...q.a, q.k); E.uPMax.value[i].set(...q.b, 1); });
    this.env = rt(NP * PT, PR * PT);
    const cube = new THREE.WebGLCubeRenderTarget(PT, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true });
    const cc = new THREE.PerspectiveCamera(90, 1, 0.05, 300); cc.matrixAutoUpdate = true;
    const filt = pass(/* glsl */`uniform samplerCube tCube; uniform float uRough;
      ${SKY_GLSL}
      vec3 env(vec3 d, float lod) { vec4 c = textureLod(tCube, d, lod); return min(c.rgb + skyRadiance(d) * (1.0 - clamp(c.a, 0.0, 1.0)), vec3(24.0)); }
      void main() {
        vec2 o = (vUv * ${PT}.0 - 2.0) / ${PT - 4}.0 * 2.0 - 1.0; vec3 N = decodeN(clamp(o, -1.0, 1.0)); if (uRough < 0.01) { outColor = vec4(env(N, 0.0), 1.0); return; }
        vec3 T = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), B = cross(N, T); vec3 acc = vec3(0.0); float w = 0.0; float a = uRough * uRough;
        for (int i = 0; i < 48; i++) { float u = (float(i) + 0.5) / 48.0, p = 6.2831853 * fract(float(i) * 0.61803399); float ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)), st = sqrt(1.0 - ct * ct); vec3 Hh = T * cos(p) * st + B * sin(p) * st + N * ct; vec3 L = 2.0 * dot(N, Hh) * Hh - N; float nl = dot(N, L); if (nl > 0.0) { float dd = ct * ct * (a * a - 1.0) + 1.0; float pdf = a * a / (3.14159 * dd * dd) * 0.25 + 1e-4; float lod = max(0.0, 0.5 * log2(${(6 * PT * PT / (4 * Math.PI)).toFixed(1)} / (48.0 * pdf)) + 0.5); acc += env(L, lod) * nl; w += nl; } }
        outColor = vec4(acc / max(w, 1e-4), 1.0);
      }`, val({ ...pick(this.U, K_SKY), tCube: null, uRough: 0 }));
    const r = this.r, U = this.U; const dirs = [[1, 0, 0, 0, -1, 0], [-1, 0, 0, 0, -1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1], [0, 0, 1, 0, -1, 0], [0, 0, -1, 0, -1, 0]];
    r.setRenderTarget(this.env); r.setClearColor(0, 0); r.clear();
    list.forEach((q, i) => {
      cc.position.set(...q.p); U.uEye.value.copy(cc.position);
      dirs.forEach((d, f) => { cc.up.set(d[3], d[4], d[5]); cc.lookAt(q.p[0] + d[0], q.p[1] + d[1], q.p[2] + d[2]); cc.updateMatrixWorld(); this.world.inst?.select(cc, { eye: cc.position, forceLod: 1, small: 0.02, maxD: 40 }); this.forward(cc, cube, f); });
      r.setRenderTarget(null); filt.uniforms.tCube.value = cube.texture;
      for (let k = 0; k < PR; k++) { filt.uniforms.uRough.value = k / (PR - 1); this.env.viewport.set(i * PT, k * PT, PT, PT); this.env.scissor.set(i * PT, k * PT, PT, PT); this.env.scissorTest = true; this.draw(filt, this.env); }
    });
    this.env.scissorTest = false; this.env.viewport.set(0, 0, NP * PT, PR * PT); E.tEnv.value = this.env.texture; cube.dispose(); filt.dispose(); r.setRenderTarget(null);
  }
}

// ------------------------------------------------------------------ cached sun shadow maps
export class SunShadow {
  constructor(renderer, U, size = 4096) {
    this.r = renderer; this.U = U; this.size = size;
    this.maps = ['', 'B'].map(k => {
      const dt = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter;
      const t = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, depthTexture: dt, format: THREE.RedFormat, type: THREE.UnsignedByteType });
      U['tShadow' + k].value = dt; return { k, rt: t, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400) };
    });
  }
  // receivers inside `box` get the full resolution; casters are caught anywhere towards the sun
  fit(i, box, sunDir, splitX) {
    const { cam, k } = this.maps[i]; const c = box.getCenter(new THREE.Vector3());
    cam.position.copy(c).addScaledVector(sunDir, 160); cam.up.set(0, 1, 0); cam.lookAt(c); cam.updateMatrixWorld();
    const mn = new THREE.Vector3(Infinity, Infinity, Infinity), mx = mn.clone().negate();
    for (let q = 0; q < 8; q++) { const p = new THREE.Vector3(q & 1 ? box.max.x : box.min.x, q & 2 ? box.max.y : box.min.y, q & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse); mn.min(p); mx.max(p); }
    cam.left = mn.x; cam.right = mx.x; cam.bottom = mn.y; cam.top = mx.y; cam.near = 40; cam.far = -mn.z + 1; cam.updateProjectionMatrix();
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.U['uShadowMat' + k].value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    this.U['uShadowInfo' + k].value.set(Math.max(mx.x - mn.x, mx.y - mn.y) / this.size, cam.far - cam.near, splitX, 0);
  }
  render(scene, world, pipe) {
    for (const { rt: t, cam } of this.maps) {
      world.inst?.select(cam, { forceLod: 0, eye: null }); pipe.swapShadow(true);
      this.r.setRenderTarget(t); this.r.setClearColor(0xffffff, 1); this.r.clear(true, true, false); this.r.render(scene, cam); pipe.swapShadow(false);
    }
    this.r.setRenderTarget(null);
  }
}

// ------------------------------------------------------------------ the camp fire throws shadows all round
export class FireShadow {
  constructor(renderer, U, size = 512) {
    this.r = renderer; this.U = U; this.size = size;
    const dt = new THREE.DepthTexture(size * 3, size * 2, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.rt = new THREE.WebGLRenderTarget(size * 3, size * 2, { depthBuffer: true, depthTexture: dt, format: THREE.RedFormat, type: THREE.UnsignedByteType }); U.tFireSh.value = dt;
  }
  render(scene, world, pipe, pos) {
    const cam = new THREE.PerspectiveCamera(92, 1, 0.42, 24), P = new THREE.Vector3(...pos), n = this.size, r = this.r;
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; r.setRenderTarget(this.rt); r.setClearColor(0xffffff, 1); this.rt.scissorTest = true;
    dirs.forEach((d, i) => {
      cam.position.copy(P); cam.up.set(0, d[1] ? 0 : 1, d[1] ? 1 : 0); cam.lookAt(P.x + d[0], P.y + d[1], P.z + d[2]); cam.updateMatrixWorld();
      this.rt.viewport.set((i % 3) * n, Math.floor(i / 3) * n, n, n); this.rt.scissor.copy(this.rt.viewport); r.setRenderTarget(this.rt); r.clear(true, true, false);
      world.inst?.select(cam, { forceLod: 0, eye: null, skip: 'drum_stove' }); pipe.swapShadow(true); r.render(scene, cam); pipe.swapShadow(false);
      this.U.uFireMat.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    });
    r.setRenderTarget(null); r.setClearColor(0, 0);
  }
}

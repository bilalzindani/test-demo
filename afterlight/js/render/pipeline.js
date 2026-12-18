// Frame pipeline:
//  shadow (cached) -> G-buffer (direct | indirect | normal) -> SSAO + volumetric
//  (half res) -> composite -> SSR -> TAA -> bloom + auto exposure -> bodycam post
import * as THREE from '../../vendor/three.module.min.js';
import { COMMON_GLSL } from './world.js';
import { SKY_GLSL } from '../core/sky.js';

const FS_VERT = /* glsl */`out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HEAD = /* glsl */`precision highp float; precision highp sampler2DShadow; layout(location = 0) out vec4 outColor; in vec2 vUv;
${COMMON_GLSL}
uniform mat4 uInvProj, uCamWorld, uView, uProj;
vec3 viewPos(vec2 uv, float d) { vec4 c = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return c.xyz / c.w; }
vec3 worldPos(vec2 uv, float d) { return (uCamWorld * vec4(viewPos(uv, d), 1.0)).xyz; }
`;

function pass(frag, uniforms, opts = {}) {
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false, ...opts });
  return m;
}
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }, o));

// ------------------------------------------------------------------ shaders
const SSAO = /* glsl */`
uniform sampler2D tDepth, tNormal; uniform float uRadius; uniform float uFrame; uniform vec2 uRes;
void main() {
  float d = texture(tDepth, vUv).r;
  if (d >= 1.0) { outColor = vec4(1.0); return; }
  vec3 P = viewPos(vUv, d);
  vec3 N = normalize((uView * vec4(decodeN(texture(tNormal, vUv).xy), 0.0)).xyz);
  float rnd = hash12(vUv * uRes + uFrame * 13.7);
  float ang = rnd * 6.2831853;
  vec3 T = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))); vec3 Bt = cross(N, T);
  float occ = 0.0; const int NS = 10;
  for (int i = 0; i < NS; i++) {
    float fi = (float(i) + fract(rnd * 7.0)) / float(NS);
    float a = ang + float(i) * 2.39996;
    float r = uRadius * mix(0.12, 1.0, fi * fi);
    float z = sqrt(1.0 - fi * 0.85);
    vec3 dir = normalize(T * cos(a) * sqrt(1.0 - z * z) + Bt * sin(a) * sqrt(1.0 - z * z) + N * z);
    vec3 S = P + dir * r;
    vec4 c = uProj * vec4(S, 1.0); vec2 suv = c.xy / c.w * 0.5 + 0.5;
    if (any(lessThan(suv, vec2(0.0))) || any(greaterThan(suv, vec2(1.0)))) continue;
    float sd = texture(tDepth, suv).r;
    vec3 SP = viewPos(suv, sd);
    float dz = SP.z - S.z;
    occ += step(0.03, dz) * smoothstep(uRadius * 2.0, 0.0, abs(SP.z - P.z));
  }
  float ao = 1.0 - occ / float(NS);
  outColor = vec4(ao, -P.z, 0.0, 1.0);
}`;

const VOL = /* glsl */`
uniform sampler2D tDepth, tNoise; uniform sampler2D tShadow; uniform mat4 uShadowMat;
uniform sampler3D tProbeA; uniform vec3 uProbeMin, uProbeDims; uniform float uProbeStep;
uniform vec3 uSunDir, uSunColor; uniform float uSunIntensity; uniform float uDensity, uFrame, uTime, uOn; uniform vec2 uRes;
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
void main() {
  if (uOn < 0.5) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float d = texture(tDepth, vUv).r;
  vec3 camP = uCamWorld[3].xyz;
  vec3 W = worldPos(vUv, min(d, 0.99999));
  vec3 ray = W - camP; float L = length(ray); vec3 rd = ray / L;
  L = min(L, 60.0);
  const int NS = 28;
  float dt = L / float(NS);
  float jit = hash12(vUv * uRes + fract(uFrame * 0.618) * 113.0);
  float c = dot(rd, uSunDir);
  float phase = mix(hg(c, 0.7), 0.0796, 0.25);
  vec3 sun = uSunColor * uSunIntensity * 3.14159;
  vec3 acc = vec3(0.0); float trans = 1.0;
  for (int i = 0; i < NS; i++) {
    float t = (float(i) + jit) * dt;
    vec3 p = camP + rd * t;
    vec4 n = texture(tNoise, p.xz * 0.045 + vec2(uTime * 0.004, 0.0) + p.y * 0.02);
    float dens = uDensity * (0.55 + 1.1 * n.g * n.r) * (1.0 - smoothstep(9.0, 14.0, p.y));
    vec4 sc = uShadowMat * vec4(p, 1.0);
    float vis = 1.0;
    if (all(greaterThan(sc.xy, vec2(0.0))) && all(lessThan(sc.xy, vec2(1.0)))) vis = step(sc.z - 0.0005, texture(tShadow, sc.xy).r);
    vec3 uvw = ((p - uProbeMin) / uProbeStep + 0.5) / uProbeDims;
    vec4 pa = texture(tProbeA, uvw); vec3 amb = pa.rgb * pa.rgb * 4.0;
    vec3 Sc = (sun * vis * phase + amb * 0.12) * dens;
    acc += trans * Sc * dt;
    trans *= exp(-dens * 1.1 * dt);
  }
  outColor = vec4(acc, trans);
}`;

const COMPOSITE = /* glsl */`
uniform sampler2D tDirect, tIndirect, tDepth, tAO, tVol;
uniform vec2 uHalfTexel; uniform float uAOOn; uniform int uDebug;
${SKY_GLSL}
void main() {
  float d = texture(tDepth, vUv).r;
  vec3 col;
  // depth-aware upsample of the half-res AO and fog
  vec3 vp = viewPos(vUv, min(d, 0.99999)); float z = -vp.z;
  float wsum = 0.0; float ao = 0.0; vec4 vol = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)) * uHalfTexel * 1.5;
    vec4 a = texture(tAO, vUv + o);
    float w = exp(-abs(a.g - z) / (0.05 + z * 0.04) ) * (x == 0 && y == 0 ? 2.0 : 1.0) + 1e-4;
    ao += a.r * w; vol += texture(tVol, vUv + o) * w; wsum += w;
  }
  ao /= wsum; vol /= wsum;
  ao = mix(1.0, ao, uAOOn);
  if (d >= 1.0) {
    vec3 dir = normalize((uCamWorld * vec4(viewPos(vUv, 1.0), 0.0)).xyz);
    col = skyRadiance(dir);
    float mu = dot(dir, uSunDir);
    col += uSunColor * (smoothstep(0.99996, 0.99999, mu) * 900.0 + pow(max(mu, 0.0), 900.0) * 6.0);
  } else {
    vec3 D = texture(tDirect, vUv).rgb, I = texture(tIndirect, vUv).rgb;
    col = D + I * ao * ao;
  }
  col = col * vol.a + vol.rgb;
  if (uDebug == 1) col = texture(tDirect, vUv).rgb;
  if (uDebug == 2) col = texture(tIndirect, vUv).rgb;
  if (uDebug == 3) col = vec3(ao);
  if (uDebug == 4) col = vol.rgb * 4.0;
  if (uDebug == 5) col = vec3(vol.a);
  outColor = vec4(col, 1.0);
}`;

const SSR = /* glsl */`
uniform sampler2D tLit, tDepth, tNormal; uniform vec2 uRes; uniform float uFrame, uOn; uniform int uDebug;
void main() {
  vec4 base = texture(tLit, vUv);
  vec4 nb = texture(tNormal, vUv);
  float d = texture(tDepth, vUv).r;
  if (uOn < 0.5 || nb.a < 0.02 || d >= 1.0) { outColor = base; return; }
  vec3 P = viewPos(vUv, d);
  vec3 N = normalize((uView * vec4(decodeN(nb.xy), 0.0)).xyz);
  vec3 V = normalize(P);
  float rough = nb.z;
  vec3 jit = (vec3(hash12(vUv * uRes + uFrame), hash12(vUv * uRes + uFrame + 7.1), hash12(vUv * uRes - uFrame)) - 0.5) * rough * 0.35;
  vec3 R = normalize(reflect(V, N) + jit);
  if (R.z > 0.2) { outColor = base; return; }
  float maxD = 30.0;
  vec3 E = P + R * maxD;
  if (E.z > -0.05) E = P + R * ((-0.05 - P.z) / R.z);
  vec4 c0 = uProj * vec4(P, 1.0), c1 = uProj * vec4(E, 1.0);
  vec2 s0 = c0.xy / c0.w * 0.5 + 0.5, s1 = c1.xy / c1.w * 0.5 + 0.5;
  float k0 = 1.0 / c0.w, k1 = 1.0 / c1.w; vec3 q0 = P * k0, q1 = E * k1;
  const int NS = 40;
  float j = hash12(vUv * uRes + uFrame * 3.3);
  vec2 hit = vec2(-1.0); float conf = 0.0;
  float prevT = 0.0;
  for (int i = 1; i <= NS; i++) {
    float t = (float(i) - j) / float(NS); t = t * t;
    vec2 s = mix(s0, s1, t);
    if (any(lessThan(s, vec2(0.0))) || any(greaterThan(s, vec2(1.0)))) break;
    float rz = mix(q0.z, q1.z, t) / mix(k0, k1, t);
    float sz = viewPos(s, texture(tDepth, s).r).z;
    float thick = 0.15 + 0.03 * -rz;
    if (rz < sz && rz > sz - thick) {
      // refine
      float lo = prevT, hi = t;
      for (int k = 0; k < 5; k++) { float m = 0.5 * (lo + hi); vec2 sm = mix(s0, s1, m); float rzm = mix(q0.z, q1.z, m) / mix(k0, k1, m); float szm = viewPos(sm, texture(tDepth, sm).r).z; if (rzm < szm) hi = m; else lo = m; }
      hit = mix(s0, s1, hi);
      vec2 e = smoothstep(0.0, 0.08, hit) * smoothstep(1.0, 0.92, hit);
      conf = e.x * e.y * (1.0 - smoothstep(0.6, 1.0, t)) * (1.0 - smoothstep(-0.1, 0.2, R.z));
      break;
    }
    prevT = t;
  }
  if (conf <= 0.0) { outColor = base; return; }
  vec3 refl = texture(tLit, hit).rgb;
  float NoV = max(dot(N, -V), 0.0);
  float F = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
  // puddles (refl written as 1.0, blended ~0.93) get a mirror-like floor on F and replace the probe env term
  float water = smoothstep(0.87, 0.92, nb.a);
  F = mix(F, max(F, 0.4), water);
  vec3 o = base.rgb * (1.0 - water * conf * F) + refl * F * mix(nb.a, 1.0, water) * conf;
  outColor = vec4(o, 1.0);
}`;

const TAA = /* glsl */`
uniform sampler2D tCur, tHist, tDepth; uniform mat4 uPrevVP, uCurVP; uniform vec2 uTexel; uniform float uReset, uFeedback;
vec3 toYC(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 fromYC(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }
vec3 tm(vec3 c) { return c / (1.0 + luma(c)); }
vec3 itm(vec3 c) { return c / max(1.0 - luma(c), 1e-3); }
void main() {
  vec3 cur = tm(texture(tCur, vUv).rgb);
  if (uReset > 0.5) { outColor = vec4(itm(cur), 1.0); return; }
  // nearest depth in 3x3 for velocity (thin geometry)
  float dmin = 1.0; vec2 duv = vUv;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)) * uTexel;
    float d = texture(tDepth, vUv + o).r; if (d < dmin) { dmin = d; duv = vUv + o; }
    vec3 c = toYC(tm(texture(tCur, vUv + o).rgb)); m1 += c; m2 += c * c;
  }
  vec3 W = worldPos(duv, min(dmin, 0.999999));
  if (dmin >= 1.0) W = uCamWorld[3].xyz + normalize(W - uCamWorld[3].xyz) * 1e4;
  vec4 pc = uPrevVP * vec4(W, 1.0), cc = uCurVP * vec4(W, 1.0);
  vec2 vel = cc.xy / cc.w * 0.5 - pc.xy / pc.w * 0.5;
  vec2 puv = vUv - vel;
  vec3 mu = m1 / 9.0, sig = sqrt(max(m2 / 9.0 - mu * mu, 0.0));
  vec3 lo = mu - sig * 1.25, hi = mu + sig * 1.25;
  vec3 h = toYC(tm(texture(tHist, puv).rgb));
  h = clamp(h, lo, hi);
  float fb = uFeedback;
  if (any(lessThan(puv, vec2(0.0))) || any(greaterThan(puv, vec2(1.0)))) fb = 0.0;
  fb *= 1.0 - clamp(length(vel / uTexel) * 0.02, 0.0, 0.35);
  vec3 o = mix(toYC(cur), h, fb);
  outColor = vec4(itm(fromYC(o)), 1.0);
}`;

const DOWN = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
void main() {
  vec2 t = uTexel;
  vec3 a = texture(tSrc, vUv + t * vec2(-1, -1)).rgb, b = texture(tSrc, vUv + t * vec2(1, -1)).rgb, c = texture(tSrc, vUv + t * vec2(-1, 1)).rgb, d = texture(tSrc, vUv + t * vec2(1, 1)).rgb;
  vec3 e = texture(tSrc, vUv).rgb;
  vec3 col = (a + b + c + d) * 0.125 + e * 0.5;
  if (uFirst > 0.5) col = min(col, vec3(60.0));
  outColor = vec4(col, 1.0);
}`;
const UP = /* glsl */`uniform sampler2D tSrc, tPrev; uniform vec2 uTexel; uniform float uMix;
void main() {
  vec2 t = uTexel;
  vec3 s = texture(tSrc, vUv + t * vec2(-1, -1)).rgb + texture(tSrc, vUv + t * vec2(1, -1)).rgb + texture(tSrc, vUv + t * vec2(-1, 1)).rgb + texture(tSrc, vUv + t * vec2(1, 1)).rgb;
  s = s * 0.15 + texture(tSrc, vUv).rgb * 0.4;
  outColor = vec4(texture(tPrev, vUv).rgb + s * uMix, 1.0);
}`;
const LUM = /* glsl */`uniform sampler2D tSrc;
void main() {
  vec3 c = texture(tSrc, vUv).rgb;
  float w = 1.0 - 0.6 * length(vUv - 0.5);
  outColor = vec4(log(max(luma(c), 1e-4)) * w, w, 0.0, 1.0);
}`;
const ADAPT = /* glsl */`uniform sampler2D tLum, tPrev; uniform float uDt, uLod, uReset;
void main() {
  vec4 s = textureLod(tLum, vec2(0.5), uLod);
  float avg = exp(s.r / max(s.g, 1e-4));
  float prev = texture(tPrev, vec2(0.5)).r;
  float target = clamp(avg, 0.006, 4.0);
  float k = 1.0 - exp(-uDt * (target > prev ? 2.2 : 1.4));
  outColor = vec4(uReset > 0.5 ? target : mix(prev, target, k), 0.0, 0.0, 1.0);
}`;

const FINAL = /* glsl */`
uniform sampler2D tHDR, tBloom, tExpo, tDepth, tNoise;
uniform mat4 uPrevVP, uCurVP;
uniform vec2 uRes; uniform float uTime, uEV, uLens, uMotionBlur, uFrame, uSharp, uBloomI, uGrain;
uniform vec3 uSunScreen; uniform float uSunVis;
vec3 agx(vec3 c) {
  // compact filmic curve with a gentle warm shoulder
  c = max(c, 0.0);
  vec3 x = c * (1.0 + c / 9.0) / (1.0 + c);
  return pow(x, vec3(1.0 / 2.2)) ;
}
vec3 filmic(vec3 x) {
  const float A = 0.22, B = 0.30, C = 0.10, D = 0.20, E = 0.01, F = 0.30;
  return ((x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F)) - E / F;
}
vec2 distort(vec2 uv, float k) {
  vec2 c = uv - 0.5; c.x *= uRes.x / uRes.y;
  float r2 = dot(c, c);
  c *= (1.0 + k * r2 + k * 0.6 * r2 * r2) / (1.0 + k * 0.42);
  c.x /= uRes.x / uRes.y;
  return c + 0.5;
}
vec3 sampleMB(vec2 uv) {
  vec3 col = texture(tHDR, uv).rgb;
  if (uMotionBlur <= 0.0) return col;
  float d = texture(tDepth, uv).r;
  vec3 W = worldPos(uv, min(d, 0.999999));
  if (d >= 1.0) W = uCamWorld[3].xyz + normalize(W - uCamWorld[3].xyz) * 1e4;
  vec4 pc = uPrevVP * vec4(W, 1.0), cc = uCurVP * vec4(W, 1.0);
  vec2 vel = (cc.xy / cc.w - pc.xy / pc.w) * 0.5 * uMotionBlur;
  float l = length(vel * uRes);
  if (l < 1.0) return col;
  vel *= min(1.0, 40.0 / l);
  float j = hash12(uv * uRes + uFrame);
  vec3 acc = col; float w = 1.0;
  for (int i = 1; i <= 8; i++) { float t = (float(i) + j - 0.5) / 8.0 - 0.5; acc += texture(tHDR, uv - vel * t).rgb; w += 1.0; }
  return acc / w;
}
void main() {
  float k = 0.28 * uLens;
  vec2 uv = distort(vUv, k);
  vec2 dir = (uv - 0.5);
  float ca = 0.0035 * uLens;
  vec3 col;
  col.r = sampleMB(distort(vUv, k * 1.0 + ca * 6.0)).r;
  col.g = sampleMB(uv).g;
  col.b = sampleMB(distort(vUv, k * 1.0 - ca * 6.0)).b;
  // light sharpening (unsharp, before tonemap)
  if (uSharp > 0.0) {
    vec2 t = 1.0 / uRes;
    vec3 blur = (texture(tHDR, uv + vec2(t.x, 0)).rgb + texture(tHDR, uv - vec2(t.x, 0)).rgb + texture(tHDR, uv + vec2(0, t.y)).rgb + texture(tHDR, uv - vec2(0, t.y)).rgb) * 0.25;
    col += (col - blur) * uSharp * 0.35;
    col = max(col, 0.0);
  }
  col += texture(tBloom, uv).rgb * uBloomI;
  // sun glare / starburst
  float sunVis = 0.0;
  if (uSunVis > 0.0 && uSunScreen.z > 0.5) {
    for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996; vec2 o = vec2(cos(a), sin(a)) * sqrt(float(i) / 12.0) * 0.012 * vec2(uRes.y / uRes.x, 1.0); sunVis += step(0.999999, texture(tDepth, uSunScreen.xy + o).r); }
    sunVis = sunVis / 12.0 * uSunVis;
  }
  if (sunVis > 0.0) {
    vec2 sp = uSunScreen.xy; vec2 dv = (uv - sp); dv.x *= uRes.x / uRes.y;
    float r = length(dv); float a = atan(dv.y, dv.x);
    float rays = pow(abs(cos(a * 3.0)), 60.0) + pow(abs(cos(a * 3.0 + 1.047)), 60.0) * 0.6 + pow(abs(cos(a * 7.0 + 0.3)), 30.0) * 0.25;
    float star = rays * exp(-r * 6.0) * 0.6 + exp(-r * 22.0) * 1.2 + exp(-r * 3.0) * 0.12;
    col += vec3(1.0, 0.78, 0.5) * star * sunVis * 3.0;
    // ghosts
    vec2 g = 0.5 - (sp - 0.5) * 0.7; vec2 gd = uv - g; gd.x *= uRes.x / uRes.y;
    col += vec3(0.4, 0.6, 0.9) * smoothstep(0.05, 0.03, length(gd)) * sunVis * 0.08;
    vec2 g2 = 0.5 - (sp - 0.5) * 1.3; vec2 gd2 = uv - g2; gd2.x *= uRes.x / uRes.y;
    col += vec3(0.9, 0.6, 0.3) * smoothstep(0.09, 0.06, length(gd2)) * sunVis * 0.05;
  }
  float expo = texture(tExpo, vec2(0.5)).r;
  float ev = 0.115 / max(expo, 1e-4) * exp2(uEV);
  col *= ev;
  // grade: lift shadows slightly teal, warm highlights
  vec3 t = filmic(col * 2.0) / filmic(vec3(11.2));
  t = clamp(t, 0.0, 1.0);
  float L = luma(t);
  t = mix(t, t * vec3(0.94, 1.0, 1.04), (1.0 - L) * 0.35);
  t = mix(t, t * vec3(1.05, 1.0, 0.92), L * 0.4);
  t = mix(vec3(L), t, 1.05);
  t = pow(t, vec3(1.0 / 2.2));
  // print-like contrast: deeper shadows, denser mids
  t = mix(t, t * t * (3.0 - 2.0 * t), 0.35);
  // bodycam frame: rounded rect vignette + darkening
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
  float vig = 1.0 - smoothstep(0.35, 1.0, length(q * vec2(0.9, 1.1))) * 0.55 * (0.4 + 0.6 * uLens);
  t *= vig;
  vec2 b = abs(vUv - 0.5) * 2.0;
  vec2 bb = max(b - (1.0 - vec2(0.05 * uRes.y / uRes.x, 0.05) * 2.0), 0.0) / (vec2(0.05 * uRes.y / uRes.x, 0.05) * 2.0);
  float corner = length(bb);
  float frame = smoothstep(0.98, 0.72, corner);
  t *= mix(1.0, frame, uLens);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) t *= 0.0;
  // sensor grain
  float n = hash12(vUv * uRes + fract(uTime * 13.0) * 300.0) - 0.5;
  t += n * uGrain * (0.05 + 0.08 * (1.0 - L));
  outColor = vec4(t, 1.0);
}`;

// ------------------------------------------------------------------ pipeline
export class Pipeline {
  constructor(renderer, worldUniforms) {
    this.r = renderer;
    this.U = worldUniforms;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.quad);
    this.frame = 0; this.time = 0;
    this.settings = { ev: 0, lens: 1, motionBlur: 1, ao: 1, shafts: 1, ssr: 1, sharp: 0.6, bloom: 0.06, grain: 1, taa: 1, scale: 1 };
    this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4();
    this.resetHistory = true; this.resetExpo = true;
    const common = () => ({ uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() } });
    this.camU = common();
    const C = this.camU;
    const U = worldUniforms;
    this.mSSAO = pass(SSAO, { ...C, tDepth: { value: null }, tNormal: { value: null }, uRadius: { value: 0.55 }, uFrame: { value: 0 }, uRes: { value: new THREE.Vector2() } });
    this.mVol = pass(VOL, { ...C, tDepth: { value: null }, tNoise: U.tNoise, tShadow: U.tShadow, uShadowMat: U.uShadowMat, tProbeA: U.tProbeA, uProbeMin: U.uProbeMin, uProbeDims: U.uProbeDims, uProbeStep: U.uProbeStep,
      uSunDir: U.uSunDir, uSunColor: U.uSunColor, uSunIntensity: U.uSunIntensity, uDensity: { value: 0.0022 }, uFrame: { value: 0 }, uTime: U.uTime, uOn: { value: 1 }, uRes: { value: new THREE.Vector2() } });
    this.mComp = pass(COMPOSITE, { ...C, tDirect: { value: null }, tIndirect: { value: null }, tDepth: { value: null }, tAO: { value: null }, tVol: { value: null }, uHalfTexel: { value: new THREE.Vector2() }, uAOOn: { value: 1 }, uDebug: { value: 0 },
      uSunDir: U.uSunDir, uSunColor: U.uSunColor, uSunIntensity: U.uSunIntensity, uZenith: U.uZenith, uHorizon: U.uHorizon, uSkyIntensity: U.uSkyIntensity, uGlow: U.uGlow, uGround: U.uGround });
    this.mSSR = pass(SSR, { ...C, tLit: { value: null }, tDepth: { value: null }, tNormal: { value: null }, uRes: { value: new THREE.Vector2() }, uFrame: { value: 0 }, uOn: { value: 1 }, uDebug: { value: 0 } });
    this.mTAA = pass(TAA, { ...C, tCur: { value: null }, tHist: { value: null }, tDepth: { value: null }, uPrevVP: { value: this.prevVP }, uCurVP: { value: this.curVP }, uTexel: { value: new THREE.Vector2() }, uReset: { value: 1 }, uFeedback: { value: 0.9 } });
    this.mDown = pass(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.mUp = pass(UP, { tSrc: { value: null }, tPrev: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 1 } });
    this.mLum = pass(LUM, { tSrc: { value: null } });
    this.mAdapt = pass(ADAPT, { tLum: { value: null }, tPrev: { value: null }, uDt: { value: 0.016 }, uLod: { value: 0 }, uReset: { value: 1 } });
    this.mFinal = pass(FINAL, { ...C, tHDR: { value: null }, tBloom: { value: null }, tExpo: { value: null }, tDepth: { value: null }, tNoise: U.tNoise, uPrevVP: { value: this.prevVP }, uCurVP: { value: this.curVP },
      uRes: { value: new THREE.Vector2() }, uTime: U.uTime, uEV: { value: 0 }, uLens: { value: 1 }, uMotionBlur: { value: 1 }, uFrame: { value: 0 }, uSharp: { value: 0.6 }, uBloomI: { value: 0.06 }, uGrain: { value: 1 },
      uSunScreen: { value: new THREE.Vector3() }, uSunVis: { value: 0 } });
    this.lumRT = rt(128, 128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.expo = [rt(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })];
    this.expoI = 0;
    this.halton = []; for (let i = 1; i <= 16; i++) this.halton.push([this.hal(i, 2) - 0.5, this.hal(i, 3) - 0.5]);
    this.size = new THREE.Vector2();
  }
  hal(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }

  setSize(w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h);
    for (const k of ['gbuf', 'ao', 'vol', 'litA', 'litB', 'hist0', 'hist1']) this[k]?.dispose();
    (this.bloom || []).forEach(b => b.dispose());
    const depth = new THREE.DepthTexture(w, h, THREE.FloatType);
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.gbuf = new THREE.WebGLRenderTarget(w, h, { count: 3, type: THREE.HalfFloatType, depthBuffer: true, depthTexture: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.ao = rt(hw, hh); this.vol = rt(hw, hh);
    this.litA = rt(w, h); this.litB = rt(w, h);
    this.hist0 = rt(w, h); this.hist1 = rt(w, h);
    this.bloom = [];
    let bw = w, bh = h;
    for (let i = 0; i < 6; i++) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); this.bloom.push(rt(bw, bh)); }
    this.bloomUp = this.bloom.map(b => rt(b.width, b.height));
    this.resetHistory = true;
  }

  draw(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsScene, this.cam); }

  jitter(camera) {
    camera.updateProjectionMatrix();
    this.unjitteredProj = camera.projectionMatrix.clone();
    if (!this.settings.taa) return;
    const [jx, jy] = this.halton[this.frame % 16];
    camera.projectionMatrix.elements[8] += jx * 2 / this.size.x;
    camera.projectionMatrix.elements[9] += jy * 2 / this.size.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  render(scene, camera, dt, sunScreen) {
    const r = this.r, S = this.settings, U = this.U;
    this.frame++; this.time += dt;
    const W = this.size.x, H = this.size.y;
    camera.updateMatrixWorld();
    this.prevVP.copy(this.curVP);
    this.curVP.multiplyMatrices(this.unjitteredProj, camera.matrixWorldInverse);
    if (this.resetHistory) this.prevVP.copy(this.curVP);
    const C = this.camU;
    C.uInvProj.value.copy(camera.projectionMatrixInverse); C.uCamWorld.value.copy(camera.matrixWorld);
    C.uView.value.copy(camera.matrixWorldInverse); C.uProj.value.copy(camera.projectionMatrix);

    // G-buffer
    r.setRenderTarget(this.gbuf);
    r.setClearColor(0x000000, 0); r.clear(true, true, false);
    r.render(scene, camera);
    const depth = this.gbuf.depthTexture, tex = this.gbuf.textures;
    // SSAO
    const half = new THREE.Vector2(this.ao.width, this.ao.height);
    Object.assign(this.mSSAO.uniforms, {}); this.mSSAO.uniforms.tDepth.value = depth; this.mSSAO.uniforms.tNormal.value = tex[2];
    this.mSSAO.uniforms.uFrame.value = this.frame % 64; this.mSSAO.uniforms.uRes.value.copy(half);
    this.draw(this.mSSAO, this.ao);
    // volumetric
    const mv = this.mVol.uniforms; mv.tDepth.value = depth; mv.uFrame.value = this.frame % 64; mv.uRes.value.copy(half); mv.uOn.value = S.shafts;
    this.draw(this.mVol, this.vol);
    // composite
    const mc = this.mComp.uniforms; mc.tDirect.value = tex[0]; mc.tIndirect.value = tex[1]; mc.tDepth.value = depth; mc.tAO.value = this.ao.texture; mc.tVol.value = this.vol.texture;
    mc.uHalfTexel.value.set(1 / half.x, 1 / half.y); mc.uAOOn.value = S.ao;
    this.draw(this.mComp, this.litA);
    // SSR
    const ms = this.mSSR.uniforms; ms.tLit.value = this.litA.texture; ms.tDepth.value = depth; ms.tNormal.value = tex[2]; ms.uRes.value.set(W, H); ms.uFrame.value = this.frame % 64; ms.uOn.value = S.ssr;
    this.draw(this.mSSR, this.litB);
    // forward particles (dust in the beams, fire, drops, spray)
    if (this.fx && S.fx !== 0) this.fx.render(r, this.litB, camera, depth, W, H);
    // TAA
    const histW = this.frame % 2 ? this.hist0 : this.hist1, histR = this.frame % 2 ? this.hist1 : this.hist0;
    const mt = this.mTAA.uniforms; mt.tCur.value = this.litB.texture; mt.tHist.value = histR.texture; mt.tDepth.value = depth;
    mt.uTexel.value.set(1 / W, 1 / H); mt.uReset.value = (this.resetHistory || !S.taa) ? 1 : 0;
    this.draw(this.mTAA, histW);
    this.resetHistory = false;
    const hdr = histW.texture;
    // bloom
    let src = hdr;
    this.bloom.forEach((b, i) => { const m = this.mDown.uniforms; m.tSrc.value = src; m.uTexel.value.set(1 / (i ? this.bloom[i - 1].width : W), 1 / (i ? this.bloom[i - 1].height : H)); m.uFirst.value = i === 0 ? 1 : 0; this.draw(this.mDown, b); src = b.texture; });
    let up = this.bloom[this.bloom.length - 1].texture;
    for (let i = this.bloom.length - 2; i >= 0; i--) {
      const m = this.mUp.uniforms; m.tSrc.value = up; m.tPrev.value = this.bloom[i].texture; m.uTexel.value.set(1 / this.bloom[i + 1].width, 1 / this.bloom[i + 1].height); m.uMix.value = 0.85;
      this.draw(this.mUp, this.bloomUp[i]); up = this.bloomUp[i].texture;
    }
    // exposure
    this.mLum.uniforms.tSrc.value = this.bloom[1].texture; this.draw(this.mLum, this.lumRT);
    const ea = this.expo[this.expoI], eb = this.expo[1 - this.expoI]; this.expoI = 1 - this.expoI;
    const ma = this.mAdapt.uniforms; ma.tLum.value = this.lumRT.texture; ma.tPrev.value = ea.texture; ma.uDt.value = dt; ma.uLod.value = 7; ma.uReset.value = this.resetExpo ? 1 : 0;
    this.draw(this.mAdapt, eb); this.resetExpo = false;
    // final
    const mf = this.mFinal.uniforms;
    mf.tHDR.value = hdr; mf.tBloom.value = up; mf.tExpo.value = eb.texture; mf.tDepth.value = depth;
    mf.uRes.value.set(W, H); mf.uEV.value = S.ev; mf.uLens.value = S.lens; mf.uMotionBlur.value = S.motionBlur; mf.uFrame.value = this.frame % 64;
    mf.uSharp.value = S.sharp; mf.uBloomI.value = S.bloom; mf.uGrain.value = S.grain;
    if (sunScreen) { mf.uSunScreen.value.copy(sunScreen.p); mf.uSunVis.value = sunScreen.vis; } else mf.uSunVis.value = 0;
    this.draw(this.mFinal, null);
  }
}

// ------------------------------------------------------------------ sun shadow map
export class SunShadow {
  constructor(renderer, U, size = 4096) {
    this.r = renderer; this.U = U; this.size = size;
    const dt = new THREE.DepthTexture(size, size, THREE.FloatType);
    dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, depthTexture: dt, format: THREE.RedFormat, type: THREE.UnsignedByteType });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    U.tShadow.value = dt;
  }
  fit(box, sunDir) {
    const c = box.getCenter(new THREE.Vector3());
    const cam = this.cam;
    cam.position.copy(c).addScaledVector(sunDir, 150);
    cam.up.set(0, 1, 0); cam.lookAt(c); cam.updateMatrixWorld();
    const inv = cam.matrixWorldInverse;
    const mn = new THREE.Vector3(Infinity, Infinity, Infinity), mx = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
      mn.min(p); mx.max(p);
    }
    cam.left = mn.x; cam.right = mx.x; cam.bottom = mn.y; cam.top = mx.y; cam.near = -mx.z - 1; cam.far = -mn.z + 1;
    cam.updateProjectionMatrix();
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.U.uShadowMat.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    this.U.uShadowTexel.value = Math.max(mx.x - mn.x, mx.y - mn.y) / this.size;
  }
  render(scene, meshes) {
    const saved = [];
    for (const m of meshes) { saved.push(m.material); m.material = m.userData.shadowMat; m.visible = m.userData.castShadow !== false; }
    this.r.setRenderTarget(this.rt); this.r.setClearColor(0xffffff, 1); this.r.clear(true, true, false);
    this.r.render(scene, this.cam);
    meshes.forEach((m, i) => { m.material = saved[i]; m.visible = true; });
    this.r.setRenderTarget(null);
  }
}

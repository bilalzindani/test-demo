// World meshes + the physically based world shader.
// Writes three render targets: direct light, indirect diffuse (so SSAO only
// darkens bounced light) and a packed normal / roughness / reflectivity buffer.
import * as THREE from '../../vendor/three.module.min.js';
import { MATS } from '../scene/materials.js';
import { SKY_GLSL, SKY } from '../core/sky.js';

export const COMMON_GLSL = /* glsl */`
vec2 octWrap(vec2 v) { return (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
vec2 encodeN(vec3 n) { n /= (abs(n.x) + abs(n.y) + abs(n.z)); n.xy = n.z >= 0.0 ? n.xy : octWrap(n.xy); return n.xy; }
vec3 decodeN(vec2 f) { vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y)); float t = clamp(-n.z, 0.0, 1.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

const VERT = /* glsl */`
in vec2 uvl; in vec4 col4; in float aux;
uniform float uTime; uniform float uSway;
out vec3 vWorld; out vec3 vNormal; out vec2 vUv; out vec2 vUvl; out vec4 vCol; out float vAux;
void main() {
  vec3 p = position;
  if (uSway > 0.0) {
    float w = col4.a * uSway;
    float ph = uTime * 1.7 + p.x * 0.35 + p.z * 0.21;
    p += vec3(sin(ph) * 0.035, sin(ph * 1.3 + 1.0) * 0.012, cos(ph * 0.8) * 0.05) * w;
  }
  vWorld = p; vNormal = normal; vUv = uv; vUvl = uvl; vCol = col4; vAux = aux;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */`
precision highp float; precision highp sampler3D; precision highp sampler2DShadow;
layout(location = 0) out vec4 oDirect;
layout(location = 1) out vec4 oIndirect;
layout(location = 2) out vec4 oNormal;
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec2 vUvl; in vec4 vCol; in float vAux;

uniform sampler2D tAlb, tNrm, tNoise, tLM;
uniform sampler3D tProbeA, tProbeD;
uniform sampler2D tShadow;
uniform mat4 uShadowMat; uniform float uShadowTexel; uniform float uShadowOn;
uniform vec3 uProbeMin; uniform vec3 uProbeDims; uniform float uProbeStep;
uniform float uScale; uniform vec3 uTint; uniform float uRough, uMetal, uGrime, uMoss, uStreak, uMacro, uWet;
uniform float uLM, uAtlas, uAlphaTest, uEmissive, uDecal, uTwoSided, uBlend, uGI, uTime;
uniform vec3 uFlashPos, uFlashDir; uniform float uFlash;
uniform vec3 uFirePos, uFireCol; uniform float uRoofTau; uniform int uDbg;
uniform float uWater; uniform vec4 uDrips[8];
${SKY_GLSL}
${COMMON_GLSL}

vec3 decodeLM(vec2 uv) { vec4 c = texture(tLM, uv); vec3 s = c.rgb * c.a; return s * s * 16.0; }
vec3 probeUVW(vec3 p) { return ((p - uProbeMin) / uProbeStep + 0.5) / uProbeDims; }
void probeFetch(vec3 p, out vec3 A, out vec3 D) {
  vec3 uvw = probeUVW(p);
  vec4 a = texture(tProbeA, uvw);
  A = a.rgb * a.rgb * 4.0;
  D = (texture(tProbeD, uvw).xyz - 0.5) * 4.0;
}
vec3 probeE(vec3 A, vec3 D, vec3 n) { return A * max(0.04, 1.0 + dot(D, n)); }

vec3 perturb(vec3 N, vec3 p, vec2 uv, vec3 tn) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N), dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float m = max(dot(T, T), dot(B, B));
  if (m < 1e-20) return N;
  float inv = inversesqrt(m);
  return normalize(mat3(T * inv, B * inv, N) * tn);
}

const vec2 POISSON[8] = vec2[](vec2(-0.613, 0.617), vec2(0.170, -0.040), vec2(-0.299, -0.792), vec2(0.645, 0.493),
  vec2(-0.651, -0.220), vec2(0.421, -0.773), vec2(-0.075, 0.913), vec2(0.958, -0.170));
float sunShadow(vec3 p, vec3 ng) {
  if (uShadowOn < 0.5) return 1.0;
  float ndl = dot(ng, uSunDir);
  vec3 q = p + ng * uShadowTexel * (1.5 + 2.0 * (1.0 - abs(ndl)));
  vec4 sc = uShadowMat * vec4(q, 1.0);
  if (any(lessThan(sc.xy, vec2(0.0))) || any(greaterThan(sc.xy, vec2(1.0)))) return 1.0;
  float a = hash12(gl_FragCoord.xy + fract(uTime * 7.0) * 97.0) * 6.2831853;
  mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a));
  float s = 0.0; float rad = 1.3 / float(textureSize(tShadow, 0).x);
  for (int i = 0; i < 8; i++) s += step(sc.z - 0.0004, texture(tShadow, sc.xy + R * POISSON[i] * rad).r);
  return s / 8.0;
}

float D_GGX(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159265 * d * d); }
float V_Smith(float NoV, float NoL, float a) { float k = a * 0.5; return 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k)); }
vec3 F_Schlick(vec3 f0, float VoH) { return f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0); }
vec3 envBRDF(vec3 f0, float r, float NoV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022); const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 rr = r * c0 + c1; float a004 = min(rr.x * rr.x, exp2(-9.28 * NoV)) * rr.x + rr.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + rr.zw; return f0 * AB.x + AB.y;
}
vec3 lightSpec(vec3 N, vec3 V, vec3 L, float a, vec3 f0) {
  vec3 H = normalize(V + L); float NoL = max(dot(N, L), 0.0), NoV = max(dot(N, V), 1e-3), NoH = max(dot(N, H), 0.0);
  return D_GGX(NoH, a) * V_Smith(NoV, NoL, a) * F_Schlick(f0, max(dot(V, H), 0.0)) * 3.14159265;
}
vec2 wproj(vec3 p, vec3 n) { vec3 a = abs(n); return a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? vec2(p.z, p.y) : p.xy); }

void main() {
  vec3 Ng = normalize(vNormal);
  if (uTwoSided > 0.5 && !gl_FrontFacing) Ng = -Ng;
  vec2 uvT = uAtlas > 0.5 ? vUv : vUv / uScale;
  vec4 A = texture(tAlb, uvT);
  float alpha = 1.0;
  if (uAlphaTest > 0.5 && A.a < 0.5) discard;
  if (uBlend > 0.5 && uWater < 0.5) { alpha = A.a; if (alpha < 0.01) discard; }
  vec3 alb = A.rgb * uTint * vCol.rgb;
  vec4 P = texture(tNrm, uvT);
  vec3 tn = vec3(P.rg * 2.0 - 1.0, 0.0); tn.z = sqrt(max(0.0, 1.0 - dot(tn.xy, tn.xy)));
  vec3 N = perturb(Ng, vWorld, uvT, tn);
  float rough = clamp(P.b * uRough, 0.04, 1.0);
  if (uWater > 0.5) {
    // still puddle: faint wind undulation + rings from drips
    vec2 g = (texture(tNoise, vWorld.xz * 0.35 + uTime * 0.004).rg - 0.5) * 0.05;
    for (int i = 0; i < 8; i++) {
      vec4 d = uDrips[i]; if (d.z <= 0.0) continue;
      vec2 dv = vWorld.xz - d.xy; float r = length(dv) + 1e-4;
      float t = mod(uTime + d.w, d.z);
      float front = t * 0.42;
      float env = exp(-t * 1.6) * smoothstep(0.0, 0.03, front) * exp(-abs(r - front) * 14.0);
      g += dv / r * cos((r - front) * 70.0) * env * 0.5;
    }
    N = normalize(vec3(-g.x, 1.0, -g.y));
    alpha = clamp(vCol.a, 0.0, 1.0) * 0.92;
    rough = 0.03;
  }

  // ---- procedural weathering in world space
  vec2 w2 = wproj(vWorld, Ng);
  vec4 n1 = texture(tNoise, w2 * 0.06);
  vec4 n2 = texture(tNoise, w2 * 0.27 + 0.37);
  float vert = 1.0 - abs(Ng.y);
  alb *= 1.0 + (n1.r - 0.5) * 1.3 * uMacro + (n2.g - 0.5) * 0.4 * uMacro;
  float h = vWorld.y - vAux;
  float grime = uGrime * (1.0 - smoothstep(0.0, 0.35 + 1.1 * n2.r, h)) * (0.35 + 0.65 * vert);
  grime = max(grime, uGrime * 0.5 * smoothstep(0.55, 0.85, n1.g) * (1.0 - vert));
  alb *= mix(vec3(1.0), vec3(0.42, 0.37, 0.30), clamp(grime, 0.0, 1.0));
  float st = texture(tNoise, vec2(w2.x * 0.23, w2.y * 0.012 + n1.r * 0.05)).b;
  float streak = uStreak * vert * smoothstep(0.45, 0.95, st) * (0.5 + 0.5 * n2.g);
  alb *= mix(vec3(1.0), vec3(0.55, 0.47, 0.38), clamp(streak, 0.0, 1.0));
  float moss = uMoss * smoothstep(0.52, 0.72, n1.g * 0.7 + n2.r * 0.45) * (0.4 + 0.6 * max(Ng.y, 0.0) + 0.6 * (1.0 - smoothstep(0.0, 0.8, h)));
  alb = mix(alb, vec3(0.055, 0.07, 0.025) * (0.7 + 0.6 * n2.a), clamp(moss, 0.0, 0.85));
  rough = mix(rough, 0.95, clamp(grime + moss, 0.0, 1.0) * 0.6);
  float wet = uWet * smoothstep(0.55, 0.62, n1.b * 0.6 + n2.r * 0.5) * step(0.7, Ng.y);
  alb *= 1.0 - 0.35 * wet; rough = mix(rough, 0.05, wet);
  alb = clamp(alb, 0.0, 0.95);
  if (uWater > 0.5) { alb = vec3(0.012, 0.012, 0.010); }

  vec3 V = normalize(cameraPosition - vWorld);
  float NoV = max(dot(N, V), 1e-3);
  vec3 f0 = mix(vec3(0.04), alb, uMetal);
  vec3 dif = alb * (1.0 - uMetal);
  float a = rough * rough;

  // ---- indirect (baked)
  vec3 pA, pD;
  probeFetch(vWorld + Ng * 0.3 + V * 0.05, pA, pD);
  vec3 irr;
  if (uLM > 0.5) {
    vec3 lm = decodeLM(vUvl);
    irr = lm * (probeE(pA, pD, N) / probeE(pA, pD, Ng));
  } else irr = probeE(pA, pD, N);
  irr = mix(vec3(0.03, 0.028, 0.026), irr, uGI);
  vec3 indirect = dif * irr;
  vec3 R = reflect(-V, N);
  vec3 env = probeE(pA, pD, R) * mix(1.0, 0.6, rough);
  vec3 spec = envBRDF(f0, rough, NoV) * env * mix(0.3, 1.0, uGI);
  // standing water: a dark mirror. Artistic reflectance floor so puddles read at walking angles.
  if (uWater > 0.5) spec = max(envBRDF(f0, rough, NoV), vec3(0.08)) * env * 0.7 * mix(0.3, 1.0, uGI);

  // ---- direct sun
  float NoL = dot(N, uSunDir);
  vec3 direct = vec3(0.0);
  if (NoL > 0.0 && dot(Ng, uSunDir) > -0.05) {
    float sh = sunShadow(vWorld, Ng);
    vec3 E = uSunColor * uSunIntensity * sh * NoL;
    direct += E * (dif + lightSpec(N, V, uSunDir, max(a, 0.02), f0));
  }
  // ---- flashlight
  if (uFlash > 0.0) {
    vec3 Lf = uFlashPos - vWorld; float d2 = dot(Lf, Lf); Lf *= inversesqrt(d2);
    float c = dot(-Lf, uFlashDir);
    float cone = smoothstep(0.80, 0.97, c) * 0.75 + smoothstep(0.55, 0.85, c) * 0.25;
    cone *= 0.85 + 0.15 * sin(acos(clamp(c, -1.0, 1.0)) * 60.0);
    float nl = max(dot(N, Lf), 0.0);
    vec3 E = vec3(1.0, 0.93, 0.82) * uFlash * cone * nl / (d2 + 0.25);
    direct += E * (dif + lightSpec(N, V, Lf, max(a, 0.05), f0));
  }
  // ---- fire
  if (uFireCol.r > 0.0) {
    vec3 Lp = uFirePos - vWorld; float d2 = dot(Lp, Lp); Lp *= inversesqrt(d2);
    float nl = max(dot(N, Lp), 0.0);
    direct += uFireCol * nl / (d2 + 0.5) * dif;
  }
  // ---- roof glazing seen from inside: dirty translucent panes
  vec3 emit = vec3(0.0);
  if (uEmissive > 0.5) {
    float cs = max(0.0, dot(normalize(vec3(0.0, 1.0, 0.0) + Ng * -0.3), uSunDir));
    emit = uRoofTau * A.rgb * (skyRadiance(vec3(0.0, 1.0, 0.0)) * 0.9 + uSunColor * uSunIntensity * cs) * (0.8 + 0.4 * vCol.a);
    dif = vec3(0.0); indirect = vec3(0.0); direct = vec3(0.0); spec *= 0.3;
  }
  oDirect = vec4(direct + spec + emit, alpha);
  if (uDbg == 1) oDirect.rgb = vec3(sunShadow(vWorld, Ng));
  if (uDbg == 2) { vec4 sc = uShadowMat * vec4(vWorld, 1.0); oDirect.rgb = fract(sc.xyz * vec3(20.0, 20.0, 50.0)); }
  if (uDbg == 3) oDirect.rgb = alb;
  if (uDbg == 4 && uWater > 0.5) oDirect = vec4(4.0, 0.0, 0.0, 1.0);
  oIndirect = vec4(indirect, alpha);
  float refl = clamp((1.0 - rough) * (1.0 - rough) * 1.2 - 0.1, 0.0, 0.85) * (1.0 - uEmissive);
  if (uWater > 0.5) refl = 1.0;
  oNormal = vec4(encodeN(N), rough, refl) ;
  if (uBlend > 0.5) oNormal.a = alpha;
}`;


// dirty window glass: premultiplied, drawn into the G-buffer after opaques
const GLASS_FRAG = /* glsl */`
precision highp float; precision highp sampler3D; precision highp sampler2DShadow;
layout(location = 0) out vec4 oDirect;
layout(location = 1) out vec4 oIndirect;
layout(location = 2) out vec4 oNormal;
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec2 vUvl; in vec4 vCol; in float vAux;
uniform sampler2D tNoise; uniform sampler3D tProbeA, tProbeD; uniform sampler2D tShadow;
uniform mat4 uShadowMat; uniform float uShadowTexel; uniform float uShadowOn;
uniform vec3 uProbeMin; uniform vec3 uProbeDims; uniform float uProbeStep; uniform float uTime, uGI;
${SKY_GLSL}
${COMMON_GLSL}
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorld);
  if (dot(N, V) < 0.0) N = -N;
  vec2 w2 = abs(N.x) > abs(N.z) ? vWorld.zy : vWorld.xy;
  vec4 n1 = texture(tNoise, w2 * 0.35), n2 = texture(tNoise, w2 * 1.3 + 0.2);
  float dirt = clamp(vCol.a * (0.45 + 0.9 * n1.r) * (0.75 + 0.5 * n2.a) + (1.0 - smoothstep(0.0, 0.5, fract(vWorld.y * 0.0) )) * 0.0, 0.0, 1.0);
  float NoV = max(dot(N, V), 0.0);
  float F = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
  vec3 uvw = ((vWorld + N * 0.3 - uProbeMin) / uProbeStep + 0.5) / uProbeDims;
  vec4 pa = texture(tProbeA, uvw); vec3 A = pa.rgb * pa.rgb * 4.0;
  vec3 D = (texture(tProbeD, uvw).xyz - 0.5) * 4.0;
  vec3 amb = A * max(0.05, 1.0 + dot(D, N)) + A * max(0.05, 1.0 - dot(D, N));
  // sun through/onto the grime layer (strong forward scattering)
  vec4 sc = uShadowMat * vec4(vWorld - uSunDir * 0.05, 1.0);
  float sh = 1.0;
  if (uShadowOn > 0.5 && all(greaterThan(sc.xy, vec2(0.0))) && all(lessThan(sc.xy, vec2(1.0)))) sh = step(sc.z - 0.0006, texture(tShadow, sc.xy).r);
  float fwd = pow(max(dot(-V, uSunDir), 0.0), 6.0);
  vec3 sunL = uSunColor * uSunIntensity * sh * abs(dot(N, uSunDir)) * (0.35 + 2.5 * fwd);
  vec3 tint = vCol.rgb * vec3(0.75, 0.72, 0.62);
  vec3 scatter = tint * (amb * 0.5 + sunL) * dirt;
  vec3 R = reflect(-V, N);
  vec3 refl = (R.y > 0.0 ? skyRadiance(R) : amb * 0.5) * F;
  float alpha = clamp(dirt * 0.85 + F * 0.5, 0.0, 0.95);
  oDirect = vec4(scatter + refl * (1.0 - dirt * 0.6), alpha);
  oIndirect = vec4(0.0, 0.0, 0.0, alpha);
  oNormal = vec4(0.0, 0.0, 0.0, alpha);
}`;

// depth-only shader for the sun shadow map (handles cutouts + sway)
const SHADOW_VERT = /* glsl */`
in vec4 col4; uniform float uTime; uniform float uSway; out vec2 vUv;
void main() {
  vec3 p = position;
  if (uSway > 0.0) { float w = col4.a * uSway; float ph = uTime * 1.7 + p.x * 0.35 + p.z * 0.21; p += vec3(sin(ph) * 0.035, sin(ph * 1.3 + 1.0) * 0.012, cos(ph * 0.8) * 0.05) * w; }
  vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const SHADOW_FRAG = /* glsl */`
precision highp float; layout(location = 0) out vec4 o; in vec2 vUv;
uniform sampler2D tAlb; uniform float uAlphaTest, uScale, uAtlas;
void main() { if (uAlphaTest > 0.5 && texture(tAlb, uAtlas > 0.5 ? vUv : vUv / uScale).a < 0.5) discard; o = vec4(1.0); }`;

// split a batch's triangles into spatial cells for frustum culling
function splitBatch(b, cell) {
  const groups = new Map();
  for (let i = 0; i < b.idx.length; i += 3) {
    const a = b.idx[i], c = b.idx[i + 1], d = b.idx[i + 2];
    const cx = (b.pos[3 * a] + b.pos[3 * c] + b.pos[3 * d]) / 3, cz = (b.pos[3 * a + 2] + b.pos[3 * c + 2] + b.pos[3 * d + 2]) / 3;
    const k = Math.floor(cx / cell) + ',' + Math.floor(cz / cell);
    let g = groups.get(k); if (!g) groups.set(k, g = []);
    g.push(a, c, d);
  }
  const out = [];
  for (const idx of groups.values()) {
    const remap = new Map(); const ord = [];
    const ni = new Uint32Array(idx.length);
    for (let i = 0; i < idx.length; i++) { let r = remap.get(idx[i]); if (r === undefined) { r = ord.length; remap.set(idx[i], r); ord.push(idx[i]); } ni[i] = r; }
    const n = ord.length;
    const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), U = new Float32Array(n * 2), U2 = new Float32Array(n * 2), C = new Float32Array(n * 4), X = new Float32Array(n);
    ord.forEach((v, j) => {
      P.set(b.pos.slice(3 * v, 3 * v + 3), 3 * j); Nn.set(b.nrm.slice(3 * v, 3 * v + 3), 3 * j);
      U.set(b.uv.slice(2 * v, 2 * v + 2), 2 * j); U2.set(b.uv2.slice(2 * v, 2 * v + 2), 2 * j);
      C.set(b.col.slice(4 * v, 4 * v + 4), 4 * j); X[j] = b.aux[v];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('uvl', new THREE.BufferAttribute(U2, 2));
    g.setAttribute('col4', new THREE.BufferAttribute(C, 4));
    g.setAttribute('aux', new THREE.BufferAttribute(X, 1));
    g.setIndex(new THREE.BufferAttribute(ni, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    out.push(g);
  }
  return out;
}

const TWO_SIDED = new Set(['flags', 'fabric', 'fabric_red', 'fabric_blue', 'green_metal', 'white_paint', 'roof_glass', 'foliage', 'grate', 'paper', 'cardboard']);

export function createWorld(B, tex, shared) {
  const group = new THREE.Group();
  const meshes = [];
  for (const b of B.batches.values()) {
    const mk = b.baseMat || b.mat;
    const M = MATS[mk];
    if (M.special === 'glass') {
      const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: GLASS_FRAG,
        uniforms: Object.assign({}, shared, { uSway: { value: 0 } }), side: THREE.DoubleSide, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
      for (const g of splitBatch(b, 18)) { const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.userData.castShadow = false; m.userData.shadowMat = mat; m.renderOrder = 3; group.add(m); meshes.push(m); }
      continue;
    }
    if (M.special === 'water') {
      const uniforms = Object.assign({}, shared, {
        tAlb: { value: tex.noise }, tNrm: { value: tex.noise }, uScale: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
        uRough: { value: 0.03 }, uMetal: { value: 0 }, uGrime: { value: 0 }, uMoss: { value: 0 }, uStreak: { value: 0 }, uMacro: { value: 0 }, uWet: { value: 0 },
        uLM: { value: 0 }, uAtlas: { value: 0 }, uAlphaTest: { value: 0 }, uEmissive: { value: 0 }, uDecal: { value: 1 }, uTwoSided: { value: 0 },
        uBlend: { value: 1 }, uSway: { value: 0 }, uWater: { value: 1 },
      });
      const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
        blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
      for (const g of splitBatch(b, 18)) { const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.userData.castShadow = false; m.userData.shadowMat = mat; m.renderOrder = 2; group.add(m); meshes.push(m); }
      continue;
    }
    if (M.special) continue;
    const T = tex.textures[M.tex];
    const uniforms = Object.assign({}, shared, {
      tAlb: { value: T.a }, tNrm: { value: T.n },
      uScale: { value: M.scale }, uTint: { value: new THREE.Vector3(...M.tint) },
      uRough: { value: M.rough }, uMetal: { value: M.metal }, uGrime: { value: M.grime }, uMoss: { value: M.moss },
      uStreak: { value: M.streak }, uMacro: { value: M.macro }, uWet: { value: M.wet },
      uLM: { value: b.lm ? 1 : 0 }, uAtlas: { value: M.atlas || mk === 'mural' || (b.decal && mk !== 'grate') ? 1 : 0 },
      uAlphaTest: { value: M.alphaTest ? 1 : 0 }, uEmissive: { value: M.emissive === 'roof' ? 1 : 0 },
      uDecal: { value: b.decal ? 1 : 0 }, uTwoSided: { value: TWO_SIDED.has(mk) ? 1 : 0 }, uBlend: { value: M.blend ? 1 : 0 },
      uSway: { value: M.sway ? 1 : 0 },
    });
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms,
      side: TWO_SIDED.has(mk) ? THREE.DoubleSide : THREE.FrontSide,
      transparent: !!M.blend, depthWrite: !M.blend,
    });
    if (b.decal || M.blend) { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4; }
    if (M.blend) {
      mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.SrcAlphaFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
      // keep the surface's own reflectivity (G-buffer alpha) under decals
      mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
    }
    const shadowMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG,
      uniforms: { tAlb: uniforms.tAlb, uAlphaTest: uniforms.uAlphaTest, uScale: uniforms.uScale, uAtlas: uniforms.uAtlas, uSway: uniforms.uSway, uTime: shared.uTime },
      side: THREE.DoubleSide,
    });
    for (const g of splitBatch(b, 18)) {
      const m = new THREE.Mesh(g, mat);
      m.matrixAutoUpdate = false;
      m.userData.shadowMat = shadowMat;
      m.userData.castShadow = !b.decal && !M.blend;
      m.renderOrder = M.blend ? 2 : b.decal ? 1 : 0;
      group.add(m); meshes.push(m);
    }
  }
  return { group, meshes };
}

// shared uniforms for all world materials
export function sharedUniforms(bake, probeTex, lmTex, noise, skyU) {
  return Object.assign({
    tNoise: { value: noise }, tLM: { value: lmTex },
    tProbeA: { value: probeTex.A }, tProbeD: { value: probeTex.D },
    tShadow: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowTexel: { value: 0.02 }, uShadowOn: { value: 1 },
    uProbeMin: { value: new THREE.Vector3(...bake.probes.min) }, uProbeDims: { value: new THREE.Vector3(...bake.probes.dims) }, uProbeStep: { value: bake.probes.step },
    uGI: { value: 1 }, uTime: { value: 0 },
    uFlashPos: { value: new THREE.Vector3() }, uFlashDir: { value: new THREE.Vector3(0, 0, -1) }, uFlash: { value: 0 },
    uFirePos: { value: new THREE.Vector3() }, uFireCol: { value: new THREE.Vector3() },
    uRoofTau: { value: SKY.roofTau }, uDbg: { value: 0 },
    uWater: { value: 0 }, uDrips: { value: [...Array(8)].map(() => new THREE.Vector4(0, 0, 0, 0)) },
  }, skyU);
}

// probe volume -> two RGBA8 3D textures
export function probeTextures(buf, dims) {
  const n = dims[0] * dims[1] * dims[2];
  const u8 = new Uint8Array(buf);
  const mk = (off) => {
    const t = new THREE.Data3DTexture(u8.subarray(off, off + n * 4), dims[0], dims[1], dims[2]);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 1; t.needsUpdate = true; return t;
  };
  return { A: mk(0), D: mk(n * 4) };
}

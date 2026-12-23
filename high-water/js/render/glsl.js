// GLSL shared by the passes.
import { SETUP } from '../map/island.js';
export const f = (x) => { const s = String(+(+x).toFixed(6)); return s.includes('.') || s.includes('e') ? s : s + '.0'; };

export const COMMON = /* glsl */`
vec2 octWrap(vec2 v) { return (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
vec2 encodeN(vec3 n) { n /= (abs(n.x) + abs(n.y) + abs(n.z)); n.xy = n.z >= 0.0 ? n.xy : octWrap(n.xy); return n.xy; }
vec3 decodeN(vec2 f) { vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y)); float t = clamp(-n.z, 0.0, 1.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec3 hash32(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
float ign(vec2 p, float fr) { p += fr * 5.588238; return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

// the ground: tHeight = exact metre samples (R32F), tGeo = the same filtered with grass cover (RGBA16F: height, grass, wood, sky light)
export const GROUND = /* glsl */`
uniform highp sampler2D tHeight; uniform sampler2D tGeo;
float hAt(ivec2 q) { return texelFetch(tHeight, clamp(q, ivec2(0), ivec2(640)), 0).r; }
float groundH(vec2 xz) { vec2 q = clamp(xz + 320.0, vec2(0.0), vec2(639.999)); ivec2 i = ivec2(q); vec2 t = q - vec2(i); // same diagonal split as the mesh
  float a = hAt(i), b = hAt(i + ivec2(1, 0)), c = hAt(i + ivec2(0, 1)), d = hAt(i + ivec2(1, 1)); return t.x + t.y < 1.0 ? a + (b - a) * t.x + (c - a) * t.y : d + (c - d) * (1.0 - t.x) + (b - d) * (1.0 - t.y); }
vec2 geoUV(vec2 xz) { return (xz + 320.5) / 641.0; }
`;

// the tide: a tilted plane, higher downwind
export const SEA = /* glsl */`
uniform vec4 uSea; // level, wind x * setup, wind z * setup, highest level reached
float seaAt(vec2 xz) { return uSea.x + dot(uSea.yz, xz) * (1.0 - smoothstep(330.0, 900.0, length(xz))); }
`;
export const seaVec = (level, wind, high, out) => out.set(level, wind[0] * SETUP, wind[1] * SETUP, high);

// indirect light in the air: a coarse volume that follows the ground, and fine bricks round the buildings
export const PROBE = /* glsl */`
uniform sampler3D tPrbA, tPrbD, tFineA, tFineD; uniform highp sampler2D tBrick; uniform vec4 uPrb, uFine; // uPrb: nx, nz, layers, step | uFine: bricks across, down, layers, used
void probeFetch(vec3 p, out vec3 A, out vec3 D) {
  if (uFine.w > 0.5) { ivec2 c = ivec2(floor((p.xz + 320.0) / 8.0)); if (c.x >= 0 && c.y >= 0 && c.x < 80 && c.y < 80) { vec4 b = texelFetch(tBrick, c, 0); float ly = (p.y - b.z) / b.w; if (b.w > 0.0 && ly < uFine.z) {
    vec2 lp = (p.xz + 320.0) - vec2(c) * 8.0; vec3 uvw = vec3((b.xy * 9.0 + lp + 0.5) / (uFine.xy * 9.0), (clamp(ly, 0.0, uFine.z - 1.0) + 0.5) / uFine.z); vec4 a = texture(tFineA, uvw); A = a.rgb; D = (texture(tFineD, uvw).xyz - 0.5) * 4.0; return; } } }
  float h = p.y - texture(tGeo, geoUV(p.xz)).r; float w = sqrt(clamp((h - 0.4) / 22.0, 0.0, 1.0)) * (uPrb.z - 1.0);
  vec3 uvw = vec3(((p.xz + 320.0) / uPrb.w + 0.5) / uPrb.xy, (w + 0.5) / uPrb.z); A = texture(tPrbA, uvw).rgb; D = (texture(tPrbD, uvw).xyz - 0.5) * 4.0;
}
vec3 probeE(vec3 A, vec3 D, vec3 n) { return A * max(0.06, 1.0 + dot(D, n)); }
`;

// sun shadows: two moving cascades round the player and one fixed map of the whole island
export const SHADOW = /* glsl */`
uniform highp sampler2D tSh0, tSh1, tShS; uniform mat4 uSh0, uSh1, uShS; uniform vec4 uShI0, uShI1, uShIS; uniform float uShOn; // info: texel (m), depth range (m), 1/w, 1/h
const vec2 DISK[16] = vec2[](vec2(-0.942, -0.399), vec2(0.945, -0.768), vec2(-0.094, -0.929), vec2(0.344, 0.293), vec2(-0.915, 0.457), vec2(-0.815, -0.879), vec2(-0.382, 0.276), vec2(0.974, 0.756),
  vec2(0.443, -0.975), vec2(0.537, -0.473), vec2(-0.264, -0.418), vec2(0.791, 0.190), vec2(-0.241, 0.997), vec2(-0.814, 0.914), vec2(0.199, 0.786), vec2(0.143, -0.141));
bool inBox(vec3 s, float m) { return s.x > m && s.y > m && s.x < 1.0 - m && s.y < 1.0 - m && s.z < 1.0; }
float pcfS(vec3 p, vec3 ng, vec3 L, mat2 R, int n) { vec3 q = p + ng * uShIS.x * (1.0 + 2.5 * (1.0 - abs(dot(ng, L)))); vec3 s = (uShS * vec4(q, 1.0)).xyz; if (!inBox(s, 0.0005)) return 1.0; float s1 = 0.0; for (int i = 0; i < n; i++) s1 += step(s.z - 0.12 / uShIS.y, textureLod(tShS, s.xy + R * DISK[i] * uShIS.zw * 1.5, 0.0).r); return s1 / float(n); }
float shadowStatic(vec3 p) { vec3 s = (uShS * vec4(p, 1.0)).xyz; return inBox(s, 0.0005) ? step(s.z - 0.25 / uShIS.y, textureLod(tShS, s.xy, 0.0).r) : 1.0; }
// penumbrae widen with the distance from whatever casts the shadow; shMin: never sharper than this (m)
float shMin = 0.0;
float shadowSoft(vec3 p, vec3 ng, vec3 L, float rnd) {
  if (uShOn < 0.5) return 1.0; float a = rnd * 6.2831853; mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a)); float sl = 1.0 - abs(dot(ng, L));
  vec3 q = p + ng * uShI0.x * (1.4 + 2.6 * sl); vec3 s = (uSh0 * vec4(q, 1.0)).xyz;
  if (inBox(s, 0.02 + 0.03 * rnd)) {
    float bias = 0.014 / uShI0.y, zb = 0.0, nb = 0.0; float inv = uShI0.z / uShI0.x; for (int i = 0; i < 6; i++) { float d = textureLod(tSh0, s.xy + R * DISK[i * 2] * 0.13 * inv, 0.0).r; if (d < s.z - bias) { zb += d; nb += 1.0; } }
    if (nb < 0.5) return 1.0; float dist = max(0.0, (s.z - zb / nb) * uShI0.y); float rad = clamp(dist * 0.011, max(uShI0.x * 0.9, shMin), 0.20) * inv; float o = 0.0; for (int i = 0; i < 10; i++) o += step(s.z - bias, textureLod(tSh0, s.xy + R * DISK[i] * rad, 0.0).r); return o / 10.0;
  }
  q = p + ng * uShI1.x * (1.4 + 2.6 * sl); s = (uSh1 * vec4(q, 1.0)).xyz;
  if (inBox(s, 0.01 + 0.03 * rnd)) { float o = 0.0; for (int i = 0; i < 8; i++) o += step(s.z - 0.05 / uShI1.y, textureLod(tSh1, s.xy + R * DISK[i] * uShI1.zw * 1.6, 0.0).r); return o / 8.0; }
  return pcfS(p, ng, L, R, 6);
}
// the player's own hands: is the spot where they stand in the sun? their body's shadow is left out of this
float shadowHand(vec3 eye, vec3 L, float rnd) { if (uShOn < 0.5) return 1.0; vec3 s = (uSh1 * vec4(eye + L * 0.6, 1.0)).xyz; float o = 0.0; for (int i = 0; i < 8; i++) o += step(s.z - 0.05 / uShI1.y, textureLod(tSh1, s.xy + DISK[i] * uShI1.zw * 2.0, 0.0).r); return o / 8.0; }
`;

// broken cloud passing in front of the sun: soft patches of shade that travel with the wind. uDrift: metres travelled x, z, strength
export const CLOUDS = /* glsl */`
uniform vec4 uDrift;
float cloudSun(vec3 p) { vec2 q = p.xz - uSunDir.xz / max(uSunDir.y, 0.1) * p.y - uDrift.xy; float n = textureLod(tNoise, q * 0.00125, 0.0).r * 0.62 + textureLod(tNoise, q * 0.0041 + 0.37, 0.0).g * 0.30 + textureLod(tNoise, q * 0.013, 0.0).g * 0.08; return 1.0 - uDrift.z * smoothstep(0.50, 0.60, n); }
`;

export const BRDF = /* glsl */`
float D_GGX(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159265 * d * d); }
float V_Smith(float NoV, float NoL, float a) { float k = a * 0.5; return 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k)); }
vec3 lightSpec(vec3 N, vec3 V, vec3 L, float a, vec3 f0) { vec3 H = normalize(V + L); float NoL = max(dot(N, L), 0.0), NoV = max(dot(N, V), 1e-3), NoH = max(dot(N, H), 0.0); return D_GGX(NoH, a) * V_Smith(NoV, NoL, a) * (f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * 3.14159265; }
vec3 envBRDF(vec3 f0, float r, float NoV) { const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022), c1 = vec4(1.0, 0.0425, 1.04, -0.04); vec4 rr = r * c0 + c1; float a004 = min(rr.x * rr.x, exp2(-9.28 * NoV)) * rr.x + rr.y; vec2 AB = vec2(-1.04, 1.04) * a004 + rr.zw; return f0 * AB.x + AB.y; }
`;

// the sky blurred by roughness, in an octahedral strip. row 0 sharp .. 4 fully rough
export const ENV_ROWS = 5, ENV_T = 128;
export const ENV = /* glsl */`
uniform sampler2D tEnv;
vec3 envLook(vec3 d, float rough) { vec2 o = encodeN(d) * 0.5 + 0.5; o = (o * ${f(ENV_T - 4)} + 2.0) / ${f(ENV_T)}; float lr = clamp(rough, 0.0, 1.0) * ${f(ENV_ROWS - 1)}, r0 = floor(lr), r1 = min(r0 + 1.0, ${f(ENV_ROWS - 1)});
  return stormGrade(mix(textureLod(tEnv, vec2(o.x, (r0 + o.y) / ${f(ENV_ROWS)}), 0.0).rgb, textureLod(tEnv, vec2(o.x, (r1 + o.y) / ${f(ENV_ROWS)}), 0.0).rgb, lr - r0)); }
`;

// air: thin haze over everything, thicker low down and when the storm closes in
export const AIR = /* glsl */`
uniform vec4 uFog; // density, height falloff, base height, sun glow
float fogT(vec3 e, vec3 d, float L) { float k = uFog.y * d.y; float a = uFog.x * exp(-uFog.y * (e.y - uFog.z)); float s = abs(k) > 1e-4 ? (1.0 - exp(-k * L)) / k : L; return exp(-min(a * s, 40.0)); }
vec3 fogCol(vec3 d) { vec3 h = normalize(vec3(d.x, max(d.y, 0.0) * 0.4 + 0.035, d.z)); float mu = max(dot(d, uSunDir), 0.0); return envLook(h, 0.55) * 0.78 + sunE() * (0.055 * pow(mu, 6.0) + 0.10 * pow(mu, 40.0)) * uFog.w; }
`;

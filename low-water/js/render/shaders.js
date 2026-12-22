// GLSL shared by every surface: the physically based world shader, dirty glass
// and the depth-only shader used for the shadow maps.
import { SKY_GLSL } from '../core/sky.js';
import { POOL, WATER_Y } from '../scene/layout.js';

const f = (x) => { const s = String(+x.toFixed(5)); return s.includes('.') ? s : s + '.0'; };

export const COMMON_GLSL = /* glsl */`
vec2 octWrap(vec2 v) { return (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
vec2 encodeN(vec3 n) { n /= (abs(n.x) + abs(n.y) + abs(n.z)); n.xy = n.z >= 0.0 ? n.xy : octWrap(n.xy); return n.xy; }
vec3 decodeN(vec2 f) { vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y)); float t = clamp(-n.z, 0.0, 1.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 hash32(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
float ign(vec2 p, float fr) { p += fr * 5.588238; return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

export const PROBE_GLSL = /* glsl */`
uniform sampler3D tProbeA, tProbeD;
uniform vec3 uProbeMin; uniform vec3 uProbeDims; uniform float uProbeStep;
void probeFetch(vec3 p, out vec3 A, out vec3 D) {
  // ceilings and the gallery slab are thinner than a probe cell: keep each storey to its own layers (3.30 below, 4.05 above)
  if (p.x > -26.3 && p.x < 26.6 && p.z > 6.0 && p.z < 19.9) p.y = p.y < (p.z > 11.3 ? 3.65 : 3.9) ? min(p.y, 3.3) : max(p.y, 4.05);
  vec3 uvw = ((p - uProbeMin) / uProbeStep + 0.5) / uProbeDims;
  vec4 a = texture(tProbeA, uvw);
  A = a.rgb;
  D = (texture(tProbeD, uvw).xyz - 0.5) * 4.0;
}
vec3 probeE(vec3 A, vec3 D, vec3 n) { return A * max(0.06, 1.0 + dot(D, n)); }
`;

// two cached sun shadow maps: the building, and the yard in front of it
export const SHADOW_GLSL = /* glsl */`
uniform sampler2D tShadow, tShadowB; uniform mat4 uShadowMat, uShadowMatB; uniform vec4 uShadowInfo, uShadowInfoB; uniform float uShadowOn;
const vec2 DISK[16] = vec2[](vec2(-0.942, -0.399), vec2(0.945, -0.768), vec2(-0.094, -0.929), vec2(0.344, 0.293), vec2(-0.915, 0.457), vec2(-0.815, -0.879), vec2(-0.382, 0.276), vec2(0.974, 0.756),
  vec2(0.443, -0.975), vec2(0.537, -0.473), vec2(-0.264, -0.418), vec2(0.791, 0.190), vec2(-0.241, 0.997), vec2(-0.814, 0.914), vec2(0.199, 0.786), vec2(0.143, -0.141));
bool inB(vec3 p) { return p.x > uShadowInfo.z; }
float shTap(bool b, vec2 uv) { return b ? textureLod(tShadowB, uv, 0.0).r : textureLod(tShadow, uv, 0.0).r; }
float shadowHard(vec3 p) {
  if (uShadowOn < 0.5) return 1.0;
  bool b = inB(p); vec3 sc = ((b ? uShadowMatB : uShadowMat) * vec4(p, 1.0)).xyz;
  if (any(lessThan(sc.xy, vec2(0.0))) || any(greaterThan(sc.xy, vec2(1.0)))) return 1.0;
  return step(sc.z - 0.05 / (b ? uShadowInfoB.y : uShadowInfo.y), shTap(b, sc.xy));
}
// percentage-closer soft shadows: the penumbra widens with distance from the occluder
float shadowSoft(vec3 p, vec3 ng, vec3 L, float rnd) {
  if (uShadowOn < 0.5) return 1.0;
  bool b = inB(p); vec4 info = b ? uShadowInfoB : uShadowInfo; // x: texel (m), y: depth range (m)
  float ndl = abs(dot(ng, L));
  vec3 q = p + ng * info.x * (1.2 + 2.2 * (1.0 - ndl));
  vec3 sc = ((b ? uShadowMatB : uShadowMat) * vec4(q, 1.0)).xyz;
  if (any(lessThan(sc.xy, vec2(0.0))) || any(greaterThan(sc.xy, vec2(1.0)))) return 1.0;
  float inv = 1.0 / (info.x * float(textureSize(tShadow, 0).x)); // metres -> uv
  float bias = 0.012 / info.y; float a = rnd * 6.2831853; mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a));
  float zb = 0.0, nb = 0.0;
  for (int i = 0; i < 8; i++) { float d = shTap(b, sc.xy + R * DISK[i * 2] * 0.16 * inv); if (d < sc.z - bias) { zb += d; nb += 1.0; } }
  if (nb < 0.5) return 1.0;
  float dist = max(0.0, (sc.z - zb / nb) * info.y);
  float rad = clamp(dist * 0.0125, info.x * 0.8, 0.20) * inv;
  float s = 0.0;
  for (int i = 0; i < 12; i++) s += step(sc.z - bias, shTap(b, sc.xy + R * DISK[i] * rad));
  return s / 12.0;
}
`;

// pool water helpers: which points are under water, caustics below and light thrown up by the surface
export const WATER_GLSL = /* glsl */`
uniform float uWaterY, uTime;
const vec4 POOLR = vec4(${f(POOL.x0)}, ${f(POOL.x1)}, ${f(POOL.z0)}, ${f(POOL.z1)});
bool inPool(vec2 xz) { return xz.x > POOLR.x && xz.x < POOLR.y && xz.y > POOLR.z && xz.y < POOLR.w; }
float caustic(vec2 p, float t) {
  vec2 q = mod(p * 2.4, 6.2831853) - 250.0; vec2 i = q; float c = 1.0;
  for (int n = 0; n < 4; n++) { float tt = t * (1.0 - 3.5 / float(n + 1)); i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x)); c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / 0.005), q.y / (cos(i.y + tt) / 0.005))); }
  c = 1.17 - pow(c / 4.0, 1.4); return pow(abs(c), 8.0);
}
`;

export const VERT = /* glsl */`
#ifdef MODEL
  in vec4 iTint; uniform vec3 uBoxMin, uBoxSize; uniform vec4 uUvr;
#else
  in vec2 uvl; in vec4 col4; in float aux;
#endif
uniform float uTime; uniform float uSway;
out vec3 vWorld; out vec3 vNormal; out vec2 vUv; out vec2 vUvl; out vec4 vCol; out float vAux;
void main() {
#ifdef MODEL
  vec3 lp = uBoxMin + position.xyz * uBoxSize;
  vec3 p = (instanceMatrix * vec4(lp, 1.0)).xyz;
  vNormal = normalize(mat3(instanceMatrix) * normal);
  vUv = mix(uUvr.xy, uUvr.zw, uv); vUvl = vec2(0.0); vCol = vec4(iTint.rgb, clamp(length(normal) * 2.0 - 1.0, 0.0, 1.0)); vAux = instanceMatrix[3].y;
  float w = uSway * clamp(lp.y / max(uBoxMin.y + uBoxSize.y, 0.01), 0.0, 1.0); w *= w;
  float hh = (p.y - vAux);
#else
  vec3 p = position; vNormal = normal; vUv = uv; vUvl = uvl; vCol = col4; vAux = aux;
  float w = col4.a * uSway; float hh = 0.4;
#endif
  if (uSway > 0.0) {
    float ph = uTime * 1.3 + p.x * 0.35 + p.z * 0.21;
    float gust = 0.6 + 0.4 * sin(uTime * 0.31 + p.x * 0.05);
    p += vec3(sin(ph) + 0.35 * sin(ph * 2.7 + p.y * 3.0), 0.25 * sin(ph * 1.3 + 1.0), cos(ph * 0.8) + 0.3 * cos(ph * 3.1 + p.y * 2.0)) * 0.035 * w * gust * min(hh, 3.0);
  }
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;

export const FRAG = /* glsl */`
precision highp float; precision highp sampler3D; precision highp sampler2DShadow;
layout(location = 0) out vec4 oDirect;
layout(location = 1) out vec4 oIndirect;
layout(location = 2) out vec4 oNormal;
layout(location = 3) out vec4 oSpec;
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec2 vUvl; in vec4 vCol; in float vAux;

uniform sampler2D tAlb, tNrm, tNoise, tLM, tLMc;
#ifdef LAYER
uniform sampler2D tAlb2, tNrm2; uniform vec4 uLayer; uniform vec3 uLayerTint; // scale, amount, softness, height weight
#endif
#ifdef TILE
uniform vec4 uTile, uTileB; uniform vec3 uTileC1, uTileC2, uTileC3, uGrout; uniform vec4 uAccent; // w h grout bond | missing rough tilt lane
#endif
uniform float uScale; uniform vec3 uTint; uniform float uRough, uMetal, uGrime, uMoss, uStreak, uMacro, uWet, uPom, uNrmK;
uniform float uGI, uFrame, uSingle, uClipY; uniform vec3 uEye;
uniform vec3 uFlashPos, uFlashDir; uniform float uFlash; uniform sampler2D tFlashSh; uniform mat4 uFlashMat;
uniform vec3 uFirePos, uFireCol; uniform sampler2D tFireSh; uniform mat4 uFireMat[6]; uniform float uRoofTau; uniform int uDbg;
${SKY_GLSL}
${COMMON_GLSL}
${PROBE_GLSL}
${SHADOW_GLSL}
${WATER_GLSL}

float D_GGX(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159265 * d * d); }
float V_Smith(float NoV, float NoL, float a) { float k = a * 0.5; return 0.25 / ((NoV * (1.0 - k) + k) * (NoL * (1.0 - k) + k)); }
vec3 lightSpec(vec3 N, vec3 V, vec3 L, float a, vec3 f0) {
  vec3 H = normalize(V + L); float NoL = max(dot(N, L), 0.0), NoV = max(dot(N, V), 1e-3), NoH = max(dot(N, H), 0.0);
  return D_GGX(NoH, a) * V_Smith(NoV, NoL, a) * (f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * 3.14159265;
}
// the flame is a wide, restless source: soft edges that sway
float fireVis(vec3 p, vec3 n, float rnd) {
  vec3 d = p + n * 0.04 - uFirePos, a = abs(d); float m = max(a.x, max(a.y, a.z)); if (m < 0.44) return 1.0; if (m > 23.0) return 0.0;
  int f = a.x >= m ? (d.x > 0.0 ? 0 : 1) : a.y >= m ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5);
  vec4 c = uFireMat[f] * vec4(p + n * 0.04, 1.0); vec2 q = c.xy / c.w * 0.5 + 0.5; q += vec2(sin(uTime * 9.0), sin(uTime * 7.3 + 2.0)) * 0.004;
  vec2 o = vec2(f % 3, f / 3); float s = 0.0; float z0 = m - 0.05 - m * 0.012;
  for (int i = 0; i < 6; i++) { float r = sqrt((float(i) + 0.5) / 6.0) * 0.016, t = float(i) * 2.39996 + rnd * 6.2831853; vec2 u = clamp(q + vec2(cos(t), sin(t)) * r, 0.002, 0.998);
    float z = texture(tFireSh, (u + o) / vec2(3.0, 2.0)).r; z = 2.0 * 24.0 * 0.42 / (24.42 - (2.0 * z - 1.0) * 23.58); s += step(z0, z); }
  float hr = length(d.xz); s *= 1.0 - 0.72 * smoothstep(1.7, 0.35, hr) * smoothstep(-0.35, -0.9, d.y); // the drum shades the floor round its foot
  return s / 6.0;
}
vec2 wproj(vec3 p, vec3 n) { vec3 a = abs(n); return a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? vec2(p.z, p.y) : p.xy); }

void main() {
  if (vWorld.y < uClipY) discard;
  vec3 Ng = normalize(vNormal);
#ifdef TWOSIDED
#ifndef CROWN
  if (!gl_FrontFacing) Ng = -Ng;
#endif
#endif
  vec3 V = normalize(uEye - vWorld); float viewD = length(uEye - vWorld);
#if defined(ATLAS) || defined(MODEL)
  vec2 uvT = vUv; float uvS = 1.0;
#else
  vec2 uvT = vUv / uScale; float uvS = 1.0 / uScale;
#endif
  // tangent frame from screen derivatives
  vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld); vec2 du1 = dFdx(uvT), du2 = dFdy(uvT);
  vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1);
  vec3 Tg = dp2p * du1.x + dp1p * du2.x, Bg = dp2p * du1.y + dp1p * du2.y;
  float mm = max(dot(Tg, Tg), dot(Bg, Bg)); float im = mm > 1e-20 ? inversesqrt(mm) : 0.0;
  Tg *= im; Bg *= im;
  vec2 w2 = wproj(vWorld, Ng);
  vec4 n1 = texture(tNoise, w2 * 0.06);
  vec4 n2 = texture(tNoise, w2 * 0.27 + 0.37);
  float vert = 1.0 - abs(Ng.y);
  float cav = 1.0; // micro occlusion

#ifdef POM
  if (uPom > 0.0 && viewD < 9.0) {
    vec3 vt = vec3(dot(V, normalize(Tg)), dot(V, normalize(Bg)), max(dot(V, Ng), 0.12));
    float depth = uPom * uvS * (1.0 - smoothstep(5.0, 9.0, viewD));
    vec2 stepv = -vt.xy / vt.z * depth; const int NS = 14; float jit = ign(gl_FragCoord.xy, uFrame) ;
    float prevH = 0.0, prevZ = 0.0; vec2 uvc = uvT; vec2 best = uvT;
    for (int i = 0; i <= NS; i++) {
      float z = (float(i) + jit) / float(NS); vec2 q = uvT + stepv * z; float h = 1.0 - (textureGrad(tAlb, q, du1, du2).a - 0.157) * 1.186;
      if (h <= z) { float a = (prevH - prevZ), b = (z - h); best = mix(uvc, q, a / max(a + b, 1e-4)); break; }
      prevH = h; prevZ = z; uvc = q; best = q;
    }
    uvT = best;
  }
  vec4 A = textureGrad(tAlb, uvT, du1, du2); vec4 Pk = textureGrad(tNrm, uvT, du1, du2);
#else
  vec4 A = texture(tAlb, uvT); vec4 Pk = texture(tNrm, uvT);
#endif
  float alpha = 1.0;
#ifdef CUTOUT
  // keep thin leaves from vanishing with distance
  { vec2 ts = vec2(textureSize(tAlb, 0)); vec2 dx = du1 * ts, dy = du2 * ts; float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); A.a *= 1.0 + lod * 0.25; }
#ifdef CROWN
  A.a *= smoothstep(0.08, 0.34, abs(dot(normalize(cross(dp1, dp2)), V)) + 0.22 * (ign(gl_FragCoord.yx, uFrame) - 0.5)); // cards seen edge-on would smear into streaks
#endif
  if (A.a < 0.42 + 0.16 * (ign(gl_FragCoord.xy, uFrame) - 0.5)) discard;
#endif
#ifdef BLEND
  alpha = A.a; if (alpha < 0.01) discard;
#endif
  vec3 alb = A.rgb * uTint * vCol.rgb;
  vec2 tn = (Pk.rg * 2.0 - 1.0) * uNrmK;
  float rough = clamp(Pk.b * uRough, 0.04, 1.0);
  float metal = uMetal;
#ifdef MODEL
  tn.y = -tn.y; metal = max(0.0, Pk.a * 2.0 - 1.0);
#endif
#ifdef LEAF
  metal = 0.0; alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 0.70); // scans of picked leaves are more vivid than leaves on the tree
#ifdef CROWN
#ifdef MODEL
  alb *= 0.65 + 0.35 * vCol.a; cav *= 0.45 + 0.55 * vCol.a;
#endif
#endif
#endif

#ifdef TILE
  // ---- glazed tiles laid one by one: every tile has its own tone and tilt, some have dropped off
  {
    vec2 sz = uTile.xy; vec2 q = vUv / sz; if (uTile.w > 0.5) q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 id = floor(q), fr = fract(q); vec2 dm = min(fr, 1.0 - fr) * sz; float e = min(dm.x, dm.y);
    float fw = max(length(dFdx(vUv)), length(dFdy(vUv))) * 0.75 + 1e-5;
    float g = uTile.z; vec3 h3 = hash32(id + 17.0); vec3 h4 = hash32(id * 1.7 + 91.0);
    float far = smoothstep(0.25, 0.9, fw / min(sz.x, sz.y));
    float grout = 1.0 - smoothstep(g * 0.5 - fw, g * 0.5 + fw, e); float cover = clamp(g * (sz.x + sz.y) / (sz.x * sz.y), 0.0, 1.0);
    grout = mix(grout, cover, far);
    // glaze colour
    vec3 col = mix(uTileC1, uTileC2, h3.x * h3.x) * (0.93 + 0.14 * h3.y);
    float yT = (floor(q.y) + 0.5) * sz.y; if (uAccent.y > uAccent.x && vWorld.y > uAccent.x && vWorld.y < uAccent.y) col = uTileC3 * (0.85 + 0.3 * h3.y);
    if (uTileB.w > 0.5) { // painted swimming lanes
      vec2 c = (id + 0.5) * sz; float wx = c.x, wz = c.y; float lz = mod(wz + 7.0, 2.3) - 1.15;
      float line = step(abs(lz), 0.13) * step(-19.6, wx) * step(wx, 10.4); float cross_ = step(abs(lz), 0.55) * (step(abs(wx + 19.5), 0.13) + step(abs(wx - 10.3), 0.13));
      if (line + cross_ > 0.5) col = uTileC3 * (0.8 + 0.4 * h3.y);
    }
    // hairline cracks across a few tiles
    float ca = h4.x * 3.14159; vec2 cd = (fr - 0.5) * sz; float cr = abs(dot(cd, vec2(cos(ca), sin(ca))) + (h4.y - 0.5) * sz.x * 0.4 + (texture(tNoise, vUv * 1.7).a - 0.5) * 0.02);
    float crack = step(h4.z, 0.045) * (1.0 - smoothstep(0.0004, 0.0010 + fw, cr)) * (1.0 - far);
    // dropped tiles, in clusters
    float cl = texture(tNoise, (id * sz) * 0.09 + 0.11).r * 0.65 + texture(tNoise, (id * sz) * 0.5).g * 0.35;
    float miss = step(1.0 - uTileB.x, cl * 0.8 + h4.y * 0.22 + vCol.a * 0.35);
    float tl_ = 1.0 - grout; float dirt = clamp(0.35 + 0.9 * (n1.g * 0.6 + n2.r * 0.55 - 0.45), 0.0, 1.0);
    vec3 grc = uGrout * (0.55 + 0.6 * n2.r);
    vec3 cT = mix(col * mix(1.0, 0.72, dirt), grc, grout); cT = mix(cT, cT * 0.5, crack);
    float edgeB = (1.0 - smoothstep(0.0, 0.003 + fw, e - g * 0.5)) * tl_ * (1.0 - far);
    vec2 bev = (dm.x < dm.y ? vec2(sign(fr.x - 0.5), 0.0) : vec2(0.0, sign(fr.y - 0.5))) * edgeB * 0.6;
    vec2 tilt = (h3.yz - 0.5) * uTileB.z * (1.0 - far);
    float wav = (texture(tNoise, vUv * 3.1 + h3.xy).a - 0.5) * 0.05;
    vec2 tnT = (tilt + wav) * tl_ + bev + tn * 0.35 * grout;
    float rT = mix(uTileB.y + 0.35 * dirt * dirt + 0.05 * h3.z, 0.9, max(grout, crack));
    // what is left where a tile fell off: mortar bed with the ghost of the grid
#ifdef LAYER
    vec4 A2 = texture(tAlb2, vUv / uLayer.x); vec4 P2 = texture(tNrm2, vUv / uLayer.x);
    vec3 cM = A2.rgb * uLayerTint * (0.75 + 0.5 * n2.g) * (0.55 + 0.45 * smoothstep(0.0, 0.012, e)); vec2 tnM = (P2.rg * 2.0 - 1.0) * 1.2; float rM = 0.92;
#else
    vec3 cM = grc; vec2 tnM = tn; float rM = 0.9;
#endif
    miss *= 1.0 - far * 0.5;
    alb = mix(cT, cM, miss) * vCol.rgb; tn = mix(tnT, tnM, miss); rough = mix(rT, rM, miss);
    cav *= 1.0 - 0.45 * miss * (1.0 - smoothstep(0.0, 0.02, e)) - 0.35 * grout * tl_;
    // the tile frame is the surface uv frame
  }
#elif defined(LAYER)
  // ---- paint / render flaking off to what is underneath
  {
    vec2 uv2 = vUv / uLayer.x; vec4 A2 = texture(tAlb2, uv2); vec4 P2 = texture(tNrm2, uv2);
    float wear = n1.r * 0.62 + n2.g * 0.30 + texture(tNoise, w2 * 1.1).g * 0.16 + (A2.a - A.a) * uLayer.w + vCol.a * 0.5;
    float m = smoothstep(1.0 - uLayer.y - uLayer.z, 1.0 - uLayer.y + uLayer.z, wear);
    float edge = m * (1.0 - m) * 4.0;
    alb = mix(alb, A2.rgb * uLayerTint * vCol.rgb, m); tn = mix(tn, (P2.rg * 2.0 - 1.0) * 1.1, m); rough = mix(rough, P2.b, m);
    alb *= 1.0 - 0.42 * edge; cav *= 1.0 - 0.3 * edge;
    vec2 gr = vec2(dFdx(m), dFdy(m)); vec2 d1 = vec2(length(dp1), length(dp2)) + 1e-5; // lip of the flake catches light
    tn += (abs(du1.x) > abs(du1.y) ? vec2(sign(du1.x) * gr.x / d1.x, sign(du2.y) * gr.y / d1.y) : vec2(sign(du2.x) * gr.y / d1.y, sign(du1.y) * gr.x / d1.x)) * 0.0016 * (1.0 - smoothstep(3.0, 14.0, viewD));
  }
#endif
  float tl = dot(tn, tn); if (tl > 0.9) { tn *= sqrt(0.9 / tl); tl = 0.9; }
  vec3 N = im > 0.0 ? normalize(Tg * tn.x + Bg * tn.y + Ng * sqrt(1.0 - tl)) : Ng;

  // ---- weathering: quiet and only where it would really collect
  float h = vWorld.y - vAux;
  alb *= 1.0 + (n1.r - 0.5) * 0.55 * uMacro + (n2.g - 0.5) * 0.22 * uMacro;
  float grime = uGrime * (1.0 - smoothstep(0.0, 0.10 + 0.55 * n2.r, h)) * vert;
  grime += uGrime * 0.45 * smoothstep(0.5, 0.8, n1.g) * (1.0 - vert);
  alb *= mix(vec3(1.0), vec3(0.48, 0.45, 0.40), clamp(grime, 0.0, 1.0));
  float st = texture(tNoise, vec2(w2.x * 0.31, w2.y * 0.010 + n1.r * 0.05)).b;
  float streak = uStreak * vert * smoothstep(0.62, 0.98, st) * (0.35 + 0.65 * n2.g);
  alb *= mix(vec3(1.0), vec3(0.62, 0.56, 0.47), clamp(streak, 0.0, 1.0));
  float moss = uMoss * smoothstep(0.55, 0.74, n1.g * 0.7 + n2.r * 0.45) * (0.35 + 0.65 * max(Ng.y, 0.0) + 0.7 * (1.0 - smoothstep(0.0, 0.7, h)));
  moss = clamp(moss, 0.0, 0.9);
  alb = mix(alb, vec3(0.048, 0.058, 0.018) * (0.6 + 0.9 * n2.a), moss);
  rough = mix(rough, 0.95, clamp(grime * 0.6 + moss, 0.0, 1.0));
  float wetv = uWet * n1.b * 0.0;
  { // standing damp on level floors: a film first, then puddles
    float w = smoothstep(0.50, 0.70, n1.g * 0.55 + texture(tNoise, w2 * 0.13 + 0.7).r * 0.5 + (0.5 - Pk.b) * 0.1) * step(0.75, Ng.y) * uWet;
    float pud = smoothstep(0.55, 0.85, w);
    alb *= 1.0 - 0.45 * w; rough = mix(rough, 0.22, w * 0.7); rough = mix(rough, 0.03, pud); N = normalize(mix(N, Ng, max(w * 0.4, pud * 0.985)));
    metal *= 1.0 - pud; wetv = pud;
  }
  // ---- the pool keeps its own tide marks
  float under = 0.0;
  if (vWorld.y < 0.05 && inPool(vWorld.xz + Ng.xz * 0.12)) {
    float n = n2.r - 0.5; float d = vWorld.y - uWaterY;
    float line1 = exp(-pow((d - 0.03 - n * 0.02) / 0.05, 2.0)), line2 = exp(-pow((d - 0.42 - n * 0.05) / 0.035, 2.0));
    float slime = smoothstep(0.42 + n * 0.3, -0.10, d);
    alb = mix(alb, alb * vec3(0.42, 0.44, 0.30) + vec3(0.004, 0.006, 0.001), slime * 0.85);
    alb = mix(alb, vec3(0.045, 0.045, 0.022), line1 * 0.8 * vert); alb = mix(alb, vec3(0.30, 0.27, 0.20), line2 * 0.45 * vert);
    float damp = smoothstep(0.35 + n * 0.25, 0.0, d); rough = mix(rough, 0.25, damp * 0.7); alb *= 1.0 - 0.35 * damp;
    under = smoothstep(0.0, -0.01, d);
    float silt = under * max(Ng.y, 0.0) * smoothstep(0.25, 0.65, n1.r * 0.6 + n2.r * 0.5 + (-1.0 - vWorld.y) * 0.12); alb = mix(alb, vec3(0.055, 0.048, 0.026) * (0.7 + 0.6 * n2.a), silt * 0.8);
  }
  alb = clamp(alb, 0.0, 0.92);

  float NoV = max(dot(N, V), 1e-3);
  vec3 f0 = mix(vec3(0.04), alb, metal);
  if (wetv > 0.0) f0 = mix(f0, vec3(0.03), wetv);
#ifdef CROWN
  f0 = vec3(0.008); rough = 0.85;
#endif
  vec3 dif = alb * (1.0 - metal);
  // widen the lobe where normals alias
  { vec3 dn = fwidth(N); rough = sqrt(clamp(rough * rough + min(dot(dn, dn) * 0.35, 0.22), 0.0, 1.0)); }
  float a = max(rough * rough, 0.002);

  // ---- baked indirect light
  vec3 pA, pD;
  probeFetch(vWorld + Ng * 0.3 + V * 0.05, pA, pD);
  vec3 irr;
#ifdef LM
  vec3 lm = texture(tLM, vUvl).rgb; lm *= lm * 4.0 * texture(tLMc, vUvl).rgb;
  irr = lm * clamp(probeE(pA, pD, N) / probeE(pA, pD, Ng), 0.4, 1.9);
#else
  irr = probeE(pA, pD, N);
  #ifdef LEAF
  irr = mix(irr, pA, 0.5);
  #endif
#endif
  irr = mix(vec3(0.03, 0.028, 0.026), irr, uGI) * cav;
  vec3 indirect = dif * irr;

  // ---- sun
  float rnd = ign(gl_FragCoord.xy, uFrame);
  float NoL = dot(N, uSunDir);
  vec3 direct = vec3(0.0); vec3 sunE = uSunColor * uSunIntensity;
#ifdef LEAF
  { float sh = shadowSoft(vWorld, Ng * sign(dot(Ng, uSunDir)), uSunDir, rnd); float back = max(-NoL, 0.0) * 0.75 + 0.18;
  #ifdef THICK
    back *= 0.4;
  #endif
    direct += sunE * sh * (dif * max(NoL, 0.0) * 0.85 + dif * vec3(1.05, 1.05, 0.5) * back);
  #ifndef CROWN
    if (NoL > 0.0) direct += sunE * sh * min(lightSpec(N, V, uSunDir, max(a, 0.16), vec3(0.03)), vec3(0.25)) * smoothstep(0.0, 0.3, dot(N, V)) * NoL;
  #endif
  }
#else
  if (NoL > 0.0 && dot(Ng, uSunDir) > -0.05) {
    float sh = shadowSoft(vWorld, Ng, uSunDir, rnd) * smoothstep(-0.05, 0.08, dot(Ng, uSunDir));
    vec3 E = sunE * sh * NoL;
    if (under > 0.5 && sh > 0.0) { float dp = uWaterY - vWorld.y; E *= exp(-dp * 3.0 * vec3(0.9, 0.35, 0.45)) * (0.35 + 2.4 * caustic(vWorld.xz + uSunDir.xz * dp * 0.8, uTime * 0.55) * smoothstep(0.0, 0.25, dp) + 0.5 * (1.0 - smoothstep(0.0, 0.25, dp))); }
    float asun = sqrt(a * a + 0.00008);
    direct += E * (dif + lightSpec(N, V, uSunDir, max(asun, 0.004), f0));
  }
#endif
  // ---- sunlight thrown back up by the water on to walls and ceilings
  if (vWorld.y > uWaterY && vWorld.x < 26.5 && vWorld.z < 11.5) {
    vec3 Lr = vec3(uSunDir.x, -uSunDir.y, uSunDir.z); float nl = dot(N, Lr);
    float t = (vWorld.y - uWaterY) / uSunDir.y;
    if (nl > 0.0 && t < 40.0) {
      vec3 q = vWorld + Lr * t; vec2 e2 = min(q.xz - POOLR.xz, POOLR.yw - q.xz); float in_ = smoothstep(0.0, 0.3 + t * 0.03, min(e2.x, e2.y)) * smoothstep(1.6, 0.8, q.x);
      if (in_ > 0.0) { float sh = shadowHard(q + vec3(0.0, 0.03, 0.0)); if (sh > 0.0) { float c = caustic(q.xz * 0.55 + vWorld.y * 0.05, uTime * 0.42); direct += dif * sunE * nl * in_ * 0.16 * mix(c * 3.2, 0.8, smoothstep(6.0, 26.0, t) * 0.7); } }
    }
  }
  // ---- flashlight with its own shadow
  if (uFlash > 0.0) {
    vec3 Lf = uFlashPos - vWorld; float d2 = dot(Lf, Lf); Lf *= inversesqrt(d2);
    float c = dot(-Lf, uFlashDir);
    float cone = smoothstep(0.86, 0.985, c) * 0.8 + smoothstep(0.70, 0.90, c) * 0.2;
    if (cone > 0.0) {
      vec4 sc = uFlashMat * vec4(vWorld + Ng * 0.015, 1.0); sc.xyz /= sc.w; float sh = 0.0; float an = rnd * 6.2831853; mat2 R = mat2(cos(an), sin(an), -sin(an), cos(an));
      for (int i = 0; i < 6; i++) sh += step(sc.z - 0.0006, texture(tFlashSh, sc.xy + R * DISK[i * 2] * 0.0035).r); sh /= 6.0;
      cone *= 0.9 + 0.1 * sin(acos(clamp(c, -1.0, 1.0)) * 70.0);
      float nl = max(dot(N, Lf), 0.0);
      vec3 E = vec3(1.0, 0.95, 0.87) * uFlash * cone * nl * sh / (d2 + 0.25);
      direct += E * (dif + lightSpec(N, V, Lf, max(a, 0.02), f0));
    }
  }
  // ---- fire
  if (uFireCol.r > 0.0) {
    vec3 Lp = uFirePos - vWorld; float d2 = dot(Lp, Lp); if (d2 < 220.0) { Lp *= inversesqrt(d2);
    float fv = dot(Ng, Lp) > -0.1 ? fireVis(vWorld, Ng, rnd) : 0.0; if (fv > 0.0) direct += fv * uFireCol * max(dot(N, Lp), 0.0) / (d2 + 0.4) * (dif + lightSpec(N, V, Lp, max(a, 0.05), f0)) * smoothstep(220.0, 60.0, d2); }
  }
  vec3 emit = vec3(0.0);
#ifdef ROOFGLASS
  { float cs = max(0.0, dot(normalize(vec3(0.0, 1.0, 0.0) + Ng * -0.3), uSunDir)); float sh = shadowHard(vWorld - Ng * 0.15);
    emit = uRoofTau * A.rgb * 1.6 * (vec3(0.33, 0.43, 0.575) + sunE * cs * (0.25 + 0.75 * sh)) * (0.55 + 0.9 * vCol.a) * (0.6 + 0.8 * n2.r);
    dif = vec3(0.0); indirect = vec3(0.0); direct = vec3(0.0); rough = 0.25; }
#endif
#ifdef EMISSIVE
  emit = A.rgb * vCol.rgb * EMISSIVE; 
#endif
  if (uSingle > 0.5) { // forward variant for mirror and reflection captures
    vec3 R = reflect(-V, N); vec3 env = probeE(pA, pD, R);
    vec3 F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - NoV, 5.0);
    oDirect = vec4(direct + indirect + emit + env * F * 0.7, 1.0); oIndirect = vec4(0.0); oNormal = vec4(0.0); oSpec = vec4(0.0); return;
  }
  oDirect = vec4(direct + emit, alpha);
  oIndirect = vec4(indirect, alpha);
  oNormal = vec4(encodeN(N), rough, alpha);
  oSpec = vec4(f0 * mix(1.0, cav, 0.6), alpha);
#ifdef BLEND
  oNormal.a = alpha;
#endif
  if (uDbg == 1) { oDirect.rgb = alb; oIndirect.rgb = vec3(0.0); oSpec.rgb = vec3(0.0); }
  if (uDbg == 2) { oDirect.rgb = irr; oIndirect.rgb = vec3(0.0); oSpec.rgb = vec3(0.0); }
  if (uDbg == 3) { oDirect.rgb = N * 0.5 + 0.5; oIndirect.rgb = vec3(0.0); oSpec.rgb = vec3(0.0); }
  if (uDbg == 4) { oDirect.rgb = vec3(rough); oIndirect.rgb = vec3(0.0); oSpec.rgb = vec3(0.0); }
}`;

// dirty window glass: premultiplied, drawn over the opaque scene
export const GLASS_FRAG = /* glsl */`
precision highp float; precision highp sampler3D; precision highp sampler2DShadow;
layout(location = 0) out vec4 oDirect;
layout(location = 1) out vec4 oIndirect;
layout(location = 2) out vec4 oNormal;
layout(location = 3) out vec4 oSpec;
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec2 vUvl; in vec4 vCol; in float vAux;
uniform sampler2D tNoise; uniform vec3 uEye; uniform float uTime, uGI, uClipY;
${SKY_GLSL}
${COMMON_GLSL}
${PROBE_GLSL}
${SHADOW_GLSL}
void main() {
  if (vWorld.y < uClipY) discard;
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEye - vWorld);
  if (dot(N, V) < 0.0) N = -N;
  vec2 w2 = abs(N.x) > abs(N.z) ? vWorld.zy : vWorld.xy;
  vec4 n1 = texture(tNoise, w2 * 0.35), n2 = texture(tNoise, w2 * 1.3 + 0.2); float run = texture(tNoise, vec2(w2.x * 0.9, w2.y * 0.03)).b;
  float edge = 0.0;
  float dirt = clamp(vCol.a * (0.35 + 0.8 * n1.r + 0.5 * smoothstep(0.5, 0.9, run)) * (0.7 + 0.6 * n2.a), 0.0, 1.0);
  float NoV = max(dot(N, V), 0.0);
  float F = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
  vec3 A, D; probeFetch(vWorld + N * 0.3, A, D);
  vec3 amb = probeE(A, D, N) * 0.5 + probeE(A, D, -N) * 0.5;
  float sh = shadowHard(vWorld - uSunDir * 0.06); // panes shade themselves in the map, step past them
  float fwd = pow(max(dot(-V, uSunDir), 0.0), 8.0);
  vec3 sunL = uSunColor * uSunIntensity * sh * abs(dot(N, uSunDir)) * (0.22 + 2.2 * fwd);
  vec3 tint = vCol.rgb * vec3(0.80, 0.80, 0.74);
  vec3 scatter = tint * (amb * 0.6 + sunL) * dirt;
  vec3 R = reflect(-V, N + (vec3(n2.a, n1.a, n2.g) - 0.5) * 0.02);
  vec3 refl = (R.y > 0.0 && dot(R, vec3(0.0, 0.0, -1.0)) > 0.0 ? skyRadiance(R) : probeE(A, D, R)) * F;
  float alpha = clamp(dirt * 0.75 + F * 0.5, 0.0, 0.92);
  oDirect = vec4(scatter + refl * (1.0 - dirt * 0.6), alpha);
  oIndirect = vec4(0.0, 0.0, 0.0, alpha);
  oNormal = vec4(0.0);
  oSpec = vec4(0.0, 0.0, 0.0, alpha);
}`;

export const SHADOW_FRAG = /* glsl */`
precision highp float; layout(location = 0) out vec4 o;
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec2 vUvl; in vec4 vCol; in float vAux;
uniform sampler2D tAlb; uniform float uScale;
void main() {
#ifdef CUTOUT
  #if defined(ATLAS) || defined(MODEL)
  if (texture(tAlb, vUv).a < 0.45) discard;
  #else
  if (texture(tAlb, vUv / uScale).a < 0.45) discard;
  #endif
#endif
  o = vec4(1.0);
}`;

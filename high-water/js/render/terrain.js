// The ground, the grass that grows on it and the plants scattered through the grass.
import * as THREE from '../../vendor/three.module.min.js';
import { N, HALF } from '../map/island.js';
import { COMMON, GROUND, PROBE, SEA } from './glsl.js';
import { SKY_GLSL } from '../core/sky.js';
import { still } from './world.js';
import { vnoise3, Rng } from '../core/rng.js';
import { LAYERS, TINT } from './terrain_layers.js';
export { LAYERS };

const half = (v) => THREE.DataUtils.toHalfFloat(v);
export function groundTextures(T, woodland) {
  const n = N * N, hgt = new THREE.DataTexture(T.h, N, N, THREE.RedFormat, THREE.FloatType); hgt.needsUpdate = true;
  const G = new Uint16Array(n * 4), W = [0, 1, 2].map(() => new Uint8Array(n * 4));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, p = 4 * k, S = T.splat; G[p] = half(T.h[k]); G[p + 1] = half(T.grass[k] / 255); G[p + 2] = half(woodland(i - HALF, j - HALF)); G[p + 3] = half(1);
    const rw = S[p + 1] / 255, m = S[p + 3] / 255, add = (l, w) => { W[l >> 2][p + (l & 3)] = Math.min(255, W[l >> 2][p + (l & 3)] + Math.round(w * 255)); }; add(S[p], rw); add(S[p + 2] & 15, (1 - rw) * (1 - m)); add(S[p + 2] >> 4, (1 - rw) * m);
  }
  const mk = (d, type) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  return { tHeight: hgt, tGeo: mk(G, THREE.HalfFloatType), tW: W.map(d => mk(d, THREE.UnsignedByteType)) };
}

const TER_VERT = /* glsl */`
in vec4 iC; uniform vec3 uEye; out vec3 vWorld;
${GROUND}
void main() { vec2 q = iC.xy + position.xz * iC.z; float y = hAt(ivec2(floor(q + 320.5))); vWorld = vec3(q.x, y - position.y * iC.w, q.y); gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`;
export const GROUND_FRAG = /* glsl */`
uniform highp sampler2DArray tGA, tGN; uniform sampler2D tW0, tW1, tW2; uniform float uLScale[12], uLDeep[12], uRelief; uniform vec3 uLTint[12];
struct Gnd { vec3 alb; vec3 n; float rough; float h; };
Gnd groundAt(vec3 P, vec3 Ng, float dist, float rnd) {
  vec2 u = geoUV(P.xz + (vec2(rnd, fract(rnd * 7.31)) - 0.5) * 0.9); vec4 a = texture(tW0, u), b = texture(tW1, u), c = texture(tW2, u); float w[12]; w[0] = a.x; w[1] = a.y; w[2] = a.z; w[3] = a.w; w[4] = b.x; w[5] = b.y; w[6] = b.z; w[7] = b.w; w[8] = c.x; w[9] = c.y; w[10] = c.z; w[11] = c.w;
  float steep = smoothstep(0.74, 0.60, Ng.y); if (steep > 0.0 && w[9] + w[10] < 0.2) { for (int i = 0; i < 12; i++) w[i] *= 1.0 - steep; w[6] += steep; }
  int i0 = 0, i1 = 0, i2 = 0; float w0 = -1.0, w1 = -1.0, w2 = -1.0; for (int i = 0; i < 12; i++) { float v = w[i]; if (v > w0) { w2 = w1; i2 = i1; w1 = w0; i1 = i0; w0 = v; i0 = i; } else if (v > w1) { w2 = w1; i2 = i1; w1 = v; i1 = i; } else if (v > w2) { w2 = v; i2 = i; } }
  vec3 bl = abs(Ng); int ax = bl.y > 0.62 ? 1 : (bl.x > bl.z ? 0 : 2); vec2 p = ax == 1 ? P.xz : ax == 0 ? vec2(P.z, -P.y) : vec2(P.x, -P.y);
  // near the feet the ground has a height of its own: follow the line of sight down into it
  float sinkAt = 0.0; if (uRelief > 0.5 && ax == 1 && dist < 10.0) { vec3 V = (P - uEye) / dist; float fade = smoothstep(10.0, 5.0, dist), wb = w0 / max(w0 + max(w1, 0.0), 0.001), D = mix(uLDeep[i1], uLDeep[i0], wb) * fade, s0 = uLScale[i0], s1 = uLScale[i1]; vec2 ex = dFdx(p), ey = dFdy(p), run = (V + Ng * dot(V, -Ng)).xz / max(dot(V, -Ng), 0.22) * D; float st = 1.0 / uRelief, d = st * rnd * 0.9, pd = 0.0, ph = 0.0; bool two = wb < 0.98;
    for (float k = 0.0; k < uRelief; k += 1.0) { vec2 q = p + run * d; float h = 1.0 - textureGrad(tGA, vec3(q * s0, float(i0)), ex * s0, ey * s0).a; if (two) h = mix(1.0 - textureGrad(tGA, vec3(q * s1, float(i1)), ex * s1, ey * s1).a, h, wb); if (d >= h) { float a = d - h, b = ph - pd; d = mix(d, pd, clamp(a / max(a + b, 0.0001), 0.0, 1.0)); break; } pd = d; ph = h; d = min(d + st, 1.0); }
    p += run * d; sinkAt = d * D; }
  float fine = smoothstep(6.5, 1.6, dist); Gnd g; g.alb = vec3(0.0); g.n = vec3(0.0); g.rough = 0.0; g.h = 0.0; float ws = 0.0; float far = smoothstep(14.0, 60.0, dist);
  for (int k = 0; k < 3; k++) { int L = k == 0 ? i0 : k == 1 ? i1 : i2; float wk = max(k == 0 ? w0 : k == 1 ? w1 : w2, 0.0); if (wk < 0.02) continue; float s = uLScale[L]; vec2 q = p * s; vec2 dx = dFdx(p) * s, dy = dFdy(p) * s; vec4 A = textureGrad(tGA, vec3(q, float(L)), dx, dy), M = textureGrad(tGN, vec3(q, float(L)), dx, dy);
    if (fine > 0.0 && k < 2) { const mat2 R = mat2(3.31, 1.63, -1.63, 3.31); vec4 A3 = textureGrad(tGA, vec3(R * q + 0.17, float(L)), R * dx, R * dy), M3 = textureGrad(tGN, vec3(R * q + 0.17, float(L)), R * dx, R * dy); vec3 mean = textureLod(tGA, vec3(q, float(L)), 9.0).rgb; A.rgb *= mix(vec3(1.0), clamp(A3.rgb / max(mean, vec3(0.01)), 0.35, 2.2), fine * 0.62); A.a = mix(A.a, clamp(A.a + (A3.a - 0.5) * 0.5, 0.0, 1.0), fine * 0.6); M.rg += (M3.rg - 0.5) * 0.75 * fine; }
    if (far > 0.0) { vec4 A2 = textureGrad(tGA, vec3(q * 0.21 + 0.37, float(L)), dx * 0.21, dy * 0.21); A.rgb = mix(A.rgb, A2.rgb, far * 0.55); }
    float kw = wk * mix(0.12 + A.a * 1.6, 1.0, smoothstep(0.98, 1.0, wk)); kw = kw * kw; g.alb += A.rgb * uLTint[L] * kw; g.n += vec3(M.rg * 2.0 - 1.0, 1.0) * kw; g.rough += M.b * kw; g.h += A.a * kw; ws += kw; }
  g.alb /= ws; g.rough /= ws; g.h /= ws; vec2 t = g.n.xy / ws * 1.15; t.y = -t.y; vec3 T = ax == 1 ? vec3(1.0, 0.0, 0.0) : ax == 0 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), B = ax == 1 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0); T = normalize(T - Ng * dot(T, Ng)); B = normalize(B - Ng * dot(B, Ng)); g.n = normalize(T * t.x + B * t.y + Ng); return g;
}
// the green a field turns when you are too far away to see blades
vec3 swardCol(vec2 xz, vec4 n1, vec4 n2) { float d = clamp(n1.g * 0.9 + n2.r * 0.5 - 0.25, 0.0, 1.0); return mix(vec3(0.060, 0.082, 0.020), vec3(0.150, 0.125, 0.045), smoothstep(0.35, 0.85, d)) * (0.75 + 0.5 * n1.r); }
`;
const TER_FRAG = /* glsl */`
precision highp float; precision highp sampler3D; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; in vec3 vWorld; uniform vec3 uEye; uniform sampler2D tNoise, tTLM; uniform float uFrame, uAmb, uGrassR;
${SKY_GLSL}
${COMMON}
${GROUND}
${SEA}
${GROUND_FRAG}
void main() {
  vec3 P = vWorld; float dist = length(uEye - P); ivec2 iq = ivec2(floor(P.xz + 320.5)); vec2 q = clamp(P.xz + 320.0, vec2(1.0), vec2(638.99)); ivec2 i = ivec2(q); vec2 t = q - vec2(i);
  float h00 = hAt(i), h10 = hAt(i + ivec2(1, 0)), h01 = hAt(i + ivec2(0, 1)), h11 = hAt(i + ivec2(1, 1)), hm0 = hAt(i + ivec2(-1, 0)), hm1 = hAt(i + ivec2(-1, 1)), h20 = hAt(i + ivec2(2, 0)), h21 = hAt(i + ivec2(2, 1)), h0m = hAt(i + ivec2(0, -1)), h1m = hAt(i + ivec2(1, -1)), h02 = hAt(i + ivec2(0, 2)), h12 = hAt(i + ivec2(1, 2));
  vec2 g00 = vec2(h10 - hm0, h01 - h0m), g10 = vec2(h20 - h00, h11 - h1m), g01 = vec2(h11 - hm1, h02 - h00), g11 = vec2(h21 - h01, h12 - h10); vec2 g = mix(mix(g00, g10, t.x), mix(g01, g11, t.x), t.y) * 0.5; vec3 Ng = normalize(vec3(-g.x, 1.0, -g.y));
  float rnd = ign(gl_FragCoord.xy, uFrame); Gnd G = groundAt(P, Ng, dist, rnd); vec4 n1 = texture(tNoise, P.xz * 0.021), n2 = texture(tNoise, P.xz * 0.13 + 0.3), geo = texture(tGeo, geoUV(P.xz));
  G.alb *= 0.72 + 0.56 * n1.r; float gr = geo.y, far = smoothstep(uGrassR * 0.55, uGrassR * 1.15, dist); vec3 sw = swardCol(P.xz, n1, n2); float cover = clamp(gr * 1.35, 0.0, 1.0), tuss = 1.0;
  { vec4 f1 = texture(tNoise, P.xz * 0.47), f2 = texture(tNoise, P.xz * 1.73 + 0.2); float e = 0.35, k1 = f1.g * 0.6 + f2.g * 0.4, kx = texture(tNoise, (P.xz + vec2(e, 0.0)) * 0.47).g * 0.6 + texture(tNoise, (P.xz + vec2(e, 0.0)) * 1.73 + 0.2).g * 0.4, kz = texture(tNoise, (P.xz + vec2(0.0, e)) * 0.47).g * 0.6 + texture(tNoise, (P.xz + vec2(0.0, e)) * 1.73 + 0.2).g * 0.4;
    float mid = smoothstep(9.0, 30.0, dist) * cover; sw *= mix(1.0, 0.42 + 1.16 * smoothstep(0.24, 0.74, k1), 0.35 + 0.65 * mid); G.n = normalize(G.n + vec3(k1 - kx, 0.0, k1 - kz) * 2.6 * mid); tuss = mix(1.0, 0.62 + 0.55 * k1, mid); }
  G.alb = mix(G.alb, sw * (0.8 + 0.5 * G.h), cover * mix(mix(0.22, 0.62, smoothstep(2.5, 11.0, dist)), 0.90, far)); G.alb *= 1.0 - 0.38 * cover * (1.0 - smoothstep(4.0, 14.0, dist)); /* between the stems it is dark */ G.n = normalize(mix(G.n, Ng, cover * 0.25)); float cav = tuss * mix(1.0, 0.45 + 0.55 * G.h, 0.75) * (1.0 - 0.38 * cover * (1.0 - far)); G.rough = mix(G.rough, 0.96, cover * 0.7);
  vec3 lm = texture(tTLM, geoUV(P.xz)).rgb; vec3 irr = lm * (0.72 + 0.28 * clamp(dot(G.n, Ng) * 1.2 - 0.2 + (G.n.y - Ng.y) * 0.8, 0.0, 1.3)); irr = stormGrade(irr) * uAmb;
  { float d = P.y - seaAt(P.xz), n = n2.r - 0.5, damp = smoothstep(0.7 + n * 0.6, 0.05, d), rn = uStorm.w * smoothstep(0.3, 0.75, luma(irr) / (0.43 * max(uStorm.z, 0.05))), w = max(damp, rn * 0.8); G.alb *= 1.0 - 0.45 * w; G.rough = mix(G.rough, 0.30 + 0.3 * G.h, w * 0.7); float pud = max(rn, damp * 0.6) * smoothstep(0.52, 0.66, n1.b * 0.35 + n2.g * 0.5 + (0.5 - G.h) * 0.9) * smoothstep(0.93, 0.985, Ng.y) * (1.0 - cover); G.rough = mix(G.rough, 0.06, pud); G.n = normalize(mix(G.n, Ng, pud * 0.94)); G.alb *= 1.0 - 0.35 * pud; }
  o0 = vec4(sqrt(clamp(G.alb, 0.0, 0.9)), 0.0); o1 = vec4(encodeN(G.n) * 0.5 + 0.5, G.rough, 1.0); o2 = vec4(irr * cav, 1.0);
}`;

function chunkGeo(q) { // unit grid with skirts, size q x q cells
  const n = q + 1, P = [], I = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) P.push(i / q, 0, j / q); for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  const skirt = (f) => { const o = P.length / 3; for (let i = 0; i < n; i++) { const [x, z] = f(i / q); P.push(x, 0, z, x, 1, z); } for (let i = 0; i < q; i++) { const a = o + 2 * i; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1); } }; skirt(t => [t, 0]); skirt(t => [t, 1]); skirt(t => [0, t]); skirt(t => [1, t]);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); return g;
}
export class TerrainView {
  constructor(T, tex, arrays, meta, shared, scenes) {
    this.T = T; const C = 32, n = 640 / C; this.ch = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9; for (let b = 0; b <= C; b++) for (let a = 0; a <= C; a++) { const h = T.h[(j * C + b) * N + i * C + a]; lo = Math.min(lo, h); hi = Math.max(hi, h); } this.ch.push({ x: i * C - HALF, z: j * C - HALF, lo, hi, c: new THREE.Vector3(i * C - HALF + 16, (lo + hi) / 2, j * C - HALF + 16), r: Math.hypot(16, 16, (hi - lo) / 2 + 1) }); }
    const scale = LAYERS.map(k => 1 / meta[k].size_m[0]);
    const u = this.u = { ...shared, tGA: { value: arrays.a }, tGN: { value: arrays.n }, tW0: { value: tex.tW[0] }, tW1: { value: tex.tW[1] }, tW2: { value: tex.tW[2] }, uLScale: { value: scale }, uLTint: { value: TINT.map(t => new THREE.Vector3(...t)) }, uLDeep: { value: [0.035, 0.028, 0.035, 0.030, 0.016, 0.050, 0.055, 0.026, 0.040, 0.010, 0.028, 0.035] }, uRelief: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TER_VERT, fragmentShader: TER_FRAG, uniforms: u });
    this.sh = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TER_VERT, fragmentShader: 'void main() {}', uniforms: { tHeight: shared.tHeight, tGeo: shared.tGeo }, side: THREE.DoubleSide, colorWrite: false });
    const geos = [32, 16, 8, 4].map(chunkGeo); this.views = [scenes.main, ...scenes.sh].map((s, v) => geos.map((g0, l) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', g0.attributes.position); g.setIndex(g0.index); const a = new THREE.InstancedBufferAttribute(new Float32Array(this.ch.length * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iC', a); g.instanceCount = 0; const m = still(new THREE.Mesh(g, v ? this.sh : this.mat)); m.renderOrder = v ? 0 : 0.5; s.add(m); return { m, a, g }; }));
  }
  cull(v, fr, eye, bias = 0) { const V = this.views[v], n = [0, 0, 0, 0]; for (const c of this.ch) { let ok = true; for (let p = 0; p < 6; p++) if (fr[p].distanceToPoint(c.c) < -c.r) { ok = false; break; } if (!ok) continue; const d = Math.max(0, Math.hypot(c.c.x - eye.x, c.c.z - eye.z) - 20), l = Math.min(3, (d > 200 ? 3 : d > 110 ? 2 : d > 55 ? 1 : 0) + bias), i = n[l]++, a = V[l].a.array; a[4 * i] = c.x; a[4 * i + 1] = c.z; a[4 * i + 2] = 32; a[4 * i + 3] = 0.25 + l * l * 0.7; } V.forEach((q, l) => { q.g.instanceCount = n[l]; q.m.visible = n[l] > 0; if (n[l]) { q.a.clearUpdateRanges(); q.a.addUpdateRange(0, n[l] * 4); q.a.needsUpdate = true; } }); }
}

// ---- grass: tufts of curved blades that wrap round the player, placed and bent on the graphics card
const GRASS_VERT = /* glsl */`
in vec4 iP; uniform vec3 uEye; uniform float uTime, uSize, uFrame, uFadeIn, uFadeOut, uWidth, uShort; uniform vec4 uWind, uDrift; uniform sampler2D tNoise, tTLM; uniform vec4 uPush[6]; out vec3 vN; out vec3 vCol; out vec3 vIrr; out float vT;
${GROUND}
${SEA}
void main() {
  vec2 o = (iP.xy - 0.5) * uSize; vec2 xz = o + floor((uEye.xz - o) / uSize + 0.5) * uSize; float dist = distance(xz, uEye.xz); vec4 geo = textureLod(tGeo, geoUV(xz), 0.0); float dens = mix(geo.y, smoothstep(0.03, 0.40, geo.y), uShort); vec4 n1 = textureLod(tNoise, xz * 0.021, 0.0), n2 = textureLod(tNoise, xz * 0.13 + 0.3, 0.0);
  float keep = smoothstep(uFadeOut, uFadeOut * 0.72, dist) * smoothstep(uFadeIn * 0.72, uFadeIn, dist + 0.01); float y = groundH(xz);
  if (iP.z > dens * keep || y < seaAt(xz) - 0.35 || max(abs(xz.x), abs(xz.y)) > 316.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float t = position.y, sd = fract(iP.w * 91.7 + position.z * 7.7), a = 6.2831853 * fract(iP.w * 13.13 + position.z * 0.381966), tus = textureLod(tNoise, xz * 0.61 + 0.7, 0.0).g, tall = (0.10 + 0.40 * n2.g * n2.g + 0.30 * smoothstep(0.52, 0.75, n1.g)) * (0.40 + 0.95 * sd) * (0.55 + 0.6 * dens) * (0.75 + 0.25 * keep) * (0.55 + 0.95 * smoothstep(0.30, 0.68, tus)); bool stalk = position.z < 0.5 && fract(iP.w * 57.3) < 0.20 && n1.g > 0.40; if (uShort > 0.5) { stalk = false; tall = (0.028 + 0.055 * sd * (0.5 + tus)) * (0.6 + 0.4 * keep); } if (stalk) tall = tall * 1.25 + 0.17;
  vec2 dir = vec2(cos(a), sin(a)), side = vec2(-dir.y, dir.x); vec2 root = (vec2(fract(sd * 37.1), fract(sd * 71.3)) - 0.5) * 0.24 * mix(uWidth, 1.0, uShort); float lean = 0.18 + 0.75 * fract(sd * 5.7) + 0.5 * uShort;
  float wave = textureLod(tNoise, (xz - uDrift.xy * 0.8) * 0.0105, 0.0).g, roll = smoothstep(0.36, 0.66, wave); float gust = 0.12 + 1.05 * roll + 0.16 * sin(uTime * (2.1 + 1.6 * sd) + sd * 40.0 + xz.x * 1.3) * (0.4 + roll) + 0.05 * sin(uTime * 7.3 + sd * 90.0); vec2 bend = dir * lean * tall * 0.55 + uWind.xy * (0.05 + 0.30 * uWind.z) * gust * tall * 1.5;
  for (int i = 0; i < 6; i++) { vec2 d = xz - uPush[i].xy; float l = length(d); bend += d / max(l, 0.05) * uPush[i].w * smoothstep(uPush[i].z, 0.0, l) * tall * 1.2; }
  float w = position.x * 0.0052 * uWidth * (stalk ? 0.42 + 1.5 * smoothstep(0.62, 0.80, t) * (1.0 - 0.5 * t) : (1.0 - 0.82 * t * t) * (0.75 + 0.6 * sd)); vec3 p = vec3(xz.x + root.x, y - mix(0.03, 0.006, uShort), xz.y + root.y) + vec3(bend.x * t * t, tall * t * (1.0 - 0.28 * t * length(bend) / max(tall, 0.05)), bend.y * t * t) + vec3(side.x, 0.0, side.y) * w;
  vec3 nb = normalize(vec3(-bend.x * t * 1.2 - side.y * position.x * 0.0, 0.9, -bend.y * t * 1.2) + vec3(dir.x, 0.0, dir.y) * 0.55); vN = nb; vT = t; float dry = smoothstep(0.35, 0.85, n1.g * 0.9 + n2.r * 0.5 - 0.25 + (sd - 0.5) * 0.35);
  vCol = uShort > 0.5 ? mix(mix(vec3(0.050, 0.080, 0.018), vec3(0.085, 0.100, 0.030), fract(sd * 23.0)), vec3(0.150, 0.118, 0.058), max(dry * 0.7, step(0.86, fract(sd * 57.0)))) * (0.55 + 0.75 * t) * (0.75 + 0.5 * n1.r) : mix(vec3(0.055, 0.082, 0.018), vec3(0.175, 0.142, 0.052), dry) * (0.75 + 0.5 * n1.r) * (0.50 + 0.80 * t) * (0.80 + 0.4 * fract(sd * 11.0)) * (1.0 + 0.30 * (roll - 0.35) * t); if (stalk) vCol = mix(vCol, vec3(0.235, 0.180, 0.090) * (0.7 + 0.5 * fract(sd * 17.0)), smoothstep(0.35, 0.8, t)); vIrr = textureLod(tTLM, geoUV(xz), 0.0).rgb * (0.38 + 0.62 * t); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const GRASS_FRAG = /* glsl */`
precision highp float; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; in vec3 vN; in vec3 vCol; in vec3 vIrr; in float vT; uniform float uAmb;
${SKY_GLSL}
${COMMON}
void main() { vec3 n = normalize(vN); o0 = vec4(sqrt(vCol * (1.0 - 0.25 * uStorm.w)), 0.5 + 0.5 * 0.7 * vT); o1 = vec4(encodeN(n) * 0.5 + 0.5, mix(0.72, 0.45, uStorm.w), 1.0); o2 = vec4(stormGrade(vIrr) * uAmb, 1.0); }`;
export class Grass {
  constructor(shared, scene) {
    this.rings = []; const mk = (count, blades, seg, size, fin, fout, width, short = 0) => {
      const P = [], I = []; for (let b = 0; b < blades; b++) { const o = P.length / 3; for (let k = 0; k <= seg; k++) { const t = k / seg; if (k === seg) P.push(0, 1, b); else P.push(-1, t, b, 1, t, b); } for (let k = 0; k < seg; k++) { const a = o + 2 * k; if (k === seg - 1) I.push(a, a + 1, a + 2); else I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
      // the tufts are kept in squares, so that those out of sight cost nothing
      const pos = new THREE.BufferAttribute(new Float32Array(P), 3), ix = new THREE.BufferAttribute(new Uint16Array(I), 1), r = new Rng(31 + count), C = 9, cell = Array.from({ length: C * C }, () => []); for (let i = 0; i < count; i++) { const q = [r.next(), r.next(), r.next(), r.next()]; cell[Math.floor(q[1] * C) * C + Math.floor(q[0] * C)].push(...q); }
      const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GRASS_VERT, fragmentShader: GRASS_FRAG, side: THREE.DoubleSide, uniforms: { ...shared, uSize: { value: size }, uFadeIn: { value: fin }, uFadeOut: { value: fout }, uWidth: { value: width }, uShort: { value: short } } });
      const cells = cell.map((A, c) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', pos); g.setIndex(ix); g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.instanceCount = A.length / 4; const m = still(new THREE.Mesh(g, mat)); m.renderOrder = 0.4; scene.add(m); return { m, g, n: A.length / 4, x: ((c % C + 0.5) / C - 0.5) * size, z: ((Math.floor(c / C) + 0.5) / C - 0.5) * size }; }); this.rings.push({ cells, size, fin, fout, r: size / C + 0.9, on: true }); };
    mk(30000, 7, 4, 17, 0.001, 8.5, 1.0); mk(44000, 5, 2, 52, 6.5, 26, 1.9); mk(38000, 4, 1, 156, 22, 78, 5.0); mk(26000, 7, 2, 11, 0.001, 5.4, 0.62, 1);
  }
  set(k) { this.rings.forEach((r, i) => { r.on = k > 0.01 && (k > 0.3 || i < 2) && (i !== 3 || k > 0.7); for (const c of r.cells) c.g.instanceCount = Math.floor(c.n * k); }); }
  cull(fr, eye, T) {
    const s = this._s ||= new THREE.Sphere(); for (const R of this.rings) for (const c of R.cells) { let see = false; if (R.on) { const S = R.size, x0 = c.x + Math.floor((eye.x - c.x) / S + 0.5) * S, z0 = c.z + Math.floor((eye.z - c.z) / S + 0.5) * S; for (let k = 0; k < 9 && !see; k++) { const x = x0 + (k % 3 - 1) * S, z = z0 + (Math.floor(k / 3) - 1) * S, d = Math.hypot(x - eye.x, z - eye.z); if (d > R.fout + R.r || d + R.r < R.fin * 0.7 || Math.abs(x) > 318 || Math.abs(z) > 318) continue; s.center.set(x, T.height(x, z) + 0.2, z); see = true; for (let p = 0; p < 6; p++) if (fr[p].distanceToPoint(s.center) < -R.r) { see = false; break; } } } c.m.visible = see; }
  }
}

// ferns, nettles, tall grass, flowers: scattered by a fixed rule in 8 m squares, only near the player
const WOODY = ['fern_a', 'fern_b', 'fern_c', 'fern_d', 'nettle_a', 'nettle_b', 'fern_b'], FIELD = ['grass_tall_a', 'grass_tall_b', 'grass_tall_c', 'grass_mid_a', 'grass_mid_b', 'dry_b', 'dry_c', 'dry_d', 'dry_e', 'weed_a', 'weed_b', 'weed_c', 'nettle_c', 'dandelion_a', 'dandelion_b', 'dandelion_c', 'dandelion_d', 'celandine_a', 'celandine_b', 'grass_tall_b', 'grass_mid_a', 'dry_c'];
export function scatterPlants(T, woodland, blocked, lib) {
  const out = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); const R = new Rng(4242);
  for (let k = 0; k < 11000; k++) { const x = R.f(-285, 255), z = R.f(-270, 272), i = Math.round(x + HALF), j = Math.round(z + HALF), g = T.grass[j * N + i] / 255, w = woodland(x, z), y = T.height(x, z); const cl = vnoise3(x / 7, 9, z / 7); if (y < 2.4 || g < 0.15 && w < 0.3 || cl < 0.48 || T.slope(x, z) > 0.9 || blocked(x, z, 0.4)) continue; const id = w > 0.35 ? R.pick(WOODY) : R.pick(FIELD); if (!lib.models[id]) continue; const s = R.f(0.8, 1.45); e.set(0, R.f(0, 6.283), 0); q.setFromEuler(e); M.compose(new THREE.Vector3(x, y - 0.03, z), q, new THREE.Vector3(s, s, s)); const c = R.f(0.8, 1.1); out.push({ id, m: M.toArray(), tint: [c, c, c], far: w > 0.35 ? 62 : 46, bake: false }); }
  return out;
}

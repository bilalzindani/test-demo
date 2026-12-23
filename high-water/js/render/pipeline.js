// One frame:  sun shadows -> G-buffer -> ambient occlusion -> light + sky + haze -> sea, glass, smoke -> sun shafts -> anti-aliasing -> bloom, exposure, film curve
// In the lit picture alpha carries the distance along the view axis.
import * as THREE from '../../vendor/three.module.min.js';
import { COMMON, GROUND, PROBE, SHADOW, BRDF, ENV, ENV_ROWS, ENV_T, AIR, SEA, f, CLOUDS } from './glsl.js';
import { SKY_GLSL, SKY } from '../core/sky.js';
import { CAM } from './sea.js';

const FAR_Z = 5000, FS = /* glsl */`out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HEAD = /* glsl */`precision highp float; precision highp sampler3D; layout(location = 0) out vec4 outColor; in vec2 vUv;
${COMMON}
${CAM}
`;
const pass = (frag, uniforms, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false, ...o });
export const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }, o));

const GTAO = /* glsl */`
uniform highp sampler2D tDepth; uniform sampler2D tN; uniform float uRadius, uFrame; uniform vec2 uRes;
void main() {
  float d = texture(tDepth, vUv).r; if (d >= 1.0) { outColor = vec4(1.0, ${f(FAR_Z)}, 0.0, 1.0); return; } vec3 P = viewPos(vUv, d); float vz = -P.z; if (vz > 220.0) { outColor = vec4(1.0, vz, 0.0, 1.0); return; }
  vec3 V = normalize(-P), N = normalize((uView * vec4(decodeN(texture(tN, vUv).xy * 2.0 - 1.0), 0.0)).xyz); P += N * 0.004 * vz; float R0 = vz < 0.5 ? 0.08 : uRadius * (1.0 + vz * 0.03), pr = clamp(R0 * uProj[1][1] * 0.5 * uRes.y / vz, 5.0, 90.0);
  float r1 = ign(gl_FragCoord.xy, uFrame), r2 = hash12(gl_FragCoord.xy + uFrame * 1.7), vis = 0.0; const int SL = 2; const int ST = 4;
  for (int s = 0; s < SL; s++) { float phi = (float(s) + r1) * 3.14159265 / float(SL); vec2 dir = vec2(cos(phi), sin(phi)); vec3 dv = vec3(dir, 0.0), ortho = dv - dot(dv, V) * V, axis = normalize(cross(ortho, V)), pn = N - axis * dot(N, axis); float pl = length(pn) + 1e-5, cn = clamp(dot(pn, V) / pl, -1.0, 1.0), n = sign(dot(ortho, pn)) * acos(cn); float hz[2];
    for (int q = 0; q < 2; q++) { float sg = q == 0 ? -1.0 : 1.0, lowH = cos(n + sg * 1.5707963), ch = lowH; for (int k = 0; k < ST; k++) { float t = (float(k) + r2) / float(ST); t = t * t + 1.3 / pr; vec2 uv = vUv + sg * dir * t * pr / uRes; vec3 S = viewPos(uv, texture(tDepth, uv).r) - P; float l = length(S), fall = clamp(1.6 - l / R0 * 1.6, 0.0, 1.0); ch = max(ch, mix(lowH, dot(S / l, V), fall)); } hz[q] = sg * acos(clamp(ch, -1.0, 1.0)); }
    float h0 = n + clamp(hz[0] - n, -1.5707963, 1.5707963), h1 = n + clamp(hz[1] - n, -1.5707963, 1.5707963); vis += pl * 0.25 * ((cn + 2.0 * h0 * sin(n) - cos(2.0 * h0 - n)) + (cn + 2.0 * h1 * sin(n) - cos(2.0 * h1 - n))); }
  outColor = vec4(mix(clamp(vis / float(SL), 0.03, 1.0), 1.0, smoothstep(120.0, 220.0, vz)), vz, 0.0, 1.0);
}`;
const AOBLUR = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel;
void main() { vec4 c = texture(tSrc, vUv); float s = c.r * 1.5, w = 1.5; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { if (x == 0 && y == 0) continue; vec4 a = texture(tSrc, vUv + vec2(x, y) * uTexel); float k = max(exp(-abs(a.g - c.g) / (0.03 + c.g * 0.02)) * (1.0 - 0.12 * float(x * x + y * y)), 1e-5); s += a.r * k; w += k; } outColor = vec4(s / w, c.g, 0.0, 1.0); }`;

export const NL = 10; // moving lights: muzzle flashes, fires, explosions
const LIGHT = /* glsl */`
uniform sampler2D t0, t1, t2, tAO, tNoise; uniform highp sampler2D tDepth; uniform vec2 uHalf; uniform float uFrame, uTime, uAO, uContact, uVmL; uniform vec3 uEye; uniform vec4 uLP[${NL}]; uniform vec3 uLC[${NL}]; uniform int uLN;
${SKY_GLSL}
${GROUND}
${SEA}
${SHADOW}
${BRDF}
${ENV}
${AIR}
${CLOUDS}
// the last few centimetres of every shadow, which no shadow map can hold: walk towards the sun through the picture itself.
// hands and gun live in a depth range of their own; gunW gives back their true distance
float gunW(float z1) { return 0.071 / max(0.12 / z1 - 0.2072, 1e-3); }
float contact(vec2 uv, float z, vec3 N, vec3 L, float rnd) {
  bool fp = z < 0.5; float k = fp ? uVmL : 1.0, z0 = fp ? gunW(z) : z, len = fp ? 0.20 : min(0.09 + z * 0.030, 1.3), th = fp ? 0.045 : 0.05 + z * 0.018, bias = fp ? 0.0035 : 0.006 + z * 0.0028; const int NS = 12; vec3 l = mat3(uView) * L, n = mat3(uView) * N, r = viewRay(uv), p = vec3(r.xy * z0 / k, -z0) + n * bias;
  for (int i = 0; i < NS; i++) { float t = (float(i) + 0.25 + 0.75 * rnd) / float(NS); vec3 q = p + l * len * t * t; if (q.z > -0.05) break; vec2 u = (vec2(uProj[0][0], uProj[1][1]) * q.xy + uProj[2].xy * q.z) * k / -q.z * 0.5 + 0.5; if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) break; float s = -viewPos(u, textureLod(tDepth, u, 0.0).r).z; if (fp != (s < 0.5)) continue; if (fp) s = gunW(s); float e = -q.z - s; if (e > bias && e < th) return smoothstep(0.55, 1.0, t); }
  return 1.0;
}
float caustic(vec2 p, float t) { vec2 q = mod(p * 2.4, 6.2831853) - 250.0, i = q; float c = 1.0; for (int n = 0; n < 4; n++) { float tt = t * (1.0 - 3.5 / float(n + 1)); i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x)); c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / 0.005), q.y / (cos(i.y + tt) / 0.005))); } c = 1.17 - pow(c / 4.0, 1.4); return pow(abs(c), 8.0); }
void main() {
  float d = texture(tDepth, vUv).r; vec3 dir = normalize((uCamWorld * vec4(viewRay(vUv), 0.0)).xyz);
  if (d >= 1.0) { vec3 c = skyRadiance(vec3(dir.x, max(dir.y, 0.0), dir.z)); float mu = dot(dir, uSunDir); c += uSunColor * uStorm.y * cloudSun(uEye) * (smoothstep(0.99996, 0.999985, mu) * 500.0 + pow(max(mu, 0.0), 1500.0) * 3.0); float hz = exp(-max(dir.y, 0.0) * mix(26.0, 9.0, uStorm.x)); c = mix(c, fogCol(dir), hz * mix(0.55, 0.92, uStorm.x)); outColor = vec4(c, ${f(FAR_Z)}); return; }
  float z = -viewPos(vUv, d).z; vec3 W = worldZ(vUv, z), V = normalize(uEye - W); float dist = length(uEye - W); vec4 a0 = texture(t0, vUv), a1 = texture(t1, vUv); vec3 alb = a0.rgb * a0.rgb, irr = texture(t2, vUv).rgb, N = decodeN(a1.xy * 2.0 - 1.0); float rough = a1.z, leaf = a0.a > 0.499 ? (a0.a - 0.5) * 2.0 : 0.0, metal = a0.a > 0.499 ? 0.0 : a0.a * 2.0;
  float ws = 0.0, ao = 0.0; for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) { vec4 q = texture(tAO, vUv + (vec2(x, y) - 0.5) * uHalf); float w = exp(-abs(q.g - z) / (0.03 + z * 0.02)) + 1e-4; ao += q.r * w; ws += w; } ao = mix(1.0, pow(ao / ws, 1.3), uAO);
  vec3 f0 = mix(vec3(leaf > 0.0 ? 0.022 : 0.04), alb, metal), dif = alb * (1.0 - metal); float NoV = max(dot(N, V), 1e-3), al = max(rough * rough, 0.002), rnd = ign(gl_FragCoord.xy, uFrame); vec3 L = uSunDir, sun = sunE() * cloudSun(W); float NoL = dot(N, L); bool skin = a1.a > 0.2 && a1.a < 0.5, cloth = a1.a > 0.5 && a1.a < 0.8, hair = a1.a < 0.2;
  vec3 aoc = max(vec3(ao), ((ao * (2.0404 * alb - 0.3324) + (-4.7951 * alb + 0.6417)) * ao + (2.7552 * alb + 0.6903)) * ao); vec3 col = dif * irr * aoc;
  if (cloth) col += irr * (alb * 0.5 + 0.02) * pow(1.0 - NoV, 3.0) * ao * 0.8; /* fuzz */
  float sh = 0.0; if (NoL > (skin ? -0.3 : hair ? -0.25 : 0.0) || leaf > 0.0) { bool soft = skin || hair; if (soft) shMin = 0.011; sh = z < 0.5 ? shadowHand(uEye, L, rnd) : shadowSoft(soft ? W + L * 0.022 : cloth ? W + L * 0.012 : W, leaf > 0.0 || NoL < 0.0 ? N * sign(NoL + 0.001) : N, L, rnd); if (uContact > 0.5 && sh > 0.0 && z < 45.0) sh *= mix(contact(vUv, z, leaf > 0.0 ? N * 0.2 : N, L, rnd), 1.0, smoothstep(28.0, 45.0, z)); }
  if (sh > 0.0) { vec3 E = sun * sh * mix(1.0, ao, 0.18); float under = seaAt(W.xz) - W.y; if (under > 0.0) E *= exp(-under * vec3(1.9, 0.8, 0.9)) * (0.4 + 2.2 * caustic(W.xz + L.xz * under, uTime * 0.5) * smoothstep(0.0, 0.25, under) + 0.5 * (1.0 - smoothstep(0.0, 0.25, under)));
    if (leaf > 0.0) { float back = max(-NoL, 0.0) * 0.8 + 0.18; col += E * (dif * max(NoL * 0.75 + 0.18, 0.0) + dif * vec3(1.25, 1.2, 0.5) * back * leaf * (0.6 + 1.6 * pow(max(dot(-V, L), 0.0), 3.0))); if (NoL > 0.0) col += E * min(lightSpec(N, V, L, max(al, 0.2), f0), vec3(0.2)) * NoL; }
    else if (skin) { // light goes in, wanders and comes out redder: soft edges to every shadow
      vec3 w = vec3(0.30, 0.12, 0.07), dl = clamp((NoL + w) / (1.0 + w), 0.0, 1.0); dl *= mix(dl, vec3(1.0), 0.55); vec3 E1 = E / sh * pow(vec3(sh), vec3(0.62, 0.92, 1.0)); col += E1 * dif * dl; if (NoL > 0.0) col += E * NoL * (0.62 * lightSpec(N, V, L, max(al, 0.02), vec3(0.028)) + 0.38 * lightSpec(N, V, L, max(al * 0.42, 0.012), vec3(0.028))); }
    else if (hair) { // two bands of light across the strands, which hang down the head
      vec3 T = normalize(vec3(0.0, -1.0, 0.0) + N * N.y + vec3(1e-4)), H = normalize(L + V); float j = luma(alb) * 1.6 - 0.12, a = dot(normalize(T + N * (0.10 + j)), H), b = dot(normalize(T + N * (j - 0.12)), H), w = clamp((NoL + 0.25) / 1.25, 0.0, 1.0); col += E * w * (dif * 0.85 + 0.045 * pow(sqrt(max(1.0 - a * a, 0.0)), 90.0) + alb * 0.55 * pow(sqrt(max(1.0 - b * b, 0.0)), 22.0)); }
    else col += E * NoL * (dif + lightSpec(N, V, L, max(sqrt(al * al + 0.00008), 0.004), f0)); }
  // sky and surroundings mirrored in the surface, dimmed where little light arrives
  { vec3 R = reflect(-V, N), F = envBRDF(f0, rough, NoV); float li = luma(irr), le = 0.43 * max(uStorm.z, 0.03), occ = clamp(li / le, 0.0, 1.6), so = clamp(pow(NoV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0); vec3 up = envLook(normalize(vec3(R.x, max(R.y, 0.02), R.z)), rough), dn = irr * 0.45; vec3 env = mix(up, dn, smoothstep(0.08, -0.25, R.y)); env = mix(irr * 0.8, env, smoothstep(0.22, 0.85, occ)); if (hair) F *= 0.30; col += env * F * so * min(occ, 1.0) * clamp(1.0 + 1.4 * dot(R, N), 0.0, 1.0); }
  for (int i = 0; i < uLN; i++) { vec3 q = uLP[i].xyz - W; float d2 = dot(q, q), r2 = uLP[i].w * uLP[i].w; if (d2 > r2) continue; q *= inversesqrt(d2); float nl = dot(N, q), w = 1.0 - d2 / r2; nl = leaf > 0.0 ? abs(nl) * 0.7 + 0.2 : max(nl, 0.0); if (nl > 0.0) col += uLC[i] * nl * w * w / (d2 + 0.08) * (dif + min(lightSpec(N, V, q, max(al, 0.06), f0), vec3(4.0))); }
  float ft = z < 0.5 ? 1.0 : fogT(uEye, -V, dist); col = col * ft + fogCol(-V) * (1.0 - ft);
  outColor = vec4(min(col, vec3(400.0)), z);
}`;
const DEBUG = /* glsl */`uniform sampler2D t0, t1, t2, tAO; uniform int uMode; void main() { vec4 a = texture(t0, vUv), b = texture(t1, vUv); vec3 c = uMode == 1 ? a.rgb * a.rgb : uMode == 2 ? decodeN(b.xy * 2.0 - 1.0) * 0.5 + 0.5 : uMode == 3 ? vec3(b.z) : uMode == 4 ? texture(t2, vUv).rgb : uMode == 5 ? vec3(texture(tAO, vUv).r) : vec3(a.a); outColor = vec4(uMode == 1 || uMode == 4 ? pow(c, vec3(0.4545)) : c, 1.0); }`;

const VOL = /* glsl */`
uniform sampler2D tLit, tNoise; uniform float uFrame, uTime; uniform vec3 uEye;
${SKY_GLSL}
${SHADOW}
${CLOUDS}
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
void main() { float z = abs(textureLod(tLit, vUv, 0.0).a); vec3 r = worldZ(vUv, min(z, 260.0)) - uEye; float L = length(r); vec3 d = r / L; L = min(L, 220.0); const int NS = 14; float j = ign(gl_FragCoord.xy, uFrame), acc = 0.0, pt = 0.0; float ph = mix(hg(dot(d, uSunDir), 0.70), 0.05, 0.25);
  for (int i = 0; i < NS; i++) { float t = (float(i) + j) / float(NS); t = t * t * L; vec3 p = uEye + d * t; float n = texture(tNoise, p.xz * 0.013 + vec2(uTime * 0.012, 0.0) + p.y * 0.02).r; acc += shadowStatic(p) * (0.5 + n) * exp(-max(p.y, 0.0) * 0.045) * (t - pt); pt = t; } outColor = vec4(vec3(acc * ph * cloudSun(uEye)), z); }`;
const FOG = /* glsl */`uniform sampler2D tLit, tVol; uniform vec2 uHalf; uniform float uK;
${SKY_GLSL}
void main() { vec4 c = textureLod(tLit, vUv, 0.0); float sg = sign(c.a); c.a = abs(c.a); float v = 0.0, ws = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 a = texture(tVol, vUv + vec2(x, y) * uHalf); float w = exp(-abs(min(a.a, 400.0) - min(c.a, 400.0)) / (0.2 + min(c.a, 400.0) * 0.08)) * (x == 0 && y == 0 ? 2.0 : 1.0) + 1e-4; v += a.r * w; ws += w; } outColor = vec4(c.rgb + (c.a < 0.5 ? 0.0 : uK) * v / ws * sunE(), c.a * sg); }`;

const TAA = /* glsl */`
uniform sampler2D tCur, tHist; uniform mat4 uPrevVP, uCurVP; uniform vec2 uTexel; uniform float uReset, uFeedback;
vec3 toYC(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 fromYC(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }
vec3 tm(vec3 c) { c = max(c, 0.0); return c / (1.0 + luma(c)); } vec3 itm(vec3 c) { return c / max(1.0 - luma(c), 1e-3); }
vec3 histCR(vec2 uv) { vec2 sp = uv / uTexel, tc = floor(sp - 0.5) + 0.5, f = sp - tc, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, o12 = w2 / w12, t0 = (tc - 1.0) * uTexel, t3 = (tc + 2.0) * uTexel, t12 = (tc + o12) * uTexel;
  vec4 r = vec4(tm(texture(tHist, vec2(t12.x, t0.y)).rgb), 1.0) * (w12.x * w0.y) + vec4(tm(texture(tHist, vec2(t0.x, t12.y)).rgb), 1.0) * (w0.x * w12.y) + vec4(tm(texture(tHist, t12).rgb), 1.0) * (w12.x * w12.y) + vec4(tm(texture(tHist, vec2(t3.x, t12.y)).rgb), 1.0) * (w3.x * w12.y) + vec4(tm(texture(tHist, vec2(t12.x, t3.y)).rgb), 1.0) * (w12.x * w3.y); return max(r.rgb / r.a, 0.0); }
void main() {
  vec4 c0 = texture(tCur, vUv); vec3 cur = tm(c0.rgb); if (uReset > 0.5) { outColor = vec4(itm(cur), 1.0); return; } float zmin = abs(c0.a), quick = c0.a < 0.0 ? 1.0 : 0.0; vec2 duv = vUv; vec3 m1 = vec3(0.0), m2 = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y) * uTexel; vec4 s = texture(tCur, vUv + o); s.a = abs(s.a); if (s.a < zmin) { zmin = s.a; duv = vUv + o; } vec3 c = toYC(tm(s.rgb)); m1 += c; m2 += c * c; }
  vec2 vel = vec2(0.0); if (zmin > 0.5) { vec3 W = worldZ(duv, zmin); vec4 pc = uPrevVP * vec4(W, 1.0), cc = uCurVP * vec4(W, 1.0); vel = cc.xy / cc.w * 0.5 - pc.xy / pc.w * 0.5; } vec2 puv = vUv - vel;
  vec3 mu = m1 / 9.0, sig = sqrt(max(m2 / 9.0 - mu * mu, 0.0)); float sp = length(vel / uTexel), gm = mix(1.4, 0.95, clamp(sp * 0.2, 0.0, 1.0)); if (zmin < 0.5) gm = 0.9; vec3 h = toYC(histCR(puv)), lo = mu - sig * gm, hi = mu + sig * gm, cc_ = 0.5 * (lo + hi), ex = 0.5 * (hi - lo) + 1e-4, dv = (h - cc_) / ex; float mx = max(abs(dv.x), max(abs(dv.y), abs(dv.z))); if (mx > 1.0) h = cc_ + (h - cc_) / mx;
  float fb = zmin < 0.5 ? min(uFeedback, 0.80) : uFeedback; if (any(lessThan(puv, vec2(0.0))) || any(greaterThan(puv, vec2(1.0)))) fb = 0.0; fb *= 1.0 - 0.85 * quick; outColor = vec4(itm(fromYC(mix(toYC(cur), h, fb))), 1.0);
}`;
const DOWN = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; vec3 s(vec2 o) { vec3 c = texture(tSrc, vUv + o * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + luma(c) * 0.02) : c; }
void main() { vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), k = s(vec2(1, 1)), l = s(vec2(-1, -1)), m = s(vec2(1, -1)); outColor = vec4(max(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 0.0), 1.0); }`;
const UP = /* glsl */`uniform sampler2D tSrc, tPrev; uniform vec2 uTexel; uniform float uMix;
void main() { vec2 t = uTexel; vec3 s = texture(tSrc, vUv).rgb * 4.0; s += (texture(tSrc, vUv + t * vec2(-1, 0)).rgb + texture(tSrc, vUv + t * vec2(1, 0)).rgb + texture(tSrc, vUv + t * vec2(0, 1)).rgb + texture(tSrc, vUv + t * vec2(0, -1)).rgb) * 2.0; s += texture(tSrc, vUv + t * vec2(-1, -1)).rgb + texture(tSrc, vUv + t * vec2(1, -1)).rgb + texture(tSrc, vUv + t * vec2(-1, 1)).rgb + texture(tSrc, vUv + t * vec2(1, 1)).rgb; outColor = vec4(mix(texture(tPrev, vUv).rgb, s / 16.0, uMix), 1.0); }`;
const LUM = /* glsl */`uniform sampler2D tSrc; void main() { vec3 c = texture(tSrc, vUv).rgb; float w = 1.0 - 0.7 * length(vUv - vec2(0.5, 0.45)); outColor = vec4(log(clamp(luma(c), 1e-4, 4.0)) * w, w, 0.0, 1.0); }`;
const ADAPT = /* glsl */`uniform sampler2D tLum, tPrev; uniform float uDt, uLod, uReset; void main() { vec4 s = textureLod(tLum, vec2(0.5), uLod); float t = clamp(exp(s.r / max(s.g, 1e-4)), 0.0022, 1.6), p = max(texture(tPrev, vec2(0.5)).r, 1e-4), k = 1.0 - exp(-uDt * (t > p ? 4.0 : 2.8)); outColor = vec4(uReset > 0.5 ? t : exp(mix(log(p), log(t), k))); }`;
const FINAL = /* glsl */`
uniform sampler2D tHDR, tBloom, tExpo, tZ, tNoise; uniform mat4 uPrevVP, uCurVP; uniform vec2 uRes; uniform float uTime, uEV, uMB, uFrame, uSharp, uBloomI, uGrain, uHurt, uScope, uAim, uDrown; uniform vec4 uTone; uniform vec3 uSunS; uniform float uSunVis;
vec3 agx(vec3 v) { const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104); v = clamp((log2(max(m * v, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); vec3 x2 = v * v, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232; }
vec3 agxOut(vec3 v) { const mat3 m = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116); return clamp(m * v, 0.0, 1.0); }
vec3 look(vec2 uv) { vec3 col = texture(tHDR, uv).rgb; if (uMB <= 0.0) return col; float z = abs(texture(tZ, uv).a); if (z < 0.5) return col; vec3 W = worldZ(uv, z); vec4 pc = uPrevVP * vec4(W, 1.0), cc = uCurVP * vec4(W, 1.0); vec2 vel = (cc.xy / cc.w - pc.xy / pc.w) * 0.22 * uMB; float l = length(vel * uRes); if (l < 1.0) return col; vel *= min(1.0, 22.0 / l); float j = ign(uv * uRes, uFrame), w = 1.0; vec3 acc = col; for (int i = 0; i < 6; i++) { vec2 q = uv - vel * ((float(i) + j) / 6.0 - 0.5); float k = step(0.5, abs(texture(tZ, q).a)); acc += texture(tHDR, q).rgb * k; w += k; } return acc / w; }
void main() {
  vec2 uv = vUv, px = 1.0 / uRes; float as = uRes.x / uRes.y; vec2 sc = (vUv - 0.5) * vec2(as, 1.0); float sr = length(sc); if (uScope > 0.5) uv = 0.5 + (vUv - 0.5) * (1.0 + 0.05 * sr * sr * 4.0);
  if (uDrown > 0.0) uv += vec2(sin(uTime * 2.1 + uv.y * 14.0), cos(uTime * 1.7 + uv.x * 11.0)) * 0.004 * uDrown; vec3 col = look(uv);
  if (uSharp > 0.0) { vec3 a = texture(tHDR, uv + vec2(px.x, 0)).rgb, b = texture(tHDR, uv - vec2(px.x, 0)).rgb, c = texture(tHDR, uv + vec2(0, px.y)).rgb, d = texture(tHDR, uv - vec2(0, px.y)).rgb; float lc = luma(col), l0 = min(lc, min(min(luma(a), luma(b)), min(luma(c), luma(d)))), l1 = max(lc, max(max(luma(a), luma(b)), max(luma(c), luma(d)))), amt = sqrt(clamp(l0 / max(l1, 1e-4), 0.0, 1.0)) * uSharp * 0.55; col = max(col + (col - (a + b + c + d) * 0.25) * amt, 0.0); }
  if (uAim > 0.0 && uScope < 0.5) { float z = abs(texture(tZ, uv).a), co = smoothstep(0.0, 0.30, z) , r = (z < 0.5 ? smoothstep(0.26, 0.10, z) * 5.0 : 0.0) * uAim; if (r > 0.4) { vec3 acc = col; for (int i = 0; i < 10; i++) { float t = float(i) * 2.39996; acc += texture(tHDR, uv + vec2(cos(t), sin(t)) * sqrt(float(i) + 0.5) / 3.2 * r * px).rgb; } col = acc / 11.0; } }
  col = mix(col, texture(tBloom, uv).rgb, uBloomI);
  if (uSunVis > 0.0 && uSunS.z > 0.5) { float sv = 0.0; for (int i = 0; i < 10; i++) { float a = float(i) * 2.39996; sv += step(900.0, texture(tZ, uSunS.xy + vec2(cos(a) / as, sin(a)) * sqrt(float(i) / 10.0) * 0.010).a); } sv = sv / 10.0 * uSunVis; vec2 dv = uv - uSunS.xy; dv.x *= as; float r = length(dv); col += vec3(1.0, 0.84, 0.62) * sv * (exp(-r * 16.0) * 1.3 + exp(-r * 4.0) * 0.16); }
  float e = max(texture(tExpo, vec2(0.5)).r, 1e-4), key = e / 0.16; col *= 0.175 * pow(key, key < 1.0 ? 0.075 : 0.22) / e * exp2(uEV); if (uDrown > 0.0) col = mix(col, vec3(0.03, 0.09, 0.09) + col * vec3(0.3, 0.6, 0.6), uDrown * 0.8);
  vec3 t = agx(col); float L = luma(t); t = pow(max(t, 0.0), vec3(1.20)); t = max(mix(vec3(luma(t)), t, 1.24), 0.0); t *= mix(vec3(0.965, 1.0, 1.025), vec3(1.025, 1.0, 0.965), smoothstep(0.08, 0.8, L)); t = agxOut(t);
  t = mix(vec3(luma(t)), t, uTone.x) * vec3(1.0 + uTone.y, 1.0, 1.0 - uTone.y); t = mix(t, t * 0.80 + vec3(0.075, 0.080, 0.090), uTone.z); t *= 1.0 - smoothstep(0.35, 1.15, sr) * 0.26 * uTone.w; if (uHurt > 0.0) { float v = smoothstep(0.25, 0.95, sr + (texture(tNoise, vUv * vec2(as, 1.0) * 0.6).r - 0.5) * 0.35); t = mix(t, vec3(luma(t)), uHurt * 0.55); t = mix(t, t * vec3(0.55, 0.05, 0.03), v * uHurt); }
  if (uScope > 0.5) { float r = sr / 0.46; float w = 0.0012 * 540.0 / uRes.y * 2.0; float lens = smoothstep(1.0, 0.975, r); t *= lens * (1.0 - 0.55 * smoothstep(0.72, 1.0, r)); float l1 = smoothstep(px.y * 1.1, 0.0, abs(sc.x)) , l2 = smoothstep(px.y * 1.1, 0.0, abs(sc.y)); float thick = max(step(abs(sc.x), 0.0028) * (step(0.12, abs(sc.y))), step(abs(sc.y), 0.0028) * step(0.12, abs(sc.x))); float mil = 0.0; for (int i = 1; i < 5; i++) mil = max(mil, step(abs(sc.y + float(i) * 0.024), px.y * 0.9) * step(abs(sc.x), 0.006)); t = mix(t, vec3(0.012), clamp(max(max(l1, l2), max(thick, mil)), 0.0, 1.0) * lens * 0.94); }
  float n = hash12(gl_FragCoord.xy + fract(uTime * 13.0) * 300.0) + hash12(gl_FragCoord.yx + fract(uTime * 7.0) * 170.0) - 1.0; t += n * uGrain * 0.018 * (1.0 - 0.6 * L); t += (hash12(gl_FragCoord.xy + 7.0) - 0.5) / 255.0; outColor = vec4(t, 1.0);
}`;
// a lens: what is not at the distance looked at melts into discs of light. Far things never bleed over near sharp ones
const LENS = /* glsl */`uniform sampler2D tHDR, tHalf, tZ; uniform vec2 uRes; uniform vec3 uLens; uniform float uTaps;
float coc(float z) { return clamp(uLens.y * (z - uLens.x) / max(z, 0.02), -uLens.z, uLens.z); }
void main() { vec3 c0 = texture(tHDR, vUv).rgb; float zc = abs(texture(tZ, vUv).a), ac = abs(coc(zc)), tot = 1.0, most = ac; vec3 acc = c0; for (int i = 0; i < 160; i++) { if (float(i) >= uTaps) break; float k = sqrt((float(i) + 0.5) / uTaps), R = k * uLens.z, a = float(i) * 2.399963; vec2 q = vUv + vec2(cos(a), sin(a)) * R / uRes; float zs = abs(texture(tZ, q).a), s = abs(coc(zs)); if (zs > zc) s = min(s, ac * 2.0); float m = smoothstep(R - 1.5, R + 1.5, s); most = max(most, s * m); acc += mix(acc / tot, texture(tHalf, q).rgb, m); tot += 1.0; } outColor = vec4(mix(c0, acc / tot, smoothstep(0.6, 2.2, most)), 1.0); }`;
const COPY = `uniform sampler2D tSrc; void main() { outColor = textureLod(tSrc, vUv, 0.0); }`;
const ENVGEN = /* glsl */`
${SKY_GLSL}
vec3 raw(vec3 d) { vec3 c = textureLod(tSky, skyUV(vec3(d.x, max(d.y, 0.0), d.z)), 0.0).rgb; c = pow(c, vec3(${f(SKY.gamma)})) * ${f(SKY.range)}; c = overcast(vec3(d.x, max(d.y, 0.0), d.z), c); return d.y > 0.0 ? c : mix(c, vec3(${SKY.ground.map(f).join(', ')}), smoothstep(0.0, -0.10, d.y)); }
void main() { vec2 q = vec2(vUv.x, vUv.y * ${f(ENV_ROWS)}); float row = floor(q.y); vec2 o = (vec2(q.x, fract(q.y)) * ${f(ENV_T)} - 2.0) / ${f(ENV_T - 4)}; vec3 N = decodeN(clamp(o, 0.0, 1.0) * 2.0 - 1.0); float rough = row / ${f(ENV_ROWS - 1)}; if (row < 0.5) { outColor = vec4(raw(N), 1.0); return; } float a = rough * rough; vec3 T = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), B = cross(N, T), acc = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 256; i++) { float u = (float(i) + 0.5) / 256.0, ph = float(i) * 2.399963 + hash12(gl_FragCoord.xy) * 6.28, ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)), st = sqrt(max(0.0, 1.0 - ct * ct)); vec3 H = T * cos(ph) * st + B * sin(ph) * st + N * ct, L = reflect(-N, H); float nl = dot(N, L); if (nl > 0.0) { acc += min(raw(L), vec3(6.0)) * nl; w += nl; } } outColor = vec4(acc / max(w, 1e-3), 1.0); }`;

const val = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' && 'value' in v ? v : { value: v }]));
const v2 = () => new THREE.Vector2(), depthTex = (w, h, type = THREE.UnsignedIntType) => { const d = new THREE.DepthTexture(w, h, type); d.minFilter = d.magFilter = THREE.NearestFilter; return d; };

export class Pipeline {
  constructor(renderer, U, scenes) {
    this.r = renderer; this.U = U; this.sc = scenes; renderer.autoClear = false; renderer.info.autoReset = false; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.fs = new THREE.Scene(); this.fs.add(this.quad); this.frame = 0; this.time = 0;
    this.s = { ev: 0.24, mb: 0.6, ao: 1, contact: 1, shafts: 1, ssr: 1, sharp: 0.55, bloom: 0.045, grain: 0.8, taa: 1, debug: 0, sh0: 2048, sh1: 2048 }; this.fxs = { hurt: 0, scope: 0, aim: 0, drown: 0 }; this.prevVP = new THREE.Matrix4(); this.curVP = new THREE.Matrix4(); this.reset = this.resetExpo = true;
    const C = this.camU = val({ uInvProj: new THREE.Matrix4(), uCamWorld: new THREE.Matrix4(), uView: new THREE.Matrix4(), uProj: new THREE.Matrix4() }), mk = (src, u) => pass(src, { ...U, ...C, ...val(u) });
    this.fwdU = val({ tLit: null, tZ: null, uRes: v2(), uSSR: 1 });
    this.mAO = mk(GTAO, { tDepth: null, tN: null, uRadius: 0.9, uRes: v2() }); this.mAOB = mk(AOBLUR, { tSrc: null, uTexel: v2() }); this.mLight = mk(LIGHT, { t0: null, t1: null, t2: null, tDepth: null, tAO: null, uHalf: v2(), uAO: 1, uContact: 1 }); this.mDebug = mk(DEBUG, { t0: null, t1: null, t2: null, tAO: null, uMode: 0 });
    this.mVol = mk(VOL, { tLit: null }); this.mFog = mk(FOG, { tLit: null, tVol: null, uHalf: v2(), uK: 0.012 }); this.mTAA = mk(TAA, { tCur: null, tHist: null, uPrevVP: this.prevVP, uCurVP: this.curVP, uTexel: v2(), uReset: 1, uFeedback: 0.91 }); this.mDown = mk(DOWN, { tSrc: null, uTexel: v2(), uFirst: 0 }); this.mUp = mk(UP, { tSrc: null, tPrev: null, uTexel: v2(), uMix: 0.6 }); this.mLum = mk(LUM, { tSrc: null }); this.mAdapt = mk(ADAPT, { tLum: null, tPrev: null, uDt: 0.016, uLod: 0, uReset: 1 }); this.mCopy = mk(COPY, { tSrc: null });
    this.mLens = mk(LENS, { tHDR: null, tHalf: null, tZ: null, uRes: v2(), uLens: new THREE.Vector3(), uTaps: 56 }); this.after = null; this.lens = null; // { at, k }: metres away, strength
    this.mFinal = mk(FINAL, { tHDR: null, tBloom: null, tExpo: null, tZ: null, uPrevVP: this.prevVP, uCurVP: this.curVP, uRes: v2(), uEV: 0, uMB: 1, uSharp: 0.5, uBloomI: 0.05, uGrain: 1, uHurt: 0, uScope: 0, uAim: 0, uDrown: 0, uTone: new THREE.Vector4(1, 0, 0, 1), uSunS: new THREE.Vector3(), uSunVis: 0 });
    this.lumRT = rt(128, 128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); const ex = () => rt(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.expo = [ex(), ex()]; this.expoI = 0; const hal = (i, b) => { let q = 1, r = 0; while (i > 0) { q /= b; r += q * (i % b); i = Math.floor(i / b); } return r; }; this.halton = []; for (let i = 1; i <= 16; i++) this.halton.push([hal(i, 2) - 0.5, hal(i, 3) - 0.5]); this.size = v2(); this.planes = new THREE.Frustum();
    // mirrored sky
    this.env = rt(ENV_T, ENV_T * ENV_ROWS); this.mEnv = mk(ENVGEN, {}); this.envAt = 0; this.draw(this.mEnv, this.env); U.tEnv.value = this.env.texture;
    // shadows
    const L = new THREE.Vector3(...SKY.sunDir); this.sun = L; const X = this.sx = new THREE.Vector3(0, 1, 0).cross(L).normalize(), Y = this.sy = L.clone().cross(X).normalize(); this.sm = [0, 1].map(k => ({ cam: new THREE.OrthographicCamera(), rt: null, R: k ? 46 : 11.5, fwd: k ? 34 : 7.5, near: k ? 190 : 150, far: k ? 90 : 60, mat: k ? U.uSh1 : U.uSh0, info: k ? U.uShI1 : U.uShI0, tex: k ? U.tSh1 : U.tSh0, planes: new THREE.Frustum(), eye: new THREE.Vector3(1e9, 0, 0) }));
    this.smBasis = new THREE.Matrix4().makeBasis(X, Y, L); this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  }
  shadowSize(a, b) { [a, b].forEach((n, k) => { const S = this.sm[k]; if (S.rt && S.rt.width === n) return; S.rt?.depthTexture.dispose(); S.rt?.dispose(); S.rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true, depthTexture: depthTex(n, n), format: THREE.RedFormat, type: THREE.UnsignedByteType }); S.tex.value = S.rt.depthTexture; S.eye.x = 1e9; }); }
  setCam(S, cx, cy, cz, hw, hh) { const c = S.cam; c.left = -hw; c.right = hw; c.bottom = -hh; c.top = hh; c.near = 0; c.far = S.near + S.far; c.updateProjectionMatrix(); c.matrixAutoUpdate = false; c.matrixWorld.copy(this.smBasis); const e = this.sx.clone().multiplyScalar(cx).addScaledVector(this.sy, cy).addScaledVector(this.sun, cz + S.near); c.matrixWorld.setPosition(e); c.matrix.copy(c.matrixWorld); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.matrixWorldAutoUpdate = false; const vp = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); S.planes.setFromProjectionMatrix(vp); S.mat.value.copy(this.bias).multiply(vp); }
  // the fixed shadow map: the whole island seen from the sun
  islandShadow(T, scene, W = 4096, H = 2048) {
    const U = this.U; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; const p = new THREE.Vector3(); for (let j = 0; j <= 640; j += 8) for (let i = 0; i <= 640; i += 8) { const h = T.h[j * 641 + i]; if (h < -2) continue; for (const q of [h - 1, h + 22]) { p.set(i - 320, q, j - 320); const a = p.dot(this.sx), b = p.dot(this.sy), c = p.dot(this.sun); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); z0 = Math.min(z0, c); z1 = Math.max(z1, c); } }
    const S = { cam: new THREE.OrthographicCamera(), mat: U.uShS, near: (z1 - z0) / 2 + 30, far: (z1 - z0) / 2 + 30, planes: new THREE.Frustum() }; const hw = (x1 - x0) / 2 + 2, hh = (y1 - y0) / 2 + 2; this.setCam(S, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, hw, hh); const t = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, depthTexture: depthTex(W, H), format: THREE.RedFormat, type: THREE.UnsignedByteType }); this.isl = { S, t, scene }; U.tShS.value = t.depthTexture; U.uShIS.value.set(Math.max(2 * hw / W, 2 * hh / H), S.near + S.far, 1 / W, 1 / H); return S;
  }
  drawIsland() { this.r.setRenderTarget(this.isl.t); this.r.clear(true, true, false); this.r.render(this.isl.scene, this.isl.S.cam); }

  setSize(w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h)); if (this.size.x === w && this.size.y === h) return; this.size.set(w, h); for (const k of ['gbuf', 'ao', 'ao2', 'vol', 'litA', 'litB', 'hist0', 'hist1', 'fwd']) this[k]?.dispose(); [...(this.bloom || []), ...(this.bloomUp || [])].forEach(b => b.dispose());
    const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, depth = depthTex(w, h); this.gbuf = new THREE.WebGLRenderTarget(w, h, { count: 3, type: THREE.UnsignedByteType, depthBuffer: true, depthTexture: depth, ...near }); const [, b, c] = this.gbuf.textures; b.type = 'UNSIGNED_INT_2_10_10_10_REV'; b.internalFormat = 'RGB10_A2'; c.type = THREE.HalfFloatType; c.format = THREE.RGBFormat; c.internalFormat = 'R11F_G11F_B10F';
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2); this.ao = rt(hw, hh, { format: THREE.RGFormat }); this.ao2 = rt(hw, hh, { format: THREE.RGFormat }); this.vol = rt(Math.ceil(w / 3), Math.ceil(h / 3)); this.litA = rt(w, h); this.litB = rt(w, h); this.hist0 = rt(w, h); this.hist1 = rt(w, h);
    this.r.initRenderTarget(this.gbuf); this.r.initRenderTarget(this.litB); this.fwd = rt(w, h, { depthBuffer: true, depthTexture: depth }); this.fwd.textures[0] = this.litB.texture;
    this.bloom = []; let bw = w, bh = h; for (let i = 0; i < 7; i++) { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); this.bloom.push(rt(bw, bh)); } this.bloomUp = this.bloom.map(q => rt(q.width, q.height)); this.reset = true;
  }
  draw(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.fs, this.cam); }
  set(m, o) { for (const [k, v] of Object.entries(o)) { const u = m.uniforms[k]; if (u.value && u.value.isVector2 && Array.isArray(v)) u.value.set(...v); else u.value = v; } }
  jitter(camera) { camera.updateProjectionMatrix(); this.proj0 = camera.projectionMatrix.clone(); if (this.s.taa) { const [jx, jy] = this.halton[this.frame % 16]; camera.projectionMatrix.elements[8] += jx * 2 / this.size.x; camera.projectionMatrix.elements[9] += jy * 2 / this.size.y; } camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }

  // place the moving cascades; returns which of them need redrawing. cull(k, planes, eye) fills their draw lists
  cascades(camera, cull) {
    const f0 = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), g = new THREE.Vector3(f0.x, 0, f0.z).normalize(); this.sm.forEach((S, k) => {
      if (k === 1 && !this.reset && (this.frame & 1) && S.eye.x < 1e8) return; const c = camera.position.clone().addScaledVector(k ? g : f0, S.fwd), n = S.rt.width, tx = 2 * S.R / n; const cx = Math.round(c.dot(this.sx) / tx) * tx, cy = Math.round(c.dot(this.sy) / tx) * tx, cz = c.dot(this.sun); S.eye.copy(c); this.setCam(S, cx, cy, cz, S.R, S.R); S.info.value.set(tx, S.near + S.far, 1 / n, 1 / n); cull(k, S.planes.planes, c); this.r.setRenderTarget(S.rt); this.r.clear(true, true, false); this.r.render(this.sc.sh[k], S.cam); });
  }

  render(camera, dt, hooks) {
    const r = this.r, S = this.s, U = this.U, W = this.size.x, H = this.size.y; r.info.reset(); this.frame++; this.time += dt; const fr = this.frame % 64; camera.updateMatrixWorld(); U.uFrame.value = S.taa ? fr : 0; U.uEye.value.copy(camera.position); this.prevVP.copy(this.curVP); this.curVP.multiplyMatrices(this.proj0, camera.matrixWorldInverse); if (this.reset) this.prevVP.copy(this.curVP);
    if (Math.abs(U.uCloud.value.w - this.envAt) > 0.06 || (U.uCloud.value.w !== this.envAt && (U.uCloud.value.w === 0 || U.uCloud.value.w === 1))) { this.envAt = U.uCloud.value.w; const z = U.uCloud.value.z; U.uCloud.value.z = 0; this.draw(this.mEnv, this.env); U.uCloud.value.z = z; } const C = this.camU; C.uInvProj.value.copy(camera.projectionMatrixInverse); C.uCamWorld.value.copy(camera.matrixWorld); C.uView.value.copy(camera.matrixWorldInverse); C.uProj.value.copy(camera.projectionMatrix); r.setClearColor(0, 0);
    this.cascades(camera, hooks.cullShadow); this.planes.setFromProjectionMatrix(this.curVP); hooks.cullMain(this.planes.planes);
    r.setRenderTarget(this.gbuf); r.clear(true, true, false); r.render(this.sc.main, camera); const depth = this.gbuf.depthTexture, tx = this.gbuf.textures, hw = this.ao.width, hh = this.ao.height;
    if (S.ao) { this.set(this.mAO, { tDepth: depth, tN: tx[1], uRes: [hw, hh] }); this.draw(this.mAO, this.ao2); this.set(this.mAOB, { tSrc: this.ao2.texture, uTexel: [1 / hw, 1 / hh] }); this.draw(this.mAOB, this.ao); } else { r.setRenderTarget(this.ao); r.setClearColor(0xffffff, 1); r.clear(); r.setClearColor(0, 0); }
    if (S.debug) { this.set(this.mDebug, { t0: tx[0], t1: tx[1], t2: tx[2], tAO: this.ao.texture, uMode: S.debug }); this.draw(this.mDebug, null); return; }
    this.set(this.mLight, { t0: tx[0], t1: tx[1], t2: tx[2], tDepth: depth, tAO: this.ao.texture, uHalf: [1 / hw, 1 / hh], uAO: S.ao, uContact: S.contact }); this.draw(this.mLight, this.litA);
    // water, glass, smoke
    this.set(this.mCopy, { tSrc: this.litA.texture }); this.draw(this.mCopy, this.fwd); this.fwdU.tLit.value = this.litA.texture; this.fwdU.uRes.value.set(W, H); this.fwdU.uSSR.value = S.ssr; r.setRenderTarget(this.fwd); r.render(this.sc.sea, camera); r.render(this.sc.fwd, camera); let lit = this.litB;
    if (S.shafts && U.uStorm.value.y > 0.05) { this.set(this.mVol, { tLit: lit.texture }); this.draw(this.mVol, this.vol); this.set(this.mFog, { tLit: lit.texture, tVol: this.vol.texture, uHalf: [1 / this.vol.width, 1 / this.vol.height] }); this.draw(this.mFog, this.litA); lit = this.litA; }
    let hdr = lit; if (S.taa) { const cur = this.frame & 1 ? this.hist0 : this.hist1, old = this.frame & 1 ? this.hist1 : this.hist0; this.set(this.mTAA, { tCur: lit.texture, tHist: old.texture, uTexel: [1 / W, 1 / H], uReset: this.reset ? 1 : 0 }); this.draw(this.mTAA, cur); hdr = cur; }
    let src = hdr; this.bloom.forEach((b, i) => { this.set(this.mDown, { tSrc: src.texture, uTexel: [1 / src.width, 1 / src.height], uFirst: i ? 0 : 1 }); this.draw(this.mDown, b); src = b; }); let up = this.bloom[6]; for (let i = 5; i >= 0; i--) { this.set(this.mUp, { tSrc: up.texture, tPrev: this.bloom[i].texture, uTexel: [1 / up.width, 1 / up.height], uMix: 0.62 }); this.draw(this.mUp, this.bloomUp[i]); up = this.bloomUp[i]; }
    if (this.lens && this.lens.k > 0.01) { const L = this.lens, free = lit === this.litA ? this.litB : this.litA, h = H / 1080; this.set(this.mLens, { tHDR: hdr.texture, tHalf: this.bloom[0].texture, tZ: lit.texture, uRes: [W, H], uTaps: L.n || 56 }); this.mLens.uniforms.uLens.value.set(L.at, L.k * h, Math.min(30, 4 + L.k) * h); this.draw(this.mLens, free); hdr = free; if (this.after) { const old = this.frame & 1 ? this.hist1 : this.hist0; this.set(this.mCopy, { tSrc: hdr.texture }); this.draw(this.mCopy, old); this.fwdU.tLit.value = hdr.texture; r.setRenderTarget(old); r.render(this.after, camera); hdr = old; } }
    this.set(this.mLum, { tSrc: this.bloom[1].texture }); this.draw(this.mLum, this.lumRT); const e0 = this.expo[this.expoI], e1 = this.expo[this.expoI ^= 1]; this.set(this.mAdapt, { tLum: this.lumRT.texture, tPrev: e0.texture, uDt: dt, uLod: 7, uReset: this.resetExpo ? 1 : 0 }); this.draw(this.mAdapt, e1);
    const sp = this.sun.clone().multiplyScalar(1000).add(camera.position).applyMatrix4(this.curVP), front = this.sun.dot(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)) > 0; this.mFinal.uniforms.uSunS.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, front ? 1 : 0); const F = this.fxs;
    this.set(this.mFinal, { tHDR: hdr.texture, tBloom: this.bloomUp[0].texture, tExpo: e1.texture, tZ: lit.texture, uRes: [W, H], uEV: S.ev, uMB: S.mb, uSharp: S.sharp, uBloomI: S.bloom, uGrain: S.grain, uHurt: F.hurt, uScope: F.scope, uAim: F.aim, uDrown: F.drown, uSunVis: U.uStorm.value.y }); this.draw(this.mFinal, this.out || null); if (this.sc.over?.visible) { this.fwdU.tZ.value = lit.texture; r.setRenderTarget(this.out || null); r.render(this.sc.over, camera); } this.reset = this.resetExpo = false;
  }
}

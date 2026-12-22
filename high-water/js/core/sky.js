// A photographed storm sky (Poly Haven, CC0) and the sun that goes with it. Shared by the shaders and the light baker.
import { SUN_DIR } from '../map/island.js';

export const SKY = {
  sunDir: SUN_DIR, sunColor: [1.0, 0.80, 0.55], sunIntensity: 4.2,       // irradiance / pi of a surface that faces the sun
  azimuth: 4.01059, range: 8, gamma: 2.6, up: [0.383, 0.43, 0.497], horizon: [1.238, 1.205, 0.829], ground: [0.10, 0.10, 0.075], roofTau: 0.10,
};
SKY.phi = Math.atan2(SKY.sunDir[2], SKY.sunDir[0]);

// uStorm: x how far the storm has closed in (0..1), y sun strength, z sky strength, w rain
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir, uSunColor; uniform float uSunIntensity, uSkyPhi; uniform vec4 uStorm; uniform sampler2D tSky;
vec2 skyUV(vec3 d) { return vec2((atan(d.z, d.x) - uSkyPhi) * 0.15915494 + ${(SKY.azimuth / (2 * Math.PI)).toFixed(6)}, clamp(1.0 - acos(clamp(d.y, 0.0, 1.0)) * 0.63661977, 0.004, 0.998)); }
vec3 stormGrade(vec3 c) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(c, vec3(0.80, 0.93, 1.0) * l, uStorm.x * 0.65) * uStorm.z; }
uniform vec4 uCloud; // drift x, z, lightning, how much of the sky is storm cloud
float ch(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
float cf(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * cn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return s; }
vec3 overcast(vec3 d, vec3 c) { if (uCloud.w <= 0.0) return c; float y = max(d.y, 0.0); vec2 p = d.xz / (y + 0.16) * 0.9 + uCloud.xy; float w = cf(p * 0.7 + 9.0), n = cf(p + vec2(w, -w) * 1.5), m = cf(p * 2.3 - uCloud.xy * 0.6 + n * 2.0); float b = smoothstep(0.22, 0.78, n * 0.75 + m * 0.25), hz = exp(-y * 7.0);
  vec3 o = mix(vec3(0.115, 0.135, 0.155), vec3(0.62, 0.66, 0.68), b * b) * (1.0 - 0.3 * y); o = mix(o, vec3(0.60, 0.62, 0.58), hz * 0.55); o += vec3(1.5, 1.8, 2.2) * uCloud.z * (0.25 + b * b * 2.0) * (0.4 + cn(p * 0.35 + 40.0)); return mix(c, o, uCloud.w); }
vec3 skyRadiance(vec3 d) { vec2 su = skyUV(d); vec3 c = textureLod(tSky, su, 0.0).rgb; float lo = 1.0 - smoothstep(0.03, 0.12, d.y); if (lo > 0.0) { vec3 a = vec3(0.0); for (int i = -4; i <= 4; i++) a += textureLod(tSky, vec2(su.x + float(i) * 0.011, max(su.y, 0.062)), 0.0).rgb; c = mix(c, a / 9.0, lo); } /* the photograph has hills down there: haze instead */ c = pow(c, vec3(${SKY.gamma.toFixed(2)})) * ${SKY.range.toFixed(1)}; return stormGrade(overcast(d, c)); }
vec3 sunE() { return uSunColor * uSunIntensity * uStorm.y; }
`;
export function skyUniforms(THREE, tex) {
  return { tSky: { value: tex }, uSkyPhi: { value: SKY.phi }, uSunDir: { value: new THREE.Vector3(...SKY.sunDir) }, uSunColor: { value: new THREE.Vector3(...SKY.sunColor) }, uSunIntensity: { value: SKY.sunIntensity }, uStorm: { value: new THREE.Vector4(0, 1, 1, 0) }, uCloud: { value: new THREE.Vector4(0, 0, 0, 0) } };
}
export const roofGlassEmission = (n) => { const cs = Math.max(0, -(n[0] * SKY.sunDir[0] + n[1] * SKY.sunDir[1] + n[2] * SKY.sunDir[2])); return [0, 1, 2].map(i => SKY.roofTau * (SKY.up[i] + SKY.sunColor[i] * SKY.sunIntensity * cs)); };

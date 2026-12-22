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
vec3 skyRadiance(vec3 d) { vec3 c = textureLod(tSky, skyUV(d), 0.0).rgb; c = pow(c, vec3(${SKY.gamma.toFixed(2)})) * ${SKY.range.toFixed(1)}; return stormGrade(c); }
vec3 sunE() { return uSunColor * uSunIntensity * uStorm.y; }
`;
export function skyUniforms(THREE, tex) {
  return { tSky: { value: tex }, uSkyPhi: { value: SKY.phi }, uSunDir: { value: new THREE.Vector3(...SKY.sunDir) }, uSunColor: { value: new THREE.Vector3(...SKY.sunColor) }, uSunIntensity: { value: SKY.sunIntensity }, uStorm: { value: new THREE.Vector4(0, 1, 1, 0) } };
}
export const roofGlassEmission = (n) => { const cs = Math.max(0, -(n[0] * SKY.sunDir[0] + n[1] * SKY.sunDir[1] + n[2] * SKY.sunDir[2])); return [0, 1, 2].map(i => SKY.roofTau * (SKY.up[i] + SKY.sunColor[i] * SKY.sunIntensity * cs)); };

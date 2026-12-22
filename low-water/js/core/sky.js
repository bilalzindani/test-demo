// Photographed late-afternoon sky (CC0 HDRI) + a sun matched to it.
// Shared by the runtime shaders and the light baker.
import { SUN_DIR } from '../scene/layout.js';

export const SKY = {
  sunDir: SUN_DIR,
  sunColor: [1.0, 0.80, 0.56],
  sunIntensity: 4.3,          // irradiance/pi for a surface facing the sun
  azimuth: 3.77129,           // where the sun sits in the photograph (radians)
  range: 8, gamma: 2.6,       // encoding of sky.webp
  up: [0.33, 0.43, 0.575],    // irradiance/pi of the open sky on level ground
  ground: [0.17, 0.155, 0.13],
  roofTau: 0.10,              // diffuse transmission of the dirty roof glazing
};
SKY.phi = Math.atan2(SKY.sunDir[2], SKY.sunDir[0]);

export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunIntensity; uniform vec3 uGround; uniform float uSkyPhi;
uniform sampler2D tSky;
vec3 skyRadiance(vec3 d) {
  float u = (atan(d.z, d.x) - uSkyPhi) * 0.15915494 + ${(SKY.azimuth / (2 * Math.PI)).toFixed(6)};
  float v = 1.0 - acos(clamp(d.y, 0.0, 1.0)) * 0.63661977;
  vec3 c = textureLod(tSky, vec2(u, clamp(v, 0.004, 0.998)), 0.0).rgb;
  c = pow(c, vec3(${SKY.gamma.toFixed(2)})) * ${SKY.range.toFixed(1)};
  return d.y >= 0.0 ? c : mix(c, uGround * 0.5, smoothstep(0.0, -0.06, d.y));
}
`;
export function skyUniforms(THREE, tex) {
  return {
    tSky: { value: tex }, uSkyPhi: { value: SKY.phi },
    uSunDir: { value: new THREE.Vector3(...SKY.sunDir) },
    uSunColor: { value: new THREE.Vector3(...SKY.sunColor) },
    uSunIntensity: { value: SKY.sunIntensity },
    uGround: { value: new THREE.Vector3(...SKY.ground) },
  };
}

// emitted radiance of a roof glass pane (inner side) whose inward normal is n
export function roofGlassEmission(n) {
  const cs = Math.max(0, -(n[0] * SKY.sunDir[0] + n[1] * SKY.sunDir[1] + n[2] * SKY.sunDir[2]));
  return [0, 1, 2].map(i => SKY.roofTau * (SKY.up[i] + SKY.sunColor[i] * SKY.sunIntensity * cs));
}

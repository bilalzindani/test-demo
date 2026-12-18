// Golden-hour sky + sun model shared by the runtime shaders and the GI baker.
import { SUN_DIR } from '../scene/layout.js';

export const SKY = {
  sunDir: SUN_DIR,
  sunColor: [1.0, 0.63, 0.33],
  sunIntensity: 4.6,          // irradiance/pi for a surface facing the sun
  zenith: [0.16, 0.29, 0.58],
  horizon: [1.0, 0.72, 0.48],
  skyIntensity: 0.42,
  glow: 1.6,                  // forward-scatter glow around the sun
  ground: [0.20, 0.16, 0.11],
  roofTau: 0.035,              // diffuse transmission of the filthy roof glazing
};

// sky radiance for a unit direction (no sun disk)
export function skyRadiance(d) {
  const S = SKY;
  const y = Math.max(d[1], 0);
  const t = Math.pow(y, 0.45);
  const mu = Math.max(0, d[0] * S.sunDir[0] + d[1] * S.sunDir[1] + d[2] * S.sunDir[2]);
  const glow = S.glow * Math.pow(mu, 6) * (1 - t * 0.6);
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const base = S.horizon[i] * (1 - t) + S.zenith[i] * t;
    out[i] = (d[1] >= 0 ? base * S.skyIntensity + glow * S.sunColor[i] : S.ground[i] * S.skyIntensity * 0.6);
  }
  return out;
}

// GLSL version (must match)
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunIntensity;
uniform vec3 uZenith; uniform vec3 uHorizon; uniform float uSkyIntensity; uniform float uGlow; uniform vec3 uGround;
vec3 skyRadiance(vec3 d) {
  float y = max(d.y, 0.0);
  float t = pow(y, 0.45);
  float mu = max(0.0, dot(d, uSunDir));
  float glow = uGlow * pow(mu, 6.0) * (1.0 - t * 0.6);
  vec3 base = mix(uHorizon, uZenith, t);
  return d.y >= 0.0 ? base * uSkyIntensity + glow * uSunColor : uGround * uSkyIntensity * 0.6;
}
`;
export function skyUniforms(THREE) {
  const S = SKY;
  return {
    uSunDir: { value: new THREE.Vector3(...S.sunDir) },
    uSunColor: { value: new THREE.Vector3(...S.sunColor) },
    uSunIntensity: { value: S.sunIntensity },
    uZenith: { value: new THREE.Vector3(...S.zenith) },
    uHorizon: { value: new THREE.Vector3(...S.horizon) },
    uSkyIntensity: { value: S.skyIntensity },
    uGlow: { value: S.glow },
    uGround: { value: new THREE.Vector3(...S.ground) },
  };
}

// emitted radiance of a roof glass pane (inner side) whose inward normal is n
export function roofGlassEmission(n) {
  const S = SKY;
  const out = [-n[0], -n[1], -n[2]]; // outward
  const cs = Math.max(0, out[0] * S.sunDir[0] + out[1] * S.sunDir[1] + out[2] * S.sunDir[2]);
  const sky = skyRadiance([0, 1, 0]);
  return [0, 1, 2].map(i => S.roofTau * (sky[i] * 0.9 + S.sunColor[i] * S.sunIntensity * cs));
}

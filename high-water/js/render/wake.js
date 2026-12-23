// What the sea needs to know about boats: where their hulls are, and the picture of the wakes seen from above.
import * as THREE from '../../vendor/three.module.min.js';

// the same shape as in boats.js, for cutting the water out of a hull
const HOLE = /* glsl */`
float hullHalf(float t, float y) { float b = 0.84 * (t < 0.42 ? 1.0 - 0.26 * pow((0.42 - t) / 0.42, 2.0) : pow(max(0.0, 1.0 - pow((t - 0.42) / 0.58, 2.4)), 0.9)), k = 0.42 * pow(max(0.0, (t - 0.62) / 0.38), 2.2), s = 0.55 + 0.05 * pow(1.0 - t, 3.0) + 0.33 * t * t * t, h = clamp((y - k) / (s - k), 0.0, 1.0); if (y < k) return 0.0; return b * mix(pow(1.0 - pow(1.0 - h, 1.6), 0.31), pow(h, 0.8), smoothstep(0.5, 1.0, t)); }`;
export const WAKE = /* glsl */`
uniform sampler2D tWake; uniform vec4 uWk; uniform mat4 uBoatI[6]; uniform vec4 uBoatV[6]; uniform int uBoatN;
${HOLE}
vec3 wakeAt(vec2 xz) { vec2 q = (xz - uWk.xy) * uWk.z; if (max(abs(q.x), abs(q.y)) > 0.99) return vec3(0.0); return texture(tWake, q * 0.5 + 0.5).rgb * smoothstep(0.99, 0.85, max(abs(q.x), abs(q.y))); }
// is this bit of water inside a hull (1)?  y: foam along the planks
vec2 hulls(vec3 w) { vec2 o = vec2(0.0); for (int i = 0; i < uBoatN; i++) { vec3 q = (uBoatI[i] * vec4(w, 1.0)).xyz; if (abs(q.x) > 2.2 || abs(q.z) > 3.6) continue; float t = (2.2 - q.z) / 4.5, d = abs(q.x) - (t < 0.0 || t > 1.0 ? 0.0 : hullHalf(t, q.y)), e = max(d, max(-t, t - 1.0) * 4.5); if (uBoatV[i].z > 0.5 && t > 0.0 && t < 1.0 && d < -0.012) o.x = 1.0; float v = uBoatV[i].x, bow = smoothstep(0.35, 0.95, t); o.y = max(o.y, uBoatV[i].y * smoothstep(0.10 + 0.34 * bow * smoothstep(2.0, 9.0, v) + 0.10 * uBoatV[i].y, 0.0, e) * (0.25 + 0.75 * smoothstep(0.0, 4.0, v))); } return o; }`;

export const wakeTarget = () => ({ rt: new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }), wk: { value: new THREE.Vector4(1e6, 1e6, 2 / 102.4, 0) }, I: { value: [...Array(6)].map(() => new THREE.Matrix4()) }, V: { value: [...Array(6)].map(() => new THREE.Vector4()) }, n: { value: 0 } });

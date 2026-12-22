// Baked light: the building light map, the ground light map and the light in the air. Without a bake everything falls back to open sky.
import * as THREE from '../../vendor/three.module.min.js';
import { SKY } from '../core/sky.js';
import { bitmapTexture } from './textures.js';
import { fetchPacked } from '../map/models.js';

const HF = THREE.HalfFloatType, h = THREE.DataUtils.toHalfFloat;
const tune = (t, type, fmt = THREE.RGBAFormat) => { t.format = fmt; t.type = type; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; if ('wrapR' in t) t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.generateMipmaps = false; t.flipY = false; t.needsUpdate = true; return t; };
const flat = (c, d3) => { const a = new Uint16Array([...c.map(h), h(1)]); return tune(d3 ? new THREE.Data3DTexture(a, 1, 1, 1) : new THREE.DataTexture(a, 1, 1), HF); };
export async function loadLight(base) {
  const U = { tLM: { value: null }, tLMc: { value: null }, tTLM: { value: null }, tPrbA: { value: null }, tPrbD: { value: null }, tFineA: { value: null }, tFineD: { value: null }, tBrick: { value: null }, uPrb: { value: new THREE.Vector4(1, 1, 1, 640) }, uFine: { value: new THREE.Vector4(1, 1, 1, 0) } };
  const J = base && await fetch(base + '/bake.json').then(r => r.ok ? r.json() : null).catch(() => null);
  if (!J) { const up = SKY.up, D = tune(new THREE.Data3DTexture(new Uint8Array([128, 128 + 26, 128, 255]), 1, 1, 1), THREE.UnsignedByteType); U.tLM.value = tune(new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1), THREE.UnsignedByteType); U.tLMc.value = flat(up.map(v => v * 0.8)); U.tTLM.value = flat(up); U.tPrbA.value = flat(up.map(v => v * 0.7), true); U.tPrbD.value = D; U.tFineA.value = flat(up, true); U.tFineD.value = D; U.tBrick.value = tune(new THREE.DataTexture(new Float32Array(4), 1, 1), THREE.FloatType); return U; }
  const [lm, buf, ground] = await Promise.all([bitmapTexture(base + '/lightmap.webp', false, false, true), fetchPacked(base + '/light.b64.txt'), bitmapTexture(base + '/ground.webp', false, false, true)]); lm.wrapS = lm.wrapT = THREE.ClampToEdgeWrapping; lm.generateMipmaps = false; lm.minFilter = THREE.LinearFilter; lm.anisotropy = 1; U.tLM.value = lm;
  let o = 0; const take = (n, T) => { const a = new T(buf.slice(o, o + n * T.BYTES_PER_ELEMENT)); o += n * T.BYTES_PER_ELEMENT; return a; }; const [cw, ch] = J.coarse; U.tLMc.value = tune(new THREE.DataTexture(take(cw * ch * 4, Uint16Array), cw, ch), HF);
  const [nx, nz, ny, step] = J.air; U.tPrbA.value = tune(new THREE.Data3DTexture(take(nx * nz * ny * 4, Uint16Array), nx, nz, ny), HF); U.uPrb.value.set(nx, nz, ny, step); const [fw, fh, fl, bw, bh] = J.fine; U.tFineA.value = tune(new THREE.Data3DTexture(take(fw * fh * fl * 4, Uint16Array), fw, fh, fl), HF); U.uFine.value.set(bw, bh, fl, 1); const br = take(80 * 80 * 4, Float32Array); const bt = tune(new THREE.DataTexture(br, 80, 80), THREE.FloatType); bt.minFilter = bt.magFilter = THREE.NearestFilter; U.tBrick.value = bt;
  U.tPrbD.value = tune(new THREE.Data3DTexture(take(nx * nz * ny * 4, Uint8Array), nx, nz, ny), THREE.UnsignedByteType); U.tFineD.value = tune(new THREE.Data3DTexture(take(fw * fh * fl * 4, Uint8Array), fw, fh, fl), THREE.UnsignedByteType); ground.wrapS = ground.wrapT = THREE.ClampToEdgeWrapping; U.ground = ground; U.groundScale = J.ground; U.tTLM.value = flat(SKY.up); U.bricks = br; return U;
}
// the ground map is stored as square roots in a picture; unfold it once to linear half floats
export function unfoldGround(renderer, U) {
  if (!U.ground) return; const t = new THREE.WebGLRenderTarget(641, 641, { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { t: { value: U.ground }, k: { value: U.groundScale } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'precision highp float; out vec4 o; uniform sampler2D t; uniform float k; void main() { vec3 c = texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb; o = vec4(c * c * k, 1.0); }' });
  const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); renderer.setRenderTarget(t); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(null); U.tTLM.value = t.texture;
}

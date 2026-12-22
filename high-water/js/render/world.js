// The built island: architecture drawn with one multi-draw call per material, props and trees as instances, distant trees as pictures.
import * as THREE from '../../vendor/three.module.min.js';
import { MATS, TWO_SIDED } from '../map/materials.js';
import { VERT, FRAG, SHADOW_FRAG } from './surface.js';

const v3 = (a) => new THREE.Vector3(...a), I = new THREE.Matrix4();
export const still = (o) => { o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; o.frustumCulled = false; return o; };
export const surface = (uniforms, defines, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms, defines, ...o });
export const shadowMat = (u, defines, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: SHADOW_FRAG, defines, uniforms: u, side: THREE.DoubleSide, colorWrite: false, ...o });
export const PLAIN = () => ({ uScale: { value: 1 }, uTint: { value: v3([1, 1, 1]) }, uRough: { value: 1 }, uMetal: { value: 0 }, uGrime: { value: 0 }, uMoss: { value: 0 }, uStreak: { value: 0 }, uMacro: { value: 0.15 }, uWet: { value: 0 }, uPom: { value: 0 }, uNrmK: { value: 1 }, uSway: { value: 0 } });

const CELL = 24;
// triangles sorted by map square; each view draws only the squares it can see
class Cells {
  constructor(list, far) { // list: [{start, count, min, max}]
    this.r = list; this.far = far; this.c = list.map(q => new THREE.Vector3().addVectors(q.min, q.max).multiplyScalar(0.5)); this.rad = list.map((q, i) => q.max.distanceTo(this.c[i]));
  }
  mesh(geo, mat) { const m = still(new THREE.Mesh(geo, mat)); m.isBatchedMesh = true; m._multiDrawInstances = null; m._matricesTexture = null; m._indirectTexture = null; m._colorsTexture = null; m.colorTexture = null; m._multiDrawStarts = new Int32Array(this.r.length); m._multiDrawCounts = new Int32Array(this.r.length); m._multiDrawCount = 0; m.userData.cells = this; return m; }
  cull(m, fr, eye, farK, minD = 0) { let n = 0; const bytes = m.geometry.index.array.BYTES_PER_ELEMENT; for (let i = 0; i < this.r.length; i++) { const c = this.c[i], d = Math.hypot(c.x - eye.x, c.z - eye.z) - this.rad[i]; if (d > this.far * farK) continue; let ok = true; for (let p = 0; p < 6; p++) if (fr[p].distanceToPoint(c) < -this.rad[i]) { ok = false; break; } if (!ok) continue; m._multiDrawStarts[n] = this.r[i].start * bytes; m._multiDrawCounts[n++] = this.r[i].count; } m._multiDrawCount = n; m.visible = n > 0; return n; }
}
function sortCells(pos, idx) {
  const g = new Map(); for (let i = 0; i < idx.length; i += 3) { const a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2], x = (pos[a] + pos[b] + pos[c]) / 3, z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3, k = Math.floor(x / CELL) * 1000 + Math.floor(z / CELL); let l = g.get(k); if (!l) g.set(k, l = []); l.push(idx[i], idx[i + 1], idx[i + 2]); }
  const out = new Uint32Array(idx.length), list = []; let o = 0; for (const l of g.values()) { const min = new THREE.Vector3(1e9, 1e9, 1e9), max = new THREE.Vector3(-1e9, -1e9, -1e9), p = new THREE.Vector3(); for (const i of l) { p.set(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]); min.min(p); max.max(p); } out.set(l, o); list.push({ start: o, count: l.length, min, max }); o += l.length; } return [out, list];
}

export function materialFor(mk, b, tex, shared, extra = {}) {
  const M = MATS[mk], T = tex.textures[M.tex], L = M.layer && tex.textures[M.layer.tex], t = M.tile, defines = {};
  const u = Object.assign({}, shared, { tAlb: { value: T.a }, tNrm: { value: T.n }, uScale: { value: M.scale }, uTint: { value: v3(M.tint) }, uRough: { value: M.rough }, uMetal: { value: M.metal }, uGrime: { value: M.grime }, uMoss: { value: M.moss }, uStreak: { value: M.streak }, uMacro: { value: M.macro }, uWet: { value: M.wet }, uPom: { value: M.pom }, uNrmK: { value: M.nrm }, uSway: { value: M.sway ? 1 : 0 } });
  if (L) { defines.LAYER = 1; Object.assign(u, { tAlb2: { value: L.a }, tNrm2: { value: L.n }, uLayer: { value: new THREE.Vector4(M.layer.scale, M.layer.amt, M.layer.soft ?? 0.03, M.layer.h ?? 0.25) }, uLayerTint: { value: v3(M.layer.tint || [1, 1, 1]) } }); }
  if (t) { defines.TILE = 1; Object.assign(u, { uTile: { value: new THREE.Vector4(t.w, t.h, t.g, t.bond ? 1 : 0) }, uTileB: { value: new THREE.Vector4(t.miss, t.rough, t.tilt, t.lanes ? 1 : 0) }, uTileC1: { value: v3(t.c1) }, uTileC2: { value: v3(t.c2) }, uTileC3: { value: v3(t.c3 || [0, 0, 0]) }, uGrout: { value: v3(t.grout) }, uAccent: { value: new THREE.Vector4(...(t.band || [0, 0]), 0, 0) } }); }
  if (M.pom && shared.pom !== false) defines.POM = 1; if (b.lm) defines.LM = 1; if (M.atlas || (b.decal && mk !== 'grate')) defines.ATLAS = 1; if (M.alphaTest) defines.CUTOUT = 1; if (M.leaf) defines.LEAF = 1; if (M.crown) defines.CROWN = 1; if (M.thick) defines.THICK = 1; if (M.blend) defines.BLEND = 1;
  if (M.emissive === 'roof') defines.ROOFGLASS = 1; else if (M.emissive) defines.EMISSIVE = M.emissive.toFixed(2); if (TWO_SIDED.has(mk)) defines.TWOSIDED = 1; Object.assign(defines, extra);
  const m = surface(u, defines, { side: TWO_SIDED.has(mk) ? THREE.DoubleSide : THREE.FrontSide, transparent: !!M.blend, depthWrite: !M.blend });
  if (b.decal || M.blend) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; }
  if (M.blend) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  return m;
}

export class StaticWorld {
  constructor(B, tex, shared, scenes) { // scenes: {main, sh: [near, mid, island]}
    this.main = []; this.shadow = scenes.sh.map(() => []); const opaque = { pos: [], idx: [] };
    for (const b of B.batches.values()) {
      const mk = b.baseMat || b.mat, M = MATS[mk]; if (M.special) continue; const n = b.pos.length / 3, [idx, list] = sortCells(b.pos, b.idx), g = new THREE.BufferGeometry(), att = (k, a, s, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, s, norm));
      const P = new Float32Array(b.pos), Nn = new Int8Array(n * 4), C = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { Nn[4 * i + k] = Math.round(b.nrm[3 * i + k] * 127); C[4 * i + k] = Math.max(0, Math.min(255, b.col[4 * i + k] * 127.5)); } C[4 * i + 3] = Math.max(0, Math.min(255, b.col[4 * i + 3] * 255)); }
      att('position', P, 3); att('normal', Nn, 4, true); att('uv', new Float32Array(b.uv), 2); att('col4', new Float32Array(b.col), 4); att('aux', new Float32Array(b.aux), 1); if (b.lm) att('uvl', new Float32Array(b.uv2), 2); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(idx) : idx, 1));
      const cells = new Cells(list, b.lm ? 1e4 : 170), mat = materialFor(mk, b, tex, shared), m = cells.mesh(g, mat); m.renderOrder = M.blend ? 2 : b.decal ? 1 : 0; scenes.main.add(m); this.main.push(m);
      if (b.decal || M.blend) continue;
      if (M.alphaTest) { const sm = shadowMat({ tAlb: mat.uniforms.tAlb, uScale: mat.uniforms.uScale, uSway: mat.uniforms.uSway, uTime: shared.uTime, uWind: shared.uWind }, { ...(mat.defines.ATLAS ? { ATLAS: 1 } : {}), CUTOUT: 1 }); scenes.sh.forEach((s, k) => { const q = cells.mesh(g, sm); s.add(q); this.shadow[k].push(q); }); }
      else { const o = opaque.pos.length / 3; for (const v of b.pos) opaque.pos.push(v); for (const i of b.idx) opaque.idx.push(i + o); }
    }
    { const [idx, list] = sortCells(opaque.pos, opaque.idx), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(opaque.pos), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); const cells = new Cells(list, 1e4), sm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() {}', side: THREE.DoubleSide, colorWrite: false }); scenes.sh.forEach((s, k) => { const q = cells.mesh(g, sm); s.add(q); this.shadow[k].push(q); }); }
  }
  cull(list, fr, eye, farK = 1) { for (const m of list) m.userData.cells.cull(m, fr, eye, farK); }
}

// ---- instanced models. Each view (camera, two shadow cascades) keeps its own list and rebuilds it only after moving a little
const _s = new THREE.Sphere();
export function modelGeometry(l) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(l.pos, 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(l.nrm, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(l.uv, 2, true)); g.setIndex(new THREE.BufferAttribute(l.idx, 1)); return g; }
export function modelMaterial(md, p, l, tex, shared, o = {}) {
  const T = tex.models[p.tex], size = [0, 1, 2].map(i => md.max[i] - md.min[i]), u = Object.assign({}, shared, PLAIN(), { tAlb: { value: T.a }, tNrm: { value: T.n }, uMacro: { value: md.plant ? 0.5 : 0.15 }, uSway: { value: md.plant ? (size[1] > 2 ? 1.0 : 0.6) : 0 }, uBoxMin: { value: v3(md.min) }, uBoxSize: { value: v3(size) }, uUvr: { value: new THREE.Vector4(...l.uvr) } });
  const d = { MODEL: 1, TWOSIDED: 1, ...(T.cut ? { CUTOUT: 1 } : {}), ...(p.leaf ? { LEAF: 1 } : {}), ...(p.leaf === 2 ? { CROWN: 1 } : {}) }; return { mat: surface({ ...u, ...(o.u || {}) }, { ...d, ...(o.d || {}) }, { side: THREE.DoubleSide }), sh: shadowMat({ ...u, ...(o.u || {}) }, { MODEL: 1, ...(T.cut ? { CUTOUT: 1 } : {}), ...(o.sd || {}) }) };
}
export class Instances {
  constructor(list, lib, tex, shared, scenes) {
    this.views = [scenes.main, scenes.sh[0], scenes.sh[1]].map((scene, v) => ({ scene, sets: new Map(), eye: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3() })); this.types = new Map(); this.scenes = scenes;
    for (const o of list) { let t = this.types.get(o.id); if (!t) this.types.set(o.id, t = { id: o.id, md: lib.models[o.id], items: [] }); const md = t.md, M = new THREE.Matrix4().fromArray(o.m), c = v3([0, 1, 2].map(i => (md.min[i] + md.max[i]) / 2)).applyMatrix4(M), r = Math.hypot(...[0, 1, 2].map(i => (md.max[i] - md.min[i]) / 2)) * M.getMaxScaleOnAxis(); t.items.push({ m: o.m, x: c.x, y: c.y, z: c.z, r, tint: o.tint, far: o.far, tree: o.tree ? 1 : 0 }); }
    for (const t of this.types.values()) { t.parts = t.md.parts.map(p => [p.l0, p.l1].map(l => ({ g: modelGeometry(l), ...modelMaterial(t.md, p, l, tex, shared) })));
      this.views.forEach((V, v) => { const n = t.items.length; V.sets.set(t.id, [0, 1].map(k => { const m = new Float32Array(n * 16), tint = new Float32Array(n * 4), am = new THREE.InstancedBufferAttribute(m, 16), at = new THREE.InstancedBufferAttribute(tint, 4); am.setUsage(THREE.DynamicDrawUsage); at.setUsage(THREE.DynamicDrawUsage); const meshes = t.parts.map(p => { const g = new THREE.BufferGeometry(); for (const a in p[k].g.attributes) g.setAttribute(a, p[k].g.attributes[a]); g.setIndex(p[k].g.index); g.setAttribute('iTint', at); const q = still(new THREE.InstancedMesh(g, v ? p[k].sh : p[k].mat, 0)); q.instanceMatrix = am; q.count = 0; q.visible = false; V.scene.add(q); return q; }); return { am, at, meshes, n: 0 }; })); }); }
  }
  // fills view v. o: {fr: planes, pad (m), lodScale, farK, small, maxD, treeD}
  select(v, eye, dir, fr, o) {
    const V = this.views[v]; if (V.eye.distanceToSquared(eye) < o.move * o.move && V.dir.dot(dir) > (o.turn ?? 0.985) && !o.force) return false; V.eye.copy(eye); V.dir.copy(dir); const k = o.lodScale || 1;
    for (const t of this.types.values()) { const S = V.sets.get(t.id); S[0].n = S[1].n = 0; for (const it of t.items) { const d = Math.max(0.01, Math.hypot(it.x - eye.x, it.y - eye.y, it.z - eye.z) - it.r); if (d > (it.tree ? o.treeD : Math.min(it.far * o.farK, o.maxD ?? 1e9))) continue; if (o.small && it.r / d < o.small) continue; let ok = true; for (let p = 0; p < 6; p++) { const q = fr[p]; if (q.normal.x * it.x + q.normal.y * it.y + q.normal.z * it.z + q.constant < -it.r - o.pad) { ok = false; break; } } if (!ok) continue; const s = S[v || d * k > 5 + it.r * 4.5 ? 1 : 0], i = s.n++; s.am.array.set(it.m, i * 16); const a = s.at.array; a[4 * i] = it.tint[0]; a[4 * i + 1] = it.tint[1]; a[4 * i + 2] = it.tint[2]; a[4 * i + 3] = 1; }
      for (const s of S) { for (const m of s.meshes) { m.count = s.n; m.visible = s.n > 0; } if (s.n) { s.am.clearUpdateRanges(); s.am.addUpdateRange(0, s.n * 16); s.am.needsUpdate = true; s.at.clearUpdateRanges(); s.at.addUpdateRange(0, s.n * 4); s.at.needsUpdate = true; } } }
    return true;
  }
  // everything once, for the fixed shadow map of the island
  shadowAll(scene) { const out = []; for (const t of this.types.values()) { if (t.md.plant && !t.items[0].tree) continue; const n = t.items.length, m = new Float32Array(n * 16); t.items.forEach((it, i) => m.set(it.m, i * 16)); const am = new THREE.InstancedBufferAttribute(m, 16), at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(1), 4); for (const p of t.parts) { const g = new THREE.BufferGeometry(); for (const a in p[1].g.attributes) g.setAttribute(a, p[1].g.attributes[a]); g.setIndex(p[1].g.index); g.setAttribute('iTint', at); const q = still(new THREE.InstancedMesh(g, p[1].sh, n)); q.instanceMatrix = am; scene.add(q); out.push(q); } } return () => { for (const q of out) { scene.remove(q); q.geometry.dispose(); } }; }
}

// ---- distant trees: photographs of the real models taken from twelve sides when the game starts
const YAWS = 12, IT = 256;
export class Impostors {
  constructor(renderer, trees, inst, shared, scene) {
    const ids = [...new Set(trees.map(t => t.id))]; this.rt = new THREE.WebGLRenderTarget(YAWS * IT, ids.length * IT, { count: 2, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true }); const cam = new THREE.OrthographicCamera(); this.box = {};
    renderer.setRenderTarget(this.rt); renderer.setClearColor(0, 0); renderer.clear();
    ids.forEach((id, row) => { const t = inst.types.get(id), md = t.md, R = Math.max(Math.hypot(Math.max(-md.min[0], md.max[0]), Math.max(-md.min[2], md.max[2])), (md.max[1] - md.min[1]) / 2) * 1.02, cy = (md.min[1] + md.max[1]) / 2; this.box[id] = [R, cy, row];
      const sc = new THREE.Scene(); t.parts.forEach((p, k) => { const s = p[0].mat, m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: s.uniforms, defines: s.defines, vertexShader: 'uniform vec3 uBoxMin, uBoxSize; uniform vec4 uUvr; out vec2 vU; out vec3 vN; out float vA; void main() { vU = mix(uUvr.xy, uUvr.zw, uv); vN = normal; vA = clamp(length(normal) * 2.0 - 1.0, 0.0, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(uBoxMin + position * uBoxSize, 1.0); }',
        fragmentShader: `precision highp float; layout(location = 0) out vec4 a; layout(location = 1) out vec4 b; in vec2 vU; in vec3 vN; in float vA; uniform sampler2D tAlb; void main() { vec4 A = texture(tAlb, vU);\n#ifdef CUTOUT\n if (A.a < 0.4) discard;\n#endif\n float lf = 0.0; vec3 c = A.rgb;\n#ifdef LEAF\n lf = 1.0; c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.70);\n#endif\n a = vec4(sqrt(c) , 1.0); b = vec4(normalize(vN) * 0.5 + 0.5, lf > 0.5 ? 0.35 + 0.65 * vA : 0.25); }` }); const q = still(new THREE.Mesh(p[0].g, m)); sc.add(q); });
      for (let y = 0; y < YAWS; y++) { const a = y / YAWS * Math.PI * 2; cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 0; cam.far = 4 * R; cam.updateProjectionMatrix(); cam.position.set(Math.sin(a) * 2 * R, cy, Math.cos(a) * 2 * R); cam.lookAt(0, cy, 0); cam.updateMatrixWorld(); this.rt.viewport.set(y * IT, row * IT, IT, IT); this.rt.scissor.set(y * IT, row * IT, IT, IT); this.rt.scissorTest = true; renderer.setRenderTarget(this.rt); renderer.render(sc, cam); } });
    this.rt.scissorTest = false; this.rt.viewport.set(0, 0, YAWS * IT, ids.length * IT); renderer.setRenderTarget(null); this.trees = trees; const n = trees.length;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = new Float32Array(n * 4), C = new Float32Array(n * 4); trees.forEach((t, i) => { const [R, cy, row] = this.box[t.id]; A.set([t.x, t.y + cy * t.s, t.z, R * t.s], 4 * i); C.set([t.ry, row, (t.x * 7.13 + t.z * 3.7) % 1, 0], 4 * i); }); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 4)); g.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...shared, tA: { value: this.rt.textures[0] }, tB: { value: this.rt.textures[1] }, uNear: { value: 60 } }, vertexShader: /* glsl */`in vec4 iA, iC; uniform vec3 uEye; uniform float uNear, uFrame; out vec2 vU; out vec3 vWorld; out vec4 vRot; flat out float vSeed;
      void main() { vec3 d = uEye - iA.xyz; float L = length(d.xz); vec2 f = d.xz / max(L, 0.01); float yaw = atan(f.x, f.y) - iC.x, q = yaw / 6.2831853 * ${YAWS}.0; q = floor(q + 0.5); q = mod(q, ${YAWS}.0); vU = vec2((q + position.x * 0.5 + 0.5) / ${YAWS}.0, (iC.y + position.y * 0.5 + 0.5) / ${ids.length}.0);
        vec3 p = iA.xyz + vec3(f.y, 0.0, -f.x) * position.x * iA.w + vec3(0.0, position.y * iA.w, 0.0); vWorld = p + vec3(f.x, 0.0, f.y) * iA.w * 0.35; vRot = vec4(cos(iC.x), sin(iC.x), iC.z, 0.0); vSeed = iC.z; gl_Position = L < uNear ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: IMP_FRAG }); const m = still(new THREE.Mesh(g, this.mat)); m.renderOrder = 0; scene.add(m); this.mesh = m;
  }
}
import { COMMON, PROBE, GROUND } from './glsl.js';
import { SKY_GLSL } from '../core/sky.js';
const IMP_FRAG = /* glsl */`
precision highp float; precision highp sampler3D; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; in vec2 vU; in vec3 vWorld; in vec4 vRot; flat in float vSeed; uniform sampler2D tA, tB; uniform float uFrame, uAmb;
${SKY_GLSL}
${COMMON}
${GROUND}
${PROBE}
void main() { vec4 a = texture(tA, vU); if (a.a < 0.45) discard; vec4 b = texture(tB, vU); vec3 n = b.xyz / max(b.w > 0.0 ? 1.0 : 1.0, 1.0) * 2.0 - 1.0; n = normalize(vec3(vRot.x * n.x + vRot.y * n.z, n.y, -vRot.y * n.x + vRot.x * n.z)); vec3 c = a.rgb / a.a; c *= c; float leaf = step(0.3, b.w), ao = leaf > 0.5 ? clamp((b.w - 0.35) / 0.65, 0.0, 1.0) : 0.6;
  vec3 A, D; probeFetch(vWorld, A, D); vec3 irr = stormGrade(mix(probeE(A, D, n), A, 0.5)) * uAmb * (0.45 + 0.55 * ao); c *= (0.65 + 0.35 * ao) * (0.85 + 0.3 * vSeed); o0 = vec4(sqrt(c), leaf > 0.5 ? 0.87 : 0.0); o1 = vec4(encodeN(n) * 0.5 + 0.5, 0.9, 1.0); o2 = vec4(irr, 1.0); }`;

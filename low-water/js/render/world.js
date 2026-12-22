// World meshes: static architecture batches and instanced photoscanned models.
import * as THREE from '../../vendor/three.module.min.js';
import { MATS, TWO_SIDED } from '../scene/materials.js';
import { SKY } from '../core/sky.js';
import { WATER_Y } from '../scene/layout.js';
import { VERT, FRAG, GLASS_FRAG, SHADOW_FRAG } from './shaders.js';
export { COMMON_GLSL } from './shaders.js';

// split a batch's triangles into spatial cells for frustum culling
function splitBatch(b, cell) {
  const groups = new Map();
  for (let i = 0; i < b.idx.length; i += 3) {
    const a = b.idx[i], c = b.idx[i + 1], d = b.idx[i + 2];
    const cx = (b.pos[3 * a] + b.pos[3 * c] + b.pos[3 * d]) / 3, cz = (b.pos[3 * a + 2] + b.pos[3 * c + 2] + b.pos[3 * d + 2]) / 3;
    const k = Math.floor(cx / cell) + ',' + Math.floor(cz / cell);
    let g = groups.get(k); if (!g) groups.set(k, g = []);
    g.push(a, c, d);
  }
  const out = [];
  for (const idx of groups.values()) {
    const remap = new Map(); const ord = [];
    const ni = new Uint32Array(idx.length);
    for (let i = 0; i < idx.length; i++) { let r = remap.get(idx[i]); if (r === undefined) { r = ord.length; remap.set(idx[i], r); ord.push(idx[i]); } ni[i] = r; }
    const n = ord.length;
    const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), U = new Float32Array(n * 2), U2 = new Float32Array(n * 2), C = new Float32Array(n * 4), X = new Float32Array(n);
    ord.forEach((v, j) => {
      P.set(b.pos.slice(3 * v, 3 * v + 3), 3 * j); Nn.set(b.nrm.slice(3 * v, 3 * v + 3), 3 * j);
      U.set(b.uv.slice(2 * v, 2 * v + 2), 2 * j); U2.set(b.uv2.slice(2 * v, 2 * v + 2), 2 * j);
      C.set(b.col.slice(4 * v, 4 * v + 4), 4 * j); X[j] = b.aux[v];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('uvl', new THREE.BufferAttribute(U2, 2));
    g.setAttribute('col4', new THREE.BufferAttribute(C, 4));
    g.setAttribute('aux', new THREE.BufferAttribute(X, 1));
    g.setIndex(new THREE.BufferAttribute(ni, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    out.push(g);
  }
  return out;
}


// every mesh shares this matrix: identity normally, a mirror about the water plane for reflections
export const WORLD = new THREE.Matrix4();
const share = (m) => { m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.matrixWorld = WORLD; };
const v3 = (a) => new THREE.Vector3(...a);

export function createWorld(B, tex, shared, lib) {
  const group = new THREE.Group(); share(group); group.matrixWorld = new THREE.Matrix4();
  const meshes = [];
  const mkShadow = (uniforms, defines, model) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: SHADOW_FRAG, defines, uniforms, side: THREE.DoubleSide });
  for (const b of B.batches.values()) {
    const mk = b.baseMat || b.mat;
    const M = MATS[mk];
    if (!M) throw new Error('no material ' + mk);
    if (M.special === 'glass') {
      const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: GLASS_FRAG,
        uniforms: Object.assign({}, shared, { uSway: { value: 0 } }), side: THREE.DoubleSide, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
      for (const g of splitBatch(b, 18)) { const m = new THREE.Mesh(g, mat); share(m); m.userData = { cast: false, shadowMat: mat }; m.renderOrder = 3; group.add(m); meshes.push(m); }
      continue;
    }
    if (M.special) continue;
    const T = tex.textures[M.tex]; const L = M.layer && tex.textures[M.layer.tex]; const t = M.tile;
    const uniforms = Object.assign({}, shared, {
      tAlb: { value: T.a }, tNrm: { value: T.n },
      uScale: { value: M.scale }, uTint: { value: v3(M.tint) },
      uRough: { value: M.rough }, uMetal: { value: M.metal }, uGrime: { value: M.grime }, uMoss: { value: M.moss },
      uStreak: { value: M.streak }, uMacro: { value: M.macro }, uWet: { value: M.wet }, uPom: { value: M.pom }, uNrmK: { value: M.nrm },
      uSway: { value: M.sway ? 1 : 0 },
    });
    const defines = {};
    if (L) { defines.LAYER = 1; Object.assign(uniforms, { tAlb2: { value: L.a }, tNrm2: { value: L.n }, uLayer: { value: new THREE.Vector4(M.layer.scale, M.layer.amt, M.layer.soft ?? 0.03, M.layer.h ?? 0.25) }, uLayerTint: { value: v3(M.layer.tint || [1, 1, 1]) } }); }
    if (t) { defines.TILE = 1; Object.assign(uniforms, { uTile: { value: new THREE.Vector4(t.w, t.h, t.g, t.bond ? 1 : 0) }, uTileB: { value: new THREE.Vector4(t.miss, t.rough, t.tilt, t.lanes ? 1 : 0) }, uTileC1: { value: v3(t.c1) }, uTileC2: { value: v3(t.c2) }, uTileC3: { value: v3(t.c3 || [0, 0, 0]) }, uGrout: { value: v3(t.grout) }, uAccent: { value: new THREE.Vector4(...(t.band || [0, 0]), 0, 0) } }); }
    if (M.pom) defines.POM = 1;
    if (b.lm) defines.LM = 1;
    if (M.atlas || (b.decal && mk !== 'grate')) defines.ATLAS = 1;
    if (M.alphaTest) defines.CUTOUT = 1;
    if (M.leaf) defines.LEAF = 1; if (M.crown) defines.CROWN = 1; if (M.thick) defines.THICK = 1;
    if (M.blend) defines.BLEND = 1;
    if (M.emissive === 'roof') defines.ROOFGLASS = 1; else if (M.emissive) defines.EMISSIVE = M.emissive.toFixed(2);
    if (TWO_SIDED.has(mk)) defines.TWOSIDED = 1;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms, defines,
      side: TWO_SIDED.has(mk) ? THREE.DoubleSide : THREE.FrontSide,
      transparent: !!M.blend, depthWrite: !M.blend,
    });
    if (b.decal || M.blend) { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4; }
    if (M.blend) {
      mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.SrcAlphaFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
      mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
    }
    const sd = {}; for (const k of ['ATLAS', 'CUTOUT']) if (defines[k]) sd[k] = 1;
    const shadowMat = mkShadow({ tAlb: uniforms.tAlb, uScale: uniforms.uScale, uSway: uniforms.uSway, uTime: shared.uTime }, sd);
    for (const g of splitBatch(b, 18)) {
      const m = new THREE.Mesh(g, mat); share(m);
      m.userData = { shadowMat, cast: !b.decal && !M.blend };
      m.renderOrder = M.blend ? 2 : b.decal ? 1 : 0;
      group.add(m); meshes.push(m);
    }
  }
  const inst = lib ? new Instances(B.models, lib, tex.models, shared, mkShadow) : null;
  if (inst) { for (const m of inst.meshes) { group.add(m); meshes.push(m); } }
  return { group, meshes, inst };
}

// ---- instanced models with two levels of detail, culled on the CPU for every view
const _s = new THREE.Sphere(), _f = new THREE.Frustum(), _m = new THREE.Matrix4();
class Instances {
  constructor(list, lib, textures, shared, mkShadow) {
    this.meshes = []; this.types = new Map();
    for (const o of list) { let t = this.types.get(o.id); if (!t) this.types.set(o.id, t = { md: lib.models[o.id], items: [], sets: [[], []] }); 
      const md = t.md; const c = v3([0, 1, 2].map(i => (md.min[i] + md.max[i]) / 2)); const M = new THREE.Matrix4().fromArray(o.m); const s = M.getMaxScaleOnAxis();
      const r = Math.hypot(...[0, 1, 2].map(i => (md.max[i] - md.min[i]) / 2)) * s; c.applyMatrix4(M);
      t.items.push({ m: o.m, c, r, tint: o.tint, far: o.far, lod: 0 }); }
    for (const [id, t] of this.types) {
      const md = t.md, n = t.items.length; const size = [0, 1, 2].map(i => md.max[i] - md.min[i]);
      md.parts.forEach((p) => {
        const T = textures[p.tex];
        const uniforms = Object.assign({}, shared, {
          tAlb: { value: T.a }, tNrm: { value: T.n }, uScale: { value: 1 }, uTint: { value: v3([1, 1, 1]) }, uRough: { value: 1 }, uMetal: { value: 0 },
          uGrime: { value: 0 }, uMoss: { value: 0 }, uStreak: { value: 0 }, uMacro: { value: md.plant ? 0.5 : 0.15 }, uWet: { value: 0 }, uPom: { value: 0 }, uNrmK: { value: 1 },
          uSway: { value: md.plant ? (size[1] > 2 ? 1.0 : 0.6) : 0 }, uBoxMin: { value: v3(md.min) }, uBoxSize: { value: v3(size) },
        });
        const cut = T.cut;
        [p.l0, p.l1].forEach((l, k) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(l.pos, 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(l.nrm, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(l.uv, 2, true));
          g.setIndex(new THREE.BufferAttribute(l.idx, 1));
          const tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); tint.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iTint', tint);
          const uu = Object.assign({}, uniforms, { uUvr: { value: new THREE.Vector4(...l.uvr) } });
          const defines = { MODEL: 1, TWOSIDED: 1 }; if (cut) defines.CUTOUT = 1; if (p.leaf) defines.LEAF = 1; if (p.leaf === 2) defines.CROWN = 1;
          const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: uu, defines, side: THREE.DoubleSide });
          const sd = { MODEL: 1 }; if (cut) sd.CUTOUT = 1;
          const mesh = new THREE.InstancedMesh(g, mat, n); share(mesh); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0;
          mesh.userData = { cast: true, plant: md.plant, inst: true, shadowMat: mkShadow(uu, sd) };
          t.sets[k].push(mesh); this.meshes.push(mesh);
        });
      });
    }
  }
  // choose what this view draws. o: {lodScale, small: skip small plants, all: ignore culling, near}
  select(cam, o = {}) {
    if (cam) { _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(WORLD); _f.setFromProjectionMatrix(_m); }
    const e = o.eye || (cam && cam.position); const k = o.lodScale || 1;
    for (const [id, t] of this.types) {
      const cnt = [0, 0];
      if (id !== o.skip) for (const it of t.items) {
        let lod = 0;
        if (e) { const d = Math.max(0.01, it.c.distanceTo(e) - it.r); if (d > (o.maxD ?? it.far)) continue; if (o.small && it.r / d < o.small) continue; lod = d * k > (it.lod ? 5.0 : 6.0) + it.r * 5 ? 1 : 0; if (!o.eye) it.lod = lod; }
        if (o.forceLod !== undefined) lod = o.forceLod;
        if (cam && !o.all) { _s.center.copy(it.c); _s.radius = it.r * 1.05; if (!_f.intersectsSphere(_s)) continue; }
        const i = cnt[lod]++;
        for (const m of t.sets[lod]) { m.instanceMatrix.array.set(it.m, i * 16); const a = m.geometry.attributes.iTint.array; a[i * 4] = it.tint[0]; a[i * 4 + 1] = it.tint[1]; a[i * 4 + 2] = it.tint[2]; }
      }
      for (let l = 0; l < 2; l++) for (const m of t.sets[l]) { m.count = cnt[l]; if (cnt[l]) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, cnt[l] * 16); m.instanceMatrix.needsUpdate = true; m.geometry.attributes.iTint.needsUpdate = true; } m.visible = cnt[l] > 0; }
    }
  }
}

// shared uniforms for all world materials
export function sharedUniforms(bake, probeTex, lmTex, noise, skyU) {
  return Object.assign({
    tNoise: { value: noise }, tLM: { value: lmTex }, tLMc: { value: probeTex.C },
    tProbeA: { value: probeTex.A }, tProbeD: { value: probeTex.D },
    tShadow: { value: null }, tShadowB: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowMatB: { value: new THREE.Matrix4() }, uShadowInfo: { value: new THREE.Vector4() }, uShadowInfoB: { value: new THREE.Vector4() }, uShadowOn: { value: 1 },
    uProbeMin: { value: new THREE.Vector3(...bake.probes.min) }, uProbeDims: { value: new THREE.Vector3(...bake.probes.dims) }, uProbeStep: { value: bake.probes.step },
    uGI: { value: 1 }, uTime: { value: 0 }, uFrame: { value: 0 }, uSingle: { value: 0 }, uClipY: { value: -1e3 }, uEye: { value: new THREE.Vector3() }, uWaterY: { value: WATER_Y },
    uFlashPos: { value: new THREE.Vector3() }, uFlashDir: { value: new THREE.Vector3(0, 0, -1) }, uFlash: { value: 0 }, tFlashSh: { value: null }, uFlashMat: { value: new THREE.Matrix4() },
    uFirePos: { value: new THREE.Vector3() }, uFireCol: { value: new THREE.Vector3() }, tFireSh: { value: null }, uFireMat: { value: Array.from({ length: 6 }, () => new THREE.Matrix4()) },
    uRoofTau: { value: SKY.roofTau }, uDbg: { value: 0 },
  }, skyU);
}

// probe volume -> two RGBA8 3D textures
// light.b64.txt: coarse light map, probe colours (half float), probe directions (bytes)
export function lightTextures(buf, bake) {
  const [cw, ch] = bake.coarse, [X, Y, Z] = bake.probes.dims, n = X * Y * Z, setup = (t, type) => { t.format = THREE.RGBAFormat; t.type = type; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.generateMipmaps = false; t.flipY = false; t.needsUpdate = true; return t; };
  const a = cw * ch * 8, b = a + n * 8;
  return {
    C: setup(new THREE.DataTexture(new Uint16Array(buf.slice(0, a)), cw, ch), THREE.HalfFloatType),
    A: setup(new THREE.Data3DTexture(new Uint16Array(buf.slice(a, b)), X, Y, Z), THREE.HalfFloatType),
    D: setup(new THREE.Data3DTexture(new Uint8Array(buf.slice(b, b + n * 4)), X, Y, Z), THREE.UnsignedByteType),
  };
}

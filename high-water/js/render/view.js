// Puts the whole picture together: loads the art, builds the scenes, draws a frame for a camera.
import * as THREE from '../../vendor/three.module.min.js';
import { buildWorld } from '../map/world.js';
import { woodland, SETUP } from '../map/island.js';
import { blocked } from '../map/places.js';
import { decodeModels, fetchPacked } from '../map/models.js';
import { skyUniforms, SKY } from '../core/sky.js';
import { loadTextures, loadFonts, weatherNoise, waveTexture, groundArrays, bitmapTexture, setTextureScale } from './textures.js';
import { StaticWorld, Instances, Impostors } from './world.js';
import { TerrainView, Grass, groundTextures, scatterPlants, LAYERS } from './terrain.js';
import { Sea } from './sea.js';
import { Pipeline } from './pipeline.js';
import { loadLight, unfoldGround } from './light.js';

export const TIERS = {
  low: { scale: 0.75, tex: 0.5, sh: [1024, 1024], grass: 0.25, ao: 0, shafts: 0, ssr: 0, mb: 0, lod: 1.9, far: 0.55, tree: 38, pom: false },
  medium: { scale: 0.9, tex: 0.5, sh: [1536, 1536], grass: 0.55, ao: 1, shafts: 1, ssr: 0, mb: 0.5, lod: 1.3, far: 0.8, tree: 55, pom: false },
  high: { scale: 1, tex: 1, sh: [2048, 2048], grass: 0.85, ao: 1, shafts: 1, ssr: 1, mb: 0.6, lod: 1, far: 1, tree: 75, pom: true },
  ultra: { scale: 1, tex: 1, sh: [3072, 3072], grass: 1, ao: 1, shafts: 1, ssr: 1, mb: 0.6, lod: 0.7, far: 1.35, tree: 110, pom: true },
};
const v = (x) => ({ value: x }), V4 = (...a) => new THREE.Vector4(...a);
export class View {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; const gl = r.getContext(); if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This browser cannot draw to floating point textures.'); gl.getExtension('OES_texture_float_linear');
    this.camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.06, 4200); this.camera.rotation.order = 'YXZ'; this.sc = { main: new THREE.Scene(), sh: [0, 1, 2].map(() => new THREE.Scene()), sea: new THREE.Scene(), fwd: new THREE.Scene(), over: new THREE.Scene() }; this.sc.over.visible = false; for (const s of [this.sc.main, this.sc.sea, this.sc.fwd, this.sc.over, ...this.sc.sh]) s.matrixWorldAutoUpdate = false; this.time = 0;
  }
  async load(base, tier, tick = () => {}, light = true) {
    this.tier = { ...TIERS[tier] }; const t0 = performance.now(), log = (m) => { if (self.DEV) console.log((performance.now() - t0 | 0) + ' ms', m); }; setTextureScale(this.tier.tex); const lib = await fetch(base + '/models/models.json').then(r => r.json()), packed = await fetchPacked(base + '/models/models.b64.txt'); this.lib = decodeModels(lib, packed); tick(); log('models'); this.jsonLib = lib;
    const W = this.world = buildWorld(lib), { T, B } = W; log('world'); tick(); await loadFonts(base + '/fonts'); const used = new Set([...B.batches.values()].map(b => b.baseMat || b.mat)); for (const k of ['wood_peel', 'door_paint', 'boarding', 'silver_cloth', 'silk', 'painted_metal', 'steel', 'black_paint', 'wood_raw', 'white_paint']) used.add(k); const meta = await fetch(base + '/tex/materials.json').then(r => r.json());
    const [tex, sky, L, arrays] = await Promise.all([loadTextures(base + '/tex', base + '/models', this.lib.textures, used, tick), bitmapTexture(base + '/sky/sky.webp', false, true, true), loadLight(light ? base + '/bake' : null), groundArrays(this.r, base + '/ground', LAYERS, this.tier.tex < 1 ? 512 : 1024)]); log('textures'); sky.wrapT = THREE.ClampToEdgeWrapping; sky.anisotropy = 1; this.tex = tex; this.L = L; const { ground, groundScale, bricks, ...LU } = L; unfoldGround(this.r, L); LU.tTLM = L.tTLM;
    const G = groundTextures(T, woodland), M4 = () => v(new THREE.Matrix4());
    const U = this.U = { ...skyUniforms(THREE, sky), ...LU, tNoise: v(weatherNoise()), tWave: v(waveTexture()), tHeight: v(G.tHeight), tGeo: v(G.tGeo), uTime: v(0), uFrame: v(0), uEye: v(new THREE.Vector3()), uWind: v(V4(1, 0, 0.4, 0)), uAmb: v(1), uRoofTau: v(SKY.roofTau), uSea: v(V4(0, 0, 0, 0)), uFog: v(V4(0.0011, 0.045, 0, 1)), tEnv: v(null), tSh0: v(null), tSh1: v(null), tShS: v(null), uSh0: M4(), uSh1: M4(), uShS: M4(), uShI0: v(V4()), uShI1: v(V4()), uShIS: v(V4()), uShOn: v(1), uLP: v([...Array(10)].map(() => V4())), uLC: v([...Array(10)].map(() => new THREE.Vector3())), uLN: v(0), uGrassR: v(75), uPush: v([...Array(6)].map(() => V4(0, 0, 1, 0))) };
    const P = this.pipe = new Pipeline(this.r, U, this.sc); P.shadowSize(...this.tier.sh); U.pom = this.tier.pom; this.terrain = new TerrainView(T, G, arrays, meta, U, this.sc); this.static = new StaticWorld(B, tex, U, this.sc); log('static');
    const list = [...B.models.map(m => ({ ...m })), ...B.trees.map(t => ({ id: t.id, m: new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.ry, 0)), new THREE.Vector3(t.s, t.s, t.s)).toArray(), tint: [1, 1, 1], far: 1e4, tree: true })), ...scatterPlants(T, woodland, blocked, this.lib)]; this.inst = new Instances(list, this.lib, tex, U, this.sc); log('instances');
    this.imp = new Impostors(this.r, B.trees, this.inst, U, this.sc.main); this.imp.mat.uniforms.uNear.value = this.tier.tree - 6; this.grass = new Grass(U, this.sc.main); this.grass.set(this.tier.grass); this.sea = new Sea(U, P.camU, this.sc.sea, P.fwdU); log('sea');
    // the whole island's shadow, once
    const S = P.islandShadow(T, this.sc.sh[2], ...(this.tier.sh[0] < 2000 ? [2048, 1024] : [4096, 2048])), eye = new THREE.Vector3(); this.terrain.cull(3, S.planes.planes, eye); for (const m of this.static.shadow[2]) m.userData.cells.cull(m, S.planes.planes, eye, 10); const done = this.inst.shadowAll(this.sc.sh[2]); P.drawIsland(); done(); log('island shadow'); Object.assign(P.s, { ao: this.tier.ao, shafts: this.tier.shafts, ssr: this.tier.ssr, mb: this.tier.mb }); tick(); return this;
  }
  size(w, h, dpr = 1) { this.r.setPixelRatio(1); const k = dpr * this.tier.scale; this.r.setSize(w * dpr, h * dpr, false); this.pipe.setSize(w * k, h * k); this.camera.aspect = w / h; }
  weather({ level = 0, high = 0, wind = [1, 0], storm = 0.3, rain = 0, flash = 0 }) { const U = this.U, cl = Math.max(0, Math.min(1, (storm - 0.30) / 0.45)); U.uCloud.value.set(-wind[0] * this.time * 0.012, -wind[1] * this.time * 0.012, flash, cl * cl * (3 - 2 * cl)); U.uSea.value.set(level, wind[0] * SETUP, wind[1] * SETUP, high); U.uWind.value.set(wind[0], wind[1], 0.25 + storm * 0.75, 0); this.sea.wave.value.set(wind[0], wind[1], 0.45 + 0.75 * storm, 0); U.uStorm.value.set(storm, Math.max(0, 1 - U.uCloud.value.w * 0.97), (1 - 0.50 * storm) * (1 + flash * 1.6), rain); U.uFog.value.set(0.0010 + 0.0036 * storm * storm, 0.040 - 0.022 * storm, level, 1 - storm); }
  render(dt) {
    const U = this.U, c = this.camera, k = this.tier; this.time += dt; U.uTime.value = this.time; this.pipe.jitter(c); c.updateMatrixWorld(); const eye = c.position, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), zoom = Math.max(1, 60 / c.fov);
    this.pipe.render(c, dt, { cullShadow: (i, fr, ctr) => { this.static.cull(this.static.shadow[i], fr, eye, 3); this.terrain.cull(1 + i, fr, eye, i ? 1 : 0); this.inst.select(1 + i, ctr, dir, fr, { move: i ? 3 : 1.2, turn: i ? 0.95 : 0.97, pad: i ? 4 : 2.5, farK: k.far, maxD: i ? 75 : 45, treeD: 260, small: i ? 0.006 : 0.004 }); },
      cullMain: (fr) => { this.static.cull(this.static.main, fr, eye, k.far * zoom); this.terrain.cull(0, fr, eye); this.inst.select(0, eye, dir, fr, { move: 1.2, turn: 0.99, pad: 5, farK: k.far * zoom, lodScale: k.lod / zoom, small: 0.0035 / zoom, treeD: k.tree }); } });
  }
}

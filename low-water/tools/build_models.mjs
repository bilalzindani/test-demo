// Turn CC0 photoscanned models (Poly Haven, glTF) into the compact packs the page loads.
//   node tools/build_models.mjs <downloaded models dir> <output dir>
// needs: npm i @gltf-transform/core @gltf-transform/extensions meshoptimizer sharp  (set NODE_PATH or run beside them)
// Output: models.json (metadata), models.b64.txt (gzip + base64 geometry), <tex>_a.webp / <tex>_n.webp
//   _a: albedo x baked AO (sRGB), alpha = cut-out     _n: RG normal, B roughness, A = 0.5 + 0.5 metalness
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { createRequire } from 'module';
const req = createRequire((process.env.TOOLS_DIR || process.cwd()) + '/');
const { NodeIO } = req('@gltf-transform/core'); const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
const { MeshoptSimplifier: S } = req('meshoptimizer'); const sharp = req('sharp');
await S.ready; S.useExperimentalFeatures = true;
const [src, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const P = (id, tris, tex = 512, o = {}) => ({ id, src: o.src || id, tris, tex, ...o });
const LIST = [
  P('lifebuoy', 3200, 1024), P('wheelchair', 14000, 1024, { src: 'wheelchair_01' }), P('bed_frame', 9000, 512, { src: 'old_bed_frame' }),
  P('lamp_pendant', 5200, 1024, { src: 'hanging_industrial_lamp' }), P('lamp_caged', 7000, 512, { src: 'caged_hanging_light' }),
  ...[['pipe_long', 'pipe02'], ['pipe_s', 'pipe03'], ['pipe_u', 'pipe05'], ['pipe_t', 'pipe06'], ['pipe_x', 'pipe07'], ['pipe_valve', 'pipe08'], ['pipe_bend', 'pipe04']]
    .map(([id, n]) => P(id, n === 'pipe08' ? 2600 : 700, 512, { src: 'modular_industrial_pipes_01', nodes: new RegExp(n + '$'), raw: true })),
  P('duck', 1800, 512, { src: 'rubber_duck_toy' }), P('trashbag', 2600, 512), P('sofa', 2700, 1024, { src: 'sofa_02' }), P('tv', 1900, 512, { src: 'Television_01' }),
  P('desk', 5000, 512, { src: 'metal_office_desk' }), P('rack', 3600, 512, { src: 'worn_metal_rack' }), P('drum_blue', 1470, 512, { src: 'barrel_03' }), P('drum_stove', 4600, 1024, { src: 'barrel_stove' }),
  P('box', 2600, 512, { src: 'cardboard_box_01' }), P('crate_red', 5200, 512, { src: 'plastic_crate_01' }), P('chest', 3000, 512, { src: 'wooden_crate_02', nodes: /crate$/ }),
  P('chair', 2600, 512, { src: 'plastic_monobloc_chair_01' }), P('bench', 630, 1024, { src: 'painted_wooden_bench' }), P('cabinet', 2200, 1024, { src: 'painted_wooden_cabinet' }),
  P('tyre', 2200, 512, { src: 'old_tyre' }), P('barrier', 2600, 1024, { src: 'concrete_road_barrier' }), P('ladder', 5000, 512, { src: 'wooden_ladder' }),
  P('bin', 4200, 512, { src: 'metal_trash_can', nodes: /rust(_handle.*)?$/ }), P('bin_lid', 900, 512, { src: 'metal_trash_can', nodes: /rust_lid/ }),
  P('boots', 3600, 512, { src: 'rubber_boots', nodes: /dirt/ }), P('suitcase', 3000, 512, { src: 'vintage_suitcase', nodes: /_01_/ }), P('medbox', 2800, 512, { src: 'medical_box' }),
  P('compressor', 16000, 1024, { src: 'old_military_compressor' }), P('wetsign', 228, 512, { src: 'WetFloorSign_01' }), P('broom', 2400, 512, { src: 'wooden_broom', nodes: /wooden_broom/ }),
  P('clock', 1700, 512, { src: 'wall_clock' }), P('extinguisher', 3600, 512, { src: 'korean_fire_extinguisher_01' }), P('utility', 3000, 1024, { src: 'utility_box_01' }),
  P('car', 9000, 1024, { src: 'covered_car' }), P('streetlamp', 7000, 512, { src: 'street_lamp_01' }), P('log', 5200, 1024, { src: 'dead_tree_trunk_02' }), P('roots', 9000, 1024, { src: 'root_cluster_01' }),
  P('chunk_a', 420, 512, { src: 'moon_rock_01', nodes: /LOD1/ }), P('chunk_b', 360, 512, { src: 'moon_rock_03' }), P('boulder', 2400, 512, { src: 'rock_moss_set_01', nodes: /rock04/ }),
  ...['a', 'b', 'c'].map(k => P('branch_' + k, 900, 512, { src: 'dry_branches_medium_01', nodes: new RegExp('_' + k + '$') })),
  // plants
  ...['a', 'b', 'c', 'd'].map(k => P('fern_' + k, 2400, 1024, { src: 'fern_02', nodes: new RegExp('_' + k + '$'), plant: 1 })),
  ...[['tall_a', 290], ['tall_b', 310], ['tall_c', 340], ['mid_a', 1300], ['mid_b', 1000], ['large_a', 2600]].map(([k, t]) => P('grass_' + k, t, 512, { src: 'grass_medium_01', nodes: new RegExp(k + '_LOD0'), plant: 1 })),
  ...['b', 'c', 'd', 'e'].map(k => P('dry_' + k, 1100, 512, { src: 'grass_medium_02', nodes: new RegExp('_' + k + '$'), plant: 1 })),
  ...[['a', 'tall_a'], ['b', 'tall_b'], ['c', 'medium_a']].map(([k, n]) => P('nettle_' + k, 2200, 1024, { src: 'nettle_plant', nodes: new RegExp(n + '_LOD0'), plant: 1 })),
  ...['a', 'b', 'c'].map(k => P('weed_' + k, 1100, 512, { src: 'weed_plant_02', nodes: new RegExp('_' + k + '_LOD0'), plant: 1 })),
  ...['a', 'b'].map(k => P('celandine_' + k, 620, 512, { src: 'celandine_01', nodes: new RegExp('_' + k + '_LOD0'), plant: 1 })),
  ...[['a', 5280], ['c', 3960], ['e', 1424]].map(([k, n]) => P('shrub_' + k, 5200, 512, { src: 'searsia_lucida', nodes: new RegExp('_' + k + '_LOD0'), plant: 1, cards: n, minComp: 40 })),
  P('tree_a', 9000, 1024, { src: 'tree_small_02', plant: 1, cards: 1900, lod1cards: 640, spray: 'sycamore', size: 0.62, minComp: 60 }),
  P('tree_b', 7000, 1024, { src: 'island_tree_02', plant: 1, cards: 1900, lod1cards: 700, spray: 'elm', size: 0.58, minComp: 40 }),
  P('tree_c', 14000, 1024, { src: 'jacaranda_tree', plant: 1, cards: 7800, lod1cards: 2300, spray: 'sycamore', size: 1.55, minComp: 200 }),
];

const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function components(idx, n) {
  const p = new Int32Array(n).map((_, i) => i); const f = x => { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
  for (let i = 0; i < idx.length; i += 3) { const a = f(idx[i]), b = f(idx[i + 1]); p[b] = a; const c = f(idx[i + 2]); p[c] = f(a); }
  const m = new Map(); for (let i = 0; i < idx.length; i += 3) { const r = f(idx[i]); let g = m.get(r); if (!g) m.set(r, g = []); g.push(idx[i], idx[i + 1], idx[i + 2]); }
  return [...m.values()];
}
function compact(g, idx) {
  const map = new Map(), ord = []; const ni = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { let r = map.get(idx[i]); if (r === undefined) { r = ord.length; map.set(idx[i], r); ord.push(idx[i]); } ni[i] = r; }
  const o = { pos: new Float32Array(ord.length * 3), nrm: new Float32Array(ord.length * 3), uv: new Float32Array(ord.length * 2), idx: ni };
  ord.forEach((v, j) => { for (let k = 0; k < 3; k++) { o.pos[j * 3 + k] = g.pos[v * 3 + k]; o.nrm[j * 3 + k] = g.nrm[v * 3 + k]; } o.uv[j * 2] = g.uv[v * 2]; o.uv[j * 2 + 1] = g.uv[v * 2 + 1]; });
  return o;
}
function simplify(g, tris, lockUv = 0.6) {
  if (g.idx.length / 3 <= tris) return g;
  const n = g.pos.length / 3, attr = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) { attr.set(g.nrm.subarray(i * 3, i * 3 + 3), i * 5); attr.set(g.uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  let [idx] = S.simplifyWithAttributes(g.idx, g.pos, 3, attr, 5, [0.35, 0.35, 0.35, lockUv, lockUv], null, tris * 3, 0.2, []);
  if (idx.length > tris * 3 * 1.5) [idx] = S.simplifySloppy(g.idx, g.pos, 3, null, tris * 3, 0.1);
  return compact(g, idx);
}
// each leaf (connected component) becomes one bent card fitted through its UV rectangle
function cards(g, count, grow, seed) {
  const comps = components(g.idx, g.pos.length / 3); const rnd = mulberry(seed);
  for (let i = comps.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [comps[i], comps[j]] = [comps[j], comps[i]]; }
  const keep = comps.slice(0, count); const s = grow;
  const pos = [], nrm = [], uv = [], idx = [];
  for (const c of keep) {
    const vs = [...new Set(c)]; const m = vs.length; let mu = 0, mv = 0; const mp = [0, 0, 0], mn = [0, 0, 0];
    let u0 = 9, u1 = -9, v0 = 9, v1 = -9;
    for (const v of vs) { const u = g.uv[v * 2], w = g.uv[v * 2 + 1]; mu += u; mv += w; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w); for (let k = 0; k < 3; k++) { mp[k] += g.pos[v * 3 + k]; mn[k] += g.nrm[v * 3 + k]; } }
    mu /= m; mv /= m; for (let k = 0; k < 3; k++) mp[k] /= m;
    let a = 0, b = 0, d = 0; const pu = [0, 0, 0], pv = [0, 0, 0];
    for (const v of vs) { const u = g.uv[v * 2] - mu, w = g.uv[v * 2 + 1] - mv; a += u * u; b += u * w; d += w * w; for (let k = 0; k < 3; k++) { const q = g.pos[v * 3 + k] - mp[k]; pu[k] += u * q; pv[k] += w * q; } }
    const det = a * d - b * b; if (Math.abs(det) < 1e-14) continue;
    const U = [0, 1, 2].map(k => (d * pu[k] - b * pv[k]) / det), V = [0, 1, 2].map(k => (a * pv[k] - b * pu[k]) / det);
    const l = Math.hypot(...mn) || 1; const base = pos.length / 3;
    for (const [uu, vv] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
      for (let k = 0; k < 3; k++) pos.push(mp[k] + ((uu - mu) * U[k] + (vv - mv) * V[k]) * s); for (let k = 0; k < 3; k++) nrm.push(mn[k] / l); uv.push(uu, vv);
    }
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), idx: new Uint32Array(idx) };
}
// tree crowns: leafy branch ends (tools/build_leaves.py) set where the scan has leaves. Normals follow the
// crown rather than each card, so the whole tree shades as one soft mass.
function sprays(g, count, size, seed, rows) {
  const rnd = mulberry(seed), comps = components(g.idx, g.pos.length / 3), C = comps.map(c => { const p = [0, 0, 0]; for (const v of c) for (let k = 0; k < 3; k++) p[k] += g.pos[v * 3 + k] / c.length; return p; });
  const lo = [0, 1, 2].map(k => Math.min(...C.map(c => c[k]).sort((a, b) => a - b).slice(0, 1))), hi = [0, 1, 2].map(k => C.reduce((m, c) => Math.max(m, c[k]), -1e9)), mid = [(lo[0] + hi[0]) / 2, lo[1] + (hi[1] - lo[1]) * 0.3, (lo[2] + hi[2]) / 2];
  // how much sky each leaf cluster sees through the rest of the crown; carried in the length of the normal
  const g0 = size * 0.7, den = new Map(), key = (p) => p.map(x => Math.floor(x / g0)).join(); for (const c of C) den.set(key(c), (den.get(key(c)) || 0) + 1);
  const mean = C.length / den.size, dirs = [...Array(16)].map((_, i) => { const y = 1 - (i + 0.5) / 16 * 1.35, r = Math.sqrt(1 - y * y), a = i * 2.4; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  const open = (c) => { let s = 0; for (const d of dirs) { let o = 0; for (let k = 1; k <= 6; k++) o += Math.min(2, (den.get(key(c.map((x, j) => x + d[j] * g0 * k))) || 0) / mean); s += Math.exp(-o * 0.42) / dirs.length; } return s; };
  const pos = [], nrm = [], uv = [], idx = [], nz = (v) => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let i = 0; i < count; i++) {
    let c = C[Math.floor(rnd() * C.length)]; const out = nz(c.map((x, k) => (x - mid[k]) / Math.max(0.5, hi[k] - lo[k]))), s = size * (0.75 + 0.55 * rnd()), shade = Math.min(1, (0.25 + 1.5 * open(c)) * (0.72 + 0.45 * rnd()));
    const up = nz([out[0] + (rnd() - 0.5) * 1.3, out[1] * 0.7 + (rnd() - 0.5) * 0.9 + 0.12, out[2] + (rnd() - 0.5) * 1.3]); let r = nz([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]); const u = nz(X(up, r)), n = X(u, up), cell = Math.floor(rnd() * 4), flip = rnd() < 0.5, base = pos.length / 3, cu = (cell % 2) / 2, cv = Math.floor(cell / 2) / 2, bend = 0.10 + 0.16 * rnd();
    for (let j = 0; j <= rows; j++) for (const q of [0, 1]) { const t = j / rows, w = (q - 0.5) * s, h = (t - 0.5) * s, d = -bend * s * t * t; const p = c.map((x, k) => x + u[k] * w + up[k] * h + n[k] * d - (k === 1 ? 0.10 * s * t * t : 0)); pos.push(...p); nrm.push(...nz(p.map((x, k) => 0.8 * out[k] + 0.35 * n[k] + (k === 1 ? 0.15 : 0))).map(x => x * (0.5 + 0.5 * shade * (0.7 + 0.3 * t)))); uv.push(cu + (flip ? 1 - q : q) * 0.496 + 0.002, cv + (1 - t) * 0.496 + 0.002); }
    for (let j = 0; j < rows; j++) { const a = base + j * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  return { crown: true, pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), idx: new Uint32Array(idx) };
}
const merge = (a, b) => { const n = a.pos.length / 3; const cat = (T, x, y) => { const r = new T(x.length + y.length); r.set(x); r.set(y, x.length); return r; }; return { pos: cat(Float32Array, a.pos, b.pos), nrm: cat(Float32Array, a.nrm, b.nrm), uv: cat(Float32Array, a.uv, b.uv), idx: cat(Uint32Array, a.idx, b.idx.map(i => i + n)) }; };

const texDone = new Map(); const texMeta = {};
async function texture(mat, size, plant) {
  const key = mat.getName().replace(/[^a-z0-9]+/gi, '_').toLowerCase() + (size === 1024 ? '' : '_s');
  if (texDone.has(key)) return key;
  texDone.set(key, 1);
  const bt = mat.getBaseColorTexture(), nt = mat.getNormalTexture(), mr = mat.getMetallicRoughnessTexture(), oc = mat.getOcclusionTexture();
  const raw = async (t, ch) => t ? (await sharp(Buffer.from(t.getImage())).resize(size, size, { kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer()) : null;
  const A = await raw(bt), N = await raw(nt), M = await raw(mr), O = await raw(oc) || M; const n = size * size;
  const cut = mat.getAlphaMode() !== 'OPAQUE'; const mf = mat.getMetallicFactor(), rf = mat.getRoughnessFactor(), bf = mat.getBaseColorFactor();
  const a = Buffer.alloc(n * 4), b = Buffer.alloc(n * 4); const mean = [0, 0, 0]; let mw = 0;
  const lin = (x) => Math.pow(x / 255, 2.2);
  for (let i = 0; i < n; i++) {
    const ao = O && (oc || plant) ? 0.45 + 0.55 * O[i * 4] / 255 : 1; const al = cut && A ? A[i * 4 + 3] : 255;
    for (let k = 0; k < 3; k++) { a[i * 4 + k] = Math.round((A ? A[i * 4 + k] : 255 * Math.pow(bf[k], 1 / 2.2)) * Math.pow(ao, 1 / 2.2)); mean[k] += lin(a[i * 4 + k]) * al; }
    mw += al; a[i * 4 + 3] = al;
    b[i * 4] = N ? N[i * 4] : 128; b[i * 4 + 1] = N ? N[i * 4 + 1] : 128; b[i * 4 + 2] = M ? Math.round(M[i * 4 + 1] * Math.min(1, rf || 1)) : 200; b[i * 4 + 3] = 128 + Math.round(127 * (M && !plant ? M[i * 4 + 2] / 255 * (mf || 0) : 0));
  }
  if (cut) for (let it = 0; it < 8; it++) { // bleed leaf colour outwards so mips do not fringe
    const c = Buffer.from(a);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4; if (c[i + 3] > 8 || c[i + 3] === 1) continue; let s = [0, 0, 0], w = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (((y + dy + size) % size) * size + (x + dx + size) % size) * 4; if (c[j + 3] > 0) { w++; for (let k = 0; k < 3; k++) s[k] += c[j + k]; } } if (w) { for (let k = 0; k < 3; k++) a[i + k] = s[k] / w; a[i + 3] = Math.max(1, a[i + 3]); } }
  }
  await sharp(a, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: cut ? 84 : 86, alphaQuality: 90, exact: true, effort: 5 }).toFile(path.join(out, key + '_a.webp'));
  await sharp(b, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 84, alphaQuality: 80, exact: true, effort: 5, smartSubsample: true }).toFile(path.join(out, key + '_n.webp'));
  texMeta[key] = { mean: mean.map(x => +(x / mw).toFixed(4)), cut };
  return key;
}

async function spray(key) { // drawn by tools/build_leaves.py straight into the output folder
  const { data, info } = await sharp(path.join(out, key + '_a.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const m = [0, 0, 0]; let w = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 127) { w++; for (let k = 0; k < 3; k++) m[k] += Math.pow(data[i + k] / 255, 2.2); }
  texDone.set(key, 1); texMeta[key] = { mean: m.map(x => +(x / w).toFixed(4)), cut: true }; return key;
}
const blobs = []; let off = 0; const meta = {};
const put = (buf) => { const pad = (4 - off % 4) % 4; if (pad) { blobs.push(Buffer.alloc(pad)); off += pad; } const o = off; blobs.push(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength)); off += buf.byteLength; return o; };
function encode(g, box) {
  const n = g.pos.length / 3; const q = new Uint16Array(n * 4); const [mn, mx] = box;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) q[i * 4 + k] = Math.round((g.pos[i * 3 + k] - mn[k]) / Math.max(1e-6, mx[k] - mn[k]) * 65535);
  const nn = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) { const l = g.crown ? 1 : Math.hypot(g.nrm[i * 3], g.nrm[i * 3 + 1], g.nrm[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) nn[i * 4 + k] = Math.round(g.nrm[i * 3 + k] / l * 127); }
  let u = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < n; i++) { u[0] = Math.min(u[0], g.uv[i * 2]); u[1] = Math.min(u[1], g.uv[i * 2 + 1]); u[2] = Math.max(u[2], g.uv[i * 2]); u[3] = Math.max(u[3], g.uv[i * 2 + 1]); }
  const qu = new Uint16Array(n * 2); for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) qu[i * 2 + k] = Math.round((g.uv[i * 2 + k] - u[k]) / Math.max(1e-6, u[k + 2] - u[k]) * 65535);
  const idx = n < 65536 ? Uint16Array.from(g.idx) : g.idx;
  return { n, t: g.idx.length, i32: n < 65536 ? 0 : 1, p: put(q), nr: put(nn), uv: put(qu), ix: put(idx), uvr: u.map(x => +x.toFixed(5)) };
}

const cache = new Map(); let seed = 1;
for (const L of LIST) {
  if (!cache.has(L.src)) { cache.clear(); cache.set(L.src, await io.read(path.join(src, L.src, L.src + '.gltf'))); }
  const d = cache.get(L.src); const byMat = new Map();
  for (const node of d.getRoot().listNodes()) {
    const m = node.getMesh(); if (!m || (L.nodes && !L.nodes.test(node.getName()))) continue;
    const W = node.getWorldMatrix();
    for (const p of m.listPrimitives()) {
      const mat = p.getMaterial(); if (/glass|paper/i.test(mat.getName())) continue;
      const ps = p.getAttribute('POSITION').getArray(), ns = p.getAttribute('NORMAL').getArray(), us = p.getAttribute('TEXCOORD_0').getArray(); const n = ps.length / 3;
      const g = { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), uv: new Float32Array(us), idx: Uint32Array.from(p.getIndices().getArray()) };
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { g.pos[i * 3 + k] = W[k] * ps[i * 3] + W[4 + k] * ps[i * 3 + 1] + W[8 + k] * ps[i * 3 + 2] + (L.raw ? 0 : W[12 + k]); g.nrm[i * 3 + k] = W[k] * ns[i * 3] + W[4 + k] * ns[i * 3 + 1] + W[8 + k] * ns[i * 3 + 2]; }
      byMat.set(mat, byMat.has(mat) ? merge(byMat.get(mat), g) : g);
    }
  }
  if (!byMat.size) throw new Error('nothing selected for ' + L.id);
  const all = [...byMat.entries()].map(([mat, g]) => ({ mat, g, leaf: !!L.cards && mat.getAlphaMode() === 'BLEND' && /leaves/.test(mat.getName()) }));
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const { g } of all) for (let i = 0; i < g.pos.length; i++) { mn[i % 3] = Math.min(mn[i % 3], g.pos[i]); mx[i % 3] = Math.max(mx[i % 3], g.pos[i]); }
  // origin: footprint centre at floor level (trees keep their trunk at the origin)
  const o = L.raw ? [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2] : L.cards ? [0, 0, 0] : [(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2];
  if (L.cards && L.src === 'searsia_lucida') { o[0] = (mn[0] + mx[0]) / 2; o[2] = (mn[2] + mx[2]) / 2; }
  for (const { g } of all) for (let i = 0; i < g.pos.length; i++) g.pos[i] -= o[i % 3];
  if (L.cards && !/searsia/.test(L.src)) { // trunk base to origin
    const tr = all.find(a => /trunk/.test(a.mat.getName())) || all.find(a => !a.leaf); let x = 0, z = 0, c = 0, lo = Infinity; const p = tr.g.pos; for (let i = 0; i < p.length; i += 3) lo = Math.min(lo, p[i + 1]);
    for (let i = 0; i < p.length; i += 3) if (p[i + 1] < lo + 0.25) { x += p[i]; z += p[i + 2]; c++; }
    for (const { g } of all) for (let i = 0; i < g.pos.length; i += 3) { g.pos[i] -= x / c; g.pos[i + 2] -= z / c; g.pos[i + 1] -= lo; }
  }
  const woody = all.filter(a => !a.leaf); let total = woody.reduce((s, a) => s + a.g.idx.length / 3, 0);
  const lods = [[], []];
  for (const a of all) {
    if (a.leaf && L.spray) { a.l0 = sprays(a.g, L.cards, L.size, 7, 2); a.l1 = sprays(a.g, L.lod1cards, L.size * 1.55, 7, 1); }
    else if (a.leaf) { const c0 = Math.min(L.cards, components(a.g.idx, a.g.pos.length / 3).length); a.l0 = cards(a.g, c0, L.grow || 1, 7); a.l1 = cards(a.g, L.lod1cards || Math.round(c0 * 0.3), (L.grow || 1) * 1.75, 7); }
    else {
      let g = a.g;
      if (L.minComp) { const ext = components(g.idx, g.pos.length / 3).filter(c => { let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of c) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.pos[v * 3 + k]); hi[k] = Math.max(hi[k], g.pos[v * 3 + k]); } return Math.hypot(...hi.map((v, k) => v - lo[k])) > (mx[1] - mn[1]) * 0.09; }); const idx = Uint32Array.from(ext.flat()); g = compact(g, idx); }
      const share = Math.max(60, L.tris * (g.idx.length / 3) / Math.max(1, total));
      a.l0 = simplify(g, Math.round(share)); a.l1 = simplify(a.l0, Math.max(40, Math.round(share * (L.plant ? 0.4 : 0.24))), 0.3);
    }
  }
  const bmn = [Infinity, Infinity, Infinity], bmx = [-Infinity, -Infinity, -Infinity];
  for (const a of all) for (const g of [a.l0, a.l1]) for (let i = 0; i < g.pos.length; i++) { bmn[i % 3] = Math.min(bmn[i % 3], g.pos[i]); bmx[i % 3] = Math.max(bmx[i % 3], g.pos[i]); }
  const parts = [];
  for (const a of all) { const tex = a.leaf && L.spray ? await spray('spray_' + L.spray) : await texture(a.mat, L.tex, L.plant); parts.push({ tex, leaf: a.leaf && L.spray ? 2 : a.leaf || (L.plant && a.mat.getAlphaMode() !== 'OPAQUE') ? 1 : 0, l0: encode(a.l0, [bmn, bmx]), l1: encode(a.l1, [bmn, bmx]) }); }
  meta[L.id] = { min: bmn.map(x => +x.toFixed(4)), max: bmx.map(x => +x.toFixed(4)), plant: L.plant ? 1 : 0, parts };
  console.log(L.id.padEnd(14), bmx.map((v, k) => (v - bmn[k]).toFixed(2)).join('x').padEnd(16), 'lod0', parts.reduce((s, p) => s + p.l0.t / 3, 0), 'lod1', parts.reduce((s, p) => s + p.l1.t / 3, 0), parts.map(p => p.tex).join(','));
}
const buf = Buffer.concat(blobs); const gz = zlib.gzipSync(buf, { level: 9 });
fs.writeFileSync(path.join(out, 'models.b64.txt'), gz.toString('base64'));
fs.writeFileSync(path.join(out, 'models.json'), JSON.stringify({ models: meta, textures: texMeta, bytes: buf.length }));
console.log('geometry', (buf.length / 1e6).toFixed(1), 'MB ->', (gz.length * 4 / 3 / 1e6).toFixed(1), 'MB; textures', texDone.size);

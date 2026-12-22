// Export the island as a triangle soup, plus the points to be lit, for the C++ light baker.
//   node tools/export_scene.mjs <out dir>
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { buildWorld } from '../js/map/world.js';
import { decodeModels } from '../js/map/models.js';
import { MATS, meanAlbedo, TWO_SIDED } from '../js/map/materials.js';
import { SKY, roofGlassEmission } from '../js/core/sky.js';
import { N, HALF, woodland } from '../js/map/island.js';
import { BATHS } from '../js/map/places.js';
import { LAYERS, TINT } from '../js/render/terrain_layers.js';

const SHEET = new Set([...TWO_SIDED].filter(k => !['green_metal', 'white_paint'].includes(k)));
const root = path.resolve(import.meta.dirname, '..'), out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const json = JSON.parse(fs.readFileSync(root + '/assets/models/models.json')), means = JSON.parse(fs.readFileSync(root + '/assets/tex/materials.json')); try { const mm = JSON.parse(fs.readFileSync(root + '/assets/models/means.json')); for (const [k, v] of Object.entries(mm)) if (json.textures[k]) json.textures[k].mean = v.mean || v; } catch {}
const raw = zlib.gunzipSync(Buffer.from(fs.readFileSync(root + '/assets/models/models.b64.txt', 'latin1'), 'base64')), lib = decodeModels(json, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const { T, B } = buildWorld(json), REC = 31, fd = fs.openSync(path.join(out, 'tris.bin'), 'w'); let buf = new Float32Array(REC * 40000), nb = 0, total = 0; const cnt = { build: 0, model: 0, tree: 0, land: 0 };
const flush = () => { fs.writeSync(fd, Buffer.from(buf.buffer, 0, nb * REC * 4)); nb = 0; };
const add = (P, Nn, uv, c, flags, emit) => { const o = nb * REC; buf.set(P, o); buf.set(Nn, o + 9); buf.set(uv, o + 18); buf.set(c, o + 24); buf[o + 27] = emit ? emit[0] : 0; buf[o + 28] = emit ? emit[1] : 0; buf[o + 29] = emit ? emit[2] : 0; buf[o + 30] = flags; total++; if (++nb === 40000) flush(); };
for (const b of B.batches.values()) {
  const mk = b.baseMat || b.mat, M = MATS[mk]; if (!M) throw new Error('no material ' + mk); if (b.decal || M.special || M.alphaTest) continue;
  const alb = meanAlbedo(mk, means), roof = M.emissive === 'roof'; if (!alb || alb.some(v => !Number.isFinite(v))) throw new Error('albedo ' + mk);
  for (let i = 0; i < b.idx.length; i += 3) {
    const vi = [b.idx[i], b.idx[i + 1], b.idx[i + 2]], P = vi.flatMap(v => b.pos.slice(3 * v, 3 * v + 3)), Nn = vi.flatMap(v => b.nrm.slice(3 * v, 3 * v + 3)), uv = vi.flatMap(v => (b.lm ? [b.uv2[2 * v] * B.atlas.W, b.uv2[2 * v + 1] * B.atlas.H] : [-1, -1])); if (P.some(v => !Number.isFinite(v))) continue;
    const c = [0, 1, 2].map(j => Math.min(0.88, alb[j] * vi.reduce((s, v) => s + b.col[4 * v + j] / 3, 0))); let emit = null;
    if (roof) { const e1 = [0, 1, 2].map(k => P[3 + k] - P[k]), e2 = [0, 1, 2].map(k => P[6 + k] - P[k]), g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...g) || 1; emit = roofGlassEmission(g.map(x => x / l)); }
    add(P, Nn, uv, c, (b.lm ? 1 : 0) | (TWO_SIDED.has(mk) || !b.lm ? 2 : 0) | (roof ? 4 : 0) | (!b.lm && !SHEET.has(mk) ? 8 : 0), emit); cnt.build++;
  }
}
const UVX = [-1, -1, -1, -1, -1, -1];
const place = (id, m, tint, kind) => { const md = lib.models[id], sz = [0, 1, 2].map(i => md.max[i] - md.min[i]); if (kind === 'model' && Math.max(...sz) * Math.hypot(m[0], m[1], m[2]) < 0.6) return;
  for (const p of md.parts) { const Tx = lib.textures[p.tex]; if (Tx.cut && kind === 'model') continue; const c = Tx.mean.map((v, i) => Math.min(0.85, v * tint[i])), L = p.l1, leaf = Tx.cut;
    for (let i = 0; i < L.idx.length; i += 3) { const P = [], Nn = []; for (let k = 0; k < 3; k++) { const v = L.idx[i + k], x = md.min[0] + L.pos[4 * v] / 65535 * sz[0], y = md.min[1] + L.pos[4 * v + 1] / 65535 * sz[1], z = md.min[2] + L.pos[4 * v + 2] / 65535 * sz[2]; P.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); const n = [L.nrm[4 * v] / 127, L.nrm[4 * v + 1] / 127, L.nrm[4 * v + 2] / 127], q = [m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]], l = Math.hypot(...q) || 1; Nn.push(q[0] / l, q[1] / l, q[2] / l); } add(P, Nn, UVX, c, leaf ? 18 : 10); cnt[kind]++; } } };
for (const o of B.models) if (o.bake) place(o.id, o.m, o.tint, 'model');
for (const t of B.trees) { const c = Math.cos(t.ry) * t.s, s = Math.sin(t.ry) * t.s; place(t.id, [c, 0, -s, 0, 0, t.s, 0, 0, s, 0, c, 0, t.x, t.y, t.z, 1], [1, 1, 1], 'tree'); }
// the land, one metre squares; the sea starts where it does at the beginning of a match
const LA = LAYERS.map((k, i) => means[k].albedo.map((v, j) => v * TINT[i][j])), sward = [0.095, 0.10, 0.03], PV = [], GN = []; const albAt = (k) => { const S = T.splat, rw = S[4 * k + 1] / 255, m = S[4 * k + 3] / 255, g = Math.min(1, T.grass[k] / 255 * 1.2); return [0, 1, 2].map(j => { const a = LA[S[4 * k]][j] * rw + (1 - rw) * (LA[S[4 * k + 2] & 15][j] * (1 - m) + LA[S[4 * k + 2] >> 4][j] * m); return a + (sward[j] - a) * g * 0.85; }); };
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = (a, b) => T.h[Math.min(N - 1, Math.max(0, b)) * N + Math.min(N - 1, Math.max(0, a))], dx = h(i + 1, j) - h(i - 1, j), dz = h(i, j + 1) - h(i, j - 1), l = Math.hypot(dx, 2, dz); GN.push(-dx / l, 2 / l, -dz / l); PV.push(i - HALF, T.h[j * N + i], j - HALF); }
for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i, q = [a, a + N, a + 1, a + N + 1]; if (q.every(k => T.h[k] < -1)) continue; const c = albAt(a); for (const t of [[0, 1, 2], [2, 1, 3]]) { const v = t.map(k => q[k]); add(v.flatMap(k => [PV[3 * k], PV[3 * k + 1], PV[3 * k + 2]]), v.flatMap(k => [GN[3 * k], GN[3 * k + 1], GN[3 * k + 2]]), UVX, c, 8); cnt.land++; } }
for (const t of [[-1500, -1500, -1500, 1500, 1500, -1500], [1500, -1500, -1500, 1500, 1500, 1500]]) add([t[0], -0.2, t[1], t[2], -0.2, t[3], t[4], -0.2, t[5]], [0, 1, 0, 0, 1, 0, 0, 1, 0], UVX, [0.05, 0.07, 0.075], 2);
flush(); fs.closeSync(fd); fs.copyFileSync(root + '/assets/sky/sky_low.f32', path.join(out, 'sky.f32'));

// points: the ground, one a metre
const G = new Float32Array(N * N * 6); for (let k = 0; k < N * N; k++) { const n = GN.slice(3 * k, 3 * k + 3); G.set([PV[3 * k] + n[0] * 0.06, Math.max(PV[3 * k + 1], -0.15) + 0.06, PV[3 * k + 2] + n[2] * 0.06, ...(PV[3 * k + 1] < -0.15 ? [0, 1, 0] : n)], 6 * k); } fs.writeFileSync(path.join(out, 'ground.bin'), Buffer.from(G.buffer));
// the air: a coarse grid that follows the land, and fine bricks in 8 m squares wherever there is a room
const step = 2, nx = 320, nz = 320, ny = 6, Pr = []; const hB = (x, z) => T.height(x, z); for (let k = 0; k < ny; k++) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = i * step - HALF, z = j * step - HALF; Pr.push(x, Math.max(hB(x, z), k ? -30 : -0.2) + 22 * (k / (ny - 1)) ** 2 + 0.4, z); }
const cells = new Map(); for (const r of B.rooms) { const c = Math.cos(r.ry), s = Math.sin(r.ry), ex = Math.abs(c) * r.h[0] + Math.abs(s) * r.h[2], ez = Math.abs(s) * r.h[0] + Math.abs(c) * r.h[2]; for (let j = Math.floor((r.c[2] - ez + HALF) / 8); j <= (r.c[2] + ez + HALF) / 8; j++) for (let i = Math.floor((r.c[0] - ex + HALF) / 8); i <= (r.c[0] + ex + HALF) / 8; i++) {
  // separating test: square against turned box
  const cx = i * 8 - HALF + 4 - r.c[0], cz = j * 8 - HALF + 4 - r.c[2], lx = Math.abs(cx * c - cz * s), lz = Math.abs(cx * s + cz * c), m = 4 * (Math.abs(c) + Math.abs(s)); if (lx > r.h[0] + m || lz > r.h[2] + m) continue; const k = j * 80 + i, y0 = r.c[1] - r.h[1], y1 = r.c[1] + r.h[1], q = cells.get(k); if (!q) cells.set(k, { i, j, y0, y1 }); else { q.y0 = Math.min(q.y0, y0); q.y1 = Math.max(q.y1, y1); } } }
const L = 12, BW = 22, list = [...cells.values()], BH = Math.ceil(list.length / BW), brick = new Float32Array(80 * 80 * 4); list.forEach((q, n) => { const st = Math.max(0.5, (q.y1 - q.y0 - 0.2) / (L - 1)), b0 = q.y0 + 0.25; brick.set([n % BW, Math.floor(n / BW), b0, st], 4 * (q.j * 80 + q.i)); for (let l = 0; l < L; l++) for (let b = 0; b < 9; b++) for (let a = 0; a < 9; a++) Pr.push(q.i * 8 - HALF + a, b0 + l * st, q.j * 8 - HALF + b); });
fs.writeFileSync(path.join(out, 'probes.bin'), Buffer.from(new Float32Array(Pr).buffer)); fs.writeFileSync(path.join(out, 'brick.f32'), Buffer.from(brick.buffer));
fs.writeFileSync(path.join(out, 'scene.json'), JSON.stringify({ atlas: [B.atlas.W, B.atlas.H], ground: N, air: [nx, nz, ny, step], fine: { bw: BW, bh: BH, layers: L, n: list.length } }));
fs.writeFileSync(path.join(out, 'scene.txt'), [`tris ${total}`, `atlas ${B.atlas.W} ${B.atlas.H}`, `sunDir ${SKY.sunDir.join(' ')}`, `sunColor ${SKY.sunColor.join(' ')}`, `sunIntensity ${SKY.sunIntensity}`, `phi ${SKY.phi} ${SKY.azimuth}`, `waterY ${13 - 1.16} ${BATHS.x - 12} ${BATHS.x + 21} ${BATHS.z - 4.5} ${BATHS.z + 7}`, `ground ${SKY.ground.join(' ')}`].join('\n') + '\n');
console.log(total, JSON.stringify(cnt), 'atlas', B.atlas.W, B.atlas.H, 'probes', Pr.length / 3, 'bricks', list.length, 'max step', Math.max(...list.map(q => (q.y1 - q.y0) / 11)).toFixed(2));

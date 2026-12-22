// Export the scene as a triangle soup for the C++ light baker.
//   node tools/export_scene.mjs <out dir>
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { buildWorld, LM, PROBES, probeDims } from '../js/scene/world.js';
import { decodeModels } from '../js/scene/models.js';
import { MATS, meanAlbedo } from '../js/scene/materials.js';
import { TWO_SIDED } from '../js/scene/materials.js';
import { SKY, roofGlassEmission } from '../js/core/sky.js';
import { WATER_Y } from '../js/scene/layout.js';

const SHEET = new Set([...TWO_SIDED].filter(k => !['green_metal', 'white_paint'].includes(k))); // these two are mostly pipes and frames
const root = path.resolve(import.meta.dirname, '..'), out = process.argv[2] || 'bake_in'; fs.mkdirSync(out, { recursive: true });
const json = JSON.parse(fs.readFileSync(root + '/assets/models/models.json')), means = JSON.parse(fs.readFileSync(root + '/assets/tex/materials.json'));
const raw = zlib.gunzipSync(Buffer.from(fs.readFileSync(root + '/assets/models/models.b64.txt', 'latin1'), 'base64')), lib = decodeModels(json, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const B = buildWorld(lib), REC = 31, recs = []; let lmTris = 0, modelTris = 0;
const add = (P, N, uv, c, flags, emit) => {
  const r = new Float32Array(REC); r.set(P, 0); r.set(N, 9); r.set(uv, 18); r.set(c, 24); if (emit) r.set(emit, 27); r[30] = flags; recs.push(r);
};
for (const b of B.batches.values()) {
  const mk = b.baseMat || b.mat, M = MATS[mk]; if (!M) throw new Error('no material ' + mk);
  if (b.decal || M.special || M.alphaTest) continue; // cut-outs would block light as solid sheets
  const alb = meanAlbedo(mk, means), roof = M.emissive === 'roof';
  for (let i = 0; i < b.idx.length; i += 3) {
    const vi = [b.idx[i], b.idx[i + 1], b.idx[i + 2]], P = vi.flatMap(v => b.pos.slice(3 * v, 3 * v + 3)), N = vi.flatMap(v => b.nrm.slice(3 * v, 3 * v + 3)), uv = vi.flatMap(v => (b.lm ? [b.uv2[2 * v] * B.atlas.W, b.uv2[2 * v + 1] * B.atlas.H] : [-1, -1]));
    const c = [0, 1, 2].map(j => Math.min(0.88, alb[j] * vi.reduce((s, v) => s + b.col[4 * v + j] / 3, 0))); let emit = null;
    if (roof) { const e1 = [0, 1, 2].map(k => P[3 + k] - P[k]), e2 = [0, 1, 2].map(k => P[6 + k] - P[k]), g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...g) || 1; emit = roofGlassEmission(g.map(x => x / l)); }
    add(P, N, uv, c, (b.lm ? 1 : 0) | (TWO_SIDED.has(mk) || !b.lm ? 2 : 0) | (roof ? 4 : 0) | (!b.lm && !SHEET.has(mk) ? 8 : 0), emit); if (b.lm) lmTris++;
  }
}
// scanned models, low detail level, mean texture colour
for (const o of B.models) {
  if (!o.bake) continue; const md = lib.models[o.id], m = o.m, sz = [0, 1, 2].map(i => md.max[i] - md.min[i]);
  if (Math.max(...sz) * Math.hypot(m[0], m[1], m[2]) < 0.45) continue;
  for (const p of md.parts) {
    const T = lib.textures[p.tex]; if (T.cut) continue; const c = T.mean.map((v, i) => Math.min(0.85, v * o.tint[i])), L = p.l1;
    for (let i = 0; i < L.idx.length; i += 3) { const P = [], N = []; for (let k = 0; k < 3; k++) { const v = L.idx[i + k], x = md.min[0] + L.pos[4 * v] / 65535 * sz[0], y = md.min[1] + L.pos[4 * v + 1] / 65535 * sz[1], z = md.min[2] + L.pos[4 * v + 2] / 65535 * sz[2]; P.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); const n = [L.nrm[4 * v] / 127, L.nrm[4 * v + 1] / 127, L.nrm[4 * v + 2] / 127], q = [m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]], l = Math.hypot(...q) || 1; N.push(q[0] / l, q[1] / l, q[2] / l); } add(P, N, [-1, -1, -1, -1, -1, -1], c, 10); modelTris++; }
  }
}
const buf = new Float32Array(recs.length * REC); recs.forEach((r, i) => buf.set(r, i * REC)); fs.writeFileSync(path.join(out, 'tris.bin'), Buffer.from(buf.buffer)); fs.copyFileSync(root + '/assets/sky/sky_low.f32', path.join(out, 'sky.f32'));
fs.writeFileSync(path.join(out, 'scene.json'), JSON.stringify({ tris: recs.length, lmTris, atlasW: B.atlas.W, atlasH: B.atlas.H, probes: { min: PROBES.min, step: PROBES.step, dims: probeDims() } }));
fs.writeFileSync(path.join(out, 'scene.txt'), [`tris ${recs.length}`, `atlas ${B.atlas.W} ${B.atlas.H}`, `sunDir ${SKY.sunDir.join(' ')}`, `sunColor ${SKY.sunColor.join(' ')}`, `sunIntensity ${SKY.sunIntensity}`, `phi ${SKY.phi} ${SKY.azimuth}`, `waterY ${WATER_Y}`, `ground ${SKY.ground.join(' ')}`, `probeMin ${PROBES.min.join(' ')}`, `probeStep ${PROBES.step}`, `probeDims ${probeDims().join(' ')}`].join('\n') + '\n');
console.log('exported', recs.length, 'tris (lightmapped', lmTris + ', models', modelTris + ')', 'atlas', B.atlas.W + 'x' + B.atlas.H, 'probes', probeDims());

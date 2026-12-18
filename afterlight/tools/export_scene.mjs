// Export the procedural world as a triangle soup for the C++ GI baker.
import fs from 'fs';
import path from 'path';
import { buildWorld, LM, PROBES, probeDims } from '../js/scene/world.js';
import { MATS } from '../js/scene/materials.js';
import { SKY, roofGlassEmission } from '../js/core/sky.js';

const out = process.argv[2] || 'bake_in';
fs.mkdirSync(out, { recursive: true });
const B = buildWorld();
const TWO = new Set(['flags', 'fabric_red', 'fabric', 'fabric_blue', 'green_metal', 'white_paint', 'roof_glass']);
const REC = 31;
const recs = [];
let lmTris = 0;
for (const b of B.batches.values()) {
  const mk = b.baseMat || b.mat;
  const M = MATS[mk];
  if (!M) throw new Error('no material ' + mk);
  if (b.decal || M.special || M.alphaTest || mk === 'foliage') continue; // cut-outs would block light as solid sheets
  const emissive = M.emissive === 'roof';
  for (let i = 0; i < b.idx.length; i += 3) {
    const vi = [b.idx[i], b.idx[i + 1], b.idx[i + 2]];
    const r = new Float32Array(REC);
    vi.forEach((v, k) => {
      r[k * 3] = b.pos[3 * v]; r[k * 3 + 1] = b.pos[3 * v + 1]; r[k * 3 + 2] = b.pos[3 * v + 2];
      r[9 + k * 3] = b.nrm[3 * v]; r[9 + k * 3 + 1] = b.nrm[3 * v + 1]; r[9 + k * 3 + 2] = b.nrm[3 * v + 2];
      r[18 + k * 2] = b.lm ? b.uv2[2 * v] * B.atlas.W : -1;
      r[18 + k * 2 + 1] = b.lm ? b.uv2[2 * v + 1] * B.atlas.H : -1;
    });
    let c = [0, 0, 0];
    vi.forEach(v => { for (let j = 0; j < 3; j++) c[j] += b.col[4 * v + j] / 3; });
    for (let j = 0; j < 3; j++) r[24 + j] = Math.min(0.92, M.albedo[j] * c[j]);
    // geometric normal
    const e1 = [r[3] - r[0], r[4] - r[1], r[5] - r[2]], e2 = [r[6] - r[0], r[7] - r[1], r[8] - r[2]];
    const gn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const gl = Math.hypot(...gn) || 1;
    if (emissive) { const e = roofGlassEmission(gn.map(x => x / gl)); r[27] = e[0]; r[28] = e[1]; r[29] = e[2]; }
    r[30] = (b.lm ? 1 : 0) | (TWO.has(mk) ? 2 : 0) | (emissive ? 4 : 0);
    if (b.lm) lmTris++;
    recs.push(r);
  }
}
const buf = new Float32Array(recs.length * REC);
recs.forEach((r, i) => buf.set(r, i * REC));
fs.writeFileSync(path.join(out, 'tris.bin'), Buffer.from(buf.buffer));
const header = {
  tris: recs.length, lmTris, atlasW: B.atlas.W, atlasH: B.atlas.H,
  sky: SKY, probes: { min: PROBES.min, step: PROBES.step, dims: probeDims() },
};
fs.writeFileSync(path.join(out, 'scene.json'), JSON.stringify(header));
// simple key=value header for the C++ side
const S = SKY;
const kv = [
  `tris ${recs.length}`, `atlas ${B.atlas.W} ${B.atlas.H}`,
  `sunDir ${S.sunDir.join(' ')}`, `sunColor ${S.sunColor.join(' ')}`, `sunIntensity ${S.sunIntensity}`,
  `zenith ${S.zenith.join(' ')}`, `horizon ${S.horizon.join(' ')}`, `skyIntensity ${S.skyIntensity}`, `glow ${S.glow}`, `ground ${S.ground.join(' ')}`,
  `probeMin ${PROBES.min.join(' ')}`, `probeStep ${PROBES.step}`, `probeDims ${probeDims().join(' ')}`,
];
fs.writeFileSync(path.join(out, 'scene.txt'), kv.join('\n') + '\n');
console.log('exported', recs.length, 'tris (lm', lmTris + ')', 'atlas', B.atlas.W + 'x' + B.atlas.H, 'probes', probeDims());

import { buildWorld } from '../js/scene/world.js';
const t0 = Date.now();
const B = buildWorld();
let tris = 0, lmTris = 0, verts = 0;
const per = [];
for (const b of B.batches.values()) { const t = b.idx.length / 3; tris += t; verts += b.pos.length / 3; if (b.lm) lmTris += t; per.push([b.key, t]); }
per.sort((a, b) => b[1] - a[1]);
console.log('build ms', Date.now() - t0, 'batches', B.batches.size, 'tris', tris, 'lmTris', lmTris, 'verts', verts, 'charts', B.charts.length, 'atlas', B.atlas, 'colTris', B.col.length / 9);
console.log(per.slice(0, 25).map(x => x.join(':')).join('  '));

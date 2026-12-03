#!/usr/bin/env node
/**
 * Writes the small 3D files the Studio end-to-end tests upload:
 *   box-in-centimetres.glb   a 50 × 90 × 55 "chair" saved in centimetres (a common export mistake),
 *                            centred on the origin, so the Studio must fix units AND origin
 *   box.gltf + box.bin       the same box as a multi-file glTF, to test selecting several files
 *
 * Usage: node scripts/make-test-fixtures.mjs
 */
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'e2e', 'fixtures');

/** Box with outward normals; size in file units, centred on the origin. */
function boxDocument(w, h, d, uri) {
  const doc = new Document();
  const buffer = doc.createBuffer('data').setURI(uri);
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const faces = [
    { n: [1, 0, 0], c: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]] },
    { n: [-1, 0, 0], c: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]] },
    { n: [0, 1, 0], c: [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]] },
    { n: [0, -1, 0], c: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]] },
    { n: [0, 0, 1], c: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]] },
    { n: [0, 0, -1], c: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]] },
  ];
  const pos = [];
  const nor = [];
  const idx = [];
  faces.forEach((f, i) => {
    f.c.forEach((p) => {
      pos.push(...p);
      nor.push(...f.n);
    });
    const b = i * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const position = doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer);
  const normal = doc.createAccessor().setType('VEC3').setArray(new Float32Array(nor)).setBuffer(buffer);
  const indices = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer);
  const material = doc.createMaterial('fabric').setBaseColorFactor([0.62, 0.52, 0.42, 1]).setRoughnessFactor(0.9);
  const prim = doc.createPrimitive().setAttribute('POSITION', position).setAttribute('NORMAL', normal).setIndices(indices).setMaterial(material);
  const mesh = doc.createMesh('box').addPrimitive(prim);
  const node = doc.createNode('box').setMesh(mesh);
  doc.createScene('scene').addChild(node);
  return doc;
}

await mkdir(OUT, { recursive: true });
const io = new NodeIO();
await io.write(join(OUT, 'box-in-centimetres.glb'), boxDocument(50, 90, 55, ''));
await io.write(join(OUT, 'box.gltf'), boxDocument(0.5, 0.9, 0.55, 'box.bin'));
console.log(`Wrote test fixtures to ${OUT}`);

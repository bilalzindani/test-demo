#!/usr/bin/env node
/**
 * Asset pipeline: real furniture → web/AR-ready GLB at true scale.
 *
 * For every item in assets.config.mjs this script
 *   1. downloads the CC0 glTF from Poly Haven (cached in scripts/.cache),
 *   2. makes it AR friendly (front faces +Z, glass → simple transparency, unused data pruned),
 *   3. moves the origin to the point that touches the floor (bottom centre) or the wall (back centre),
 *   4. resizes/re-encodes textures (JPEG, 4:4:4 for normal/ORM maps to avoid channel bleeding),
 *   5. VERIFIES the measured size against Poly Haven's published real-world dimensions
 *      (fails the build when they differ by more than 2%), and
 *   6. writes public/models/<id>.glb plus src/data/catalog.generated.json.
 *
 * Usage: node scripts/build-assets.mjs [--only id1,id2] [--force]
 */
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { center, compactPrimitive, dedup, draco, listTextureSlots, prune } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG_ITEMS } from './assets.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'scripts/.cache/polyhaven');
const OUT_MODELS = path.join(ROOT, 'public/models');
const OUT_CATALOG = path.join(ROOT, 'src/data/catalog.generated.json');
const SIZE_TOLERANCE = 0.02; // 2 %
const API = 'https://api.polyhaven.com';

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const force = args.includes('--force');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url, asJson) {
  let lastErr;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'ar-showroom-asset-pipeline' } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return asJson ? await res.json() : Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      await sleep(500 * 2 ** attempt);
    }
  }
  throw lastErr;
}

async function download(url, dest, expectedSize) {
  if (existsSync(dest)) {
    const stat = await fs.stat(dest);
    if (!expectedSize || stat.size === expectedSize) return;
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const buf = await fetchWithRetry(url, false);
  await fs.writeFile(dest, buf);
}

async function cachedJson(url, file) {
  if (existsSync(file) && !force) return JSON.parse(await fs.readFile(file, 'utf8'));
  const json = await fetchWithRetry(url, true);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(json));
  return json;
}

function quatFromYDegrees(deg) {
  const r = (deg * Math.PI) / 180 / 2;
  return [0, Math.sin(r), 0, Math.cos(r)];
}

/** Transmission (real glass) can't refract the camera feed in AR, so fake it with alpha blending. */
function simplifyGlass(doc) {
  let changed = 0;
  for (const material of doc.getRoot().listMaterials()) {
    const transmission = material.getExtension('KHR_materials_transmission');
    if (!transmission) continue;
    material.setExtension('KHR_materials_transmission', null);
    material.setExtension('KHR_materials_volume', null);
    material.setExtension('KHR_materials_ior', null);
    const [r, g, b] = material.getBaseColorFactor();
    material.setBaseColorFactor([r, g, b, 0.22]);
    material.setAlphaMode('BLEND');
    material.setRoughnessFactor(Math.min(material.getRoughnessFactor(), 0.1));
    material.setDoubleSided(false);
    changed++;
  }
  return changed;
}

/**
 * Texture policy (JPEG everywhere for maximum compatibility with WebXR, Quick Look and Scene Viewer):
 *  - colour maps: up to `maxPx`, mozjpeg q78, 4:2:0
 *  - normal maps: up to `maxPx`, q84, 4:4:4 (chroma subsampling would bend normals)
 *  - packed AO/roughness/metal maps: capped at 1024 px, q84, 4:4:4 (channels must not bleed)
 *  - PNGs keep alpha only if the alpha channel is actually used; otherwise they become JPEG
 *  - an original is kept whenever re-encoding would not make it smaller and no resize is needed
 */
async function optimizeTextures(doc, maxPx) {
  for (const texture of doc.getRoot().listTextures()) {
    const image = texture.getImage();
    if (!image) continue;
    const slots = listTextureSlots(texture);
    const isNormal = slots.includes('normalTexture');
    const isPacked = slots.some((s) => /occlusion|metallicRoughness/.test(s)) && !isNormal;
    const isColor = !isNormal && !isPacked;
    const limit = isPacked ? Math.min(1024, maxPx) : maxPx;

    const meta = await sharp(image).metadata();
    const needsResize = Math.max(meta.width, meta.height) > limit;
    let usesAlpha = false;
    if (meta.hasAlpha) {
      const stats = await sharp(image).stats();
      usesAlpha = stats.channels[3] && stats.channels[3].min < 250;
    }

    let pipeline = sharp(image);
    if (needsResize) pipeline = pipeline.resize(limit, limit, { fit: 'inside', kernel: 'lanczos3' });

    if (usesAlpha) {
      if (!needsResize) continue;
      texture.setImage(await pipeline.png({ compressionLevel: 9 }).toBuffer());
      continue;
    }

    const out = await pipeline
      .removeAlpha()
      .jpeg({
        quality: isColor ? 78 : 84,
        mozjpeg: true,
        chromaSubsampling: isColor ? '4:2:0' : '4:4:4',
      })
      .toBuffer();
    const formatChange = texture.getMimeType() !== 'image/jpeg';
    if (needsResize || formatChange || out.byteLength < image.byteLength) {
      texture.setImage(out).setMimeType('image/jpeg');
      if (texture.getURI()) texture.setURI(texture.getURI().replace(/\.(png|webp)$/i, '.jpg'));
    }
  }
}

/**
 * Zero-area triangles draw nothing, but their vertices still count towards the bounding box, and
 * Draco drops them when it encodes. Left in, they shift the measured size and the floor origin
 * (Poly Haven's potted_plant_01 has some 1.4 cm below the pot, so the plant would hover).
 * Removes them, then the vertices only they used.
 */
function removeDegenerateTriangles(doc) {
  let removed = 0;
  const a = [];
  const b = [];
  const c = [];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices();
      const position = prim.getAttribute('POSITION');
      if (!indices || !position || prim.getMode() !== 4 /* TRIANGLES */) continue;
      const kept = [];
      for (let t = 0; t + 2 < indices.getCount(); t += 3) {
        const i0 = indices.getScalar(t);
        const i1 = indices.getScalar(t + 1);
        const i2 = indices.getScalar(t + 2);
        position.getElement(i0, a);
        position.getElement(i1, b);
        position.getElement(i2, c);
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const cross = Math.hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]);
        if (cross > 1e-12) kept.push(i0, i1, i2);
      }
      const dropped = indices.getCount() / 3 - kept.length / 3;
      if (dropped === 0) continue;
      removed += dropped;
      const ArrayType = position.getCount() > 65535 ? Uint32Array : Uint16Array;
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new ArrayType(kept)).setBuffer(indices.getBuffer()));
      compactPrimitive(prim);
    }
  }
  return removed;
}

/** Vertex colours that are all white only cost bytes and force extra material variants in three.js. */
function stripWhiteVertexColors(doc) {
  let removed = 0;
  const el = [];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const color = prim.getAttribute('COLOR_0');
      if (!color) continue;
      let allWhite = true;
      for (let i = 0; i < color.getCount() && allWhite; i++) {
        color.getElement(i, el);
        for (let k = 0; k < el.length; k++) if (el[k] < 0.999) allWhite = false;
      }
      if (allWhite) {
        prim.setAttribute('COLOR_0', null);
        removed++;
      }
    }
  }
  return removed;
}

/** Alpha-masked materials whose colour texture is a JPEG (no alpha channel) are really opaque. */
function fixFakeAlphaMasks(doc) {
  for (const material of doc.getRoot().listMaterials()) {
    if (material.getAlphaMode() !== 'MASK') continue;
    const tex = material.getBaseColorTexture();
    const alphaFactor = material.getBaseColorFactor()[3];
    if (alphaFactor >= 1 && (!tex || tex.getMimeType() === 'image/jpeg')) material.setAlphaMode('OPAQUE');
  }
}

function countTriangles(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices();
      const count = indices ? indices.getCount() : prim.getAttribute('POSITION').getCount();
      tris += count / 3;
    }
  }
  return Math.round(tris);
}

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

async function processItem(io, item) {
  const files = await cachedJson(`${API}/files/${item.ph}`, path.join(CACHE, item.ph, 'files.json'));
  const info = await cachedJson(`${API}/info/${item.ph}`, path.join(CACHE, item.ph, 'info.json'));
  const res = files.gltf[item.res] ? item.res : '1k';
  const gltfEntry = files.gltf[res].gltf;
  const dir = path.join(CACHE, item.ph, res);
  const gltfPath = path.join(dir, path.basename(new URL(gltfEntry.url).pathname));
  await download(gltfEntry.url, gltfPath, gltfEntry.size);
  for (const [rel, inc] of Object.entries(gltfEntry.include)) {
    await download(inc.url, path.join(dir, rel), inc.size);
  }

  const doc = await io.read(gltfPath);
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];

  // Orientation: glTF convention is +Y up, front facing +Z.
  if (item.rotateY) {
    const pivot = doc.createNode('orientation').setRotation(quatFromYDegrees(item.rotateY));
    for (const child of scene.listChildren()) {
      scene.removeChild(child);
      pivot.addChild(child);
    }
    scene.addChild(pivot);
  }

  const glass = simplifyGlass(doc);
  removeDegenerateTriangles(doc);
  stripWhiteVertexColors(doc);
  fixFakeAlphaMasks(doc);
  await doc.transform(dedup(), prune());

  // Origin: bottom-centre for floor items, back-centre for wall items.
  if (item.placement === 'wall') {
    const b = getBounds(scene);
    const pivot = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.min[2]];
    await doc.transform(center({ pivot }));
  } else {
    await doc.transform(center({ pivot: 'below' }));
  }

  await optimizeTextures(doc, res === '2k' ? 2048 : 1024);

  const geometryBytes = doc
    .getRoot()
    .listAccessors()
    .reduce((sum, a) => sum + a.getByteLength(), 0);
  if (geometryBytes > 150 * 1024) {
    // Draco: ~5-10× smaller geometry, decoded by three.js (DRACOLoader) and Google Scene Viewer.
    await doc.transform(
      draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
    );
  }

  const b = getBounds(scene);
  const width = b.max[0] - b.min[0];
  const height = b.max[1] - b.min[1];
  const depth = b.max[2] - b.min[2];

  // Size verification against the published real-world dimensions (Blender X, Y(depth), Z(height) in mm).
  const [pw, pd, ph] = info.dimensions.map((mm) => mm / 1000);
  const rel = (a, e) => Math.abs(a - e) / e;
  const horizMeasured = [width, depth].sort((x, y) => x - y);
  const horizPublished = [pw, pd].sort((x, y) => x - y);
  const errors = [
    rel(horizMeasured[0], horizPublished[0]),
    rel(horizMeasured[1], horizPublished[1]),
    rel(height, ph),
  ];
  const maxError = Math.max(...errors);
  if (maxError > SIZE_TOLERANCE) {
    throw new Error(
      `${item.id}: measured ${width.toFixed(3)}×${depth.toFixed(3)}×${height.toFixed(3)} m does not match ` +
        `published ${pw.toFixed(3)}×${pd.toFixed(3)}×${ph.toFixed(3)} m (error ${(maxError * 100).toFixed(1)}%)`,
    );
  }

  await fs.mkdir(OUT_MODELS, { recursive: true });
  const outPath = path.join(OUT_MODELS, `${item.id}.glb`);
  await io.write(outPath, doc);
  const fileSize = (await fs.stat(outPath)).size;

  return {
    id: item.id,
    name: item.name,
    category: item.category,
    price: item.price,
    placement: item.placement,
    ...(item.badge ? { badge: item.badge } : {}),
    description: item.description,
    highlights: item.highlights ?? [],
    model: `models/${item.id}.glb`,
    thumbnail: `thumbs/${item.id}.webp`,
    dimensions: { width: round(width), depth: round(depth), height: round(height) },
    triangles: countTriangles(doc),
    fileSize,
    materials: info.attributes?.material ?? [],
    credit: {
      source: 'Poly Haven',
      url: `https://polyhaven.com/a/${item.ph}`,
      authors: Object.keys(info.authors ?? {}),
      license: 'CC0 1.0',
    },
    _verify: { maxErrorPercent: round(maxError * 100, 2), glassMaterials: glass, textureRes: res },
  };
}

async function main() {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });
  const items = only ? CATALOG_ITEMS.filter((i) => only.includes(i.id) || only.includes(i.ph)) : CATALOG_ITEMS;

  let existing = [];
  if (only && existsSync(OUT_CATALOG)) existing = JSON.parse(await fs.readFile(OUT_CATALOG, 'utf8')).products;

  const results = [];
  const queue = [...items];
  const workers = Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const item = queue.shift();
      const t0 = Date.now();
      const entry = await processItem(io, item);
      results.push(entry);
      const d = entry.dimensions;
      console.log(
        `✓ ${item.id.padEnd(30)} ${(d.width * 100).toFixed(1).padStart(6)} × ${(d.depth * 100).toFixed(1).padStart(6)} × ${(d.height * 100).toFixed(1).padStart(6)} cm` +
          `  ${(entry.fileSize / 1024).toFixed(0).padStart(5)} KB  ${String(entry.triangles).padStart(6)} tris` +
          `  Δ${entry._verify.maxErrorPercent}%  ${((Date.now() - t0) / 1000).toFixed(1)}s`,
      );
    }
  });
  await Promise.all(workers);

  // Keep config order; merge with existing entries when only some items were rebuilt.
  const byId = new Map(existing.map((p) => [p.id, p]));
  for (const r of results) byId.set(r.id, r);
  const products = CATALOG_ITEMS.map((i) => byId.get(i.id)).filter(Boolean);
  for (const p of products) delete p._verify;

  await fs.mkdir(path.dirname(OUT_CATALOG), { recursive: true });
  await fs.writeFile(
    OUT_CATALOG,
    JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), units: 'meters', products }, null, 2) + '\n',
  );
  const total = products.reduce((s, p) => s + p.fileSize, 0);
  console.log(`\nWrote ${products.length} products, ${(total / 1024 / 1024).toFixed(1)} MB of models → ${path.relative(ROOT, OUT_CATALOG)}`);
}

main().catch((err) => {
  console.error('\n✗ Asset build failed:', err.message);
  process.exit(1);
});

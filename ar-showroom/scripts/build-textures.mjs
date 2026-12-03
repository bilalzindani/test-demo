#!/usr/bin/env node
/**
 * Material textures for the made-to-measure products (CC0, Poly Haven).
 *
 * Every texture keeps its real-world tile size (read from Poly Haven, in mm), so a 31.5 cm bouclé
 * repeat really covers 31.5 cm of sofa. Fabrics and leather are tinted at runtime: their colour map is
 * turned into a neutral, normalised grey and the manifest records its mean (linear) value, so the
 * builder can pick a tint that makes the average colour match the swatch.
 *
 *   node scripts/build-textures.mjs [--force]
 *
 * Output: public/textures/<id>/{color,normal,rough}.jpg + src/data/textures.generated.json
 */
import sharp from 'sharp';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'scripts/.cache/polyhaven-textures');
const OUT = path.join(ROOT, 'public/textures');
const MANIFEST = path.join(ROOT, 'src/data/textures.generated.json');
const API = 'https://api.polyhaven.com';
const force = process.argv.includes('--force');

/** `tint`: neutralise the colour map so any swatch colour can be applied. */
const TEXTURES = [
  { id: 'boucle', ph: 'curly_teddy_natural', tint: true },
  { id: 'velvet', ph: 'velour_velvet', tint: true },
  { id: 'linen', ph: 'rough_linen', tint: true },
  { id: 'leather', ph: 'leather_white', tint: true },
  { id: 'wool', ph: 'poly_wool_herringbone', tint: true },
  { id: 'jute', ph: 'hessian_230', tint: false },
  { id: 'oak', ph: 'oak_veneer_01', tint: false },
  { id: 'walnut', ph: 'walnut_veneer', tint: false },
];

/** Generated in this script (no slab-marble scan with a free licence exists): tileable white marble. */
const PROCEDURAL = [{ id: 'marble', tile: 1.2, roughness: 0.12 }];

const SIZE = 1024;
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

async function cached(url, file, asJson) {
  if (existsSync(file) && !force) {
    const buf = await fs.readFile(file);
    return asJson ? JSON.parse(buf.toString('utf8')) : buf;
  }
  const data = await fetchWithRetry(url, asJson);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, asJson ? JSON.stringify(data) : data);
  return data;
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);

/**
 * Grey, evenly lit version of a colour map: luminance only, gain chosen so the 99th percentile sits
 * at 0.95 linear. Returns the encoded JPEG and the mean linear value of the result.
 */
async function neutralise(buffer) {
  const { data, info } = await sharp(buffer)
    .resize(SIZE, SIZE, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const lin = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) lin[i] = toLinear(data[i] / 255);
  const sorted = Float32Array.from(lin).sort();
  const p99 = sorted[Math.floor(sorted.length * 0.99)] || 1;
  const gain = 0.95 / p99;
  const out = Buffer.alloc(data.length);
  let sum = 0;
  for (let i = 0; i < lin.length; i++) {
    const l = Math.min(1, lin[i] * gain);
    sum += l;
    out[i] = Math.round(toSrgb(l) * 255);
  }
  const jpeg = await sharp(out, { raw: { width: info.width, height: info.height, channels: 1 } })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  return { jpeg, mean: sum / lin.length };
}

/** Mean per channel; `linear` decodes sRGB first (colour maps), otherwise raw 0–1 (data maps). */
async function meanRgb(buffer, linear) {
  const { data, info } = await sharp(buffer)
    .resize(256, 256, { fit: 'fill' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const acc = [0, 0, 0];
  for (let i = 0; i < data.length; i += info.channels) {
    for (let c = 0; c < 3; c++) acc[c] += linear ? toLinear(data[i + c] / 255) : data[i + c] / 255;
  }
  const n = data.length / info.channels;
  return acc.map((v) => +(v / n).toFixed(4));
}

// ── Procedural marble ─────────────────────────────────────────────────────────
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable 2D gradient noise: `period` lattice cells per tile (≤ 256). */
function periodicNoise(seed) {
  const rand = rng(seed);
  const angles = Float32Array.from({ length: 256 }, () => rand() * Math.PI * 2);
  const perm = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const dot = (X, Y, x, y) => {
    const a = angles[perm[(perm[X] + Y) & 255]];
    return Math.cos(a) * x + Math.sin(a) * y;
  };
  return (x, y, period) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X0 = ((xi % period) + period) % period;
    const Y0 = ((yi % period) + period) % period;
    const X1 = (X0 + 1) % period;
    const Y1 = (Y0 + 1) % period;
    const u = fade(xf);
    const v = fade(yf);
    const a = dot(X0, Y0, xf, yf) + u * (dot(X1, Y0, xf - 1, yf) - dot(X0, Y0, xf, yf));
    const b = dot(X0, Y1, xf, yf - 1) + u * (dot(X1, Y1, xf - 1, yf - 1) - dot(X0, Y1, xf, yf - 1));
    return a + v * (b - a);
  };
}

/** Soft white Carrara-style marble with grey veins; seamless in both directions. */
async function marbleTexture(size, seed) {
  const noise = periodicNoise(seed);
  const fbm = (u, v, base, octaves, turbulent) => {
    let sum = 0;
    let amp = 0.5;
    let period = base;
    for (let o = 0; o < octaves; o++) {
      const n = noise(u * period, v * period, period);
      sum += amp * (turbulent ? Math.abs(n) : n);
      amp *= 0.5;
      period *= 2;
    }
    return sum;
  };
  const px = Buffer.alloc(size * size * 3);
  const base = [0.92, 0.905, 0.88]; // linear
  const vein = [0.36, 0.36, 0.355];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const cloud = fbm(u, v, 3, 5, false);
      // Main veins: diagonal bands (integer frequencies keep the pattern periodic) bent by turbulence.
      const t1 = Math.sin(Math.PI * 2 * (2 * u + 1 * v) + fbm(u, v, 4, 6, true) * 9);
      const t2 = Math.sin(Math.PI * 2 * (1 * u - 3 * v) + fbm(u + 0.37, v + 0.11, 5, 6, true) * 11);
      const main = Math.pow(1 - Math.abs(t1), 28);
      const fine = Math.pow(1 - Math.abs(t2), 60) * 0.55;
      const veins = Math.min(1, main * 0.85 + fine);
      const shade = 1 + cloud * 0.07;
      for (let c = 0; c < 3; c++) {
        const lin = (base[c] * (1 - veins) + vein[c] * veins) * shade;
        px[(y * size + x) * 3 + c] = Math.round(toSrgb(Math.min(1, Math.max(0, lin))) * 255);
      }
    }
  }
  return sharp(px, { raw: { width: size, height: size, channels: 3 } }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}

const manifest = {};
let total = 0;
for (const tex of TEXTURES) {
  const info = await cached(`${API}/info/${tex.ph}`, path.join(CACHE, tex.ph, 'info.json'), true);
  const files = await cached(`${API}/files/${tex.ph}`, path.join(CACHE, tex.ph, 'files.json'), true);
  const pick = (key) => files[key]?.['1k']?.jpg?.url;
  const sources = { color: pick('Diffuse'), normal: pick('nor_gl'), rough: pick('Rough') };
  for (const [slot, url] of Object.entries(sources)) if (!url) throw new Error(`${tex.ph}: no 1k ${slot} map`);

  const raw = {};
  for (const [slot, url] of Object.entries(sources)) {
    raw[slot] = await cached(url, path.join(CACHE, tex.ph, path.basename(new URL(url).pathname)), false);
  }

  const dir = path.join(OUT, tex.id);
  await fs.mkdir(dir, { recursive: true });
  const out = {};
  let mean;
  if (tex.tint) {
    const n = await neutralise(raw.color);
    out.color = n.jpeg;
    mean = +n.mean.toFixed(4);
  } else {
    out.color = await sharp(raw.color).resize(SIZE, SIZE, { fit: 'fill' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  }
  out.normal = await sharp(raw.normal)
    .resize(SIZE, SIZE, { fit: 'fill' })
    .jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();
  out.rough = await sharp(raw.rough).resize(SIZE / 2, SIZE / 2, { fit: 'fill' }).greyscale().jpeg({ quality: 82, mozjpeg: true }).toBuffer();

  let bytes = 0;
  for (const [slot, buf] of Object.entries(out)) {
    await fs.writeFile(path.join(dir, `${slot}.jpg`), buf);
    bytes += buf.length;
  }
  total += bytes;

  const [wmm, hmm] = info.dimensions ?? [1000, 1000];
  manifest[tex.id] = {
    // Real-world size covered by one tile of the texture, in metres (U, V).
    tile: [+(wmm / 1000).toFixed(4), +(hmm / 1000).toFixed(4)],
    tinted: tex.tint,
    ...(tex.tint ? { mean } : { meanColor: await meanRgb(out.color, true) }),
    // Roughness map statistics, so materials can scale it to a target finish.
    roughMean: (await meanRgb(out.rough, false))[0],
    files: { color: `textures/${tex.id}/color.jpg`, normal: `textures/${tex.id}/normal.jpg`, rough: `textures/${tex.id}/rough.jpg` },
    credit: {
      name: info.name,
      url: `https://polyhaven.com/a/${tex.ph}`,
      authors: Object.keys(info.authors ?? {}),
      license: 'CC0 1.0',
    },
  };
  console.log(
    `✓ ${tex.id.padEnd(8)} ${tex.ph.padEnd(24)} tile ${(wmm / 10).toFixed(1)} × ${(hmm / 10).toFixed(1)} cm  ${(bytes / 1024).toFixed(0)} KB`,
  );
}

for (const proc of PROCEDURAL) {
  const dir = path.join(OUT, proc.id);
  await fs.mkdir(dir, { recursive: true });
  const color = await marbleTexture(SIZE, 7);
  await fs.writeFile(path.join(dir, 'color.jpg'), color);
  total += color.length;
  manifest[proc.id] = {
    tile: [proc.tile, proc.tile],
    tinted: false,
    meanColor: await meanRgb(color, true),
    roughness: proc.roughness,
    files: { color: `textures/${proc.id}/color.jpg` },
    credit: { name: 'Procedural white marble', url: '', authors: ['Roomora'], license: 'CC0 1.0' },
  };
  console.log(`✓ ${proc.id.padEnd(8)} ${'procedural'.padEnd(24)} tile ${proc.tile * 100} cm  ${(color.length / 1024).toFixed(0)} KB`);
}

await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(`\nWrote ${Object.keys(manifest).length} materials, ${(total / 1024 / 1024).toFixed(2)} MB → src/data/textures.generated.json`);

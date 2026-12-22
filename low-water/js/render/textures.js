// Texture library: CC0 photo-scanned surfaces and models, plus the artwork drawn at start-up.
// Every material has two maps: albedo (sRGB, alpha = height or cut-out) and
// a packed map (R,G = tangent-space normal XY, B = roughness, A = metal for models).
import * as THREE from '../../vendor/three.module.min.js';
import { Rng } from '../core/rng.js';
import { MATS } from '../scene/materials.js';
import { canvas, noiseField, roofGlass, grate, chainlink } from './procedural.js';
import { signs, mural, graffiti, stain, stripe } from './art.js';

const PROC = { '@signs': signs, '@mural': mural, '@graffiti': graffiti, '@stain': stain, '@stripe': stripe, '@roof_glass': roofGlass, '@grate': grate, '@chainlink': chainlink };

function texFrom(c, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// weathering noise: R low, G mid, B vertical streaks, A fine
function weatherNoise() {
  const W = 256, rng = new Rng(99);
  const r = noiseField(W, W, 64, rng, 5), g = noiseField(W, W, 16, rng, 4), a = noiseField(W, W, 4, rng, 2);
  const c = canvas(W, W), x = c.getContext('2d'), img = x.createImageData(W, W), d = img.data;
  const cols = new Float32Array(W); for (let i = 0; i < W; i++) cols[i] = rng.next();
  for (let y = 0; y < W; y++) for (let xx = 0; xx < W; xx++) {
    const p = y * W + xx;
    // streaks: per-column random, smoothed horizontally, slowly varying vertically
    const s0 = cols[xx], s1 = cols[(xx + 1) % W], sv = (s0 * 0.6 + s1 * 0.4) * (0.6 + 0.4 * r[(y * W + xx * 3) % (W * W)]);
    d[4 * p] = r[p] * 255; d[4 * p + 1] = g[p] * 255; d[4 * p + 2] = sv * 255; d[4 * p + 3] = a[p] * 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// Google Fonts families, all under the Open Font License
const FONTS = [['Bebas Neue', 'BebasNeue-Regular.ttf'], ['Permanent Marker', 'PermanentMarker-Regular.ttf'], ['Josefin Sans', 'JosefinSans.ttf', '100 700'], ['Oswald', 'Oswald.ttf', '200 700']];
export async function loadFonts(base) {
  if (self.LOWWATER_HOSTED) {
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Josefin+Sans:wght@100..700&family=Oswald:wght@200..700&family=Permanent+Marker&display=block';
    await new Promise((res) => { l.onload = l.onerror = res; document.head.appendChild(l); });
    await Promise.all(FONTS.flatMap(([fam]) => ['', '600 ', '700 '].map(w => document.fonts.load(`${w}40px "${fam}"`).catch(() => {}))));
    return;
  }
  await Promise.all(FONTS.map(async ([fam, file, weight]) => { const f = new FontFace(fam, `url(${base}/${file})`, weight ? { weight } : {}); await f.load(); document.fonts.add(f); }));
}

// decoded off the main thread, alpha kept as data (height, or cut-out)
let resizeTo = 1;
async function bitmapTexture(url, srgb, flip) {
  const r = await fetch(url); if (!r.ok) throw new Error('missing ' + url);
  const blob = await r.blob(); const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'from-image' };
  let bmp = await createImageBitmap(blob, o);
  if (resizeTo < 1 && bmp.width > 256) { const w = Math.round(bmp.width * resizeTo), h = Math.round(bmp.height * resizeTo); bmp.close(); bmp = await createImageBitmap(blob, { ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }
  const t = new THREE.Texture(bmp); t.flipY = false; t.premultiplyAlpha = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; t.onUpdate = () => { bmp.close(); t.onUpdate = null; };
  return t;
}
async function pool(jobs, n) { let i = 0; await Promise.all([...Array(n)].map(async () => { while (i < jobs.length) await jobs[i++](); })); }

// returns { textures: {key: {a, n}}, models: {tex: {a, n, cut}}, noise }
export async function loadTextures(base, modelBase, modelTex, scale = 1, onProgress = () => {}) {
  resizeTo = scale;
  const keys = [...new Set(Object.values(MATS).flatMap(m => [m.tex, m.layer && m.layer.tex]).filter(Boolean))].filter(k => k !== '@none');
  const out = {}, models = {}; const scans = keys.filter(k => !k.startsWith('@')), gen = keys.filter(k => k.startsWith('@')), mt = Object.keys(modelTex);
  let done = 0; const total = scans.length + gen.length * 2 + mt.length; const tick = (n = 1) => { done += n; onProgress(done / total); };
  await pool([
    ...scans.map(k => async () => { const [a, n] = await Promise.all([bitmapTexture(`${base}/${k}_a.webp`, true, true), bitmapTexture(`${base}/${k}_n.webp`, false, true)]); out[k] = { a, n }; tick(); }),
    ...mt.map(k => async () => { const [a, n] = await Promise.all([bitmapTexture(`${modelBase}/${k}_a.webp`, true, false), bitmapTexture(`${modelBase}/${k}_n.webp`, false, false)]); models[k] = { a, n, cut: modelTex[k].cut }; tick(); }),
  ], 8);
  for (const k of gen) {
    const g = PROC[k]; if (!g) throw new Error('no generator ' + k);
    const r = await g(base);
    const atlas = Object.values(MATS).some(m => m.tex === k && m.atlas) || k === '@mural';
    out[k] = { a: texFrom(r.a, true, !atlas), n: texFrom(r.n, false, !atlas) };
    tick(2); await new Promise(r => setTimeout(r, 0));
  }
  return { textures: out, models, noise: weatherNoise() };
}

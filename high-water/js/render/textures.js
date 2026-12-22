// Texture library. Every surface has an albedo map (alpha = height or cut-out) and a packed map (RG normal, B roughness, A metal for models).
import * as THREE from '../../vendor/three.module.min.js';
import { Rng } from '../core/rng.js';
import { MATS } from '../map/materials.js';
import { canvas, noiseField, roofGlass, grate, chainlink } from './procedural.js';
import { signs, town, mural, graffiti, stain, stripe } from './art.js';

const PROC = { '@signs': signs, '@town': town, '@mural': mural, '@graffiti': graffiti, '@stain': stain, '@stripe': stripe, '@roof_glass': roofGlass, '@grate': grate, '@chainlink': chainlink };
function texFrom(c, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
// weathering noise: R low, G mid, B vertical streaks, A fine
export function weatherNoise() {
  const W = 256, rng = new Rng(99), r = noiseField(W, W, 64, rng, 5), g = noiseField(W, W, 16, rng, 4), a = noiseField(W, W, 4, rng, 2), d = new Uint8Array(W * W * 4), cols = new Float32Array(W); for (let i = 0; i < W; i++) cols[i] = rng.next();
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const p = y * W + x, sv = (cols[x] * 0.6 + cols[(x + 1) % W] * 0.4) * (0.6 + 0.4 * r[(y * W + x * 3) % (W * W)]); d[4 * p] = r[p] * 255; d[4 * p + 1] = g[p] * 255; d[4 * p + 2] = sv * 255; d[4 * p + 3] = a[p] * 255; }
  const t = new THREE.DataTexture(d, W, W); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
// tiling sea surface: slopes of a sum of random wind waves (RG), height (B) and a foam web (A)
export function waveTexture() {
  const W = 256, rng = new Rng(7), h = new Float32Array(W * W), sx = new Float32Array(W * W), sy = new Float32Array(W * W), T = 2 * Math.PI, C = new Float32Array(W + 1); const wv = [];
  for (let i = 0; i < 90; i++) { const k = 2 + 34 * rng.next() ** 1.7, a = (rng.next() - 0.5) * 2.4 * (1 - 0.5 * rng.next()); const kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k); if (!kx && !ky) continue; const kk = Math.hypot(kx, ky); wv.push([kx, ky, 0.5 / kk ** 1.35, rng.next() * T]); }
  for (const [kx, ky, a, p] of wv) for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const q = T * (kx * x + ky * y) / W + p, i = y * W + x, s = Math.sin(q); h[i] += a * (1 - Math.abs(s)) ; const c = -Math.sign(s) * Math.cos(q) * a; sx[i] += c * kx; sy[i] += c * ky; }
  let m = 0, mx = 0, lo = 1e9, hi = -1e9; for (let i = 0; i < W * W; i++) { m = Math.max(m, Math.abs(sx[i]), Math.abs(sy[i])); lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]); }
  const n1 = noiseField(W, W, 32, rng, 5), n2 = noiseField(W, W, 32, rng, 5), d = new Uint8Array(W * W * 4); m *= 0.62;
  for (let i = 0; i < W * W; i++) { d[4 * i] = Math.max(0, Math.min(255, 128 + 127 * sx[i] / m)); d[4 * i + 1] = Math.max(0, Math.min(255, 128 + 127 * sy[i] / m)); d[4 * i + 2] = 255 * (h[i] - lo) / (hi - lo); const w = Math.min(Math.abs(n1[i] - 0.5), Math.abs(n2[i] - 0.5)); d[4 * i + 3] = 255 * Math.max(0, 1 - w * 11); }
  const t = new THREE.DataTexture(d, W, W); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Google Fonts families, all under the Open Font License
const FONTS = [['Bebas Neue', 'BebasNeue-Regular.ttf'], ['Permanent Marker', 'PermanentMarker-Regular.ttf'], ['Josefin Sans', 'JosefinSans.ttf', '100 700'], ['Oswald', 'Oswald.ttf', '200 700']];
export async function loadFonts(base) {
  if (self.HOSTED) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Josefin+Sans:wght@100..700&family=Oswald:wght@200..700&family=Permanent+Marker&display=block';
    await new Promise((res) => { l.onload = l.onerror = res; document.head.appendChild(l); }); await Promise.all(FONTS.flatMap(([fam]) => ['', '600 ', '700 '].map(w => document.fonts.load(`${w}40px "${fam}"`).catch(() => {})))); return;
  }
  await Promise.all(FONTS.map(async ([fam, file, weight]) => { const ff = new FontFace(fam, `url(${base}/${file})`, weight ? { weight } : {}); await ff.load(); document.fonts.add(ff); }));
}

let resizeTo = 1; export const setTextureScale = (s) => { resizeTo = s; };
export async function bitmap(url, flip = false, size = 0) {
  const r = await fetch(url); if (!r.ok) throw new Error('missing ' + url); const blob = await r.blob(), o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'from-image' };
  let bmp = await createImageBitmap(blob, o); const w = size < 0 ? bmp.width : size || (resizeTo < 1 && bmp.width > 256 ? Math.round(bmp.width * resizeTo) : bmp.width);
  if (w !== bmp.width) { const h = Math.round(bmp.height * w / bmp.width); bmp.close(); bmp = await createImageBitmap(blob, { ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }
  return bmp;
}
export async function bitmapTexture(url, srgb, flip, full = false) {
  const bmp = await bitmap(url, flip, full ? -1 : 0), t = new THREE.Texture(bmp); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; t.onUpdate = () => { bmp.close(); t.onUpdate = null; }; return t;
}
export async function pool(jobs, n) { let i = 0; await Promise.all([...Array(n)].map(async () => { while (i < jobs.length) await jobs[i++](); })); }

// stack of ground scans uploaded straight from the decoded pictures
export async function groundArrays(renderer, base, names, size) {
  const gl = renderer.getContext(), lv = Math.log2(size) + 1, mk = async (suffix, fmt) => {
    const bmps = await Promise.all(names.map(n => bitmap(`${base}/${n}_${suffix}.webp`, false, size)));
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, fmt, size, size, names.length); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    bmps.forEach((b, i) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); }); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    renderer.state.unbindTexture(); const t = new THREE.DataArrayTexture(null, 1, 1, 1); t.version = 0; const p = renderer.properties.get(t); p.__webglTexture = tex; p.__webglInit = true; return t; };
  const [a, n] = [await mk('a', gl.SRGB8_ALPHA8), await mk('n', gl.RGBA8)]; return { a, n };
}

// returns { textures: {key: {a, n}}, models: {tex: {a, n, cut}} }
export async function loadTextures(base, modelBase, modelTex, used, onTick = () => {}) {
  const keys = [...new Set([...used].flatMap(m => [MATS[m].tex, MATS[m].layer && MATS[m].layer.tex]).filter(Boolean))].filter(k => k !== '@none'), out = {}, models = {}, scans = keys.filter(k => !k.startsWith('@')), gen = keys.filter(k => k.startsWith('@')), mt = Object.keys(modelTex);
  await pool([
    ...scans.map(k => async () => { const [a, n] = await Promise.all([bitmapTexture(`${base}/${k}_a.webp`, true, true), bitmapTexture(`${base}/${k}_n.webp`, false, true)]); out[k] = { a, n }; onTick(); }),
    ...mt.map(k => async () => { const [a, n] = await Promise.all([bitmapTexture(`${modelBase}/${k}_a.webp`, true, false), bitmapTexture(`${modelBase}/${k}_n.webp`, false, false)]); models[k] = { a, n, cut: modelTex[k].cut }; onTick(); }),
  ], 10);
  for (const k of gen) { const r = await PROC[k](base), atlas = Object.values(MATS).some(m => m.tex === k && m.atlas) || k === '@mural'; out[k] = { a: texFrom(r.a, true, !atlas), n: texFrom(r.n, false, !atlas) }; onTick(); await new Promise(r => setTimeout(r, 0)); }
  return { textures: out, models };
}

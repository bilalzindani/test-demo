// Small procedural helpers: noise, packed normal maps, wired glass, grate, chain-link.
import { Rng } from '../core/rng.js';
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
export const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise
// tileable value-noise fBm on a w*h grid (fast, typed arrays)
export function noiseField(w, h, cell, rng, oct = 4, gain = 0.5) {
  const out = new Float32Array(w * h);
  let amp = 1, tot = 0, c = cell;
  for (let o = 0; o < oct; o++) {
    const gw = Math.max(1, Math.round(w / c)), gh = Math.max(1, Math.round(h / c));
    const g = new Float32Array(gw * gh); for (let i = 0; i < g.length; i++) g[i] = rng.next();
    for (let y = 0; y < h; y++) {
      const fy = y / h * gh, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % gh) * gw, r1 = ((y0 + 1) % gh) * gw;
      for (let x = 0; x < w; x++) {
        const fx = x / w * gw, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % gw, xa = x0 % gw;
        const a = g[r0 + xa] + (g[r0 + x1] - g[r0 + xa]) * sx;
        const b = g[r1 + xa] + (g[r1 + x1] - g[r1 + xa]) * sx;
        out[y * w + x] += (a + (b - a) * sy) * amp;
      }
    }
    tot += amp; amp *= gain; c /= 2;
    if (c < 1) break;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

// packed normal/rough canvas from a height field
export function packNormal(hgt, rough, w, h, strength) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xl = (x - 1 + w) % w, xr = (x + 1) % w, yu = (y - 1 + h) % h, yd = (y + 1) % h;
    const dx = (hgt[y * w + xr] - hgt[y * w + xl]) * strength;
    const dy = (hgt[yd * w + x] - hgt[yu * w + x]) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    d[i + 2] = clamp01(rough[y * w + x]) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
export function flatPacked(rough = 0.8) {
  const c = canvas(4, 4), ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(128,128,${Math.round(rough * 255)})`; ctx.fillRect(0, 0, 4, 4);
  return c;
}

export function roofGlass() {
  const W = 512, rng = new Rng(5);
  const n = noiseField(W, W, 96, rng, 5), f = noiseField(W, W, 6, rng, 2);
  const c = canvas(W, W), x = c.getContext('2d'), img = x.createImageData(W, W), d = img.data;
  for (let y = 0; y < W; y++) for (let xx = 0; xx < W; xx++) {
    const p = y * W + xx;
    const wire = (xx % 32 < 2 || y % 32 < 2) ? 0.55 : 1;
    const streak = 0.75 + 0.25 * Math.sin(xx * 0.09 + n[p] * 8);
    const t = clamp01((0.35 + 0.9 * n[p] * streak) * (0.9 + 0.2 * f[p])) * wire;
    d[4 * p] = 255 * t; d[4 * p + 1] = 245 * t; d[4 * p + 2] = 215 * t; d[4 * p + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return { a: c, n: flatPacked(0.3) };
}
export function grate() {
  const W = 256, c = canvas(W, W), x = c.getContext('2d');
  x.clearRect(0, 0, W, W); x.fillStyle = '#3a3836';
  for (let k = 0; k < 8; k++) x.fillRect(k * 32, 0, 14, W);
  x.fillRect(0, 0, W, 10); x.fillRect(0, W / 2, W, 10);
  return { a: c, n: flatPacked(0.6) };
}
// galvanised chain-link: diamonds, one tile = 0.5 m
export function chainlink() {
  const W = 256, c = canvas(W, W), x = c.getContext('2d');
  x.clearRect(0, 0, W, W); x.strokeStyle = '#8b8d88'; x.lineWidth = 3.2; x.lineCap = 'round';
  const k = W / 8;
  for (let i = -8; i <= 16; i++) {
    x.beginPath(); for (let j = 0; j <= 8; j++) { const yy = j * k, xx = i * k + (j % 2) * k * 0.5; j ? x.lineTo(xx, yy) : x.moveTo(xx, yy); } x.stroke();
  }
  x.strokeStyle = '#6d6a62'; x.lineWidth = 2.6;
  for (let i = -8; i <= 16; i++) {
    x.beginPath(); for (let j = 0; j <= 8; j++) { const yy = j * k, xx = i * k + ((j + 1) % 2) * k * 0.5; j ? x.lineTo(xx, yy) : x.moveTo(xx, yy); } x.stroke();
  }
  return { a: c, n: flatPacked(0.55) };
}


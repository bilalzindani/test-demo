// Texture library: loads the CC0 photo-scanned materials and generates the
// procedural ones (tiles, mosaic mural, enamel signs, graffiti, glass, leaves).
// Every material has two maps: albedo (sRGB) and a packed map
// (R,G = tangent-space normal XY, B = roughness).
import * as THREE from '../../vendor/three.module.min.js';
import { Rng } from '../core/rng.js';
import { MATS } from '../scene/materials.js';
import { SIGN_CELLS, SIGN_GRID, GRAF_CELLS, GRAF_GRID } from '../scene/atlas.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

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
function packNormal(hgt, rough, w, h, strength) {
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
function flatPacked(rough = 0.8) {
  const c = canvas(4, 4), ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(128,128,${Math.round(rough * 255)})`; ctx.fillRect(0, 0, 4, 4);
  return c;
}

// ---------------------------------------------------------------- tiles
// cols: palette of sRGB triplets. Returns {a, n} canvases.
function tiles(o) {
  const W = o.W || 1024, H = o.H || W;
  const rng = new Rng(o.seed || 7);
  const nx = o.nx, ny = o.ny || o.nx;
  const tw = W / nx, th = H / ny;
  const g = (o.grout ?? 0.05) * tw;
  const A = new Uint8ClampedArray(W * H * 4), hgt = new Float32Array(W * H), rough = new Float32Array(W * H);
  const nz = noiseField(W, H, W / 6, rng, 5);
  const fine = noiseField(W, H, 8, rng, 3);
  const tileCol = [], tileChip = [], tileTilt = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const base = typeof o.colorAt === 'function' ? o.colorAt(i, j, rng) : rng.pick(o.cols);
    const k = 1 + rng.g(0, o.jitter ?? 0.05);
    tileCol.push(base.map(v => v * k));
    tileChip.push(rng.chance(o.chip ?? 0.04) ? [rng.i(0, 3), rng.f(0.15, 0.45)] : null);
    tileTilt.push([rng.g(0, 0.012), rng.g(0, 0.012)]);
  }
  const gc = o.groutCol || [96, 90, 80];
  const cem = o.cement || [150, 140, 122];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = Math.min(nx - 1, Math.floor(x / tw)), j = Math.min(ny - 1, Math.floor(y / th));
    const u = x - i * tw, v = y - j * th;
    const e = Math.min(u, tw - u, v, th - v);
    const t = j * nx + i, p = y * W + x;
    let col, ht, r;
    const n = nz[p], f = fine[p];
    if (e < g * 0.5) { // grout
      col = gc.map(c => c * (0.8 + 0.4 * n)); ht = 0.0 + f * 0.05; r = 0.92;
    } else {
      const bev = sstep(g * 0.5, g * 0.5 + (o.bevel ?? 0.07) * tw, e);
      col = tileCol[t].map(c => c * (0.94 + 0.12 * f));
      ht = 0.35 + 0.65 * bev + (u - tw / 2) * tileTilt[t][0] + (v - th / 2) * tileTilt[t][1];
      r = (o.rough ?? 0.22) + f * 0.12 + (1 - bev) * 0.25;
      const ch = tileChip[t];
      if (ch) {
        const cx = (ch[0] & 1) ? tw : 0, cy = (ch[0] & 2) ? th : 0;
        const dd = Math.hypot(u - cx, v - cy) / tw + (f - 0.5) * 0.15;
        if (dd < ch[1]) { col = cem.map(c => c * (0.75 + 0.4 * f)); ht = 0.15 + f * 0.1; r = 0.95; }
      }
      if (o.crackle && f > 0.82 && n > 0.55) { col = col.map(c => c * 0.8); ht -= 0.05; }
    }
    if (o.post) col = o.post(col, x, y, i, j, n, f);
    const q = p * 4;
    A[q] = col[0]; A[q + 1] = col[1]; A[q + 2] = col[2]; A[q + 3] = 255;
    hgt[p] = ht * (o.height ?? 1); rough[p] = r;
  }
  const a = canvas(W, H); a.getContext('2d').putImageData(new ImageData(A, W, H), 0, 0);
  return { a, n: packNormal(hgt, rough, W, H, o.strength ?? 2.5) };
}

// ---------------------------------------------------------------- mosaic mural
function mural() {
  const W = 2048, H = 1024;
  const src = canvas(W, H), s = src.getContext('2d');
  const rng = new Rng(52);
  // sky with art-deco rising sun
  const sky = s.createLinearGradient(0, 0, 0, H * 0.55);
  sky.addColorStop(0, '#e9d7a8'); sky.addColorStop(1, '#f1c779');
  s.fillStyle = sky; s.fillRect(0, 0, W, H);
  const sx = W * 0.5, sy = H * 0.5;
  for (let k = 0; k < 26; k++) {
    const a0 = Math.PI + k * Math.PI / 26, a1 = a0 + Math.PI / 52;
    s.fillStyle = k % 2 ? '#e7a84a' : '#f3d390';
    s.beginPath(); s.moveTo(sx, sy); s.arc(sx, sy, W, a0, a1); s.closePath(); s.fill();
  }
  for (const [r, c] of [[300, '#e08a2c'], [250, '#eea640'], [190, '#f6c35a']]) { s.fillStyle = c; s.beginPath(); s.arc(sx, sy, r, Math.PI, 0); s.fill(); }
  // sea layers with curling waves
  const layers = [['#1f5f78', 0.47], ['#21708b', 0.56], ['#1b4f6e', 0.66], ['#123b57', 0.77], ['#0e2c45', 0.88]];
  layers.forEach(([c, yy], li) => {
    const y0 = H * yy, amp = 40 + li * 8, per = 320 - li * 30, ph = rng.f(0, 300);
    s.fillStyle = c; s.beginPath(); s.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) s.lineTo(x, y0 + Math.sin((x + ph) / per * Math.PI * 2) * amp * 0.5);
    s.lineTo(W, H); s.closePath(); s.fill();
    // white curls on crests
    s.strokeStyle = li % 2 ? '#d9e6e2' : '#8fc1c4'; s.lineWidth = 14; s.lineCap = 'round';
    for (let x = ((per * 0.25 - ph) % per + per) % per; x < W; x += per) {
      const cy = y0 - amp * 0.5;
      s.beginPath(); s.arc(x + 30, cy + 34, 36, Math.PI * 1.1, Math.PI * 2.4); s.stroke();
      s.beginPath(); s.arc(x + 30, cy + 34, 16, Math.PI * 1.2, Math.PI * 2.6); s.stroke();
    }
  });
  // dolphins
  const dolphin = (x, y, sc, rot, flip) => {
    s.save(); s.translate(x, y); s.rotate(rot); s.scale(sc * flip, sc);
    s.fillStyle = '#41586a';
    s.beginPath();
    s.moveTo(-150, 10); s.bezierCurveTo(-90, -60, 40, -70, 120, -20);
    s.bezierCurveTo(150, -10, 175, -2, 190, 4); s.lineTo(150, 12);
    s.bezierCurveTo(90, 40, -40, 45, -120, 20); s.lineTo(-170, 55); s.lineTo(-160, 12); s.lineTo(-200, -20); s.closePath(); s.fill();
    s.beginPath(); s.moveTo(-10, -55); s.lineTo(-40, -105); s.lineTo(30, -58); s.fill();
    s.beginPath(); s.moveTo(20, 30); s.lineTo(-10, 75); s.lineTo(50, 28); s.fill();
    s.fillStyle = '#c9d6d6';
    s.beginPath(); s.moveTo(-110, 22); s.bezierCurveTo(-40, 42, 80, 36, 150, 12); s.bezierCurveTo(80, 22, -40, 25, -110, 22); s.fill();
    s.fillStyle = '#10202b'; s.beginPath(); s.arc(110, -14, 7, 0, 7); s.fill();
    s.restore();
  };
  dolphin(W * 0.30, H * 0.47, 1.25, -0.45, 1);
  dolphin(W * 0.70, H * 0.45, 1.15, 0.42, -1);
  dolphin(W * 0.52, H * 0.66, 0.8, -0.15, 1);
  // gold deco border lines
  s.strokeStyle = '#c99a3c'; s.lineWidth = 18; s.strokeRect(30, 30, W - 60, H - 60);
  s.strokeStyle = '#173a4e'; s.lineWidth = 10; s.strokeRect(60, 60, W - 120, H - 120);
  // tessellate into tesserae
  const sd = s.getImageData(0, 0, W, H).data;
  const out = canvas(W, H), o = out.getContext('2d');
  o.fillStyle = '#8b8377'; o.fillRect(0, 0, W, H);
  const hgt = new Float32Array(W * H), rough = new Float32Array(W * H).fill(0.9);
  const dmg = noiseField(256, 128, 48, rng, 4);
  const cs = 9;
  for (let y = 0; y < H; y += cs) for (let x = 0; x < W; x += cs) {
    const jx = x + rng.f(-1, 1), jy = y + rng.f(-1, 1);
    const k = (Math.min(H - 1, y + 4) * W + Math.min(W - 1, x + 4)) * 4;
    const dm = dmg[Math.floor(y / H * 128) * 256 + Math.floor(x / W * 256)];
    if (dm > 0.68 && rng.chance(0.9)) continue; // missing tesserae
    const b = 1 + rng.g(0, 0.07);
    o.fillStyle = `rgb(${sd[k] * b | 0},${sd[k + 1] * b | 0},${sd[k + 2] * b | 0})`;
    const w = cs - 1.5 + rng.f(-0.5, 0.5);
    o.fillRect(jx, jy, w, w);
    for (let yy = Math.max(0, jy | 0); yy < Math.min(H, jy + w); yy++) for (let xx = Math.max(0, jx | 0); xx < Math.min(W, jx + w); xx++) {
      const e = Math.min(xx - jx, jx + w - xx, yy - jy, jy + w - yy);
      hgt[yy * W + xx] = Math.min(1, 0.4 + e * 0.3); rough[yy * W + xx] = 0.3;
    }
  }
  return { a: out, n: packNormal(hgt, rough, W, H, 1.2) };
}

// ---------------------------------------------------------------- signs atlas
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function signs() {
  const [cols, rows] = SIGN_GRID; const CW = 512, CH = 128;
  const c = canvas(cols * CW, rows * CH), x = c.getContext('2d');
  const rng = new Rng(19);
  const hgt = new Float32Array(c.width * c.height), rough = new Float32Array(c.width * c.height).fill(0.6);
  SIGN_CELLS.forEach(([text, style], i) => {
    const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH;
    x.save(); x.translate(cx, cy);
    const fit = (font, size, maxW) => { let s = size; do { x.font = `${s}px ${font}`; s -= 2; } while (x.measureText(text).width > maxW && s > 10); };
    if (style === 'enamel' || style === 'red') {
      const bg = style === 'red' ? ['#b8261c', '#8e1912'] : ['#1f4690', '#163470'];
      x.fillStyle = '#e8e4da'; roundRect(x, 4, 4, CW - 8, CH - 8, 18); x.fill();
      const gr = x.createLinearGradient(0, 0, 0, CH); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]);
      x.fillStyle = gr; roundRect(x, 12, 12, CW - 24, CH - 24, 12); x.fill();
      x.strokeStyle = '#efece4'; x.lineWidth = 4; roundRect(x, 20, 20, CW - 40, CH - 40, 8); x.stroke();
      x.fillStyle = '#f3f0e8'; x.textAlign = 'center'; x.textBaseline = 'middle';
      fit('"Bebas Neue"', 84, CW - 80); x.fillText(text, CW / 2, CH / 2 + 5);
      // enamel chips with rust
      for (let k = 0; k < 7; k++) {
        const px = rng.chance(0.5) ? rng.f(6, 40) : rng.f(CW - 40, CW - 6), py = rng.f(6, CH - 6);
        const r = rng.f(3, 11);
        x.fillStyle = '#2a1a10'; x.beginPath(); x.ellipse(px, py, r, r * rng.f(0.5, 1), rng.f(0, 3), 0, 7); x.fill();
        x.fillStyle = '#7a3d17'; x.beginPath(); x.ellipse(px, py, r * 0.7, r * 0.5, 0, 0, 7); x.fill();
      }
      // fixing screws
      for (const sxp of [30, CW - 30]) { x.fillStyle = '#6b6259'; x.beginPath(); x.arc(sxp, CH / 2, 6, 0, 7); x.fill(); }
    } else if (style === 'plaque') {
      x.fillStyle = '#d4c8a6'; x.fillRect(0, 0, CW, CH);
      x.strokeStyle = '#1e4a3a'; x.lineWidth = 6; x.strokeRect(10, 10, CW - 20, CH - 20);
      x.fillStyle = '#1e4a3a'; x.textAlign = 'center'; x.textBaseline = 'middle';
      fit('"Bebas Neue"', 80, CW - 60); x.fillText(text, CW / 2, CH / 2 + 4);
    } else if (style === 'paint') {
      x.clearRect(0, 0, CW, CH);
      x.fillStyle = '#121416'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '110px "Bebas Neue"'; x.fillText(text, CW / 2, CH / 2 + 8);
    } else if (style === 'chart') {
      // Monoyer eye chart (French): rows of letters, decreasing size
      x.fillStyle = '#e6e2d6'; x.fillRect(0, 0, CW, CH);
      x.fillStyle = '#1a1a1a'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const rowsTxt = ['Z', 'U R', 'N T V', 'D F N Z', 'E P S Z U', 'O Z U E C X', 'H D N T V P U'];
      // chart is drawn sideways (cell is 4:1; used rotated on the wall)
      rowsTxt.forEach((r, k) => { x.font = `${Math.max(9, 40 - k * 5)}px Oswald`; x.save(); x.translate(40 + k * 66, CH / 2); x.rotate(-Math.PI / 2); x.fillText(r, 0, 0); x.restore(); });
      x.fillStyle = '#9a3a2a'; x.fillRect(CW - 22, 0, 6, CH);
    } else if (style === 'poster') {
      x.fillStyle = '#d9cda8'; x.fillRect(6, 0, CW - 12, CH);
      x.fillStyle = '#2b2620'; x.textAlign = 'left'; x.font = '46px "Bebas Neue"'; x.fillText(text, 22, 50);
      x.font = '16px Oswald'; ['Adultes ........ 0,60 F', 'Enfants ....... 0,30 F', 'Cabine ........ 0,40 F'].forEach((l, k) => x.fillText(l, 22 + 250 * (k > 1), 78 + (k % 2) * 24 + (k > 1 ? -24 : 0)));
    }
    x.restore();
    // height: raised border on enamel
    if (style !== 'paint') for (let yy = 0; yy < CH; yy++) for (let xx = 0; xx < CW; xx++) {
      const e = Math.min(xx, CW - xx, yy, CH - yy);
      const p = (cy + yy) * c.width + cx + xx;
      hgt[p] = sstep(0, 10, e); rough[p] = style === 'poster' ? 0.9 : 0.28;
    }
  });
  return { a: c, n: packNormal(hgt, rough, c.width, c.height, 1.5) };
}

// ---------------------------------------------------------------- graffiti atlas
const PAINT = ['#e8e2d0', '#d93a2b', '#f2b12c', '#2a8fd6', '#45b863', '#e0559a', '#8a4dd0', '#111111', '#ff7b1c', '#5fd1d9', '#c7c9cc'];
function graffiti() {
  const [cols, rows] = GRAF_GRID; const CW = 512, CH = 256;
  const c = canvas(cols * CW, rows * CH), x = c.getContext('2d');
  const rng = new Rng(77);
  x.lineJoin = 'round'; x.lineCap = 'round';
  const spray = (blur, color) => { x.shadowBlur = blur; x.shadowColor = color; };
  const noSpray = () => { x.shadowBlur = 0; x.shadowColor = 'transparent'; };
  const drips = (x0, x1, y, col, n) => {
    x.strokeStyle = col;
    for (let k = 0; k < n; k++) { const px = rng.f(x0, x1), len = rng.f(10, 70); x.lineWidth = rng.f(2, 5); x.beginPath(); x.moveTo(px, y); x.lineTo(px + rng.f(-2, 2), y + len); x.stroke(); x.beginPath(); x.arc(px, y + len, x.lineWidth * 0.8, 0, 7); x.fillStyle = col; x.fill(); }
  };
  GRAF_CELLS.forEach(([name, style], i) => {
    const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH;
    x.save(); x.beginPath(); x.rect(cx, cy, CW, CH); x.clip(); x.translate(cx, cy);
    const c1 = rng.pick(PAINT), c2 = rng.pick(PAINT.filter(p => p !== c1));
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (style === 'piece' || style === 'throw') {
      const piece = style === 'piece';
      const size = piece ? 150 : 140;
      x.font = `${size}px Bungee`;
      let w = x.measureText(name).width; const sc = Math.min(1, (CW - 70) / w);
      x.translate(CW / 2, CH / 2 + 10); x.scale(sc, sc * (piece ? 1.1 : 1.0)); x.rotate(rng.f(-0.08, 0.08));
      // background cloud for pieces
      if (piece) { spray(30, c2); x.fillStyle = c2; x.globalAlpha = 0.55; x.beginPath(); x.ellipse(0, 0, w * 0.58, size * 0.62, 0, 0, 7); x.fill(); x.globalAlpha = 1; }
      noSpray();
      // 3D extrusion
      x.fillStyle = '#121212';
      for (let k = 12; k > 0; k -= 2) x.fillText(name, k, k);
      // outline
      x.strokeStyle = '#0d0d0d'; x.lineWidth = piece ? 26 : 30; x.strokeText(name, 0, 0);
      x.strokeStyle = piece ? '#f2f2ee' : c1; x.lineWidth = piece ? 14 : 12; x.strokeText(name, 0, 0);
      // fill gradient
      const gr = x.createLinearGradient(0, -size / 2, 0, size / 2);
      if (piece) { gr.addColorStop(0, c1); gr.addColorStop(0.55, c2); gr.addColorStop(1, rng.pick(PAINT)); } else { gr.addColorStop(0, '#dedfe0'); gr.addColorStop(1, '#a9abae'); }
      x.fillStyle = gr; x.fillText(name, 0, 0);
      // highlights
      x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 4;
      for (let k = 0; k < 5; k++) { const hx = rng.f(-w / 2, w / 2) ; x.beginPath(); x.moveTo(hx, -size * 0.3); x.lineTo(hx + 10, -size * 0.3 + 12); x.stroke(); }
      x.setTransform(1, 0, 0, 1, 0, 0); x.translate(cx, cy);
      if (piece && rng.chance(0.6)) drips(80, CW - 80, CH * 0.72, c1, 6);
    } else if (style === 'tag' || style === 'vertical') {
      const col = rng.pick(['#111', '#111', '#d93a2b', '#2a8fd6', '#e8e2d0', '#45b863']);
      const word = style === 'vertical' ? name : rng.pick(['MOKA', 'ZEB', 'K2R', 'SNIF', 'LOOZ', 'PAKO', 'NAWAK', 'TEUF', 'RAZ', 'OZONE', 'VIRUS']);
      x.fillStyle = col; x.strokeStyle = col;
      spray(3, col);
      if (style === 'vertical') {
        x.font = '120px "Permanent Marker"';
        [...name].forEach((ch, k) => x.fillText(ch, CW / 2 + rng.f(-10, 10), 50 + k * 80));
        x.restore(); return;
      }
      x.font = `${rng.i(80, 120)}px "Permanent Marker"`;
      x.translate(CW / 2, CH / 2); x.rotate(rng.f(-0.25, 0.1)); x.transform(1, 0, rng.f(-0.5, -0.1), 1, 0, 0);
      x.fillText(word, 0, 0);
      x.lineWidth = 4; x.beginPath(); x.moveTo(-x.measureText(word).width / 2, 45); x.bezierCurveTo(-60, 70, 80, 30, x.measureText(word).width / 2 + 20, 60); x.stroke();
      x.setTransform(1, 0, 0, 1, 0, 0); x.translate(cx, cy);
      noSpray(); if (rng.chance(0.7)) drips(150, 360, CH / 2 + 20, col, 5);
    } else if (style === 'eye') {
      x.translate(CW / 2, CH / 2);
      spray(6, '#000');
      x.fillStyle = '#f3efe6'; x.beginPath(); x.moveTo(-200, 0); x.quadraticCurveTo(0, -150, 200, 0); x.quadraticCurveTo(0, 150, -200, 0); x.fill();
      x.lineWidth = 14; x.strokeStyle = '#111'; x.stroke();
      const ic = name === 'eye' ? '#2a8fd6' : '#45b863';
      x.fillStyle = ic; x.beginPath(); x.arc(0, 0, 62, 0, 7); x.fill();
      x.fillStyle = '#0b0b0b'; x.beginPath(); x.arc(0, 0, 28, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.beginPath(); x.arc(-18, -20, 12, 0, 7); x.fill();
      x.lineWidth = 8; for (let k = -4; k <= 4; k++) { x.beginPath(); x.moveTo(k * 40, -75 + Math.abs(k) * 12); x.lineTo(k * 52, -120 + Math.abs(k) * 15); x.stroke(); }
      noSpray(); x.setTransform(1, 0, 0, 1, 0, 0); x.translate(cx, cy); drips(170, 340, CH / 2 + 60, '#111', 4);
    } else if (style === 'drips') {
      drips(20, CW - 20, 20, rng.pick(PAINT), 26);
    } else if (style === 'arrow') {
      x.fillStyle = '#d93a2b'; spray(8, '#d93a2b');
      x.beginPath(); x.moveTo(40, 110); x.lineTo(330, 110); x.lineTo(330, 50); x.lineTo(470, 128); x.lineTo(330, 206); x.lineTo(330, 146); x.lineTo(40, 146); x.fill();
    } else if (style === 'heart') {
      x.fillStyle = '#e0559a'; spray(10, '#e0559a'); x.translate(CW / 2, CH / 2 - 20); x.scale(2.6, 2.6);
      x.beginPath(); x.moveTo(0, 30); x.bezierCurveTo(-60, -10, -30, -50, 0, -20); x.bezierCurveTo(30, -50, 60, -10, 0, 30); x.fill();
    } else if (style === 'crown') {
      x.strokeStyle = '#f2b12c'; x.lineWidth = 12; spray(6, '#f2b12c');
      x.beginPath(); x.moveTo(140, 190); x.lineTo(120, 70); x.lineTo(200, 140); x.lineTo(256, 50); x.lineTo(312, 140); x.lineTo(392, 70); x.lineTo(372, 190); x.closePath(); x.stroke();
    } else if (style === 'poster') {
      const bgc = rng.pick(['#e9e2cf', '#f0d34a', '#d9d4c8', '#c94a3a']);
      x.translate(CW / 2, CH / 2); x.rotate(rng.f(-0.06, 0.06));
      x.fillStyle = bgc; x.beginPath();
      const pw = 170, ph = 115;
      for (let k = 0; k <= 20; k++) x.lineTo(-pw + k * pw / 10, -ph + rng.f(0, 6));
      for (let k = 0; k <= 20; k++) x.lineTo(pw - rng.f(0, 10), -ph + k * ph / 10);
      for (let k = 0; k <= 20; k++) x.lineTo(pw - k * pw / 10, ph - rng.f(0, 14));
      for (let k = 0; k <= 20; k++) x.lineTo(-pw + rng.f(0, 8), ph - k * ph / 10);
      x.fill();
      x.fillStyle = '#1b1b1b'; x.font = '58px "Bebas Neue"';
      x.fillText(rng.pick(['CONCERT', 'SOIRÉE', 'MANIF', 'EXPO', 'FÊTE']), 0, -55);
      x.font = '22px Oswald'; x.fillText(rng.pick(['SAMEDI 14 JUIN', 'ENTRÉE LIBRE', '21H — TOUTE LA NUIT', 'LA FRICHE']), 0, -10);
      x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(-110, 15, 220, 70);
      x.fillStyle = bgc; x.font = '30px "Bebas Neue"'; x.fillText(rng.pick(['NO FUTURE', 'DIY', 'SOUND SYSTEM', 'ZONE LIBRE']), 0, 52);
    } else if (style === 'butterfly') {
      x.translate(CW / 2, CH / 2);
      for (const s of [-1, 1]) { x.fillStyle = '#e07b1c'; x.beginPath(); x.ellipse(s * 55, -30, 60, 45, s * 0.5, 0, 7); x.fill(); x.beginPath(); x.ellipse(s * 40, 40, 38, 30, -s * 0.4, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(s * 80, -45, 10, 0, 7); x.fill(); }
      x.fillStyle = '#111'; x.fillRect(-5, -60, 10, 120);
    } else if (style === 'stencil') {
      x.fillStyle = '#111'; x.font = '70px "Bebas Neue"'; x.fillText('ICI ON NAGE', CW / 2, CH / 2 - 30); x.font = '46px "Bebas Neue"'; x.fillText('PLUS', CW / 2, CH / 2 + 40);
    } else if (style === 'x') {
      x.strokeStyle = '#d93a2b'; x.lineWidth = 22; spray(6, '#d93a2b'); x.beginPath(); x.moveTo(150, 40); x.lineTo(360, 220); x.moveTo(360, 40); x.lineTo(150, 220); x.stroke();
    }
    x.restore(); noSpray();
  });
  return { a: c, n: flatPacked(0.55) };
}

// ---------------------------------------------------------------- misc procedural
function roofGlass() {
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
function grate() {
  const W = 256, c = canvas(W, W), x = c.getContext('2d');
  x.clearRect(0, 0, W, W); x.fillStyle = '#3a3836';
  for (let k = 0; k < 8; k++) x.fillRect(k * 32, 0, 14, W);
  x.fillRect(0, 0, W, 10); x.fillRect(0, W / 2, W, 10);
  return { a: c, n: flatPacked(0.6) };
}
function leafcard() {
  const W = 512, c = canvas(W, W), x = c.getContext('2d'), rng = new Rng(11);
  for (let k = 0; k < 420; k++) {
    const a = rng.f(0, 6.28), r = Math.sqrt(rng.next()) * W * 0.46;
    const px = W / 2 + Math.cos(a) * r, py = W / 2 + Math.sin(a) * r * 0.9;
    const g = rng.f(0.5, 1.15);
    x.fillStyle = `rgb(${70 * g | 0},${96 * g | 0},${32 * g | 0})`;
    x.save(); x.translate(px, py); x.rotate(rng.f(0, 6.28)); x.beginPath(); x.ellipse(0, 0, rng.f(10, 18), rng.f(5, 8), 0, 0, 7); x.fill(); x.restore();
  }
  x.strokeStyle = '#3a2c1c'; x.lineWidth = 3;
  for (let k = 0; k < 10; k++) { x.beginPath(); x.moveTo(W / 2, W / 2); x.lineTo(W / 2 + rng.f(-200, 200), W / 2 + rng.f(-200, 200)); x.stroke(); }
  return { a: c, n: flatPacked(0.7) };
}


// fallen deco sign of the forecourt: green enamel, gold letters, rising sun
function bigsign() {
  const W = 1400, H = 600, c = canvas(W, H), x = c.getContext('2d'), rng = new Rng(1934);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#24513e'); g.addColorStop(1, '#173a2b');
  x.fillStyle = '#9a7a3a'; x.fillRect(0, 0, W, H);
  x.fillStyle = g; x.fillRect(16, 16, W - 32, H - 32);
  x.strokeStyle = '#c9a55a'; x.lineWidth = 7; x.strokeRect(34, 34, W - 68, H - 68);
  // rising sun, deco rays
  x.save(); x.translate(W / 2, H * 0.47); x.fillStyle = '#c9a55a';
  for (let k = 0; k < 19; k++) { const a = Math.PI + k / 18 * Math.PI; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - 0.035) * 160, Math.sin(a - 0.035) * 160); x.lineTo(Math.cos(a + 0.035) * 160, Math.sin(a + 0.035) * 160); x.fill(); }
  x.beginPath(); x.arc(0, 0, 70, Math.PI, 0); x.fill();
  x.fillStyle = '#173a2b'; x.beginPath(); x.arc(0, 0, 52, Math.PI, 0); x.fill();
  x.fillStyle = '#c9a55a'; x.beginPath(); x.arc(0, 0, 40, Math.PI, 0); x.fill();
  x.restore();
  x.fillStyle = '#d8b766'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '210px "Bebas Neue"'; x.fillText('PISCINE', W / 2, H * 0.30 - 20);
  x.strokeStyle = '#c9a55a'; x.lineWidth = 5; x.beginPath(); x.moveTo(120, H * 0.5); x.lineTo(W / 2 - 200, H * 0.5); x.moveTo(W / 2 + 200, H * 0.5); x.lineTo(W - 120, H * 0.5); x.stroke();
  x.font = '190px "Bebas Neue"'; x.fillText('DES ORMES', W / 2, H * 0.73);
  x.font = '44px Oswald'; x.fillText('1934', 160, H * 0.5 - 30); x.fillText('VILLE', W - 160, H * 0.5 - 30);
  // rust blooms, chipped enamel, bird droppings, streaks
  const n = noiseField(350, 150, 40, rng, 5);
  const img = x.getImageData(0, 0, W, H), d = img.data;
  const hgt = new Float32Array(W * H), rough = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
    const p = y * W + xx, q = 4 * p;
    const nv = n[(y >> 2) * 350 + (xx >> 2)];
    const edge = Math.min(xx, W - xx, y, H - y);
    let rust = sstep(0.62, 0.75, nv + (edge < 60 ? 0.12 : 0) + (y / H) * 0.08);
    const streak = sstep(0.55, 0.9, Math.sin(xx * 0.05 + nv * 9) * 0.5 + 0.5) * (y / H) * 0.35;
    const dk = 1 - 0.35 * streak;
    const rr = [0x6a, 0x36, 0x1a];
    for (let k = 0; k < 3; k++) d[q + k] = (d[q + k] * (1 - rust) + rr[k] * rust * (0.7 + 0.6 * nv)) * dk;
    hgt[p] = rust * 0.6 + (edge > 16 ? 0.3 : 0); rough[p] = 0.35 + rust * 0.55;
  }
  x.putImageData(img, 0, 0);
  return { a: c, n: packNormal(hgt, rough, W, H, 2) };
}

// galvanised chain-link: diamonds, one tile = 0.5 m
function chainlink() {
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

// four weed / grass tufts side by side (alpha-tested cards)
function weedsTex() {
  const W = 1024, H = 256, c = canvas(W, H), x = c.getContext('2d'), rng = new Rng(23);
  x.clearRect(0, 0, W, H); x.lineCap = 'round';
  for (let cell = 0; cell < 4; cell++) {
    const ox = cell * 256 + 128;
    const kind = cell;
    const n = kind === 3 ? 22 : 60;
    for (let i = 0; i < n; i++) {
      const g = rng.f(0.55, 1.2), dry = rng.chance(kind === 1 ? 0.7 : 0.25);
      const col = dry ? [150 * g, 128 * g, 70 * g] : [70 * g, 104 * g, 36 * g];
      x.strokeStyle = `rgb(${col.map(v => Math.min(255, v | 0)).join(',')})`;
      const bx = ox + rng.f(-60, 60), h = rng.f(80, 240) * (kind === 2 ? 0.6 : 1), lean = rng.f(-60, 60);
      x.lineWidth = kind === 3 ? rng.f(2, 3) : rng.f(2, 5);
      x.beginPath(); x.moveTo(bx, H); x.quadraticCurveTo(bx + lean * 0.2, H - h * 0.6, bx + lean, H - h); x.stroke();
      if (kind === 3 || (kind === 2 && rng.chance(0.5))) {
        // broad leaves (dock / dandelion)
        x.fillStyle = x.strokeStyle; x.save(); x.translate(bx + lean * 0.5, H - h * 0.5); x.rotate(rng.f(-1, 1)); x.beginPath(); x.ellipse(0, 0, rng.f(10, 22), rng.f(30, 60), 0, 0, 7); x.fill(); x.restore();
      }
      if (kind === 1 && rng.chance(0.3)) { x.fillStyle = '#b9a46a'; x.beginPath(); x.ellipse(bx + lean, H - h, 3, 12, lean * 0.01, 0, 7); x.fill(); }
      if (kind === 2 && rng.chance(0.15)) { x.fillStyle = '#e8d24a'; x.beginPath(); x.arc(bx + lean, H - h, 6, 0, 7); x.fill(); }
    }
  }
  return { a: c, n: flatPacked(0.8) };
}

// ground litter: dead leaves, twigs, paper scraps, cigarette butts (2x2 cells)
function litterTex() {
  const W = 1024, c = canvas(W, W), x = c.getContext('2d'), rng = new Rng(31);
  x.clearRect(0, 0, W, W);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * 512 + 256, oy = Math.floor(cell / 2) * 512 + 256;
    x.save(); x.beginPath(); x.rect(ox - 256, oy - 256, 512, 512); x.clip();
    const nLeaves = cell === 3 ? 30 : 90;
    for (let i = 0; i < nLeaves; i++) {
      const a = rng.f(0, 6.28), r = Math.sqrt(rng.next()) * 200;
      const px = ox + Math.cos(a) * r, py = oy + Math.sin(a) * r;
      const g = rng.f(0.6, 1.2);
      const pal = rng.pick([[150, 96, 40], [120, 70, 30], [170, 130, 60], [90, 60, 30], [110, 100, 50]]);
      x.fillStyle = `rgb(${pal.map(v => Math.min(255, v * g | 0)).join(',')})`;
      x.save(); x.translate(px, py); x.rotate(rng.f(0, 6.28));
      const L = rng.f(14, 30), w = L * rng.f(0.35, 0.6);
      x.beginPath(); x.moveTo(-L, 0); x.quadraticCurveTo(0, -w, L, 0); x.quadraticCurveTo(0, w, -L, 0); x.fill();
      x.strokeStyle = 'rgba(40,25,10,0.5)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(-L, 0); x.lineTo(L + 5, 0); x.stroke();
      x.restore();
    }
    x.strokeStyle = '#4a3420';
    for (let i = 0; i < 12; i++) { x.lineWidth = rng.f(2, 4); const px = ox + rng.f(-200, 200), py = oy + rng.f(-200, 200), a = rng.f(0, 6.28), L = rng.f(30, 90); x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L); x.stroke(); }
    if (cell === 3) {
      for (let i = 0; i < 8; i++) { x.save(); x.translate(ox + rng.f(-180, 180), oy + rng.f(-180, 180)); x.rotate(rng.f(0, 6.28)); x.fillStyle = rng.pick(['#aaa28c', '#9d9480', '#8d979c']); x.fillRect(-rng.f(15, 40), -rng.f(10, 30), rng.f(30, 80), rng.f(20, 60)); x.restore(); }
      for (let i = 0; i < 14; i++) { x.save(); x.translate(ox + rng.f(-200, 200), oy + rng.f(-200, 200)); x.rotate(rng.f(0, 6.28)); x.fillStyle = '#e0dbd0'; x.fillRect(-8, -2.5, 12, 5); x.fillStyle = '#c08a40'; x.fillRect(4, -2.5, 5, 5); x.restore(); }
    }
    x.restore();
  }
  return { a: c, n: flatPacked(0.9) };
}

// sRGB palettes for the tile families
const CREAM = [[226, 219, 196], [221, 214, 190], [231, 224, 203], [214, 207, 184], [224, 216, 186]];
const PROC = {
  '@tile_pool': () => tiles({ nx: 8, cols: CREAM, groutCol: [120, 112, 96], chip: 0.05, crackle: true, seed: 3 }),
  '@tile_poolfloor': () => tiles({ nx: 8, cols: CREAM, groutCol: [110, 104, 90], chip: 0.06, seed: 4, rough: 0.35 }),
  '@tile_teal': () => tiles({ nx: 8, cols: [[28, 120, 112], [24, 112, 106], [36, 130, 120], [20, 104, 98]], groutCol: [90, 96, 86], chip: 0.06, seed: 5 }),
  '@tile_wall': () => tiles({ nx: 8, ny: 16, cols: [[118, 150, 120], [110, 142, 114], [126, 156, 126], [104, 136, 110]], groutCol: [120, 112, 96], chip: 0.05, seed: 6 }),
  '@tile_white': () => tiles({ nx: 6, cols: [[226, 226, 220], [232, 230, 224], [218, 218, 212]], groutCol: [140, 136, 126], chip: 0.05, seed: 8 }),
  '@tile_blue': () => tiles({ nx: 6, cols: [[96, 140, 170], [90, 134, 164], [104, 148, 176]], groutCol: [150, 150, 140], chip: 0.05, seed: 9 }),
  '@tile_mosaic': () => tiles({ nx: 16, cols: [[214, 216, 210], [206, 210, 206], [222, 222, 216], [198, 204, 202], [214, 216, 210], [92, 140, 164], [206, 210, 206], [70, 118, 146]], groutCol: [128, 124, 114], chip: 0.03, seed: 10, bevel: 0.1 }),
  '@coping': () => tiles({ nx: 2, ny: 1, H: 512, W: 1024, cols: [[205, 190, 160], [196, 182, 152]], groutCol: [120, 112, 96], chip: 0.15, seed: 12, rough: 0.6, bevel: 0.02, jitter: 0.08 }),
  '@mural': mural,
  '@roof_glass': roofGlass,
  '@grate': grate,
  '@signs': signs,
  '@graffiti': graffiti,
  '@leafcard': leafcard,
  '@bigsign': bigsign,
  '@chainlink': chainlink,
  '@weeds': weedsTex,
  '@litter': litterTex,
};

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

export async function loadFonts(base) {
  const list = [['Bebas Neue', 'BebasNeue-Regular.ttf'], ['Permanent Marker', 'PermanentMarker-Regular.ttf'], ['Bungee', 'Bungee-Regular.ttf'], ['Oswald', 'Oswald.ttf']];
  if (self.AFTERLIGHT_HOSTED) {
    // hosted build: the same families from Google Fonts
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Bungee&family=Oswald:wght@200..700&family=Permanent+Marker&display=block';
    await new Promise((res) => { l.onload = l.onerror = res; document.head.appendChild(l); });
    await Promise.all(list.map(([fam]) => document.fonts.load(`40px "${fam}"`).catch(() => {})));
    return;
  }
  await Promise.all(list.map(async ([fam, file]) => { const f = new FontFace(fam, `url(${base}/${file})`); await f.load(); document.fonts.add(f); }));
}

// returns { textures: {key: {a, n}}, noise }
export async function loadTextures(base, onProgress = () => {}) {
  const keys = [...new Set(Object.values(MATS).map(m => m.tex))].filter(k => k !== '@none');
  const loader = new THREE.TextureLoader();
  const out = {};
  let done = 0; const total = keys.length;
  const tick = () => onProgress(++done / total);
  const loadImg = (url, srgb) => new Promise((res, rej) => loader.load(url, (t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    res(t);
  }, undefined, rej));
  const jobs = [];
  for (const k of keys) {
    if (k.startsWith('@')) continue;
    jobs.push(Promise.all([loadImg(`${base}/${k}_a.jpg`, true), loadImg(`${base}/${k}_n.jpg`, false)]).then(([a, n]) => { out[k] = { a, n }; tick(); }));
  }
  await Promise.all(jobs);
  for (const k of keys) {
    if (!k.startsWith('@')) continue;
    const g = PROC[k]; if (!g) throw new Error('no generator ' + k);
    const r = g();
    const atlas = ['@signs', '@graffiti', '@mural', '@bigsign', '@weeds', '@litter'].includes(k);
    out[k] = { a: texFrom(r.a, true, !atlas), n: texFrom(r.n, false, !atlas) };
    tick();
    await new Promise(r => setTimeout(r, 0));
  }
  return { textures: out, noise: weatherNoise() };
}

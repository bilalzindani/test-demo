// Procedural garment factory.
//
// Each garment is "sewn" into a texture atlas (see layout.js): a front body
// panel with a real sewing-pattern silhouette (neckline, shoulder slope,
// armholes, side seams, hem), plus a sleeve panel. Fabric structure (knit
// stitches, ribbing, fleece heather) is baked in at true scale so it moves and
// stretches with the body. Lighting is NOT baked: it is transferred live from
// the camera image by the renderer.

import { ATLAS, BODY, SLEEVE, bodyPx, sleevePx, BODY_PX_PER_X, BODY_PX_PER_T, SLEEVE_PX_PER_S, SLEEVE_PX_W } from './layout.js';

// ---------------------------------------------------------------- helpers
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(c, f) {
  const [r, g, b] = hex(c);
  const k = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${k(r)},${k(g)},${k(b)})`;
}
const P = (x, t) => bodyPx(x, t);
const S = (u, s) => sleevePx(u, s);

// ---------------------------------------------------------------- fabric tiles
const tileCache = new Map();

// Stockinette knit: columns of "V" stitches with per-stitch irregularity,
// grey around 128 for soft-light blending. Tile is 8 stitches x 8 rows so the
// variation does not repeat visibly.
function knitTile(w, h) {
  const key = `knit${w}x${h}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const cols = 8, rows = 8;
  const c = canvas(w * cols, h * rows);
  const x = c.getContext('2d');
  const r = rng(w * 131 + h);
  x.fillStyle = 'rgb(112,112,112)';
  x.fillRect(0, 0, c.width, c.height);
  for (let row = -1; row <= rows; row++) {
    for (let col = 0; col < cols; col++) {
      const jitter = (r() - 0.5) * 0.12;
      const bright = 150 + r() * 26;
      for (const side of [-1, 1]) {
        const cx = (col + 0.5 + side * 0.23 + jitter * 0.3) * w;
        const cy = (row + 0.5) * h;
        for (const wrapX of [0, -c.width, c.width]) {
          x.save();
          x.translate(cx + wrapX, cy);
          x.rotate(side * -0.5);
          const g = x.createRadialGradient(0, -h * 0.12, 0, 0, 0, h * 0.66);
          g.addColorStop(0, `rgb(${bright},${bright},${bright})`);
          g.addColorStop(0.6, 'rgb(128,128,128)');
          g.addColorStop(1, 'rgba(100,100,100,0)');
          x.fillStyle = g;
          x.beginPath();
          x.ellipse(0, 0, w * 0.3, h * 0.66, 0, 0, Math.PI * 2);
          x.fill();
          x.restore();
        }
      }
    }
  }
  // soft vertical "column" valleys between stitch columns
  x.globalAlpha = 0.35;
  for (let col = 0; col <= cols; col++) {
    const g = x.createLinearGradient(col * w - w * 0.2, 0, col * w + w * 0.2, 0);
    g.addColorStop(0, 'rgba(90,90,90,0)');
    g.addColorStop(0.5, 'rgb(90,90,90)');
    g.addColorStop(1, 'rgba(90,90,90,0)');
    x.fillStyle = g;
    x.fillRect(col * w - w * 0.2, 0, w * 0.4, c.height);
  }
  x.globalAlpha = 1;
  tileCache.set(key, c);
  return c;
}

// Vertical 1x1 rib.
function ribTile(p, h = 32) {
  const key = `rib${p}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const c = canvas(p, h);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, p, 0);
  g.addColorStop(0, 'rgb(60,60,60)');
  g.addColorStop(0.3, 'rgb(190,190,190)');
  g.addColorStop(0.55, 'rgb(170,170,170)');
  g.addColorStop(0.8, 'rgb(70,70,70)');
  g.addColorStop(1, 'rgb(60,60,60)');
  x.fillStyle = g;
  x.fillRect(0, 0, p, h);
  // little stitch bumps along the rib
  x.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < h; y += 8) x.fillRect(0, y, p, 1);
  tileCache.set(key, c);
  return c;
}

// Fleece / jersey noise with optional heather flecks.
function noiseTile(size, amp, flecks, seed) {
  const key = `noise${size}${amp}${flecks}${seed}`;
  if (tileCache.has(key)) return tileCache.get(key);
  const c = canvas(size, size);
  const x = c.getContext('2d');
  const id = x.createImageData(size, size);
  const r = rng(seed);
  for (let i = 0; i < size * size; i++) {
    let v = 128 + (r() - 0.5) * 2 * amp;
    if (flecks && r() < flecks) v += (r() < 0.5 ? -1 : 1) * (35 + r() * 40);
    v = Math.max(0, Math.min(255, v));
    id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v;
    id.data[i * 4 + 3] = 255;
  }
  x.putImageData(id, 0, 0);
  // slight vertical streaking like fleece loops
  x.globalAlpha = 0.35;
  x.drawImage(c, 0, 1);
  x.drawImage(c, 0, -1);
  x.globalAlpha = 1;
  tileCache.set(key, c);
  return c;
}

function overlay(ctx, tile, alpha, mode = 'soft-light', ox = 0, oy = 0) {
  ctx.save();
  ctx.globalCompositeOperation = mode;
  ctx.globalAlpha = alpha;
  const pat = ctx.createPattern(tile, 'repeat');
  pat.setTransform(new DOMMatrix().translate(ox, oy));
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, ATLAS.W, ATLAS.H);
  ctx.restore();
}

// ---------------------------------------------------------------- pattern pieces
// Shoulder/neck geometry (pattern units). MediaPipe shoulder points sit at the
// joint centres, so the visible top of the shoulder is ~0.09 torso-lengths higher.
const NECK_X = 0.2, NECK_T = -0.19, TIP_T = -0.09, FRONT_T = -0.05;

function frontPath(fit) {
  const e = fit.ease, hem = fit.hemT;
  const p = new Path2D();
  const m = (x, t) => p.moveTo(...P(x, t));
  const l = (x, t) => p.lineTo(...P(x, t));
  const q = (cx, ct, x, t) => p.quadraticCurveTo(...P(cx, ct), ...P(x, t));
  const b = (c1x, c1t, c2x, c2t, x, t) => p.bezierCurveTo(...P(c1x, c1t), ...P(c2x, c2t), ...P(x, t));
  const tipX = 0.7 + e, pitX = 0.555 + e, sideX = 0.565 + e * 1.05;
  m(-NECK_X, NECK_T);
  q(-0.45, -0.15, -tipX, TIP_T);              // shoulder slope (wearer's right)
  b(-tipX + 0.03, 0.06, -pitX - 0.02, 0.22, -pitX, 0.31); // armhole
  l(-sideX, hem - 0.01);
  q(-sideX, hem, -sideX + 0.02, hem);
  l(sideX - 0.02, hem);
  q(sideX, hem, sideX, hem - 0.01);
  l(pitX, 0.31);
  b(pitX + 0.02, 0.22, tipX - 0.03, 0.06, tipX, TIP_T);
  q(0.45, -0.15, NECK_X, NECK_T);              // shoulder slope (wearer's left)
  b(0.19, -0.09, 0.09, FRONT_T, 0, FRONT_T);   // crew neckline
  b(-0.09, FRONT_T, -0.19, -0.09, -NECK_X, NECK_T);
  p.closePath();
  return p;
}

function necklinePath() {
  const p = new Path2D();
  p.moveTo(...P(NECK_X, NECK_T));
  p.bezierCurveTo(...P(0.19, -0.09), ...P(0.09, FRONT_T), ...P(0, FRONT_T));
  p.bezierCurveTo(...P(-0.09, FRONT_T), ...P(-0.19, -0.09), ...P(-NECK_X, NECK_T));
  return p;
}

function sleevePath(sEnd) {
  const p = new Path2D();
  p.moveTo(...S(0, 0.035));
  p.quadraticCurveTo(...S(0.5, -0.035), ...S(1, 0.035));
  p.lineTo(...S(1, sEnd - 0.006));
  p.quadraticCurveTo(...S(1, sEnd), ...S(0.97, sEnd));
  p.lineTo(...S(0.03, sEnd));
  p.quadraticCurveTo(...S(0, sEnd), ...S(0, sEnd - 0.006));
  p.closePath();
  return p;
}

// ---------------------------------------------------------------- motifs
function smoothPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
      p2[0], p2[1]);
  }
}

function motifSquiggle(ctx, g, region) {
  const r = rng(7);
  ctx.strokeStyle = g.motifColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (region === 'body') {
    ctx.lineWidth = 0.062 * BODY_PX_PER_X;
    // one long meandering line, like hand-intarsia
    const pts = [];
    const loops = [[-0.75, 0.05], [-0.3, 0.12], [-0.05, 0.42], [-0.45, 0.62], [-0.2, 0.82], [0.25, 0.7], [0.1, 0.4],
      [0.45, 0.22], [0.62, 0.48], [0.35, 0.95], [0.75, 1.0]];
    for (const [x, t] of loops) pts.push(P(x + (r() - 0.5) * 0.06, t + (r() - 0.5) * 0.05));
    smoothPath(ctx, pts);
    ctx.stroke();
    const pts2 = [[-0.8, 0.98], [-0.5, 1.12], [-0.1, 1.04], [0.2, 1.2]].map(([x, t]) => P(x, t));
    smoothPath(ctx, pts2);
    ctx.stroke();
  } else {
    ctx.lineWidth = 0.062 * BODY_PX_PER_X;
    const a = [[-0.2, 0.18], [0.35, 0.3], [0.7, 0.2], [1.2, 0.36]].map(([u, s]) => S(u, s));
    smoothPath(ctx, a); ctx.stroke();
    const b = [[-0.2, 0.62], [0.3, 0.52], [0.75, 0.7], [1.2, 0.6]].map(([u, s]) => S(u, s));
    smoothPath(ctx, b); ctx.stroke();
  }
}

function motifWordmark(ctx, g, region, fonts) {
  if (region !== 'body') return;
  const [cx, cy] = P(0, 0.27);
  ctx.save();
  ctx.fillStyle = g.motifColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${Math.round(0.19 * BODY_PX_PER_X)}px ${fonts.display}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(0.02 * BODY_PX_PER_X)}px`;
  ctx.fillText(g.wordmark || 'OVRA', cx, cy);
  ctx.font = `600 ${Math.round(0.042 * BODY_PX_PER_X)}px ${fonts.body}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(0.012 * BODY_PX_PER_X)}px`;
  ctx.fillText(g.tagline || 'STUDIO  ·  EST. 2026', cx, cy + 0.085 * BODY_PX_PER_T);
  ctx.restore();
  // plastisol print wear: tiny speckles knocked out
  const r = rng(11);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = shade(g.base, 1);
  for (let i = 0; i < 2600; i++) {
    const x = cx + (r() - 0.5) * 0.8 * BODY_PX_PER_X, y = cy - 0.2 * BODY_PX_PER_T + r() * 0.36 * BODY_PX_PER_T;
    ctx.globalAlpha = 0.25 + r() * 0.5;
    ctx.fillRect(x, y, 1 + r() * 2.5, 1 + r() * 2);
  }
  ctx.restore();
}

function motifVarsity(ctx, g, region, fonts) {
  if (region === 'sleeve') {
    // two-stripe sleeve tape near the cuff
    for (const [s, col] of [[0.72, g.outline], [0.76, g.motifColor]]) {
      ctx.fillStyle = col;
      const [x0, y0] = S(0, s), [x1, y1] = S(1, s + 0.022);
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    return;
  }
  const word = g.wordmark || 'OVRA';
  const [cx, cy] = P(0, 0.62);
  const R = 0.62 * BODY_PX_PER_X;
  const size = Math.round(0.17 * BODY_PX_PER_X);
  ctx.save();
  ctx.font = `400 ${size}px ${fonts.varsity}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const span = 0.62;
  for (let i = 0; i < word.length; i++) {
    const a = -span / 2 + (span * i) / (word.length - 1 || 1);
    ctx.save();
    ctx.translate(cx + Math.sin(a) * R, cy - Math.cos(a) * R);
    ctx.rotate(a);
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = g.outline;
    ctx.strokeText(word[i], 0, 0);
    ctx.fillStyle = g.motifColor;
    ctx.fillText(word[i], 0, 0);
    ctx.restore();
  }
  ctx.font = `400 ${Math.round(size * 1.25)}px ${fonts.varsity}`;
  ctx.lineWidth = size * 0.2;
  ctx.strokeStyle = g.outline;
  ctx.strokeText(g.number || '26', cx, cy - R * 0.62);
  ctx.fillStyle = g.motifColor;
  ctx.fillText(g.number || '26', cx, cy - R * 0.62);
  ctx.restore();
}

function motifStripes(ctx, g, region, fonts, fit) {
  ctx.fillStyle = g.motifColor;
  const period = 0.082 * BODY_PX_PER_T, h = 0.034 * BODY_PX_PER_T;
  if (region === 'body') {
    const [, yStart] = P(0, 0.2);
    const [, yEnd] = P(0, fit.hemT - 0.09);
    for (let y = yStart; y < yEnd; y += period) ctx.fillRect(0, y, ATLAS.bodyX1 + 4, h);
  } else {
    const [, yStart] = S(0, 0.16);
    const [, yEnd] = S(0, 0.86);
    for (let y = yStart; y < yEnd; y += period) ctx.fillRect(ATLAS.sleeveX0 - 4, y, SLEEVE_PX_W + 8, h);
  }
}

function motifCheck(ctx, g, region) {
  const period = 0.2 * BODY_PX_PER_X, bar = period / 2;
  const x0 = region === 'body' ? 0 : ATLAS.sleeveX0 - 4;
  const x1 = region === 'body' ? ATLAS.bodyX1 + 4 : ATLAS.W;
  ctx.save();
  ctx.fillStyle = g.motifColor;
  ctx.globalAlpha = 0.55;
  for (let x = x0 - period; x < x1; x += period) ctx.fillRect(x + period * 0.25, 0, bar, ATLAS.H);
  for (let y = 0; y < ATLAS.H; y += period) ctx.fillRect(x0, y + period * 0.25, x1 - x0, bar);
  ctx.globalAlpha = 0.22;
  // fine overcheck
  ctx.fillStyle = '#000';
  for (let x = x0; x < x1; x += period) ctx.fillRect(x + period * 0.04, 0, period * 0.04, ATLAS.H);
  ctx.restore();
}

function motifCables(ctx, g, region) {
  const base = g.base;
  const rope = (x, y0, y1, w, amp) => {
    // twisted two-ply cable drawn as alternating crossing strokes
    const step = 0.12 * BODY_PX_PER_T;
    for (let y = y0; y < y1; y += step) {
      for (const dir of [-1, 1]) {
        const draw = (dx, dy, col, lw) => {
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(x - dir * amp + dx, y + dy);
          ctx.bezierCurveTo(x - dir * amp + dx, y + step * 0.45 + dy, x + dir * amp + dx, y + step * 0.55 + dy, x + dir * amp + dx, y + step + dy);
          ctx.stroke();
        };
        draw(5, 7, shade(base, 0.55), w);
        draw(-3, -3, shade(base, 1.08), w * 0.85);
        draw(0, 0, shade(base, 0.97), w * 0.7);
      }
    }
  };
  ctx.lineCap = 'round';
  if (region === 'body') {
    const [, y0] = P(0, -0.05);
    const [, y1] = P(0, 1.3);
    for (const xc of [-0.42, -0.14, 0.14, 0.42]) {
      const [x] = P(xc, 0);
      rope(x, y0, y1, 0.05 * BODY_PX_PER_X, 0.035 * BODY_PX_PER_X);
      // purl channels beside each cable
      for (const side of [-1, 1]) {
        ctx.fillStyle = shade(base, 0.72);
        ctx.fillRect(x + side * 0.085 * BODY_PX_PER_X - 5, 0, 10, ATLAS.H);
      }
    }
    // central diamond honeycomb
    ctx.strokeStyle = shade(base, 0.7);
    ctx.lineWidth = 9;
    const [cx] = P(0, 0);
    for (let y = y0; y < y1; y += 0.16 * BODY_PX_PER_T) {
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx + 0.055 * BODY_PX_PER_X, y + 0.08 * BODY_PX_PER_T);
      ctx.lineTo(cx, y + 0.16 * BODY_PX_PER_T);
      ctx.lineTo(cx - 0.055 * BODY_PX_PER_X, y + 0.08 * BODY_PX_PER_T);
      ctx.closePath();
      ctx.stroke();
    }
  } else {
    const [x] = S(0.5, 0);
    const [, y0] = S(0, -0.05);
    const [, y1] = S(0, 1.05);
    rope(x, y0, y1, 0.05 * BODY_PX_PER_X, 0.035 * BODY_PX_PER_X);
    for (const side of [-1, 1]) {
      ctx.fillStyle = shade(base, 0.72);
      ctx.fillRect(x + side * 0.085 * BODY_PX_PER_X - 5, 0, 10, ATLAS.H);
    }
  }
}

const FAIR_ISLE = [
  // peerie band
  ['..x...x...x.', '.xxx.xxx.xxx', '..x...x...x.'],
  // OXO band
  ['...x.....x..', '..x.x...xxx.', '.x...x.xx.xx', 'x.....xx...x', '.x...x.xx.xx', '..x.x...xxx.', '...x.....x..'],
  // zigzag
  ['x...x...', '.x.x.x.x', '..x...x.'],
  // stars
  ['.....x.....x', 'x...xxx...x.', '.x.x.x.x.x..', '..xxxxxxx...', '.x.x.x.x.x..', 'x...xxx...x.', '.....x.....x'],
];
function motifFairIsle(ctx, g, region) {
  const cw = 15, ch = 13;
  const band = (rows, yTop, x0, x1, col) => {
    ctx.fillStyle = col;
    rows.forEach((row, j) => {
      for (let i = 0, x = x0; x < x1; i++, x += cw) {
        if (row[i % row.length] === 'x') ctx.fillRect(x, yTop + j * ch, cw - 1, ch - 1);
      }
    });
    return yTop + rows.length * ch;
  };
  const [c1, c2, c3] = g.palette;
  if (region === 'body') {
    let y = P(0, -0.06)[1];
    const x1 = ATLAS.bodyX1 + 4;
    y = band(FAIR_ISLE[0], y, 0, x1, c2) + ch;
    y = band(FAIR_ISLE[1], y, 0, x1, c1) + ch;
    y = band(FAIR_ISLE[2], y, 0, x1, c3) + ch;
    y = band(FAIR_ISLE[3], y, 0, x1, c2) + ch;
    band(FAIR_ISLE[0], y, 0, x1, c1);
    const yh = P(0, 0.88)[1];
    band(FAIR_ISLE[2], yh, 0, x1, c1);
  } else {
    const x0 = ATLAS.sleeveX0 - 4, x1 = ATLAS.W;
    let y = S(0, 0.02)[1];
    y = band(FAIR_ISLE[0], y, x0, x1, c2) + ch;
    band(FAIR_ISLE[2], y, x0, x1, c1);
    band(FAIR_ISLE[0], S(0, 0.78)[1], x0, x1, c1);
  }
}

function motifTieDye(ctx, g, region) {
  // spiral tie-dye computed at low res then upscaled for soft bleeding dye edges
  const w = 320, h = 384;
  const c = canvas(w, h);
  const x = c.getContext('2d');
  const id = x.createImageData(w, h);
  const pal = g.palette.map(hex);
  const r = rng(5);
  const noise = new Float32Array(w * h).map(() => r());
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const dx = (i / w - 0.5) * 1.6, dy = (j / h - 0.38) * 1.9;
      const ang = Math.atan2(dy, dx), rad = Math.hypot(dx, dy);
      let v = ang / (Math.PI * 2) * 4 + rad * 3.2 + noise[j * w + i] * 0.12;
      v = ((v % 1) + 1) % 1 * pal.length;
      const k = Math.floor(v), f = v - k;
      const a = pal[k % pal.length], b = pal[(k + 1) % pal.length];
      const ff = f * f * (3 - 2 * f);
      const o = (j * w + i) * 4;
      const crinkle = Math.abs(f - 0.5) < 0.04 + noise[j * w + i] * 0.02 ? 0.25 : 0;
      for (let ch = 0; ch < 3; ch++) id.data[o + ch] = a[ch] * (1 - ff) + b[ch] * ff + (255 - (a[ch] * (1 - ff) + b[ch] * ff)) * crinkle;
      id.data[o + 3] = 255;
    }
  }
  x.putImageData(id, 0, 0);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  if (region === 'body') ctx.drawImage(c, 0, 0, ATLAS.bodyX1 + 4, ATLAS.H);
  else ctx.drawImage(c, 0, 0, w * 0.4, h * 0.5, ATLAS.sleeveX0 - 4, 0, SLEEVE_PX_W + 8, ATLAS.H);
  ctx.restore();
}

const MOTIFS = {
  squiggle: motifSquiggle,
  wordmark: motifWordmark,
  varsity: motifVarsity,
  stripes: motifStripes,
  check: motifCheck,
  cables: motifCables,
  fairisle: motifFairIsle,
  tiedye: motifTieDye,
};

const GAUGES = { chunky: [22, 19], regular: [15, 13], fine: [11, 10] };
const INTARSIA = new Set(); // stepped edges read as pixelation at webcam scale; kept as an option

// Knitted colour-work can only change colour per stitch, so intarsia motifs are
// snapped to the stitch grid: stepped edges instead of vector-smooth ones.
function drawMotif(ctx, g, region, fit) {
  const fn = g.motif && MOTIFS[g.motif];
  if (!fn) return;
  if (g.kind !== 'knit' || !INTARSIA.has(g.motif)) { fn(ctx, g, region, FONTS, fit); return; }
  const [sw, sh] = GAUGES[g.gauge || 'regular'];
  const layer = canvas(ATLAS.W, ATLAS.H);
  fn(layer.getContext('2d'), g, region, FONTS, fit);
  const small = canvas(Math.ceil(ATLAS.W / sw), Math.ceil(ATLAS.H / sh));
  const sc = small.getContext('2d');
  sc.imageSmoothingQuality = 'high';
  sc.drawImage(layer, 0, 0, small.width, small.height);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, small.width * sw, small.height * sh);
  ctx.restore();
}

// ---------------------------------------------------------------- texture per fabric kind
function fabricTexture(ctx, g) {
  if (g.kind === 'knit') {
    const gauge = GAUGES[g.gauge || 'regular'];
    overlay(ctx, knitTile(gauge[0], gauge[1]), g.knitStrength ?? 0.55);
    overlay(ctx, noiseTile(256, 14, 0.01, 3), 0.45);
  } else if (g.kind === 'fleece') {
    overlay(ctx, noiseTile(256, 12, g.heather ? 0.08 : 0.01, 9), g.heather ? 0.9 : 0.55);
    overlay(ctx, knitTile(7, 6), 0.15);
  } else {
    overlay(ctx, noiseTile(256, 8, 0.004, 4), 0.5);
    overlay(ctx, knitTile(6, 6), 0.12);
  }
}

// ---------------------------------------------------------------- main builder
export const FONTS = {
  display: '"Archivo Black", "Arial Black", Arial, sans-serif',
  body: '"Archivo", Arial, sans-serif',
  varsity: '"Graduate", "Rockwell", Georgia, serif',
};

export function buildGarment(g, fit) {
  const c = canvas(ATLAS.W, ATLAS.H);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const sleeveEnd = g.sleeve === 'short' ? 0.33 : 1.0;
  const front = frontPath(fit);
  const sleeve = sleevePath(sleeveEnd);
  const ribP = g.kind === 'knit' ? 14 : 9;

  // ---- body panel
  ctx.save();
  ctx.clip(front);
  ctx.fillStyle = g.base;
  ctx.fillRect(0, 0, ATLAS.bodyX1 + 4, ATLAS.H);
  drawMotif(ctx, g, 'body', fit);
  fabricTexture(ctx, g);
  // hem rib band
  const hemH = (g.kind === 'jersey' ? 0.03 : 0.085) * BODY_PX_PER_T;
  const [, hy] = P(0, fit.hemT);
  ctx.fillStyle = g.rib || shade(g.base, 0.93);
  ctx.fillRect(0, hy - hemH, ATLAS.bodyX1 + 4, hemH);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, hy - hemH, ATLAS.bodyX1 + 4, hemH); ctx.clip();
  overlay(ctx, ribTile(ribP), g.kind === 'jersey' ? 0.25 : 0.85);
  ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, hy - hemH - 2, ATLAS.bodyX1 + 4, 3);
  // collar rib band following the neckline
  const neck = necklinePath();
  const band = (g.kind === 'jersey' ? 0.028 : 0.05) * BODY_PX_PER_T;
  ctx.save();
  ctx.lineWidth = band * 2;
  ctx.strokeStyle = g.rib || shade(g.base, 0.93);
  ctx.stroke(neck);
  ctx.restore();
  ctx.save();
  // radial rib lines across the collar band
  const [ncx, ncy] = P(0, -0.32);
  const collarMask = canvas(ATLAS.bodyX1, 700);
  const cm = collarMask.getContext('2d');
  cm.lineWidth = band * 2;
  cm.strokeStyle = '#fff';
  cm.stroke(neck);
  cm.globalCompositeOperation = 'source-in';
  for (let a = -1.6; a < 1.6; a += 0.011) {
    cm.strokeStyle = 'rgba(0,0,0,0.38)';
    cm.lineWidth = 3;
    cm.beginPath();
    cm.moveTo(ncx, ncy);
    cm.lineTo(ncx + Math.sin(a) * 900, ncy + Math.cos(a) * 900);
    cm.stroke();
  }
  ctx.drawImage(collarMask, 0, 0);
  ctx.restore();
  // seam lines (shoulder seams + side seams)
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 3;
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(...P(sgn * NECK_X, NECK_T));
    ctx.quadraticCurveTo(...P(sgn * 0.45, -0.15), ...P(sgn * (0.7 + fit.ease), TIP_T));
    ctx.stroke();
  }
  ctx.restore();
  // soft inner shadow on the neckline edge (the collar has thickness)
  ctx.save();
  ctx.clip(front);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 5;
  ctx.stroke(neck);
  ctx.restore();

  // ---- sleeve panel
  ctx.save();
  ctx.clip(sleeve);
  ctx.fillStyle = g.base;
  ctx.fillRect(ATLAS.sleeveX0 - 4, 0, SLEEVE_PX_W + 8, ATLAS.H);
  drawMotif(ctx, g, 'sleeve', fit);
  fabricTexture(ctx, g);
  const cuffS = g.sleeve === 'short' ? 0.03 : 0.1;
  const [, cy0] = S(0, sleeveEnd - cuffS);
  const [, cy1] = S(0, sleeveEnd);
  ctx.fillStyle = g.rib || shade(g.base, 0.93);
  ctx.fillRect(ATLAS.sleeveX0 - 4, cy0, SLEEVE_PX_W + 8, cy1 - cy0);
  ctx.save();
  ctx.beginPath(); ctx.rect(ATLAS.sleeveX0 - 4, cy0, SLEEVE_PX_W + 8, cy1 - cy0); ctx.clip();
  overlay(ctx, ribTile(ribP), g.sleeve === 'short' ? 0.25 : 0.85);
  ctx.restore();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(ATLAS.sleeveX0 - 4, cy0 - 2, SLEEVE_PX_W + 8, 3);
  ctx.restore();

  return finishAtlas(c, g, fit, sleeveEnd);
}

// Bleed colour into transparent texels (texture padding) while keeping the true
// silhouette in alpha, then build the "zone" map and a flat-lay thumbnail.
function finishAtlas(c, g, fit, sleeveEnd) {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const orig = ctx.getImageData(0, 0, ATLAS.W, ATLAS.H);
  const thumb = makeThumb(c, fit, sleeveEnd);

  const bleed = canvas(ATLAS.W, ATLAS.H);
  const b = bleed.getContext('2d', { willReadFrequently: true });
  b.drawImage(c, 0, 0);
  b.globalCompositeOperation = 'destination-over';
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  for (const k of [3, 6, 12, 24, 48, 96, 192, 384]) {
    const snap = canvas(ATLAS.W, ATLAS.H);
    snap.getContext('2d').drawImage(bleed, 0, 0);
    for (const [dx, dy] of dirs) b.drawImage(snap, dx * k, dy * k);
  }
  // keep body and sleeve bleeds separate (avoid cross-contamination at the gap)
  const out = b.getImageData(0, 0, ATLAS.W, ATLAS.H);
  const od = out.data, sd = orig.data;
  for (let i = 3; i < od.length; i += 4) od[i] = sd[i];

  // zone map: where the real garment underneath should be re-coloured too
  const zone = canvas(288, 256);
  const z = zone.getContext('2d');
  z.scale(288 / ATLAS.W, 256 / ATLAS.H);
  z.fillStyle = '#fff';
  const zp = new Path2D();
  zp.moveTo(...P(BODY.xMin, BODY.tMin));
  zp.lineTo(...P(-NECK_X - 0.02, BODY.tMin));
  zp.lineTo(...P(-NECK_X, NECK_T));
  zp.bezierCurveTo(...P(-0.19, -0.09), ...P(-0.09, FRONT_T), ...P(0, FRONT_T));
  zp.bezierCurveTo(...P(0.09, FRONT_T), ...P(0.19, -0.09), ...P(NECK_X, NECK_T));
  zp.lineTo(...P(NECK_X + 0.02, BODY.tMin));
  zp.lineTo(...P(BODY.xMax, BODY.tMin));
  zp.lineTo(...P(BODY.xMax, fit.hemT));
  zp.lineTo(...P(BODY.xMin, fit.hemT));
  zp.closePath();
  z.fill(zp);
  const [sx0, sy0] = S(0, SLEEVE.sMin);
  const [sx1, sy1] = S(1, sleeveEnd);
  z.fillRect(sx0 - 8, sy0, sx1 - sx0 + 16, sy1 - sy0);

  return { atlas: out, zone, thumb, sleeveEnd };
}

function makeThumb(atlasCanvas, fit, sleeveEnd) {
  const W = 480, H = 560;
  const t = canvas(W, H);
  const x = t.getContext('2d');
  const scale = 0.235; // atlas px -> thumb px
  const [bx0, by0] = P(BODY.xMin, BODY.tMin);
  const bodyW = (ATLAS.bodyX1 - ATLAS.bodyX0) * scale;
  const ox = (W - bodyW) / 2, oy = 30 - (P(0, NECK_T)[1]) * scale;
  x.shadowColor = 'rgba(0,0,0,0.22)';
  x.shadowBlur = 22;
  x.shadowOffsetY = 10;
  // sleeves, hanging down and out from the shoulder tips
  for (const sgn of [-1, 1]) {
    const [tx, ty] = P(sgn * (0.68 + fit.ease), TIP_T + 0.03);
    x.save();
    x.translate(ox + (tx - bx0) * scale, oy + (ty - by0) * scale);
    x.rotate(-sgn * 0.34);
    const sw = SLEEVE_PX_W * scale * 0.62;
    const sh = ATLAS.H * scale * 0.86;
    x.drawImage(atlasCanvas, ATLAS.sleeveX0, 0, SLEEVE_PX_W, ATLAS.H, -sw / 2 + sgn * sw * 0.1, -sh * 0.06, sw, sh);
    x.restore();
  }
  x.drawImage(atlasCanvas, ATLAS.bodyX0, 0, ATLAS.bodyX1 - ATLAS.bodyX0, ATLAS.H, ox, oy, bodyW, ATLAS.H * scale);
  return t;
}

// ---------------------------------------------------------------- brand's own product photo
// Turns a flat-lay / packshot photo of a top (plain background) into an atlas:
// the central panel becomes the front body (keeps prints & logos in place),
// a clean fabric patch becomes the sleeves.
export function garmentFromImage(img, fit) {
  const w = Math.min(900, img.naturalWidth || img.width);
  const h = Math.round(w * (img.naturalHeight || img.height) / (img.naturalWidth || img.width));
  const src = canvas(w, h);
  const sx = src.getContext('2d', { willReadFrequently: true });
  sx.drawImage(img, 0, 0, w, h);
  const id = sx.getImageData(0, 0, w, h);
  const d = id.data;
  // background = flood fill from borders over pixels similar to the corner colour
  const bg = [d[0], d[1], d[2]];
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let i = 0; i < w; i++) stack.push(i, (h - 1) * w + i);
  for (let j = 0; j < h; j++) stack.push(j * w, j * w + w - 1);
  const near = (k) => d[k * 4 + 3] < 40 || Math.abs(d[k * 4] - bg[0]) + Math.abs(d[k * 4 + 1] - bg[1]) + Math.abs(d[k * 4 + 2] - bg[2]) < 54;
  while (stack.length) {
    const k = stack.pop();
    if (seen[k] || !near(k)) continue;
    seen[k] = 1;
    const x = k % w, y = (k / w) | 0;
    if (x > 0) stack.push(k - 1);
    if (x < w - 1) stack.push(k + 1);
    if (y > 0) stack.push(k - w);
    if (y < h - 1) stack.push(k + w);
  }
  let minX = w, maxX = 0, minY = h, maxY = 0;
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let k = 0; k < w * h; k++) {
    if (seen[k]) { d[k * 4 + 3] = 0; continue; }
    const x = k % w, y = (k / w) | 0;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    if (y > minY + (maxY - minY) * 0.5) { sr += d[k * 4]; sg += d[k * 4 + 1]; sb += d[k * 4 + 2]; n++; }
  }
  sx.putImageData(id, 0, 0);
  if (maxX <= minX || maxY <= minY) throw new Error('Could not find a garment in that image.');
  const gw = maxX - minX, gh = maxY - minY;
  const avg = n ? `rgb(${(sr / n) | 0},${(sg / n) | 0},${(sb / n) | 0})` : '#888';

  const c = canvas(ATLAS.W, ATLAS.H);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  // body: central 58% of the garment's width (between the sleeves), full height
  const bx0 = minX + gw * 0.21, bw = gw * 0.58;
  const [px0, py0] = P(-0.6 - fit.ease, NECK_T + 0.01);
  const [px1, py1] = P(0.6 + fit.ease, fit.hemT);
  const front = frontPath(fit);
  ctx.save();
  ctx.clip(front);
  ctx.fillStyle = avg;
  ctx.fillRect(0, 0, ATLAS.bodyX1 + 4, ATLAS.H);
  ctx.drawImage(src, bx0, minY, bw, gh, px0, py0, px1 - px0, py1 - py0);
  ctx.restore();
  // sleeves: tile a fabric patch taken from the lower body
  const patch = canvas(96, 96);
  patch.getContext('2d').drawImage(src, minX + gw * 0.3, minY + gh * 0.72, gw * 0.12, gw * 0.12, 0, 0, 96, 96);
  const sleeve = sleevePath(1.0);
  ctx.save();
  ctx.clip(sleeve);
  ctx.fillStyle = avg;
  ctx.fillRect(ATLAS.sleeveX0 - 4, 0, SLEEVE_PX_W + 8, ATLAS.H);
  ctx.fillStyle = ctx.createPattern(patch, 'repeat');
  ctx.globalAlpha = 0.85;
  ctx.fillRect(ATLAS.sleeveX0 - 4, 0, SLEEVE_PX_W + 8, ATLAS.H);
  ctx.globalAlpha = 1;
  const [, cy0] = S(0, 0.9);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(ATLAS.sleeveX0 - 4, cy0, SLEEVE_PX_W + 8, ATLAS.H);
  overlay(ctx, ribTile(9), 0.4, 'soft-light');
  ctx.restore();
  return finishAtlas(c, { base: avg }, fit, 1.0);
}

// ---------------------------------------------------------------- the sample collection
// Fictional demo label "OVRA". Swap in a brand's own products with garmentFromImage().
export const COLLECTION = [
  { id: 'squiggle', name: 'Squiggle Knit', colour: 'Cobalt / chalk', price: '€129', kind: 'knit', gauge: 'chunky',
    base: '#1e46cf', rib: '#1a3db8', motif: 'squiggle', motifColor: '#e8e5dc' },
  { id: 'crew', name: 'Heavyweight Crew', colour: 'Heather grey', price: '€89', kind: 'fleece', heather: true,
    base: '#9ea2a7', rib: '#979ba0', motif: 'wordmark', motifColor: '#1c1c1f' },
  { id: 'breton', name: 'Breton Stripe', colour: 'Navy on ecru', price: '€69', kind: 'jersey',
    base: '#f2eee4', rib: '#f2eee4', motif: 'stripes', motifColor: '#1d2848' },
  { id: 'cable', name: 'Fisherman Cable', colour: 'Ecru', price: '€149', kind: 'knit', gauge: 'regular', knitStrength: 0.7,
    base: '#ebe2cd', rib: '#e3d9c2', motif: 'cables' },
  { id: 'varsity', name: 'Varsity Crew', colour: 'Forest', price: '€95', kind: 'fleece',
    base: '#1f3f2e', rib: '#1b3828', motif: 'varsity', motifColor: '#efe6d0', outline: '#b8352b' },
  { id: 'fairisle', name: 'Fair Isle Yoke', colour: 'Oatmeal', price: '€139', kind: 'knit', gauge: 'fine',
    base: '#d9ccb4', rib: '#cdbfa6', motif: 'fairisle', palette: ['#7b2d2a', '#2b4a3c', '#f4f0e6'] },
  { id: 'check', name: 'Bold Check Knit', colour: 'Red / black', price: '€119', kind: 'knit', gauge: 'fine',
    base: '#b4261f', rib: '#1a1a1a', motif: 'check', motifColor: '#141414' },
  { id: 'tiedye', name: 'Sunset Tie-Dye Tee', colour: 'Multi', price: '€45', kind: 'jersey', sleeve: 'short',
    base: '#f7d9a6', rib: '#f2c98f', motif: 'tiedye', palette: ['#f2b84b', '#ee6a3a', '#d43d6f', '#7b3fa0', '#f28fb0'] },
];

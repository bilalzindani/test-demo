// The place's own artwork, drawn at start-up: enamel plates, posters, the heron
// mosaic on the west wall, striped cubicle curtains, wall writing and leak stains.
import { Rng } from '../core/rng.js';
import { TOWN, FINGER } from '../map/signs.js';
import { SIGN_CELLS, GRAF_CELLS, STAINS } from '../baths/atlas.js';
import { canvas, clamp01, sstep, noiseField, packNormal, flatPacked } from './procedural.js';

const SANS = '"Josefin Sans"';
const fit = (x, text, font, size, maxW, w = 700) => { let s = size; do { x.font = `${w} ${s}px ${font}`; s -= 2; } while (x.measureText(text).width > maxW && s > 8); return s; };

export function signs() {
  const S = 2048, c = canvas(S, S), x = c.getContext('2d', { willReadFrequently: true }), rng = new Rng(19);
  const hgt = new Float32Array(S * S), rough = new Float32Array(S * S).fill(0.5);
  const rust = noiseField(512, 512, 40, rng, 5);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const plate = { plate: ['#ddd5bd', '#1b1a18', '#5d1510'], black: ['#1a1b1c', '#d9d0b6', '#d9d0b6'], red: ['#8d1c14', '#e6dcc6', '#e6dcc6'] };
  SIGN_CELLS.forEach(([text, style], i) => {
    const ox = (i % 4) * 512, oy = Math.floor(i / 4) * 128; x.save(); x.translate(ox, oy);
    if (style === 'paint') { x.fillStyle = '#141516'; x.font = '108px "Bebas Neue"'; x.fillText(text, 256, 72); }
    else {
      const [bg, fg, rule] = plate[style]; x.fillStyle = bg; x.beginPath(); x.roundRect(3, 3, 506, 122, 10); x.fill();
      x.strokeStyle = rule; x.lineWidth = 5; x.beginPath(); x.roundRect(13, 13, 486, 102, 6); x.stroke();
      x.fillStyle = fg; const s = fit(x, text, SANS, 74, 430); x.fillText(text, 256, 64 + s * 0.09);
      for (const px of [28, 484]) { x.fillStyle = '#4b4339'; x.beginPath(); x.arc(px, 64, 6, 0, 7); x.fill(); }
    }
    x.restore();
  });
  // lettering over the door: bronze capitals, cut out
  x.save(); x.fillStyle = '#3a372c'; for (const [t, cx, sz, sp] of [['MARROW STREET', 512, 112, 22], ['BATHS', 1536, 150, 60]]) { x.letterSpacing = sp + 'px'; fit(x, t, SANS, sz, 960); x.fillText(t, cx + sp / 2, 972); } x.letterSpacing = '0px'; x.restore();
  // ---- posters
  const paper = (i, bg) => { x.save(); x.translate(i * 512, 1024); x.fillStyle = bg; x.fillRect(4, 4, 504, 1016); };
  paper(0, '#d8cfb4'); // rules
  x.strokeStyle = '#5d1510'; x.lineWidth = 8; x.strokeRect(24, 24, 464, 976); x.fillStyle = '#5d1510'; x.font = `700 58px ${SANS}`; x.fillText('BATHERS', 256, 96); x.font = `700 34px ${SANS}`; x.fillText('ARE ASKED TO', 256, 146);
  x.fillStyle = '#1d1c1a'; ['USE THE FOOT BATH', 'WALK, NOT RUN', 'KEEP OUTDOOR SHOES', 'OFF THE POOL SIDE', 'LEAVE THE WATER', 'WHEN THE BELL IS RUNG', 'MIND THE CHILDREN', 'RETURN ALL TOWELS'].forEach((l, k) => { x.font = `600 ${k % 2 === 1 && [3, 5].includes(k) ? 32 : 36}px ${SANS}`; x.fillText(l, 256, 250 + k * 78); if (![2, 4].includes(k)) { x.fillStyle = '#5d1510'; x.fillRect(226, 286 + k * 78, 60, 3); x.fillStyle = '#1d1c1a'; } });
  x.font = `600 24px ${SANS}`; x.fillText('BY ORDER OF THE BATHS SUPERINTENDENT', 256, 940); x.restore();
  paper(1, '#e0d9c4'); // hours and prices
  x.fillStyle = '#16323a'; x.fillRect(4, 4, 504, 210); x.fillStyle = '#e0d9c4'; x.font = `700 64px ${SANS}`; x.fillText('HOURS', 256, 84); x.font = `600 30px ${SANS}`; x.fillText('AND CHARGES', 256, 150);
  x.fillStyle = '#16323a'; const rows = [['MON', '7 – 8'], ['TUE', '7 – 8'], ['WED', 'LADIES'], ['THU', '7 – 8'], ['FRI', 'CLUBS'], ['SAT', '9 – 6'], ['SUN', '9 – 1']];
  rows.forEach(([a, b], k) => { x.font = `700 40px ${SANS}`; x.textAlign = 'left'; x.fillText(a, 60, 290 + k * 62); x.textAlign = 'right'; x.fillText(b, 452, 290 + k * 62); x.fillRect(60, 316 + k * 62, 392, 2); });
  [['Swim', '9d'], ['Child', '4d'], ['Slipper bath', '1/-'], ['Towel', '6d']].forEach(([a, b], k) => { x.font = `600 34px ${SANS}`; x.textAlign = 'left'; x.fillText(a, 60, 780 + k * 54); x.textAlign = 'right'; x.fillText(b, 452, 780 + k * 54); });
  x.textAlign = 'center'; x.restore();
  paper(2, '#d9b96a'); // gala, 1958
  x.save(); x.beginPath(); x.rect(4, 4, 504, 1016); x.clip();
  for (let k = 0; k < 9; k++) { x.fillStyle = ['#1c4a55', '#2b6a72', '#153a46'][k % 3]; x.beginPath(); x.moveTo(0, 560 + k * 48); for (let q = 0; q <= 512; q += 8) x.lineTo(q, 560 + k * 48 + Math.sin(q / 46 + k * 1.3) * 16); x.lineTo(512, 1024); x.lineTo(0, 1024); x.fill(); }
  x.fillStyle = '#a5311f'; x.beginPath(); x.arc(360, 330, 118, 0, 7); x.fill(); // sun
  x.strokeStyle = '#191714'; x.fillStyle = '#191714'; x.lineCap = 'round'; x.lineJoin = 'round'; // a swallow dive, three strokes and a cap
  x.lineWidth = 34; x.beginPath(); x.moveTo(120, 250); x.quadraticCurveTo(240, 330, 300, 470); x.stroke(); x.lineWidth = 17; x.beginPath(); x.moveTo(284, 420); x.quadraticCurveTo(210, 470, 150, 440); x.moveTo(292, 416); x.quadraticCurveTo(370, 420, 414, 360); x.stroke(); x.beginPath(); x.arc(326, 508, 23, 0, 7); x.fill(); x.restore();
  x.fillStyle = '#191714'; x.font = `700 92px ${SANS}`; x.fillText('GALA', 170, 92); x.font = `700 38px ${SANS}`; x.fillText('NIGHT', 166, 150);
  x.fillStyle = '#e8d9a8'; x.font = `700 46px ${SANS}`; x.fillText('SAT 14 JUNE', 256, 860); x.font = `600 30px ${SANS}`; x.fillText('DIVING · POLO · RELAY', 256, 920); x.fillText('DOORS AT SEVEN', 256, 966); x.restore();
  paper(3, '#e4dfd0'); // eye chart
  x.fillStyle = '#191919'; ['E', 'H V', 'O R T', 'N C K Z', 'D S R H V', 'K O C N T Z', 'R V D H S K O'].forEach((l, k) => { x.font = `600 ${[190, 128, 98, 74, 56, 42, 32][k]}px Oswald`; x.fillText(l, 256, [140, 320, 460, 578, 676, 756, 822][k]); }); x.fillStyle = '#8d1c14'; x.fillRect(60, 880, 392, 8); x.restore();
  // ---- fifty years of damp: rust at the rims and screws, faded paper, chipped enamel
  const img = x.getImageData(0, 0, S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let q = 0; q < S; q++) {
    const p = y * S + q, i = p * 4; if (d[i + 3] < 8) { rough[p] = 0.6; continue; }
    const n = rust[(y >> 2) * 512 + (q >> 2)], n2 = rust[((y * 3) & 511) * 512 + ((q * 3) & 511)];
    if (y >= 1024) { // paper
      const lx = q % 512, e = Math.min(lx, 512 - lx, y - 1024, S - y); const fade = 0.8 + 0.25 * n; const foxing = sstep(0.62, 0.74, n2) * 0.35, tide = sstep(0.54, 0.56, n) * (1 - sstep(0.57, 0.62, n)) * 0.22;
      const tear = e < 16 * n2 * 1.6 - 4 || (lx > 400 && y < 1100 && lx - 400 + (1100 - y) > 110 + 60 * n2);
      const k = fade * (1 - tide); d[i] = Math.min(255, d[i] * k * (1 - 0.15 * foxing)); d[i + 1] = Math.min(255, d[i + 1] * k * (1 - 0.4 * foxing)); d[i + 2] = Math.min(255, d[i + 2] * k * (1 - 0.65 * foxing) * 0.94); if (tear) d[i + 3] = 0;
      hgt[p] = n * 1.4; rough[p] = 0.92; continue;
    }
    if (y >= 896) { const k = 0.7 + 0.6 * n; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; rough[p] = 0.45; hgt[p] = 1; continue; }
    const lx = q % 512, ly = y % 128, e = Math.min(lx, 512 - lx, ly, 128 - ly), sc = Math.min(Math.hypot(lx - 28, ly - 64), Math.hypot(lx - 484, ly - 64));
    const r = sstep(0.60, 0.66, n + 0.20 * Math.exp(-e / 9) + 0.20 * Math.exp(-sc / 13) + 0.10 * (n2 - 0.5)); const run = sstep(0.5, 0.9, rust[((y >> 5) & 511) * 512 + (q >> 1 & 511)]) * 0.22;
    const col = [88 + 60 * n2, 42 + 34 * n2, 20 + 18 * n2]; for (let k = 0; k < 3; k++) d[i + k] = (d[i + k] * (1 - run * (k + 1) * 0.5) * (0.86 + 0.2 * n)) * (1 - r) + col[k] * r;
    hgt[p] = sstep(0, 7, e) * 1.2 - r * 0.5 + r * n2 * 0.5; rough[p] = 0.20 + 0.15 * n2 + 0.6 * r;
  }
  x.putImageData(img, 0, 0);
  return { a: c, n: packNormal(hgt, rough, S, S, 1.5) };
}

// ---------------------------------------------------------------- the town's painted boards and pasted bills.  2048 x 1024
// cells: fascias 1024 x 128 in two columns (rows 0-3), then a hanging sign 512 x 512, four bills 256 x 512, finger boards 512 x 128
export function town() {
  const W = 2048, H = 1024, c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true }), rng = new Rng(31), hgt = new Float32Array(W * H), rough = new Float32Array(W * H).fill(0.6), nz = noiseField(512, 512, 32, rng, 5); x.textAlign = 'center'; x.textBaseline = 'middle';
  const fascia = (k, t, bg, fg, sh, sub) => { const [i, j] = TOWN[k]; x.save(); x.translate(i * 1024, j * 128); x.fillStyle = bg; x.fillRect(0, 0, 1024, 128); x.strokeStyle = fg; x.globalAlpha = 0.75; x.lineWidth = 3; x.strokeRect(13, 13, 998, 102); x.globalAlpha = 1; x.letterSpacing = '8px'; const s = fit(x, t, SANS, sub ? 66 : 80, 920), y = sub ? 52 : 64 + s * 0.08; if (sh) { x.fillStyle = sh; x.fillText(t, 517, y + 5); } x.fillStyle = fg; x.fillText(t, 512, y); x.letterSpacing = '5px'; if (sub) { x.font = `600 27px ${SANS}`; x.fillText(sub, 512, 98); } x.restore(); x.letterSpacing = '0px'; };
  fascia('bell', 'THE DROWNED BELL', '#12281f', '#cfa75a', '#050c09', 'WINES · STOUT · BEDS'); fascia('stores', 'MARROW STREET STORES', '#4d1210', '#eadcb8', '#1d0605'); fascia('pask', 'PASK & DAUGHTERS', '#152c3c', '#e6dcc2', '#070f15', 'SHIP CHANDLERS SINCE 1884'); fascia('office', 'HARBOUR OFFICE', '#e0d8c0', '#1c3444'); fascia('fish', 'FISH MARKET', '#dcd4bd', '#7c1c15', '#b8ad90'); fascia('boats', 'BOATS BUILT & MENDED', '#1f3a34', '#e3d7b4', '#0a1512'); fascia('battery', 'NO 4 BATTERY', '#2b2f22', '#d8d2b4', '', 'KEEP OUT BY ORDER'); fascia('quarry', 'HOLT QUARRY', '#d8b13c', '#191815', '', 'STAND CLEAR WHEN THE HORN SOUNDS');
  // the pub's hanging sign: a bell on the sea bed with the tide over it
  x.save(); x.translate(0, 512); x.fillStyle = '#10261e'; x.fillRect(0, 0, 512, 512); x.beginPath(); x.rect(26, 26, 460, 460); x.clip(); x.fillStyle = '#d9c48c'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#c4552f'; x.beginPath(); x.arc(370, 118, 46, 0, 7); x.fill(); for (let k = 0; k < 8; k++) { x.fillStyle = ['#3d7f80', '#2d676c', '#225359', '#194248'][k % 4]; x.beginPath(); x.moveTo(0, 190 + k * 42); for (let q = 0; q <= 512; q += 8) x.lineTo(q, 190 + k * 42 + Math.sin(q / 38 + k * 1.7) * 9); x.lineTo(512, 512); x.lineTo(0, 512); x.fill(); }
  x.translate(250, 330); x.rotate(-0.32); x.fillStyle = '#c99a3c'; x.beginPath(); x.moveTo(-104, 92); x.bezierCurveTo(-70, 66, -74, -20, -48, -72); x.quadraticCurveTo(0, -120, 48, -72); x.bezierCurveTo(74, -20, 70, 66, 104, 92); x.closePath(); x.fill(); x.fillStyle = '#8b6420'; x.fillRect(-106, 86, 212, 16); x.beginPath(); x.arc(0, 112, 20, 0, 7); x.fill(); x.strokeStyle = '#8b6420'; x.lineWidth = 13; x.beginPath(); x.arc(0, -112, 20, 0, 7); x.stroke(); x.fillStyle = 'rgba(255,238,180,.5)'; x.beginPath(); x.ellipse(-34, -4, 9, 58, 0.22, 0, 7); x.fill(); x.restore(); x.strokeStyle = '#cfa75a'; x.lineWidth = 7; x.strokeRect(24, 536, 464, 464);
  // bills
  const bill = (i, bg, f) => { x.save(); x.translate(512 + i * 256, 512); x.fillStyle = bg; x.fillRect(5, 5, 246, 502); f(); x.restore(); }, T = (t, y, s, w = 700, f = SANS) => { fit(x, t, f, s, 220, w); x.fillText(t, 128, y); };
  bill(0, '#e2d9be', () => { x.fillStyle = '#b3241a'; x.fillRect(5, 5, 246, 150); x.fillStyle = '#f0e8d0'; T('STORM', 54, 62); T('TIDE', 116, 62); x.fillStyle = '#171614'; T('WHEN THE', 200, 32, 600); T('SIREN', 246, 58); T('SOUNDS', 294, 38, 600); x.fillStyle = '#b3241a'; T('GO UPHILL', 356, 50); x.fillStyle = '#171614'; T('DO NOT WAIT', 408, 30, 600); T('DO NOT GO BACK', 442, 28, 600); T('HARBOUR OFFICE', 484, 20, 600); });
  bill(1, '#d8c79a', () => { x.fillStyle = '#1d3f47'; T('LIFEBOAT', 60, 50); T('NIGHT', 112, 50); x.beginPath(); x.moveTo(30, 230); x.quadraticCurveTo(128, 290, 226, 214); x.lineTo(196, 274); x.quadraticCurveTo(120, 300, 58, 276); x.fill(); x.fillRect(120, 150, 6, 100); x.fillStyle = '#b3421f'; x.beginPath(); x.moveTo(130, 152); x.lineTo(196, 222); x.lineTo(130, 236); x.fill(); x.strokeStyle = '#1d3f47'; x.lineWidth = 6; for (let k = 0; k < 3; k++) { x.beginPath(); for (let q = 14; q <= 242; q += 6) x.lineTo(q, 308 + k * 18 + Math.sin(q / 16 + k) * 5); x.stroke(); } x.fillStyle = '#1d3f47'; T('AT THE DROWNED BELL', 394, 26); T('FRIDAY AT EIGHT', 430, 26, 600); T('SONGS · RAFFLE · STEW', 466, 20, 600); });
  bill(2, '#e6e0cd', () => { x.fillStyle = '#191919'; T('TIDE TABLE', 44, 40); x.fillRect(20, 74, 216, 3); x.font = `600 21px ${SANS}`; let h = 5.2; for (let k = 0; k < 12; k++) { const y = 104 + k * 31; x.textAlign = 'left'; x.fillText(['M', 'T', 'W', 'T', 'F', 'S', 'S'][k % 7] + ' ' + (9 + k), 22, y); x.textAlign = 'center'; x.fillText(`${h | 0}.${String((h % 1 * 60) | 0).padStart(2, '0')}`, 132, y); x.textAlign = 'right'; x.fillText((3.1 + 0.42 * k + (k > 9 ? 4 : 0)).toFixed(1), 234, y); h = (h + 0.83) % 12; } x.textAlign = 'center'; x.strokeStyle = '#b3241a'; x.lineWidth = 5; x.beginPath(); x.ellipse(206, 104 + 31 * 10.5, 40, 34, 0.1, 0, 7); x.stroke(); });
  bill(3, '#c9b48a', () => { x.fillStyle = '#4a1d12'; T('LOST', 62, 84); x.beginPath(); x.ellipse(128, 236, 62, 40, 0, 0, 7); x.fill(); x.beginPath(); x.arc(70, 190, 30, 0, 7); x.fill(); x.beginPath(); x.moveTo(46, 178); x.lineTo(44, 140); x.lineTo(68, 164); x.moveTo(74, 162); x.lineTo(98, 142); x.lineTo(96, 180); x.fill(); x.strokeStyle = '#4a1d12'; x.lineWidth = 13; x.lineCap = 'round'; x.beginPath(); x.moveTo(186, 236); x.quadraticCurveTo(232, 210, 214, 164); x.stroke(); T('SHIP CAT', 330, 44); T('ANSWERS TO BOSUN', 374, 26, 600); T('REWARD: ONE CRAB', 412, 26, 600); T('ASK AT PASKS', 462, 30); });
  FINGER.forEach((t, i) => { x.save(); x.translate(1536, 512 + i * 128); x.fillStyle = '#e9e3d0'; x.beginPath(); x.moveTo(6, 12); x.lineTo(440, 12); x.lineTo(504, 64); x.lineTo(440, 116); x.lineTo(6, 116); x.fill(); x.strokeStyle = '#17191a'; x.lineWidth = 5; x.stroke(); x.fillStyle = '#17191a'; fit(x, t, SANS, 62, 390); x.fillText(t, 226, 69); x.restore(); });
  // salt, sun and rain
  const img = x.getImageData(0, 0, W, H), d = img.data; for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) { const p = y * W + q, i = 4 * p; if (d[i + 3] < 8) continue; const n = nz[((y >> 1) & 511) * 512 + ((q >> 1) & 511)], n2 = nz[((y * 3) & 511) * 512 + ((q * 3) & 511)], bills = y >= 512 && q >= 512 && q < 1536; if (bills) { const lx = q % 256, e = Math.min(lx, 256 - lx, y - 512, H - y), k = (0.78 + 0.3 * n) * (1 - 0.2 * sstep(0.6, 0.75, n2)); d[i] *= k; d[i + 1] *= k * 0.985; d[i + 2] *= k * 0.93; if (e < 13 * n2 - 3 || lx > 190 && y > 930 && lx - 190 + y - 930 > 88 + 60 * n) d[i + 3] = 0; hgt[p] = n; rough[p] = 0.9; continue; }
    const r = sstep(0.67, 0.74, n + 0.10 * (n2 - 0.5)), wood = [92 + 44 * n2, 80 + 40 * n2, 66 + 34 * n2], k = 0.82 + 0.26 * n2; for (let b = 0; b < 3; b++) d[i + b] = d[i + b] * k * (1 - r) + wood[b] * r; hgt[p] = 0.8 - r * 0.7 + 0.2 * n2; rough[p] = 0.42 + 0.12 * n2 + 0.36 * r; }
  x.putImageData(img, 0, 0); return { a: c, n: packNormal(hgt, rough, W, H, 1.4) };
}

// ---------------------------------------------------------------- the heron mosaic
export function mural() {
  const W = 2048, H = 1024, src = canvas(W, H), s = src.getContext('2d', { willReadFrequently: true }), rng = new Rng(1931);
  s.fillStyle = '#cfc6a8'; s.fillRect(0, 0, W, H); s.lineCap = 'round'; s.lineJoin = 'round';
  // evening rings widening from where the heron stands
  const ox = 640, oy = 770; for (let r = 1500, k = 0; r > 60; r -= 74, k++) { s.fillStyle = ['#c9c1a4', '#b9c0a6', '#d5ccb0', '#a9b7a2'][k % 4]; s.beginPath(); s.ellipse(ox, oy, r, r * 0.8, 0, Math.PI, 0); s.fill(); }
  // low moon
  s.fillStyle = '#c79a3f'; s.beginPath(); s.arc(1420, 330, 150, 0, 7); s.fill(); s.fillStyle = '#d9b45c'; s.beginPath(); s.arc(1420, 330, 118, 0, 7); s.fill();
  // still water in flat bands with broken reflections
  const bands = ['#5f8c83', '#4a786f', '#3c675f', '#2f554f', '#25453f', '#1c3632']; bands.forEach((c, k) => { s.fillStyle = c; s.fillRect(0, 720 + k * 52, W, 60); });
  for (let k = 0; k < 90; k++) { const y = 734 + rng.next() ** 1.4 * 270, w = rng.f(40, 210) * (0.5 + (y - 720) / 300); s.fillStyle = rng.pick(['#8fb0a0', '#c79a3f', '#cfc6a8', '#1c3632', '#5f8c83']); const x0 = rng.chance(0.4) ? 1420 + rng.g(0, 90) : rng.f(-50, W); s.beginPath(); s.ellipse(x0, y, w / 2, 5, 0, 0, 7); s.fill(); }
  // reeds: tall blades and bulrushes at both ends
  const reed = (x0, y0, h, bend, c, w) => { s.fillStyle = c; s.beginPath(); s.moveTo(x0 - w, y0); s.quadraticCurveTo(x0 - w * 0.4 + bend * 0.3, y0 - h * 0.6, x0 + bend, y0 - h); s.quadraticCurveTo(x0 + w * 0.8 + bend * 0.35, y0 - h * 0.55, x0 + w, y0); s.fill(); };
  for (let k = 0; k < 70; k++) { const side = k % 2; const x0 = side ? rng.f(1580, 2060) : rng.f(-10, 380); const e = side ? (x0 - 1580) / 480 : (380 - x0) / 380; reed(x0, rng.f(800, 1010), rng.f(240, 820) * (0.35 + 0.65 * e), rng.f(-90, 90), rng.pick(['#3c5a3c', '#566f3f', '#2a4436', '#7a8448', '#203329']), rng.f(7, 15)); }
  for (const [x0, h] of [[70, 760], [170, 640], [255, 520], [1720, 560], [1830, 700], [1950, 820]]) { s.strokeStyle = '#2a4436'; s.lineWidth = 9; s.beginPath(); s.moveTo(x0, 980); s.lineTo(x0 + 12, 980 - h); s.stroke(); s.strokeStyle = '#5d1f12'; s.lineWidth = 32; s.beginPath(); s.moveTo(x0 + 12, 975 - h); s.lineTo(x0 + 14, 1070 - h); s.stroke(); }
  // the heron
  const ink = '#1a2426', pale = '#e9e4d2', grey = '#7f949a', dark = '#465a63';
  s.strokeStyle = ink; s.lineWidth = 13; s.beginPath(); s.moveTo(655, 640); s.lineTo(640, 790); s.lineTo(662, 930); s.moveTo(705, 640); s.lineTo(726, 760); s.lineTo(700, 850); s.stroke();
  s.fillStyle = grey; s.beginPath(); s.moveTo(560, 470); s.bezierCurveTo(660, 420, 800, 500, 930, 690); s.bezierCurveTo(800, 690, 640, 700, 575, 600); s.bezierCurveTo(550, 560, 540, 500, 560, 470); s.fill();
  s.fillStyle = dark; for (let k = 0; k < 6; k++) { s.beginPath(); s.moveTo(660 + k * 14, 520 + k * 14); s.bezierCurveTo(760 + k * 18, 540 + k * 16, 860 + k * 12, 610 + k * 14, 960 - k * 16, 720 - k * 4); s.bezierCurveTo(830, 660 + k * 6, 720, 620 + k * 8, 660 + k * 14, 520 + k * 14); s.fill(); s.fillStyle = k % 2 ? dark : '#5f7780'; }
  s.strokeStyle = pale; s.lineWidth = 62; s.beginPath(); s.moveTo(600, 540); s.bezierCurveTo(470, 480, 520, 380, 580, 330); s.bezierCurveTo(640, 280, 620, 190, 560, 190); s.stroke();
  s.strokeStyle = grey; s.lineWidth = 14; s.beginPath(); s.moveTo(622, 552); s.bezierCurveTo(505, 480, 548, 396, 604, 344); s.bezierCurveTo(660, 290, 640, 196, 575, 170); s.stroke();
  s.fillStyle = pale; s.beginPath(); s.ellipse(552, 188, 52, 36, -0.1, 0, 7); s.fill(); s.fillStyle = '#c0732a'; s.beginPath(); s.moveTo(512, 172); s.lineTo(330, 214); s.lineTo(512, 210); s.fill();
  s.fillStyle = ink; s.beginPath(); s.moveTo(530, 164); s.quadraticCurveTo(610, 130, 720, 214); s.quadraticCurveTo(620, 170, 560, 184); s.fill(); s.beginPath(); s.arc(536, 186, 7, 0, 7); s.fill();
  s.strokeStyle = pale; s.lineWidth = 7; for (let k = 0; k < 5; k++) { s.beginPath(); s.moveTo(560 + k * 9, 560 + k * 8); s.quadraticCurveTo(540 + k * 8, 640, 566 + k * 13, 700 + k * 6); s.stroke(); }
  // three bathers wading under the moon, cut down to deco blocks
  const bather = (x0, y0, k, suit, cap, arm) => { s.save(); s.translate(x0, y0); s.scale(k, k); s.fillStyle = '#b98a63'; s.beginPath(); s.moveTo(-26, 0); s.bezierCurveTo(-34, -90, -22, -130, -30, -190); s.lineTo(30, -190); s.bezierCurveTo(22, -130, 34, -90, 26, 0); s.fill(); s.fillStyle = suit; s.beginPath(); s.moveTo(-30, -30); s.bezierCurveTo(-36, -90, -22, -110, -27, -160); s.lineTo(27, -160); s.bezierCurveTo(22, -110, 36, -90, 30, -30); s.fill(); s.strokeStyle = '#b98a63'; s.lineWidth = 17; s.beginPath(); s.moveTo(-28, -182); s.lineTo(-58, -120); s.lineTo(-44, -60); s.moveTo(28, -182); arm ? (s.lineTo(70, -240), s.lineTo(60, -310)) : (s.lineTo(62, -130), s.lineTo(40, -86)); s.stroke(); s.fillStyle = '#b98a63'; s.fillRect(-9, -212, 18, 30); s.beginPath(); s.ellipse(0, -234, 22, 27, 0, 0, 7); s.fill(); s.fillStyle = cap; s.beginPath(); s.ellipse(0, -242, 25, 24, 0, Math.PI, 0); s.fill(); s.restore(); };
  bather(1210, 800, 1.0, '#6d1a13', '#c79a3f', true); bather(1345, 830, 1.12, '#16323a', '#6d1a13', false); bather(1500, 806, 0.98, '#c79a3f', '#16323a', true);
  s.fillStyle = 'rgba(37,69,63,0.55)'; for (const [x0, y0] of [[1210, 806], [1345, 836], [1500, 812], [650, 930], [700, 852]]) { s.beginPath(); s.ellipse(x0, y0, 74, 9, 0, 0, 7); s.fill(); }
  // stepped border
  s.lineJoin = 'miter'; for (const [i, c, w] of [[14, '#1a2426', 28], [40, '#c79a3f', 12], [58, '#6d1a13', 14]]) { s.strokeStyle = c; s.lineWidth = w; s.strokeRect(i, i, W - 2 * i, H - 2 * i); }
  // ---- set it in tesserae that follow a loose grid
  const px = s.getImageData(0, 0, W, H).data, out = canvas(W, H), o = out.getContext('2d'), img = o.createImageData(W, H), d = img.data, hgt = new Float32Array(W * H), rough = new Float32Array(W * H);
  const lossN = noiseField(256, 128, 34, rng, 4), T = 9, nx = Math.ceil(W / T), ny = Math.ceil(H / T); const cell = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = Math.min(W - 1, Math.round((i + 0.5) * T)), cy = Math.min(H - 1, Math.round((j + 0.5) * T)), q = (cy * W + cx) * 4, k = 1 + rng.g(0, 0.075), l = lossN[Math.min(127, cy >> 3) * 256 + Math.min(255, cx >> 3)];
    const lost = l + rng.f(0, 0.09) + (cy / H) * 0.05 > 0.735 || rng.chance(0.004); cell.push([px[q] * k * rng.f(0.97, 1.03), px[q + 1] * k, px[q + 2] * k * rng.f(0.97, 1.03), lost, rng.g(0, 0.035), rng.g(0, 0.035), rng.f(-0.7, 0.7), rng.f(-0.7, 0.7), rng.f(0.08, 0.24)]);
  }
  for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) {
    const i = Math.min(nx - 1, (q / T) | 0), j = Math.min(ny - 1, (y / T) | 0), t = cell[j * nx + i], u = q - i * T - T / 2 + t[6], v = y - j * T - T / 2 + t[7], e = T / 2 - 0.9 - Math.max(Math.abs(u), Math.abs(v)), p = y * W + q;
    let c, h, r; if (e < 0 || t[3]) { const g = t[3] ? 0.78 + 0.3 * lossN[(y >> 3) * 256 + (q >> 3)] : 0.62; c = [160 * g, 150 * g, 130 * g]; h = t[3] ? -0.3 + ((q * 7 + y * 13) % 5) * 0.03 : 0; r = 0.92; } else { c = t; h = 0.6 + Math.min(1, e / 1.5) * 0.3 + u * t[4] + v * t[5]; r = t[8]; }
    d[p * 4] = c[0]; d[p * 4 + 1] = c[1]; d[p * 4 + 2] = c[2]; d[p * 4 + 3] = 255; hgt[p] = h; rough[p] = r;
  }
  o.putImageData(img, 0, 0); return { a: out, n: packNormal(hgt, rough, W, H, 1.1) };
}

// ---------------------------------------------------------------- wall writing
export function graffiti() {
  const CW = 512, CH = 256, c = canvas(2048, 2048), x = c.getContext('2d', { willReadFrequently: true }), rng = new Rng(77);
  x.lineJoin = x.lineCap = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const runs = (x0, x1, y, col, n, L = 70) => { x.strokeStyle = x.fillStyle = col; for (let k = 0; k < n; k++) { const px = rng.f(x0, x1), l = rng.f(10, L); x.lineWidth = rng.f(1.5, 3.5); x.beginPath(); x.moveTo(px, y); x.lineTo(px + rng.f(-1, 1), y + l); x.stroke(); x.beginPath(); x.arc(px, y + l, x.lineWidth * 0.8, 0, 7); x.fill(); } };
  GRAF_CELLS.forEach(([name, style], i) => {
    const ox = (i % 4) * CW, oy = Math.floor(i / 4) * CH; x.save(); x.beginPath(); x.rect(ox, oy, CW, CH); x.clip(); x.translate(ox + CW / 2, oy + CH / 2);
    if (style === 'roller') { // two coats of white emulsion with a dry roller
      x.fillStyle = '#d8d5ca'; const w = 22, L = { L: [[-1, -1, -1, 1], [-1, 1, .9, 1]], A: [[-1, 1, 0, -1], [0, -1, 1, 1], [-.5, .3, .5, .3]], S: [[1, -1, -1, -1], [-1, -1, -1, 0], [-1, 0, 1, 0], [1, 0, 1, 1], [1, 1, -1, 1]], T: [[-1, -1, 1, -1], [0, -1, 0, 1]], O: [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]], N: [[-1, 1, -1, -1], [-1, -1, 1, 1], [1, 1, 1, -1]], E: [[1, -1, -1, -1], [-1, -1, -1, 1], [-1, 0, .7, 0], [-1, 1, 1, 1]], I: [[0, -1, 0, 1]] };
      const n = name.length, step = Math.min(120, 460 / n); x.strokeStyle = '#d8d5ca'; [...name].forEach((ch, k) => { const cx = (k - (n - 1) / 2) * step; for (const [a, b, e, f] of L[ch]) { x.lineWidth = w + rng.f(-2, 3); x.lineCap = 'butt'; x.beginPath(); x.moveTo(cx + a * step * .33 + rng.f(-3, 3), b * 88 + rng.f(-3, 3)); x.lineTo(cx + e * step * .33 + rng.f(-3, 3), f * 88 + rng.f(-3, 3)); x.stroke(); } }); x.lineCap = 'round'; runs(-n * step / 2, n * step / 2, 90, '#d8d5ca', 4, 30);
    } else if (style === 'tag') { const col = rng.pick(['#101112', '#101112', '#1a2c52', '#5d1510', '#dcd9d0']); x.fillStyle = x.strokeStyle = col; x.shadowBlur = 3; x.shadowColor = col; x.rotate(rng.f(-0.16, 0.05)); x.transform(1, 0, rng.f(-0.35, -0.05), 1, 0, 0); fit(x, name, '"Permanent Marker"', 118, 420, 400); x.fillText(name, 0, 0); const w = x.measureText(name).width; x.lineWidth = 5; x.beginPath(); x.moveTo(-w / 2, 58); x.quadraticCurveTo(0, 74, w / 2 + 20, 46); x.stroke(); x.shadowBlur = 0; if (rng.chance(0.5)) runs(-w / 3, w / 3, 38, col, 3, 40);
    } else if (style === 'throw') { fit(x, name, '"Bebas Neue"', 190, 430, 400); x.transform(1, -0.04, -0.12, 1, 0, 12); x.strokeStyle = '#15171a'; x.lineWidth = 34; x.strokeText(name, 0, 0); x.strokeStyle = '#c9cbca'; x.lineWidth = 18; x.strokeText(name, 0, 0); x.fillStyle = '#c9cbca'; x.fillText(name, 0, 0); x.strokeStyle = '#15171a'; x.lineWidth = 3; x.strokeText(name, 0, 0); runs(-150, 150, 70, '#c9cbca', 4, 40);
    } else if (style === 'chalk') { x.fillStyle = 'rgba(226,222,210,0.8)'; fit(x, name, '"Permanent Marker"', 74, 440, 400); x.rotate(-0.04); x.fillText(name, 0, 0);
    } else if (style === 'tally') { x.strokeStyle = 'rgba(226,222,210,0.75)'; x.lineWidth = 5; for (let r = 0; r < 3; r++) for (let g = 0; g < 7 - r; g++) { const bx = -210 + g * 62, by = -80 + r * 72; for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(bx + k * 11 + rng.f(-2, 2), by + rng.f(-3, 3)); x.lineTo(bx + k * 11 + rng.f(-2, 2), by + 48 + rng.f(-4, 4)); x.stroke(); } x.beginPath(); x.moveTo(bx - 8, by + 40); x.lineTo(bx + 42, by + 8); x.stroke(); }
    } else if (style === 'fish') { x.strokeStyle = '#dcd9d0'; x.lineWidth = 9; x.beginPath(); x.moveTo(-190, 0); x.quadraticCurveTo(-40, -110, 110, 0); x.quadraticCurveTo(-40, 110, -190, 0); x.moveTo(110, 0); x.lineTo(200, -66); x.moveTo(110, 0); x.lineTo(200, 66); x.stroke(); x.beginPath(); x.arc(-126, -14, 9, 0, 7); x.stroke(); x.lineWidth = 6; for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(-70 + k * 40, 0, 34, -0.9, 0.9); x.stroke(); }
    } else if (style === 'ripples') { x.strokeStyle = '#1a2c52'; x.lineWidth = 7; for (let k = 1; k < 6; k++) { x.beginPath(); x.ellipse(0, 0, k * 44, k * 21, 0, 0.2 * k, 5.6 + 0.1 * k); x.stroke(); }
    } else if (style === 'heron') { x.strokeStyle = '#101112'; x.lineWidth = 8; x.beginPath(); x.moveTo(-90, -96); x.lineTo(-30, -104); x.bezierCurveTo(30, -100, -40, -30, -4, 0); x.bezierCurveTo(40, -16, 100, 10, 140, 60); x.bezierCurveTo(60, 56, 0, 50, -4, 0); x.moveTo(24, 46); x.lineTo(20, 116); x.moveTo(50, 50); x.lineTo(58, 116); x.stroke();
    } else if (style === 'survey') { x.strokeStyle = x.fillStyle = '#d8531f'; x.lineWidth = 9; x.shadowBlur = 5; x.shadowColor = '#d8531f'; x.beginPath(); x.arc(-120, 0, 56, 0, 7); x.moveTo(-120, -80); x.lineTo(-120, 80); x.moveTo(-200, 0); x.lineTo(-40, 0); x.stroke(); x.font = '92px "Bebas Neue"'; x.fillText('+0.40', 96, 6); x.shadowBlur = 0;
    } else if (style === 'cross') { x.strokeStyle = '#d8531f'; x.lineWidth = 16; x.shadowBlur = 8; x.shadowColor = '#d8531f'; x.beginPath(); x.moveTo(-90, -80); x.lineTo(90, 80); x.moveTo(90, -80); x.lineTo(-90, 80); x.stroke(); x.shadowBlur = 0;
    } else if (style === 'runs') runs(-220, 220, -110, '#dcd9d0', 16, 150);
    else if (style === 'buff') { x.fillStyle = 'rgba(150,146,134,0.92)'; for (let k = 0; k < 9; k++) x.fillRect(-220 + rng.f(-14, 14), -96 + k * 21, 440 + rng.f(-30, 20), 24); }
    x.restore(); x.shadowBlur = 0;
  });
  // weather it: paint lets go of the wall in flecks
  const n = noiseField(512, 512, 26, rng, 5), img = x.getImageData(0, 0, 2048, 2048), d = img.data;
  for (let y = 0; y < 2048; y++) for (let q = 0; q < 2048; q++) { const i = (y * 2048 + q) * 4; if (!d[i + 3]) continue; const v = n[(y >> 2) * 512 + (q >> 2)], f = n[((y * 2) & 511) * 512 + ((q * 2) & 511)]; d[i + 3] *= 0.93 * (1 - sstep(0.55, 0.68, v * 0.6 + f * 0.42)); }
  x.putImageData(img, 0, 0); return { a: c, n: flatPacked(0.6) };
}

// ---------------------------------------------------------------- leaks and soot
export function stain() {
  const W = 1024, H = 1024, C = 256, CH = 512, c = canvas(W, H), x = c.getContext('2d'), img = x.createImageData(W, H), d = img.data, rng = new Rng(404);
  STAINS.forEach((name, k) => {
    const ox = (k % 4) * C, oy = Math.floor(k / 4) * CH, n = noiseField(C, CH, 60, rng, 5), f = noiseField(C, CH, 10, rng, 3); const col = new Float32Array(C); const base = noiseField(C, 1, 22, rng, 4), len = noiseField(C, 1, 12, rng, 3); for (let q = 0; q < C; q++) col[q] = base[q];
    const rgb = name.startsWith('rust') ? [96, 48, 20] : name === 'soot' ? [16, 15, 14] : [46, 41, 32];
    for (let y = 0; y < CH; y++) for (let q = 0; q < C; q++) {
      const p = y * C + q, u = q / C, v = y / CH, side = sstep(0, 0.16, u) * sstep(0, 0.16, 1 - u); let a;
      if (name.startsWith('runs') || name.startsWith('rust') || name === 'drip') { const L = 0.25 + 1.0 * len[q]; a = sstep(0.45, 0.68, col[q] + (f[p] - 0.5) * 0.16) * (1 - sstep(L * 0.35, L, v)) * (0.5 + 0.7 * n[p]) + (1 - sstep(0, 0.16, v)) * sstep(0.4, 0.7, n[p]) * 0.7; a *= side * sstep(0, 0.02, v) * 0.75; }
      else if (name === 'soot') { const r = Math.hypot((u - 0.5) * 2.1 / (0.45 + 0.75 * (1 - v)), 0); a = (1 - sstep(0.1, 1.0, r + (n[p] - 0.5) * 0.7)) * sstep(0.02, 0.7, v) * side * 0.95; }
      else { const r = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2) + (n[p] - 0.5) * 0.95; a = (1 - sstep(0.45, 0.80, r)) * 0.42 + (1 - sstep(0.02, 0.07, Math.abs(r - 0.78))) * 0.35; a *= side * sstep(0, 0.08, v) * sstep(0, 0.08, 1 - v); }
      const i = ((oy + y) * W + ox + q) * 4, g = 0.8 + 0.5 * f[p]; d[i] = rgb[0] * g; d[i + 1] = rgb[1] * g; d[i + 2] = rgb[2] * g; d[i + 3] = 255 * clamp01(a);
    }
  });
  x.putImageData(img, 0, 0); return { a: c, n: flatPacked(0.9) };
}

export function stripe() { // cubicle curtain, faded oxblood on cream
  const W = 256, c = canvas(W, W), x = c.getContext('2d'), rng = new Rng(8); x.fillStyle = '#b9ae92'; x.fillRect(0, 0, W, W); x.fillStyle = '#6a2a20'; for (let k = 0; k < 4; k++) x.fillRect(k * 64 + 8, 0, 30, W);
  const n = noiseField(W, W, 40, rng, 5), img = x.getImageData(0, 0, W, W), d = img.data; const hgt = new Float32Array(W * W), rough = new Float32Array(W * W).fill(0.95);
  for (let p = 0; p < W * W; p++) { const k = 0.72 + 0.5 * n[p], wv = ((p % W) % 3 ? 1 : 0.9) * (((p / W) | 0) % 3 ? 1 : 0.92); for (let q = 0; q < 3; q++) d[p * 4 + q] = Math.min(255, d[p * 4 + q] * k * wv); hgt[p] = wv * 2; }
  x.putImageData(img, 0, 0); return { a: c, n: packNormal(hgt, rough, W, W, 1) };
}

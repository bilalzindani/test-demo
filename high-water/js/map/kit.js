// Everything a building is put together from. Local frame of a building: +z is the street, y = 0 the ground floor.
import * as THREE from '../../vendor/three.module.min.js';
import { Builder, V3 } from './builder.js';
import { wall } from './arch.js';

export const P = { lm: false, collide: false };         // small parts: lit by the probe volume, no collision
const X = V3(1, 0, 0), Y = V3(0, 1, 0);

export class MapBuilder extends Builder {
  constructor(lib) { super(lib); this.doors = []; this.panes = []; this.loot = []; this.nodes = []; this.edges = []; this.rooms = []; this.lamps = []; this.cover = []; }
  world(x, y, z) { return V3(x, y, z).applyMatrix4(this.M); }
  yaw() { const e = this.M.elements; return Math.atan2(-e[2], e[0]); }
  lootAt(x, y, z, k = 'house') { const p = this.world(x, y, z); this.loot.push({ p: [p.x, p.y, p.z], k }); }
  // walkable graph used by the bots inside buildings. f: 'out' joins the open ground, 'win' a firing position
  node(x, y, z, f = '') { const p = this.world(x, y, z); this.nodes.push({ p: [p.x, p.y, p.z], f }); return this.nodes.length - 1; }
  edge(a, b, door = -1) { this.edges.push([a, b, door]); }
  chain(...ids) { for (let i = 1; i < ids.length; i++) this.edge(ids[i - 1], ids[i]); }
  room(x0, y0, z0, x1, y1, z1, o = {}) { const c = this.world((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); this.rooms.push({ c: [c.x, c.y, c.z], h: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], ry: this.yaw(), ...o }); }
  // door leaf hung at the left jamb, local z = the wall's outward normal
  door(x, y, z, w, h, style = 'panel', tint = [0.13, 0.2, 0.16], o = {}) { const p = this.world(x, y, z); this.doors.push({ p: [p.x, p.y, p.z], ry: this.yaw(), w, h, style, tint, side: o.side ?? -1, open: o.open ?? 0 }); return this.doors.length - 1; }
  pane(x, y, z, w, h, dirt = 0.4) { const p = this.world(x, y, z); this.panes.push({ p: [p.x, p.y, p.z], ry: this.yaw(), w, h, dirt }); return this.panes.length - 1; }
}

// run fn in the frame of a wall going a -> b on plan: x along it, y up, z out of it
export function onWall(B, a, b, y, fn) { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); B.pushTRS(a[0], y, a[1], Math.atan2(-dz, dx)); const r = fn(L); B.pop(); return r; }

// sash or casement window filling an opening. o: {bars:[nx, ny], frame, sill, lintel, glass, set}
export function windowFit(B, op, T, o = {}) {
  const w = op.s1 - op.s0, h = op.y1 - op.y0, cx = (op.s0 + op.s1) / 2, z = -(o.set ?? 0.09), fm = o.frame || 'white_paint', c = { ...P, color: [...(o.tint || [1, 1, 1]), 0] }, f = 0.055, d = 0.07;
  B.box(fm, op.s0 + f / 2, op.y0 + h / 2, z, f, h, d, c); B.box(fm, op.s1 - f / 2, op.y0 + h / 2, z, f, h, d, c); B.box(fm, cx, op.y1 - f / 2, z, w, f, d, c); B.box(fm, cx, op.y0 + f / 2, z, w, f, d, c);
  const [nx, ny] = o.bars || [1, 2], iw = w - 2 * f, ih = h - 2 * f;
  for (let i = 1; i < nx; i++) B.box(fm, op.s0 + f + iw * i / nx, op.y0 + h / 2, z, 0.028, ih, 0.035, c); for (let j = 1; j < ny; j++) B.box(fm, cx, op.y0 + f + ih * j / ny, z + (ny === 2 ? 0.012 : 0), iw, ny === 2 ? 0.05 : 0.028, 0.045, c);
  if (o.sill !== false) { B.box(o.sill || 'ashlar', cx, op.y0 - 0.045, 0.02, w + 0.16, 0.09, 0.16, P); B.box(fm, cx, op.y0 + 0.012, -T + 0.02, w + 0.08, 0.03, 0.2, c); }
  if (o.lintel !== false) B.box(o.lintel || 'ashlar', cx, op.y1 + 0.11, 0.004, w + 0.24, 0.22, 0.03, P);
  if (o.glass !== false) { const n = ny === 2 ? 2 : 1; for (let j = 0; j < n; j++) B.pane(cx, op.y0 + f + ih * (j + 0.5) / n, z + (n === 2 ? (j ? 0.012 : -0.012) : 0), iw, ih / n, o.dirt ?? 0.35); }
  if (o.boards) for (let k = 0; k < o.boards; k++) { B.pushTRS(cx, op.y0 + h * (k + 0.5) / o.boards, 0.03, 0, 0, (k % 2 ? 1 : -1) * 0.06); B.box('planks', 0, 0, 0, w + 0.3, 0.17, 0.025, { ...P, collide: true }); B.pop(); }
}
export function doorFit(B, op, T, o = {}) {
  const w = op.s1 - op.s0, h = op.y1, cx = (op.s0 + op.s1) / 2, f = 0.06, z = -(o.set ?? (T > 0.2 ? 0.1 : T / 2)), fm = o.frame || 'white_paint', c = { ...P, color: [...(o.frameTint || [1, 1, 1]), 0] };
  B.box(fm, op.s0 + f / 2, h / 2, z, f, h, 0.09, c); B.box(fm, op.s1 - f / 2, h / 2, z, f, h, 0.09, c); B.box(fm, cx, h - f / 2, z, w, f, 0.09, c);
  if (o.lintel) B.box(o.lintel, cx, h + 0.12, 0.004, w + 0.3, 0.24, 0.03, P);
  if (o.leaf === false) return -1;
  return B.door(op.s0 + f, 0.01, z, w - 2 * f, h - f - 0.015, o.style || 'panel', o.tint, { side: o.side, open: o.open });
}
// wall a -> b with its windows and doors. returns the door ids in order
export function walls(B, a, b, y0, y1, ops, o) {
  return onWall(B, a, b, 0, (L) => {
    const top = typeof o.top === 'function' ? o.top(L) : o.top; wall(B, o.mat, V3(0, 0, 0), X, 0, L, y0, y1, ops, { thick: o.T ?? 0.26, reveal: o.reveal || o.back || o.mat, back: o.back, backDensity: o.backDensity ?? 0.8, density: o.density ?? 0.8, color: o.color || [1, 1, 1, 0], uvWorld: false, ...(top ? { top } : {}) });
    return ops.map(op => { if (op.win) { windowFit(B, op, o.T ?? 0.26, { ...o.win, ...op.win }); return -1; } if (op.door) return doorFit(B, op, o.T ?? 0.26, op.door); return -1; });
  });
}
export const floorPoly = (B, mat, x0, z0, x1, z1, y, holes = [], o = {}) => B.polygon(mat, { o: V3(0, y, 0), u: X, v: V3(0, 0, -1) }, [[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]], holes.map(h => [[h[0], -h[3]], [h[2], -h[3]], [h[2], -h[1]], [h[0], -h[1]]]), { density: 0.8, ...o });
export const ceilPoly = (B, mat, x0, z0, x1, z1, y, holes = [], o = {}) => B.polygon(mat, { o: V3(0, y, 0), u: X, v: V3(0, 0, 1) }, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], holes.map(h => [[h[0], h[1]], [h[2], h[1]], [h[2], h[3]], [h[0], h[3]]]), { density: 0.6, ...o });
export function holeEdge(B, mat, h, y0, y1) { const H = V3(0, y1 - y0, 0); const p = [[h[0], h[1]], [h[0], h[3]], [h[2], h[3]], [h[2], h[1]], [h[0], h[1]]].map(q => V3(q[0], y0, q[1])); B.strip(mat, p, H, { flat: true, density: 0.5, collide: false }); }

// flight of steps. p = foot (centre), dir = unit [x, z]; smooth ramp to walk on, real treads to look at
export function flight(B, mat, p, dir, width, rise, run, n, o = {}) {
  B.pushTRS(p[0], p[1], p[2], Math.atan2(-dir[1], dir[0])); const L = run, st = rise / n, r = L / n;
  for (let k = 0; k < n; k++) B.boxMM(mat, k * r - (o.nose ?? 0.02), o.open ? (k + 1) * st - 0.05 : Math.max(0, k * st - 0.35), -width / 2, (k + 1) * r, (k + 1) * st, width / 2, { density: 0.8, collide: false, skip: o.open ? '' : 'ny', lm: o.lm ?? true });
  B.colSurf = o.surf || mat; B.colQuad(V3(-0.12, 0, width / 2), V3(L - r * 0.5, rise, width / 2), V3(L - r * 0.5, rise, -width / 2), V3(-0.12, 0, -width / 2)); B.colQuad(V3(L - r * 0.5, rise, width / 2), V3(L + 0.05, rise, width / 2), V3(L + 0.05, rise, -width / 2), V3(L - r * 0.5, rise, -width / 2));
  if (!o.open) { for (const s of [-1, 1]) { const a = V3(0, 0, s * width / 2), b = V3(L, rise, s * width / 2), c = V3(L, 0, s * width / 2); if (s > 0) B.colTri(a, c, b); else B.colTri(a, b, c); } B.colQuad(V3(L, 0, width / 2), V3(L, 0, -width / 2), V3(L, rise, -width / 2), V3(L, rise, width / 2)); }
  B.colSurf = null; B.pop();
}
export function rail(B, pts, h = 0.9, mat = 'white_paint', o = {}) { // balustrade through world-local points [x,y,z]
  const c = { ...P, color: [...(o.tint || [1, 1, 1]), 0] };
  for (let i = 1; i < pts.length; i++) { const a = V3(...pts[i - 1]), b = V3(...pts[i]), L = a.distanceTo(b), n = Math.max(1, Math.round(L / (o.gap ?? 0.16))); B.tube(o.hand || mat, [a.clone().add(V3(0, h, 0)), b.clone().add(V3(0, h, 0))], o.r ?? 0.03, 6, c); if (o.mid) B.tube(mat, [a.clone().add(V3(0, h * 0.52, 0)), b.clone().add(V3(0, h * 0.52, 0))], (o.r ?? 0.03) * 0.8, 5, c);
    for (let k = 0; k <= n; k++) { const p = a.clone().lerp(b, k / n); B.box(mat, p.x, p.y + h / 2, p.z, o.post ?? 0.026, h, o.post ?? 0.026, c); }
    if (o.collide !== false) { B.colSurf = 'iron'; B.colQuad(a, b, b.clone().add(V3(0, h, 0)), a.clone().add(V3(0, h, 0))); B.colQuad(b, a, a.clone().add(V3(0, h, 0)), b.clone().add(V3(0, h, 0))); B.colSurf = null; } }
}
// pitched roof, ridge along x. e = eaves height, hx/hz half sizes to the wall face, k = rise per metre
export function gable(B, mat, hx, hz, e, k, o = {}) {
  const ov = o.over ?? 0.28, ox = o.overX ?? 0.12, R = e + hz * k, t = o.t ?? 0.12, zz = hz + ov, ye = e - ov * k;
  for (const s of [1, -1]) { const U = V3(2 * (hx + ox) * s, 0, 0), o0 = V3(-(hx + ox) * s, ye + t, zz * s), Vv = V3(0, (R + t) - (ye + t), -zz * s); B.quad(mat, o0, U, Vv, { density: o.density ?? 0.5, uvWorld: false, color: o.color || [1, 1, 1, 0] });
    B.quad(o.under || 'planks', V3((hx + ox) * s, ye, zz * s), V3(-2 * (hx + ox) * s, 0, 0), V3(0, R - ye, -zz * s), { density: 0.25, uvWorld: false, collide: o.open ?? false });
    B.quad(o.fascia || 'white_paint', V3(-(hx + ox) * s, ye - 0.03, zz * s + 0.004 * s), U, V3(0, t + 0.03, 0), { ...P, color: [...(o.trim || [1, 1, 1]), 0] });
    if (o.gutter !== false) B.tube('black_paint', [V3(-(hx + ox), ye + 0.04, (zz + 0.06) * s), V3(hx + ox, ye + 0.04, (zz + 0.06) * s)], 0.055, 6, P); }
  for (const s of [1, -1]) for (const q of [1, -1]) { const a = V3(s * (hx + ox), ye - 0.03, q * zz), d = V3(0, R - ye, -q * zz), H = V3(0, t + 0.05, 0); if (s * q > 0) B.quad(o.fascia || 'white_paint', a, d, H, { ...P, color: [...(o.trim || [1, 1, 1]), 0] }); else B.quad(o.fascia || 'white_paint', a.clone().add(d), d.clone().negate(), H, { ...P, color: [...(o.trim || [1, 1, 1]), 0] }); }
  B.tube(o.ridge || 'brick_old', [V3(-(hx + ox), R + t + 0.01, 0), V3(hx + ox, R + t + 0.01, 0)], 0.1, 6, { ...P, color: [0.8, 0.6, 0.5, 0] }); return R + t;
}
export function chimney(B, x, z, y0, y1, w = 0.95, d = 0.5, pots = 2, mat = 'facade') { B.boxMM(mat, x - w / 2, y0, z - d / 2, x + w / 2, y1, z + d / 2, { skip: 'ny', density: 0.5, collide: true }); B.boxMM(mat, x - w / 2 - 0.05, y1 - 0.22, z - d / 2 - 0.05, x + w / 2 + 0.05, y1 - 0.08, z + d / 2 + 0.05, P); for (let i = 0; i < pots; i++) B.cylinder('brick_old', x - w / 2 + w * (i + 0.5) / pots, y1, z, 0.115, 0.42, 10, { ...P, caps: true, color: [0.95, 0.55, 0.4, 0] }); }
export function pipeDown(B, x, z, y0, y1) { B.tube('black_paint', [V3(x, y1, z), V3(x, y0 + 0.12, z), V3(x, y0 + 0.02, z + 0.12)], 0.042, 6, P); }

const BLOCK = (B, m, x0, y0, z0, x1, y1, z1, o) => B.boxMM(m, x0, y0, z0, x1, y1, z1, o);
export function lampAt(B, x, y, z, on = 0) { B.model('lamp_pendant', { x, y: y - 1.36 * 0.55, z, s: 0.55, collide: false }); if (on) { const p = B.world(x, y - 0.72, z); B.lamps.push({ p: [p.x, p.y, p.z], on }); } }

// ------------------------------------------------------------------ the island house: two up, two down, stairs against the left wall
export const SH = 2.75;                                   // storey height
const WALLP = [[0.80, 0.74, 0.58], [0.62, 0.74, 0.66], [0.80, 0.60, 0.50], [0.60, 0.68, 0.78], [0.86, 0.80, 0.70], [0.72, 0.68, 0.46], [0.74, 0.56, 0.58]];
const DOORC = [[0.06, 0.13, 0.10], [0.20, 0.03, 0.025], [0.04, 0.07, 0.14], [0.30, 0.24, 0.10], [0.05, 0.05, 0.055], [0.13, 0.20, 0.22]];
export function house(B, rng, o = {}) {
  const W = o.W ?? 5.6, D = o.D ?? 8.4, T = 0.26, ex = o.ex ?? 0, st = o.storeys ?? 2, m = o.mat || 'facade', wc = o.wall || [1, 1, 1], xl = -W / 2 + (o.partyL ? 0.12 : T), xr = W / 2 - (o.partyR ? 0.12 : T), zf = D / 2 - T, zb = -D / 2 + T, H = st * SH, k = o.pitch ?? 0.78;
  const col = [...wc, 0], pap = () => { const c = rng.pick(WALLP), g = rng.f(0.85, 1.1); return [c[0] * g, c[1] * g, c[2] * g, rng.f(0, 0.3)]; }, papG = pap(), papB = pap(), papU = pap(), trim = o.trim || rng.pick([[1, 1, 1], [0.95, 0.92, 0.8], [0.55, 0.66, 0.6]]), dc = o.doorc || rng.pick(DOORC);
  const win = { bars: o.bars || [1, 2], tint: trim, sill: o.sill || 'ashlar', lintel: o.lintel || 'ashlar' }, pm = 'paint', shop = o.shop;
  // ---- outside walls (a -> b keeps the outside on the +z side of the wall frame)
  const fx = W / 2, dx = xr - 1.15, dw = 0.95; // front door at the right
  const A = [-W / 2, D / 2], Bc = [W / 2, D / 2], Cc = [W / 2, -D / 2], Dd = [-W / 2, -D / 2];
  const front = shop ? [{ s0: 0.45, s1: W - 2.0, y0: 0.62, y1: 2.35, win: { bars: [o.shopBars ?? 4, 1], frame: 'white_paint', tint: o.shopTint || [0.12, 0.2, 0.16], sill: 'wood_raw', lintel: false } }] : [{ s0: 0.95, s1: 0.95 + (o.bigWin ?? 1.55), y0: 0.82, y1: 2.2, win: { bars: [o.bars ? o.bars[0] * 2 : 2, win.bars[1]] } }];
  front.push({ s0: W / 2 + dx - dw / 2, s1: W / 2 + dx + dw / 2, y0: 0, y1: 2.1, door: { tint: dc, frameTint: trim, lintel: win.lintel, style: shop ? 'glazed' : 'panel', open: rng.chance(0.3) ? rng.f(0.5, 1.5) : 0 } });
  if (st > 1) { front.push({ s0: 0.95, s1: 1.95, y0: SH + 0.75, y1: SH + 2.1, win: {} }, { s0: W - 1.95, s1: W - 0.95, y0: SH + 0.75, y1: SH + 2.1, win: { boards: rng.chance(0.12) ? 4 : 0 } }); }
  const back = [{ s0: 0.8, s1: 1.75, y0: 0, y1: 2.05, door: { tint: dc, frameTint: trim, open: rng.chance(0.35) ? rng.f(0.6, 1.6) : 0 } }, { s0: 2.45, s1: 3.6, y0: 0.95, y1: 2.05, win: { bars: [2, 2] } }]; if (st > 1) back.push({ s0: W - 2.5, s1: W - 1.4, y0: SH + 0.75, y1: SH + 2.0, win: { boards: rng.chance(0.15) ? 3 : 0 } });
  const w0 = { mat: m, color: col, T, win, density: 0.8 }; const y0 = -(o.plinth ?? 0.5);
  const split = (a, b, ops, side) => { // two storeys, own wallpaper on the inside
    const d1 = walls(B, a, b, y0, SH - 0.25, ops.filter(p => p.y0 < SH - 0.3), { ...w0, back: null, reveal: pm }); const d2 = st > 1 ? walls(B, a, b, SH - 0.25, H, ops.filter(p => p.y0 >= SH - 0.3), { ...w0, back: null, reveal: pm }) : []; return d1.concat(d2); };
  // notch openings start at y = 0, so the plinth is its own strip
  const plinth = (a, b) => onWall(B, a, b, 0, (L) => B.boxMM(o.plinthMat || 'concrete_lt', -0.02, y0, -0.3, L + 0.02, -0.001, 0.045, { density: 0.4, skip: 'ny' }));
  for (const [a, b] of [[A, Bc], [Bc, Cc], [Cc, Dd], [Dd, A]]) if (!((o.partyR && a === Bc) || (o.partyL && a === Dd))) plinth(a, b);
  const wl = (a, b, ops, oo = {}) => walls(B, a, b, 0, H, ops, { ...w0, ...oo });
  const ids = wl(A, Bc, front), fd = ids[1]; const ib = wl(Cc, Dd, back), bd = ib[0]; const tri = (L) => [[L, H], [L / 2, H + L / 2 * k], [0, H]];
  const sideW = o.sideWin && st > 1 ? [{ s0: D / 2 - 0.5, s1: D / 2 + 0.4, y0: SH + 0.75, y1: SH + 1.95, win: {} }] : [];
  wl(Bc, Cc, o.partyR ? [] : sideW, { top: tri, density: o.partyR ? 0.25 : 0.7, T: o.partyR ? 0.12 : T }); wl(Dd, A, [], { top: tri, density: o.partyL ? 0.25 : 0.7, T: o.partyL ? 0.12 : T });
  gable(B, o.roof || 'slate', W / 2, D / 2, H, k, { overX: o.partyL || o.partyR ? 0.02 : 0.16, color: o.roofTint || [1, 1, 1, 0], trim }); if (o.chimney !== false) chimney(B, W / 2 - 0.36, 0.2, H + D / 2 * k * 0.55, H + D / 2 * k + 1.15, 0.62, 1.0, 2, m === 'render' ? 'facade' : m); pipeDown(B, -W / 2 + 0.2, D / 2 + 0.06, -0.3, H - 0.1);
  // ---- inside faces, room by room, so each room has its own paper
  const zp = -0.25, zu = -1.45, sw = 0.86, sx = xl + sw; // kitchen partition, upstairs partition, stair width
  const inner = (x0, z0, x1, z1, ya, yb, c, sides, mat = pm) => { // rectangle of wall faces looking inwards. sides: {n,e,s,w: [openings]} openings in room coords along x or z
    const f = (a, b, ops) => onWall(B, a, b, 0, (L) => wall(B, mat, V3(0, 0, 0), X, 0, L, ya, yb, ops, { color: c, density: 1.0, uvWorld: false, collide: true, sill: 'floor' }));
    if (sides.s) f([x1, z1], [x0, z1], sides.s.map(p => ({ ...p, s0: x1 - p.b, s1: x1 - p.a }))); if (sides.n) f([x0, z0], [x1, z0], sides.n.map(p => ({ ...p, s0: p.a - x0, s1: p.b - x0 }))); if (sides.w) f([x0, z1], [x0, z0], sides.w.map(p => ({ ...p, s0: z1 - p.b, s1: z1 - p.a }))); if (sides.e) f([x1, z0], [x1, z1], sides.e.map(p => ({ ...p, s0: p.a - z0, s1: p.b - z0 }))); };
  const L = (ops, hi) => ops.filter(p => (p.y0 >= SH - 0.3) === hi).map(p => ({ a: p.s0 - W / 2, b: p.s1 - W / 2, y0: p.y0, y1: p.y1 })), Bk = (ops, hi) => ops.filter(p => (p.y0 >= SH - 0.3) === hi).map(p => ({ a: W / 2 - p.s1, b: W / 2 - p.s0, y0: p.y0, y1: p.y1 }));
  const C1 = SH - 0.25, dk = { a: xr - 1.35, b: xr - 0.5, y0: 0, y1: 2.02 }; const pt = 0.1;
  const st0 = 2.75, run = 3.15, sTop = st0 - run, HO = 2.42; // stairs: foot at z = st0, top at sTop
  inner(xl, zp + pt, xr, zf, 0, C1, papG, { s: L(front, false), e: [], w: [], n: [dk, { a: xl, b: sx + 0.02, y0: 0, y1: C1 - 0.001 }] }); // front room
  inner(xl, zb, xr, zp, 0, C1, o.shop ? papG : [0.86, 0.84, 0.76, 0.35], { n: Bk(back, false), e: [], w: [], s: [dk, { a: xl, b: sx + 0.02, y0: 0, y1: C1 - 0.001 }] }, 'plaster');
  onWall(B, [xl, zp + pt / 2], [xr, zp + pt / 2], 0, () => 0);
  { const s0 = dk.a, s1 = dk.b; for (const [q, w] of [[s0, 0.04], [s1, 0.04]]) B.boxMM('white_paint', q - 0.03, 0, zp - 0.015, q + 0.03, 2.02, zp + pt + 0.015, P); B.boxMM('white_paint', s0 - 0.03, 2.0, zp - 0.015, s1 + 0.03, 2.07, zp + pt + 0.015, P); }
  floorPoly(B, o.floor || 'floor', xl, zb, xr, zf, 0, [], { color: [0.75, 0.75, 0.78, 0] });
  const hole = [xl, sTop - 0.02, sx, HO]; const c1 = st > 1 ? [hole] : [];
  ceilPoly(B, 'plaster', xl, zb, xr, zf, C1, c1); if (st > 1) { floorPoly(B, 'floor', xl, zb, xr, zf, SH, c1, { color: [0.7, 0.68, 0.7, 0] }); holeEdge(B, 'white_paint', hole, C1, SH); ceilPoly(B, 'plaster', xl, zb, xr, zf, H - 0.12, []); }
  B.colSurf = null;
  // ---- stairs
  let nS0 = -1, nS1 = -1;
  if (st > 1) {
    flight(B, 'planks', [xl + sw / 2, 0, st0], [0, -1], sw, SH, run, 13, { surf: 'floor' });
    B.pushTRS(sx, 0, 0); { const pts = [[-st0, 0], [-sTop, 0], [-sTop, SH - 0.28], [-st0 + 0.05, 0.02]]; // boarded side under the stairs, facing the room
      B.polygon('siding_in', { o: V3(0, 0, 0), u: V3(0, 0, -1), v: Y }, pts, [], { density: 0.8, collide: true }); } B.pop();
    { const n = 12; const c = { ...P, color: [...trim, 0] }; for (let i = 0; i < 8; i++) { const t = i / 13; B.box('white_paint', sx - 0.02, SH * (i + 1) / 13 + 0.43, st0 - run * (i + 0.5) / 13, 0.03, 0.86, 0.03, c); } B.tube('wood_raw', [V3(sx - 0.02, 0.98, st0 - 0.06), V3(sx - 0.02, SH * 8 / 13 + 0.92, st0 - run * 7.8 / 13)], 0.03, 6, P); B.box('white_paint', sx - 0.02, 0.52, st0 + 0.02, 0.09, 1.04, 0.09, c); }
    rail(B, [[sx, SH, HO], [sx, SH, sTop + 0.02]], 0.9, 'white_paint', { tint: trim, hand: 'wood_raw' }); rail(B, [[xl, SH, HO], [sx, SH, HO]], 0.9, 'white_paint', { tint: trim, hand: 'wood_raw' });
    const du = { a: xl + 0.95, b: xl + 1.8, y0: SH, y1: SH + 2.02 }, F = (ops) => ops.map(p => ({ ...p }));
    const upper = (x0, z0, x1, z1, c, sides) => { B.pushTRS(0, SH, 0); const sh = (a) => a && a.map(p => ({ ...p, y0: p.y0 - SH, y1: p.y1 - SH })); inner(x0, z0, x1, z1, 0, H - SH - 0.12, c, { n: sh(sides.n), s: sh(sides.s), e: sh(sides.e), w: sh(sides.w) }); B.pop(); };
    upper(xl, zu + pt, xr, zf, papU, { s: L(front, true), n: [du], e: sideW.length && !o.partyR ? sideW.map(p => ({ a: D / 2 - p.s1, b: D / 2 - p.s0, y0: p.y0, y1: p.y1 })) : [], w: [] }); upper(xl, zb, xr, zu, papB, { n: Bk(back, true), s: [du], e: [], w: [] });
    for (const q of [du.a, du.b]) B.boxMM('white_paint', q - 0.03, SH, zu - 0.015, q + 0.03, SH + 2.02, zu + pt + 0.015, P); B.boxMM('white_paint', du.a - 0.03, SH + 2, zu - 0.015, du.b + 0.03, SH + 2.07, zu + pt + 0.015, P);
  }
  // ---- chimney breasts and hearths
  const cz = 1.7; if (o.chimney !== false && !shop) { for (const [y, c] of st > 1 ? [[0, papG], [SH, papU]] : [[0, papG]]) { const hh = (y ? H - SH - 0.12 : C1); B.boxMM(pm, xr - 0.34, y, cz - 0.68, xr, y + hh, cz + 0.68, { color: c, skip: 'px,py,ny', density: 0.8 }); B.boxMM('black_paint', xr - 0.345, y + 0.02, cz - 0.3, xr - 0.33, y + 0.72, cz + 0.3, P); B.boxMM('ashlar', xr - 0.4, y, cz - 0.56, xr - 0.34, y + 0.95, cz - 0.32, P); B.boxMM('ashlar', xr - 0.4, y, cz + 0.32, xr - 0.34, y + 0.95, cz + 0.56, P); B.boxMM('ashlar', xr - 0.46, y + 0.95, cz - 0.64, xr - 0.34, y + 1.03, cz + 0.64, P); B.boxMM('tile_quarry', xr - 0.8, y + 0.001, cz - 0.5, xr - 0.34, y + 0.03, cz + 0.5, { ...P }); } }
  // ---- rooms, routes, furniture
  B.room(xl, 0, zb, xr, H, zf, { kind: 'house' }); const g = o.ground ?? 0.15; // step down to the outside
  B.boxMM('ashlar', dx - 0.65, -g - 0.3, D / 2, dx + 0.65, -0.02, D / 2 + 0.38, { density: 0.6, skip: 'ny' }); const bx = W / 2 - 1.275; B.boxMM('concrete_lt', bx - 0.6, -g - 0.3, -D / 2 - 0.36, bx + 0.6, -0.02, -D / 2, { density: 0.5, skip: 'ny' });
  const nO = B.node(dx, -g, D / 2 + 1.1, 'out'), nF = B.node(dx, 0, zf - 0.7), nR = B.node(-0.35, 0, 1.4), nW = B.node(-W / 2 + 1.75, 0, zf - 0.55, 'win'), nK = B.node((dk.a + dk.b) / 2, 0, zp + 0.7), nK2 = B.node((dk.a + dk.b) / 2, 0, zp - 0.7), nKb = B.node(bx, 0, zb + 0.75), nB = B.node(bx, -g, -D / 2 - 1.1, 'out');
  B.edge(nO, nF, fd); B.chain(nF, nR, nW); B.edge(nF, nK); B.edge(nR, nK); B.chain(nK, nK2, nKb); B.edge(nKb, nB, bd);
  if (st > 1) { nS0 = B.node(xl + sw / 2, 0, st0 + 0.45); nS1 = B.node(xl + sw / 2, SH, sTop - 0.45); const u1 = B.node(xl + 1.375, SH, zu + 0.75), u2 = B.node(xl + 1.375, SH, zu - 0.6), u3 = B.node(0.6, SH, 1.2), u4 = B.node(-W / 2 + 1.45, SH, zf - 0.5, 'win'), u5 = B.node(W / 2 - 1.45, SH, zf - 0.5, 'win'), u6 = B.node(-W / 2 + 1.95, SH, zb + 0.6, 'win'); B.chain(nR, nS0, nS1, u1, u2, u6); B.chain(u1, u3, u5); B.edge(u3, u4); }
  furnish(B, rng, { xl, xr, zf, zb, zp, zu, sx, st, H, C1, shop, o, dx, bx });
  return { fd, bd };
}

function furnish(B, rng, h) {
  const { xl, xr, zf, zb, zp, zu, sx, st, shop } = h, put = (id, x, y, z, ry = 0, o = {}) => B.model(id, { x, y, z, ry, ...o }), loot = (x, y, z) => B.lootAt(x, y, z);
  const Hh = Math.PI / 2;
  if (!shop) {
    const v = rng.i(0, 2);
    if (v === 0) { put('sofa', -0.1, 0, zp + 0.62, 0, { s: 0.86 }); put('table_s', 0.2, 0, 1.75, rng.f(-0.2, 0.2), { s: 0.8 }); loot(0.1, 0.66, 1.75); put('tv', xl + 1.2, 0.0, zf - 0.42, Math.PI + 0.2, { s: 1 }); }
    if (v === 1) { put('settee', -0.15, 0, zp + 0.58, 0, { s: 0.72 }); put('rocker', 0.9, -0.09, 2.6, -2.3); loot(-0.2, 0.02, 1.9); put('gclock', xl + 1.25, 0.12, zp + 0.33, 0, { s: 0.9 }); }
    if (v === 2) { put('table_d', -0.3, 0, 1.75, 0.03, { s: 0.72 }); put('chair_d', -0.55, 0, 2.62, Math.PI + 0.2); put('chair_d', 0.15, 0, 0.95, 0.3); loot(-0.25, 0.66, 1.7); put('bookcase', -0.15, 0, zp + 0.42, 0, { s: 0.85 }); }
    if (rng.chance(0.5)) put('clock', xr - 0.37, 1.45, 1.7, -Hh, { collide: false, s: 0.9 });
    if (rng.chance(0.4)) put('bust', xr - 0.42, 1.06, 1.35, -Hh, { collide: false, s: 0.6 });
    loot(xl + 1.6, 0.02, 2.7);
  } else { put('table_w', -0.55, 0, 1.55, 0, { s: [1, 1.04, 0.62] }); loot(-0.9, 1.02, 1.55); loot(0.1, 1.02, 1.5); put('racking', -0.2, 0.05, zp + 0.52, 0, { s: 0.88 }); loot(-0.2, 0.02, 0.95); put('box', 0.8, 0, 2.9, 0.4); }
  // kitchen
  put('stove', xl + 0.42 + 0.9, 0.02, zb + 0.36, 0, { s: 1 }); put('dresser', xr - 0.3, 0.34 * 0.7, zb + 1.9, -Hh, { s: [0.62, 0.7, 0.62] }); put('table_s', xl + 0.75, 0, zb + 1.75, Hh, { s: 0.92 }); put('chair_d', xl + 1.5, 0, zb + 1.85, -Hh + 0.3); loot(xl + 0.72, 0.75, zb + 1.7); loot(xl + 2.4, 0.02, zb + 1.2);
  if (st > 1) {
    const S = SH; put('bed', 1.0, S, zf - 1.35, Math.PI, { s: 0.9 }); put('cabinet', xr - 0.3, S, -0.75, -Hh, { s: 0.9 }); loot(sx + 0.75, S + 0.02, 2.7); loot(0.7, S + 0.02, -0.4);
    put(rng.chance(0.5) ? 'daybed' : 'bed', xr - 0.95, S, zb + 0.75, Hh, { s: 0.82 }); put('suitcase', xl + 0.6, S, zb + 0.5, 0.5, { collide: false }); loot(xl + 1.2, S + 0.02, zb + 1.2);
  }
}

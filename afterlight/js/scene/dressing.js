// Set dressing for the hall: the squat, trash, graffiti, water, fire, and the
// metadata the runtime needs (start points, sound sources, emitters).
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from './builder.js';
import { HALL, POOL, poolFloorY, COLON_Z, BAY, BAYS, GALLERY, NROOMS, VEST, SITE } from './layout.js';
import { grafUV, signUV } from './atlas.js';
import * as PR from './props.js';
import { rubblePile } from './hall.js';

const P = { lm: false, collide: false };
const inPool = (x, z, m = 0) => x > POOL.x0 - m && x < POOL.x1 + m && z > POOL.z0 - m && z < POOL.z1 + m;
const nearColumn = (x, z) => { for (let k = 1; k < BAYS; k++) { const cx = HALL.x0 + BAY * k; if (Math.abs(x - cx) < 0.7 && Math.abs(z - COLON_Z) < 0.7) return true; } return false; };
const floorAt = (x, z) => inPool(x, z) ? poolFloorY(x) : 0;

// irregular water puddle with soft edges (two rings)
export function puddle(B, rng, x, y, z, r, rz = r) {
  const n = 20, pos = [], nrm = [], idx = [], uv = [];
  const radius = [...Array(n)].map(() => rng.f(0.75, 1.15));
  for (let i = 0; i < n; i++) { radius[i] = (radius[i] + radius[(i + 1) % n] + radius[(i + n - 1) % n]) / 3; }
  pos.push(x, y, z); nrm.push(0, 1, 0); uv.push(0, 0);
  const cols = [1];
  for (const [k, a] of [[0.72, 1], [1.0, 0]]) for (let i = 0; i < n; i++) {
    const t = i / n * Math.PI * 2;
    pos.push(x + Math.cos(t) * r * radius[i] * k, y, z + Math.sin(t) * rz * radius[i] * k); nrm.push(0, 1, 0); uv.push(0, 0); cols.push(a);
  }
  for (let i = 0; i < n; i++) { const a = 1 + i, b = 1 + (i + 1) % n; idx.push(0, b, a); const c = 1 + n + i, d = 1 + n + (i + 1) % n; idx.push(a, b, d, a, d, c); }
  B.water.push({ x, y, z, r: Math.max(r, rz) * 0.9 });
  B.mesh('water', pos, nrm, uv, idx, { lm: false, collide: false, color: (p, i) => [1, 1, 1, cols[i]] });
}

function graffiti(B, name, o, U, V) { B.decal('graffiti', null, o, U, V, grafUV(name), { probe: true, offset: 0.006 }); }

// wall helpers: decal on a plane facing direction n (one of the axes)
function onWall(B, name, axis, x, y, z, w, h) {
  // axis: '-z' (north wall facing south), '+z', '-x', '+x'
  if (axis === '-z') graffiti(B, name, V3(x + w / 2, y, z), V3(-w, 0, 0), V3(0, h, 0));
  if (axis === '+z') graffiti(B, name, V3(x - w / 2, y, z), V3(w, 0, 0), V3(0, h, 0));
  if (axis === '+x') graffiti(B, name, V3(x, y, z + w / 2), V3(0, 0, -w), V3(0, h, 0));
  if (axis === '-x') graffiti(B, name, V3(x, y, z - w / 2), V3(0, 0, w), V3(0, h, 0));
}

function tent(B, rng, x, y, z, ry) {
  // two-pole dome tent: rounded square, panels sagging between the crossed poles,
  // faded olive nylon with a darker door panel facing +x
  const a = 1.08, b = 1.05, H = 1.22, n = 16;
  const hgt = (u, v) => {
    const r = Math.max(Math.abs(u), Math.abs(v)), th = Math.atan2(v, u);
    const base = H * Math.pow(Math.max(0, 1 - u * u), 0.55) * Math.pow(Math.max(0, 1 - v * v), 0.55);
    return base * (1 - 0.09 * Math.abs(Math.cos(2 * th)) * r) * (1 + 0.015 * Math.sin(u * 9 + v * 4));
  };
  B.pushTRS(x, y, z, ry);
  const pos = [], nrm = [], uv = [], idx = [], col = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const u = -1 + 2 * i / n, v = -1 + 2 * j / n;
    pos.push(u * a, hgt(u, v) + 0.01, v * b); uv.push(u * a, v * b);
    const e = 1e-3, hx = (hgt(u + e, v) - hgt(u - e, v)) / (2 * e * a), hz = (hgt(u, v + e) - hgt(u, v - e)) / (2 * e * b);
    const L = Math.hypot(hx, 1, hz); nrm.push(-hx / L, 1 / L, -hz / L);
    const door = u > 0.35 && Math.abs(v) < 0.42 + (1 - u) * 0.1;
    const dirt = 0.75 + 0.25 * Math.min(1, hgt(u, v) / 0.5);
    const k = (door ? 0.55 : 1) * dirt;
    col.push([k, k, k, 0]);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p0 = j * (n + 1) + i; idx.push(p0, p0 + n + 1, p0 + 1, p0 + 1, p0 + n + 1, p0 + n + 2); }
  B.mesh('nylon', pos, nrm, uv, idx, { lm: false, collide: false, color: (p, i) => col[i] });
  // poles over the diagonals, guy lines out to pegs
  for (const sgn of [1, -1]) {
    const pts = []; for (let i = 0; i <= 14; i++) { const t = -1 + 2 * i / 14; pts.push(V3(t * a, hgt(t * 0.999, sgn * t * 0.999) + 0.03, sgn * t * b)); }
    B.tube('black_paint', pts, 0.008, 4, { collide: false });
  }
  for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    B.tube('fabric', [V3(cx * a * 0.62, H * 0.55, cz * b * 0.62), V3(cx * (a + 0.7), 0.01, cz * (b + 0.7))], 0.003, 3, { collide: false });
    B.box('steel', cx * (a + 0.7), 0.04, cz * (b + 0.7), 0.012, 0.08, 0.012, P);
  }
  B.colBox(0, 0.55, 0, 2.1, 1.1, 2.0);
  B.pop();
}

export function dressHall(B, rng) {
  B.floorY = 0;
  // ---------------------------------------------------------- squat camp (north aisle, near VESTIAIRES)
  const cx = 2.4, cz = 9.6;
  PR.pallet(B, rng, cx, 0, cz, 0.05); PR.pallet(B, rng, cx, 0, cz - 0.8, 0.02);
  PR.mattress(B, rng, cx, 0.145, cz - 0.4, Math.PI / 2 + 0.06, 1.3, 1.95, 0.18);
  PR.drape(B, rng, cx + 0.1, 0.34, cz - 0.3, Math.PI / 2 + 0.2, 1.5, 1.7, 'fabric_red', (x, z) => 0.06 * Math.cos(x * 2.5) * Math.cos(z * 2), 14, 0.035);
  PR.drape(B, rng, cx - 0.65, 0.36, cz - 0.4, 0.1, 0.5, 0.35, 'fabric', (x, z) => 0.06 * (1 - (x * x) * 8), 6, 0.01);
  PR.drape(B, rng, cx - 1.2, 0.01, cz - 0.6, 0.3, 2.6, 2.0, 'fabric_blue', () => 0, 10, 0.008);
  const tz = cz - 1.6;
  PR.crate(B, rng, cx + 1.5, 0, tz + 0.4, 0.3, 0.5); PR.crate(B, rng, cx + 1.5, 0.4, tz + 0.4, 0.5, 0.45, false);
  PR.candle(B, rng, cx + 1.4, 0.76, tz + 0.35); PR.candle(B, rng, cx + 1.6, 0.76, tz + 0.5); PR.bottle(B, rng, cx + 1.45, 0.76, tz + 0.55);
  PR.boombox(B, rng, cx - 1.5, 0, cz + 0.7, 0.3);
  PR.stove(B, rng, cx + 2.1, 0, tz + 1.1);
  PR.shoppingCart(B, rng, cx + 2.8, 0, cz - 0.2, 0.9);
  PR.trashBag(B, rng, cx + 2.6, 0, cz + 1.0, 0.33); PR.trashBag(B, rng, cx + 3.2, 0, cz + 0.8, 0.28);
  PR.chair(B, rng, cx + 0.5, 0, tz - 0.3, 2.6);
  PR.cardboard(B, rng, cx - 2.2, 0, cz - 1.5, 0.4, 0.8, 1.1, true); PR.cardboard(B, rng, cx + 3.6, 0, tz, 0.2, 0.6, 0.8, false);
  PR.bucket(B, rng, cx - 1.9, 0, tz + 0.3);
  for (let i = 0; i < 8; i++) PR.bottle(B, rng, cx + rng.f(-2.5, 3.5), 0, cz + rng.f(-2.2, 1.2), rng.chance(0.6));
  for (let i = 0; i < 10; i++) PR.can(B, rng, cx + rng.f(-2.5, 3.5), 0, cz + rng.f(-2.2, 1.2));
  // clothes line from the column to a wall hook
  const col = V3(HALL.x0 + BAY * 7, 2.0, COLON_Z + 0.4), hook = V3(HALL.x0 + BAY * 7 + 1.2, 2.1, HALL.z1 - 0.05);
  const line = []; for (let i = 0; i <= 10; i++) { const t = i / 10; line.push(col.clone().lerp(hook, t).add(V3(0, -0.25 * 4 * t * (1 - t), 0))); }
  B.tube('black_paint', line, 0.005, 3);
  for (const [t, m, w, h] of [[0.25, 'fabric_red', 0.5, 0.7], [0.5, 'fabric_blue', 0.6, 0.55], [0.75, 'enamel_white', 0.4, 0.5]]) {
    const p = col.clone().lerp(hook, t).add(V3(0, -0.25 * 4 * t * (1 - t), 0));
    const d = hook.clone().sub(col).normalize();
    B.pushTRS(p.x, p.y, p.z, Math.atan2(-d.z, d.x)); const g = new THREE.PlaneGeometry(w, h, 6, 4); g.translate(0, -h / 2, 0);
    const pp = g.attributes.position; for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getX(i) * 9) * 0.02 + (pp.getY(i) * pp.getY(i)) * 0.05);
    g.computeVertexNormals(); B.geo(m, g, { lm: false, collide: false, uvScale: 1, color: [1, 1, 1, 0.5] }); B.pop();
  }
  // fire barrel between the columns
  const fire = V3(-2.6, 0, 8.6);
  PR.barrel(B, rng, fire.x, 0, fire.z, 0.4, { open: true });
  for (let i = 0; i < 6; i++) PR.crate(B, rng, fire.x + rng.f(-1.5, 1.5), 0, fire.z + rng.f(1.0, 2.0), rng.f(0, 3), rng.f(0.3, 0.45), false);
  PR.chair(B, rng, fire.x - 1.1, 0, fire.z - 0.3, -1.2);
  B.lights.push({ type: 'fire', pos: [fire.x, 0.95, fire.z] });
  B.emitters.push({ type: 'fire', pos: [fire.x, 0.75, fire.z] });
  B.sounds.push({ id: 'fire', pos: [fire.x, 0.8, fire.z], ref: 1.2 });
  // ---------------------------------------------------------- second camp: tent in the deep end
  const dy = poolFloorY(-17);
  tent(B, rng, -17.2, dy, 1.6, 0.4);
  PR.mattress(B, rng, -14.8, dy, 2.6, 1.2, 0.8, 1.8, 0.12, 'fabric_blue');
  PR.crate(B, rng, -15.6, dy, 0.3, 0.2, 0.5);
  PR.stove(B, rng, -15.4, dy, -0.5);
  for (let i = 0; i < 6; i++) PR.bottle(B, rng, -16 + rng.f(-2, 2), dy, 0.5 + rng.f(-2, 2), true);
  PR.trashBag(B, rng, -19.8, dy, 3.6, 0.35); PR.trashBag(B, rng, -19.3, dy, 3.9, 0.3);
  // ---------------------------------------------------------- pool debris + water
  for (const [x, z, r, h] of [[-12.5, -5.2, 1.6, 0.6], [-6, 3.2, 1.2, 0.45], [2.5, -5.6, 1.0, 0.35], [-19.5, -5.4, 1.3, 0.5], [8.5, 3.4, 0.9, 0.3]]) rubblePile(B, rng, x, poolFloorY(x), z, r, h);
  PR.tire(B, rng, -9.5, poolFloorY(-9.5), -2.0, true); PR.tire(B, rng, -3.4, poolFloorY(-3.4), 1.0, false);
  PR.chair(B, rng, -1.2, poolFloorY(-1.2), -3.2, 0.7, Math.PI / 2.2); PR.chair(B, rng, 6.4, poolFloorY(6.4), 1.8, 2.0);
  PR.shoppingCart(B, rng, -7.5, poolFloorY(-7.5), 0.8, 2.3, true);
  PR.lifebuoy(B, rng, 4.2, poolFloorY(4.2) + 0.08, -2.5, 0.4, -Math.PI / 2);
  for (let i = 0; i < 6; i++) { const x = rng.f(-20, 11); PR.trashBag(B, rng, x, poolFloorY(x), rng.f(-6.5, 4), rng.f(0.22, 0.34)); }
  // fallen pool ladder
  B.pushTRS(-10.8, poolFloorY(-10.8) + 0.05, 4.0, 0.3, 0, Math.PI / 2 - 0.15);
  for (const dz of [-0.25, 0.25]) B.tube('chrome_rust', [V3(0, 0, dz), V3(1.9, 0, dz), V3(2.2, 0.3, dz)], 0.022, 8);
  for (let k = 0; k < 5; k++) B.box('chrome_rust', 0.2 + k * 0.35, 0, 0, 0.035, 0.08, 0.5, P);
  B.pop();
  // puddles: deep end flooded in patches, smaller ones up the slope
  for (const [x, z, r, rz] of [[-17.5, -3.6, 3.2, 2.4], [-13.2, 1.8, 2.2, 1.6], [-20, 2.6, 1.0, 1.6], [-9.6, -4.4, 1.8, 1.1], [-5.2, 0.6, 1.4, 1.0], [0.8, -2.8, 1.2, 0.8], [5.4, 2.2, 0.9, 0.7], [9.4, -1.0, 0.8, 1.1]]) puddle(B, rng, x, poolFloorY(x) + 0.012, z, r, rz);
  // standing water in the shallow end, along the window side (catches the windows in reflection)
  puddle(B, rng, 8.2, -0.986, -3.4, 3.9, 2.8); puddle(B, rng, 0.6, poolFloorY(-0.6) + 0.01, -2.4, 2.4, 1.6);
  for (const [x, z, r] of [[-15.2, -9.2, 0.9], [-21.8, -8.6, 0.7], [16, -8.8, 1.0], [-10.6, 8.6, 0.8], [13.5, 6.0, 0.6], [19.4, -9.4, 0.7]]) puddle(B, rng, x, 0.012, z, r, r * rng.f(0.6, 1.0));
  // drips from the broken roof into the pool / deck
  for (const [x, z] of [[-17.2, -3.2], [-13.0, 1.6], [-9.0, -4.0], [-15.0, -9.0], [16.2, -8.6], [-10.4, 8.8]]) {
    B.emitters.push({ type: 'drip', pos: [x, 12.5, z], floor: floorAt(x, z) + 0.012 });
    B.sounds.push({ id: 'drip', pos: [x, floorAt(x, z), z], ref: 0.5 });
  }
  // ---------------------------------------------------------- trash over the deck
  for (let i = 0; i < 360; i++) {
    let x = rng.f(HALL.x0 + 0.4, HALL.x1 - 0.4), z = rng.f(HALL.z0 + 0.4, HALL.z1 - 0.4);
    if (rng.chance(0.45)) z = rng.chance(0.5) ? rng.f(HALL.z0 + 0.3, POOL.z0 - 1.0) : rng.f(POOL.z1 + 1.0, HALL.z1 - 0.3);
    if (nearColumn(x, z)) continue;
    const pool = inPool(x, z, 0.65);
    if (pool && !inPool(x, z, -0.1)) continue; // gutter / coping
    if (x > 18 && x < 24.4 && z > 9.2) continue; // stair
    const y = floorAt(x, z);
    const r = rng.next();
    if (r < 0.28) PR.paper(B, rng, x, y, z, rng.f(0.15, 0.3));
    else if (r < 0.44) PR.bottle(B, rng, x, y, z, rng.chance(0.75));
    else if (r < 0.6) PR.can(B, rng, x, y, z);
    else if (r < 0.66) PR.trashBag(B, rng, x, y, z, rng.f(0.18, 0.3));
    else if (r < 0.72) PR.cardboard(B, rng, x, y, z, rng.f(0, 3), rng.f(0.4, 0.8), rng.f(0.4, 0.9), rng.chance(0.8));
    else if (r < 0.95) PR.litter(B, rng, x, y, z, rng.f(0.3, 0.7));
    else if (!pool) PR.crate(B, rng, x, y, z, rng.f(0, 3), rng.f(0.35, 0.5));
  }
  // glass shards under the windows
  for (let i = 0; i < 140; i++) {
    const x = rng.f(HALL.x0 + 0.5, HALL.x1 - 0.5), z = rng.f(HALL.z0 + 0.1, HALL.z0 + 2.2);
    const s = rng.f(0.03, 0.12), a = rng.f(0, 6.28);
    B.mesh('glass', [x, 0.004, z, x + Math.cos(a) * s, 0.004, z + Math.sin(a) * s, x + Math.cos(a + 1.9) * s * 0.7, 0.004, z + Math.sin(a + 1.9) * s * 0.7], [0, 1, 0, 0, 1, 0, 0, 1, 0], null, [0, 2, 1], { lm: false, collide: false, color: [0.8, 0.85, 0.8, 0.5] });
  }
  // leaves blown in through the breaches
  for (const bx of [HALL.x0 + BAY * 3.5, HALL.x0 + BAY * 8.5]) for (let i = 0; i < 26; i++) PR.litter(B, rng, bx + rng.f(-2.5, 2.5), 0, HALL.z0 + rng.f(0.3, 3.5), rng.f(0.3, 0.6));
  for (const bx of [HALL.x0 + BAY * 3.5, HALL.x0 + BAY * 8.5]) PR.weeds(B, rng, bx, 0, HALL.z0 + 0.6, 0.7, 4);
  // ---------------------------------------------------------- graffiti
  const zn = HALL.z1 - 0.01, zs = HALL.z0 + 0.01;
  onWall(B, 'OMZ', '-z', -3.4, 1.1, zn, 3.4, 1.7);
  onWall(B, 'VEKS', '-z', -14.6, 1.2, zn, 3.2, 1.6);
  onWall(B, 'eye', '-z', 5.6, 1.6, zn, 1.8, 0.9);
  onWall(B, 'SURF', '-z', -24.0, 0.9, zn, 2.6, 1.3);
  onWall(B, 'tag1', '-z', -7.4, 0.6, zn, 1.4, 0.7); onWall(B, 'tag2', '-z', 13.2, 1.0, zn, 1.4, 0.7); onWall(B, 'tag4', '-z', 21.5, 0.7, zn, 1.2, 0.6);
  onWall(B, 'drips', '-z', -18, 2.4, zn, 1.6, 0.8); onWall(B, 'heart', '-z', 8.2, 2.6, zn, 0.8, 0.4); onWall(B, 'poster1', '-z', -12.2, 1.3, zn, 0.9, 0.45); onWall(B, 'poster3', '-z', 14.8, 1.4, zn, 0.9, 0.45);
  // gallery level north wall
  onWall(B, 'DOME', '-z', -8.5, GALLERY.y + 1.0, zn, 3.0, 1.5); onWall(B, 'eye2', '-z', 2.5, GALLERY.y + 1.6, zn, 1.6, 0.8); onWall(B, 'tag5', '-z', 12, GALLERY.y + 0.6, zn, 1.4, 0.7);
  // south wall piers + tile band
  for (let k = 0; k < BAYS; k++) {
    if (!rng.chance(0.6)) continue;
    const x = HALL.x0 + BAY * k + (rng.chance(0.5) ? 0.4 : BAY - 0.4);
    onWall(B, rng.pick(['tag1', 'tag3', 'tag6', 'tag7', 'tag8', 'NAWAK', 'x', 'crown']), '+z', x, rng.f(0.3, 0.9), zs, rng.f(0.9, 1.4), rng.f(0.45, 0.7));
  }
  onWall(B, 'BOM', '+z', -1.0, 0.2, zs + 0.17 + 0.18, 2.0, 1.0);
  // pool walls
  onWall(B, 'KAOS', '-z', -15, poolFloorY(-15) + 0.4, POOL.z1 - 0.01, 3.6, 1.8);
  onWall(B, 'RIP', '+z', -6.5, poolFloorY(-6.5) + 0.25, POOL.z0 + 0.01, 2.4, 1.2);
  onWall(B, 'SEKT', '-z', 4.5, poolFloorY(4.5) + 0.1, POOL.z1 - 0.01, 2.0, 1.0);
  onWall(B, 'tag7', '+z', -18, poolFloorY(-18) + 0.6, POOL.z0 + 0.01, 1.6, 0.8);
  onWall(B, 'arrow', '+x', POOL.x0 + 0.01, poolFloorY(POOL.x0) + 0.8, -2, 1.6, 0.8);
  onWall(B, 'stencil', '-x', POOL.x1 - 0.01, poolFloorY(POOL.x1) + 0.0, 0.6, 1.4, 0.7);
  // vertical ORF down a colonnade pillar (faces south)
  {
    const x = HALL.x0 + BAY * 6, z = COLON_Z - 0.385, h = 2.4, w = 0.6;
    B.decal('graffiti', null, V3(x + w / 2, 3.2, z - 0.004), V3(0, -h, 0), V3(-w, 0, 0), grafUV('ORF'), { probe: true });
  }
  // column tags
  for (let k = 1; k < BAYS; k++) if (rng.chance(0.5)) { const x = HALL.x0 + BAY * k; onWall(B, rng.pick(['tag2', 'tag6', 'tag8', 'x']), '+z', x, rng.f(1.4, 2.0), COLON_Z - 0.39, 0.7, 0.35); }
  // gallery: blanket over the railing, mattress in a cabin
  PR.drape(B, rng, -16.6, GALLERY.y + 0.95, GALLERY.z0 + 0.05, 0, 1.6, 0.9, 'fabric_red', (x, z) => -Math.abs(z) * 1.0 + 0.3, 10, 0.02);
  PR.mattress(B, rng, -7.2, GALLERY.y, 10.3, 0.0, 0.8, 1.2, 0.12);
  for (let i = 0; i < 40; i++) { const x = rng.f(HALL.x0 + 0.5, 17.5), z = rng.f(GALLERY.z0 + 0.3, 9.4); const r = rng.next(); if (r < 0.4) PR.paper(B, rng, x, GALLERY.y, z, 0.2); else if (r < 0.6) PR.bottle(B, rng, x, GALLERY.y, z, true); else if (r < 0.8) PR.can(B, rng, x, GALLERY.y, z); else PR.litter(B, rng, x, GALLERY.y, z, 0.4); }
  // ---------------------------------------------------------- showers running (water on, puddles, sounds)
  for (const [x, z] of [[-11.0, 19.0], [-8.0, 19.0], [-5.0, 19.0], [-13.3, 14.0]]) {
    B.emitters.push({ type: 'shower', pos: [x, 2.0, z - 0.25 * (z > 18 ? 1 : 0)], dir: z > 18 ? [0, -0.3, -1] : [1, -0.3, 0] });
    B.sounds.push({ id: 'shower', pos: [x, 1.6, z], ref: 1.0 });
  }
  puddle(B, rng, -8.5, 0.01, 17.6, 3.6, 1.6); puddle(B, rng, -12.2, 0.01, 14.2, 1.2, 1.6); puddle(B, rng, -8.9, 0.01, 14.3, 1.4, 1.2);
  B.sounds.push({ id: 'hum', pos: [-21, 1.2, 15], ref: 1.0 });
  // ---------------------------------------------------------- pigeons + ambience anchors
  for (const p of [[-12, 10.5, 0], [8, 10.8, -4], [20, 10.2, 3]]) B.sounds.push({ id: 'pigeon', pos: p, ref: 2.0 });
  // ---------------------------------------------------------- start points [x, y(eye base), z, yaw, pitch]
  B.spawns = {
    '': { pos: [-23.5, 0, -8.6], yaw: -1.40, pitch: 0.07, name: 'Piscine des Ormes' },
    camp: { pos: [-1.6, 0, 7.4], yaw: -2.5, pitch: -0.1, name: 'Le campement' },
    galerie: { pos: [-12.5, GALLERY.y, 7.4], yaw: 1.2, pitch: -0.08, name: 'La galerie' },
    plongeoir: { pos: [HALL.x0 + 2.6, 5.0, 0], yaw: -Math.PI / 2, pitch: -0.25, name: 'Le plongeoir' },
    filtration: { pos: [-20.0, 0, 12.4], yaw: 2.95, pitch: 0.02, name: 'Filtration' },
    douches: { pos: [-5.0, 0, 13.0], yaw: 2.2, pitch: -0.05, name: 'Les douches' },
    infirmerie: { pos: [13.0, 0, 16.6], yaw: 0.5, pitch: 0.03, name: 'Infirmerie' },
    porte: { pos: [59.2, 0, 3.4], yaw: 1.66, pitch: -0.03, name: 'La porte' },
  };
}

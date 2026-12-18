// Entrance vestibule (ticket booth), east facade, overgrown forecourt and
// the fenced grounds around the building.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from './builder.js';
import { wall } from './arch.js';
import { HALL, VEST, SITE, NROOMS } from './layout.js';
import { signUV, grafUV } from './atlas.js';
import * as PR from './props.js';
import { rubblePile } from './hall.js';

const P = { lm: false, collide: false };

export function buildVestibule(B, rng, charts) {
  const V = VEST, T = 0.35, H = V.H;
  B.floorY = 0;
  // floor (mosaic) + ceiling with a broken skylight
  charts.vestFloor = B.polygon('tile_mosaic', { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[V.x0, -V.z1], [V.x1, -V.z1], [V.x1, -V.z0], [V.x0, -V.z0]], []);
  const sk = [[30.2, -1.6], [32.6, -1.6], [32.6, 1.6], [30.2, 1.6]];
  B.polygon('plaster', { o: V3(0, H, 0), u: V3(1, 0, 0), v: V3(0, 0, 1) }, [[V.x0, V.z0], [V.x1, V.z0], [V.x1, V.z1], [V.x0, V.z1]], [sk], { collide: false });
  for (let k = 0; k < 4; k++) { const a = sk[k], b = sk[(k + 1) % 4]; B.quad('plaster_dmg', V3(a[0], H, a[1]), V3(b[0] - a[0], 0, b[1] - a[1]), V3(0, 0.6, 0), { density: 0.5, collide: false }); }
  // skylight glazing: iron grid with a few panes
  for (let i = 0; i <= 4; i++) B.box('iron', 30.2 + i * 0.6, H + 0.55, 0, 0.04, 0.05, 3.2, P);
  for (let j = 0; j <= 4; j++) B.box('iron', 31.4, H + 0.55, -1.6 + j * 0.8, 2.4, 0.05, 0.04, P);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (rng.chance(0.4)) B.quad('roof_glass', V3(30.2 + i * 0.6, H + 0.56, -1.6 + j * 0.8), V3(0.6, 0, 0), V3(0, 0, 0.8), { lm: false, collide: false, uvWorld: false, color: [1, 1, 1, rng.next()] });
  B.polygon('roof_ext', { o: V3(0, H + 0.6, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[V.x0 - 0.6, -(V.z1 + T)], [V.x1 + T, -(V.z1 + T)], [V.x1 + T, -(V.z0 - T)], [V.x0 - 0.6, -(V.z0 - T)]], [sk.map(([x, z]) => [x, -z])], { density: 0.2, collide: false });
  // south wall: two tall windows (sun comes from the south-east) ; s = x, facing +z
  const sw = [{ s0: 28.6, s1: 30.4, y0: 0.9, y1: 4.0, arch: true, spring: 3.1 }, { s0: 32.2, s1: 34.0, y0: 0.9, y1: 4.0, arch: true, spring: 3.1 }];
  B.quad('tile_wall', V3(V.x0, 0, V.z0), V3(V.x1 - V.x0, 0, 0), V3(0, 0.9, 0));
  charts.vestS = wall(B, 'plaster_peel', V3(0, 0, V.z0), V3(1, 0, 0), V.x0, V.x1, 0.9, H, sw, { thick: T, back: 'facade', reveal: 'plaster_dmg', backDensity: 0.3 });
  B.quad('facade', V3(V.x1, 0, V.z0 - T), V3(V.x0 - V.x1, 0, 0), V3(0, 0.9, 0), { density: 0.3 });
  for (const w of sw) archWindow(B, rng, (w.s0 + w.s1) / 2, V.z0 - T / 2, w.s1 - w.s0, w.y0, w.spring, 'z');
  // north wall: kiosk side, solid ; s = -x facing -z
  B.quad('tile_wall', V3(V.x1, 0, V.z1), V3(V.x0 - V.x1, 0, 0), V3(0, 0.9, 0));
  charts.vestN = wall(B, 'plaster_peel', V3(0, 0, V.z1), V3(-1, 0, 0), -V.x1, -V.x0, 0.9, H, [{ s0: -34.0, s1: -32.2, y0: 0.9, y1: 4.0, arch: true, spring: 3.1 }], { thick: T, back: 'facade', reveal: 'plaster_dmg', backDensity: 0.3 });
  B.quad('facade', V3(V.x0, 0, V.z1 + T), V3(V.x1 - V.x0, 0, 0), V3(0, 0.9, 0), { density: 0.3 });
  archWindow(B, rng, 33.1, V.z1 + T / 2, 1.8, 0.9, 3.1, 'z');
  // east wall = main facade with the entrance ; inner face s = z facing -x
  const door = { s0: -1.6, s1: 1.6, y0: 0, y1: 4.2, arch: true, spring: 2.6 };
  const ew = [{ s0: -4.6, s1: -3.2, y0: 1.2, y1: 3.4 }, { s0: 3.2, s1: 4.6, y0: 1.2, y1: 3.4 }];
  charts.vestE = wall(B, 'plaster_peel', V3(V.x1, 0, 0), V3(0, 0, 1), V.z0, V.z1, 0, H, [door, ...ew], { thick: T, reveal: 'plaster_dmg' });
  for (const w of ew) { B.box('iron', V.x1 + T / 2, (w.y0 + w.y1) / 2, (w.s0 + w.s1) / 2, 0.04, w.y1 - w.y0, 0.04, P); B.box('iron', V.x1 + T / 2, (w.y0 + w.y1) / 2, (w.s0 + w.s1) / 2, 0.04, 0.04, w.s1 - w.s0, P); }
  // entrance doors: one hanging open, one fallen
  B.pushTRS(V.x1 + 0.1, 0, -1.6, -1.2); doorLeaf(B, 1.55, 2.6); B.pop();
  B.pushTRS(V.x1 - 1.6, 0.03, 0.2, 0.3, -Math.PI / 2 + 0.06, 0); doorLeaf(B, 1.55, 2.6); B.pop();
  // facade outer face (x = V.x1 + T), taller with parapet and plaque
  facade(B, rng, V.x1 + T, V.z0 - T, V.z1 + T, door, ew, charts);
  // kiosk (CAISSE), turnstiles, bench, posters
  kiosk(B, rng, 31.6, 5.0);
  for (const z of [-0.6, 0.6]) turnstile(B, 28.9, z);
  B.box('iron', 28.9, 0.5, -2.2, 0.06, 1.0, 2.6, P); B.box('iron', 28.9, 0.5, 2.2, 0.06, 1.0, 2.6, P);
  B.pushTRS(28.9, 0, 0, 0); B.colBox(0, 0.5, -2.2, 0.1, 1.0, 2.6); B.colBox(0, 0.5, 2.2, 0.1, 1.0, 2.6); B.pop();
  PR.bench(B, rng, 34.6, 0, -5.4, 0, 2.2);
  B.decal('signs', charts.vestN, V3(29.6, 1.6, V.z1 - 0.01), V3(-1.2, 0, 0), V3(0, 1.2 * 0.25 * 4, 0), signUV('TARIFS 1958'), { probe: true });
  B.decal('signs', charts.vestS, V3(34.6, 1.5, V.z0 + 0.01), V3(1.0, 0, 0), V3(0, 1.0, 0), signUV('HORAIRES'), { probe: true });
  B.decal('graffiti', charts.vestS, V3(27.0, 1.0, V.z0 + 0.01), V3(1.5, 0, 0), V3(0, 0.75, 0), grafUV('tag5'), { probe: true });
  B.decal('graffiti', null, V3(V.x1 - 0.01, 1.4, 4.8), V3(0, 0, -1.6), V3(0, 0.8, 0), grafUV('poster2'), { probe: true });
  B.decal('signs', charts.east, V3(HALL.x1 + HALL.T + 0.01, 5.6, -1.3), V3(0, 0, 2.6), V3(0, 0.65, 0), signUV('BASSIN'), { probe: true });
  // litter
  for (let i = 0; i < 18; i++) PR.paper(B, rng, rng.f(27, 35.5), 0, rng.f(-5.5, 5.5), 0.2);
  for (let i = 0; i < 8; i++) PR.litter(B, rng, rng.f(33, 35.8), 0, rng.f(-3, 3), rng.f(0.3, 0.6));
  rubblePile(B, rng, 31.4, 0, 0.2, 1.1, 0.35);
  PR.trashBag(B, rng, 35.2, 0, 5.2, 0.32); PR.trashBag(B, rng, 34.6, 0, 5.4, 0.28);
  // vestibule link to hall door: short passage x 26..26.6 floor
  B.polygon('tile_mosaic', { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[HALL.x1, -2.2], [V.x0, -2.2], [V.x0, 2.2], [HALL.x1, 2.2]], [], { density: 1 });
  // walls closing the vestibule against the hall east wall (x0 face, s = -z facing +x)
  wall(B, 'plaster_peel', V3(V.x0, 0, 0), V3(0, 0, -1), -V.z1, -V.z0, 0, H, [{ s0: -2.2, s1: 2.2, y0: 0, y1: 5.0, arch: true, spring: 2.8 }], {});
}

function doorLeaf(B, w, h) {
  B.box('wood_peel', w / 2, h / 2, 0, w, h, 0.05, P);
  for (const yy of [0.5, 1.4]) B.box('wood_peel', w / 2, yy, 0.03, w - 0.2, 0.6, 0.02, P);
  B.box('glass', w / 2, 2.15, 0.0, w - 0.3, 0.5, 0.06, { lm: false, collide: false, color: [0.6, 0.6, 0.55, 0.8] });
  B.colBox(w / 2, h / 2, 0, w, h, 0.06);
}

function archWindow(B, rng, c, zf, w, y0, spring, axis) {
  // iron mullions + glass for an arched window centred at (c, zf)
  const r = w / 2;
  for (const xx of [-r, 0, r]) B.box('iron', c + xx, (y0 + spring) / 2, zf, 0.05, spring - y0, 0.05, P);
  for (let yy = y0; yy <= spring + 0.01; yy += (spring - y0) / 4) B.box('iron', c, yy, zf, w, 0.04, 0.05, P);
  const arc = [...Array(13)].map((_, i) => { const a = Math.PI * i / 12; return V3(c + Math.cos(a) * (r - 0.03), spring + Math.sin(a) * (r - 0.03), zf); });
  B.tube('iron', arc, 0.03, 4);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
    if (rng.chance(0.45)) continue;
    const x0 = c - r + i * r, ya = y0 + j * (spring - y0) / 4;
    B.quad('glass', V3(x0 + 0.03, ya + 0.02, zf), V3(r - 0.06, 0, 0), V3(0, (spring - y0) / 4 - 0.04, 0), { lm: false, collide: false, uvWorld: false, color: [0.8, 0.85, 0.78, rng.f(0.4, 0.95)] });
  }
}

function facade(B, rng, x, za, zb, door, wins, charts) {
  // outer face facing +x: s = -z
  const ops = [door, ...wins].map(o => Object.assign({}, o, { s0: -o.s1, s1: -o.s0 }));
  B.floorY = 0;
  charts.facade = wall(B, 'facade', V3(x, 0, 0), V3(0, 0, -1), -zb, -za, 0, 6.6, ops, { density: 0.6 });
  // pilasters, cornice, parapet, plinth
  for (const z of [za + 0.4, -2.4, 2.4, zb - 0.4]) B.box('plaster', x + 0.12, 3.2, z, 0.24, 6.4, 0.55, { density: 0.5 });
  B.box('plaster', x + 0.2, 5.2, (za + zb) / 2, 0.4, 0.35, zb - za + 0.3, { density: 0.4 });
  B.box('plaster', x + 0.12, 6.7, (za + zb) / 2, 0.3, 0.25, zb - za + 0.2, { density: 0.4 });
  B.box('concrete', x + 0.1, 0.25, (za + zb) / 2, 0.2, 0.5, zb - za, { density: 0.4, skip: 'nx' });
  // entrance steps
  for (let k = 0; k < 3; k++) B.box('concrete', x + 0.5 + k * 0.35, 0.15 - k * 0.05 - 0.05, 0, 1.2 - k * 0.35 + 0.35, 0.1 + 0.05 * (2 - k), 4.2, { lm: false });
  // plaque BAINS-DOUCHES
  B.decal('signs', charts.facade, V3(x + 0.26, 4.55, 2.4), V3(0, 0, -4.8), V3(0, 1.2, 0), signUV('BAINS-DOUCHES'), { probe: true, offset: 0.01 });
  B.decal('graffiti', charts.facade, V3(x + 0.01, 0.6, 5.6), V3(0, 0, -2.4), V3(0, 1.2, 0), grafUV('KAOS'), { probe: true });
  B.decal('graffiti', charts.facade, V3(x + 0.01, 0.8, -3.0), V3(0, 0, -2.6), V3(0, 1.3, 0), grafUV('SEKT'), { probe: true });
  // the hall's east wall exterior faces around the vestibule (x = HALL.x1 + T)
  const hx = HALL.x1 + HALL.T;
  B.floorY = 0;
  wall(B, 'facade', V3(hx, 0, 0), V3(0, 0, -1), -(HALL.z1 + HALL.T), -(VEST.z1 + 0.35), 0, HALL.H + 0.6, [], { density: 0.25 });
  wall(B, 'facade', V3(hx, 0, 0), V3(0, 0, -1), -(VEST.z0 - 0.35), -(HALL.z0 - HALL.T), 0, HALL.H + 0.6, [], { density: 0.25 });
  wall(B, 'facade', V3(hx, 0, 0), V3(0, 0, -1), -(VEST.z1 + 0.35), -(VEST.z0 - 0.35), VEST.H + 0.6, HALL.H + 0.6, [{ s0: -3.6, s1: 3.6, y0: HALL.H + 0.25, y1: HALL.H + 3.85, arch: true, spring: HALL.H + 0.25 }].filter(() => false), { density: 0.25 });
}

function kiosk(B, rng, cx, cz) {
  // curved wooden ticket booth against the north wall
  const R = 1.6, N = 14, h = 1.05;
  const arc = (r) => [...Array(N + 1)].map((_, i) => { const a = Math.PI + Math.PI * i / N; return V3(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r * 0.8); });
  B.strip('wood_peel', arc(R), V3(0, h, 0), { lm: false, collide: true, flip: true });
  B.strip('wood_peel', arc(R - 0.08).reverse(), V3(0, h, 0), { lm: false, collide: false, flip: true });
  // counter top
  const top = arc(R + 0.08).concat(arc(R - 0.25).reverse());
  const g = new THREE.Shape(top.map(p => new THREE.Vector2(p.x, -p.z)));
  const sg = new THREE.ShapeGeometry(g); sg.rotateX(-Math.PI / 2); sg.translate(0, h + 0.02, 0);
  B.geo('wood_raw', sg, P);
  // glazed upper part: posts + a few glass panes + roof
  const up = arc(R - 0.04);
  for (let i = 0; i <= N; i += 2) B.box('wood_peel', up[i].x, h + 0.75, up[i].z, 0.06, 1.5, 0.06, P);
  for (let i = 0; i < N; i += 2) if (rng.chance(0.5)) {
    const a = up[i], b = up[i + 2];
    B.mesh('glass', [a.x, h + 0.05, a.z, b.x, h + 0.05, b.z, a.x, h + 1.45, a.z, b.x, h + 1.45, b.z], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], null, [0, 1, 3, 0, 3, 2], { lm: false, collide: false, color: [0.8, 0.82, 0.75, rng.f(0.4, 0.9)] });
  }
  const roof = arc(R + 0.15);
  const rs = new THREE.Shape(roof.map(p => new THREE.Vector2(p.x, -p.z)));
  const rg = new THREE.ShapeGeometry(rs); rg.rotateX(-Math.PI / 2); rg.translate(0, h + 1.55, 0);
  B.geo('wood_peel', rg, P);
  const rg2 = rg.clone(); const ix = rg2.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } const nn = rg2.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
  rg2.translate(0, -0.03, 0); B.geo('wood_peel', rg2, P);
  B.decal('signs', null, V3(cx - 0.7, h + 1.62, cz - R * 0.8 - 0.16), V3(1.4, 0, 0), V3(0, 0.35, 0), signUV('CAISSE'), { probe: true });
  // till + papers inside
  B.box('steel', cx - 0.3, h + 0.12, cz - 0.6, 0.35, 0.2, 0.3, P);
  for (let i = 0; i < 6; i++) PR.paper(B, rng, cx + rng.f(-1, 1), 0, cz + rng.f(-0.8, 0.6), 0.2);
}

function turnstile(B, x, z) {
  B.cylinder('steel', x, 0, z, 0.08, 0.95, 10, Object.assign({ caps: 1 }, P));
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; B.tube('steel', [V3(x, 0.9, z), V3(x + Math.cos(a) * 0.45, 0.75, z + Math.sin(a) * 0.45)], 0.018, 5); }
  B.pushTRS(x, 0, z, 0); B.colBox(0, 0.5, 0, 0.2, 1.0, 0.2); B.pop();
}

// ------------------------------------------------------------------ grounds
export function buildGrounds(B, rng, charts) {
  // invisible boundary just inside the site walls (gate gaps included)
  {
    const S = SITE, h = 6, m = 0.4;
    const c = [[S.x0 + m, S.z0 + m], [S.x1 - m, S.z0 + m], [S.x1 - m, S.z1 - m], [S.x0 + m, S.z1 - m]];
    for (let k = 0; k < 4; k++) { const [ax, az] = c[k], [bx, bz] = c[(k + 1) % 4]; B.colQuad(V3(ax, -1, az), V3(bx, -1, bz), V3(bx, h, bz), V3(ax, h, az)); }
  }
  const S = SITE;
  B.floorY = 0;
  // ground plane around the building with holes for interiors
  const hall = [[HALL.x0 - HALL.T, HALL.z0 - HALL.T], [HALL.x1 + HALL.T, HALL.z0 - HALL.T], [HALL.x1 + HALL.T, VEST.z0 - 0.35], [VEST.x1 + 0.35, VEST.z0 - 0.35], [VEST.x1 + 0.35, VEST.z1 + 0.35], [HALL.x1 + HALL.T, VEST.z1 + 0.35], [NROOMS.rooms[4].x1 + NROOMS.ext, HALL.z1 + HALL.T], [NROOMS.rooms[4].x1 + NROOMS.ext, NROOMS.z1 + NROOMS.ext], [HALL.x0 - NROOMS.ext, NROOMS.z1 + NROOMS.ext], [HALL.x0 - HALL.T, HALL.z0 - HALL.T]];
  // forecourt asphalt (east), grass/weeds elsewhere
  const fx = VEST.x1 + 0.35;
  charts.forecourt = B.polygon('forecourt', { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, [[fx, -14], [S.x1, -14], [S.x1, 14], [fx, 14]], [], { density: 0.3 });
  const ring = [[S.x0, S.z0], [S.x1, S.z0], [S.x1, -14], [fx, -14], [fx, 14], [S.x1, 14], [S.x1, S.z1], [S.x0, S.z1]];
  const holeOutline = hall.slice(0, -1).filter((p, i, a) => true);
  charts.grounds = B.polygon('mud', { o: V3(0, 0, 0), u: V3(1, 0, 0), v: V3(0, 0, -1) }, ring.map(([x, z]) => [x, -z]),
    [[[HALL.x0 - HALL.T, -(HALL.z0 - HALL.T)], [HALL.x1 + HALL.T, -(HALL.z0 - HALL.T)], [HALL.x1 + HALL.T, -(VEST.z0 - 0.35)], [fx - 0.05, -(VEST.z0 - 0.35)], [fx - 0.05, -(VEST.z1 + 0.35)], [HALL.x1 + HALL.T, -(VEST.z1 + 0.35)], [HALL.x1 + HALL.T, -(HALL.z1 + HALL.T)], [NROOMS.rooms[4].x1 + NROOMS.ext, -(HALL.z1 + HALL.T)], [NROOMS.rooms[4].x1 + NROOMS.ext, -(NROOMS.z1 + NROOMS.ext)], [HALL.x0 - NROOMS.ext, -(NROOMS.z1 + NROOMS.ext)], [HALL.x0 - NROOMS.ext, -(HALL.z1 + HALL.T)], [HALL.x0 - HALL.T, -(HALL.z1 + HALL.T)]]],
    { density: 0.18 });
  // west facade of rooms between hall and rooms west end handled in rooms; south facade exists.
  // perimeter: brick boundary wall south/west/north, chain-link fence on the east
  const bw = (a, b, h) => { const d = b.clone().sub(a); const L = d.length(); d.normalize(); B.pushTRS((a.x + b.x) / 2, 0, (a.z + b.z) / 2, Math.atan2(-d.z, d.x)); B.box('brick', 0, h / 2, 0, L, h, 0.3, { density: 0.15 }); B.box('concrete', 0, h + 0.04, 0, L + 0.1, 0.08, 0.4, { lm: false }); B.pop(); };
  bw(V3(S.x0, 0, S.z0), V3(S.x1, 0, S.z0), 2.6);
  bw(V3(S.x0, 0, S.z1), V3(S.x1, 0, S.z1), 2.6);
  bw(V3(S.x0, 0, S.z0), V3(S.x0, 0, S.z1), 2.6);
  PR.fence(B, rng, V3(S.x1, 0, S.z0), V3(S.x1, 0, -3.5), 2.4);
  PR.fence(B, rng, V3(S.x1, 0, 3.5), V3(S.x1, 0, S.z1), 2.4, { sag: 0.25 });
  // gate posts + fallen gate
  for (const z of [-3.5, 3.5]) B.box('brick', S.x1, 1.4, z, 0.5, 2.8, 0.5, { lm: false });
  B.pushTRS(S.x1 - 1.5, 0.02, -2.0, 0.6, -Math.PI / 2 + 0.05, 0); B.tube('steel', [V3(0, 0, 0), V3(3, 0, 0), V3(3, 2, 0), V3(0, 2, 0), V3(0, 0, 0)], 0.03, 5); B.geo('chainlink', (() => { const g = new THREE.PlaneGeometry(3, 2); g.translate(1.5, 1, 0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 4); return g; })(), P); B.pop();
  B.decal('signs', null, V3(S.x1 + 0.05, 1.4, -4.4), V3(0, 0, 1.6), V3(0, 0.4, 0), signUV('ACCÈS INTERDIT'), { probe: true, offset: 0.0 });
  B.decal('signs', null, V3(S.x1 + 0.05, 1.4, -4.4 + 1.6), V3(0, 0, -1.6), V3(0, 0.4, 0), signUV('ACCÈS INTERDIT'), { probe: true, offset: 0.0 });
  // trees: south strip (shading the windows), forecourt, north
  const treeAt = (x, z, h) => PR.tree(B, rng, x, 0, z, h);
  // the low golden sun comes from the south-east: keep the strip in front of the
  // windows to scrub and young trees so the beams reach the hall, tall trees off-axis
  for (let x = -30; x < 30; x += rng.f(3.5, 6.0)) treeAt(x + rng.f(-1, 1), rng.f(-24.5, -18), rng.f(3.2, 4.8));
  for (const [x, z, h] of [[-33, -16, 13], [-28, -24, 12], [-22, -25.5, 8], [36, -21, 12], [-34, -6, 10], [40, -10, 10], [46, 9, 11], [50.5, -11, 10], [58, 10, 12], [61, -12, 10], [44, -18, 9], [-31, 0, 11], [-31, 12, 12], [-30, 23, 10], [0, 24, 12], [20, 24.5, 11], [40, 22, 10], [55, 24, 11], [-20, 24, 9], [40, 10, 8], [55.4, 5.4, 9.5], [42.5, -8.5, 8], [63, 12.5, 9], [64, -16, 11], [47, 12.5, 8]]) treeAt(x, z, h);
  // backdrop: neighbouring blocks beyond the walls (dark, windowed, mostly screened by trees)
  for (const [x, z, w, d, h] of [[-50, -10, 18, 30, 16], [-48, 30, 22, 14, 13], [10, 40, 50, 12, 18], [80, 0, 16, 40, 14], [66, -42, 28, 12, 9], [22, -46, 30, 10, 7], [-20, -42, 30, 12, 17]]) {
    B.box('far_block', x, h / 2, z, w, h, d, { density: 0.04, collide: false });
    for (let y = 1.6; y < h - 1.5; y += 3.1) {
      for (let u = -w / 2 + 1.6; u < w / 2 - 1; u += 3.2) for (const s of [-1, 1]) if (rng.chance(0.92)) B.box('plastic_dark', x + u, y + 0.8, z + s * (d / 2 + 0.02), 1.2, 1.6, 0.06, P);
      for (let u = -d / 2 + 1.6; u < d / 2 - 1; u += 3.2) for (const s of [-1, 1]) if (rng.chance(0.92)) B.box('plastic_dark', x + s * (w / 2 + 0.02), y + 0.8, z + u, 0.06, 1.6, 1.2, P);
    }
  }
  // fallen sign, van, construction fence, bricks, pallets, junk in the forecourt
  bigSign(B, rng, 54.6, 1.6);
  PR.van(B, rng, 49.6, 0, -4.6, -1.1);
  B.decal('graffiti', null, V3(50.83, 0.7, -4.325), V3(-1.0, 0, -1.96), V3(0, 1.0, 0), grafUV('VEKS'), { probe: true, offset: 0.0 });
  PR.fence(B, rng, V3(52.4, 0, -6.2), V3(55.2, 0, -10.4), 2.0, { sag: 0.12 });
  PR.fence(B, rng, V3(44.5, 0, -8.6), V3(52.4, 0, -6.2), 2.0, { sag: 0.2 });
  {
    const d = V3(2.8, 0, -4.2).normalize(), U = d.clone().multiplyScalar(1.3), Vv = V3(0, 0.325, 0);
    const c = V3(53.8, 1.3, -8.3).add(V3(-d.z, 0, d.x).multiplyScalar(-0.03));
    B.decal('signs', null, c.clone().sub(U.clone().multiplyScalar(0.5)).sub(Vv.clone().multiplyScalar(0.5)), U, Vv, signUV('ACCÈS INTERDIT'), { probe: true, offset: 0.0 });
  }
  brickStack(B, rng, 55.6, 0, -0.4, 0.3);
  brickStack(B, rng, 56.4, 0, -1.9, -0.2);
  PR.pallet(B, rng, 57.2, 0, -0.8, 0.9);
  for (let i = 0; i < 26; i++) { const a = rng.f(0, 6.28), r = rng.f(0.4, 2.2); looseBrick(B, rng, 55.8 + Math.cos(a) * r, -1.0 + Math.sin(a) * r * 0.8); }
  for (let i = 0; i < 18; i++) { const a = rng.f(0, 6.28), r = rng.f(0.8, 2.0); looseBrick(B, rng, 54.6 + Math.cos(a) * r, 1.6 + Math.sin(a) * r); }
  for (let i = 0; i < 4; i++) PR.pallet(B, rng, 58 + rng.f(-0.3, 0.3), i * 0.145, 9.5, rng.f(-0.2, 0.2));
  for (let i = 0; i < 3; i++) PR.pallet(B, rng, 60.5, i * 0.145, 7.8, 1.4 + rng.f(-0.2, 0.2));
  PR.tire(B, rng, 49, 0, 6, true); PR.tire(B, rng, 49.2, 0.2, 6.1, true); PR.tire(B, rng, 52.4, 0, 4.4, false);
  PR.shoppingCart(B, rng, 41.5, 0, -4.5, 1.2, true);
  for (let i = 0; i < 10; i++) PR.trashBag(B, rng, 62 + rng.f(-1.5, 1.5), 0, -10 + rng.f(-1.5, 1.5), rng.f(0.25, 0.38));
  // vegetation: weeds + leaf litter everywhere outside, ivy-ish clumps at wall bases
  for (let i = 0; i < 260; i++) {
    const x = rng.f(S.x0 + 1, S.x1 - 1), z = rng.f(S.z0 + 1, S.z1 - 1);
    if (inside(x, z)) continue;
    PR.weeds(B, rng, x, 0, z, rng.f(0.4, 1.0), rng.i(2, 4));
    if (rng.chance(0.5)) PR.litter(B, rng, x + rng.f(-1, 1), 0, z + rng.f(-1, 1), rng.f(0.5, 1.0));
  }
  for (let x = HALL.x0; x < HALL.x1; x += rng.f(0.8, 2.2)) PR.weeds(B, rng, x, 0, HALL.z0 - HALL.T - 0.25, rng.f(0.5, 1.1), 3);
  for (let z = -13; z < 13; z += rng.f(1, 2.4)) PR.weeds(B, rng, fx + 0.3, 0, z, rng.f(0.4, 0.8), 2);
  // the forecourt has gone feral: clumps along the fence and walls, patches across the yard,
  // leaf litter everywhere; keep a rough path clear from the gate to the door
  for (let i = 0; i < 320; i++) {
    const x = rng.f(fx + 0.5, S.x1 - 0.5), z = rng.f(-13.5, 13.5);
    const path = Math.abs(z - (x - fx) * 0.02) < 1.3 && rng.chance(0.85);
    if (rng.chance(0.3)) PR.litter(B, rng, x, 0, z, rng.f(0.5, 1.1));
    if (path) continue;
    const edge = Math.min(S.x1 - x, 14 - Math.abs(z), x - fx) < 2.5;
    if (edge || rng.chance(0.55)) PR.weeds(B, rng, x, 0, z, rng.f(0.45, edge ? 1.3 : 0.95), rng.i(2, 5));
  }
  for (let z = -13.5; z < 13.5; z += rng.f(0.6, 1.4)) if (Math.abs(z) > 3.8) PR.weeds(B, rng, S.x1 - 0.5, 0, z, rng.f(0.8, 1.5), 4);
}

function looseBrick(B, rng, x, z) {
  B.pushTRS(x, 0.035, z, rng.f(0, 6.28), rng.chance(0.3) ? rng.f(-0.4, 0.4) : 0, rng.chance(0.25) ? Math.PI / 2 : 0);
  B.box('brick', 0, 0, 0, 0.22, 0.07, 0.105, { lm: false, collide: false, density: 1 / 0.22 });
  B.pop();
}

function brickStack(B, rng, x, y, z, ry) {
  // bricks stacked on a pallet, the top rows half pulled away
  const h = PR.pallet(B, rng, x, y, z, ry);
  B.pushTRS(x, y + h, z, ry);
  for (let row = 0; row < 7; row++) {
    const alt = row % 2;
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
      if (row > 3 && rng.chance(0.25 + row * 0.08)) continue;
      const bx = alt ? -0.36 + k * 0.36 : -0.39 + i * 0.26, bz = alt ? -0.36 + i * 0.24 : -0.25 + k * 0.25;
      if (alt && i > 2) continue;
      B.pushTRS(bx + rng.f(-0.01, 0.01), 0.035 + row * 0.072, bz, (alt ? Math.PI / 2 : 0) + rng.f(-0.04, 0.04));
      B.box('brick', 0, 0, 0, 0.22, 0.07, 0.105, { lm: false, collide: false, density: 1 / 0.22 });
      B.pop();
    }
  }
  B.colBox(0, 0.26, 0, 1.2, 0.52, 0.8);
  B.pop();
}

function inside(x, z) {
  if (x > HALL.x0 - 1 && x < HALL.x1 + 1 && z > HALL.z0 - 1 && z < NROOMS.z1 + 1) return true;
  if (x > VEST.x0 - 1 && x < VEST.x1 + 1 && z > VEST.z0 - 1 && z < VEST.z1 + 1) return true;
  return false;
}

function bigSign(B, rng, x, z) {
  // the fallen "PISCINE DES ORMES" sign leaning on rubble
  // lying back on its rubble, face up toward the gate, one corner dug into the ground
  B.pushTRS(x, 0.86, z, 1.226, -0.66, -0.2);
  B.box('green_metal', 0, 0, -0.06, 3.6, 1.6, 0.1, P);
  B.mesh('bigsign', [-1.75, -0.75, 0, 1.75, -0.75, 0, -1.75, 0.75, 0, 1.75, 0.75, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 1, 1, 1], [0, 1, 3, 0, 3, 2], P);
  B.colBox(0, 0, -0.05, 3.6, 1.6, 0.2);
  B.pop();
  // fix uv for atlas mapping: quad uses (s/3.5, t/3.5); handled by uScale in shader (atlas flag)
  rubblePile(B, rng, x - 0.5, 0, z - 0.2, 1.1, 0.42);
  // posts that held it
  B.tube('rust', [V3(x - 1.4, 0, z + 1.6), V3(x - 1.35, 2.6, z + 1.7)], 0.06, 6);
  B.tube('rust', [V3(x - 1.2, 0, z - 1.9), V3(x - 1.1, 1.2, z - 1.8), V3(x - 0.5, 1.0, z - 1.5)], 0.06, 6);
}

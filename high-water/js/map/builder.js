// Geometry builder shared by the browser and the Node bake step.
// Everything is accumulated into batches keyed by material + lighting mode:
//   lm=true  -> lightmapped static architecture (has a chart in the atlas)
//   lm=false -> lit by the baked irradiance probe volume (props, thin metal)
import * as THREE from '../../vendor/three.module.min.js';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3();
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Builder {
  constructor(lib = null) {
    this.lib = lib;       // photoscanned model library (bounds are used here)
    this.models = [];     // {id, m: 16 floats, tint, far}
    this.batches = new Map();
    this.charts = [];
    this.col = [];        // collision triangles (flat xyz list)
    this.colMat = [];     // material key per collision triangle (footstep surfaces)
    this.colSurf = null;  // material used by explicit col* helpers
    this.ladders = [];    // climbable ladders
    this.decals = [];     // {mat, verts:[...], chart} alpha decals
    this.glass = [];      // window glass quads
    this.lights = [];     // dynamic lights (fire etc.)
    this.emitters = [];   // particle emitters
    this.sounds = [];     // positional sound sources
    this.spawns = {};     // named start points
    this.zones = [];      // footstep surface zones
    this.foliage = [];    // alpha-tested leaf cards
    this.water = [];      // water planes
    this.signs = [];      // canvas textured quads
    this.stack = [new THREE.Matrix4()];
    this.nstack = [new THREE.Matrix3()];
    this.defaults = { lm: true, collide: true, color: [1, 1, 1, 0], density: 1 };
    this.floorY = 0;      // reference floor height for procedural grime
  }

  // ---------- transform stack ----------
  get M() { return this.stack[this.stack.length - 1]; }
  get N() { return this.nstack[this.nstack.length - 1]; }
  push(m) {
    const top = this.M.clone().multiply(m);
    this.stack.push(top);
    this.nstack.push(new THREE.Matrix3().getNormalMatrix(top));
  }
  pushTRS(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) {
    const m = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(s, s, s));
    this.push(m);
  }
  pop() { this.stack.pop(); this.nstack.pop(); }
  identity() { return this.stack.length === 1; }

  batch(mat, lm) {
    const key = mat + '|' + (lm ? 1 : 0);
    let b = this.batches.get(key);
    if (!b) {
      b = { key, mat, lm, pos: [], nrm: [], uv: [], uv2: [], col: [], aux: [], idx: [] };
      this.batches.set(key, b);
    }
    return b;
  }

  // push one vertex; p/n given in local space (current transform applied)
  vert(b, p, n, u, v, u2, v2, c) {
    _v.copy(p).applyMatrix4(this.M);
    _n.copy(n).applyMatrix3(this.N).normalize();
    b.pos.push(_v.x, _v.y, _v.z);
    b.nrm.push(_n.x, _n.y, _n.z);
    b.uv.push(u, v);
    b.uv2.push(u2, v2);
    b.col.push(c[0], c[1], c[2], c[3] ?? 0);
    b.aux.push(this.floorFn ? this.floorFn(_v) : this.floorY);
    return b.pos.length / 3 - 1;
  }

  chart(b, v0, w, h, opts, plane) {
    if (!b.lm) return null;
    const c = { batch: b, v0, v1: b.pos.length / 3, w: Math.max(w, 1e-3), h: Math.max(h, 1e-3), density: opts.density ?? 1, plane };
    this.charts.push(c);
    return c;
  }

  pushCollision(b, i0) {
    const mk = b.baseMat || b.mat;
    for (let i = i0; i < b.idx.length; i += 3) this.colMat.push(mk);
    for (let i = i0; i < b.idx.length; i++) {
      const k = b.idx[i] * 3;
      this.col.push(b.pos[k], b.pos[k + 1], b.pos[k + 2]);
    }
  }

  o(opts) { return Object.assign({}, this.defaults, opts); }

  // collision-only geometry in the current local frame
  colTri(a, b, c) { this.colMat.push(this.colSurf || 'wood_raw'); for (const p of [a, b, c]) { _v.copy(p).applyMatrix4(this.M); this.col.push(_v.x, _v.y, _v.z); } }
  colQuad(a, b, c, d) { this.colTri(a, b, c); this.colTri(a, c, d); }
  colBox(cx, cy, cz, sx, sy, sz) {
    const h = [sx / 2, sy / 2, sz / 2];
    const P = (i) => V3(cx + (i & 1 ? h[0] : -h[0]), cy + (i & 2 ? h[1] : -h[1]), cz + (i & 4 ? h[2] : -h[2]));
    const f = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6]];
    for (const q of f) this.colQuad(P(q[0]), P(q[1]), P(q[2]), P(q[3]));
  }

  // world-space planar UV for a point/normal (meters)
  static worldUV(p, n) {
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (ay >= ax && ay >= az) return [p.x, p.z];
    if (ax >= az) return [p.z * Math.sign(n.x || 1) * -1, p.y];
    return [p.x * Math.sign(n.z || 1), p.y];
  }

  // ---------- planar polygon with holes ----------
  // frame: {o, u, v} (u,v unit, orthogonal); normal = u x v
  polygon(mat, frame, contour, holes = [], opts = {}) {
    opts = this.o(opts);
    const b = this.batch(mat, opts.lm);
    const n = new THREE.Vector3().crossVectors(frame.u, frame.v).normalize();
    const c2 = contour.map(p => new THREE.Vector2(p[0], p[1]));
    const h2 = holes.map(h => h.map(p => new THREE.Vector2(p[0], p[1])));
    const faces = THREE.ShapeUtils.triangulateShape(c2, h2);
    const all = c2.concat(...h2);
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const p of all) { minx = Math.min(minx, p.x); miny = Math.min(miny, p.y); maxx = Math.max(maxx, p.x); maxy = Math.max(maxy, p.y); }
    const v0 = b.pos.length / 3, i0 = b.idx.length;
    const col = opts.color;
    for (const p of all) {
      const wp = _t.copy(frame.o).addScaledVector(frame.u, p.x).addScaledVector(frame.v, p.y);
      let u = p.x + (opts.uo ?? 0), v = p.y + (opts.vo ?? 0);
      if (opts.uvWorld) { const w2 = wp.clone().applyMatrix4(this.M); const nn = n.clone().applyMatrix3(this.N); [u, v] = Builder.worldUV(w2, nn); }
      this.vert(b, wp, n, u, v, p.x - minx, p.y - miny, typeof col === 'function' ? col(wp) : col);
    }
    for (const f of faces) {
      const A = all[f[0]], B = all[f[1]], C = all[f[2]];
      const area = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
      if (area >= 0) b.idx.push(v0 + f[0], v0 + f[1], v0 + f[2]); else b.idx.push(v0 + f[0], v0 + f[2], v0 + f[1]);
    }
    const ch = this.chart(b, v0, maxx - minx, maxy - miny, opts, { o: frame.o.clone().applyMatrix4(this.M), u: frame.u.clone().transformDirection(this.M), v: frame.v.clone().transformDirection(this.M), minx, miny });
    if (opts.collide) this.pushCollision(b, i0);
    return ch;
  }

  // ---------- quad: o + s*U + t*V ----------
  quad(mat, o, U, Vv, opts = {}) {
    opts = this.o(opts);
    const b = this.batch(mat, opts.lm);
    const w = U.length(), h = Vv.length();
    const u = U.clone().normalize(), v = Vv.clone().normalize();
    const n = new THREE.Vector3().crossVectors(u, v).normalize();
    const segU = opts.segU ?? 1, segV = opts.segV ?? 1;
    const v0 = b.pos.length / 3, i0 = b.idx.length;
    const col = opts.color;
    for (let j = 0; j <= segV; j++) for (let i = 0; i <= segU; i++) {
      const s = i / segU * w, t = j / segV * h;
      const p = _t.copy(o).addScaledVector(u, s).addScaledVector(v, t);
      let uu = s + (opts.uo ?? 0), vv = t + (opts.vo ?? 0);
      if (opts.uvWorld !== false) {
        const wp = p.clone().applyMatrix4(this.M), wn = n.clone().applyMatrix3(this.N).normalize();
        [uu, vv] = Builder.worldUV(wp, wn);
      }
      if (opts.uvScale) { uu *= opts.uvScale; vv *= opts.uvScale; }
      this.vert(b, p, n, uu, vv, s, t, typeof col === 'function' ? col(p, s / w, t / h) : col);
    }
    for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
      const a = v0 + j * (segU + 1) + i, bb = a + 1, c = a + segU + 1, d = c + 1;
      b.idx.push(a, bb, d, a, d, c);
    }
    const ch = this.chart(b, v0, w, h, opts, { o: o.clone().applyMatrix4(this.M), u: u.clone().transformDirection(this.M), v: v.clone().transformDirection(this.M), minx: 0, miny: 0 });
    if (opts.collide) this.pushCollision(b, i0);
    return ch;
  }

  // ---------- axis-aligned (in local frame) box ----------
  // c = center, s = size. opts.skip = 'py,ny' etc.
  box(mat, cx, cy, cz, sx, sy, sz, opts = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const skip = opts.skip || '';
    const P = (x, y, z) => V3(cx + x, cy + y, cz + z);
    const out = {};
    if (!skip.includes('pz')) out.pz = this.quad(mat, P(-hx, -hy, hz), V3(sx, 0, 0), V3(0, sy, 0), opts);
    if (!skip.includes('nz')) out.nz = this.quad(mat, P(hx, -hy, -hz), V3(-sx, 0, 0), V3(0, sy, 0), opts);
    if (!skip.includes('px')) out.px = this.quad(mat, P(hx, -hy, hz), V3(0, 0, -sz), V3(0, sy, 0), opts);
    if (!skip.includes('nx')) out.nx = this.quad(mat, P(-hx, -hy, -hz), V3(0, 0, sz), V3(0, sy, 0), opts);
    if (!skip.includes('py')) out.py = this.quad(mat, P(-hx, hy, hz), V3(sx, 0, 0), V3(0, 0, -sz), opts);
    if (!skip.includes('ny')) out.ny = this.quad(mat, P(-hx, -hy, -hz), V3(sx, 0, 0), V3(0, 0, sz), opts);
    return out;
  }
  // box from min/max corners
  boxMM(mat, x0, y0, z0, x1, y1, z1, opts) {
    return this.box(mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts);
  }

  // ---------- extruded polyline strip ----------
  // pts: Vector3[] (local), ext: Vector3 extrusion. Smooth normals unless opts.flat
  strip(mat, pts, ext, opts = {}) {
    opts = this.o(opts);
    const b = this.batch(mat, opts.lm);
    const h = ext.length();
    const ed = ext.clone().normalize();
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const segV = opts.segV ?? 1;
    const v0 = b.pos.length / 3, i0 = b.idx.length;
    const nrm = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)];
      const tan = c.clone().sub(a).normalize();
      const n = new THREE.Vector3().crossVectors(tan, ed).normalize();
      if (opts.flip) n.negate();
      nrm.push(n);
    }
    const col = opts.color;
    const emit = (i, j, n) => {
      const t = j / segV * h;
      const p = pts[i].clone().addScaledVector(ed, t);
      return this.vert(b, p, n, L[i] + (opts.uo ?? 0), t + (opts.vo ?? 0), L[i], t, typeof col === 'function' ? col(p) : col);
    };
    if (opts.flat) {
      for (let i = 0; i < pts.length - 1; i++) {
        const tan = pts[i + 1].clone().sub(pts[i]).normalize();
        const n = new THREE.Vector3().crossVectors(tan, ed).normalize(); if (opts.flip) n.negate();
        for (let j = 0; j < segV; j++) {
          const a = emit(i, j, n), bb = emit(i + 1, j, n), c = emit(i, j + 1, n), d = emit(i + 1, j + 1, n);
          if (opts.flip) b.idx.push(a, d, bb, a, c, d); else b.idx.push(a, bb, d, a, d, c);
        }
      }
    } else {
      for (let j = 0; j <= segV; j++) for (let i = 0; i < pts.length; i++) emit(i, j, nrm[i]);
      const R = pts.length;
      for (let j = 0; j < segV; j++) for (let i = 0; i < R - 1; i++) {
        const a = v0 + j * R + i, bb = a + 1, c = a + R, d = c + 1;
        if (opts.flip) b.idx.push(a, d, bb, a, c, d); else b.idx.push(a, bb, d, a, d, c);
      }
    }
    const ch = this.chart(b, v0, L[L.length - 1], h, opts);
    if (opts.collide) this.pushCollision(b, i0);
    return ch;
  }

  // ---------- vertical cylinder / prism ----------
  cylinder(mat, cx, y0, cz, r, h, seg = 12, opts = {}) {
    const pts = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2 + (opts.phase ?? 0);
      pts.push(V3(cx + Math.cos(a) * r, y0, cz - Math.sin(a) * r));
    }
    // tangent x up points outward for this ordering
    this.strip(mat, pts, V3(0, h, 0), Object.assign({}, opts, { flat: opts.flat ?? (seg <= 8) }));
    if (opts.caps) {
      const top = []; for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2 + (opts.phase ?? 0); top.push([Math.cos(a) * r, Math.sin(a) * r]); }
      this.polygon(mat, { o: V3(cx, y0 + h, cz), u: V3(1, 0, 0), v: V3(0, 0, -1) }, top, [], opts);
      if (opts.caps === 2) this.polygon(mat, { o: V3(cx, y0, cz), u: V3(1, 0, 0), v: V3(0, 0, 1) }, top.map(p => [p[0], -p[1]]).reverse(), [], opts);
    }
  }

  // ---------- tube along a path (probe lit by default) ----------
  tube(mat, path, r, seg = 6, opts = {}) {
    opts = this.o(Object.assign({ lm: false, collide: false }, opts));
    path = path.filter((p, i) => !i || p.distanceToSquared(path[i - 1]) > 1e-10); if (path.length < 2) return;
    const b = this.batch(mat, opts.lm);
    const v0 = b.pos.length / 3;
    const col = opts.color;
    let prevN = null;
    const rings = [];
    for (let i = 0; i < path.length; i++) {
      const a = path[Math.max(0, i - 1)], c = path[Math.min(path.length - 1, i + 1)];
      const tan = c.clone().sub(a).normalize();
      let nrm;
      if (!prevN) { nrm = Math.abs(tan.y) < 0.9 ? V3(0, 1, 0) : V3(1, 0, 0); nrm = nrm.sub(tan.clone().multiplyScalar(nrm.dot(tan))).normalize(); }
      else { nrm = prevN.clone().sub(tan.clone().multiplyScalar(prevN.dot(tan))).normalize(); }
      prevN = nrm;
      const bin = new THREE.Vector3().crossVectors(tan, nrm);
      const rr = typeof r === 'function' ? r(i / (path.length - 1)) : r;
      rings.push([path[i], nrm, bin, rr]);
    }
    let L = 0;
    for (let i = 0; i < rings.length; i++) {
      if (i) L += path[i].distanceTo(path[i - 1]);
      const [p, nrm, bin, rr] = rings[i];
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const d = nrm.clone().multiplyScalar(Math.cos(a)).addScaledVector(bin, Math.sin(a));
        this.vert(b, p.clone().addScaledVector(d, rr), d, k / seg * rr * 6.28, L, 0, 0, typeof col === 'function' ? col(p) : col);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) {
      const a = v0 + i * (seg + 1) + k, bb = a + 1, c = a + seg + 1, d = c + 1;
      b.idx.push(a, c, d, a, d, bb);
    }
  }

  // ---------- raw mesh in local space ----------
  mesh(mat, positions, normals, uvs, indices, opts = {}) {
    opts = this.o(Object.assign({ lm: false }, opts));
    const b = this.batch(mat, opts.lm);
    const v0 = b.pos.length / 3, i0 = b.idx.length;
    const col = opts.color;
    for (let i = 0; i < positions.length / 3; i++) {
      const p = V3(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
      const n = V3(normals[3 * i], normals[3 * i + 1], normals[3 * i + 2]);
      this.vert(b, p, n, uvs ? uvs[2 * i] : 0, uvs ? uvs[2 * i + 1] : 0, 0, 0, typeof col === 'function' ? col(p, i) : col);
    }
    for (const i of indices) b.idx.push(v0 + i);
    if (opts.collide) this.pushCollision(b, i0);
  }

  // add a THREE.BufferGeometry (non-indexed or indexed) in local space
  geo(mat, g, opts = {}) {
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const uv = g.attributes.uv ? g.attributes.uv.array : null;
    let idx = g.index ? Array.from(g.index.array) : [...Array(p.length / 3).keys()];
    if (opts.uvScale && uv) { const u2 = new Float32Array(uv.length); for (let i = 0; i < uv.length; i++) u2[i] = uv[i] * opts.uvScale; this.mesh(mat, p, n, u2, idx, opts); }
    else this.mesh(mat, p, n, uv, idx, opts);
  }

  // ---------- decal quad lying on a lightmapped host chart ----------
  // uv: [u0,v0,u1,v1] texture coordinates (e.g. atlas cell); host: chart
  decal(mat, host, o, U, Vv, uv = [0, 0, 1, 1], opts = {}) {
    const b = this.batch(mat + (opts.probe ? '' : '#d'), !opts.probe);
    b.decal = true; b.baseMat = mat;
    const n = new THREE.Vector3().crossVectors(U, Vv).normalize();
    const off = n.clone().multiplyScalar(opts.offset ?? 0.004);
    const v0 = b.pos.length / 3;
    const c = opts.color || [1, 1, 1, 0];
    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
    const wps = [];
    for (const [s, t] of corners) {
      const p = o.clone().addScaledVector(U, s).addScaledVector(Vv, t).add(off);
      this.vert(b, p, n, uv[0] + (uv[2] - uv[0]) * s, uv[1] + (uv[3] - uv[1]) * t, 0, 0, c);
      wps.push(p.clone().applyMatrix4(this.M));
    }
    b.idx.push(v0, v0 + 1, v0 + 3, v0, v0 + 3, v0 + 2);
    if (!opts.probe) (this.decalFix ||= []).push({ b, v0, wps, host });
  }

  // ---------- photoscanned model instance ----------
  // o: x y z ry rx rz s tint collide('box' | false) shrink far(draw distance) bake
  model(id, o = {}) {
    const md = this.lib && this.lib.models[id];
    if (!md) { if (this.lib && !this.lenient) throw new Error('unknown model ' + id); return null; }
    const s = o.s ?? 1;
    this.pushTRS(o.x ?? 0, o.y ?? 0, o.z ?? 0, o.ry ?? 0, o.rx ?? 0, o.rz ?? 0, 1);
    const sc = Array.isArray(s) ? s : [s, s, s];
    this.push(new THREE.Matrix4().makeScale(...sc));
    this.models.push({ id, m: this.M.toArray(), tint: o.tint || [1, 1, 1], far: o.far || (md.plant ? 45 : Math.max(40, Math.hypot(md.max[0] - md.min[0], md.max[1] - md.min[1], md.max[2] - md.min[2]) * 75 * Math.max(...sc))), bake: o.bake ?? !md.plant });
    if (!md.plant && o.collide !== false) {
      const k = o.shrink ?? 0.94, c = [0, 1, 2].map(i => (md.min[i] + md.max[i]) / 2), d = [0, 1, 2].map(i => (md.max[i] - md.min[i]) * k);
      const keep = this.colSurf; this.colSurf = o.surf || 'wood_raw';
      this.colBox(...c, ...d); this.colSurf = keep;
    }
    this.pop(); this.pop();
    return md;
  }

  // ---------- lightmap atlas packing ----------
  pack(texelsPerMeter = 10, atlasW = 2048, pad = 2) {
    const items = this.charts.map(c => {
      const d = texelsPerMeter * c.density;
      const pw = Math.max(2, Math.ceil(c.w * d)) + pad * 2, ph = Math.max(2, Math.ceil(c.h * d)) + pad * 2;
      return { c, d, pw, ph };
    });
    items.sort((a, b) => b.ph - a.ph || b.pw - a.pw);
    let x = 0, y = 0, rowH = 0;
    for (const it of items) {
      if (it.pw > atlasW) throw new Error('chart too wide ' + it.pw);
      if (x + it.pw > atlasW) { x = 0; y += rowH; rowH = 0; }
      it.x = x; it.y = y; x += it.pw; rowH = Math.max(rowH, it.ph);
    }
    const atlasH = Math.ceil((y + rowH) / 4) * 4;
    for (const it of items) {
      const { c, d } = it;
      const b = c.batch;
      for (let v = c.v0; v < c.v1; v++) {
        b.uv2[2 * v] = (it.x + pad + b.uv2[2 * v] * d) / atlasW;
        b.uv2[2 * v + 1] = (it.y + pad + b.uv2[2 * v + 1] * d) / atlasH;
      }
      c.atlas = { x: it.x + pad, y: it.y + pad, d, W: atlasW, H: atlasH };
    }
    this.atlas = { W: atlasW, H: atlasH, texels: items.reduce((s, i) => s + i.pw * i.ph, 0) };
    for (const d of this.decalFix || []) {
      d.wps.forEach((wp, k) => { const [u, v] = this.chartUV(d.host, wp); d.b.uv2[2 * (d.v0 + k)] = u; d.b.uv2[2 * (d.v0 + k) + 1] = v; });
    }
    return this.atlas;
  }

  // lightmap UV for a world point on a planar chart (for decals)
  chartUV(chart, wp) {
    if (!chart || !chart.plane || !chart.atlas) return [0, 0];
    const pl = chart.plane, a = chart.atlas;
    const d = wp.clone().sub(pl.o);
    const lx = d.dot(pl.u) - pl.minx, ly = d.dot(pl.v) - pl.miny;
    return [(a.x + lx * a.d) / a.W, (a.y + ly * a.d) / a.H];
  }
}

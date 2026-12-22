// Architectural helpers: thick walls with doors/windows, arches, stairs.
import * as THREE from '../../vendor/three.module.min.js';
import { V3 } from './builder.js';

// outline of an opening in wall coords (s, y), CCW
export function openingOutline(o, segs = 14) {
  if (o.arch) {
    const r = (o.s1 - o.s0) / 2, sc = (o.s0 + o.s1) / 2;
    const pts = [[o.s0, o.y0], [o.s1, o.y0]];
    for (let i = 0; i <= segs; i++) { const a = (i / segs) * Math.PI; pts.push([sc + Math.cos(a) * r, o.spring + Math.sin(a) * r]); }
    return pts;
  }
  return [[o.s0, o.y0], [o.s1, o.y0], [o.s1, o.y1], [o.s0, o.y1]];
}

// A planar wall: plane origin o, horizontal unit u (normal = u x up).
// Spans s0..s1 along u and y0..y1. openings: [{s0,s1,y0,y1,arch?,spring?}]
// walkable floor across the thickness of a wall under a door opening
export function threshold(B, mat, a, along, ext) {
  const up = new THREE.Vector3().crossVectors(along, ext).y > 0;
  if (up) B.quad(mat, a, along, ext, { lm: false, collide: true });
  else B.quad(mat, a.clone().add(along), along.clone().negate(), ext, { lm: false, collide: true });
}

// opts.thick -> reveals extruded backwards; opts.top -> custom top edge [[s,y],...] from s1 to s0
// opts.back -> material for back face (else none); opts.backDensity
export function wall(B, mat, o, u, s0, s1, y0, y1, openings = [], opts = {}) {
  const v = V3(0, 1, 0);
  const n = new THREE.Vector3().crossVectors(u, v).normalize();
  const frame = { o: o.clone(), u: u.clone(), v };
  const notches = openings.filter(p => p.y0 <= y0 + 1e-4).sort((a, b) => a.s0 - b.s0);
  const holes = openings.filter(p => p.y0 > y0 + 1e-4).map(p => openingOutline(p));
  const contour = [[s0, y0]];
  for (const p of notches) {
    const top = p.arch ? null : p.y1;
    contour.push([p.s0, y0]);
    if (p.arch) {
      const ol = openingOutline(p);
      // left side up, arc from left to right (reverse order of outline arc)
      const arc = ol.slice(2).reverse();
      for (const q of arc) contour.push(q);
    } else { contour.push([p.s0, top], [p.s1, top]); }
    contour.push([p.s1, y0]);
  }
  contour.push([s1, y0]);
  if (opts.top) for (const q of opts.top) contour.push(q);
  else contour.push([s1, y1], [s0, y1]);
  const chart = B.polygon(mat, frame, contour, holes, opts);
  const T = opts.thick || 0;
  if (T > 0) {
    const toW = (s, y) => o.clone().addScaledVector(u, s).addScaledVector(v, y);
    const ext = n.clone().multiplyScalar(-T);
    const rmat = opts.reveal || mat;
    for (const p of openings) {
      let ol = openingOutline(p);
      let pts;
      if (p.y0 <= y0 + 1e-4) {
        // notch: left side up, top, right side down (no sill)
        const arcOrTop = ol.slice(2); // right->left over the top
        pts = [[p.s1, y0], ...arcOrTop, [p.s0, y0]];
        if (y0 < 0.05) threshold(B, opts.sill || 'concrete', toW(p.s0, y0 + 0.004), u.clone().multiplyScalar(p.s1 - p.s0), ext);
      } else pts = ol.concat([ol[0]]);
      B.strip(rmat, pts.map(([s, y]) => toW(s, y)), ext, { flat: true, density: opts.revealDensity ?? 1, collide: opts.collide ?? true });
    }
    if (opts.back) {
      const bo = o.clone().add(ext);
      const bframe = { o: bo, u: u.clone().negate(), v };
      const mir = (pts) => pts.map(([s, y]) => [-s, y]);
      B.polygon(opts.back, bframe, mir(contour), holes.map(mir), Object.assign({}, opts, { density: opts.backDensity ?? 0.3 }));
    }
  }
  return chart;
}

// straight stair: steps rising along dir (unit horizontal), starting at p0 (bottom front edge center)
export function stair(B, mat, p0, dir, width, steps, rise, run, opts = {}) {
  const side = new THREE.Vector3(-dir.z, 0, dir.x); // left of dir
  const out = [];
  for (let k = 1; k <= steps; k++) {
    const c = p0.clone().addScaledVector(dir, (k - 0.5) * run);
    const h = k * rise;
    const m = new THREE.Matrix4().makeBasis(dir, V3(0, 1, 0), side).setPosition(c.x, p0.y, c.z);
    B.push(m);
    // local: x along dir, y up, z = side
    B.box(mat, 0, h / 2, 0, run, h, width, { skip: (opts.skip || '') + 'ny,px', density: opts.density ?? 1 });
    B.pop();
    out.push(h);
  }
  return out;
}

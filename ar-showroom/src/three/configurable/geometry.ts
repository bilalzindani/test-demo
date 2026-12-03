import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Axis = 'x' | 'y' | 'z';
export type Vec3 = [number, number, number];

/** A material plus the real-world size of one texture tile, used to lay out UVs in metres. */
export interface Finish {
  material: THREE.Material;
  /** Metres covered by one texture repeat [U, V]; null when the material has no tiled texture. */
  tile: [number, number] | null;
}

const AXIS_INDEX: Record<Axis, number> = { x: 0, y: 1, z: 2 };

/**
 * Real-scale "box projection" UVs: every triangle is mapped from the plane it faces most, in metres
 * divided by the texture's tile size, so a 30 cm fabric repeat is 30 cm on every part of the product.
 * `grain` is the axis the texture's V direction (wood grain, weave) follows on side faces.
 * Returns a non-indexed geometry (shared vertices across a projection seam must be split anyway).
 */
export function projectUVs(
  geometry: THREE.BufferGeometry,
  tile: [number, number],
  grain: Axis = 'y',
  attribute: 'uv' | 'uv1' = 'uv',
  offset: [number, number] = [0, 0],
): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const e = new THREE.Vector3();
  const coords = [0, 0, 0];
  const gi = AXIS_INDEX[grain];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(e.subVectors(c, a));
    const abs = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const dominant = abs[0] >= abs[1] && abs[0] >= abs[2] ? 0 : abs[1] >= abs[2] ? 1 : 2;
    let uAxis: number;
    let vAxis: number;
    if (dominant === gi) {
      // Face looking along the grain (end grain, top of a weave): use the two remaining axes.
      if (gi === 1) {
        uAxis = 0;
        vAxis = 2;
      } else {
        uAxis = 2 - gi;
        vAxis = 1;
      }
    } else {
      vAxis = gi;
      uAxis = 3 - dominant - gi;
    }
    for (let k = 0; k < 3; k++) {
      coords[0] = pos.getX(i + k);
      coords[1] = pos.getY(i + k);
      coords[2] = pos.getZ(i + k);
      uv[(i + k) * 2] = coords[uAxis] / tile[0] + offset[0];
      uv[(i + k) * 2 + 1] = coords[vAxis] / tile[1] + offset[1];
    }
  }
  g.setAttribute(attribute, new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Planar top-down UVs normalised to the footprint (0..1), e.g. for a rug pattern. */
export function footprintUVs(
  geometry: THREE.BufferGeometry,
  width: number,
  depth: number,
  attribute: 'uv' | 'uv1' = 'uv1',
): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / width + 0.5;
    uv[i * 2 + 1] = 0.5 - pos.getZ(i) / depth;
  }
  geometry.setAttribute(attribute, new THREE.BufferAttribute(uv, 2));
  return geometry;
}

export interface PartOptions {
  /** Corner rounding in metres (clamped to half the smallest side). 0 = sharp box. */
  radius?: number;
  segments?: number;
  grain?: Axis;
  /** Shifts the texture so repeated parts don't show the identical patch. */
  uvOffset?: [number, number];
}

function finishGeometry(geometry: THREE.BufferGeometry, finish: Finish, opts: PartOptions): THREE.BufferGeometry {
  return finish.tile ? projectUVs(geometry, finish.tile, opts.grain ?? 'y', 'uv', opts.uvOffset) : geometry;
}

function mesh(name: string, geometry: THREE.BufferGeometry, finish: Finish): THREE.Mesh {
  const m = new THREE.Mesh(geometry, finish.material);
  m.name = name;
  return m;
}

/** A (rounded) box that occupies exactly the region [min, max], in the parent's coordinates. */
export function box(name: string, min: Vec3, max: Vec3, finish: Finish, opts: PartOptions = {}): THREE.Mesh {
  const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  if (size.some((s) => s <= 0)) throw new Error(`${name}: empty box`);
  const radius = Math.min(opts.radius ?? 0.002, Math.min(...size) / 2);
  const geometry =
    radius > 0.0005
      ? new RoundedBoxGeometry(size[0], size[1], size[2], opts.segments ?? 3, radius)
      : new THREE.BoxGeometry(size[0], size[1], size[2]);
  geometry.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  return mesh(name, finishGeometry(geometry, finish, opts), finish);
}

/** Vertical (optionally tapered) cylinder standing at (x, z) between heights y0 and y1. */
export function cylinder(
  name: string,
  x: number,
  z: number,
  y0: number,
  y1: number,
  radiusTop: number,
  radiusBottom: number,
  finish: Finish,
  opts: PartOptions & { radialSegments?: number } = {},
): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, y1 - y0, opts.radialSegments ?? 28);
  geometry.translate(x, (y0 + y1) / 2, z);
  return mesh(name, finishGeometry(geometry, finish, opts), finish);
}

/** Disc/slab with a softened top edge: a lathe profile, so the rim catches light like a real table top. */
export function roundSlab(
  name: string,
  radius: number,
  y0: number,
  y1: number,
  finish: Finish,
  opts: PartOptions & { bevel?: number; segments?: number } = {},
): THREE.Mesh {
  const bevel = Math.min(opts.bevel ?? 0.004, (y1 - y0) / 2, radius / 4);
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, y0), new THREE.Vector2(radius - bevel, y0)];
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    pts.push(new THREE.Vector2(radius - bevel + Math.sin(t) * bevel, y0 + bevel - Math.cos(t) * bevel));
  }
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    pts.push(new THREE.Vector2(radius - bevel + Math.cos(t) * bevel, y1 - bevel + Math.sin(t) * bevel));
  }
  pts.push(new THREE.Vector2(0, y1));
  const geometry = new THREE.LatheGeometry(pts, opts.segments ?? 96);
  return mesh(name, finishGeometry(geometry, finish, { grain: 'x', ...opts }), finish);
}

/** Leg helper: positions of four legs inset from the corners of a rectangle centred on the origin. */
export function cornerPoints(width: number, depth: number, insetX: number, insetZ = insetX): [number, number][] {
  const x = width / 2 - insetX;
  const z = depth / 2 - insetZ;
  return [
    [-x, -z],
    [x, -z],
    [-x, z],
    [x, z],
  ];
}

export function group(name: string, children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  for (const c of children) g.add(c);
  return g;
}

import * as THREE from 'three';
import type { Dimensions } from '../utils/units';
import type { Placement } from '../data/types';

export type DimensionKey = 'width' | 'depth' | 'height';

export interface DimensionLabelAnchor {
  key: DimensionKey;
  /** Position of the label in the guide group's local space. */
  position: THREE.Vector3;
  meters: number;
}

export interface DimensionGuides {
  group: THREE.Group;
  labels: DimensionLabelAnchor[];
  dispose(): void;
}

export interface DimensionStyle {
  color: THREE.ColorRepresentation;
  /** Line thickness in metres. */
  thickness: number;
  /** Gap between the object and the guide lines, metres. */
  offset: number;
  /** Draw on top of everything (AR) or depth-tested (viewer). */
  onTop: boolean;
}

const DEFAULT_STYLE: DimensionStyle = { color: '#1c1b19', thickness: 0.004, offset: 0.06, onTop: false };

/**
 * Measurement lines with end ticks around an object's bounding box:
 *  width along the front edge, depth along the right edge (both on the floor),
 *  height up the front-right corner. For wall items, width runs below the item.
 * The group shares the object's local frame (origin at the floor/wall contact point).
 */
export function createDimensionGuides(
  dims: Dimensions,
  placement: Placement,
  style: Partial<DimensionStyle> = {},
): DimensionGuides {
  const s = { ...DEFAULT_STYLE, ...style };
  const group = new THREE.Group();
  group.name = 'dimension-guides';
  group.userData.ignoreBounds = true;

  const material = new THREE.MeshBasicMaterial({
    color: s.color,
    toneMapped: false,
    depthTest: !s.onTop,
    depthWrite: false,
    transparent: true,
    opacity: 0.95,
  });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const t = s.thickness;
  const tick = Math.max(0.03, Math.min(0.06, Math.max(dims.width, dims.depth, dims.height) * 0.04));

  const segment = (from: THREE.Vector3, to: THREE.Vector3) => {
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const dir = to.clone().sub(from);
    const len = dir.length();
    const mesh = new THREE.Mesh(unit, material);
    mesh.position.copy(mid);
    // Align the box's X axis with the segment.
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
    mesh.scale.set(len, t, t);
    mesh.renderOrder = 10;
    mesh.userData.ignoreBounds = true;
    mesh.castShadow = false;
    group.add(mesh);
  };

  const line = (a: THREE.Vector3, b: THREE.Vector3, tickDir: THREE.Vector3) => {
    segment(a, b);
    const half = tickDir.clone().multiplyScalar(tick / 2);
    segment(a.clone().sub(half), a.clone().add(half));
    segment(b.clone().sub(half), b.clone().add(half));
  };

  const { width: w, depth: d, height: h } = dims;
  const o = s.offset;
  const labels: DimensionLabelAnchor[] = [];
  const lift = 0.003;

  if (placement === 'wall') {
    // Origin is the back-centre; the object spans y ∈ [-h/2, h/2], z ∈ [0, d].
    const y0 = -h / 2 - o;
    line(new THREE.Vector3(-w / 2, y0, d), new THREE.Vector3(w / 2, y0, d), new THREE.Vector3(0, 1, 0));
    labels.push({ key: 'width', position: new THREE.Vector3(0, y0, d), meters: w });
    const x0 = w / 2 + o;
    line(new THREE.Vector3(x0, -h / 2, d), new THREE.Vector3(x0, h / 2, d), new THREE.Vector3(1, 0, 0));
    labels.push({ key: 'height', position: new THREE.Vector3(x0, 0, d), meters: h });
    if (d > 0.04) {
      line(new THREE.Vector3(x0, -h / 2 - o, 0), new THREE.Vector3(x0, -h / 2 - o, d), new THREE.Vector3(1, 0, 0));
      labels.push({ key: 'depth', position: new THREE.Vector3(x0, -h / 2 - o, d / 2), meters: d });
    }
  } else {
    const zf = d / 2 + o;
    const xr = w / 2 + o;
    line(new THREE.Vector3(-w / 2, lift, zf), new THREE.Vector3(w / 2, lift, zf), new THREE.Vector3(0, 0, 1));
    labels.push({ key: 'width', position: new THREE.Vector3(0, lift, zf), meters: w });
    line(new THREE.Vector3(xr, lift, -d / 2), new THREE.Vector3(xr, lift, d / 2), new THREE.Vector3(1, 0, 0));
    labels.push({ key: 'depth', position: new THREE.Vector3(xr, lift, 0), meters: d });
    if (h > 0.03) {
      line(new THREE.Vector3(xr, 0, zf), new THREE.Vector3(xr, h, zf), new THREE.Vector3(1, 0, -1).normalize());
      labels.push({ key: 'height', position: new THREE.Vector3(xr, h / 2, zf), meters: h });
    }
  }

  return {
    group,
    labels,
    dispose() {
      unit.dispose();
      material.dispose();
    },
  };
}

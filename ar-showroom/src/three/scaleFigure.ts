import * as THREE from 'three';

/** Height of the reference figure. 1.75 m is close to the average adult height. */
export const FIGURE_HEIGHT = 1.75;

/**
 * Flat, stylised person silhouette standing on y = 0 and facing +Z. It is placed next to furniture in
 * the 3D viewer, so its size is obvious at a glance even without AR.
 */
export function createScaleFigure(): THREE.Group {
  // Right half outline (x ≥ 0), from crotch → foot → up the outside → shoulder → neck.
  const right: [number, number][] = [
    [0.0, 0.83],
    [0.035, 0.45],
    [0.045, 0.06],
    [0.055, 0.0],
    [0.15, 0.0],
    [0.145, 0.05],
    [0.13, 0.45],
    [0.165, 0.9],
    [0.15, 1.04],
    [0.165, 1.24],
    [0.175, 1.18],
    [0.19, 0.86],
    [0.2, 0.78],
    [0.235, 0.77],
    [0.25, 0.83],
    [0.24, 1.2],
    [0.225, 1.38],
    [0.19, 1.44],
    [0.08, 1.475],
    [0.048, 1.5],
    [0.045, 1.545],
  ];
  const shape = new THREE.Shape();
  shape.moveTo(right[0][0], right[0][1]);
  for (let i = 1; i < right.length; i++) shape.lineTo(right[i][0], right[i][1]);
  // Head: circle reaching exactly FIGURE_HEIGHT.
  const r = 0.105;
  const cy = FIGURE_HEIGHT - r;
  const start = Math.atan2(1.545 - cy, 0.045);
  const end = Math.PI - start;
  shape.absarc(0, cy, r, start, end, false);
  for (let i = right.length - 1; i >= 1; i--) shape.lineTo(-right[i][0], right[i][1]);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geometry.translate(0, 0.004, -0.006); // bevel grows the outline by 4 mm; keep feet on the floor
  const material = new THREE.MeshStandardMaterial({ color: '#c9c2b6', roughness: 0.85, metalness: 0 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.name = 'scale-figure';

  const group = new THREE.Group();
  group.add(mesh);
  group.userData.dispose = () => {
    geometry.dispose();
    material.dispose();
  };
  return group;
}

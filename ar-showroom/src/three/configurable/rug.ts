import * as THREE from 'three';
import type { Selection } from '../../data/types';
import { RUG_SIZES, rugDimensions } from '../../data/madeToMeasure';
import { footprintUVs, group, projectUVs } from './geometry';
import type { FinishLibrary } from './finishes';

/**
 * Flat-woven rug, 12 mm thick, with softly rounded edges. Long side runs left-right (X).
 * uv  = real-scale weave (metres / tile), uv1 = footprint 0..1 for printed/woven patterns.
 */
export async function buildRug(sel: Selection, lib: FinishLibrary): Promise<THREE.Group> {
  const { width: W, depth: D, height: T } = rugDimensions(sel);
  const size = RUG_SIZES[sel.size] ?? RUG_SIZES['160x230'];
  const finish = await lib.rug(sel.style, { width: W, depth: D, round: size.round });

  let geometry: THREE.BufferGeometry;
  if (size.round) {
    // Lathe with a rounded rim: Ø exactly W, 12 mm high.
    const r = W / 2;
    const e = T / 2;
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(r - e, 0)];
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI / 2 + (i / 8) * Math.PI;
      pts.push(new THREE.Vector2(r - e + Math.cos(a) * e, e + Math.sin(a) * e));
    }
    pts.push(new THREE.Vector2(0, T));
    geometry = new THREE.LatheGeometry(pts, 160);
  } else {
    const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
    geometry = new RoundedBoxGeometry(W, T, D, 3, T / 2);
    geometry.translate(0, T / 2, 0);
  }
  geometry = finish.tile ? projectUVs(geometry, finish.tile, 'y', 'uv') : geometry.index ? geometry.toNonIndexed() : geometry;
  footprintUVs(geometry, W, D, 'uv1');
  if (!finish.tile && !geometry.getAttribute('uv')) {
    geometry.setAttribute('uv', (geometry.getAttribute('uv1') as THREE.BufferAttribute).clone());
  }

  const rug = new THREE.Mesh(geometry, finish.material);
  rug.name = 'rug';
  rug.userData.isRug = true; // receives shadows from furniture placed on it; never casts
  return group('rug', [rug]);
}

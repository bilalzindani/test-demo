import type * as THREE from 'three';
import type { BuilderId, Selection } from '../../data/types';

// Placeholder, replaced by the parametric builders.
export async function buildConfigurable(builder: BuilderId, _selection: Selection): Promise<THREE.Object3D> {
  throw new Error(`Builder ${builder} not implemented yet`);
}

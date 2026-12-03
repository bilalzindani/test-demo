import type * as THREE from 'three';
import { parseGLB } from '../three/loader';
import { getStudioModel } from './studioStore';

/**
 * Loads a Studio product's 3D model. The stored GLB is already normalised by the Studio
 * (true scale, front +Z, origin on the floor/wall), so it is used as is.
 */
export async function loadStudioObject(studioId: string): Promise<THREE.Object3D> {
  const glb = await getStudioModel(studioId);
  if (!glb) throw new Error('This model is no longer stored on this device.');
  const gltf = await parseGLB(glb.slice(0));
  return gltf.scene;
}

import * as THREE from 'three';
import type { Placement, Product, Selection } from '../data/types';
import type { Dimensions } from '../utils/units';
import { assetUrl } from '../utils/assets';
import { normalizeSelection } from '../data/madeToMeasure';
import { disposeObject, loadGLTF, localBounds } from './loader';

/**
 * A product turned into a 3D object, ready for the viewer, AR and USDZ export.
 * Conventions (shared with glTF, WebXR, Quick Look and Scene Viewer):
 *   units = metres, +Y up, front faces +Z,
 *   origin = floor contact point (bottom centre), or back centre for wall items.
 */
export interface BuiltModel {
  object: THREE.Group;
  dimensions: Dimensions;
  placement: Placement;
  dispose(): void;
}

export function measure(object: THREE.Object3D): Dimensions {
  const size = localBounds(object).getSize(new THREE.Vector3());
  return { width: size.x, depth: size.z, height: size.y };
}

export async function buildProductModel(
  product: Product,
  selection: Selection = {},
  onProgress?: (fraction: number) => void,
): Promise<BuiltModel> {
  const object = new THREE.Group();
  object.name = product.id;
  let owned = false;

  if (product.kind === 'model') {
    const gltf = await loadGLTF(assetUrl(product.model), onProgress);
    object.add(gltf.scene.clone(true));
  } else if (product.kind === 'configurable') {
    const { buildConfigurable } = await import('./configurable');
    object.add(await buildConfigurable(product.builder, normalizeSelection(product, selection)));
    owned = true;
    onProgress?.(1);
  } else {
    const { loadStudioObject } = await import('../studio/studioModels');
    object.add(await loadStudioObject(product.studioId));
    owned = true; // parsed fresh for every use, so free it with the model
    onProgress?.(1);
  }

  object.traverse((o) => {
    o.userData.productId = product.id;
  });

  return {
    object,
    dimensions: measure(object),
    placement: product.placement,
    dispose: () => {
      if (owned) disposeObject(object);
    },
  };
}

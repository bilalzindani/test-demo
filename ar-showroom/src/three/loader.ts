import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
// The glTF-only Draco decoder that ships with three.js: always matches the installed DRACOLoader,
// and the build gives it a content-hashed URL, so browsers can cache it for good.
import dracoWasmUrl from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import dracoWrapperUrl from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';

let gltfLoader: GLTFLoader | undefined;
let dracoLoader: DRACOLoader | undefined;

/** Shared Draco decoder (WebAssembly, in a worker). */
export function getDracoLoader(): DRACOLoader {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath({ js: dracoWrapperUrl, wasm: dracoWasmUrl });
  }
  return dracoLoader;
}

export function getGLTFLoader(): GLTFLoader {
  if (!gltfLoader) {
    gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(getDracoLoader());
  }
  return gltfLoader;
}

const cache = new Map<string, Promise<GLTF>>();

/** Loads (and caches) a glTF/GLB. Returned scenes are shared: clone before adding to a scene. */
export function loadGLTF(url: string, onProgress?: (fraction: number) => void): Promise<GLTF> {
  let promise = cache.get(url);
  if (!promise) {
    promise = getGLTFLoader().loadAsync(url, (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    });
    promise.catch(() => cache.delete(url));
    cache.set(url, promise);
  } else if (onProgress) {
    promise.then(() => onProgress(1)).catch(() => undefined);
  }
  return promise;
}

export function parseGLB(data: ArrayBuffer): Promise<GLTF> {
  return getGLTFLoader().parseAsync(data, '');
}

/** Shadows and texture quality settings shared by the viewer and AR. */
export function prepareForRendering(root: THREE.Object3D, maxAnisotropy = 8): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of materials) {
      const std = m as THREE.MeshStandardMaterial;
      for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap]) {
        if (tex && tex.anisotropy < maxAnisotropy) {
          tex.anisotropy = maxAnisotropy;
          tex.needsUpdate = true;
        }
      }
    }
  });
}

/** Dispose geometries/materials/textures of an object tree (skip shared, cached assets). */
export function disposeObject(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of materials) {
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) textures.add(value);
      m.dispose();
    }
  });
  textures.forEach((t) => {
    if (!t.userData.shared) t.dispose();
  });
}

/**
 * Exact bounding box of `root` in its own local frame (ignores root's own transform).
 * Vertex-precise, so rotated parts don't inflate the reported size.
 */
export function localBounds(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  const inverse = new THREE.Matrix4();
  root.updateWorldMatrix(true, true);
  inverse.copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || obj.userData.ignoreBounds || !isVisibleChain(obj, root)) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    m.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m));
  });
  return box;
}

function isVisibleChain(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = obj; o && o !== root; o = o.parent) if (!o.visible) return false;
  return true;
}

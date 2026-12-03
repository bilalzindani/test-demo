import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Placement } from '../data/types';
import type { Dimensions } from '../utils/units';
import { getDracoLoader, localBounds } from '../three/loader';
import { measure, type BuiltModel } from '../three/modelFactory';
import { ProductViewer } from '../three/viewer';

/**
 * Studio: turns any glTF/GLB (from a 3D artist, a phone scanning app or a photo-to-3D service)
 * into a true-scale, AR-ready product that follows the app's conventions:
 *   metres, +Y up, front facing +Z, origin at the floor contact point (or the back centre for wall items).
 */

export interface ImportedModel {
  /** The loaded scene. Never added to a scene directly: previews use clones. */
  source: THREE.Object3D;
  fileName: string;
  bytes: number;
  triangles: number;
  meshes: number;
  materials: number;
  textures: number;
  largestTexture: number;
  warnings: string[];
}

export const ACCEPTED_FILES = '.glb,.gltf,.bin,.png,.jpg,.jpeg,.webp';

function baseName(url: string): string {
  const clean = url.split(/[?#]/)[0];
  return decodeURIComponent(clean.slice(clean.lastIndexOf('/') + 1));
}

async function makeLoader(manager?: THREE.LoadingManager): Promise<GLTFLoader> {
  const loader = new GLTFLoader(manager);
  loader.setDRACOLoader(getDracoLoader());
  // gltfpack / glTF-Transform output is often meshopt-compressed.
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

/**
 * Reads a .glb, or a .gltf plus the files it references (.bin, textures), chosen together.
 */
export async function importModelFiles(files: File[]): Promise<ImportedModel> {
  const main = files.find((f) => /\.glb$/i.test(f.name)) ?? files.find((f) => /\.gltf$/i.test(f.name));
  if (!main) {
    const names = files.map((f) => f.name).join(', ');
    throw new Error(
      /\.(usdz|obj|fbx|stl|3ds|blend|skp|max)$/i.test(names)
        ? `“${names}” isn’t a glTF file. Export or convert it to GLB first (Blender, Reality Converter and most scanning apps can).`
        : 'Choose a .glb or .gltf file.',
    );
  }

  let gltf: GLTF;
  if (/\.glb$/i.test(main.name)) {
    const loader = await makeLoader();
    gltf = await loader.parseAsync(await main.arrayBuffer(), '');
  } else {
    const text = await main.text();
    let json: { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`“${main.name}” is not valid glTF (JSON could not be read).`);
    }
    const provided = new Map(files.map((f) => [f.name, f]));
    const needed = [...(json.buffers ?? []), ...(json.images ?? [])]
      .map((r) => r.uri)
      .filter((uri): uri is string => !!uri && !uri.startsWith('data:'))
      .map(baseName);
    const missing = [...new Set(needed.filter((n) => !provided.has(n)))];
    if (missing.length) {
      throw new Error(
        `This .gltf uses ${missing.length === 1 ? 'a separate file' : 'separate files'} that weren’t selected: ${missing.join(', ')}. ` +
          'Select all of its files together, or export it as a single .glb.',
      );
    }
    const urls = new Map([...provided].map(([name, f]) => [name, URL.createObjectURL(f)]));
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => (url.startsWith('data:') || url.startsWith('blob:') ? url : (urls.get(baseName(url)) ?? url)));
    try {
      const loader = await makeLoader(manager);
      gltf = await loader.parseAsync(text, '');
    } finally {
      urls.forEach((u) => URL.revokeObjectURL(u));
    }
  }

  const source = gltf.scene;
  // Lights and cameras from the file would fight the viewer's lighting.
  const remove: THREE.Object3D[] = [];
  source.traverse((o) => {
    if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera) remove.push(o);
  });
  remove.forEach((o) => o.removeFromParent());

  let triangles = 0;
  let meshes = 0;
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  source.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    meshes++;
    const g = mesh.geometry;
    triangles += Math.round((g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3);
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(m);
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
    }
  });
  if (meshes === 0) throw new Error('This file has no 3D geometry in it.');

  let largestTexture = 0;
  textures.forEach((t) => {
    const img = t.image as { width?: number; height?: number } | undefined;
    largestTexture = Math.max(largestTexture, img?.width ?? 0, img?.height ?? 0);
  });

  const warnings: string[] = [];
  if (triangles > 400_000)
    warnings.push(
      `Very detailed model (${triangles.toLocaleString()} triangles). Older phones may stutter in AR: aim for under 200,000.`,
    );
  if (largestTexture > 4096) warnings.push(`Textures up to ${largestTexture}px. They’ll be reduced to 2048px when you save.`);
  if (gltf.animations.length) warnings.push('Animations are not used: the product is shown in its resting pose.');

  return {
    source,
    fileName: main.name,
    bytes: files.reduce((n, f) => n + f.size, 0),
    triangles,
    meshes,
    materials: materials.size,
    textures: textures.size,
    largestTexture,
    warnings,
  };
}

/** A 3×3 rotation matrix (row-major) made only of 90° turns, so it stays exact. */
export type QuarterRotation = number[];
export const IDENTITY_ROTATION: QuarterRotation = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Adds a 90° turn about a world axis (as seen in the viewer) on top of the current orientation. */
export function turn(current: QuarterRotation, axis: 'x' | 'y' | 'z', quarterTurns: number): QuarterRotation {
  const m = new THREE.Matrix4().makeRotationAxis(
    new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0),
    (quarterTurns * Math.PI) / 2,
  );
  const r = toMatrix4(current).premultiply(m);
  const e = r.elements; // column-major
  return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]].map((v) => Math.round(v) + 0); // + 0 turns -0 into 0
}

function toMatrix4(r: QuarterRotation): THREE.Matrix4 {
  return new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
}

export interface StudioTransform {
  rotation: QuarterRotation;
  /** Scale along the final width (x), height (y) and depth (z) axes. */
  scale: [number, number, number];
  placement: Placement;
}

export interface StudioBuild {
  model: BuiltModel;
  /** Size after rotation, before scaling (in the file's own units). */
  base: Dimensions;
}

/**
 * Builds the normalised object: rotated, scaled to its real size and with the origin moved to the
 * floor contact point (bottom centre) or, for wall items, the centre of the back.
 * Shares geometry and materials with the source; only the node tree is new.
 */
export function buildStudioModel(imported: ImportedModel, t: StudioTransform): StudioBuild {
  const oriented = new THREE.Group();
  oriented.name = 'orientation';
  oriented.quaternion.setFromRotationMatrix(toMatrix4(t.rotation));
  oriented.add(imported.source.clone(true));

  const sized = new THREE.Group();
  sized.name = 'true-scale';
  sized.add(oriented);
  const b = localBounds(sized);
  const [sx, sy, sz] = t.scale;
  const cx = (b.min.x + b.max.x) / 2;
  const cy = (b.min.y + b.max.y) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  sized.scale.set(sx, sy, sz);
  if (t.placement === 'wall') sized.position.set(-sx * cx, -sy * cy, -sz * b.min.z);
  else sized.position.set(-sx * cx, -sy * b.min.y, -sz * cz);

  const object = new THREE.Group();
  object.name = 'studio-product';
  object.add(sized);

  return {
    model: { object, dimensions: measure(object), placement: t.placement, dispose: () => undefined },
    base: { width: b.max.x - b.min.x, height: b.max.y - b.min.y, depth: b.max.z - b.min.z },
  };
}

/** The normalised product as a binary glTF, ready to store, download or host. */
export async function exportStudioGLB(object: THREE.Object3D): Promise<ArrayBuffer> {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const result = await new GLTFExporter().parseAsync(object, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  if (!(result instanceof ArrayBuffer)) throw new Error('Export failed');
  return result;
}

/** A square catalogue-style picture (transparent background, same camera angle as the catalogue). */
export function renderStudioThumbnail(model: BuiltModel, size = 512): string {
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'fixed', left: '-10000px', top: '0', width: `${size}px`, height: `${size}px` });
  document.body.appendChild(host);
  const wall = model.placement === 'wall';
  const viewer = new ProductViewer(host, {
    controls: false,
    preserveDrawingBuffer: true,
    padding: 0.06,
    maxPixelRatio: 1,
    view: wall ? { azimuth: 12, elevation: 4 } : { azimuth: 32, elevation: 16 },
  });
  try {
    viewer.setModel({ ...model, object: model.object.clone(true) });
    const canvas = viewer.renderNow();
    const webp = canvas.toDataURL('image/webp', 0.88);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
  } finally {
    viewer.dispose();
    host.remove();
  }
}

/** Common unit mistakes in exported files, as a multiplier to metres. */
export const FILE_UNITS = [
  { id: 'm', label: 'metres', factor: 1 },
  { id: 'cm', label: 'centimetres', factor: 0.01 },
  { id: 'mm', label: 'millimetres', factor: 0.001 },
  { id: 'in', label: 'inches', factor: 0.0254 },
  { id: 'ft', label: 'feet', factor: 0.3048 },
] as const;

/**
 * Guesses the unit a file was really authored in from its size if read as metres: furniture is
 * between ~5 cm and ~4 m.
 */
export function guessFileUnit(base: Dimensions): (typeof FILE_UNITS)[number] | null {
  const largest = Math.max(base.width, base.height, base.depth);
  if (largest >= 0.05 && largest <= 6) return null;
  const plausible = FILE_UNITS.filter((u) => u.id !== 'm').find((u) => {
    const l = largest * u.factor;
    return l >= 0.2 && l <= 5;
  });
  return plausible ?? null;
}

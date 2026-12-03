import * as THREE from 'three';

/**
 * Just enough of USDZ (an uncompressed zip of .usda text files, as three's USDZExporter writes it)
 * to check what an iPhone will show: the archive layout Apple requires, and the real-world size of
 * the model once every transform in the scene is applied.
 */

export interface ZipEntry {
  name: string;
  /** 0 = stored (uncompressed), which USDZ requires. */
  method: number;
  /** Byte offset of the file's data in the archive; USDZ requires multiples of 64. */
  dataOffset: number;
  data: Uint8Array;
}

export function readZip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries: ZipEntry[] = [];
  let p = 0;
  while (p + 30 <= bytes.length && view.getUint32(p, true) === 0x04034b50) {
    const flags = view.getUint16(p + 6, true);
    if (flags & 0x8) throw new Error('Zip data descriptors are not expected in a USDZ');
    const method = view.getUint16(p + 8, true);
    const size = view.getUint32(p + 18, true);
    const nameLength = view.getUint16(p + 26, true);
    const extraLength = view.getUint16(p + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 30, p + 30 + nameLength));
    const dataOffset = p + 30 + nameLength + extraLength;
    entries.push({ name, method, dataOffset, data: bytes.subarray(dataOffset, dataOffset + size) });
    p = dataOffset + size;
  }
  return entries;
}

interface Prim {
  name: string;
  type: string;
  matrix: THREE.Matrix4;
  reference?: string;
  points?: number[];
  children: Prim[];
}

const numbers = (text: string) => (text.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) ?? []).map(Number);

/** Prim tree of a .usda file (transforms, geometry references and points only). */
export function parseUsda(text: string): Prim {
  const root: Prim = { name: '', type: '', matrix: new THREE.Matrix4(), children: [] };
  const stack: Prim[] = [root];
  let pending: Prim | null = null;
  let inMetadata = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const def = /^def(?: (\w+))? "([^"]+)"/.exec(line);
    if (def) {
      pending = { name: def[2], type: def[1] ?? '', matrix: new THREE.Matrix4(), children: [] };
      inMetadata = line.endsWith('(');
      continue;
    }
    if (inMetadata) {
      const ref = /references = @\.\/([^@]+)@/.exec(line);
      if (ref && pending) pending.reference = ref[1];
      if (line === ')') inMetadata = false;
      continue;
    }
    if (line === '{') {
      if (pending) {
        stack[stack.length - 1].children.push(pending);
        stack.push(pending);
        pending = null;
      }
      continue;
    }
    if (line === '}') {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const top = stack[stack.length - 1];
    const value = line.slice(line.indexOf('=') + 1);
    // three writes its column-major matrix elements in order, which is USD's row-vector layout.
    if (line.startsWith('matrix4d xformOp:transform')) top.matrix.fromArray(numbers(value));
    else if (line.startsWith('point3f[] points')) top.points = numbers(value);
  }
  return root;
}

export interface UsdzSummary {
  files: ZipEntry[];
  model: string;
  /** World-space bounds of every mesh, in the file's units (metres when metersPerUnit = 1). */
  bounds: THREE.Box3;
}

export function inspectUsdz(bytes: Uint8Array): UsdzSummary {
  const files = readZip(bytes);
  const text = new Map(files.filter((f) => f.name.endsWith('.usda')).map((f) => [f.name, new TextDecoder().decode(f.data)]));
  const model = text.get('model.usda');
  if (!model) throw new Error('USDZ has no model.usda');
  const bounds = new THREE.Box3();
  const v = new THREE.Vector3();
  const parsed = new Map<string, Prim>();
  const visit = (prim: Prim, parentWorld: THREE.Matrix4) => {
    const world = parentWorld.clone().multiply(prim.matrix);
    if (prim.points) {
      for (let i = 0; i + 2 < prim.points.length; i += 3) {
        bounds.expandByPoint(v.set(prim.points[i], prim.points[i + 1], prim.points[i + 2]).applyMatrix4(world));
      }
    }
    if (prim.reference) {
      let geometry = parsed.get(prim.reference);
      if (!geometry) {
        const source = text.get(prim.reference);
        if (!source) throw new Error(`USDZ is missing ${prim.reference}`);
        geometry = parseUsda(source);
        parsed.set(prim.reference, geometry);
      }
      visit(geometry, world);
    }
    for (const child of prim.children) visit(child, world);
  };
  visit(parseUsda(model), new THREE.Matrix4());
  return { files, model, bounds };
}

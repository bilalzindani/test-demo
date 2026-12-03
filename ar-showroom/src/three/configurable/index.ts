import type * as THREE from 'three';
import type { BuilderId, Selection } from '../../data/types';
import { plainLibrary, textureLibrary, type FinishLibrary } from './finishes';
import { buildSofa } from './sofa';
import { buildBed } from './bed';
import { buildCoffeeTable, buildDiningTable } from './tables';
import { buildRug } from './rug';
import { buildShelving } from './shelving';

const BUILDERS: Record<BuilderId, (sel: Selection, lib: FinishLibrary) => Promise<THREE.Group>> = {
  sofa: buildSofa,
  bed: buildBed,
  'coffee-table': buildCoffeeTable,
  'dining-table': buildDiningTable,
  rug: buildRug,
  shelving: buildShelving,
};

let textured: FinishLibrary | undefined;

/**
 * Builds a made-to-measure product from a normalised selection. Falls back to plain colours if the
 * material textures can't be loaded (offline, blocked), so the shopper still sees the right size.
 */
export async function buildConfigurable(builder: BuilderId, selection: Selection, library?: FinishLibrary): Promise<THREE.Group> {
  const build = BUILDERS[builder];
  if (!build) throw new Error(`Unknown builder: ${builder}`);
  if (library) return build(selection, library);
  textured ??= textureLibrary();
  try {
    return await build(selection, textured);
  } catch (err) {
    console.warn('Material textures unavailable, using plain finishes', err);
    return build(selection, plainLibrary());
  }
}

export { plainLibrary, textureLibrary };
export type { FinishLibrary };

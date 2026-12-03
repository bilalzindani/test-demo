import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MADE_TO_MEASURE, configurableDimensions, normalizeSelection } from '../../src/data/madeToMeasure';
import type { ConfigurableProduct, Selection } from '../../src/data/types';
import { buildConfigurable, plainLibrary } from '../../src/three/configurable';
import { localBounds } from '../../src/three/loader';
import { projectUVs } from '../../src/three/configurable/geometry';

/** Every combination of the options that change geometry (finishes don't change size). */
function geometryCombinations(product: ConfigurableProduct): Selection[] {
  const groups = product.options.filter((g) => g.kind !== 'swatch');
  let combos: Selection[] = [{}];
  for (const g of groups) combos = combos.flatMap((c) => g.choices.map((choice) => ({ ...c, [g.id]: choice.id })));
  return combos.map((c) => normalizeSelection(product, c));
}

describe('made-to-measure 3D builders match the advertised size to the millimetre', () => {
  for (const product of MADE_TO_MEASURE) {
    it(`${product.name}`, async () => {
      const combos = geometryCombinations(product);
      expect(combos.length).toBeGreaterThan(1);
      for (const sel of combos) {
        const object = await buildConfigurable(product.builder, sel, plainLibrary());
        const box = localBounds(object);
        const size = box.getSize(new THREE.Vector3());
        const expected = configurableDimensions(product, sel);
        const label = `${product.id} ${JSON.stringify(sel)}`;
        expect(size.x, `${label} width`).toBeCloseTo(expected.width, 3);
        expect(size.z, `${label} depth`).toBeCloseTo(expected.depth, 3);
        expect(size.y, `${label} height`).toBeCloseTo(expected.height, 3);
        // Sits on the floor and is centred.
        expect(box.min.y, `${label} floor`).toBeCloseTo(0, 4);
        expect((box.min.x + box.max.x) / 2, `${label} centre x`).toBeCloseTo(0, 4);
        expect((box.min.z + box.max.z) / 2, `${label} centre z`).toBeCloseTo(0, 4);
      }
    });
  }

  it('lays out texture UVs in real-world metres (one repeat = the texture tile size)', () => {
    const tile: [number, number] = [0.5, 0.25];
    const g = projectUVs(new THREE.BoxGeometry(1.8, 0.5, 0.2), tile, 'y');
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    // Front face (z = +0.1): U follows x in metres / 0.5, V follows y in metres / 0.25.
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getZ(i) - 0.1) > 1e-6) continue;
      const tri = Math.floor(i / 3) * 3;
      const isFront = [0, 1, 2].every((k) => Math.abs(pos.getZ(tri + k) - 0.1) < 1e-6);
      if (!isFront) continue;
      expect(uv.getX(i)).toBeCloseTo(pos.getX(i) / tile[0], 6);
      expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / tile[1], 6);
    }
    // Grain along X (table tops): on the top face V follows x.
    const top = projectUVs(new THREE.BoxGeometry(1.2, 0.03, 0.6), [1, 1], 'x');
    const tp = top.getAttribute('position');
    const tu = top.getAttribute('uv');
    for (let i = 0; i < tp.count; i += 3) {
      const isTop = [0, 1, 2].every((k) => Math.abs(tp.getY(i + k) - 0.015) < 1e-6);
      if (!isTop) continue;
      for (let k = 0; k < 3; k++) expect(tu.getY(i + k)).toBeCloseTo(tp.getX(i + k), 6);
    }
  });
});

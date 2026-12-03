import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { IDENTITY_ROTATION, buildStudioModel, guessFileUnit, turn, type ImportedModel } from '../../src/studio/studioImport';
import { localBounds } from '../../src/three/loader';

/** A 50 × 90 × 55 box authored in centimetres, sitting off-centre (as exports often do). */
function importedBox(): ImportedModel {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(50, 90, 55), new THREE.MeshStandardMaterial());
  mesh.position.set(10, 20, 30);
  const source = new THREE.Group();
  source.add(mesh);
  return { source, fileName: 'box.glb', bytes: 0, triangles: 12, meshes: 1, materials: 1, textures: 0, largestTexture: 0, warnings: [] };
}

describe('Studio: quarter turns', () => {
  it('turning left about the vertical axis', () => {
    expect(turn(IDENTITY_ROTATION, 'y', 1)).toEqual([0, 0, 1, 0, 1, 0, -1, 0, 0]);
  });

  it('stay exact however many times you turn', () => {
    let r = IDENTITY_ROTATION;
    for (let i = 0; i < 4; i++) r = turn(r, 'x', 1);
    expect(r).toEqual(IDENTITY_ROTATION);
    expect(turn(turn(IDENTITY_ROTATION, 'z', 1), 'z', -1)).toEqual(IDENTITY_ROTATION);
    for (const v of turn(turn(IDENTITY_ROTATION, 'x', 1), 'y', 1)) expect([-1, 0, 1]).toContain(v);
  });
});

describe('Studio: unit guess', () => {
  it('spots files saved in centimetres or millimetres', () => {
    expect(guessFileUnit({ width: 50, height: 90, depth: 55 })?.id).toBe('cm');
    expect(guessFileUnit({ width: 500, height: 900, depth: 550 })?.id).toBe('mm');
  });

  it('leaves furniture-sized files alone', () => {
    expect(guessFileUnit({ width: 0.5, height: 0.9, depth: 0.55 })).toBeNull();
    expect(guessFileUnit({ width: 3.2, height: 0.9, depth: 1.6 })).toBeNull();
  });
});

describe('Studio: true-scale model', () => {
  it('scales to the real size and puts the origin at the floor contact point', () => {
    const imported = importedBox();
    const { model, base } = buildStudioModel(imported, { rotation: IDENTITY_ROTATION, scale: [0.01, 0.01, 0.01], placement: 'floor' });
    expect(base.width).toBeCloseTo(50, 6);
    expect(base.height).toBeCloseTo(90, 6);
    expect(model.dimensions.width).toBeCloseTo(0.5, 6);
    expect(model.dimensions.depth).toBeCloseTo(0.55, 6);
    expect(model.dimensions.height).toBeCloseTo(0.9, 6);
    const b = localBounds(model.object);
    expect(b.min.y).toBeCloseTo(0, 6);
    expect((b.min.x + b.max.x) / 2).toBeCloseTo(0, 6);
    expect((b.min.z + b.max.z) / 2).toBeCloseTo(0, 6);
    // The uploaded scene itself is never changed.
    expect(imported.source.children[0].position.toArray()).toEqual([10, 20, 30]);
  });

  it('wall items: back centre on the wall', () => {
    const { model } = buildStudioModel(importedBox(), { rotation: IDENTITY_ROTATION, scale: [0.01, 0.01, 0.01], placement: 'wall' });
    const b = localBounds(model.object);
    expect(b.min.z).toBeCloseTo(0, 6);
    expect((b.min.y + b.max.y) / 2).toBeCloseTo(0, 6);
    expect((b.min.x + b.max.x) / 2).toBeCloseTo(0, 6);
  });

  it('turns and stretches along the final axes', () => {
    const turned = buildStudioModel(importedBox(), { rotation: turn(IDENTITY_ROTATION, 'y', 1), scale: [0.01, 0.01, 0.01], placement: 'floor' });
    expect(turned.model.dimensions.width).toBeCloseTo(0.55, 6);
    expect(turned.model.dimensions.depth).toBeCloseTo(0.5, 6);
    const stretched = buildStudioModel(importedBox(), { rotation: IDENTITY_ROTATION, scale: [0.02, 0.01, 0.01], placement: 'floor' });
    expect(stretched.model.dimensions.width).toBeCloseTo(1.0, 6);
    expect(stretched.model.dimensions.height).toBeCloseTo(0.9, 6);
    expect(stretched.model.dimensions.depth).toBeCloseTo(0.55, 6);
  });
});

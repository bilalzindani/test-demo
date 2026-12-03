import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { BUILTIN_PRODUCTS, CATEGORIES, productDimensions, productPrice } from '../../src/data/catalog';
import { MADE_TO_MEASURE, configurablePrice, defaultSelection, normalizeSelection } from '../../src/data/madeToMeasure';
import type { ModelProduct } from '../../src/data/types';

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url));
const models = BUILTIN_PRODUCTS.filter((p): p is ModelProduct => p.kind === 'model');
const haven = MADE_TO_MEASURE.find((p) => p.id === 'haven-modular-sofa')!;

describe('catalogue', () => {
  it('has unique ids, known categories and pictures for everything', () => {
    const ids = BUILTIN_PRODUCTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const categories = new Set(CATEGORIES.map((c) => c.id));
    for (const p of BUILTIN_PRODUCTS) {
      expect(categories.has(p.category), p.id).toBe(true);
      expect(['floor', 'wall'], p.id).toContain(p.placement);
      expect(p.thumbnail && existsSync(PUBLIC + p.thumbnail), `${p.id} thumbnail`).toBe(true);
      expect(p.price, p.id).toBeGreaterThan(0);
    }
    for (const c of CATEGORIES) expect(BUILTIN_PRODUCTS.some((p) => p.category === c.id), c.id).toBe(true);
  });

  it('lists furniture-sized dimensions', () => {
    for (const p of BUILTIN_PRODUCTS) {
      const d = productDimensions(p);
      for (const v of [d.width, d.depth, d.height]) {
        expect(v, p.id).toBeGreaterThan(0.005);
        expect(v, p.id).toBeLessThan(4);
      }
    }
  });

  it(
    'every 3D file is exactly the size it is listed at, with the origin where AR expects it',
    async () => {
      expect(models.length).toBeGreaterThan(20);
      const io = new NodeIO()
        .registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
      for (const p of models) {
        const path = PUBLIC + p.model;
        expect(existsSync(path), p.model).toBe(true);
        const doc = await io.read(path);
        const b = getBounds(doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]);
        const size = { width: b.max[0] - b.min[0], height: b.max[1] - b.min[1], depth: b.max[2] - b.min[2] };
        // Within a millimetre of the listed size (Draco quantisation moves vertices by ~0.1 mm).
        expect(Math.abs(size.width - p.dimensions.width), `${p.id} width`).toBeLessThan(0.001);
        expect(Math.abs(size.depth - p.dimensions.depth), `${p.id} depth`).toBeLessThan(0.001);
        expect(Math.abs(size.height - p.dimensions.height), `${p.id} height`).toBeLessThan(0.001);
        const cx = (b.min[0] + b.max[0]) / 2;
        expect(Math.abs(cx), `${p.id} centred left-right`).toBeLessThan(0.001);
        if (p.placement === 'wall') {
          // Back centre: the back sits on the wall plane, the front comes towards the room.
          expect(Math.abs(b.min[2]), `${p.id} back on the wall`).toBeLessThan(0.001);
          expect(Math.abs((b.min[1] + b.max[1]) / 2), `${p.id} centred vertically`).toBeLessThan(0.001);
        } else {
          // Bottom centre: stands on the floor.
          expect(Math.abs(b.min[1]), `${p.id} on the floor`).toBeLessThan(0.001);
          expect(Math.abs((b.min[2] + b.max[2]) / 2), `${p.id} centred front-back`).toBeLessThan(0.001);
        }
      }
    },
    180_000,
  );
});

describe('made-to-measure options', () => {
  it('fill in defaults and ignore unknown values (e.g. from an edited link)', () => {
    const sel = normalizeSelection(haven, { size: 'huge', fabric: 'velvet-navy', hack: 'x' });
    expect(sel).toEqual({ ...defaultSelection(haven), fabric: 'velvet-navy' });
    expect(sel).not.toHaveProperty('hack');
  });

  it('price follows the options', () => {
    expect(productPrice(haven)).toBe(1890); // 3-seater default
    expect(configurablePrice(haven, { size: '2-seater' })).toBe(1590);
    expect(configurablePrice(haven, { size: '2-seater', fabric: 'velvet-emerald' })).toBe(1710);
    expect(configurablePrice(haven, { size: '4-seater', shape: 'chaise-left', fabric: 'leather-cognac' })).toBe(1590 + 600 + 450 + 450);
  });

  it('every product has valid defaults and non-negative price changes', () => {
    for (const p of MADE_TO_MEASURE) {
      for (const g of p.options) {
        expect(g.choices.some((c) => c.id === g.default), `${p.id}.${g.id}`).toBe(true);
        expect(new Set(g.choices.map((c) => c.id)).size, `${p.id}.${g.id} unique`).toBe(g.choices.length);
        for (const c of g.choices) expect(c.priceDelta ?? 0, `${p.id}.${g.id}.${c.id}`).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

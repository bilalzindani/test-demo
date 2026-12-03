import type * as THREE from 'three';
import type { Selection } from '../../data/types';
import { COFFEE_TABLE_SIZES, DINING_SPEC, coffeeTableDimensions, diningTableDimensions } from '../../data/madeToMeasure';
import { box, cornerPoints, cylinder, group, roundSlab } from './geometry';
import type { FinishLibrary } from './finishes';

/** Coffee table: round (lathe top) or rectangular, wood/marble top, tapered wood or slim metal legs. */
export async function buildCoffeeTable(sel: Selection, lib: FinishLibrary): Promise<THREE.Group> {
  const { width: W, depth: D, height: H } = coffeeTableDimensions(sel);
  const size = COFFEE_TABLE_SIZES[sel.size] ?? COFFEE_TABLE_SIZES['round-100'];
  const marble = sel.top === 'marble';
  const metal = sel.legs === 'black-metal';
  const [top, legs] = await Promise.all([marble ? lib.marble() : lib.wood(sel.top), lib.legs(sel.legs)]);
  const t = marble ? 0.022 : 0.03;
  const under = H - t;
  const parts: THREE.Object3D[] = [];

  if (size.round) {
    parts.push(roundSlab('top', W / 2, under, H, top, { bevel: marble ? 0.006 : 0.008, segments: 128 }));
    const r = (W / 2) * (metal ? 0.7 : 0.62);
    for (let i = 0; i < 4; i++) {
      // Wood legs splay on the diagonals; metal legs sit on the axes, joined by a cross brace.
      const a = (metal ? 0 : Math.PI / 4) + (i * Math.PI) / 2;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      parts.push(
        metal
          ? cylinder(`leg-${i}`, x, z, 0, under, 0.011, 0.011, legs, { radialSegments: 16 })
          : cylinder(`leg-${i}`, x, z, 0, under, 0.027, 0.018, legs, { uvOffset: [i * 0.21, i * 0.4] }),
      );
    }
    if (metal) {
      parts.push(box('brace-x', [-r, under - 0.025, -0.008], [r, under, 0.008], legs, { radius: 0.003 }));
      parts.push(box('brace-z', [-0.0075, under - 0.0235, -r], [0.0075, under, r], legs, { radius: 0.003 }));
    }
  } else {
    parts.push(box('top', [-W / 2, under, -D / 2], [W / 2, H, D / 2], top, { radius: marble ? 0.005 : 0.008, grain: 'x' }));
    const inset = metal ? 0.04 : 0.07;
    cornerPoints(W, D, inset).forEach(([x, z], i) =>
      parts.push(
        metal
          ? box(`leg-${i}`, [x - 0.01, 0, z - 0.01], [x + 0.01, under, z + 0.01], legs, { radius: 0.002 })
          : cylinder(`leg-${i}`, x, z, 0, under, 0.026, 0.018, legs, { uvOffset: [i * 0.21, i * 0.4] }),
      ),
    );
    // Apron / frame under the top.
    const a = metal ? 0.012 : 0.02;
    const ix = W / 2 - inset;
    const iz = D / 2 - inset;
    const y0 = under - (metal ? 0.025 : 0.06);
    parts.push(
      box('apron-front', [-ix, y0, iz - a / 2], [ix, under, iz + a / 2], legs, { grain: 'x' }),
      box('apron-back', [-ix, y0, -iz - a / 2], [ix, under, -iz + a / 2], legs, { grain: 'x' }),
      box('apron-left', [-ix - a / 2, y0, -iz], [-ix + a / 2, under, iz], legs, { grain: 'z' }),
      box('apron-right', [ix - a / 2, y0, -iz], [ix + a / 2, under, iz], legs, { grain: 'z' }),
    );
  }
  return group('coffee-table', parts);
}

/** Dining table: 4 cm solid top, square tapered legs, apron. Length = selected size. */
export async function buildDiningTable(sel: Selection, lib: FinishLibrary): Promise<THREE.Group> {
  const { width: L, depth: D, height: H } = diningTableDimensions(sel);
  const wood = await lib.wood(sel.finish);
  const t = DINING_SPEC.topThickness;
  const under = H - t;
  const parts: THREE.Object3D[] = [];
  parts.push(box('top', [-L / 2, under, -D / 2], [L / 2, H, D / 2], wood, { radius: 0.01, grain: 'x', segments: 3 }));

  const leg = 0.075;
  const insetX = 0.09;
  const insetZ = 0.07;
  cornerPoints(L, D, insetX + leg / 2, insetZ + leg / 2).forEach(([x, z], i) =>
    parts.push(box(`leg-${i}`, [x - leg / 2, 0, z - leg / 2], [x + leg / 2, under, z + leg / 2], wood, { radius: 0.006, uvOffset: [i * 0.17, i * 0.33] })),
  );

  // Aprons sit 12 mm inside the legs' outer faces and run into the legs (ends hidden inside them).
  const apronH = 0.085;
  const apronT = 0.024;
  const ax = L / 2 - insetX - 0.012; // apron outer faces
  const az = D / 2 - insetZ - 0.012;
  const lx = L / 2 - insetX - leg / 2; // leg centres
  const lz = D / 2 - insetZ - leg / 2;
  parts.push(
    box('apron-front', [-lx, under - apronH, az - apronT], [lx, under, az], wood, { grain: 'x' }),
    box('apron-back', [-lx, under - apronH, -az], [lx, under, -az + apronT], wood, { grain: 'x' }),
    box('apron-left', [-ax, under - apronH, -lz], [-ax + apronT, under, lz], wood, { grain: 'z' }),
    box('apron-right', [ax - apronT, under - apronH, -lz], [ax, under, lz], wood, { grain: 'z' }),
  );
  if (L > 2.0) {
    // Centre rail under long tops.
    parts.push(box('centre-rail', [-apronT / 2, under - apronH, -az + apronT], [apronT / 2, under, az - apronT], wood, { grain: 'z' }));
  }
  return group('dining-table', parts);
}

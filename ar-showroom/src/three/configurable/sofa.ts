import type * as THREE from 'three';
import type { Selection } from '../../data/types';
import { SOFA_SPEC, sofaDimensions } from '../../data/madeToMeasure';
import { box, cylinder, group } from './geometry';
import type { FinishLibrary } from './finishes';

/**
 * Upholstered sofa, optionally with a chaise. Outer size = sofaDimensions() exactly:
 * arms reach ±width/2, the back sits at −depth/2, arm/cushion fronts at +depth/2 (chaise side).
 */
export async function buildSofa(sel: Selection, lib: FinishLibrary): Promise<THREE.Group> {
  const { width: W, depth: D, height: H } = sofaDimensions(sel);
  const S = SOFA_SPEC;
  const seats = sel.size === '2-seater' ? 2 : sel.size === '4-seater' ? 4 : 3;
  const chaiseSeat = sel.shape === 'chaise-left' ? 0 : sel.shape === 'chaise-right' ? seats - 1 : -1;
  const [fabric, legs] = await Promise.all([lib.fabric(sel.fabric), lib.legs(sel.legs)]);

  const back = -D / 2;
  const mainFront = back + S.depth;
  const frontOf = (seat: number) => (seat === chaiseSeat ? D / 2 : mainFront);
  const base = S.legHeight; // underside of the upholstery
  const backFrame = 0.19; // thickness of the back frame
  const backCushion = 0.21;
  const deck = S.seatHeight - 0.15; // top of the seat deck under the cushions
  const innerL = -W / 2 + S.armWidth;
  const innerR = W / 2 - S.armWidth;
  const seatW = (innerR - innerL) / seats;
  const parts: THREE.Object3D[] = [];

  // Back frame across the full width, to the full height.
  parts.push(box('back', [-W / 2, base, back], [W / 2, H, back + backFrame], fabric, { radius: 0.06, segments: 4 }));

  // Arms: rounded, full depth on their side (the chaise side runs to the chaise front).
  parts.push(
    box('arm-left', [-W / 2, base, back], [innerL, S.armHeight, frontOf(0)], fabric, { radius: 0.07, segments: 4 }),
    box('arm-right', [innerR, base, back], [W / 2, S.armHeight, frontOf(seats - 1)], fabric, { radius: 0.07, segments: 4 }),
  );

  // Seat deck (one piece) + chaise extension.
  parts.push(box('deck', [innerL, base, back + backFrame - 0.03], [innerR, deck, mainFront], fabric, { radius: 0.03 }));
  if (chaiseSeat >= 0) {
    const x0 = innerL + chaiseSeat * seatW;
    parts.push(box('deck-chaise', [x0, base, mainFront - 0.1], [x0 + seatW, deck, D / 2], fabric, { radius: 0.03 }));
  }

  // Seat and back cushions, one per seat.
  const gap = 0.004;
  for (let i = 0; i < seats; i++) {
    const x0 = innerL + i * seatW + gap;
    const x1 = innerL + (i + 1) * seatW - gap;
    parts.push(
      box(`seat-${i}`, [x0, deck - 0.01, back + backFrame - 0.01], [x1, S.seatHeight, frontOf(i)], fabric, {
        radius: 0.055,
        segments: 4,
        uvOffset: [i * 0.37, 0],
      }),
      box(`back-cushion-${i}`, [x0, S.seatHeight - 0.03, back + backFrame - 0.03], [x1, H - 0.035, back + backFrame + backCushion], fabric, {
        radius: 0.085,
        segments: 5,
        uvOffset: [i * 0.37, 0.21],
      }),
    );
  }

  // Legs: four corners, plus middle supports on long frames and under the chaise.
  const inset = 0.075;
  const legSpots: [number, number][] = [
    [-W / 2 + inset, back + inset],
    [W / 2 - inset, back + inset],
    [-W / 2 + inset, frontOf(0) - inset],
    [W / 2 - inset, frontOf(seats - 1) - inset],
  ];
  if (W > 2.3) legSpots.push([0, back + inset], [0, mainFront - inset]);
  if (chaiseSeat >= 0) {
    const inner = chaiseSeat === 0 ? innerL + seatW : innerR - seatW;
    legSpots.push([inner + (chaiseSeat === 0 ? -inset : inset), D / 2 - inset]);
  }
  const metal = sel.legs === 'black-metal';
  legSpots.forEach(([x, z], i) =>
    parts.push(
      metal
        ? cylinder(`leg-${i}`, x, z, 0, base, 0.012, 0.012, legs, { radialSegments: 16 })
        : cylinder(`leg-${i}`, x, z, 0, base, 0.024, 0.017, legs, { uvOffset: [i * 0.13, i * 0.29] }),
    ),
  );

  return group('sofa', parts);
}

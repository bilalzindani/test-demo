import type * as THREE from 'three';
import type { Selection } from '../../data/types';
import { BED_SPEC, MATTRESS_SIZES, bedDimensions } from '../../data/madeToMeasure';
import { box, cylinder, group } from './geometry';
import type { FinishLibrary } from './finishes';

/**
 * Upholstered bed: channel-tufted headboard at −Z, mattress of the exact standard size,
 * optional made-up bedding. Outer size = bedDimensions() exactly.
 */
export async function buildBed(sel: Selection, lib: FinishLibrary): Promise<THREE.Group> {
  const { width: W, depth: D, height: H } = bedDimensions(sel);
  const m = MATTRESS_SIZES[sel.size] ?? MATTRESS_SIZES.queen;
  const B = BED_SPEC;
  const [fabric, legs, ticking, duvet, sheet] = await Promise.all([
    lib.fabric(sel.fabric),
    lib.wood('walnut'),
    lib.cotton('#f1efea'),
    lib.cotton('#e8e5df'),
    lib.cotton('#f7f6f3'),
  ]);

  const back = -D / 2;
  const headFront = back + B.headboardThickness;
  const parts: THREE.Object3D[] = [];

  // Headboard: vertical channels, the classic upholstered look.
  const channels = Math.max(4, Math.round(W / 0.21));
  const cw = W / channels;
  for (let i = 0; i < channels; i++) {
    parts.push(
      box(`headboard-${i}`, [-W / 2 + i * cw, B.legHeight, back], [-W / 2 + (i + 1) * cw, H, headFront], fabric, {
        radius: 0.045,
        segments: 4,
        uvOffset: [i * 0.31, 0],
      }),
    );
  }

  // Upholstered base (side rails + foot rail) from the headboard to the foot.
  parts.push(box('base', [-W / 2, B.legHeight, headFront - 0.01], [W / 2, B.baseTop, D / 2], fabric, { radius: 0.035, segments: 4 }));

  // Feet.
  const inset = 0.06;
  const feet: [number, number][] = [
    [-W / 2 + inset, back + 0.05],
    [W / 2 - inset, back + 0.05],
    [-W / 2 + inset, D / 2 - inset],
    [W / 2 - inset, D / 2 - inset],
  ];
  if (W > 1.5) feet.push([0, D / 2 - inset], [0, back + 0.05]);
  feet.forEach(([x, z], i) => parts.push(cylinder(`foot-${i}`, x, z, 0, B.legHeight, 0.028, 0.024, legs)));

  // Mattress: exactly the nominal size, sitting on the base.
  const mTop = B.baseTop + B.mattressThickness;
  const mFoot = headFront + m.l;
  parts.push(box('mattress', [-m.w / 2, B.baseTop, headFront], [m.w / 2, mTop, mFoot], ticking, { radius: 0.05, segments: 4 }));

  if (sel.bedding !== 'frame') {
    // Duvet hangs a little over the sides and foot; folded sheet band at the top; pillows.
    const over = 0.025;
    const duvetHead = headFront + 0.44;
    parts.push(
      box('duvet', [-m.w / 2 - over, B.baseTop + 0.07, duvetHead], [m.w / 2 + over, mTop + 0.045, mFoot + over], duvet, {
        radius: 0.045,
        segments: 4,
      }),
      box('sheet-fold', [-m.w / 2 - over - 0.001, B.baseTop + 0.07, duvetHead - 0.005], [m.w / 2 + over + 0.001, mTop + 0.052, duvetHead + 0.2], sheet, {
        radius: 0.045,
        segments: 4,
      }),
    );
    const pillows = m.w < 1.2 ? 1 : 2;
    const pw = Math.min(0.72, (m.w - 0.1) / pillows - 0.02);
    for (let i = 0; i < pillows; i++) {
      const cx = pillows === 1 ? 0 : (i === 0 ? -1 : 1) * (m.w / 4 + 0.005);
      parts.push(
        box(`pillow-${i}`, [cx - pw / 2, mTop - 0.01, headFront + 0.03], [cx + pw / 2, mTop + 0.13, headFront + 0.44], sheet, {
          radius: 0.065,
          segments: 5,
        }),
      );
    }
  }

  return group('bed', parts);
}

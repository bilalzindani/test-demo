import type { Dimensions } from './units';

/** The free space a shopper measured, in metres. Height is optional (e.g. under a window sill). */
export interface FitSpace {
  width: number;
  depth: number;
  height?: number | null;
}

export interface FitResult {
  fits: boolean;
  /** True when it only fits after turning it 90°. */
  rotated: boolean;
  /** Spare room per axis (negative = too big by that much), for the orientation reported. */
  spare: { width: number; depth: number; height: number | null };
  /** The axis that limits the fit the most. */
  limiting: 'width' | 'depth' | 'height' | null;
}

function evaluate(w: number, d: number, h: number, space: FitSpace) {
  const spare = {
    width: space.width - w,
    depth: space.depth - d,
    height: space.height != null && space.height > 0 ? space.height - h : null,
  };
  const entries = Object.entries(spare).filter(([, v]) => v !== null) as [FitResult['limiting'], number][];
  const worst = entries.reduce((a, b) => (b[1] < a[1] ? b : a));
  const fits = entries.every(([, v]) => v >= 0);
  return { spare, fits, limiting: worst[0] };
}

/** Checks whether a piece fits a space, trying both orientations. */
export function checkFit(item: Dimensions, space: FitSpace): FitResult {
  const normal = evaluate(item.width, item.depth, item.height, space);
  if (normal.fits) return { fits: true, rotated: false, spare: normal.spare, limiting: normal.limiting };
  const turned = evaluate(item.depth, item.width, item.height, space);
  if (turned.fits) return { fits: true, rotated: true, spare: turned.spare, limiting: turned.limiting };
  return { fits: false, rotated: false, spare: normal.spare, limiting: normal.limiting };
}

/** Practical clearance advice per category (metres), shown next to the fit result. */
export const CLEARANCE_TIPS: Record<string, { text: string; meters: number } | undefined> = {
  sofas: { text: 'Leave about 45 cm between a sofa and its coffee table, and 75–90 cm for walkways.', meters: 0.45 },
  armchairs: { text: 'Leave about 45 cm to a coffee table and 75 cm for walkways.', meters: 0.45 },
  dining: { text: 'Allow about 90 cm between the table edge and walls so chairs can slide out.', meters: 0.9 },
  bedroom: { text: 'Leave 60–75 cm on each side of a bed to get in and out comfortably.', meters: 0.6 },
  storage: { text: 'Leave 75–90 cm in front so doors and drawers can open fully.', meters: 0.75 },
  tables: { text: 'Keep a coffee table 40–45 cm from the sofa: close enough to reach a cup.', meters: 0.4 },
  rugs: { text: 'In living rooms, the front legs of sofas and chairs should sit on the rug.', meters: 0 },
};

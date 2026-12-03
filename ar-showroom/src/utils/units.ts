/**
 * Length formatting/parsing. All lengths inside the app are METRES; this module is the only
 * place that converts to what people read and type (cm or inches/feet).
 */
export type UnitSystem = 'metric' | 'imperial';

export const INCH = 0.0254;
export const FOOT = 0.3048;

export interface Dimensions {
  /** Left-right (x), metres. */
  width: number;
  /** Front-back (z), metres. */
  depth: number;
  /** Bottom-top (y), metres. */
  height: number;
}

const FRACTIONS: Record<number, string> = { 0: '', 1: '¼', 2: '½', 3: '¾' };

/** Inches rounded to the nearest quarter, e.g. 71.13 → "71¼". */
function quarterInches(inches: number): string {
  const quarters = Math.round(inches * 4);
  const whole = Math.floor(quarters / 4);
  const frac = quarters % 4;
  if (whole === 0 && frac !== 0) return FRACTIONS[frac];
  return `${whole}${FRACTIONS[frac]}`;
}

/**
 * Product-spec style length: "181 cm" / "71¼ in".
 * Furniture specs are conventionally given in whole centimetres or quarter inches.
 */
export function formatLength(meters: number, system: UnitSystem): string {
  if (!Number.isFinite(meters)) return '–';
  if (system === 'imperial') return `${quarterInches(meters / INCH)} in`;
  const cm = meters * 100;
  if (cm < 10) return `${(Math.round(cm * 10) / 10).toString()} cm`;
  return `${Math.round(cm)} cm`;
}

/**
 * Room-measurement style length used by the AR tape measure: "2.73 m", "84 cm", "8′ 11½″".
 */
export function formatDistance(meters: number, system: UnitSystem): string {
  if (!Number.isFinite(meters)) return '–';
  if (system === 'imperial') {
    const totalQuarters = Math.round((meters / INCH) * 4);
    const feet = Math.floor(totalQuarters / 48);
    const inches = (totalQuarters - feet * 48) / 4;
    const inchStr = `${quarterInches(inches)}″`;
    if (feet === 0) return inchStr;
    return inches === 0 ? `${feet}′` : `${feet}′ ${inchStr}`;
  }
  if (meters >= 1) return `${meters.toFixed(2)} m`;
  return `${Math.round(meters * 100)} cm`;
}

/** "W 181 × D 82 × H 71 cm" or "W 71¼ × D 32¼ × H 28 in". */
export function formatDimensions(d: Dimensions, system: UnitSystem): string {
  const unit = system === 'imperial' ? 'in' : 'cm';
  const n = (m: number) => formatLength(m, system).replace(/ (cm|in)$/, '');
  return `W ${n(d.width)} × D ${n(d.depth)} × H ${n(d.height)} ${unit}`;
}

/**
 * Parses what a person types into a length field. Understands
 * "180", "180cm", "1.8 m", "1,8m", "74in", "74\"", "6'2\"", "6 ft 2 in", "6′ 2″", "6ft".
 * A bare number is read in the active unit system (cm or inches).
 * Returns metres, or null if it can't be understood.
 */
export function parseLength(input: string, system: UnitSystem): number | null {
  const s = input.trim().toLowerCase().replace(/,/g, '.').replace(/[′’]/g, "'").replace(/[″”]/g, '"');
  if (!s) return null;

  const feetInches = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?)?$/);
  if (feetInches) {
    const ft = parseFloat(feetInches[1]);
    const inch = feetInches[2] ? parseFloat(feetInches[2]) : 0;
    return ft * FOOT + inch * INCH;
  }

  const withUnit = s.match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|")?$/);
  if (!withUnit) return null;
  const value = parseFloat(withUnit[1]);
  if (!Number.isFinite(value)) return null;
  switch (withUnit[2]) {
    case 'mm':
      return value / 1000;
    case 'cm':
      return value / 100;
    case 'm':
      return value;
    case 'in':
    case 'inch':
    case 'inches':
    case '"':
      return value * INCH;
    default:
      return system === 'imperial' ? value * INCH : value / 100;
  }
}

/** Value to pre-fill an input with, in the active system (no unit suffix). */
export function toInputValue(meters: number, system: UnitSystem): string {
  if (system === 'imperial') return String(Math.round((meters / INCH) * 4) / 4);
  return String(Math.round(meters * 1000) / 10);
}

/** Regions that use imperial units for furniture. */
const IMPERIAL_REGIONS = new Set(['US', 'LR', 'MM']);

export function defaultUnitSystem(locale: string | undefined): UnitSystem {
  if (!locale) return 'metric';
  const region = locale.split(/[-_]/)[1]?.toUpperCase();
  return region && IMPERIAL_REGIONS.has(region) ? 'imperial' : 'metric';
}

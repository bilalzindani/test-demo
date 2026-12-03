/**
 * Made-to-measure products: options, prices and EXACT outer dimensions as pure functions.
 * The 3D builders in src/three/configurable/ read the same numbers, and unit tests check that the
 * generated geometry matches these dimensions to the millimetre.
 */
import type { BuilderId, ConfigurableProduct, OptionChoice, OptionGroup, Selection } from './types';
import type { Dimensions } from '../utils/units';
import { INCH } from '../utils/units';

// ── Shared finishes ─────────────────────────────────────────────────────────

export const FABRIC_CHOICES: OptionChoice[] = [
  { id: 'boucle-cream', label: 'Bouclé · Cream', swatch: '#e8e1d4' },
  { id: 'boucle-oat', label: 'Bouclé · Oat', swatch: '#cbbda5' },
  { id: 'velvet-emerald', label: 'Velvet · Emerald', swatch: '#1f5a46', priceDelta: 120 },
  { id: 'velvet-navy', label: 'Velvet · Navy', swatch: '#24304f', priceDelta: 120 },
  { id: 'velvet-rust', label: 'Velvet · Rust', swatch: '#9c4a2c', priceDelta: 120 },
  { id: 'velvet-blush', label: 'Velvet · Blush', swatch: '#d4a59c', priceDelta: 120 },
  { id: 'linen-stone', label: 'Linen · Stone', swatch: '#b7ac9c' },
  { id: 'linen-charcoal', label: 'Linen · Charcoal', swatch: '#4a4b4e' },
  { id: 'leather-cognac', label: 'Leather · Cognac', swatch: '#8a4b26', priceDelta: 450 },
  { id: 'leather-black', label: 'Leather · Black', swatch: '#2a2826', priceDelta: 450 },
];

export const WOOD_CHOICES: OptionChoice[] = [
  { id: 'oak', label: 'Natural oak', swatch: '#c49a6c' },
  { id: 'walnut', label: 'Walnut', swatch: '#6b4430', priceDelta: 90 },
  { id: 'black-oak', label: 'Black-stained oak', swatch: '#2b2724', priceDelta: 40 },
];

const LEG_CHOICES: OptionChoice[] = [
  ...WOOD_CHOICES.map((c) => ({ ...c, priceDelta: 0 })),
  { id: 'black-metal', label: 'Black metal', swatch: '#1c1c1c' },
];

const cm = (m: number) => `${Math.round(m * 100)} cm`;

function choice(group: OptionGroup, sel: Selection): string {
  const id = sel[group.id];
  return group.choices.some((c) => c.id === id) ? id : group.default;
}

// ── Sofa ────────────────────────────────────────────────────────────────────

export const SOFA_SPEC = {
  widths: { '2-seater': 1.8, '3-seater': 2.2, '4-seater': 2.6 } as Record<string, number>,
  depth: 0.95,
  chaiseDepth: 1.6,
  height: 0.82,
  seatHeight: 0.46,
  armHeight: 0.62,
  armWidth: 0.2,
  legHeight: 0.12,
};

const sofaOptions: OptionGroup[] = [
  {
    id: 'size',
    label: 'Size',
    kind: 'size',
    default: '3-seater',
    choices: [
      { id: '2-seater', label: '2-seater', hint: cm(SOFA_SPEC.widths['2-seater']) },
      { id: '3-seater', label: '3-seater', hint: cm(SOFA_SPEC.widths['3-seater']), priceDelta: 300 },
      { id: '4-seater', label: '4-seater', hint: cm(SOFA_SPEC.widths['4-seater']), priceDelta: 600 },
    ],
  },
  {
    id: 'shape',
    label: 'Layout',
    kind: 'choice',
    default: 'straight',
    choices: [
      { id: 'straight', label: 'Straight', hint: `${cm(SOFA_SPEC.depth)} deep` },
      { id: 'chaise-left', label: 'Chaise on left', hint: `${cm(SOFA_SPEC.chaiseDepth)} deep`, priceDelta: 450 },
      { id: 'chaise-right', label: 'Chaise on right', hint: `${cm(SOFA_SPEC.chaiseDepth)} deep`, priceDelta: 450 },
    ],
  },
  { id: 'fabric', label: 'Fabric', kind: 'swatch', default: 'boucle-oat', choices: FABRIC_CHOICES },
  { id: 'legs', label: 'Legs', kind: 'swatch', default: 'oak', choices: LEG_CHOICES },
];

export function sofaDimensions(sel: Selection): Dimensions {
  const size = choice(sofaOptions[0], sel);
  const shape = choice(sofaOptions[1], sel);
  return {
    width: SOFA_SPEC.widths[size],
    depth: shape === 'straight' ? SOFA_SPEC.depth : SOFA_SPEC.chaiseDepth,
    height: SOFA_SPEC.height,
  };
}

// ── Bed ─────────────────────────────────────────────────────────────────────

/** Mattress sizes [width, length] in metres. US sizes are exact inch conversions. */
export const MATTRESS_SIZES: Record<string, { label: string; w: number; l: number; hint: string }> = {
  single: { label: 'Single', w: 0.9, l: 2.0, hint: '90 × 200 cm mattress' },
  double: { label: 'Double', w: 1.4, l: 2.0, hint: '140 × 200 cm mattress' },
  queen: { label: 'Queen (EU)', w: 1.6, l: 2.0, hint: '160 × 200 cm mattress' },
  king: { label: 'King (EU)', w: 1.8, l: 2.0, hint: '180 × 200 cm mattress' },
  'us-queen': { label: 'US Queen', w: 60 * INCH, l: 80 * INCH, hint: '60 × 80 in mattress' },
  'us-king': { label: 'US King', w: 76 * INCH, l: 80 * INCH, hint: '76 × 80 in mattress' },
};

export const BED_SPEC = {
  sideRail: 0.05, // frame thickness each side of the mattress
  footRail: 0.06,
  headboardThickness: 0.1,
  headboardHeights: { low: 0.95, tall: 1.25 } as Record<string, number>,
  baseTop: 0.3,
  mattressThickness: 0.22,
  legHeight: 0.06,
};

const bedOptions: OptionGroup[] = [
  {
    id: 'size',
    label: 'Mattress size',
    kind: 'size',
    default: 'queen',
    choices: Object.entries(MATTRESS_SIZES).map(([id, m], i) => ({
      id,
      label: m.label,
      hint: m.hint,
      priceDelta: [0, 180, 260, 380, 260, 400][i],
    })),
  },
  {
    id: 'headboard',
    label: 'Headboard',
    kind: 'choice',
    default: 'low',
    choices: [
      { id: 'low', label: 'Classic', hint: `${cm(BED_SPEC.headboardHeights.low)} high` },
      { id: 'tall', label: 'Tall', hint: `${cm(BED_SPEC.headboardHeights.tall)} high`, priceDelta: 150 },
    ],
  },
  { id: 'fabric', label: 'Fabric', kind: 'swatch', default: 'linen-stone', choices: FABRIC_CHOICES.filter((f) => !f.id.startsWith('leather')) },
  {
    id: 'bedding',
    label: 'Show bedding',
    kind: 'choice',
    default: 'made',
    choices: [
      { id: 'made', label: 'Made bed' },
      { id: 'frame', label: 'Frame & mattress' },
    ],
  },
];

export function bedDimensions(sel: Selection): Dimensions {
  const m = MATTRESS_SIZES[choice(bedOptions[0], sel)];
  const head = choice(bedOptions[1], sel);
  return {
    width: m.w + 2 * BED_SPEC.sideRail,
    depth: m.l + BED_SPEC.footRail + BED_SPEC.headboardThickness,
    height: BED_SPEC.headboardHeights[head],
  };
}

// ── Coffee table ────────────────────────────────────────────────────────────

export const COFFEE_TABLE_SIZES: Record<string, { label: string; w: number; d: number; round: boolean }> = {
  'round-80': { label: 'Round Ø80', w: 0.8, d: 0.8, round: true },
  'round-100': { label: 'Round Ø100', w: 1.0, d: 1.0, round: true },
  'rect-110': { label: '110 × 60', w: 1.1, d: 0.6, round: false },
  'rect-130': { label: '130 × 70', w: 1.3, d: 0.7, round: false },
};

const coffeeOptions: OptionGroup[] = [
  {
    id: 'size',
    label: 'Shape & size',
    kind: 'size',
    default: 'round-100',
    choices: Object.entries(COFFEE_TABLE_SIZES).map(([id, s], i) => ({
      id,
      label: s.label,
      hint: s.round ? `${cm(s.w)} diameter` : `${cm(s.w)} × ${cm(s.d)}`,
      priceDelta: [0, 120, 40, 140][i],
    })),
  },
  {
    id: 'height',
    label: 'Height',
    kind: 'choice',
    default: '40',
    choices: [
      { id: '35', label: 'Low', hint: '35 cm' },
      { id: '40', label: 'Standard', hint: '40 cm' },
      { id: '45', label: 'High', hint: '45 cm' },
    ],
  },
  {
    id: 'top',
    label: 'Top',
    kind: 'swatch',
    default: 'oak',
    choices: [...WOOD_CHOICES, { id: 'marble', label: 'White marble', swatch: '#e9e7e3', priceDelta: 220 }],
  },
  { id: 'legs', label: 'Legs', kind: 'swatch', default: 'oak', choices: LEG_CHOICES },
];

export function coffeeTableDimensions(sel: Selection): Dimensions {
  const s = COFFEE_TABLE_SIZES[choice(coffeeOptions[0], sel)];
  return { width: s.w, depth: s.d, height: parseInt(choice(coffeeOptions[1], sel), 10) / 100 };
}

// ── Dining table ────────────────────────────────────────────────────────────

export const DINING_LENGTHS: Record<string, { length: number; seats: number }> = {
  '140': { length: 1.4, seats: 4 },
  '180': { length: 1.8, seats: 6 },
  '220': { length: 2.2, seats: 8 },
  '260': { length: 2.6, seats: 10 },
};
export const DINING_SPEC = { depth: 0.9, height: 0.75, topThickness: 0.04 };

const diningOptions: OptionGroup[] = [
  {
    id: 'length',
    label: 'Length',
    kind: 'size',
    default: '180',
    choices: Object.entries(DINING_LENGTHS).map(([id, l], i) => ({
      id,
      label: `${id} cm`,
      hint: `Seats ${l.seats}`,
      priceDelta: [0, 200, 420, 650][i],
    })),
  },
  { id: 'finish', label: 'Finish', kind: 'swatch', default: 'oak', choices: WOOD_CHOICES },
];

export function diningTableDimensions(sel: Selection): Dimensions {
  const l = DINING_LENGTHS[choice(diningOptions[0], sel)];
  return { width: l.length, depth: DINING_SPEC.depth, height: DINING_SPEC.height };
}

// ── Rug ─────────────────────────────────────────────────────────────────────

/** [short side, long side] in metres. The long side runs left-right (along the sofa). */
export const RUG_SIZES: Record<string, { label: string; short: number; long: number; round: boolean }> = {
  '120x170': { label: '120 × 170', short: 1.2, long: 1.7, round: false },
  '160x230': { label: '160 × 230', short: 1.6, long: 2.3, round: false },
  '200x300': { label: '200 × 300', short: 2.0, long: 3.0, round: false },
  '250x350': { label: '250 × 350', short: 2.5, long: 3.5, round: false },
  'round-150': { label: 'Round Ø150', short: 1.5, long: 1.5, round: true },
  'round-200': { label: 'Round Ø200', short: 2.0, long: 2.0, round: true },
};
export const RUG_THICKNESS = 0.012;

const rugOptions: OptionGroup[] = [
  {
    id: 'size',
    label: 'Size (cm)',
    kind: 'size',
    default: '160x230',
    choices: Object.entries(RUG_SIZES).map(([id, r], i) => ({
      id,
      label: r.label,
      hint: r.round ? 'Round' : `${(r.long * r.short).toFixed(1)} m²`,
      priceDelta: [0, 120, 260, 420, 60, 220][i],
    })),
  },
  {
    id: 'style',
    label: 'Style',
    kind: 'swatch',
    default: 'border-terracotta',
    choices: [
      { id: 'jute', label: 'Natural jute', swatch: '#b59a6e' },
      { id: 'wool-cream', label: 'Wool · Cream', swatch: '#e6dfd2', priceDelta: 80 },
      { id: 'wool-charcoal', label: 'Wool · Charcoal', swatch: '#3f4042', priceDelta: 80 },
      { id: 'border-terracotta', label: 'Border · Terracotta', swatch: '#b8653f', priceDelta: 120 },
      { id: 'border-indigo', label: 'Border · Indigo', swatch: '#33416b', priceDelta: 120 },
    ],
  },
];

export function rugDimensions(sel: Selection): Dimensions {
  const r = RUG_SIZES[choice(rugOptions[0], sel)];
  return { width: r.long, depth: r.short, height: RUG_THICKNESS };
}

// ── Shelving ────────────────────────────────────────────────────────────────

export const SHELF_SPEC = { cellWidth: 0.4, cellHeight: 0.36, board: 0.02, depth: 0.39, plinth: 0.04 };

const shelvingOptions: OptionGroup[] = [
  {
    id: 'columns',
    label: 'Columns',
    kind: 'size',
    default: '3',
    choices: ['2', '3', '4', '5'].map((n, i) => ({
      id: n,
      label: n,
      hint: cm(Number(n) * SHELF_SPEC.cellWidth + (Number(n) + 1) * SHELF_SPEC.board),
      priceDelta: i * 90,
    })),
  },
  {
    id: 'rows',
    label: 'Rows',
    kind: 'size',
    default: '4',
    choices: ['2', '3', '4', '5'].map((n, i) => ({
      id: n,
      label: n,
      hint: cm(Number(n) * SHELF_SPEC.cellHeight + (Number(n) + 1) * SHELF_SPEC.board + SHELF_SPEC.plinth),
      priceDelta: i * 70,
    })),
  },
  {
    id: 'finish',
    label: 'Finish',
    kind: 'swatch',
    default: 'oak',
    choices: [...WOOD_CHOICES, { id: 'white', label: 'White lacquer', swatch: '#f1eee8' }],
  },
];

export function shelvingDimensions(sel: Selection): Dimensions {
  const cols = Number(choice(shelvingOptions[0], sel));
  const rows = Number(choice(shelvingOptions[1], sel));
  const { cellWidth, cellHeight, board, depth, plinth } = SHELF_SPEC;
  return {
    width: cols * cellWidth + (cols + 1) * board,
    depth,
    height: rows * cellHeight + (rows + 1) * board + plinth,
  };
}

// ── Products ────────────────────────────────────────────────────────────────

const DIMENSION_FNS: Record<BuilderId, (sel: Selection) => Dimensions> = {
  sofa: sofaDimensions,
  bed: bedDimensions,
  'coffee-table': coffeeTableDimensions,
  'dining-table': diningTableDimensions,
  rug: rugDimensions,
  shelving: shelvingDimensions,
};

export const MADE_TO_MEASURE: ConfigurableProduct[] = [
  {
    kind: 'configurable',
    id: 'haven-modular-sofa',
    builder: 'sofa',
    name: 'Haven Modular Sofa',
    category: 'sofas',
    price: 1590,
    placement: 'floor',
    badge: 'Made to measure',
    description:
      'Deep, soft-edged sofa built to order. Pick 2, 3 or 4 seats, add a chaise on either side, then choose fabric and legs. See the exact size you ordered in your room before you buy.',
    highlights: ['46 cm seat height', 'Removable cushion covers', 'Chaise on either side'],
    thumbnail: 'thumbs/haven-modular-sofa.webp',
    options: sofaOptions,
  },
  {
    kind: 'configurable',
    id: 'nook-upholstered-bed',
    builder: 'bed',
    name: 'Nook Upholstered Bed',
    category: 'bedroom',
    price: 890,
    placement: 'floor',
    badge: 'Made to measure',
    description:
      'Upholstered bed frame in EU and US mattress sizes. Compare a Double with a King in your bedroom and check the walkway around it before deciding.',
    highlights: ['EU & US mattress sizes', 'Classic or tall headboard', 'Solid slatted base'],
    thumbnail: 'thumbs/nook-upholstered-bed.webp',
    options: bedOptions,
  },
  {
    kind: 'configurable',
    id: 'arc-coffee-table',
    builder: 'coffee-table',
    name: 'Arc Coffee Table',
    category: 'tables',
    price: 420,
    placement: 'floor',
    badge: 'Made to measure',
    description: 'Round or rectangular coffee table in three heights, with wood or marble top and wood or metal legs.',
    highlights: ['Round or rectangular', 'Three heights', 'Marble or wood top'],
    thumbnail: 'thumbs/arc-coffee-table.webp',
    options: coffeeOptions,
  },
  {
    kind: 'configurable',
    id: 'long-dining-table',
    builder: 'dining-table',
    name: 'Long Dining Table',
    category: 'dining',
    price: 990,
    placement: 'floor',
    badge: 'Made to measure',
    description: 'Solid-top dining table from 140 to 260 cm, for 4 to 10 people. Make sure chairs still slide out before you order.',
    highlights: ['Seats 4–10', '75 cm dining height', '4 cm solid top'],
    thumbnail: 'thumbs/long-dining-table.webp',
    options: diningOptions,
  },
  {
    kind: 'configurable',
    id: 'loom-area-rug',
    builder: 'rug',
    name: 'Loom Area Rug',
    category: 'rugs',
    price: 240,
    placement: 'floor',
    badge: 'Made to measure',
    description: 'Flat-woven rug in six sizes, from natural jute to bordered wool. Picking the right rug size is where AR helps most.',
    highlights: ['6 standard sizes', 'Low 12 mm pile', 'Round options'],
    thumbnail: 'thumbs/loom-area-rug.webp',
    options: rugOptions,
  },
  {
    kind: 'configurable',
    id: 'grid-shelving',
    builder: 'shelving',
    name: 'Grid Shelving',
    category: 'storage',
    price: 260,
    placement: 'floor',
    badge: 'Made to measure',
    description: 'Modular open shelving from 2×2 to 5×5 cubbies. Fit it exactly to an alcove or wall.',
    highlights: ['40 × 36 cm cubbies', '39 cm deep', 'Wood or white'],
    thumbnail: 'thumbs/grid-shelving.webp',
    options: shelvingOptions,
  },
];

export function defaultSelection(product: ConfigurableProduct): Selection {
  return Object.fromEntries(product.options.map((g) => [g.id, g.default]));
}

/** Fills in defaults and drops unknown values. */
export function normalizeSelection(product: ConfigurableProduct, sel: Selection | undefined): Selection {
  const out: Selection = {};
  for (const g of product.options) out[g.id] = choice(g, sel ?? {});
  return out;
}

export function configurableDimensions(product: ConfigurableProduct, sel: Selection): Dimensions {
  return DIMENSION_FNS[product.builder](normalizeSelection(product, sel));
}

export function configurablePrice(product: ConfigurableProduct, sel: Selection): number {
  const s = normalizeSelection(product, sel);
  return product.options.reduce((sum, g) => sum + (g.choices.find((c) => c.id === s[g.id])?.priceDelta ?? 0), product.price);
}

export function describeSelection(product: ConfigurableProduct, sel: Selection): string {
  const s = normalizeSelection(product, sel);
  return product.options
    .filter((g) => g.id !== 'bedding')
    .map((g) => g.choices.find((c) => c.id === s[g.id])?.label)
    .filter(Boolean)
    .join(' · ');
}

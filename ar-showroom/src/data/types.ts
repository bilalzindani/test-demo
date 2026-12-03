import type { Dimensions } from '../utils/units';

export type CategoryId = 'sofas' | 'armchairs' | 'dining' | 'tables' | 'storage' | 'bedroom' | 'rugs' | 'decor';

/** Where the item goes in AR: any horizontal surface (floor, table top) or a wall. */
export type Placement = 'floor' | 'wall';

export interface Credit {
  source: string;
  url: string;
  authors: string[];
  license: string;
}

export interface OptionChoice {
  id: string;
  label: string;
  /** Secondary text, e.g. "220 cm wide". */
  hint?: string;
  /** CSS colour shown as a swatch. */
  swatch?: string;
  /** Added to the base price. */
  priceDelta?: number;
}

export interface OptionGroup {
  id: string;
  label: string;
  kind: 'size' | 'swatch' | 'choice';
  choices: OptionChoice[];
  default: string;
}

/** Chosen option per group id, e.g. { size: '3-seater', fabric: 'boucle-oat' }. */
export type Selection = Record<string, string>;

export type BuilderId = 'sofa' | 'bed' | 'coffee-table' | 'dining-table' | 'rug' | 'shelving';

interface ProductBase {
  id: string;
  name: string;
  category: CategoryId;
  /** Base price in BRAND.currency. */
  price: number;
  placement: Placement;
  badge?: string;
  description: string;
  highlights: string[];
  /** Path relative to the site root, or a data URL (Studio items). */
  thumbnail: string | null;
  credit?: Credit;
}

/** A ready-made 3D model (GLB) at true scale. */
export interface ModelProduct extends ProductBase {
  kind: 'model';
  model: string;
  dimensions: Dimensions;
  triangles: number;
  fileSize: number;
  materials: string[];
}

/** Built in code at exactly the chosen size and finish. */
export interface ConfigurableProduct extends ProductBase {
  kind: 'configurable';
  builder: BuilderId;
  options: OptionGroup[];
}

/** Uploaded in the Studio and stored on this device. */
export interface StudioProduct extends ProductBase {
  kind: 'studio';
  studioId: string;
  dimensions: Dimensions;
}

export type Product = ModelProduct | ConfigurableProduct | StudioProduct;

export interface Category {
  id: CategoryId;
  label: string;
}

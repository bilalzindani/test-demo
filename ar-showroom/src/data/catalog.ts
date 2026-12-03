import generated from './catalog.generated.json';
import { MADE_TO_MEASURE, configurableDimensions, configurablePrice } from './madeToMeasure';
import { CUSTOM_PRODUCTS } from './customProducts';
import type { Category, CategoryId, ModelProduct, Product, Selection } from './types';
import type { Dimensions } from '../utils/units';

export const CATEGORIES: Category[] = [
  { id: 'sofas', label: 'Sofas' },
  { id: 'armchairs', label: 'Armchairs' },
  { id: 'tables', label: 'Coffee & side tables' },
  { id: 'dining', label: 'Dining' },
  { id: 'storage', label: 'Storage' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'rugs', label: 'Rugs' },
  { id: 'decor', label: 'Decor & plants' },
];

export function categoryLabel(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

const MODEL_PRODUCTS: ModelProduct[] = (generated.products as Omit<ModelProduct, 'kind'>[]).map((p) => ({
  ...p,
  kind: 'model',
  placement: p.placement as ModelProduct['placement'],
  category: p.category as CategoryId,
}));

/** Built-in catalogue: made-to-measure products first, then ready-made models, then your own. */
export const BUILTIN_PRODUCTS: Product[] = [...MADE_TO_MEASURE, ...MODEL_PRODUCTS, ...CUSTOM_PRODUCTS];

export function findBuiltinProduct(id: string): Product | undefined {
  return BUILTIN_PRODUCTS.find((p) => p.id === id);
}

/** Real-world outer dimensions for a product with the given options. */
export function productDimensions(product: Product, selection: Selection = {}): Dimensions {
  return product.kind === 'configurable' ? configurableDimensions(product, selection) : product.dimensions;
}

export function productPrice(product: Product, selection: Selection = {}): number {
  return product.kind === 'configurable' ? configurablePrice(product, selection) : product.price;
}

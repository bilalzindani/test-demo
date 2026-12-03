import {
  computeLinePrice,
  validateModifierSelection,
  type MenuCategoryDto,
  type MenuItemDto,
} from '@tableflow/shared';
import type { CartLine } from '../../lib/guest-store';

export type ItemIndex = Map<string, { item: MenuItemDto; category: MenuCategoryDto }>;

export function indexMenu(categories: MenuCategoryDto[]): ItemIndex {
  const idx: ItemIndex = new Map();
  for (const category of categories) for (const item of category.items) idx.set(item.id, { item, category });
  return idx;
}

/** Cheapest possible price: base plus the cheapest required options. Shown as "from" when options change the price. */
export function priceFrom(item: MenuItemDto): { amount: number; varies: boolean } {
  let amount = item.price;
  let varies = false;
  for (const g of item.modifierGroups) {
    const deltas = g.options
      .filter((o) => o.isAvailable)
      .map((o) => o.priceDelta)
      .sort((a, b) => a - b);
    if (deltas.some((d) => d !== 0)) varies = true;
    amount += deltas.slice(0, g.minSelect).reduce((a, b) => a + b, 0);
  }
  return { amount, varies };
}

export interface PricedLine {
  line: CartLine;
  item: MenuItemDto | null;
  options: { group: string; option: string; priceDelta: number }[];
  unitPrice: number;
  lineTotal: number;
  /** Why this line can no longer be ordered, if it cannot. */
  problem: string | null;
}

/** Re-checks every cart line against the live menu: prices, availability and option rules may have changed since it was added. */
export function priceCart(lines: CartLine[], index: ItemIndex): PricedLine[] {
  return lines.map((line) => {
    const hit = index.get(line.menuItemId);
    if (!hit)
      return { line, item: null, options: [], unitPrice: 0, lineTotal: 0, problem: 'No longer on the menu' };
    const { item } = hit;
    const sel = validateModifierSelection(item.modifierGroups, line.optionIds);
    if (!sel.ok)
      return {
        line,
        item,
        options: [],
        unitPrice: item.price,
        lineTotal: item.price * line.quantity,
        problem: sel.message,
      };
    const { unitPrice, lineTotal } = computeLinePrice({
      basePrice: item.price,
      optionDeltas: sel.selected.map((s) => s.priceDelta),
      quantity: line.quantity,
    });
    return {
      line,
      item,
      options: sel.selected,
      unitPrice,
      lineTotal,
      problem: item.isAvailable ? null : 'Sold out',
    };
  });
}

const SUGGEST_RANK = (i: MenuItemDto) =>
  i.tags.includes('bestseller') ? 0 : i.tags.includes('chef-special') ? 1 : 2;

/**
 * "Goes well with": a few available dishes from courses the cart does not have yet
 * (a drink, a bread, a dessert...), bestsellers first. Simple, explainable, and it lifts ticket size.
 */
export function suggestions(
  categories: MenuCategoryDto[],
  lines: CartLine[],
  index: ItemIndex,
  limit = 3,
): MenuItemDto[] {
  if (!lines.length) return [];
  const inCart = new Set(lines.map((l) => index.get(l.menuItemId)?.category.id).filter(Boolean));
  const picks: MenuItemDto[] = [];
  for (const c of categories) {
    if (inCart.has(c.id)) continue;
    const best = c.items
      .filter((i) => i.isAvailable)
      .sort((a, b) => SUGGEST_RANK(a) - SUGGEST_RANK(b) || a.price - b.price)[0];
    if (best) picks.push(best);
  }
  return picks.sort((a, b) => SUGGEST_RANK(a) - SUGGEST_RANK(b)).slice(0, limit);
}

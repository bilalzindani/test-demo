import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  isWithinWindow,
  localClock,
  type AdminMenuCategoryDto,
  type AdminMenuItemDto,
  type MenuCategoryDto,
  type MenuGroupDto,
} from '@tableflow/shared';
import type { DbOrTx } from '../db/client';
import { schema } from '../db/client';

type ItemRow = typeof schema.menuItems.$inferSelect;
type CategoryRow = typeof schema.menuCategories.$inferSelect;

/** Loads modifier groups (with options) for a set of items, keyed by item id. */
export async function loadModifierGroups(
  db: DbOrTx,
  itemIds: string[],
): Promise<Map<string, MenuGroupDto[]>> {
  const byItem = new Map<string, MenuGroupDto[]>();
  if (itemIds.length === 0) return byItem;
  const groups = await db
    .select()
    .from(schema.modifierGroups)
    .where(inArray(schema.modifierGroups.itemId, itemIds))
    .orderBy(asc(schema.modifierGroups.sortOrder), asc(schema.modifierGroups.name));
  const options = groups.length
    ? await db
        .select()
        .from(schema.modifierOptions)
        .where(
          inArray(
            schema.modifierOptions.groupId,
            groups.map((g) => g.id),
          ),
        )
        .orderBy(asc(schema.modifierOptions.sortOrder), asc(schema.modifierOptions.name))
    : [];
  const optionsByGroup = new Map<string, MenuGroupDto['options']>();
  for (const o of options) {
    const list = optionsByGroup.get(o.groupId) ?? [];
    list.push({ id: o.id, name: o.name, priceDelta: o.priceDelta, isAvailable: o.isAvailable });
    optionsByGroup.set(o.groupId, list);
  }
  for (const g of groups) {
    const list = byItem.get(g.itemId) ?? [];
    list.push({
      id: g.id,
      name: g.name,
      minSelect: g.minSelect,
      maxSelect: g.maxSelect,
      options: optionsByGroup.get(g.id) ?? [],
    });
    byItem.set(g.itemId, list);
  }
  return byItem;
}

function itemDto(i: ItemRow, groups: MenuGroupDto[]): AdminMenuItemDto {
  return {
    id: i.id,
    categoryId: i.categoryId,
    name: i.name,
    description: i.description,
    price: i.price,
    imageUrl: i.imageUrl,
    isVeg: i.isVeg,
    spiceLevel: i.spiceLevel,
    allergens: i.allergens,
    tags: i.tags,
    prepMinutes: i.prepMinutes,
    isAvailable: i.isAvailable,
    isActive: i.isActive,
    sortOrder: i.sortOrder,
    modifierGroups: groups,
  };
}

export function categoryOpenNow(
  c: Pick<CategoryRow, 'availableFrom' | 'availableTo'>,
  timezone: string,
  now: Date,
): boolean {
  return isWithinWindow(localClock(now, timezone).minutes, c.availableFrom, c.availableTo);
}

/** The menu a guest sees: active categories open right now, active items (sold-out ones flagged, not hidden). */
export async function loadGuestMenu(
  db: DbOrTx,
  restaurant: { id: string; timezone: string },
  now = new Date(),
) {
  const categories = (
    await db
      .select()
      .from(schema.menuCategories)
      .where(
        and(eq(schema.menuCategories.restaurantId, restaurant.id), eq(schema.menuCategories.isActive, true)),
      )
      .orderBy(asc(schema.menuCategories.sortOrder), asc(schema.menuCategories.name))
  ).filter((c) => categoryOpenNow(c, restaurant.timezone, now));

  const items = categories.length
    ? await db
        .select()
        .from(schema.menuItems)
        .where(
          and(
            eq(schema.menuItems.restaurantId, restaurant.id),
            eq(schema.menuItems.isActive, true),
            inArray(
              schema.menuItems.categoryId,
              categories.map((c) => c.id),
            ),
          ),
        )
        .orderBy(asc(schema.menuItems.sortOrder), asc(schema.menuItems.name))
    : [];
  const groups = await loadModifierGroups(
    db,
    items.map((i) => i.id),
  );

  const result: MenuCategoryDto[] = categories
    .map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      station: c.station,
      availableFrom: c.availableFrom,
      availableTo: c.availableTo,
      items: items
        .filter((i) => i.categoryId === c.id)
        .map((i) => {
          const { isActive: _a, sortOrder: _s, ...dto } = itemDto(i, groups.get(i.id) ?? []);
          return dto;
        }),
    }))
    .filter((c) => c.items.length > 0);
  return { categories: result };
}

/** Everything, including inactive categories and archived items, for the menu editor. */
export async function loadAdminMenu(
  db: DbOrTx,
  restaurantId: string,
): Promise<{ categories: AdminMenuCategoryDto[] }> {
  const categories = await db
    .select()
    .from(schema.menuCategories)
    .where(eq(schema.menuCategories.restaurantId, restaurantId))
    .orderBy(asc(schema.menuCategories.sortOrder), asc(schema.menuCategories.name));
  const items = await db
    .select()
    .from(schema.menuItems)
    .where(eq(schema.menuItems.restaurantId, restaurantId))
    .orderBy(asc(schema.menuItems.sortOrder), asc(schema.menuItems.name));
  const groups = await loadModifierGroups(
    db,
    items.map((i) => i.id),
  );
  return {
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      station: c.station,
      availableFrom: c.availableFrom,
      availableTo: c.availableTo,
      isActive: c.isActive,
      sortOrder: c.sortOrder,
      items: items.filter((i) => i.categoryId === c.id).map((i) => itemDto(i, groups.get(i.id) ?? [])),
    })),
  };
}

export interface ModifierOptionDef {
  id: string;
  name: string;
  priceDelta: number;
  isAvailable: boolean;
}

export interface ModifierGroupDef {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: ModifierOptionDef[];
}

export interface SelectedModifier {
  group: string;
  option: string;
  priceDelta: number;
}

export type ModifierValidation =
  | { ok: true; selected: SelectedModifier[] }
  | {
      ok: false;
      code: 'OPTION_NOT_FOUND' | 'OPTION_UNAVAILABLE' | 'DUPLICATE_OPTION' | 'SELECTION_COUNT';
      message: string;
    };

/**
 * Checks a guest's option ids against an item's modifier groups.
 * Returns the selection as a price snapshot in group order, ready to store on the order line.
 */
export function validateModifierSelection(
  groups: ModifierGroupDef[],
  optionIds: string[],
): ModifierValidation {
  if (new Set(optionIds).size !== optionIds.length) {
    return { ok: false, code: 'DUPLICATE_OPTION', message: 'The same option was selected twice.' };
  }

  const owner = new Map<string, { group: ModifierGroupDef; option: ModifierOptionDef }>();
  for (const group of groups) for (const option of group.options) owner.set(option.id, { group, option });

  const counts = new Map<string, number>();
  for (const id of optionIds) {
    const hit = owner.get(id);
    if (!hit)
      return { ok: false, code: 'OPTION_NOT_FOUND', message: 'One of the selected options does not exist.' };
    if (!hit.option.isAvailable) {
      return {
        ok: false,
        code: 'OPTION_UNAVAILABLE',
        message: `"${hit.option.name}" is not available right now.`,
      };
    }
    counts.set(hit.group.id, (counts.get(hit.group.id) ?? 0) + 1);
  }

  for (const group of groups) {
    const n = counts.get(group.id) ?? 0;
    if (n < group.minSelect || n > group.maxSelect) {
      const rule =
        group.minSelect === group.maxSelect
          ? `exactly ${group.minSelect}`
          : group.minSelect === 0
            ? `up to ${group.maxSelect}`
            : `between ${group.minSelect} and ${group.maxSelect}`;
      return { ok: false, code: 'SELECTION_COUNT', message: `Choose ${rule} for "${group.name}".` };
    }
  }

  const chosen = new Set(optionIds);
  const selected: SelectedModifier[] = [];
  for (const group of groups) {
    for (const option of group.options) {
      if (chosen.has(option.id))
        selected.push({ group: group.name, option: option.name, priceDelta: option.priceDelta });
    }
  }
  return { ok: true, selected };
}

/** Default selection for a fresh item sheet: the first available option of every required single-choice group. */
export function defaultSelection(groups: ModifierGroupDef[]): string[] {
  const ids: string[] = [];
  for (const g of groups) {
    if (g.minSelect >= 1) {
      g.options
        .filter((o) => o.isAvailable)
        .slice(0, g.minSelect)
        .forEach((o) => ids.push(o.id));
    }
  }
  return ids;
}

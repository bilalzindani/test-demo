import { useMemo, useState } from 'react';
import {
  computeLinePrice,
  defaultSelection,
  validateModifierSelection,
  type MenuItemDto,
} from '@tableflow/shared';
import { Button, cn, Sheet, Stepper, Textarea } from '../../components/ui';
import { money } from '../../lib/format';
import { Spice, Tags, VegMark, capitalize } from './bits';

interface Props {
  item: MenuItemDto | null;
  currency: string;
  canOrder: boolean;
  onClose: () => void;
  onAdd: (line: { menuItemId: string; quantity: number; optionIds: string[]; note?: string }) => void;
}

export function ItemSheet({ item, ...rest }: Props) {
  // Keyed so every opening starts from a fresh default selection.
  return item ? <ItemSheetBody key={item.id} item={item} {...rest} /> : null;
}

function ItemSheetBody({ item, currency, canOrder, onClose, onAdd }: Props & { item: MenuItemDto }) {
  const [selected, setSelected] = useState<string[]>(() => defaultSelection(item.modifierGroups));
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  const validation = useMemo(
    () => validateModifierSelection(item.modifierGroups, selected),
    [item, selected],
  );
  const total = useMemo(() => {
    const deltas = item.modifierGroups.flatMap((g) =>
      g.options.filter((o) => selected.includes(o.id)).map((o) => o.priceDelta),
    );
    return computeLinePrice({ basePrice: item.price, optionDeltas: deltas, quantity }).lineTotal;
  }, [item, selected, quantity]);

  const toggle = (groupId: string, optionId: string) => {
    const group = item.modifierGroups.find((g) => g.id === groupId)!;
    const inGroup = new Set(group.options.map((o) => o.id));
    setSelected((cur) => {
      if (group.maxSelect === 1) return [...cur.filter((id) => !inGroup.has(id)), optionId];
      if (cur.includes(optionId)) return cur.filter((id) => id !== optionId);
      if (cur.filter((id) => inGroup.has(id)).length >= group.maxSelect) return cur;
      return [...cur, optionId];
    });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={item.name}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <VegMark veg={item.isVeg} />
          <Spice level={item.spiceLevel} />
          <Tags tags={item.tags} />
        </span>
      }
      footer={
        <div className="flex items-center gap-3 pb-1">
          <Stepper value={quantity} onChange={setQuantity} min={1} label="portions" />
          <Button
            variant="brand"
            size="lg"
            className="flex-1"
            disabled={!canOrder || !item.isAvailable || !validation.ok}
            onClick={() => {
              onAdd({ menuItemId: item.id, quantity, optionIds: selected, note: note.trim() || undefined });
              onClose();
            }}
          >
            {item.isAvailable ? `Add · ${money(total, currency)}` : 'Sold out'}
          </Button>
        </div>
      }
    >
      {item.imageUrl && (
        <img src={item.imageUrl} alt="" className="mb-4 aspect-[16/9] w-full rounded-2xl object-cover" />
      )}
      {item.description && <p className="text-sm leading-relaxed text-stone-600">{item.description}</p>}
      {item.allergens.length > 0 && (
        <p className="mt-2 text-xs text-stone-500">
          <span className="font-medium text-stone-700">Contains:</span>{' '}
          {item.allergens.map(capitalize).join(', ')}
        </p>
      )}

      <div className="mt-5 space-y-6">
        {item.modifierGroups.map((g) => {
          const count = g.options.filter((o) => selected.includes(o.id)).length;
          const rule =
            g.minSelect > 0
              ? g.minSelect === g.maxSelect
                ? g.minSelect === 1
                  ? 'Pick one'
                  : `Pick ${g.minSelect}`
                : `Pick ${g.minSelect}–${g.maxSelect}`
              : `Optional · up to ${g.maxSelect}`;
          const single = g.maxSelect === 1;
          return (
            <fieldset key={g.id}>
              <legend className="flex w-full items-baseline justify-between">
                <span className="font-semibold">{g.name}</span>
                <span
                  className={cn('text-xs', g.minSelect > count ? 'font-medium text-brand' : 'text-stone-500')}
                >
                  {g.minSelect > 0 ? `Required · ${rule}` : rule}
                </span>
              </legend>
              <div className="mt-2 divide-y divide-stone-100 rounded-2xl border border-stone-200">
                {g.options.map((o) => {
                  const checked = selected.includes(o.id);
                  return (
                    <label
                      key={o.id}
                      className={cn(
                        'flex items-center gap-3 px-4 py-3',
                        o.isAvailable ? 'cursor-pointer' : 'opacity-50',
                      )}
                    >
                      <input
                        type={single ? 'radio' : 'checkbox'}
                        name={g.id}
                        checked={checked}
                        disabled={!o.isAvailable}
                        onChange={() => toggle(g.id, o.id)}
                        className="size-5 accent-[var(--color-brand)]"
                      />
                      <span className="flex-1 text-sm">{o.name}</span>
                      {!o.isAvailable ? (
                        <span className="text-xs text-stone-500">Unavailable</span>
                      ) : (
                        o.priceDelta !== 0 && (
                          <span className="tabular text-sm text-stone-600">
                            {o.priceDelta > 0 ? '+' : '−'}
                            {money(Math.abs(o.priceDelta), currency)}
                          </span>
                        )
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}

        <div>
          <label htmlFor="item-note" className="font-semibold">
            Note for the kitchen <span className="text-xs font-normal text-stone-500">(optional)</span>
          </label>
          <Textarea
            id="item-note"
            className="mt-2"
            maxLength={200}
            placeholder="e.g. no onions, less oil"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>
      {!validation.ok && <p className="mt-4 text-sm text-brand">{validation.message}</p>}
    </Sheet>
  );
}

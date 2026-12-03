import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CircleAlert, Plus, Trash2 } from 'lucide-react';
import type { MenuCategoryDto, MenuItemDto, OrderDto } from '@tableflow/shared';
import { Button, Input, Sheet, Stepper, Textarea } from '../../components/ui';
import { errorMessage, isApiError, requestWithStatus } from '../../lib/api';
import { money } from '../../lib/format';
import { loadGuestName, pendingOrderKey, saveGuestName, type CartLine } from '../../lib/guest-store';
import { priceCart, suggestions, type ItemIndex } from './menu-utils';

interface Props {
  open: boolean;
  onClose: () => void;
  token: string;
  sessionId: string;
  currency: string;
  canOrder: boolean;
  categories: MenuCategoryDto[];
  index: ItemIndex;
  cart: {
    lines: CartLine[];
    setQuantity: (key: string, q: number) => void;
    remove: (keys: string[]) => void;
    clear: () => void;
  };
  onPlaced: (order: OrderDto, replayed: boolean) => void;
  onAddSuggestion: (item: MenuItemDto) => void;
  onError: (err: unknown) => void;
}

export function CartSheet({
  open,
  onClose,
  token,
  sessionId,
  currency,
  canOrder,
  categories,
  index,
  cart,
  onPlaced,
  onAddSuggestion,
  onError,
}: Props) {
  const [name, setName] = useState(loadGuestName);
  const [note, setNote] = useState('');
  const [failedItem, setFailedItem] = useState<string | null>(null);

  const priced = useMemo(() => priceCart(cart.lines, index), [cart.lines, index]);
  const blocked = priced.filter((p) => p.problem || p.line.menuItemId === failedItem);
  const subtotal = priced.filter((p) => !p.problem).reduce((s, p) => s + p.lineTotal, 0);
  const extras = useMemo(() => suggestions(categories, cart.lines, index), [categories, cart.lines, index]);

  const place = useMutation({
    mutationFn: fetchOrder,
    onSuccess: ({ order, replayed }) => {
      pendingOrderKey.clear(sessionId);
      cart.clear();
      setNote('');
      setFailedItem(null);
      onPlaced(order, replayed);
    },
    onError: (err) => {
      // A response came back, so the server did not take this attempt: the next try gets a fresh key.
      // No response (offline) keeps the key, so a retry cannot create a duplicate order.
      if (isApiError(err) && err.status !== 0) pendingOrderKey.clear(sessionId);
      if (isApiError(err, 'ITEM_UNAVAILABLE'))
        setFailedItem((err.details as { menuItemId?: string } | undefined)?.menuItemId ?? null);
      onError(err);
    },
  });

  async function fetchOrder(): Promise<{ order: OrderDto; replayed: boolean }> {
    if (name.trim()) saveGuestName(name);
    const { data, status } = await requestWithStatus<{ order: OrderDto }>('/guest/orders', {
      token,
      body: {
        idempotencyKey: pendingOrderKey.get(sessionId),
        guestName: name.trim() || undefined,
        note: note.trim() || undefined,
        items: cart.lines.map((l) => ({
          menuItemId: l.menuItemId,
          quantity: l.quantity,
          optionIds: l.optionIds,
          note: l.note,
        })),
      },
    });
    // 200 instead of 201: the server already had this order from an earlier attempt whose response was lost.
    return { order: data.order, replayed: status === 200 };
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your order"
      description="Review it, then send it straight to the kitchen."
      footer={
        <div className="pb-1">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-sm text-stone-500">Subtotal</span>
            <span className="tabular text-lg font-semibold">{money(subtotal, currency)}</span>
          </div>
          {place.isError && !isApiError(place.error, 'ITEM_UNAVAILABLE') && (
            <p
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" /> {errorMessage(place.error)}
            </p>
          )}
          <Button
            variant="brand"
            size="xl"
            block
            loading={place.isPending}
            disabled={!canOrder || blocked.length > 0 || cart.lines.length === 0}
            onClick={() => place.mutate()}
          >
            {blocked.length > 0 ? 'Remove unavailable items to continue' : 'Send to kitchen'}
          </Button>
          <p className="mt-2 text-center text-xs text-stone-500">
            Tax and service charge are added to the table’s bill.
          </p>
        </div>
      }
    >
      {cart.lines.length === 0 ? (
        <p className="py-8 text-center text-sm text-stone-500">Your cart is empty.</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {priced.map((p) => {
            const problem = p.problem ?? (p.line.menuItemId === failedItem ? 'Just sold out' : null);
            return (
              <li key={p.line.key} className="flex gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.item?.name ?? 'Unavailable item'}</p>
                  {p.options.length > 0 && (
                    <p className="text-sm text-stone-500">{p.options.map((o) => o.option).join(' · ')}</p>
                  )}
                  {p.line.note && <p className="text-sm text-stone-500 italic">“{p.line.note}”</p>}
                  {problem ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-red-600">
                      <CircleAlert className="size-4" /> {problem}
                    </p>
                  ) : (
                    <p className="tabular mt-1 text-sm font-semibold">{money(p.lineTotal, currency)}</p>
                  )}
                </div>
                {problem ? (
                  <Button size="sm" variant="outline" onClick={() => cart.remove([p.line.key])}>
                    <Trash2 className="size-4" /> Remove
                  </Button>
                ) : (
                  <Stepper
                    size="sm"
                    value={p.line.quantity}
                    min={0}
                    onChange={(q) => cart.setQuantity(p.line.key, q)}
                    label={p.item?.name ?? 'items'}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {extras.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-semibold">Goes well with</p>
          <div className="scrollbar-none -mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
            {extras.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onAddSuggestion(item)}
                className="flex w-40 shrink-0 flex-col rounded-2xl border border-stone-200 p-3 text-left transition hover:border-stone-300"
              >
                <span className="line-clamp-1 text-sm font-medium">{item.name}</span>
                <span className="tabular mt-0.5 text-sm text-stone-500">{money(item.price, currency)}</span>
                <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand">
                  <Plus className="size-3.5" /> Add
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5 space-y-3">
        <div>
          <label htmlFor="guest-name" className="text-sm font-medium">
            Your name{' '}
            <span className="font-normal text-stone-500">(optional, helps when sharing a table)</span>
          </label>
          <Input
            id="guest-name"
            className="mt-1.5"
            maxLength={40}
            autoComplete="given-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Sara"
          />
        </div>
        <div>
          <label htmlFor="order-note" className="text-sm font-medium">
            Note for the whole order <span className="font-normal text-stone-500">(optional)</span>
          </label>
          <Textarea
            id="order-note"
            className="mt-1.5"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. we’re celebrating a birthday"
          />
        </div>
      </div>
    </Sheet>
  );
}

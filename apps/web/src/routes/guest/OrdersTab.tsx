import { useMutation } from '@tanstack/react-query';
import { BellRing, ChefHat, CircleCheck, Clock, Soup, UtensilsCrossed } from 'lucide-react';
import {
  minutesRemaining,
  REQUEST_TYPE_LABELS,
  type GuestSessionView,
  type OrderDto,
} from '@tableflow/shared';
import { Badge, Button, Card, cn, EmptyState } from '../../components/ui';
import { request } from '../../lib/api';
import { ago, clock, money } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import { OrderStatusBadge } from './bits';

interface Props {
  view: GuestSessionView;
  token: string;
  onBrowse: () => void;
  onError: (err: unknown) => void;
  onChanged: () => void;
}

const STEPS = [
  { key: 'PLACED', label: 'Sent', icon: Clock },
  { key: 'PREPARING', label: 'Cooking', icon: ChefHat },
  { key: 'READY', label: 'Ready', icon: Soup },
  { key: 'SERVED', label: 'Served', icon: CircleCheck },
] as const;

export function OrdersTab({ view, token, onBrowse, onError, onChanged }: Props) {
  const now = useNow(10_000);
  const { orders, requests, restaurant } = view;
  const openRequests = requests.filter((r) => r.status !== 'RESOLVED');

  const cancel = useMutation({
    mutationFn: (id: string) =>
      request<{ order: OrderDto }>(`/guest/orders/${id}/cancel`, { token, method: 'POST' }),
    onSuccess: onChanged,
    onError,
  });

  if (!orders.length && !openRequests.length) {
    return (
      <EmptyState
        icon={<UtensilsCrossed className="size-5" />}
        title="Nothing ordered yet"
        action={
          <Button variant="brand" onClick={onBrowse}>
            Browse the menu
          </Button>
        }
      >
        Everyone at this table orders onto the same tab, so you’ll see the whole table’s orders here.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4 px-4 pt-4 pb-32">
      {openRequests.map((r) => (
        <div
          key={r.id}
          className="flex items-center gap-3 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-900 ring-1 ring-sky-200"
        >
          <BellRing className="size-4 shrink-0" />
          <span className="flex-1">
            {REQUEST_TYPE_LABELS[r.type]} · {ago(r.createdAt, now)}
          </span>
          <Badge tone={r.status === 'ACKNOWLEDGED' ? 'green' : 'blue'}>
            {r.status === 'ACKNOWLEDGED' ? 'On the way' : 'Waiting'}
          </Badge>
        </div>
      ))}

      {[...orders].reverse().map((o) => {
        const stepIndex = STEPS.findIndex((s) => s.key === o.status);
        const closed = o.status === 'REJECTED' || o.status === 'CANCELLED';
        const remaining =
          o.status === 'PREPARING' && o.acceptedAt && o.etaMinutes
            ? minutesRemaining(o.acceptedAt, o.etaMinutes, new Date(Math.max(now, Date.now())))
            : null;
        return (
          <Card key={o.id} className={cn('overflow-hidden', closed && 'opacity-70')}>
            <div className="flex items-start justify-between gap-3 px-4 pt-4">
              <div>
                <p className="font-semibold">
                  Order #{o.number}
                  {o.mine ? (
                    <span className="ml-2 text-xs font-medium text-brand">You</span>
                  ) : (
                    o.guestName && (
                      <span className="ml-2 text-xs font-normal text-stone-500">{o.guestName}</span>
                    )
                  )}
                </p>
                <p className="text-xs text-stone-500">Placed {clock(o.placedAt, restaurant.timezone)}</p>
              </div>
              <OrderStatusBadge status={o.status} />
            </div>

            {!closed && (
              <div className="px-4 pt-4">
                <ol className="flex items-center" aria-label="Order progress">
                  {STEPS.map((s, i) => {
                    const done = i <= stepIndex;
                    return (
                      <li
                        key={s.key}
                        className="flex flex-1 items-center last:flex-none"
                        aria-current={i === stepIndex ? 'step' : undefined}
                      >
                        <span
                          className={cn(
                            'grid size-8 place-items-center rounded-full transition',
                            done ? 'bg-brand text-brand-ink' : 'bg-stone-100 text-stone-400',
                            i === stepIndex && o.status !== 'SERVED' && 'animate-pulse-ring',
                          )}
                        >
                          <s.icon className="size-4" aria-hidden />
                          <span className="sr-only">{s.label}</span>
                        </span>
                        {i < STEPS.length - 1 && (
                          <span
                            className={cn(
                              'mx-1 h-0.5 flex-1 rounded',
                              i < stepIndex ? 'bg-brand' : 'bg-stone-200',
                            )}
                          />
                        )}
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-3 text-sm font-medium">
                  {o.status === 'PLACED' && 'Waiting for the kitchen to accept'}
                  {o.status === 'PREPARING' &&
                    (remaining !== null
                      ? remaining > 0
                        ? `Ready in about ${remaining} min`
                        : 'Almost ready'
                      : 'Being prepared')}
                  {o.status === 'READY' && 'Ready! It’s on its way to your table'}
                  {o.status === 'SERVED' && 'Served. Enjoy your meal!'}
                </p>
              </div>
            )}
            {closed && o.closedReason && (
              <p className="px-4 pt-3 text-sm text-red-700">Reason: {o.closedReason}</p>
            )}

            <ul className="mt-3 divide-y divide-stone-100 border-t border-stone-100 px-4 text-sm">
              {o.items.map((it) => (
                <li key={it.id} className="flex justify-between gap-3 py-2">
                  <span>
                    <span className="tabular font-medium">{it.quantity}×</span> {it.name}
                    {it.modifiers.length > 0 && (
                      <span className="block text-xs text-stone-500">
                        {it.modifiers.map((m) => m.option).join(' · ')}
                      </span>
                    )}
                  </span>
                  <span className="tabular text-stone-600">{money(it.lineTotal, restaurant.currency)}</span>
                </li>
              ))}
            </ul>
            {o.status === 'PLACED' && o.mine && (
              <div className="border-t border-stone-100 px-4 py-3">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50"
                  loading={cancel.isPending && cancel.variables === o.id}
                  onClick={() => cancel.mutate(o.id)}
                >
                  Cancel this order
                </Button>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

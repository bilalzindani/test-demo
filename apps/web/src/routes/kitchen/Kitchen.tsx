import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Bell, BellOff, Check, ChefHat, CircleCheckBig, Clock, ListX, Timer, Undo2 } from 'lucide-react';
import {
  minutesRemaining,
  type OrderDto,
  type OrderStatus,
  type RealtimeEvent,
  type Station,
} from '@tableflow/shared';
import { Button, cn, Segmented, Sheet } from '../../components/ui';
import { StaffBar, StaffTabs } from '../../components/StaffBar';
import { useToast } from '../../components/toast';
import { errorMessage, request } from '../../lib/api';
import { minutesSince, shortDuration } from '../../lib/format';
import { useDocumentTitle, useNow, useWakeLock } from '../../lib/hooks';
import { chime, unlockAudio } from '../../lib/sound';
import { useStaffRealtime } from '../../lib/staff';
import { storage } from '../../lib/storage';
import { SoldOutPanel } from './SoldOutPanel';

type StationFilter = 'ALL' | Station;
const ACTIVE_KEY = ['orders', 'active'] as const;
const ETA_CHOICES = [10, 15, 20, 30, 45];
const REJECT_REASONS = [
  'An item is sold out',
  'Kitchen is closing',
  'Duplicate order',
  'Guest asked to cancel',
];

export default function Kitchen() {
  useWakeLock(true);
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(10_000);
  const [station, setStation] = useState<StationFilter>(
    () => storage.get<StationFilter>('tf.kds.station') ?? 'ALL',
  );
  const [sound, setSound] = useState(false);
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const [rejecting, setRejecting] = useState<OrderDto | null>(null);
  const fresh = useRef(new Set<string>());

  const orders = useQuery({
    queryKey: ACTIVE_KEY,
    queryFn: ({ signal }) => request<{ orders: OrderDto[] }>('/staff/orders?scope=active', { signal }),
    refetchInterval: 30_000,
  });

  const onEvent = useCallback(
    (e: RealtimeEvent) => {
      if (e.type === 'order.created') {
        if (e.entityId) {
          fresh.current.add(e.entityId);
          setTimeout(() => fresh.current.delete(e.entityId!), 15_000);
        }
        if (sound) chime('order');
      }
    },
    [sound],
  );
  const status = useStaffRealtime(onEvent);

  const list = useMemo(() => {
    const all = orders.data?.orders ?? [];
    return all
      .map((o) => (station === 'ALL' ? o : { ...o, items: o.items.filter((i) => i.station === station) }))
      .filter((o) => o.items.length > 0);
  }, [orders.data, station]);
  const byStatus = (s: OrderStatus) => list.filter((o) => o.status === s);
  const placed = byStatus('PLACED');
  useDocumentTitle(placed.length ? `(${placed.length}) Kitchen` : 'Kitchen');

  const patchCache = (id: string, fn: (o: OrderDto) => OrderDto | null) =>
    qc.setQueryData<{ orders: OrderDto[] }>(
      ACTIVE_KEY,
      (d) => d && { orders: d.orders.flatMap((o) => (o.id === id ? (fn(o) ?? []) : [o])) },
    );

  const transition = useMutation({
    mutationFn: (v: { id: string; to: OrderStatus; etaMinutes?: number; reason?: string }) =>
      request<{ order: OrderDto }>(`/staff/orders/${v.id}/transition`, {
        body: { to: v.to, etaMinutes: v.etaMinutes, reason: v.reason },
      }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ACTIVE_KEY });
      const before = qc.getQueryData(ACTIVE_KEY);
      // Optimistic: the ticket moves the instant the chef taps.
      patchCache(v.id, (o) =>
        ['SERVED', 'REJECTED', 'CANCELLED'].includes(v.to) ? null : { ...o, status: v.to },
      );
      return { before };
    },
    onSuccess: ({ order }) =>
      patchCache(order.id, () => (['SERVED', 'REJECTED', 'CANCELLED'].includes(order.status) ? null : order)),
    onError: (err, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(ACTIVE_KEY, ctx.before);
      toast.error(errorMessage(err));
      void qc.invalidateQueries({ queryKey: ACTIVE_KEY });
    },
  });

  const togglePrepared = useMutation({
    mutationFn: (v: { orderId: string; itemId: string; prepared: boolean }) =>
      request<{ order: OrderDto }>(`/staff/order-items/${v.itemId}`, {
        method: 'PATCH',
        body: { prepared: v.prepared },
      }),
    onMutate: (v) =>
      patchCache(v.orderId, (o) => ({
        ...o,
        items: o.items.map((i) => (i.id === v.itemId ? { ...i, prepared: v.prepared } : i)),
      })),
    onError: (err) => {
      toast.error(errorMessage(err));
      void qc.invalidateQueries({ queryKey: ACTIVE_KEY });
    },
  });

  const columns: { status: OrderStatus; title: string; icon: typeof Clock; tone: string; empty: string }[] = [
    { status: 'PLACED', title: 'New', icon: Clock, tone: 'text-sky-400', empty: 'No new orders' },
    {
      status: 'PREPARING',
      title: 'Cooking',
      icon: ChefHat,
      tone: 'text-amber-400',
      empty: 'Nothing on the stove',
    },
    {
      status: 'READY',
      title: 'Ready to serve',
      icon: CircleCheckBig,
      tone: 'text-emerald-400',
      empty: 'Nothing waiting at the pass',
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-950 text-zinc-100">
      <StaffBar title="Kitchen display" status={status} dark>
        <Segmented
          dark
          value={station}
          onChange={(v) => {
            setStation(v);
            storage.set('tf.kds.station', v);
          }}
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'KITCHEN', label: 'Kitchen' },
            { value: 'BAR', label: 'Bar' },
          ]}
        />
        <button
          type="button"
          onClick={() => setSoldOutOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
        >
          <ListX className="size-4" /> <span className="hidden sm:inline">Sold out</span>
        </button>
        <button
          type="button"
          aria-pressed={sound}
          onClick={() => {
            if (!sound && unlockAudio()) {
              setSound(true);
              chime('order');
            } else setSound(false);
          }}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium',
            sound ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300',
          )}
        >
          {sound ? <Bell className="size-4" /> : <BellOff className="size-4" />}
          <span className="hidden sm:inline">{sound ? 'Sound on' : 'Tap for sound'}</span>
        </button>
      </StaffBar>

      <main className="grid flex-1 grid-cols-1 gap-3 p-3 pb-16 md:grid-cols-3 md:pb-3">
        {columns.map((col) => {
          const items = byStatus(col.status);
          return (
            <section
              key={col.status}
              className="flex min-h-0 flex-col rounded-2xl bg-zinc-900/60 ring-1 ring-zinc-800"
              aria-label={col.title}
            >
              <h2 className="flex items-center gap-2 px-4 py-3 text-sm font-semibold tracking-wide uppercase">
                <col.icon className={cn('size-4', col.tone)} /> {col.title}
                <span className="tabular ml-auto rounded-full bg-zinc-800 px-2 py-0.5 text-xs">
                  {items.length}
                </span>
              </h2>
              <div className="flex-1 space-y-3 overflow-y-auto px-3 pb-3 md:max-h-[calc(100dvh-8.5rem)]">
                {orders.isPending && <p className="py-8 text-center text-sm text-zinc-500">Loading…</p>}
                {!orders.isPending && items.length === 0 && (
                  <p className="py-10 text-center text-sm text-zinc-600">{col.empty}</p>
                )}
                {items.map((o) => (
                  <Ticket
                    key={o.id}
                    order={o}
                    now={now}
                    isNew={fresh.current.has(o.id)}
                    busy={transition.isPending && transition.variables?.id === o.id}
                    onTransition={(to, etaMinutes) => transition.mutate({ id: o.id, to, etaMinutes })}
                    onReject={() => setRejecting(o)}
                    onToggleItem={(itemId, prepared) =>
                      togglePrepared.mutate({ orderId: o.id, itemId, prepared })
                    }
                  />
                ))}
              </div>
            </section>
          );
        })}
      </main>

      <Sheet
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={rejecting ? `Decline order #${rejecting.number}?` : ''}
        description="The guest sees the reason on their phone."
        dark
        bottom={false}
      >
        <div className="grid gap-2">
          {REJECT_REASONS.map((reason) => (
            <Button
              key={reason}
              variant="danger"
              size="lg"
              className="justify-start"
              onClick={() => {
                if (rejecting) transition.mutate({ id: rejecting.id, to: 'REJECTED', reason });
                setRejecting(null);
              }}
            >
              <Ban className="size-4" /> {reason}
            </Button>
          ))}
        </div>
      </Sheet>
      <SoldOutPanel open={soldOutOpen} onClose={() => setSoldOutOpen(false)} />
      <StaffTabs dark />
    </div>
  );
}

interface TicketProps {
  order: OrderDto;
  now: number;
  isNew: boolean;
  busy: boolean;
  onTransition: (to: OrderStatus, etaMinutes?: number) => void;
  onReject: () => void;
  onToggleItem: (itemId: string, prepared: boolean) => void;
}

function Ticket({ order: o, now, isNew, busy, onTransition, onReject, onToggleItem }: TicketProps) {
  const [pickEta, setPickEta] = useState(false);
  const waited = minutesSince(o.placedAt, now);
  // `now` ticks every 10 s; never let it lag behind a ticket that was just accepted.
  const at = Math.max(now, Date.now());
  const left =
    o.status === 'PREPARING' && o.acceptedAt && o.etaMinutes
      ? minutesRemaining(o.acceptedAt, o.etaMinutes, new Date(at))
      : null;
  const overdue =
    o.status === 'PREPARING' && o.acceptedAt && o.etaMinutes
      ? minutesSince(o.acceptedAt, now) - o.etaMinutes
      : 0;
  const sinceReady = o.readyAt ? minutesSince(o.readyAt, now) : 0;

  // Ageing colour: how urgently this ticket needs attention.
  const urgency =
    o.status === 'PLACED'
      ? waited >= 5
        ? 'red'
        : waited >= 2
          ? 'amber'
          : 'ok'
      : o.status === 'PREPARING'
        ? overdue > 0
          ? 'red'
          : left !== null && left <= 3
            ? 'amber'
            : 'ok'
        : sinceReady >= 5
          ? 'red'
          : sinceReady >= 2
            ? 'amber'
            : 'ok';
  const doneCount = o.items.filter((i) => i.prepared).length;

  return (
    <article
      className={cn(
        'overflow-hidden rounded-xl bg-zinc-100 text-zinc-900 shadow-lg ring-2 transition',
        urgency === 'red' ? 'ring-red-500' : urgency === 'amber' ? 'ring-amber-400' : 'ring-transparent',
        isNew && 'animate-slide-up',
      )}
      aria-label={`Table ${o.tableLabel}, order ${o.number}`}
    >
      <header
        className={cn(
          'flex items-center gap-3 px-3 py-2',
          urgency === 'red'
            ? 'bg-red-600 text-white'
            : urgency === 'amber'
              ? 'bg-amber-400 text-zinc-900'
              : 'bg-zinc-800 text-white',
        )}
      >
        <span className="text-2xl leading-none font-black tracking-tight">{o.tableLabel}</span>
        <span className="text-sm opacity-90">
          #{o.number}
          {o.guestName && ` · ${o.guestName}`}
        </span>
        <span className="tabular ml-auto inline-flex items-center gap-1 text-sm font-semibold">
          {o.status === 'PREPARING' && left !== null ? (
            <>
              <Timer className="size-4" />{' '}
              {overdue > 0 ? `${shortDuration(overdue)} over` : `${shortDuration(left)} left`}
            </>
          ) : o.status === 'READY' ? (
            <>
              <Clock className="size-4" /> {shortDuration(sinceReady)} at pass
            </>
          ) : (
            <>
              <Clock className="size-4" /> {shortDuration(waited)}
            </>
          )}
        </span>
      </header>

      <ul className="divide-y divide-zinc-200 px-3">
        {o.items.map((it) => {
          const canTick = o.status === 'PREPARING';
          return (
            <li key={it.id}>
              <button
                type="button"
                disabled={!canTick}
                onClick={() => onToggleItem(it.id, !it.prepared)}
                className={cn(
                  'flex w-full items-start gap-2 py-2 text-left',
                  canTick && 'cursor-pointer',
                  it.prepared && 'opacity-45',
                )}
                aria-pressed={canTick ? it.prepared : undefined}
              >
                <span className="tabular min-w-7 text-lg leading-6 font-bold">{it.quantity}×</span>
                <span className="flex-1">
                  <span className={cn('text-base leading-6 font-semibold', it.prepared && 'line-through')}>
                    {it.name}
                  </span>
                  {it.station === 'BAR' && (
                    <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 align-middle text-[10px] font-bold text-sky-800 uppercase">
                      Bar
                    </span>
                  )}
                  {it.modifiers.length > 0 && (
                    <span className="block text-sm text-zinc-600">
                      {it.modifiers.map((m) => m.option).join(' · ')}
                    </span>
                  )}
                  {it.note && (
                    <span className="mt-1 block rounded bg-yellow-200 px-1.5 py-0.5 text-sm font-medium text-yellow-950">
                      ⚑ {it.note}
                    </span>
                  )}
                </span>
                {canTick && (
                  <span
                    className={cn(
                      'mt-0.5 grid size-6 place-items-center rounded-md border-2',
                      it.prepared ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-zinc-300',
                    )}
                  >
                    {it.prepared && <Check className="size-4" />}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {o.note && (
        <p className="mx-3 mb-2 rounded bg-yellow-200 px-2 py-1 text-sm font-medium text-yellow-950">
          Order note: {o.note}
        </p>
      )}

      <footer className="flex flex-wrap gap-2 border-t border-zinc-200 bg-white p-2">
        {o.status === 'PLACED' &&
          (pickEta ? (
            <div className="flex w-full flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-zinc-500">Ready in</span>
              {ETA_CHOICES.map((m) => (
                <Button
                  key={m}
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onTransition('PREPARING', m)}
                >
                  {m}m
                </Button>
              ))}
              <Button size="sm" variant="ghost" onClick={() => setPickEta(false)} aria-label="Back">
                <Undo2 className="size-4" />
              </Button>
            </div>
          ) : (
            <>
              <Button
                variant="success"
                size="lg"
                className="flex-1"
                loading={busy}
                onClick={() => onTransition('PREPARING')}
              >
                Accept
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={() => setPickEta(true)}
                aria-label="Accept with a set time"
              >
                <Timer className="size-5" />
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="text-red-600"
                onClick={onReject}
                aria-label="Decline order"
              >
                <Ban className="size-5" />
              </Button>
            </>
          ))}
        {o.status === 'PREPARING' && (
          <Button
            variant="dark"
            size="lg"
            className="flex-1"
            loading={busy}
            onClick={() => onTransition('READY')}
          >
            Mark ready{o.items.length > 1 && ` (${doneCount}/${o.items.length})`}
          </Button>
        )}
        {o.status === 'READY' && (
          <Button
            variant="outline"
            size="lg"
            className="flex-1"
            loading={busy}
            onClick={() => onTransition('SERVED')}
          >
            Served
          </Button>
        )}
      </footer>
    </article>
  );
}

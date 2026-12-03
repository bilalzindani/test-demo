import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, BellRing, Check, CircleCheckBig, Clock, Soup, Users } from 'lucide-react';
import {
  can,
  REQUEST_TYPE_LABELS,
  type FloorTableDto,
  type OrderDto,
  type RealtimeEvent,
  type ServiceRequestDto,
} from '@tableflow/shared';
import { Badge, Button, cn, EmptyState, Segmented } from '../../components/ui';
import { StaffBar, StaffTabs } from '../../components/StaffBar';
import { useToast } from '../../components/toast';
import { errorMessage, request } from '../../lib/api';
import { minutesSince, money, shortDuration } from '../../lib/format';
import { useDocumentTitle, useNow, useWakeLock } from '../../lib/hooks';
import { chime, unlockAudio } from '../../lib/sound';
import { useStaff, useStaffRealtime } from '../../lib/staff';
import { TableDrawer } from './TableDrawer';

export default function Floor() {
  useWakeLock(true);
  const { user, restaurant } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(15_000);
  const [sound, setSound] = useState(false);
  const [openSession, setOpenSession] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'tables' | 'alerts'>('tables');

  const floor = useQuery({
    queryKey: ['floor'],
    queryFn: () => request<{ tables: FloorTableDto[] }>('/staff/floor'),
    refetchInterval: 30_000,
  });
  const requests = useQuery({
    queryKey: ['requests', 'open'],
    queryFn: () => request<{ requests: ServiceRequestDto[] }>('/staff/requests'),
    refetchInterval: 30_000,
  });
  const orders = useQuery({
    queryKey: ['orders', 'active'],
    queryFn: () => request<{ orders: OrderDto[] }>('/staff/orders?scope=active'),
    refetchInterval: 30_000,
  });

  const status = useStaffRealtime(
    useCallback(
      (e: RealtimeEvent) => {
        if (!sound) return;
        if (e.type === 'request.created') chime('request');
        if (e.type === 'order.updated') chime('order');
      },
      [sound],
    ),
  );

  const ready = useMemo(() => (orders.data?.orders ?? []).filter((o) => o.status === 'READY'), [orders.data]);
  const openRequests = requests.data?.requests ?? [];
  const alerts = openRequests.length + ready.length;
  useDocumentTitle(alerts ? `(${alerts}) Floor` : 'Floor');

  const handleRequest = useMutation({
    mutationFn: (v: { id: string; to: 'ACKNOWLEDGED' | 'RESOLVED' }) =>
      request(`/staff/requests/${v.id}/transition`, { body: { to: v.to } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['requests'] }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const serve = useMutation({
    mutationFn: (id: string) => request(`/staff/orders/${id}/transition`, { body: { to: 'SERVED' } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const areas = useMemo(() => {
    const m = new Map<string, FloorTableDto[]>();
    for (const t of floor.data?.tables ?? []) {
      const key = t.area ?? 'Tables';
      m.set(key, [...(m.get(key) ?? []), t]);
    }
    return [...m.entries()];
  }, [floor.data]);
  const occupied = (floor.data?.tables ?? []).filter((t) => t.session).length;
  const canHandle = can(user.role, 'requests.handle');

  const queue = (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <BellRing className="size-4 text-red-600" /> Guest requests{' '}
          <span className="tabular text-stone-400">{openRequests.length}</span>
        </h2>
        {openRequests.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-200 px-3 py-4 text-center text-sm text-stone-400">
            All quiet
          </p>
        ) : (
          <ul className="space-y-2">
            {openRequests.map((r) => {
              const age = minutesSince(r.createdAt, now);
              return (
                <li
                  key={r.id}
                  className={cn(
                    'rounded-xl border bg-white p-3',
                    r.status === 'OPEN'
                      ? age >= 3
                        ? 'border-red-300 ring-1 ring-red-200'
                        : 'border-sky-200'
                      : 'border-stone-200',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-bold">{r.tableLabel}</span>
                    <span className="flex-1 text-sm font-medium">{REQUEST_TYPE_LABELS[r.type]}</span>
                    <span
                      className={cn(
                        'tabular text-xs',
                        age >= 3 && r.status === 'OPEN' ? 'font-semibold text-red-600' : 'text-stone-500',
                      )}
                    >
                      {age}m
                    </span>
                  </div>
                  {r.note && <p className="mt-1 text-sm text-stone-600">“{r.note}”</p>}
                  {canHandle && (
                    <div className="mt-2 flex gap-2">
                      {r.status === 'OPEN' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          onClick={() => handleRequest.mutate({ id: r.id, to: 'ACKNOWLEDGED' })}
                        >
                          On my way
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="dark"
                        className="flex-1"
                        onClick={() => handleRequest.mutate({ id: r.id, to: 'RESOLVED' })}
                      >
                        <Check className="size-4" /> Done
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Soup className="size-4 text-emerald-600" /> Ready to serve{' '}
          <span className="tabular text-stone-400">{ready.length}</span>
        </h2>
        {ready.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-200 px-3 py-4 text-center text-sm text-stone-400">
            Nothing at the pass
          </p>
        ) : (
          <ul className="space-y-2">
            {ready.map((o) => (
              <li key={o.id} className="rounded-xl border border-emerald-200 bg-white p-3">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold">{o.tableLabel}</span>
                  <span className="flex-1 text-sm text-stone-600">Order #{o.number}</span>
                  <span className="tabular text-xs text-stone-500">
                    {o.readyAt ? minutesSince(o.readyAt, now) : 0}m
                  </span>
                </div>
                <p className="mt-1 text-sm text-stone-600">
                  {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                </p>
                <Button
                  size="sm"
                  variant="success"
                  block
                  className="mt-2"
                  loading={serve.isPending && serve.variables === o.id}
                  onClick={() => serve.mutate(o.id)}
                >
                  Served
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <div className="min-h-dvh bg-stone-100 pb-16 md:pb-0">
      <StaffBar title="Floor" status={status}>
        <span className="hidden text-sm text-stone-500 sm:inline">
          <Users className="mr-1 inline size-4" />
          {occupied}/{floor.data?.tables.length ?? 0} seated
        </span>
        <button
          type="button"
          aria-pressed={sound}
          onClick={() => {
            if (!sound && unlockAudio()) {
              setSound(true);
              chime('request');
            } else setSound(false);
          }}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium',
            sound ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800',
          )}
        >
          {sound ? <Bell className="size-4" /> : <BellOff className="size-4" />}
          <span className="hidden sm:inline">{sound ? 'Sound on' : 'Tap for sound'}</span>
        </button>
      </StaffBar>

      <div className="px-3 pt-3 lg:hidden">
        <Segmented
          className="w-full [&>button]:flex-1"
          value={mobileTab}
          onChange={setMobileTab}
          options={[
            { value: 'tables', label: 'Tables' },
            { value: 'alerts', label: `Needs you${alerts ? ` (${alerts})` : ''}` },
          ]}
        />
      </div>

      <div className="mx-auto grid max-w-[1600px] gap-4 p-3 lg:grid-cols-[1fr_340px] lg:p-4">
        <main className={cn(mobileTab !== 'tables' && 'max-lg:hidden')}>
          {floor.isPending && <p className="py-10 text-center text-sm text-stone-500">Loading tables…</p>}
          {floor.data?.tables.length === 0 && (
            <EmptyState title="No tables yet">A manager can add tables in the dashboard.</EmptyState>
          )}
          {areas.map(([area, tables]) => (
            <section key={area} className="mb-6">
              <h2 className="mb-2 text-xs font-semibold tracking-wider text-stone-500 uppercase">{area}</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {tables.map((t) => (
                  <TableCard
                    key={t.id}
                    table={t}
                    now={now}
                    currency={restaurant.currency}
                    onOpen={() => t.session && setOpenSession(t.session.id)}
                  />
                ))}
              </div>
            </section>
          ))}
        </main>
        <aside
          className={cn(
            'lg:sticky lg:top-18 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto',
            mobileTab !== 'alerts' && 'max-lg:hidden',
          )}
          aria-label="Needs attention"
        >
          {queue}
        </aside>
      </div>

      <TableDrawer sessionId={openSession} onClose={() => setOpenSession(null)} />
      <StaffTabs />
    </div>
  );
}

function TableCard({
  table: t,
  now,
  currency,
  onOpen,
}: {
  table: FloorTableDto;
  now: number;
  currency: string;
  onOpen: () => void;
}) {
  const s = t.session;
  const state = !s
    ? { label: 'Free', tone: 'border-dashed border-stone-300 bg-transparent text-stone-400', badge: null }
    : s.status === 'PAID'
      ? {
          label: 'Paid · clear table',
          tone: 'border-emerald-300 bg-emerald-50',
          badge: <Badge tone="green">Paid</Badge>,
        }
      : s.status === 'BILL_REQUESTED'
        ? {
            label: 'Wants the bill',
            tone: 'border-violet-300 bg-violet-50',
            badge: <Badge tone="violet">Bill</Badge>,
          }
        : s.readyOrders > 0
          ? {
              label: 'Food ready',
              tone: 'border-emerald-300 bg-white',
              badge: <Badge tone="green">{s.readyOrders} ready</Badge>,
            }
          : s.activeOrders > 0
            ? {
                label: 'In the kitchen',
                tone: 'border-amber-300 bg-white',
                badge: <Badge tone="amber">{s.activeOrders} cooking</Badge>,
              }
            : s.bill.total > 0
              ? { label: 'Dining', tone: 'border-stone-300 bg-white', badge: null }
              : {
                  label: 'Browsing the menu',
                  tone: 'border-sky-200 bg-white',
                  badge: <Badge tone="blue">Seated</Badge>,
                };

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!s}
      className={cn(
        'relative flex min-h-32 flex-col rounded-2xl border-2 p-3 text-left transition enabled:hover:shadow-md disabled:cursor-default',
        state.tone,
      )}
      aria-label={`Table ${t.label}: ${state.label}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={cn('text-2xl font-black tracking-tight', !s && 'text-stone-400')}>{t.label}</span>
        {s && s.openRequests > 0 && (
          <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
            <BellRing className="size-3" /> {s.openRequests}
          </span>
        )}
      </div>
      <span className="mt-0.5 text-xs text-stone-500">
        <Users className="mr-0.5 inline size-3" /> {t.seats}
      </span>
      <div className="mt-auto space-y-1 pt-2">
        {state.badge}
        <p className="text-sm font-medium">{state.label}</p>
        {s && (
          <p className="tabular flex items-center justify-between text-xs text-stone-500">
            <span>
              <Clock className="mr-0.5 inline size-3" /> {shortDuration(minutesSince(s.openedAt, now))}
            </span>
            {s.bill.total > 0 && (
              <span
                className={cn('font-semibold', s.bill.balance > 0 ? 'text-stone-800' : 'text-emerald-700')}
              >
                {s.bill.balance > 0 ? (
                  money(s.bill.balance, currency)
                ) : (
                  <CircleCheckBig className="inline size-3.5" />
                )}
              </span>
            )}
          </p>
        )}
      </div>
    </button>
  );
}

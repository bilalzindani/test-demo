import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, CircleAlert, Hourglass, Store } from 'lucide-react';
import {
  can,
  nextStatuses,
  PAYMENT_METHOD_LABELS,
  REQUEST_TYPE_LABELS,
  toMinor,
  type SessionDetailDto,
} from '@tableflow/shared';
import { Badge, Button, Card, cn, ErrorNotice, Input, Segmented, Sheet, Spinner } from '../../components/ui';
import { useToast } from '../../components/toast';
import { errorMessage, isApiError, request } from '../../lib/api';
import { clock, money, pct } from '../../lib/format';
import { useStaff } from '../../lib/staff';
import { OrderStatusBadge } from '../guest/bits';

/** Everything about one table's visit: orders, requests, the bill, taking payment and clearing the table. */
export function TableDrawer({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const { user, restaurant } = useStaff();
  const qc = useQueryClient();
  const toast = useToast();
  const cur = restaurant.currency;

  const detail = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => request<SessionDetailDto>(`/staff/sessions/${sessionId}`),
    enabled: Boolean(sessionId),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['session', sessionId] });
    void qc.invalidateQueries({ queryKey: ['floor'] });
    void qc.invalidateQueries({ queryKey: ['orders'] });
    void qc.invalidateQueries({ queryKey: ['requests'] });
  };
  const fail = (err: unknown) => toast.error(errorMessage(err));

  const transition = useMutation({
    mutationFn: (v: { id: string; to: string }) =>
      request(`/staff/orders/${v.id}/transition`, {
        body: { to: v.to, reason: v.to === 'CANCELLED' ? 'Cancelled by staff' : undefined },
      }),
    onSuccess: refresh,
    onError: fail,
  });
  const resolve = useMutation({
    mutationFn: (id: string) => request(`/staff/requests/${id}/transition`, { body: { to: 'RESOLVED' } }),
    onSuccess: refresh,
    onError: fail,
  });
  const confirm = useMutation({
    mutationFn: (id: string) => request(`/staff/payments/${id}/confirm`, { body: {} }),
    onSuccess: () => {
      toast.success('Payment confirmed');
      refresh();
    },
    onError: fail,
  });
  const close = useMutation({
    mutationFn: (force: boolean) => request(`/staff/sessions/${sessionId}/close`, { body: { force } }),
    onSuccess: () => {
      toast.success('Table cleared');
      refresh();
      onClose();
    },
    onError: fail,
  });

  const d = detail.data;
  const canPay = can(user.role, 'payments.handle');
  const canForce = can(user.role, 'orders.cancel');
  const actor = { kind: 'staff' as const, role: user.role };

  return (
    <Sheet
      open={Boolean(sessionId)}
      onClose={onClose}
      title={d ? `Table ${d.table.label}` : 'Table'}
      description={
        d
          ? `Seated ${clock(d.session.openedAt, restaurant.timezone)} · ${d.session.status.replace('_', ' ').toLowerCase()}`
          : undefined
      }
      size="lg"
      bottom={false}
    >
      {detail.isPending && (
        <div className="grid h-40 place-items-center">
          <Spinner />
        </div>
      )}
      {detail.isError && (
        <ErrorNotice message={errorMessage(detail.error)} onRetry={() => void detail.refetch()} />
      )}
      {d && (
        <div className="space-y-5">
          {d.requests.filter((r) => r.status !== 'RESOLVED').length > 0 && (
            <div className="space-y-2">
              {d.requests
                .filter((r) => r.status !== 'RESOLVED')
                .map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 rounded-xl bg-sky-50 px-3 py-2 text-sm ring-1 ring-sky-200"
                  >
                    <span className="flex-1 font-medium">
                      {REQUEST_TYPE_LABELS[r.type]}
                      {r.note && <span className="font-normal text-stone-600"> · “{r.note}”</span>}
                    </span>
                    <Button size="sm" variant="dark" onClick={() => resolve.mutate(r.id)}>
                      <Check className="size-4" /> Done
                    </Button>
                  </div>
                ))}
            </div>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold">Orders</h3>
            {d.orders.length === 0 && (
              <p className="text-sm text-stone-500">No orders yet. The guests are still browsing.</p>
            )}
            <div className="space-y-2">
              {d.orders.map((o) => {
                const actions = nextStatuses(o.status, actor).filter(
                  (s) => s === 'SERVED' || s === 'CANCELLED',
                );
                return (
                  <Card
                    key={o.id}
                    className={cn(
                      'p-3',
                      (o.status === 'CANCELLED' || o.status === 'REJECTED') && 'opacity-60',
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">#{o.number}</span>
                      {o.guestName && <span className="text-sm text-stone-500">{o.guestName}</span>}
                      <span className="text-xs text-stone-400">{clock(o.placedAt, restaurant.timezone)}</span>
                      <span className="ml-auto">
                        <OrderStatusBadge status={o.status} />
                      </span>
                    </div>
                    <ul className="mt-2 space-y-0.5 text-sm">
                      {o.items.map((i) => (
                        <li key={i.id} className="flex justify-between gap-2">
                          <span>
                            {i.quantity}× {i.name}
                            {i.modifiers.length > 0 && (
                              <span className="text-stone-500">
                                {' '}
                                ({i.modifiers.map((m) => m.option).join(', ')})
                              </span>
                            )}
                          </span>
                          <span className="tabular text-stone-600">{money(i.lineTotal, cur)}</span>
                        </li>
                      ))}
                    </ul>
                    {o.closedReason && <p className="mt-1 text-xs text-red-600">{o.closedReason}</p>}
                    {actions.length > 0 && (
                      <div className="mt-2 flex gap-2">
                        {actions.map((to) => (
                          <Button
                            key={to}
                            size="sm"
                            variant={to === 'SERVED' ? 'success' : 'outline'}
                            className={cn(to === 'CANCELLED' && 'text-red-600')}
                            onClick={() => transition.mutate({ id: o.id, to })}
                          >
                            {to === 'SERVED' ? 'Mark served' : 'Cancel order'}
                          </Button>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Bill</h3>
            <dl className="tabular space-y-1 rounded-xl bg-stone-50 p-3 text-sm">
              <Line k="Subtotal" v={money(d.bill.subtotal, cur)} />
              {d.bill.serviceCharge > 0 && (
                <Line k={`Service (${pct(restaurant.serviceBps)})`} v={money(d.bill.serviceCharge, cur)} />
              )}
              {d.bill.tax > 0 && <Line k={`Tax (${pct(restaurant.taxBps)})`} v={money(d.bill.tax, cur)} />}
              <Line k="Total" v={money(d.bill.total, cur)} strong />
              <Line k="Paid" v={money(d.bill.paid, cur)} />
              {d.bill.tips > 0 && <Line k="Tips" v={money(d.bill.tips, cur)} />}
              <Line k="Balance" v={money(d.bill.balance, cur)} strong />
            </dl>
            {d.payments.length > 0 && (
              <ul className="mt-2 divide-y divide-stone-100 rounded-xl border border-stone-200 text-sm">
                {d.payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                    {p.status === 'PENDING' ? (
                      <Hourglass className="size-4 text-amber-600" />
                    ) : p.method === 'CASH' ? (
                      <Banknote className="size-4 text-stone-500" />
                    ) : (
                      <Store className="size-4 text-stone-500" />
                    )}
                    <span className="flex-1">
                      {PAYMENT_METHOD_LABELS[p.method]} · {money(p.amount, cur)}
                      {p.tip > 0 && <span className="text-stone-500"> + {money(p.tip, cur)} tip</span>}
                    </span>
                    {p.status === 'PENDING' && p.method !== 'ONLINE' && canPay ? (
                      <Button
                        size="sm"
                        variant="success"
                        loading={confirm.isPending && confirm.variables === p.id}
                        onClick={() => confirm.mutate(p.id)}
                      >
                        Confirm received
                      </Button>
                    ) : (
                      <Badge
                        tone={p.status === 'SUCCEEDED' ? 'green' : p.status === 'PENDING' ? 'amber' : 'red'}
                      >
                        {p.status.toLowerCase()}
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canPay && d.bill.balance > 0 && <RecordPayment detail={d} onDone={refresh} />}

          {canPay && (
            <section className="border-t border-stone-100 pt-4">
              {close.isError && isApiError(close.error, 'BALANCE_DUE') && canForce ? (
                <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
                  <p className="flex items-center gap-2 font-medium">
                    <CircleAlert className="size-4" /> {errorMessage(close.error)}
                  </p>
                  <p className="mt-1">
                    Force-closing writes off the balance and is recorded in the audit log.
                  </p>
                  <Button size="sm" variant="danger" className="mt-2" onClick={() => close.mutate(true)}>
                    Force close table
                  </Button>
                </div>
              ) : (
                <Button
                  variant={d.bill.balance === 0 ? 'dark' : 'outline'}
                  block
                  size="lg"
                  loading={close.isPending}
                  onClick={() => close.mutate(false)}
                >
                  Clear table
                </Button>
              )}
              <p className="mt-2 text-center text-xs text-stone-500">
                Clearing ends this visit. The next scan at this table starts a fresh tab.
              </p>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between', strong && 'font-semibold')}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function RecordPayment({ detail, onDone }: { detail: SessionDetailDto; onDone: () => void }) {
  const { restaurant } = useStaff();
  const toast = useToast();
  const cur = restaurant.currency;
  const [method, setMethod] = useState<'CASH' | 'CARD_AT_COUNTER'>('CASH');
  const [amount, setAmount] = useState('');
  const [tip, setTip] = useState('');
  const parse = (s: string) => {
    try {
      return s ? toMinor(s, cur) : 0;
    } catch {
      return NaN;
    }
  };
  const amountMinor = amount ? parse(amount) : detail.bill.balance;
  const tipMinor = parse(tip);
  const invalid =
    !Number.isFinite(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > detail.bill.balance ||
    !Number.isFinite(tipMinor) ||
    tipMinor < 0;

  const record = useMutation({
    mutationFn: () =>
      request(`/staff/sessions/${detail.session.id}/payments`, {
        body: { method, amount: amountMinor, tip: tipMinor },
      }),
    onSuccess: () => {
      toast.success(`Recorded ${money(amountMinor, cur)}`);
      setAmount('');
      setTip('');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">Take payment</h3>
      <div className="space-y-3 rounded-xl border border-stone-200 p-3">
        <Segmented
          className="w-full [&>button]:flex-1"
          value={method}
          onChange={setMethod}
          options={[
            { value: 'CASH', label: 'Cash' },
            { value: 'CARD_AT_COUNTER', label: 'Card machine' },
          ]}
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="rp-amount" className="text-xs font-medium text-stone-600">
              Amount
            </label>
            <Input
              id="rp-amount"
              inputMode="decimal"
              placeholder={money(detail.bill.balance, cur)}
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
              aria-invalid={amountMinor > detail.bill.balance}
            />
          </div>
          <div>
            <label htmlFor="rp-tip" className="text-xs font-medium text-stone-600">
              Tip
            </label>
            <Input
              id="rp-tip"
              inputMode="decimal"
              placeholder="0"
              value={tip}
              onChange={(e) => setTip(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </div>
        </div>
        {amountMinor > detail.bill.balance && (
          <p className="text-xs text-red-600">
            More than the balance. Give change, and record only the bill amount.
          </p>
        )}
        <Button
          variant="dark"
          block
          disabled={invalid}
          loading={record.isPending}
          onClick={() => record.mutate()}
        >
          Record{' '}
          {Number.isFinite(amountMinor) && amountMinor > 0
            ? money(amountMinor + (Number.isFinite(tipMinor) ? tipMinor : 0), cur)
            : 'payment'}
        </Button>
      </div>
    </section>
  );
}

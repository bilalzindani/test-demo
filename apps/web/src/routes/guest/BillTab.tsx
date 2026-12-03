import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Banknote, CircleCheck, CreditCard, Hourglass, Receipt, Store } from 'lucide-react';
import {
  applyBps,
  PAYMENT_METHOD_LABELS,
  splitEqually,
  toMinor,
  type GuestSessionView,
  type PaymentDto,
  type PaymentMethod,
} from '@tableflow/shared';
import { Badge, Button, Card, cn, EmptyState, Input, Segmented, Stepper } from '../../components/ui';
import { errorMessage, request } from '../../lib/api';
import { money, pct } from '../../lib/format';
import { ReviewCard } from './ReviewCard';

interface Props {
  view: GuestSessionView;
  token: string;
  onError: (err: unknown) => void;
  onPaid: (payment: PaymentDto) => void;
}

type Mode = 'full' | 'split' | 'custom';
const TIP_BPS = [0, 500, 1000, 1500];

export function BillTab({ view, token, onError, onPaid }: Props) {
  const { bill, restaurant, orders, payments } = view;
  const cur = restaurant.currency;

  // One line per dish across the table's orders (served or not), excluding cancelled/rejected ones.
  const lines = useMemo(() => {
    const m = new Map<string, { name: string; quantity: number; total: number }>();
    for (const o of orders) {
      if (o.status === 'REJECTED' || o.status === 'CANCELLED') continue;
      for (const it of o.items) {
        const key = `${it.name}|${it.modifiers.map((x) => x.option).join(',')}`;
        const row = m.get(key) ?? {
          name: it.modifiers.length
            ? `${it.name} (${it.modifiers.map((x) => x.option).join(', ')})`
            : it.name,
          quantity: 0,
          total: 0,
        };
        row.quantity += it.quantity;
        row.total += it.lineTotal;
        m.set(key, row);
      }
    }
    return [...m.values()];
  }, [orders]);

  const pending = payments.filter((p) => p.status === 'PENDING');
  // Someone at the table already offered to pay what's left: don't invite a second, duplicate payment.
  const covered = pending.reduce((s, p) => s + p.amount, 0) >= bill.balance;
  const [payAnyway, setPayAnyway] = useState(false);
  const anyServed = orders.some((o) => o.status === 'SERVED');

  if (bill.total === 0) {
    return (
      <div className="px-4 pt-4 pb-32">
        <EmptyState icon={<Receipt className="size-5" />} title="No bill yet">
          Your bill builds up as the table orders. You can pay from here whenever you’re ready, all together
          or split.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="space-y-4 px-4 pt-4 pb-32">
      <Card className="p-4">
        <h2 className="font-display text-xl font-semibold">Table {view.table.label} bill</h2>
        <ul className="mt-3 space-y-1.5 text-sm">
          {lines.map((l) => (
            <li key={l.name} className="flex justify-between gap-3">
              <span>
                <span className="tabular text-stone-500">{l.quantity}×</span> {l.name}
              </span>
              <span className="tabular">{money(l.total, cur)}</span>
            </li>
          ))}
        </ul>
        <dl className="tabular mt-4 space-y-1.5 border-t border-dashed border-stone-200 pt-3 text-sm">
          <Row label="Subtotal" value={money(bill.subtotal, cur)} />
          {restaurant.serviceBps > 0 && (
            <Row
              label={`Service charge (${pct(restaurant.serviceBps)})`}
              value={money(bill.serviceCharge, cur)}
            />
          )}
          {restaurant.taxBps > 0 && (
            <Row label={`Tax (${pct(restaurant.taxBps)})`} value={money(bill.tax, cur)} />
          )}
          <Row label="Total" value={money(bill.total, cur)} strong />
          {bill.paid > 0 && <Row label="Paid so far" value={`− ${money(bill.paid, cur)}`} />}
          {bill.tips > 0 && <Row label="Tips (thank you!)" value={money(bill.tips, cur)} muted />}
        </dl>
        <div
          className={cn(
            'mt-4 flex items-baseline justify-between rounded-xl px-3 py-2.5',
            bill.balance > 0 ? 'bg-stone-900 text-white' : 'bg-emerald-50 text-emerald-800',
          )}
        >
          <span className="text-sm font-medium">{bill.balance > 0 ? 'Left to pay' : 'All settled'}</span>
          <span className="tabular text-xl font-semibold">
            {bill.balance > 0 ? money(bill.balance, cur) : <CircleCheck className="size-6" />}
          </span>
        </div>
      </Card>

      {pending.length > 0 && (
        <Card className="divide-y divide-stone-100">
          {pending.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <Hourglass className="size-4 text-amber-600" />
              <span className="flex-1">
                {money(p.amount + p.tip, cur)} by {PAYMENT_METHOD_LABELS[p.method].toLowerCase()}
              </span>
              <Badge tone="amber">{p.method === 'ONLINE' ? 'Processing' : 'Waiter on the way'}</Badge>
            </div>
          ))}
        </Card>
      )}

      {bill.balance > 0 &&
        (covered && !payAnyway ? (
          <Card className="p-4 text-sm">
            <p className="font-medium">The rest of the bill is already being paid.</p>
            <p className="mt-1 text-stone-500">
              A waiter will confirm it shortly. Changed your mind, or paying separately?
            </p>
            <Button size="sm" variant="outline" className="mt-3" onClick={() => setPayAnyway(true)}>
              Pay a different way
            </Button>
          </Card>
        ) : (
          <PayCard view={view} token={token} onError={onError} onPaid={onPaid} />
        ))}

      {(anyServed || bill.balance === 0) && <ReviewCard view={view} token={token} onError={onError} />}
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={cn('flex justify-between', strong && 'text-base font-semibold', muted && 'text-stone-500')}
    >
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function PayCard({ view, token, onError, onPaid }: Props) {
  const { bill, restaurant } = view;
  const cur = restaurant.currency;
  const [mode, setMode] = useState<Mode>('full');
  const [ways, setWays] = useState(2);
  const [custom, setCustom] = useState('');
  const [tipBps, setTipBps] = useState(0);
  const methods: PaymentMethod[] = restaurant.onlinePaymentsEnabled
    ? ['ONLINE', 'CASH', 'CARD_AT_COUNTER']
    : ['CASH', 'CARD_AT_COUNTER'];
  const [method, setMethod] = useState<PaymentMethod>(methods[0]!);

  const customMinor = (() => {
    try {
      return custom ? toMinor(custom, cur) : 0;
    } catch {
      return 0;
    }
  })();
  const amount =
    mode === 'full'
      ? bill.balance
      : mode === 'split'
        ? (splitEqually(bill.balance, ways)[0] ?? 0)
        : Math.min(customMinor, bill.balance);
  const tip = applyBps(amount, tipBps);
  const invalid = amount <= 0 || (mode === 'custom' && customMinor > bill.balance);

  const pay = useMutation({
    mutationFn: () =>
      request<{ payment: PaymentDto; checkoutUrl: string | null }>('/guest/payments', {
        token,
        body: { method, amount: amount === bill.balance ? undefined : amount, tip },
      }),
    onSuccess: ({ payment, checkoutUrl }) => {
      if (checkoutUrl) window.location.assign(checkoutUrl);
      else onPaid(payment);
    },
    onError,
  });

  const icons: Record<PaymentMethod, React.ReactNode> = {
    ONLINE: <CreditCard className="size-5" />,
    CASH: <Banknote className="size-5" />,
    CARD_AT_COUNTER: <Store className="size-5" />,
  };

  return (
    <Card className="p-4">
      <h3 className="font-semibold">Pay from your phone</h3>
      <Segmented
        className="mt-3 w-full [&>button]:flex-1"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'full', label: 'Whole bill' },
          { value: 'split', label: 'Split' },
          { value: 'custom', label: 'Other amount' },
        ]}
      />
      {mode === 'split' && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-stone-50 px-3 py-3">
          <div>
            <p className="text-sm font-medium">Split between</p>
            <p className="text-xs text-stone-500">Each share: {money(amount, cur)}</p>
          </div>
          <Stepper value={ways} onChange={setWays} min={2} max={20} label="people" />
        </div>
      )}
      {mode === 'custom' && (
        <div className="mt-4">
          <label htmlFor="pay-amount" className="text-sm font-medium">
            Amount ({cur})
          </label>
          <Input
            id="pay-amount"
            className="mt-1.5"
            inputMode="decimal"
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ''))}
            placeholder={`Up to ${money(bill.balance, cur)}`}
            aria-invalid={customMinor > bill.balance}
          />
          {customMinor > bill.balance && (
            <p className="mt-1 text-xs text-red-600">
              That’s more than the {money(bill.balance, cur)} left to pay.
            </p>
          )}
        </div>
      )}

      <p className="mt-5 text-sm font-medium">Add a tip for the team</p>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {TIP_BPS.map((b) => (
          <button
            key={b}
            type="button"
            aria-pressed={tipBps === b}
            onClick={() => setTipBps(b)}
            className={cn(
              'h-10 rounded-xl border text-sm font-medium transition',
              tipBps === b ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 bg-white',
            )}
          >
            {b === 0 ? 'No tip' : pct(b)}
          </button>
        ))}
      </div>

      <p className="mt-5 text-sm font-medium">How would you like to pay?</p>
      <div className="mt-2 grid gap-2">
        {methods.map((m) => (
          <label
            key={m}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 transition',
              method === m ? 'border-stone-900 ring-1 ring-stone-900' : 'border-stone-200',
            )}
          >
            <input
              type="radio"
              name="method"
              className="sr-only"
              checked={method === m}
              onChange={() => setMethod(m)}
            />
            <span className="text-stone-600">{icons[m]}</span>
            <span className="flex-1 text-sm font-medium">
              {m === 'ONLINE'
                ? 'Card / wallet, online'
                : m === 'CASH'
                  ? 'Cash to the waiter'
                  : 'Card at the counter'}
            </span>
            {method === m && <CircleCheck className="size-5 text-stone-900" />}
          </label>
        ))}
      </div>

      {pay.isError && <p className="mt-3 text-sm text-red-600">{errorMessage(pay.error)}</p>}
      <Button
        variant="brand"
        size="xl"
        block
        className="mt-5"
        disabled={invalid}
        loading={pay.isPending}
        onClick={() => pay.mutate()}
      >
        {method === 'ONLINE' ? 'Pay' : 'Request to pay'} {money(amount + tip, cur)}
      </Button>
      {tip > 0 && (
        <p className="mt-2 text-center text-xs text-stone-500">
          Includes {money(tip, cur)} tip. {method !== 'ONLINE' && 'A waiter will come to collect.'}
        </p>
      )}
      {tip === 0 && method !== 'ONLINE' && (
        <p className="mt-2 text-center text-xs text-stone-500">
          A waiter will come to collect and confirm it.
        </p>
      )}
    </Card>
  );
}

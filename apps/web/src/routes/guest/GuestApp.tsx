import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, QrCode, ShoppingBag, Star, WifiOff } from 'lucide-react';
import { type MenuItemDto, type OrderDto, type OrderStatus } from '@tableflow/shared';
import { Button, cn, ErrorNotice, Skeleton, Spinner } from '../../components/ui';
import { useToast } from '../../components/toast';
import { errorMessage, isApiError, request } from '../../lib/api';
import { brandStyle } from '../../lib/brand';
import { money, plural } from '../../lib/format';
import { useCart } from '../../lib/guest-store';
import { useDocumentTitle } from '../../lib/hooks';
import { Logo } from '../../components/Logo';
import { BillTab } from './BillTab';
import { CartSheet } from './CartSheet';
import { ItemSheet } from './ItemSheet';
import { MenuTab } from './MenuTab';
import { indexMenu, priceCart } from './menu-utils';
import { OrdersTab } from './OrdersTab';
import { ServiceSheet } from './ServiceSheet';
import { useGuest } from './useGuest';

type Tab = 'menu' | 'orders' | 'bill';

export default function GuestApp() {
  const { qrToken = '' } = useParams();
  // A different table is a different visit: remount from scratch.
  return <GuestScreen key={qrToken} qrToken={qrToken} />;
}

function GuestScreen({ qrToken }: { qrToken: string }) {
  const g = useGuest(qrToken);
  const view = g.session.data;
  useDocumentTitle(view ? `${view.restaurant.name} · Table ${view.table.label}` : 'Your table');

  if (g.phase === 'joining') return <Splash text="Finding your table…" />;
  if (g.phase === 'invalid')
    return (
      <Message icon={<QrCode className="size-6" />} title="This QR code isn’t active">
        It may have been replaced. Please ask a member of staff for help, or scan the code on your table
        again.
      </Message>
    );
  if (g.phase === 'error')
    return (
      <Message
        title="We couldn’t reach the restaurant"
        action={<Button onClick={() => void g.retryJoin()}>Try again</Button>}
      >
        {g.joinError}
      </Message>
    );
  if (g.phase === 'closed')
    return (
      <Message
        title="Thanks for dining with us"
        action={
          <Button variant="dark" onClick={g.restart}>
            Start a new order
          </Button>
        }
      >
        This table has been cleared. We hope to see you again soon!
      </Message>
    );

  if (!view) {
    if (
      g.session.isError &&
      !isApiError(g.session.error, 'SESSION_CLOSED') &&
      !isApiError(g.session.error, 'GUEST_TOKEN_INVALID')
    ) {
      return (
        <div className="mx-auto max-w-md p-4 pt-16">
          <ErrorNotice message={errorMessage(g.session.error)} onRetry={() => void g.session.refetch()} />
        </div>
      );
    }
    return <GuestSkeleton />;
  }
  return <GuestHome g={g} />;
}

function GuestHome({ g }: { g: ReturnType<typeof useGuest> }) {
  const view = g.session.data!;
  const token = g.token!;
  const { restaurant, session } = view;
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = (
    ['menu', 'orders', 'bill'].includes(params.get('tab') ?? '') ? params.get('tab') : 'menu'
  ) as Tab;
  const setTab = (t: Tab) => {
    setParams(t === 'menu' ? {} : { tab: t }, { replace: true });
    window.scrollTo({ top: 0 });
  };

  const cart = useCart(session.id);
  const [openItem, setOpenItem] = useState<MenuItemDto | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);

  const categories = useMemo(() => g.menu.data?.categories ?? [], [g.menu.data]);
  const index = useMemo(() => indexMenu(categories), [categories]);
  const priced = useMemo(() => priceCart(cart.lines, index), [cart.lines, index]);
  const cartCount = cart.lines.reduce((n, l) => n + l.quantity, 0);
  const cartTotal = priced.reduce((s, p) => s + (p.problem ? 0 : p.lineTotal), 0);
  const canOrder = restaurant.orderingEnabled && session.status !== 'PAID';

  const ratings = useQuery({
    queryKey: ['public-reviews', restaurant.slug],
    queryFn: () =>
      request<{ average: number | null; count: number }>(`/public/restaurants/${restaurant.slug}/reviews`),
    staleTime: 10 * 60_000,
  });

  const onError = useCallback(
    (err: unknown) => {
      if (g.recover(err)) return;
      if (isApiError(err, 'ITEM_UNAVAILABLE') || isApiError(err, 'ITEM_NOT_FOUND'))
        void qc.invalidateQueries({ queryKey: ['guest', 'menu'] });
      toast.error(errorMessage(err));
    },
    [g, qc, toast],
  );
  const refresh = useCallback(() => void qc.invalidateQueries({ queryKey: ['guest', 'session'] }), [qc]);

  useOrderAlerts(view.orders, toast);

  const quickAdd = (item: MenuItemDto) => {
    cart.add({ menuItemId: item.id, quantity: 1, optionIds: [] });
    toast.success(`Added ${item.name}`);
  };
  const activeOrders = view.orders.filter(
    (o) => o.status === 'PLACED' || o.status === 'PREPARING' || o.status === 'READY',
  ).length;

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-stone-50" style={brandStyle(restaurant.brandColor)}>
      <header className="bg-brand px-4 pt-5 pb-4 text-brand-ink">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-semibold">{restaurant.name}</h1>
            {restaurant.tagline && <p className="truncate text-sm opacity-80">{restaurant.tagline}</p>}
          </div>
          <span className="shrink-0 rounded-full bg-black/15 px-3 py-1 text-sm font-semibold">
            Table {view.table.label}
          </span>
        </div>
        {ratings.data?.average != null && ratings.data.count >= 3 && (
          <p className="mt-2 inline-flex items-center gap-1 text-sm opacity-90">
            <Star className="size-4 fill-current" aria-hidden /> {ratings.data.average.toFixed(1)} ·{' '}
            {plural(ratings.data.count, 'review')}
          </p>
        )}
      </header>

      <nav
        className="sticky top-0 z-30 flex border-b border-stone-200 bg-white/95 backdrop-blur"
        aria-label="Sections"
      >
        {(
          [
            ['menu', 'Menu', null],
            ['orders', 'Table', activeOrders || null],
            ['bill', 'Bill', view.bill.balance > 0 ? money(view.bill.balance, restaurant.currency) : null],
          ] as const
        ).map(([key, label, extra]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-current={tab === key ? 'page' : undefined}
            className={cn(
              'relative flex h-[52px] flex-1 items-center justify-center gap-1.5 text-sm font-medium transition',
              tab === key ? 'text-stone-900' : 'text-stone-500',
            )}
          >
            {label}
            {extra !== null && (
              <span
                className={cn(
                  'tabular rounded-full px-1.5 text-xs',
                  tab === key ? 'bg-brand text-brand-ink' : 'bg-stone-100 text-stone-600',
                )}
              >
                {extra}
              </span>
            )}
            {tab === key && <span className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-brand" />}
          </button>
        ))}
      </nav>

      {g.stream === 'offline' && (
        <p className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-xs font-medium text-amber-900">
          <WifiOff className="size-3.5" /> Offline. We’ll catch up as soon as you’re back.
        </p>
      )}
      {!restaurant.orderingEnabled && (
        <p className="bg-stone-900 px-4 py-2 text-center text-sm text-white">
          Ordering from the table is paused right now. A waiter will take your order.
        </p>
      )}
      {session.status === 'PAID' && (
        <p className="bg-emerald-600 px-4 py-2 text-center text-sm text-white">
          Bill settled. Thank you! Call a waiter if you’d like anything else.
        </p>
      )}

      <main>
        {tab === 'menu' &&
          (g.menu.data ? (
            <MenuTab
              categories={categories}
              currency={restaurant.currency}
              canOrder={canOrder}
              cart={cart.lines}
              onOpenItem={setOpenItem}
              onQuickAdd={quickAdd}
            />
          ) : g.menu.isError ? (
            <div className="p-4">
              <ErrorNotice message={errorMessage(g.menu.error)} onRetry={() => void g.menu.refetch()} />
            </div>
          ) : (
            <MenuSkeleton />
          ))}
        {tab === 'orders' && (
          <OrdersTab
            view={view}
            token={token}
            onBrowse={() => setTab('menu')}
            onError={onError}
            onChanged={refresh}
          />
        )}
        {tab === 'bill' && (
          <BillTab
            view={view}
            token={token}
            onError={onError}
            onPaid={() => {
              toast.success('A waiter is on the way to collect your payment.');
              refresh();
            }}
          />
        )}
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto max-w-xl px-4 safe-bottom">
        <div className="flex items-end justify-end gap-3">
          {tab === 'menu' && cartCount > 0 && (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="pointer-events-auto flex h-14 flex-1 animate-slide-up items-center gap-3 rounded-2xl bg-stone-900 px-4 text-white shadow-xl"
            >
              <span className="relative">
                <ShoppingBag className="size-5" />
                <span className="tabular absolute -top-2 -right-2.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] font-semibold text-brand-ink">
                  {cartCount}
                </span>
              </span>
              <span className="flex-1 text-left font-medium">View order</span>
              <span className="tabular font-semibold">{money(cartTotal, restaurant.currency)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setServiceOpen(true)}
            aria-label="Call a waiter, water or the bill"
            className="pointer-events-auto grid size-14 shrink-0 place-items-center rounded-2xl bg-white text-stone-900 shadow-xl ring-1 ring-stone-200"
          >
            <BellRing className="size-6" />
          </button>
        </div>
      </div>

      <ItemSheet
        item={openItem}
        currency={restaurant.currency}
        canOrder={canOrder}
        onClose={() => setOpenItem(null)}
        onAdd={(line) => {
          cart.add(line);
          toast.success(`Added ${openItem?.name ?? 'item'}`);
        }}
      />
      <CartSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        token={token}
        sessionId={session.id}
        currency={restaurant.currency}
        canOrder={canOrder}
        categories={categories}
        index={index}
        cart={cart}
        onError={onError}
        onAddSuggestion={(item) =>
          item.modifierGroups.length ? (setCartOpen(false), setOpenItem(item)) : quickAdd(item)
        }
        onPlaced={(order, replayed) => {
          setCartOpen(false);
          toast.success(
            replayed
              ? `Order #${order.number} was already sent.`
              : `Order #${order.number} sent to the kitchen!`,
          );
          refresh();
          setTab('orders');
        }}
      />
      <ServiceSheet
        open={serviceOpen}
        onClose={() => setServiceOpen(false)}
        view={view}
        token={token}
        onDone={(m) => (toast.success(m), refresh())}
        onError={onError}
      />
    </div>
  );
}

/** Tells the guest when their own orders move: accepted with an ETA, ready, or declined. */
function useOrderAlerts(orders: OrderDto[], toast: ReturnType<typeof useToast>) {
  const seen = useRef<Map<string, OrderStatus> | null>(null);
  useEffect(() => {
    const prev = seen.current;
    seen.current = new Map(orders.map((o) => [o.id, o.status]));
    if (!prev) return;
    for (const o of orders) {
      const before = prev.get(o.id);
      if (!o.mine || !before || before === o.status) continue;
      if (o.status === 'PREPARING')
        toast.info(
          `The kitchen is on order #${o.number}${o.etaMinutes ? `, about ${o.etaMinutes} min` : ''}.`,
        );
      if (o.status === 'READY') {
        toast.success(`Order #${o.number} is ready and on its way!`);
        navigator.vibrate?.([120, 60, 120]);
      }
      if (o.status === 'REJECTED')
        toast.error(
          `Sorry, the kitchen couldn’t take order #${o.number}${o.closedReason ? `: ${o.closedReason}` : '.'}`,
        );
    }
  }, [orders, toast]);
}

function Splash({ text }: { text: string }) {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-4">
        <Logo />
        <Spinner />
        <p className="text-sm text-stone-500">{text}</p>
      </div>
    </div>
  );
}

function Message({
  icon,
  title,
  children,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-sm">
        {icon && (
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-stone-200/70 text-stone-600">
            {icon}
          </div>
        )}
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-stone-600">{children}</p>
        {action && <div className="mt-6">{action}</div>}
      </div>
    </main>
  );
}

function GuestSkeleton() {
  return (
    <div className="mx-auto max-w-xl">
      <Skeleton className="h-28 rounded-none" />
      <MenuSkeleton />
    </div>
  );
}

function MenuSkeleton() {
  return (
    <div className="space-y-3 p-4" aria-busy>
      <Skeleton className="h-10" />
      <Skeleton className="h-7 w-40" />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-24 rounded-2xl" />
      ))}
    </div>
  );
}

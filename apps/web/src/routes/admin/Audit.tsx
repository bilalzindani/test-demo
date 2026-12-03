import { useInfiniteQuery } from '@tanstack/react-query';
import type { AuditLogDto } from '@tableflow/shared';
import { Button, Card, EmptyState, ErrorNotice, PageSpinner } from '../../components/ui';
import { errorMessage, request } from '../../lib/api';
import { dateTime, money } from '../../lib/format';
import { useStaff } from '../../lib/staff';
import { PageHeader } from './common';

const PAGE = 100;

const short = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '∅';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const text = Array.isArray(v) ? v.join(', ') || '∅' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return text.length > 40 ? `${text.slice(0, 37)}…` : text;
};

/** Values stored in minor units, shown as money. */
const MONEY = new Set(['amount', 'tip', 'subtotal', 'balance', 'price', 'priceDelta', 'amountTotal']);
/** Basis points, shown as a percentage. */
const BPS = new Set(['taxBps', 'serviceBps']);
/** Identifiers mean nothing to a reader; the full record stays in the row's tooltip. */
const HIDDEN = new Set(['sessionId', 'providerRef', 'categoryId', 'restaurantId']);
const KEY_LABELS: Record<string, string> = {
  taxBps: 'tax',
  serviceBps: 'service charge',
  amountTotal: 'charged',
  activeOrders: 'active orders',
  prepMinutes: 'prep time',
  isVeg: 'vegetarian',
  isAvailable: 'available',
  isArchived: 'archived',
  isPublic: 'public',
  isActive: 'active',
  brandColor: 'brand colour',
  wifiSsid: 'WiFi name',
  wifiPassword: 'WiFi password',
  googlePlaceId: 'Google Place ID',
  whatsappNumber: 'WhatsApp number',
  orderingEnabled: 'ordering',
  reportTime: 'report time',
  modifiersReplaced: 'options rebuilt',
};

const ACTION_LABELS: Record<string, string> = {
  'menu_category.created': 'Added category',
  'menu_category.updated': 'Edited category',
  'menu_category.deleted': 'Deleted category',
  'menu_item.created': 'Added dish',
  'menu_item.updated': 'Edited dish',
  'menu_item.price_changed': 'Changed price',
  'menu_item.archived': 'Archived dish',
  'menu_item.sold_out': 'Marked sold out',
  'menu_item.back_in_stock': 'Back in stock',
  'payment.confirmed': 'Confirmed payment',
  'payment.recorded': 'Took payment',
  'payment.online_succeeded': 'Online payment',
  'session.force_closed': 'Force-closed table',
  'settings.updated': 'Changed settings',
  'staff.created': 'Added staff',
  'staff.updated': 'Edited staff',
  'staff.password_reset': 'Reset password',
  'table.created': 'Added table',
  'table.updated': 'Edited table',
  'table.qr_rotated': 'Replaced QR code',
  'order.cancelled': 'Cancelled order',
  'order.rejected': 'Rejected order',
  'review.shown': 'Showed review',
  'review.hidden': 'Hid review',
};

/** Postgres jsonb re-sorts keys (shortest first), so put them back in reading order. */
const KEY_ORDER = [
  'name',
  'label',
  'number',
  'role',
  'method',
  'amount',
  'tip',
  'balance',
  'rating',
  'changes',
];
const rank = (k: string) => {
  const i = KEY_ORDER.indexOf(k);
  return i === -1 ? KEY_ORDER.length : i;
};

const actionLabel = (action: string) => ACTION_LABELS[action] ?? action;

/** One readable line: "price: Rs 1,800 → Rs 2,000 · name: Kheer" for changes, "key: value" for facts. */
function summary(e: AuditLogDto, currency: string): string {
  const value = (key: string, v: unknown): string => {
    if (typeof v === 'number' && MONEY.has(key)) return money(v, currency);
    if (typeof v === 'number' && BPS.has(key)) return `${v / 100}%`;
    return short(v);
  };
  const isChange = (v: unknown): v is { from: unknown; to: unknown } =>
    !!v && typeof v === 'object' && 'from' in v && 'to' in v;
  const parts: string[] = [];
  const add = (data: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(data).sort(([a], [b]) => rank(a) - rank(b))) {
      if (HIDDEN.has(k) || v === null || v === undefined || v === false) continue;
      if (k === 'changes' && v && typeof v === 'object' && !isChange(v)) {
        add(v as Record<string, unknown>);
        continue;
      }
      const label = KEY_LABELS[k] ?? k;
      parts.push(
        isChange(v) ? `${label}: ${value(k, v.from)} → ${value(k, v.to)}` : `${label}: ${value(k, v)}`,
      );
    }
  };
  const d = e.data;
  if (e.action === 'menu_item.price_changed')
    return `${short(d.name)}: ${value('price', d.from)} → ${value('price', d.to)}`;
  if (e.action.startsWith('order.')) {
    return [
      `#${short(d.number)}`,
      d.from ? `was ${String(d.from).toLowerCase()}` : '',
      d.reason ? `“${short(d.reason)}”` : '',
      typeof d.subtotal === 'number' ? value('subtotal', d.subtotal) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  add(d);
  return parts.slice(0, 6).join(' · ') || '—';
}

export default function Audit() {
  const { restaurant } = useStaff();
  const log = useInfiniteQuery({
    queryKey: ['audit'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      request<{ entries: AuditLogDto[] }>(
        `/admin/audit?limit=${PAGE}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) =>
      last.entries.length === PAGE ? last.entries[last.entries.length - 1]!.createdAt : null,
  });
  const entries = log.data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Who changed what, and when. Menu, prices, staff, settings, payments, voids and force-closes are all recorded."
      />
      {log.isPending && <PageSpinner />}
      {log.isError && <ErrorNotice message={errorMessage(log.error)} onRetry={() => void log.refetch()} />}
      {log.data && entries.length === 0 && (
        <Card>
          <EmptyState title="Nothing recorded yet" />
        </Card>
      )}
      {entries.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Who</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-stone-500">
                    {dateTime(e.createdAt, restaurant.timezone)}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    {e.user?.name ?? <span className="text-stone-400">System / guest</span>}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap" title={e.action}>
                    {actionLabel(e.action)}
                  </td>
                  <td
                    className="max-w-md truncate px-4 py-2.5 text-stone-600"
                    title={JSON.stringify(e.data, null, 1)}
                  >
                    {summary(e, restaurant.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {log.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" loading={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>
            Load older entries
          </Button>
        </div>
      )}
    </>
  );
}

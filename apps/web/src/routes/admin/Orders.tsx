import { Fragment, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, Download } from 'lucide-react';
import { ORDER_STATUS_LABELS, ORDER_STATUSES, type OrderDto, type OrderStatus } from '@tableflow/shared';
import { Card, cn, EmptyState, ErrorNotice, Input, PageSpinner, Select } from '../../components/ui';
import { errorMessage, request } from '../../lib/api';
import { dateTime, localDate, money } from '../../lib/format';
import { useStaff } from '../../lib/staff';
import { OrderStatusBadge } from '../guest/bits';
import { PageHeader } from './common';

export default function Orders() {
  const { restaurant } = useStaff();
  const tz = restaurant.timezone;
  const [from, setFrom] = useState(localDate(tz));
  const [to, setTo] = useState(localDate(tz));
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [open, setOpen] = useState<string | null>(null);

  const orders = useQuery({
    queryKey: ['orders', 'range', from, to, status],
    queryFn: () =>
      request<{ orders: OrderDto[] }>(
        `/staff/orders?scope=range&from=${from}&to=${to}&limit=500${status ? `&status=${status}` : ''}`,
      ),
    placeholderData: keepPreviousData,
  });
  const list = orders.data?.orders ?? [];
  const total = list
    .filter((o) => o.status !== 'CANCELLED' && o.status !== 'REJECTED')
    .reduce((s, o) => s + o.subtotal, 0);

  return (
    <>
      <PageHeader
        title="Orders"
        description={
          orders.data
            ? `${list.length}${list.length === 500 ? '+' : ''} orders · ${money(total, restaurant.currency)} in billable sales`
            : undefined
        }
        actions={
          <a
            href={`/api/admin/analytics/export.csv?from=${from}&to=${to}`}
            download
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium hover:bg-stone-50"
          >
            <Download className="size-4" /> Export CSV
          </a>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          type="date"
          aria-label="From"
          className="w-40"
          value={from}
          max={to}
          onChange={(e) => e.target.value && setFrom(e.target.value)}
        />
        <span className="text-sm text-stone-400">to</span>
        <Input
          type="date"
          aria-label="To"
          className="w-40"
          value={to}
          min={from}
          onChange={(e) => e.target.value && setTo(e.target.value)}
        />
        <Select
          aria-label="Status"
          className="w-48"
          value={status}
          onChange={(e) => setStatus(e.target.value as OrderStatus | '')}
        >
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
      </div>
      {orders.isPending && <PageSpinner />}
      {orders.isError && (
        <ErrorNotice message={errorMessage(orders.error)} onRetry={() => void orders.refetch()} />
      )}
      {orders.data && list.length === 0 && (
        <Card>
          <EmptyState title="No orders in this period" />
        </Card>
      )}
      {list.length > 0 && (
        <Card className={cn('overflow-x-auto transition-opacity', orders.isPlaceholderData && 'opacity-50')}>
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 text-left text-xs text-stone-500 uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Table</th>
                <th className="px-4 py-3 font-medium">Placed</th>
                <th className="px-4 py-3 font-medium">Guest</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Subtotal</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {list.map((o) => (
                <Fragment key={o.id}>
                  <tr
                    className="cursor-pointer hover:bg-stone-50"
                    onClick={() => setOpen(open === o.id ? null : o.id)}
                  >
                    <td className="px-4 py-2.5 font-medium">#{o.number}</td>
                    <td className="px-4 py-2.5">{o.tableLabel}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-stone-500">
                      {dateTime(o.placedAt, tz)}
                    </td>
                    <td className="px-4 py-2.5 text-stone-600">{o.guestName ?? '–'}</td>
                    <td className="px-4 py-2.5">
                      <OrderStatusBadge status={o.status} />
                    </td>
                    <td className="tabular px-4 py-2.5 text-right">
                      {money(o.subtotal, restaurant.currency)}
                    </td>
                    <td className="px-2">
                      <button
                        type="button"
                        aria-expanded={open === o.id}
                        aria-label={`Details for order ${o.number}`}
                        className="grid size-8 place-items-center rounded-lg text-stone-400 hover:bg-stone-100"
                      >
                        <ChevronDown className={cn('size-4 transition', open === o.id && 'rotate-180')} />
                      </button>
                    </td>
                  </tr>
                  {open === o.id && (
                    <tr className="bg-stone-50">
                      <td colSpan={7} className="px-4 py-3">
                        <ul className="space-y-1">
                          {o.items.map((i) => (
                            <li key={i.id} className="flex justify-between gap-4">
                              <span>
                                {i.quantity}× {i.name}
                                {i.modifiers.length > 0 && (
                                  <span className="text-stone-500">
                                    {' '}
                                    ({i.modifiers.map((m) => m.option).join(', ')})
                                  </span>
                                )}
                                {i.note && <span className="text-stone-500 italic"> “{i.note}”</span>}
                              </span>
                              <span className="tabular">{money(i.lineTotal, restaurant.currency)}</span>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-xs text-stone-500">
                          {[
                            o.acceptedAt && `Accepted ${dateTime(o.acceptedAt, tz)}`,
                            o.etaMinutes && `ETA ${o.etaMinutes} min`,
                            o.readyAt && `Ready ${dateTime(o.readyAt, tz)}`,
                            o.servedAt && `Served ${dateTime(o.servedAt, tz)}`,
                            o.closedReason,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

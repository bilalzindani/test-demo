import { useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Download, Send } from 'lucide-react';
import { can, PAYMENT_METHOD_LABELS, toMajor, type AnalyticsDto } from '@tableflow/shared';
import { Button, cn, ErrorNotice, Input, PageSpinner } from '../../components/ui';
import {
  ChartCard,
  ColumnChart,
  compact,
  DataTable,
  RankedBars,
  SegmentedBar,
  StatTile,
} from '../../components/charts';
import { useToast } from '../../components/toast';
import { errorMessage, request } from '../../lib/api';
import { duration, localDate, money, plural } from '../../lib/format';
import { useStaff } from '../../lib/staff';
import { PageHeader } from './common';

type Preset = 'today' | '7d' | '30d' | '90d' | 'custom';
const PRESETS: { key: Exclude<Preset, 'custom'>; label: string; days: number }[] = [
  { key: 'today', label: 'Today', days: 1 },
  { key: '7d', label: 'Last 7 days', days: 7 },
  { key: '30d', label: 'Last 30 days', days: 30 },
  { key: '90d', label: 'Last 90 days', days: 90 },
];

const hourLong = (h: number) =>
  h === 0 ? 'midnight' : h === 12 ? 'noon' : `${h % 12} ${h < 12 ? 'am' : 'pm'}`;
const hourLabel = (h: number) => (h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`);
const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

export default function Overview() {
  const { user, restaurant } = useStaff();
  const toast = useToast();
  const tz = restaurant.timezone;
  const cur = restaurant.currency;
  const [preset, setPreset] = useState<Preset>('today');
  const [custom, setCustom] = useState({ from: localDate(tz, -6), to: localDate(tz) });

  const range = useMemo(() => {
    if (preset === 'custom') return custom;
    const days = PRESETS.find((p) => p.key === preset)!.days;
    return { from: localDate(tz, -(days - 1)), to: localDate(tz) };
  }, [preset, custom, tz]);

  const analytics = useQuery({
    queryKey: ['analytics', range.from, range.to],
    queryFn: () => request<AnalyticsDto>(`/admin/analytics?from=${range.from}&to=${range.to}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const sendReport = useMutation({
    mutationFn: () => request<{ recipient: string }>('/admin/reports/daily/send', { method: 'POST' }),
    onSuccess: (r) => toast.success(`Today’s report is on its way to ${r.recipient}`),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const a = analytics.data;
  const singleDay = range.from === range.to;
  const fmt = (v: number) => money(v, cur);
  const moneyTick = (v: number) => compact(toMajor(v, cur));
  const peakHour = a
    ? a.byHour.reduce((best, h, i) => (h.orders > (a.byHour[best]?.orders ?? 0) ? i : best), 0)
    : 0;
  // Only show the hours the restaurant actually trades, so the chart isn't mostly empty.
  const tradingHours = a ? trimHours(a.byHour) : [];

  return (
    <>
      <PageHeader
        title={`Good ${greeting(tz)}, ${user.name.split(' ')[0]}`}
        description="How the restaurant is doing. Updates live as orders and payments come in."
        actions={
          <>
            <a
              href={`/api/admin/analytics/export.csv?from=${range.from}&to=${range.to}`}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium hover:bg-stone-50"
              download
            >
              <Download className="size-4" /> Export orders
            </a>
            {can(user.role, 'reports.send') && (
              <Button variant="outline" loading={sendReport.isPending} onClick={() => sendReport.mutate()}>
                <Send className="size-4" /> WhatsApp report
              </Button>
            )}
          </>
        }
      />

      {/* One filter row above everything it scopes. */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div
          className="inline-flex flex-wrap rounded-xl bg-white p-1 ring-1 ring-stone-200"
          role="radiogroup"
          aria-label="Date range"
        >
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={preset === p.key}
              onClick={() => setPreset(p.key)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm font-medium',
                preset === p.key ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
              )}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={preset === 'custom'}
            onClick={() => setPreset('custom')}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm font-medium',
              preset === 'custom' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100',
            )}
          >
            Custom
          </button>
        </div>
        {preset === 'custom' && (
          <div className="flex items-center gap-2 text-sm">
            <Input
              type="date"
              aria-label="From"
              className="w-40"
              value={custom.from}
              max={custom.to}
              onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))}
            />
            <span className="text-stone-400">to</span>
            <Input
              type="date"
              aria-label="To"
              className="w-40"
              value={custom.to}
              min={custom.from}
              max={localDate(tz)}
              onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))}
            />
          </div>
        )}
      </div>

      {analytics.isPending && <PageSpinner />}
      {analytics.isError && !a && (
        <ErrorNotice message={errorMessage(analytics.error)} onRetry={() => void analytics.refetch()} />
      )}
      {a && (
        <div className={cn('space-y-5 transition-opacity', analytics.isPlaceholderData && 'opacity-50')}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              hero
              className="sm:col-span-2 lg:row-span-2"
              label="Sales"
              value={fmt(a.kpis.revenue)}
              hint={`Food and drink before tax and service · ${plural(a.kpis.orders, 'order')}`}
            />
            <StatTile label="Average order" value={a.kpis.orders ? fmt(a.kpis.avgOrderValue) : '–'} />
            <StatTile label="Tips for the team" value={fmt(a.kpis.tips)} />
            <StatTile
              label="Guest rating"
              value={a.kpis.avgRating !== null ? `${a.kpis.avgRating.toFixed(1)} ★` : '–'}
              hint={plural(a.kpis.reviews, 'review')}
            />
            <StatTile
              label="Tables served"
              value={a.kpis.sessions}
              hint={`${a.kpis.openTables} seated right now`}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Dishes sold" value={a.kpis.itemsSold.toLocaleString()} />
            <StatTile
              label="Kitchen time"
              value={a.kpis.avgPrepMinutes !== null ? duration(a.kpis.avgPrepMinutes) : '–'}
              hint="Accepted to ready, on average"
            />
            <StatTile
              label="Waiter response"
              value={a.kpis.avgResponseMinutes !== null ? duration(a.kpis.avgResponseMinutes) : '–'}
              hint="Guest request to acknowledged"
            />
            <StatTile
              label="Cancelled or declined"
              value={a.kpis.cancelledOrders}
              hint="Orders that never reached the bill"
            />
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-2">
            {singleDay ? (
              <ChartCard
                title="Sales by hour"
                subtitle={dayLabel(range.from)}
                dim={analytics.isFetching}
                table={
                  <DataTable
                    head={['Hour', 'Sales', 'Orders']}
                    rows={tradingHours.map((h) => [hourLabel(h.hour), fmt(h.revenue), h.orders])}
                  />
                }
              >
                <ColumnChart
                  label="Sales by hour"
                  format={fmt}
                  tick={moneyTick}
                  labelEvery={tradingHours.length > 12 ? 3 : 1}
                  data={tradingHours.map((h) => ({
                    key: String(h.hour),
                    label: hourLabel(h.hour),
                    value: h.revenue,
                    detail: `${h.orders} orders`,
                  }))}
                />
              </ChartCard>
            ) : (
              <ChartCard
                title="Sales by day"
                subtitle={`${dayLabel(range.from)} – ${dayLabel(range.to)}`}
                dim={analytics.isFetching}
                table={
                  <DataTable
                    head={['Day', 'Sales', 'Orders']}
                    rows={a.byDay.map((d) => [dayLabel(d.date), fmt(d.revenue), d.orders])}
                  />
                }
              >
                <ColumnChart
                  label="Sales by day"
                  format={fmt}
                  tick={moneyTick}
                  labelEvery={a.byDay.length > 45 ? 14 : a.byDay.length > 14 ? 7 : 1}
                  data={a.byDay.map((d) => ({
                    key: d.date,
                    label: dayLabel(d.date),
                    value: d.revenue,
                    detail: `${d.orders} orders`,
                  }))}
                />
              </ChartCard>
            )}
            <ChartCard
              title="Busiest hours"
              subtitle={
                a.kpis.orders
                  ? `Most orders came in around ${hourLong(peakHour)}`
                  : 'Orders placed, by hour of day'
              }
              dim={analytics.isFetching}
              table={
                <DataTable
                  head={['Hour', 'Orders']}
                  rows={tradingHours.map((h) => [hourLabel(h.hour), h.orders])}
                />
              }
            >
              <ColumnChart
                label="Orders by hour"
                format={(v) => plural(v, 'order')}
                integer
                emphasize={a.kpis.orders ? tradingHours.findIndex((h) => h.hour === peakHour) : undefined}
                labelEvery={tradingHours.length > 12 ? 3 : 1}
                data={tradingHours.map((h) => ({
                  key: String(h.hour),
                  label: hourLabel(h.hour),
                  value: h.orders,
                }))}
              />
            </ChartCard>
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-3">
            <ChartCard
              className="xl:col-span-2"
              title="Best sellers"
              subtitle="By portions sold"
              dim={analytics.isFetching}
              table={
                <DataTable
                  head={['Dish', 'Sold', 'Sales']}
                  rows={a.topItems.map((t) => [t.name, t.quantity, fmt(t.revenue)])}
                />
              }
            >
              {a.topItems.length ? (
                <RankedBars
                  rows={a.topItems.map((t) => ({ label: t.name, value: t.quantity }))}
                  format={(v) => `${v}`}
                  secondary={(i) => fmt(a.topItems[i]!.revenue)}
                />
              ) : (
                <p className="py-6 text-center text-sm text-stone-400">No sales in this period</p>
              )}
            </ChartCard>
            <div className="space-y-5">
              <ChartCard
                title="How guests paid"
                dim={analytics.isFetching}
                table={
                  <DataTable
                    head={['Method', 'Amount', 'Payments']}
                    rows={a.paymentMix.map((m) => [PAYMENT_METHOD_LABELS[m.method], fmt(m.amount), m.count])}
                  />
                }
              >
                <SegmentedBar
                  label="Payments by method"
                  format={fmt}
                  parts={a.paymentMix.map((m) => ({
                    label: PAYMENT_METHOD_LABELS[m.method],
                    value: m.amount,
                  }))}
                />
              </ChartCard>
              <ChartCard
                title="Ratings"
                subtitle={plural(a.kpis.reviews, 'review')}
                dim={analytics.isFetching}
                table={
                  <DataTable
                    head={['Stars', 'Reviews']}
                    rows={a.ratings.map((r) => [`${r.rating} ★`, r.count])}
                  />
                }
              >
                {a.kpis.reviews ? (
                  <RankedBars
                    rows={a.ratings.map((r) => ({ label: `${r.rating} ★`, value: r.count }))}
                    format={(v) => `${v}`}
                  />
                ) : (
                  <p className="py-6 text-center text-sm text-stone-400">No reviews in this period</p>
                )}
              </ChartCard>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function trimHours(hours: AnalyticsDto['byHour']) {
  const first = hours.findIndex((h) => h.orders > 0);
  if (first === -1) return hours.slice(11, 24);
  const last = hours.length - 1 - [...hours].reverse().findIndex((h) => h.orders > 0);
  const lo = Math.max(0, first - 1);
  const hi = Math.min(23, Math.max(last + 1, lo + 7));
  return hours.slice(lo, hi + 1);
}

function greeting(tz: string): string {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(new Date()),
  );
  // Restaurants trade past midnight: until 5am it is still the evening shift.
  return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : 'evening';
}

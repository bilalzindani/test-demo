import { sql, type SQL } from 'drizzle-orm';
import { localClock, type AnalyticsDto, type PaymentMethod } from '@tableflow/shared';
import type { RestaurantRow } from '../context';
import type { DbOrTx } from '../db/client';
import { badRequest } from '../lib/errors';

const MAX_RANGE_DAYS = 366;

async function rows<T>(db: DbOrTx, query: SQL): Promise<T[]> {
  const res = await db.execute(query);
  return res.rows as T[];
}

const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export function resolveRange(restaurant: Pick<RestaurantRow, 'timezone'>, from?: string, to?: string) {
  const today = localClock(new Date(), restaurant.timezone).date;
  const f = from ?? to ?? today;
  const t = to ?? from ?? today;
  if (f > t) throw badRequest('INVALID_RANGE', '"from" must be on or before "to".');
  const days = (Date.parse(`${t}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > MAX_RANGE_DAYS) throw badRequest('INVALID_RANGE', `Choose at most ${MAX_RANGE_DAYS} days.`);
  return { from: f, to: t, days };
}

/** Sales and operations metrics for local calendar dates [from, to] in the restaurant's timezone. */
export async function computeAnalytics(
  db: DbOrTx,
  restaurant: RestaurantRow,
  from?: string,
  to?: string,
): Promise<AnalyticsDto> {
  const range = resolveRange(restaurant, from, to);
  const tz = restaurant.timezone;
  const rid = restaurant.id;
  const start = sql`((${range.from})::date)::timestamp at time zone ${tz}`;
  const end = sql`(((${range.to})::date) + 1)::timestamp at time zone ${tz}`;
  const billable = sql`o.restaurant_id = ${rid} and o.placed_at >= ${start} and o.placed_at < ${end} and o.status not in ('REJECTED','CANCELLED')`;

  const [
    sales,
    items,
    cancelled,
    sessions,
    ratingsAgg,
    prep,
    response,
    open,
    tips,
    byHour,
    byDay,
    topItems,
    mix,
    ratings,
  ] = await Promise.all([
    rows<{ revenue: string; orders: string }>(
      db,
      sql`select coalesce(sum(o.subtotal),0)::bigint as revenue, count(*)::bigint as orders from orders o where ${billable}`,
    ),
    rows<{ n: string }>(
      db,
      sql`select coalesce(sum(oi.quantity),0)::bigint as n from order_items oi join orders o on o.id = oi.order_id where ${billable}`,
    ),
    rows<{ n: string }>(
      db,
      sql`select count(*)::bigint as n from orders o where o.restaurant_id = ${rid} and o.placed_at >= ${start} and o.placed_at < ${end} and o.status in ('REJECTED','CANCELLED')`,
    ),
    rows<{ n: string }>(
      db,
      sql`select count(*)::bigint as n from dining_sessions s where s.restaurant_id = ${rid} and s.opened_at >= ${start} and s.opened_at < ${end}`,
    ),
    rows<{ avg: string | null; n: string }>(
      db,
      sql`select round(avg(r.rating)::numeric, 2) as avg, count(*)::bigint as n from reviews r where r.restaurant_id = ${rid} and r.created_at >= ${start} and r.created_at < ${end}`,
    ),
    rows<{ m: string | null }>(
      db,
      sql`select round(avg(extract(epoch from (o.ready_at - o.accepted_at)) / 60)::numeric, 1) as m from orders o
          where o.restaurant_id = ${rid} and o.ready_at is not null and o.accepted_at is not null and o.placed_at >= ${start} and o.placed_at < ${end}`,
    ),
    rows<{ m: string | null }>(
      db,
      sql`select round(avg(extract(epoch from (r.acknowledged_at - r.created_at)) / 60)::numeric, 1) as m from service_requests r
          where r.restaurant_id = ${rid} and r.acknowledged_at is not null and r.created_at >= ${start} and r.created_at < ${end}`,
    ),
    rows<{ n: string }>(
      db,
      sql`select count(*)::bigint as n from dining_sessions s where s.restaurant_id = ${rid} and s.status <> 'CLOSED'`,
    ),
    rows<{ n: string }>(
      db,
      sql`select coalesce(sum(p.tip),0)::bigint as n from payments p where p.restaurant_id = ${rid} and p.status = 'SUCCEEDED' and p.created_at >= ${start} and p.created_at < ${end}`,
    ),
    rows<{ hour: number; revenue: string; orders: string }>(
      db,
      sql`select extract(hour from o.placed_at at time zone ${tz})::int as hour, sum(o.subtotal)::bigint as revenue, count(*)::bigint as orders
          from orders o where ${billable} group by 1 order by 1`,
    ),
    rows<{ date: string; revenue: string; orders: string }>(
      db,
      sql`select to_char((o.placed_at at time zone ${tz})::date, 'YYYY-MM-DD') as date, sum(o.subtotal)::bigint as revenue, count(*)::bigint as orders
          from orders o where ${billable} group by 1 order by 1`,
    ),
    rows<{ name: string; quantity: string; revenue: string }>(
      db,
      sql`select oi.name, sum(oi.quantity)::bigint as quantity, sum(oi.line_total)::bigint as revenue
          from order_items oi join orders o on o.id = oi.order_id where ${billable}
          group by oi.name order by quantity desc, revenue desc limit 10`,
    ),
    rows<{ method: PaymentMethod; amount: string; count: string }>(
      db,
      sql`select p.method, sum(p.amount)::bigint as amount, count(*)::bigint as count from payments p
          where p.restaurant_id = ${rid} and p.status = 'SUCCEEDED' and p.created_at >= ${start} and p.created_at < ${end}
          group by p.method order by amount desc`,
    ),
    rows<{ rating: number; count: string }>(
      db,
      sql`select r.rating, count(*)::bigint as count from reviews r
          where r.restaurant_id = ${rid} and r.created_at >= ${start} and r.created_at < ${end} group by r.rating`,
    ),
  ]);

  const revenue = num(sales[0]?.revenue);
  const orders = num(sales[0]?.orders);

  const hourMap = new Map(byHour.map((h) => [Number(h.hour), h]));
  const dayMap = new Map(byDay.map((d) => [d.date, d]));
  const allDays: string[] = [];
  for (let i = 0; i < range.days; i++) {
    allDays.push(new Date(Date.parse(`${range.from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
  }
  const ratingMap = new Map(ratings.map((r) => [Number(r.rating), num(r.count)]));

  return {
    range: { from: range.from, to: range.to, timezone: tz },
    kpis: {
      revenue,
      orders,
      avgOrderValue: orders ? Math.round(revenue / orders) : 0,
      tips: num(tips[0]?.n),
      itemsSold: num(items[0]?.n),
      sessions: num(sessions[0]?.n),
      avgRating: numOrNull(ratingsAgg[0]?.avg),
      reviews: num(ratingsAgg[0]?.n),
      avgPrepMinutes: numOrNull(prep[0]?.m),
      avgResponseMinutes: numOrNull(response[0]?.m),
      openTables: num(open[0]?.n),
      cancelledOrders: num(cancelled[0]?.n),
    },
    byHour: Array.from({ length: 24 }, (_, hour) => ({
      hour,
      revenue: num(hourMap.get(hour)?.revenue),
      orders: num(hourMap.get(hour)?.orders),
    })),
    byDay: allDays.map((date) => ({
      date,
      revenue: num(dayMap.get(date)?.revenue),
      orders: num(dayMap.get(date)?.orders),
    })),
    topItems: topItems.map((t) => ({ name: t.name, quantity: num(t.quantity), revenue: num(t.revenue) })),
    paymentMix: mix.map((m) => ({ method: m.method, amount: num(m.amount), count: num(m.count) })),
    ratings: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: ratingMap.get(rating) ?? 0 })),
  };
}

/** Order-level CSV for accountants. */
export async function exportOrdersCsv(
  db: DbOrTx,
  restaurant: RestaurantRow,
  from?: string,
  to?: string,
): Promise<string> {
  const range = resolveRange(restaurant, from, to);
  const tz = restaurant.timezone;
  const data = await rows<Record<string, unknown>>(
    db,
    sql`select o.number, to_char(o.placed_at at time zone ${tz}, 'YYYY-MM-DD HH24:MI') as placed_at, t.label as table_label,
          o.status, o.subtotal, coalesce(o.guest_name,'') as guest_name,
          (select string_agg(oi.quantity || '× ' || oi.name, '; ' order by oi.name) from order_items oi where oi.order_id = o.id) as items
        from orders o join dining_tables t on t.id = o.table_id
        where o.restaurant_id = ${restaurant.id}
          and o.placed_at >= ((${range.from})::date)::timestamp at time zone ${tz}
          and o.placed_at < (((${range.to})::date) + 1)::timestamp at time zone ${tz}
        order by o.placed_at`,
  );
  const header = [
    'order_number',
    'placed_at',
    'table',
    'status',
    `subtotal_${restaurant.currency.toLowerCase()}_minor`,
    'guest_name',
    'items',
  ];
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    // Neutralise spreadsheet formula injection, then quote.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = data.map((r) =>
    [r.number, r.placed_at, r.table_label, r.status, r.subtotal, r.guest_name, r.items].map(escape).join(','),
  );
  return [header.join(','), ...lines].join('\n') + '\n';
}

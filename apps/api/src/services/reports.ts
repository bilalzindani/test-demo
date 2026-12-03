import { isNotNull } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { PAYMENT_METHOD_LABELS, formatMoney, localClock, parseHHMM } from '@tableflow/shared';
import type { AppContext, RestaurantRow } from '../context';
import { schema } from '../db/client';
import { computeAnalytics } from './analytics';
import { enqueueMessage } from './notifications';

/** Plain-text end-of-day summary, written to read well on a phone. */
export async function buildDailyReport(
  ctx: AppContext,
  restaurant: RestaurantRow,
  date: string,
): Promise<string> {
  const a = await computeAnalytics(ctx.db, restaurant, date, date);
  const m = (v: number) => formatMoney(v, restaurant.currency);
  const k = a.kpis;
  const lines = [
    `📊 ${restaurant.name}: daily report for ${date}`,
    '',
    `Sales: ${m(k.revenue)} from ${k.orders} orders (avg ${m(k.avgOrderValue)})`,
    `Tables served: ${k.sessions} · Items sold: ${k.itemsSold}`,
    k.tips ? `Tips: ${m(k.tips)}` : null,
    k.cancelledOrders ? `Cancelled or declined orders: ${k.cancelledOrders}` : null,
    k.avgPrepMinutes !== null ? `Avg kitchen time: ${k.avgPrepMinutes} min` : null,
    k.avgResponseMinutes !== null ? `Avg waiter response: ${k.avgResponseMinutes} min` : null,
    k.avgRating !== null ? `Rating: ${k.avgRating}★ from ${k.reviews} reviews` : 'No reviews today',
  ];
  if (a.paymentMix.length) {
    lines.push('', 'Payments:');
    for (const p of a.paymentMix)
      lines.push(`• ${PAYMENT_METHOD_LABELS[p.method]}: ${m(p.amount)} (${p.count})`);
  }
  if (a.topItems.length) {
    lines.push('', 'Top items:');
    a.topItems.slice(0, 5).forEach((t, i) => lines.push(`${i + 1}. ${t.name} × ${t.quantity}`));
  }
  return lines.filter((l): l is string => l !== null).join('\n');
}

export async function enqueueDailyReport(
  ctx: AppContext,
  restaurant: RestaurantRow,
  date: string,
): Promise<void> {
  if (!restaurant.whatsappTo) return;
  const text = await buildDailyReport(ctx, restaurant, date);
  await enqueueMessage(ctx.db, {
    restaurantId: restaurant.id,
    recipient: restaurant.whatsappTo,
    payload: { kind: 'daily_report', text },
  });
}

/**
 * Runs once a minute on every instance. The unique (restaurant_id, report_date) row acts as the
 * distributed "already sent today" lock, so each restaurant gets exactly one report per local day.
 */
export async function runDailyReportTick(
  ctx: AppContext,
  log: FastifyBaseLogger,
  now = new Date(),
): Promise<number> {
  const restaurants = await ctx.db
    .select()
    .from(schema.restaurants)
    .where(isNotNull(schema.restaurants.whatsappTo));
  let sent = 0;
  for (const r of restaurants) {
    const clock = localClock(now, r.timezone);
    if (clock.minutes < parseHHMM(r.reportTime)) continue;
    const claimed = await ctx.db
      .insert(schema.reportRuns)
      .values({ restaurantId: r.id, reportDate: clock.date })
      .onConflictDoNothing()
      .returning({ id: schema.reportRuns.id });
    if (claimed.length === 0) continue;
    try {
      await enqueueDailyReport(ctx, r, clock.date);
      sent++;
    } catch (err) {
      log.error({ err, restaurantId: r.id }, 'Failed to build daily report');
    }
  }
  return sent;
}

export function startReportScheduler(
  ctx: AppContext,
  log: FastifyBaseLogger,
  intervalMs = 60_000,
): () => Promise<void> {
  let running: Promise<unknown> | null = null;
  const tick = () => {
    if (running) return;
    running = runDailyReportTick(ctx, log)
      .catch((err) => log.error({ err }, 'Report scheduler tick failed'))
      .finally(() => (running = null));
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}

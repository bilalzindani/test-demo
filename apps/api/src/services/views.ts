import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import {
  suggestEta,
  type FloorTableDto,
  type GuestSessionView,
  type SessionDetailDto,
} from '@tableflow/shared';
import { computeBill } from '@tableflow/shared';
import type { AppContext, GuestPrincipal, RestaurantRow } from '../context';
import { schema } from '../db/client';
import { notFound } from '../lib/errors';
import { loadOrders, ordersPreparing } from './orders';
import { computeSessionBill } from './sessions';
import { toPayment, toPublicRestaurant, toRequest, toReview, toSession, toTable } from './serializers';

/** Everything a guest phone needs to render the table, in one round trip. */
export async function loadGuestView(ctx: AppContext, guest: GuestPrincipal): Promise<GuestSessionView> {
  const { session, restaurant, deviceId } = guest;
  const [table] = await ctx.db
    .select()
    .from(schema.diningTables)
    .where(eq(schema.diningTables.id, session.tableId));
  if (!table) throw notFound('Table');
  const [orders, bill, requests, payments, myReview, preparing] = await Promise.all([
    loadOrders(ctx.db, eq(schema.orders.sessionId, session.id), { viewerDeviceId: deviceId }),
    computeSessionBill(ctx.db, session.id, restaurant),
    ctx.db
      .select()
      .from(schema.serviceRequests)
      .where(
        and(eq(schema.serviceRequests.sessionId, session.id), ne(schema.serviceRequests.status, 'RESOLVED')),
      )
      .orderBy(desc(schema.serviceRequests.createdAt)),
    ctx.db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.sessionId, session.id))
      .orderBy(desc(schema.payments.createdAt)),
    ctx.db
      .select()
      .from(schema.reviews)
      .where(and(eq(schema.reviews.sessionId, session.id), eq(schema.reviews.deviceId, deviceId)))
      .limit(1),
    ordersPreparing(ctx.db, restaurant.id),
  ]);
  return {
    session: toSession(session),
    table: toTable(table),
    restaurant: toPublicRestaurant(restaurant, ctx),
    orders,
    bill,
    requests: requests.map((r) => toRequest(r, table.label)),
    // Guests see every settled payment on the shared tab, but only their own pending ones.
    payments: payments.filter((p) => p.status === 'SUCCEEDED' || p.deviceId === deviceId).map(toPayment),
    myReview: myReview[0] ? toReview(myReview[0]) : null,
    etaSuggestion: suggestEta([], preparing),
  };
}

/** The floor plan: every active table with its live session summary. */
export async function loadFloor(ctx: AppContext, restaurant: RestaurantRow): Promise<FloorTableDto[]> {
  const tables = await ctx.db
    .select()
    .from(schema.diningTables)
    .where(and(eq(schema.diningTables.restaurantId, restaurant.id), eq(schema.diningTables.isActive, true)))
    .orderBy(asc(schema.diningTables.sortOrder), asc(schema.diningTables.label));
  const sessions = await ctx.db
    .select()
    .from(schema.diningSessions)
    .where(
      and(eq(schema.diningSessions.restaurantId, restaurant.id), ne(schema.diningSessions.status, 'CLOSED')),
    );
  const ids = sessions.map((s) => s.id);
  const [orders, payments, requests] = ids.length
    ? await Promise.all([
        ctx.db
          .select({
            sessionId: schema.orders.sessionId,
            status: schema.orders.status,
            subtotal: schema.orders.subtotal,
          })
          .from(schema.orders)
          .where(inArray(schema.orders.sessionId, ids)),
        ctx.db
          .select({
            sessionId: schema.payments.sessionId,
            status: schema.payments.status,
            amount: schema.payments.amount,
            tip: schema.payments.tip,
          })
          .from(schema.payments)
          .where(inArray(schema.payments.sessionId, ids)),
        ctx.db
          .select({ sessionId: schema.serviceRequests.sessionId })
          .from(schema.serviceRequests)
          .where(
            and(
              inArray(schema.serviceRequests.sessionId, ids),
              ne(schema.serviceRequests.status, 'RESOLVED'),
            ),
          ),
      ])
    : [[], [], []];

  const byTable = new Map(sessions.map((s) => [s.tableId, s]));
  return tables.map((t) => {
    const s = byTable.get(t.id);
    if (!s) return { ...toTable(t), isActive: t.isActive, session: null };
    const so = orders.filter((o) => o.sessionId === s.id);
    return {
      ...toTable(t),
      isActive: t.isActive,
      session: {
        id: s.id,
        status: s.status,
        openedAt: s.openedAt.toISOString(),
        bill: computeBill({
          orders: so,
          payments: payments.filter((p) => p.sessionId === s.id),
          taxBps: restaurant.taxBps,
          serviceBps: restaurant.serviceBps,
        }),
        openRequests: requests.filter((r) => r.sessionId === s.id).length,
        activeOrders: so.filter((o) => o.status === 'PLACED' || o.status === 'PREPARING').length,
        readyOrders: so.filter((o) => o.status === 'READY').length,
      },
    };
  });
}

export async function loadSessionDetail(
  ctx: AppContext,
  restaurant: RestaurantRow,
  sessionId: string,
): Promise<SessionDetailDto> {
  const [row] = await ctx.db
    .select({ session: schema.diningSessions, table: schema.diningTables })
    .from(schema.diningSessions)
    .innerJoin(schema.diningTables, eq(schema.diningTables.id, schema.diningSessions.tableId))
    .where(
      and(eq(schema.diningSessions.id, sessionId), eq(schema.diningSessions.restaurantId, restaurant.id)),
    );
  if (!row) throw notFound('Table session');
  const [orders, payments, requests, bill] = await Promise.all([
    loadOrders(ctx.db, eq(schema.orders.sessionId, sessionId)),
    ctx.db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.sessionId, sessionId))
      .orderBy(desc(schema.payments.createdAt)),
    ctx.db
      .select()
      .from(schema.serviceRequests)
      .where(eq(schema.serviceRequests.sessionId, sessionId))
      .orderBy(desc(schema.serviceRequests.createdAt)),
    computeSessionBill(ctx.db, sessionId, restaurant),
  ]);
  return {
    session: toSession(row.session),
    table: toTable(row.table),
    orders,
    payments: payments.map(toPayment),
    requests: requests.map((r) => toRequest(r, row.table.label)),
    bill,
  };
}

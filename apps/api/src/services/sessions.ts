import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { computeBill, type Bill, type SessionStatus } from '@tableflow/shared';
import type { AppContext, RestaurantRow, SessionRow } from '../context';
import type { DbOrTx } from '../db/client';
import { schema } from '../db/client';
import { isUniqueViolation, notFound } from '../lib/errors';
import { notify } from '../lib/events';

/**
 * Finds the table's live session or opens one. The partial unique index on
 * (table_id) WHERE status <> 'CLOSED' makes concurrent first scans converge on one session.
 */
export async function findOrOpenSession(ctx: AppContext, qrToken: string) {
  const [table] = await ctx.db
    .select()
    .from(schema.diningTables)
    .where(and(eq(schema.diningTables.qrToken, qrToken), eq(schema.diningTables.isActive, true)))
    .limit(1);
  if (!table) return null;

  const [restaurant] = await ctx.db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, table.restaurantId));
  if (!restaurant) return null;

  const live = () =>
    ctx.db
      .select()
      .from(schema.diningSessions)
      .where(and(eq(schema.diningSessions.tableId, table.id), ne(schema.diningSessions.status, 'CLOSED')))
      .limit(1);

  let [session] = await live();
  if (!session) {
    try {
      session = await ctx.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(schema.diningSessions)
          .values({ restaurantId: restaurant.id, tableId: table.id })
          .returning();
        await notify(tx, {
          type: 'table.updated',
          restaurantId: restaurant.id,
          sessionId: created!.id,
          entityId: table.id,
        });
        return created!;
      });
    } catch (err) {
      if (!isUniqueViolation(err, 'dining_sessions_one_live_per_table')) throw err;
      [session] = await live();
    }
  }
  if (!session) throw new Error('Could not open a dining session');
  return { table, restaurant, session };
}

export async function computeSessionBill(
  db: DbOrTx,
  sessionId: string,
  restaurant: Pick<RestaurantRow, 'taxBps' | 'serviceBps'>,
): Promise<Bill> {
  const [orderRows, paymentRows] = await Promise.all([
    db
      .select({ status: schema.orders.status, subtotal: schema.orders.subtotal })
      .from(schema.orders)
      .where(eq(schema.orders.sessionId, sessionId)),
    db
      .select({ status: schema.payments.status, amount: schema.payments.amount, tip: schema.payments.tip })
      .from(schema.payments)
      .where(eq(schema.payments.sessionId, sessionId)),
  ]);
  return computeBill({
    orders: orderRows,
    payments: paymentRows,
    taxBps: restaurant.taxBps,
    serviceBps: restaurant.serviceBps,
  });
}

/**
 * Keeps the session status in step with its bill: fully paid → PAID; new charges on a paid
 * session → OPEN. Never touches CLOSED sessions. Returns the (possibly new) status.
 */
export async function syncSessionStatus(
  tx: DbOrTx,
  session: SessionRow,
  restaurant: RestaurantRow,
): Promise<SessionStatus> {
  if (session.status === 'CLOSED') return session.status;
  const bill = await computeSessionBill(tx, session.id, restaurant);
  let next: SessionStatus = session.status;
  if (bill.total > 0 && bill.balance === 0) next = 'PAID';
  else if (session.status === 'PAID' && bill.balance > 0) next = 'OPEN';
  if (next !== session.status) {
    await tx
      .update(schema.diningSessions)
      .set({ status: next })
      .where(eq(schema.diningSessions.id, session.id));
    await notify(tx, {
      type: 'session.updated',
      restaurantId: restaurant.id,
      sessionId: session.id,
      entityId: session.tableId,
    });
  }
  return next;
}

/** Re-reads a session with a row lock, scoped to a restaurant. */
export async function lockSession(tx: DbOrTx, restaurantId: string, sessionId: string): Promise<SessionRow> {
  const [session] = await tx
    .select()
    .from(schema.diningSessions)
    .where(and(eq(schema.diningSessions.id, sessionId), eq(schema.diningSessions.restaurantId, restaurantId)))
    .for('update');
  if (!session) throw notFound('Table session');
  return session;
}

export async function loadSessionRequests(db: DbOrTx, sessionIds: string[]) {
  if (sessionIds.length === 0) return [];
  return db
    .select()
    .from(schema.serviceRequests)
    .where(inArray(schema.serviceRequests.sessionId, sessionIds))
    .orderBy(desc(schema.serviceRequests.createdAt));
}

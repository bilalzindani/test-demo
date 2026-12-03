import { and, eq, ne } from 'drizzle-orm';
import type { RequestType } from '@tableflow/shared';
import type { RestaurantRow, SessionRow } from '../context';
import type { DbOrTx } from '../db/client';
import { schema } from '../db/client';
import { conflict, isUniqueViolation, notFound } from '../lib/errors';
import { notify } from '../lib/events';

type RequestRow = typeof schema.serviceRequests.$inferSelect;

/**
 * Opens a service request, or returns the one already open for this table and type
 * (pressing "Call waiter" five times still means one waiter walk).
 */
export async function openServiceRequest(
  db: DbOrTx,
  restaurant: RestaurantRow,
  session: SessionRow,
  type: RequestType,
  note: string | null,
): Promise<{ request: RequestRow; created: boolean }> {
  const existing = async () =>
    (
      await db
        .select()
        .from(schema.serviceRequests)
        .where(
          and(
            eq(schema.serviceRequests.sessionId, session.id),
            eq(schema.serviceRequests.type, type),
            ne(schema.serviceRequests.status, 'RESOLVED'),
          ),
        )
        .limit(1)
    )[0];

  const open = await existing();
  if (open) return { request: open, created: false };

  try {
    const request = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(schema.serviceRequests)
        .values({ restaurantId: restaurant.id, sessionId: session.id, tableId: session.tableId, type, note })
        .returning();
      if (type === 'REQUEST_BILL' && session.status === 'OPEN') {
        await tx
          .update(schema.diningSessions)
          .set({ status: 'BILL_REQUESTED' })
          .where(and(eq(schema.diningSessions.id, session.id), eq(schema.diningSessions.status, 'OPEN')));
        await notify(tx, {
          type: 'session.updated',
          restaurantId: restaurant.id,
          sessionId: session.id,
          entityId: session.tableId,
        });
      }
      await notify(tx, {
        type: 'request.created',
        restaurantId: restaurant.id,
        sessionId: session.id,
        entityId: created!.id,
      });
      return created!;
    });
    return { request, created: true };
  } catch (err) {
    if (!isUniqueViolation(err, 'service_requests_one_open_per_type')) throw err;
    const winner = await existing();
    if (!winner) throw err;
    return { request: winner, created: false };
  }
}

export async function transitionServiceRequest(
  db: DbOrTx,
  restaurantId: string,
  requestId: string,
  to: 'ACKNOWLEDGED' | 'RESOLVED',
  userId: string,
): Promise<RequestRow> {
  return db.transaction(async (tx) => {
    const [req] = await tx
      .select()
      .from(schema.serviceRequests)
      .where(
        and(eq(schema.serviceRequests.id, requestId), eq(schema.serviceRequests.restaurantId, restaurantId)),
      )
      .for('update');
    if (!req) throw notFound('Request');
    if (req.status === 'RESOLVED') throw conflict('REQUEST_RESOLVED', 'This request is already resolved.');
    if (req.status === to) return req;
    const now = new Date();
    const [updated] = await tx
      .update(schema.serviceRequests)
      .set(
        to === 'ACKNOWLEDGED'
          ? { status: to, acknowledgedAt: now, acknowledgedBy: userId }
          : {
              status: to,
              resolvedAt: now,
              // Resolving straight from OPEN also counts as the acknowledgement.
              acknowledgedAt: req.acknowledgedAt ?? now,
              acknowledgedBy: req.acknowledgedBy ?? userId,
            },
      )
      .where(eq(schema.serviceRequests.id, req.id))
      .returning();
    await notify(tx, { type: 'request.updated', restaurantId, sessionId: req.sessionId, entityId: req.id });
    return updated!;
  });
}

/** Resolves any open requests of the given types for a session (e.g. bill requests once paid). */
/**
 * Resolves a session's open requests as a side effect of something else (payment settled, table cleared).
 * When a staff member's action settled them (`byUserId`), that action is also the response, so it counts
 * towards waiter response time; system-driven resolutions (an online payment webhook) leave it unset.
 */
export async function resolveOpenRequests(
  tx: DbOrTx,
  restaurantId: string,
  sessionId: string,
  types?: RequestType[],
  byUserId?: string,
) {
  const rows = await tx
    .select({
      id: schema.serviceRequests.id,
      type: schema.serviceRequests.type,
      acknowledgedAt: schema.serviceRequests.acknowledgedAt,
      acknowledgedBy: schema.serviceRequests.acknowledgedBy,
    })
    .from(schema.serviceRequests)
    .where(
      and(eq(schema.serviceRequests.sessionId, sessionId), ne(schema.serviceRequests.status, 'RESOLVED')),
    );
  const now = new Date();
  for (const r of rows) {
    if (types && !types.includes(r.type)) continue;
    await tx
      .update(schema.serviceRequests)
      .set({
        status: 'RESOLVED',
        resolvedAt: now,
        ...(byUserId && !r.acknowledgedAt
          ? { acknowledgedAt: now, acknowledgedBy: r.acknowledgedBy ?? byUserId }
          : {}),
      })
      .where(eq(schema.serviceRequests.id, r.id));
    await notify(tx, { type: 'request.updated', restaurantId, sessionId, entityId: r.id });
  }
}

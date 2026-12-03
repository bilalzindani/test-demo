import { and, desc, eq, gte, inArray, lte, ne, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  ACTIVE_ORDER_STATUSES,
  availabilitySchema,
  closeSessionSchema,
  confirmPaymentSchema,
  orderItemPatchSchema,
  orderTransitionSchema,
  ordersQuerySchema,
  requestTransitionSchema,
  staffPaymentSchema,
} from '@tableflow/shared';
import { schema } from '../db/client';
import { requireStaff, staffOf } from '../lib/auth';
import { notFound } from '../lib/errors';
import { notify, openEventStream } from '../lib/events';
import { idParams, parse } from '../lib/validate';
import { audit } from '../services/audit';
import { closeSession, confirmPendingPayment, recordStaffPayment } from '../services/billing';
import { loadOrder, loadOrders } from '../services/orders';
import { transitionOrder } from '../services/orders';
import { transitionServiceRequest } from '../services/requests';
import { toPayment, toRequest, toSession } from '../services/serializers';
import { loadFloor, loadSessionDetail } from '../services/views';

const localDayStart = (tz: string, date?: string) =>
  date
    ? sql`((${date})::date)::timestamp at time zone ${tz}`
    : sql`date_trunc('day', now() at time zone ${tz}) at time zone ${tz}`;

export async function staffRoutes(app: FastifyInstance) {
  const { ctx } = app;

  app.get('/staff/stream', { preHandler: requireStaff() }, async (req, reply) => {
    const { restaurant } = staffOf(req);
    openEventStream(req, reply, ctx.hub, { kind: 'staff', restaurantId: restaurant.id });
  });

  // ── Orders (KDS + floor) ─────────────────────────────────────────────────────
  app.get('/staff/orders', { preHandler: requireStaff() }, async (req) => {
    const { restaurant } = staffOf(req);
    const q = parse(ordersQuerySchema, req.query);
    const tz = restaurant.timezone;
    const filters: SQL[] = [eq(schema.orders.restaurantId, restaurant.id)];
    if (q.scope === 'active') filters.push(inArray(schema.orders.status, [...ACTIVE_ORDER_STATUSES]));
    if (q.scope === 'today') filters.push(gte(schema.orders.placedAt, localDayStart(tz)));
    if (q.scope === 'range') {
      if (q.from) filters.push(gte(schema.orders.placedAt, localDayStart(tz, q.from)));
      if (q.to)
        filters.push(sql`${schema.orders.placedAt} < ((${q.to})::date + 1)::timestamp at time zone ${tz}`);
    }
    if (q.status) filters.push(eq(schema.orders.status, q.status));
    const orders = await loadOrders(ctx.db, and(...filters), {
      limit: q.limit,
      order: q.scope === 'active' ? 'asc' : 'desc',
    });
    return { orders };
  });

  app.post('/staff/orders/:id/transition', { preHandler: requireStaff() }, async (req) => {
    const { id } = parse(idParams, req.params);
    const body = parse(orderTransitionSchema, req.body);
    const { user, restaurant } = staffOf(req);
    const order = await transitionOrder(ctx, {
      restaurant,
      orderId: id,
      to: body.to,
      actor: { kind: 'staff', role: user.role },
      userId: user.id,
      etaMinutes: body.etaMinutes,
      reason: body.reason,
    });
    return { order };
  });

  app.patch('/staff/order-items/:id', { preHandler: requireStaff('kds.operate') }, async (req) => {
    const { id } = parse(idParams, req.params);
    const body = parse(orderItemPatchSchema, req.body);
    const { restaurant } = staffOf(req);
    const orderId = await ctx.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ item: schema.orderItems, order: schema.orders })
        .from(schema.orderItems)
        .innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
        .where(and(eq(schema.orderItems.id, id), eq(schema.orders.restaurantId, restaurant.id)));
      if (!row) throw notFound('Order item');
      await tx.update(schema.orderItems).set({ prepared: body.prepared }).where(eq(schema.orderItems.id, id));
      await notify(tx, {
        type: 'order.updated',
        restaurantId: restaurant.id,
        sessionId: row.order.sessionId,
        entityId: row.order.id,
      });
      return row.order.id;
    });
    return { order: await loadOrder(ctx.db, restaurant.id, orderId) };
  });

  app.post(
    '/staff/menu/items/:id/availability',
    { preHandler: requireStaff('menu.availability') },
    async (req) => {
      const { id } = parse(idParams, req.params);
      const { isAvailable } = parse(availabilitySchema, req.body);
      const { restaurant, user } = staffOf(req);
      await ctx.db.transaction(async (tx) => {
        const [item] = await tx
          .update(schema.menuItems)
          .set({ isAvailable, updatedAt: new Date() })
          .where(and(eq(schema.menuItems.id, id), eq(schema.menuItems.restaurantId, restaurant.id)))
          .returning({ id: schema.menuItems.id, name: schema.menuItems.name });
        if (!item) throw notFound('Menu item');
        await audit(tx, {
          restaurantId: restaurant.id,
          userId: user.id,
          action: isAvailable ? 'menu_item.back_in_stock' : 'menu_item.sold_out',
          entityType: 'menu_item',
          entityId: id,
          data: { name: item.name },
        });
        await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id, entityId: id });
      });
      return { ok: true, isAvailable };
    },
  );

  // ── Service requests ─────────────────────────────────────────────────────────
  app.get('/staff/requests', { preHandler: requireStaff() }, async (req) => {
    const { restaurant } = staffOf(req);
    const rows = await ctx.db
      .select({ request: schema.serviceRequests, label: schema.diningTables.label })
      .from(schema.serviceRequests)
      .innerJoin(schema.diningTables, eq(schema.diningTables.id, schema.serviceRequests.tableId))
      .where(
        and(
          eq(schema.serviceRequests.restaurantId, restaurant.id),
          ne(schema.serviceRequests.status, 'RESOLVED'),
        ),
      )
      .orderBy(schema.serviceRequests.createdAt);
    return { requests: rows.map((r) => toRequest(r.request, r.label)) };
  });

  app.post('/staff/requests/:id/transition', { preHandler: requireStaff('requests.handle') }, async (req) => {
    const { id } = parse(idParams, req.params);
    const { to } = parse(requestTransitionSchema, req.body);
    const { restaurant, user } = staffOf(req);
    const updated = await transitionServiceRequest(ctx.db, restaurant.id, id, to, user.id);
    const [table] = await ctx.db
      .select({ label: schema.diningTables.label })
      .from(schema.diningTables)
      .where(eq(schema.diningTables.id, updated.tableId));
    return { request: toRequest(updated, table?.label ?? '') };
  });

  // ── Floor, bills, payments ───────────────────────────────────────────────────
  app.get('/staff/floor', { preHandler: requireStaff() }, async (req) => {
    const { restaurant } = staffOf(req);
    return { tables: await loadFloor(ctx, restaurant) };
  });

  app.get('/staff/sessions/:id', { preHandler: requireStaff() }, async (req) => {
    const { id } = parse(idParams, req.params);
    return loadSessionDetail(ctx, staffOf(req).restaurant, id);
  });

  app.post(
    '/staff/sessions/:id/payments',
    { preHandler: requireStaff('payments.handle') },
    async (req, reply) => {
      const { id } = parse(idParams, req.params);
      const body = parse(staffPaymentSchema, req.body);
      const payment = await recordStaffPayment(ctx, staffOf(req), id, body);
      reply.code(201);
      return { payment: toPayment(payment) };
    },
  );

  app.post('/staff/payments/:id/confirm', { preHandler: requireStaff('payments.handle') }, async (req) => {
    const { id } = parse(idParams, req.params);
    const body = parse(confirmPaymentSchema, req.body ?? {});
    return { payment: toPayment(await confirmPendingPayment(ctx, staffOf(req), id, body)) };
  });

  app.post('/staff/sessions/:id/close', { preHandler: requireStaff('payments.handle') }, async (req) => {
    const { id } = parse(idParams, req.params);
    const { force } = parse(closeSessionSchema, req.body ?? {});
    return { session: toSession(await closeSession(ctx, staffOf(req), id, force)) };
  });

  // Recently closed sessions, for the floor's history drawer.
  app.get('/staff/sessions', { preHandler: requireStaff() }, async (req) => {
    const { restaurant } = staffOf(req);
    const rows = await ctx.db
      .select({ session: schema.diningSessions, label: schema.diningTables.label })
      .from(schema.diningSessions)
      .innerJoin(schema.diningTables, eq(schema.diningTables.id, schema.diningSessions.tableId))
      .where(
        and(
          eq(schema.diningSessions.restaurantId, restaurant.id),
          lte(schema.diningSessions.openedAt, new Date()),
        ),
      )
      .orderBy(desc(schema.diningSessions.openedAt))
      .limit(50);
    return { sessions: rows.map((r) => ({ ...toSession(r.session), tableLabel: r.label })) };
  });
}

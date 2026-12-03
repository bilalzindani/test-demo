import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import {
  canTransition,
  computeLinePrice,
  isLegalTransition,
  suggestEta,
  timestampFor,
  validateModifierSelection,
  type Actor,
  type OrderDto,
  type OrderStatus,
  type placeOrderSchema,
} from '@tableflow/shared';
import type { z } from 'zod';
import type { AppContext, GuestPrincipal, RestaurantRow } from '../context';
import type { DbOrTx } from '../db/client';
import { schema } from '../db/client';
import { badRequest, conflict, forbidden, isUniqueViolation, notFound } from '../lib/errors';
import { notify } from '../lib/events';
import { audit } from './audit';
import { categoryOpenNow, loadModifierGroups } from './menu';
import { lockSession, syncSessionStatus } from './sessions';
import { toOrder } from './serializers';

/** Loads orders with their items and table labels, preserving the given ordering. */
export async function loadOrders(
  db: DbOrTx,
  where: SQL | undefined,
  opts: { limit?: number; viewerDeviceId?: string; order?: 'asc' | 'desc' } = {},
): Promise<OrderDto[]> {
  const rows = await db
    .select({ order: schema.orders, tableLabel: schema.diningTables.label })
    .from(schema.orders)
    .innerJoin(schema.diningTables, eq(schema.diningTables.id, schema.orders.tableId))
    .where(where)
    .orderBy(opts.order === 'desc' ? desc(schema.orders.placedAt) : asc(schema.orders.placedAt))
    .limit(opts.limit ?? 500);
  if (rows.length === 0) return [];
  const items = await db
    .select()
    .from(schema.orderItems)
    .where(
      inArray(
        schema.orderItems.orderId,
        rows.map((r) => r.order.id),
      ),
    )
    .orderBy(asc(schema.orderItems.station), asc(schema.orderItems.name));
  const byOrder = new Map<string, typeof items>();
  for (const it of items) {
    const list = byOrder.get(it.orderId) ?? [];
    list.push(it);
    byOrder.set(it.orderId, list);
  }
  return rows.map((r) => toOrder(r.order, byOrder.get(r.order.id) ?? [], r.tableLabel, opts.viewerDeviceId));
}

export async function loadOrder(db: DbOrTx, restaurantId: string, orderId: string, viewerDeviceId?: string) {
  const [order] = await loadOrders(
    db,
    and(eq(schema.orders.id, orderId), eq(schema.orders.restaurantId, restaurantId)),
    {
      limit: 1,
      ...(viewerDeviceId ? { viewerDeviceId } : {}),
    },
  );
  if (!order) throw notFound('Order');
  return order;
}

export async function ordersPreparing(db: DbOrTx, restaurantId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.restaurantId, restaurantId),
        inArray(schema.orders.status, ['PLACED', 'PREPARING']),
      ),
    );
  return row?.n ?? 0;
}

type PlaceOrderInput = z.output<typeof placeOrderSchema>;

/**
 * Prices and stores a guest order. The client only sends ids and quantities;
 * every price, modifier and availability check happens here (constitution II).
 */
export async function placeOrder(
  ctx: AppContext,
  guest: GuestPrincipal,
  input: PlaceOrderInput,
): Promise<{ order: OrderDto; replayed: boolean }> {
  const { restaurant, session, deviceId } = guest;

  const replay = async () => {
    const [existing] = await ctx.db
      .select({ id: schema.orders.id })
      .from(schema.orders)
      .where(
        and(eq(schema.orders.sessionId, session.id), eq(schema.orders.idempotencyKey, input.idempotencyKey)),
      );
    return existing ? loadOrder(ctx.db, restaurant.id, existing.id, deviceId) : null;
  };
  const previous = await replay();
  if (previous) return { order: previous, replayed: true };

  if (!restaurant.orderingEnabled) {
    throw conflict('ORDERING_PAUSED', 'The kitchen is not taking orders right now. Please ask a waiter.');
  }

  const itemIds = [...new Set(input.items.map((l) => l.menuItemId))];
  const menuRows = await ctx.db
    .select({ item: schema.menuItems, category: schema.menuCategories })
    .from(schema.menuItems)
    .innerJoin(schema.menuCategories, eq(schema.menuCategories.id, schema.menuItems.categoryId))
    .where(and(eq(schema.menuItems.restaurantId, restaurant.id), inArray(schema.menuItems.id, itemIds)));
  const menu = new Map(menuRows.map((r) => [r.item.id, r]));
  const groups = await loadModifierGroups(ctx.db, itemIds);
  const now = new Date();

  const lines = input.items.map((line) => {
    const row = menu.get(line.menuItemId);
    if (!row || !row.item.isActive || !row.category.isActive) {
      throw badRequest('ITEM_NOT_FOUND', 'One of the items is no longer on the menu. Please refresh.');
    }
    if (!row.item.isAvailable) {
      throw conflict('ITEM_UNAVAILABLE', `Sorry, "${row.item.name}" just sold out.`, {
        menuItemId: row.item.id,
      });
    }
    if (!categoryOpenNow(row.category, restaurant.timezone, now)) {
      throw conflict('ITEM_UNAVAILABLE', `"${row.item.name}" is not served at this time.`, {
        menuItemId: row.item.id,
      });
    }
    const selection = validateModifierSelection(groups.get(row.item.id) ?? [], line.optionIds);
    if (!selection.ok) throw badRequest(selection.code, `${row.item.name}: ${selection.message}`);
    const { unitPrice, lineTotal } = computeLinePrice({
      basePrice: row.item.price,
      optionDeltas: selection.selected.map((s) => s.priceDelta),
      quantity: line.quantity,
    });
    return {
      menuItemId: row.item.id,
      name: row.item.name,
      station: row.category.station,
      prepMinutes: row.item.prepMinutes,
      unitPrice,
      quantity: line.quantity,
      modifiers: selection.selected,
      note: line.note || null,
      lineTotal,
    };
  });
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);

  try {
    const orderId = await ctx.db.transaction(async (tx) => {
      const live = await lockSession(tx, restaurant.id, session.id);
      if (live.status === 'CLOSED')
        throw conflict('SESSION_CLOSED', 'This table has been cleared. Scan again to order.');

      const [seq] = await tx
        .update(schema.restaurants)
        .set({ orderSeq: sql`${schema.restaurants.orderSeq} + 1` })
        .where(eq(schema.restaurants.id, restaurant.id))
        .returning({ value: schema.restaurants.orderSeq });

      const [order] = await tx
        .insert(schema.orders)
        .values({
          restaurantId: restaurant.id,
          sessionId: session.id,
          tableId: session.tableId,
          number: seq!.value,
          deviceId,
          guestName: input.guestName || null,
          note: input.note || null,
          subtotal,
          idempotencyKey: input.idempotencyKey,
        })
        .returning({ id: schema.orders.id });

      await tx
        .insert(schema.orderItems)
        .values(lines.map(({ prepMinutes: _p, ...l }) => ({ ...l, orderId: order!.id })));
      await syncSessionStatus(tx, live, restaurant);
      await notify(tx, {
        type: 'order.created',
        restaurantId: restaurant.id,
        sessionId: session.id,
        entityId: order!.id,
      });
      return order!.id;
    });
    return { order: await loadOrder(ctx.db, restaurant.id, orderId, deviceId), replayed: false };
  } catch (err) {
    // Two identical submissions raced; the loser returns the winner's order.
    if (isUniqueViolation(err, 'orders_idempotency_unique')) {
      const winner = await replay();
      if (winner) return { order: winner, replayed: true };
    }
    throw err;
  }
}

export interface TransitionInput {
  restaurant: RestaurantRow;
  orderId: string;
  to: OrderStatus;
  actor: Actor;
  actorDeviceId?: string;
  /** Set for guest actors: the order must belong to this session. */
  guestSessionId?: string;
  userId?: string | null;
  etaMinutes?: number | undefined;
  reason?: string | undefined;
}

/**
 * Moves an order along the state machine. The UPDATE is a compare-and-set on the current status,
 * so two kitchen screens tapping at once cannot both win.
 */
export async function transitionOrder(ctx: AppContext, input: TransitionInput): Promise<OrderDto> {
  const { restaurant, orderId, to } = input;
  await ctx.db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(schema.orders)
      .where(and(eq(schema.orders.id, orderId), eq(schema.orders.restaurantId, restaurant.id)));
    if (!order) throw notFound('Order');

    const actor: Actor =
      input.actor.kind === 'guest'
        ? { kind: 'guest', ownsOrder: order.deviceId === input.actorDeviceId }
        : input.actor;
    // Guests are scoped to their own table session.
    if (input.guestSessionId && order.sessionId !== input.guestSessionId) throw notFound('Order');
    if (!isLegalTransition(order.status, to)) {
      throw conflict(
        'INVALID_TRANSITION',
        `An order that is ${order.status.toLowerCase()} cannot become ${to.toLowerCase()}.`,
      );
    }
    if (!canTransition(order.status, to, actor)) {
      throw actor.kind === 'guest'
        ? conflict('CANNOT_CANCEL', 'Only the person who placed this order can cancel it.')
        : forbidden();
    }

    const stamp = timestampFor(to);
    const patch: Partial<typeof schema.orders.$inferInsert> = { status: to, updatedAt: new Date() };
    if (stamp) patch[stamp] = new Date();
    if (to === 'PREPARING') {
      const items = await tx
        .select({ itemId: schema.orderItems.menuItemId })
        .from(schema.orderItems)
        .where(eq(schema.orderItems.orderId, order.id));
      const prep = items.length
        ? await tx
            .select({ prep: schema.menuItems.prepMinutes })
            .from(schema.menuItems)
            .where(
              inArray(
                schema.menuItems.id,
                items.map((i) => i.itemId).filter((x): x is string => Boolean(x)),
              ),
            )
        : [];
      // The order being accepted is itself still PLACED, so it is not part of the load ahead of it.
      const ahead = Math.max(0, (await ordersPreparing(tx, restaurant.id)) - 1);
      patch.etaMinutes =
        input.etaMinutes ??
        suggestEta(
          prep.map((p) => p.prep),
          ahead,
        );
    }
    if (to === 'REJECTED' || to === 'CANCELLED') {
      patch.closedReason = input.reason || (actor.kind === 'guest' ? 'Cancelled by guest' : null);
    }

    const updated = await tx
      .update(schema.orders)
      .set(patch)
      .where(and(eq(schema.orders.id, order.id), eq(schema.orders.status, order.status)))
      .returning({ id: schema.orders.id });
    if (updated.length === 0)
      throw conflict('ORDER_CHANGED', 'Someone else just updated this order. Refreshing…');

    if ((to === 'REJECTED' || to === 'CANCELLED') && actor.kind === 'staff') {
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: input.userId ?? null,
        action: `order.${to.toLowerCase()}`,
        entityType: 'order',
        entityId: order.id,
        data: {
          number: order.number,
          from: order.status,
          reason: patch.closedReason ?? null,
          subtotal: order.subtotal,
        },
      });
    }
    if (to === 'REJECTED' || to === 'CANCELLED') {
      const session = await lockSession(tx, restaurant.id, order.sessionId);
      await syncSessionStatus(tx, session, restaurant);
    }
    await notify(tx, {
      type: 'order.updated',
      restaurantId: restaurant.id,
      sessionId: order.sessionId,
      entityId: order.id,
    });
  });
  return loadOrder(ctx.db, restaurant.id, orderId, input.actorDeviceId);
}

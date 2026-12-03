import { and, eq, inArray } from 'drizzle-orm';
import { PAYMENT_METHOD_LABELS, can, formatMoney, type PaymentMethod } from '@tableflow/shared';
import type { AppContext, GuestPrincipal, RestaurantRow, StaffPrincipal } from '../context';
import { schema } from '../db/client';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { notify } from '../lib/events';
import { audit } from './audit';
import { openServiceRequest, resolveOpenRequests } from './requests';
import { computeSessionBill, lockSession, syncSessionStatus } from './sessions';

type PaymentRow = typeof schema.payments.$inferSelect;

async function afterPaymentChange(
  tx: Parameters<Parameters<AppContext['db']['transaction']>[0]>[0],
  restaurant: RestaurantRow,
  sessionId: string,
  paymentId: string,
  staffUserId?: string,
) {
  const session = await lockSession(tx, restaurant.id, sessionId);
  const status = await syncSessionStatus(tx, session, restaurant);
  if (status === 'PAID') {
    await resolveOpenRequests(tx, restaurant.id, sessionId, ['REQUEST_BILL'], staffUserId);
    // Two guests may both have offered to pay in cash or at the counter. Once the bill is settled
    // the leftover offers are moot: void them so staff are not asked to confirm money nobody owes.
    // Pending ONLINE payments are left alone: the provider may still capture them, and its webhook is the truth.
    await tx
      .update(schema.payments)
      .set({ status: 'CANCELLED' })
      .where(
        and(
          eq(schema.payments.sessionId, sessionId),
          eq(schema.payments.status, 'PENDING'),
          inArray(schema.payments.method, ['CASH', 'CARD_AT_COUNTER']),
        ),
      );
  }
  await notify(tx, { type: 'payment.updated', restaurantId: restaurant.id, sessionId, entityId: paymentId });
}

/**
 * A guest's "I'll pay" action.
 * ONLINE → a provider checkout; the payment only counts once the signed webhook arrives.
 * CASH / CARD_AT_COUNTER → a pending intent plus a bill request that floor staff confirm.
 */
export async function createGuestPayment(
  ctx: AppContext,
  guest: GuestPrincipal,
  input: { method: PaymentMethod; amount?: number | undefined; tip: number },
): Promise<{ payment: PaymentRow; checkoutUrl: string | null }> {
  const { restaurant, session, deviceId } = guest;
  const bill = await computeSessionBill(ctx.db, session.id, restaurant);
  if (bill.balance <= 0) throw conflict('NOTHING_TO_PAY', 'This bill is already settled.');
  const amount = input.amount ?? bill.balance;
  if (amount > bill.balance) {
    throw badRequest(
      'AMOUNT_EXCEEDS_BALANCE',
      `You can pay at most ${formatMoney(bill.balance, restaurant.currency)}.`,
    );
  }

  if (input.method === 'ONLINE') {
    const provider = ctx.payments;
    if (!provider)
      throw conflict(
        'ONLINE_PAYMENTS_DISABLED',
        'Online payment is not available here. Please pay cash or at the counter.',
      );
    const [payment] = await ctx.db
      .insert(schema.payments)
      .values({
        restaurantId: restaurant.id,
        sessionId: session.id,
        method: 'ONLINE',
        amount,
        tip: input.tip,
        provider: provider.name,
        deviceId,
      })
      .returning();
    try {
      const table = await ctx.db
        .select({ label: schema.diningTables.label })
        .from(schema.diningTables)
        .where(eq(schema.diningTables.id, session.tableId));
      const origin = ctx.config.APP_ORIGIN;
      const checkout = await provider.createCheckout({
        paymentId: payment!.id,
        currency: restaurant.currency,
        amount,
        tip: input.tip,
        description: `${restaurant.name} · Table ${table[0]?.label ?? ''}`.trim(),
        successUrl: `${origin}/pay/return?payment=${payment!.id}`,
        cancelUrl: `${origin}/pay/return?payment=${payment!.id}&cancelled=1`,
      });
      const [updated] = await ctx.db
        .update(schema.payments)
        .set({ providerRef: checkout.providerRef })
        .where(eq(schema.payments.id, payment!.id))
        .returning();
      return { payment: updated!, checkoutUrl: checkout.url };
    } catch (err) {
      await ctx.db
        .update(schema.payments)
        .set({ status: 'FAILED' })
        .where(eq(schema.payments.id, payment!.id));
      throw new AppError(
        502,
        'PAYMENT_PROVIDER_ERROR',
        'We could not start the online payment. Please try again or pay at the counter.',
        {
          cause: (err as Error).message,
        },
      );
    }
  }

  const payment = await ctx.db.transaction(async (tx) => {
    // A device changing its mind (cash → counter) replaces its earlier pending intent.
    await tx
      .update(schema.payments)
      .set({ status: 'CANCELLED' })
      .where(
        and(
          eq(schema.payments.sessionId, session.id),
          eq(schema.payments.deviceId, deviceId),
          eq(schema.payments.status, 'PENDING'),
          inArray(schema.payments.method, ['CASH', 'CARD_AT_COUNTER']),
        ),
      );
    const [created] = await tx
      .insert(schema.payments)
      .values({
        restaurantId: restaurant.id,
        sessionId: session.id,
        method: input.method,
        amount,
        tip: input.tip,
        provider: 'manual',
        deviceId,
      })
      .returning();
    await notify(tx, {
      type: 'payment.updated',
      restaurantId: restaurant.id,
      sessionId: session.id,
      entityId: created!.id,
    });
    return created!;
  });
  const label = PAYMENT_METHOD_LABELS[input.method].toLowerCase();
  await openServiceRequest(
    ctx.db,
    restaurant,
    session,
    'REQUEST_BILL',
    `Paying ${formatMoney(amount + input.tip, restaurant.currency)} by ${label}`,
  );
  return { payment, checkoutUrl: null };
}

/** Staff take cash or card directly at the table or counter. */
export async function recordStaffPayment(
  ctx: AppContext,
  staff: StaffPrincipal,
  sessionId: string,
  input: { method: 'CASH' | 'CARD_AT_COUNTER'; amount: number; tip: number },
): Promise<PaymentRow> {
  const { restaurant, user } = staff;
  return ctx.db.transaction(async (tx) => {
    const session = await lockSession(tx, restaurant.id, sessionId);
    if (session.status === 'CLOSED') throw conflict('SESSION_CLOSED', 'This table is already closed.');
    const bill = await computeSessionBill(tx, session.id, restaurant);
    if (input.amount > bill.balance) {
      throw badRequest(
        'AMOUNT_EXCEEDS_BALANCE',
        `Balance due is ${formatMoney(bill.balance, restaurant.currency)}. Record change separately.`,
      );
    }
    // A staff-recorded payment supersedes any pending guest intent of the same kind.
    await tx
      .update(schema.payments)
      .set({ status: 'CANCELLED' })
      .where(
        and(
          eq(schema.payments.sessionId, session.id),
          eq(schema.payments.status, 'PENDING'),
          inArray(schema.payments.method, ['CASH', 'CARD_AT_COUNTER']),
        ),
      );
    const now = new Date();
    const [payment] = await tx
      .insert(schema.payments)
      .values({
        restaurantId: restaurant.id,
        sessionId: session.id,
        method: input.method,
        status: 'SUCCEEDED',
        amount: input.amount,
        tip: input.tip,
        provider: 'manual',
        confirmedAt: now,
        confirmedBy: user.id,
      })
      .returning();
    await audit(tx, {
      restaurantId: restaurant.id,
      userId: user.id,
      action: 'payment.recorded',
      entityType: 'payment',
      entityId: payment!.id,
      data: { method: input.method, amount: input.amount, tip: input.tip, sessionId },
    });
    await afterPaymentChange(tx, restaurant, session.id, payment!.id, user.id);
    return payment!;
  });
}

/** Staff confirm a guest's pending cash or counter payment, optionally with the actual amounts. */
export async function confirmPendingPayment(
  ctx: AppContext,
  staff: StaffPrincipal,
  paymentId: string,
  input: { amount?: number | undefined; tip?: number | undefined },
): Promise<PaymentRow> {
  const { restaurant, user } = staff;
  return ctx.db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.id, paymentId), eq(schema.payments.restaurantId, restaurant.id)))
      .for('update');
    if (!payment) throw notFound('Payment');
    if (payment.method === 'ONLINE')
      throw forbidden('Online payments are confirmed by the payment provider, not by staff.');
    if (payment.status !== 'PENDING')
      throw conflict('PAYMENT_NOT_PENDING', 'This payment is no longer pending.');
    const session = await lockSession(tx, restaurant.id, payment.sessionId);
    const bill = await computeSessionBill(tx, session.id, restaurant);
    const amount = Math.min(input.amount ?? payment.amount, bill.balance);
    if (amount <= 0) throw conflict('NOTHING_TO_PAY', 'This bill is already settled.');
    const [updated] = await tx
      .update(schema.payments)
      .set({
        status: 'SUCCEEDED',
        amount,
        tip: input.tip ?? payment.tip,
        confirmedAt: new Date(),
        confirmedBy: user.id,
      })
      .where(eq(schema.payments.id, payment.id))
      .returning();
    await audit(tx, {
      restaurantId: restaurant.id,
      userId: user.id,
      action: 'payment.confirmed',
      entityType: 'payment',
      entityId: payment.id,
      data: { method: payment.method, amount, tip: updated!.tip, sessionId: session.id },
    });
    await afterPaymentChange(tx, restaurant, session.id, payment.id, user.id);
    return updated!;
  });
}

/**
 * Applies a verified provider webhook. Idempotent: providers retry, so replays are no-ops.
 * Money the provider took is always recorded, even if the bill was settled meanwhile.
 */
export async function applyProviderOutcome(
  ctx: AppContext,
  outcome: {
    kind: 'succeeded' | 'failed';
    paymentId: string;
    providerRef: string;
    amountTotal?: number | null;
  },
): Promise<'applied' | 'duplicate' | 'unknown'> {
  return ctx.db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.id, outcome.paymentId))
      .for('update');
    if (!payment || payment.method !== 'ONLINE') return 'unknown';
    if (payment.providerRef && payment.providerRef !== outcome.providerRef) return 'unknown';
    if (payment.status === 'SUCCEEDED') return 'duplicate';
    if (outcome.kind === 'failed') {
      if (payment.status !== 'PENDING') return 'duplicate';
      await tx.update(schema.payments).set({ status: 'FAILED' }).where(eq(schema.payments.id, payment.id));
      await notify(tx, {
        type: 'payment.updated',
        restaurantId: payment.restaurantId,
        sessionId: payment.sessionId,
        entityId: payment.id,
      });
      return 'applied';
    }
    await tx
      .update(schema.payments)
      .set({ status: 'SUCCEEDED', confirmedAt: new Date(), providerRef: outcome.providerRef })
      .where(eq(schema.payments.id, payment.id));
    const [restaurant] = await tx
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, payment.restaurantId));
    await audit(tx, {
      restaurantId: payment.restaurantId,
      userId: null,
      action: 'payment.online_succeeded',
      entityType: 'payment',
      entityId: payment.id,
      data: {
        amount: payment.amount,
        tip: payment.tip,
        providerRef: outcome.providerRef,
        amountTotal: outcome.amountTotal ?? null,
      },
    });
    await afterPaymentChange(tx, restaurant!, payment.sessionId, payment.id);
    return 'applied';
  });
}

/** Clears a table. Requires a settled bill and no food in flight, unless a manager forces it. */
export async function closeSession(
  ctx: AppContext,
  staff: StaffPrincipal,
  sessionId: string,
  force: boolean,
) {
  const { restaurant, user } = staff;
  if (force && !can(user.role, 'orders.cancel')) throw forbidden('Only a manager can force-close a table.');
  return ctx.db.transaction(async (tx) => {
    const session = await lockSession(tx, restaurant.id, sessionId);
    if (session.status === 'CLOSED') return session;
    const bill = await computeSessionBill(tx, session.id, restaurant);
    const active = await tx
      .select({ id: schema.orders.id })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.sessionId, session.id),
          inArray(schema.orders.status, ['PLACED', 'PREPARING', 'READY']),
        ),
      );
    if (!force && bill.balance > 0) {
      throw conflict(
        'BALANCE_DUE',
        `There is still ${formatMoney(bill.balance, restaurant.currency)} to pay on this table.`,
        { balance: bill.balance },
      );
    }
    if (!force && active.length > 0) {
      throw conflict('ORDERS_IN_PROGRESS', 'Some orders on this table are still in progress.');
    }
    const now = new Date();
    const [closed] = await tx
      .update(schema.diningSessions)
      .set({ status: 'CLOSED', closedAt: now, closedBy: user.id })
      .where(eq(schema.diningSessions.id, session.id))
      .returning();
    await tx
      .update(schema.payments)
      .set({ status: 'CANCELLED' })
      .where(and(eq(schema.payments.sessionId, session.id), eq(schema.payments.status, 'PENDING')));
    await resolveOpenRequests(tx, restaurant.id, session.id);
    if (force) {
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'session.force_closed',
        entityType: 'dining_session',
        entityId: session.id,
        data: { balance: bill.balance, activeOrders: active.length },
      });
    }
    await notify(tx, {
      type: 'session.updated',
      restaurantId: restaurant.id,
      sessionId: session.id,
      entityId: session.tableId,
    });
    await notify(tx, {
      type: 'table.updated',
      restaurantId: restaurant.id,
      sessionId: session.id,
      entityId: session.tableId,
    });
    return closed!;
  });
}

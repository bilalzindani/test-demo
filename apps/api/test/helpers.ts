import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import Stripe from 'stripe';
import type { JoinResponse, MenuItemDto, Role } from '@tableflow/shared';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import type { AppContext } from '../src/context';
import { createDb, schema, type DbHandle } from '../src/db/client';
import type { OutboxPayload } from '../src/db/schema';
import { DEMO_STAFF, seedDemo } from '../src/db/seed';
import { base62Token, hashPassword } from '../src/lib/crypto';
import { EventHub } from '../src/lib/events';
import type { Notifier } from '../src/services/notifications';
import { StripePaymentProvider, type CheckoutRequest } from '../src/services/payment-provider';

export const PASSWORD = 'test-password-123';
export const STRIPE_WEBHOOK_SECRET = 'whsec_test_secret_for_signature_checks';

export class RecordingNotifier implements Notifier {
  readonly name = 'recording';
  sent: { recipient: string; payload: OutboxPayload }[] = [];
  failNext = 0;
  async send(recipient: string, payload: OutboxPayload) {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error('simulated outage');
    }
    this.sent.push({ recipient, payload });
  }
}

/** Real Stripe signature verification; checkout creation is faked so tests never hit the network. */
export class TestStripeProvider extends StripePaymentProvider {
  checkouts: CheckoutRequest[] = [];
  constructor() {
    super('sk_test_dummy', STRIPE_WEBHOOK_SECRET);
  }
  override async createCheckout(req: CheckoutRequest) {
    this.checkouts.push(req);
    return {
      providerRef: `cs_test_${req.paymentId.slice(0, 8)}`,
      url: `https://checkout.stripe.test/${req.paymentId}`,
    };
  }
}

export function signStripePayload(payload: string): string {
  return Stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_WEBHOOK_SECRET });
}

export interface TestEnv {
  app: FastifyInstance;
  ctx: AppContext;
  handle: DbHandle;
  notifier: RecordingNotifier;
  stripe: TestStripeProvider;
  restaurantId: string;
  close: () => Promise<void>;
}

const TABLES = [
  'audit_logs',
  'outbox_messages',
  'report_runs',
  'reviews',
  'payments',
  'service_requests',
  'order_items',
  'orders',
  'dining_sessions',
  'modifier_options',
  'modifier_groups',
  'menu_items',
  'menu_categories',
  'dining_tables',
  'auth_sessions',
  'users',
  'restaurants',
];

export async function resetDb(handle: DbHandle) {
  await handle.db.execute(sql.raw(`truncate ${TABLES.join(', ')} restart identity cascade`));
}

export async function createTestEnv(
  opts: { rateLimit?: boolean; withStripe?: boolean } = {},
): Promise<TestEnv> {
  const config = loadConfig();
  const handle = createDb(config.DATABASE_URL, 5);
  const notifier = new RecordingNotifier();
  const stripe = new TestStripeProvider();
  const ctx: AppContext = {
    config,
    db: handle.db,
    pool: handle.pool,
    hub: new EventHub(),
    payments: opts.withStripe === false ? null : stripe,
    notifier,
  };
  const app = await buildApp(ctx, { logger: false, rateLimit: opts.rateLimit ?? false });
  await app.ready();
  await resetDb(handle);
  process.env.SEED_PASSWORD = PASSWORD;
  const restaurantId = await seedDemo(handle.db, { info: () => undefined }, PASSWORD);
  // Tests must not depend on the wall clock: open the time-windowed breakfast category all day.
  await handle.db
    .update(schema.menuCategories)
    .set({ availableFrom: null, availableTo: null })
    .where(eq(schema.menuCategories.name, 'Breakfast'));
  return {
    app,
    ctx,
    handle,
    notifier,
    stripe,
    restaurantId,
    close: async () => {
      await app.close();
      await handle.pool.end();
    },
  };
}

export const json = <T = any>(res: LightMyRequestResponse): T => res.json() as T; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function tableToken(env: TestEnv, label: string, restaurantId = env.restaurantId) {
  const [t] = await env.ctx.db
    .select()
    .from(schema.diningTables)
    .where(and(eq(schema.diningTables.restaurantId, restaurantId), eq(schema.diningTables.label, label)));
  if (!t) throw new Error(`No table ${label}`);
  return t.qrToken;
}

export interface Guest {
  token: string;
  join: JoinResponse;
  headers: { authorization: string };
}

export async function joinAs(env: TestEnv, label = 'T1', deviceId = 'device-one-0001'): Promise<Guest> {
  const res = await env.app.inject({
    method: 'POST',
    url: '/api/public/join',
    payload: { qrToken: await tableToken(env, label), deviceId },
  });
  if (res.statusCode !== 200) throw new Error(`join failed: ${res.body}`);
  const join = res.json() as JoinResponse;
  return { token: join.token, join, headers: { authorization: `Bearer ${join.token}` } };
}

export async function loginAs(env: TestEnv, role: Role): Promise<{ cookie: string }> {
  const email = DEMO_STAFF.find((s) => s.role === role)!.email;
  const res = await env.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password: PASSWORD },
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.body}`);
  const cookie = res.cookies.find((c) => c.name === 'tf_session')!;
  return { cookie: `tf_session=${cookie.value}` };
}

export async function menuItem(env: TestEnv, guest: Guest, name: string): Promise<MenuItemDto> {
  const res = await env.app.inject({ method: 'GET', url: '/api/guest/menu', headers: guest.headers });
  const item = (res.json() as { categories: { items: MenuItemDto[] }[] }).categories
    .flatMap((c) => c.items)
    .find((i) => i.name === name);
  if (!item) throw new Error(`No menu item ${name}`);
  return item;
}

let keyCounter = 0;
export const idemKey = () => `test-key-${Date.now()}-${keyCounter++}`;

/** Places a simple order of items without modifiers. Returns the order body. */
export async function order(env: TestEnv, guest: Guest, lines: [string, number][]) {
  const items = [];
  for (const [name, quantity] of lines) {
    const item = await menuItem(env, guest, name);
    items.push({ menuItemId: item.id, quantity, optionIds: [] });
  }
  const res = await env.app.inject({
    method: 'POST',
    url: '/api/guest/orders',
    headers: guest.headers,
    payload: { idempotencyKey: idemKey(), items },
  });
  if (res.statusCode !== 201) throw new Error(`order failed: ${res.body}`);
  return res.json().order as {
    id: string;
    number: number;
    subtotal: number;
    status: string;
    sessionId: string;
  };
}

export async function transition(
  env: TestEnv,
  staff: { cookie: string },
  orderId: string,
  to: string,
  extra: Record<string, unknown> = {},
) {
  return env.app.inject({
    method: 'POST',
    url: `/api/staff/orders/${orderId}/transition`,
    headers: staff,
    payload: { to, ...extra },
  });
}

/** A second, unrelated restaurant for tenant-isolation tests. */
export async function createOtherRestaurant(env: TestEnv) {
  const [r] = await env.ctx.db
    .insert(schema.restaurants)
    .values({ slug: 'other-place', name: 'Other Place', currency: 'PKR' })
    .returning();
  await env.ctx.db.insert(schema.users).values({
    restaurantId: r!.id,
    name: 'Other Owner',
    email: 'owner@other.test',
    role: 'OWNER',
    passwordHash: await hashPassword(PASSWORD),
  });
  await env.ctx.db
    .insert(schema.diningTables)
    .values({ restaurantId: r!.id, label: 'A1', qrToken: base62Token() });
  const res = await env.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: 'owner@other.test', password: PASSWORD },
  });
  const cookie = res.cookies.find((c) => c.name === 'tf_session')!;
  return { restaurant: r!, staff: { cookie: `tf_session=${cookie.value}` } };
}

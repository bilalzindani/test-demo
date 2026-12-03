import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '../src/db/client';
import { startListener } from '../src/lib/events';
import {
  OUTBOX_MAX_ATTEMPTS,
  processOutboxBatch,
  WhatsAppCloudNotifier,
} from '../src/services/notifications';
import { buildDailyReport, runDailyReportTick } from '../src/services/reports';
import {
  createTestEnv,
  joinAs,
  json,
  loginAs,
  order,
  signStripePayload,
  transition,
  type TestEnv,
} from './helpers';

const silent = {
  info() {},
  warn() {},
  error() {},
  debug() {},
  fatal() {},
  trace() {},
  child() {
    return silent;
  },
  level: 'silent',
  silent() {},
} as never;

let env: TestEnv;
beforeEach(async () => {
  env = await createTestEnv();
});
afterEach(async () => {
  await env.close();
});

function stripeEvent(type: string, paymentId: string, providerRef: string, paymentStatus = 'paid') {
  return JSON.stringify({
    id: `evt_${Math.random().toString(36).slice(2)}`,
    object: 'event',
    type,
    data: {
      object: {
        id: providerRef,
        object: 'checkout.session',
        metadata: { paymentId },
        client_reference_id: paymentId,
        payment_status: paymentStatus,
        amount_total: 123,
      },
    },
  });
}

describe('US-7 online payments (Stripe)', () => {
  it('starts a checkout and only counts the payment after a signed webhook', async () => {
    const guest = await joinAs(env);
    await order(env, guest, [['Chicken Biryani', 2]]); // 1900 → total 2299
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/guest/payments',
      headers: guest.headers,
      payload: { method: 'ONLINE', amount: 100_000, tip: 5_000 },
    });
    expect(res.statusCode).toBe(201);
    const { payment, checkoutUrl } = json(res);
    expect(checkoutUrl).toContain(payment.id);
    expect(env.stripe.checkouts[0]).toMatchObject({ amount: 100_000, tip: 5_000, currency: 'PKR' });
    expect(env.stripe.checkouts[0]!.successUrl).toBe(
      `http://localhost:5173/pay/return?payment=${payment.id}`,
    );

    // The redirect alone changes nothing.
    let view = json(
      await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers }),
    );
    expect(view.bill.paid).toBe(0);

    const ref = `cs_test_${payment.id.slice(0, 8)}`;
    const body = stripeEvent('checkout.session.completed', payment.id, ref);
    const forged = await env.app.inject({
      method: 'POST',
      url: '/api/webhooks/stripe',
      headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=deadbeef' },
      payload: body,
    });
    expect(forged.statusCode).toBe(400);

    const signed = { 'content-type': 'application/json', 'stripe-signature': signStripePayload(body) };
    const ok = await env.app.inject({
      method: 'POST',
      url: '/api/webhooks/stripe',
      headers: signed,
      payload: body,
    });
    expect(json(ok)).toMatchObject({ received: true, result: 'applied' });
    const replay = await env.app.inject({
      method: 'POST',
      url: '/api/webhooks/stripe',
      headers: signed,
      payload: body,
    });
    expect(json(replay).result).toBe('duplicate');

    view = json(await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers }));
    expect(view.bill).toMatchObject({ paid: 100_000, tips: 5_000, balance: 229_900 - 100_000 });
    const polled = json(
      await env.app.inject({
        method: 'GET',
        url: `/api/guest/payments/${payment.id}`,
        headers: guest.headers,
      }),
    );
    expect(polled.payment.status).toBe('SUCCEEDED');
  });

  it('marks expired checkouts as failed and ignores unpaid completions', async () => {
    const guest = await joinAs(env);
    await order(env, guest, [['Kheer', 1]]);
    const { payment } = json(
      await env.app.inject({
        method: 'POST',
        url: '/api/guest/payments',
        headers: guest.headers,
        payload: { method: 'ONLINE' },
      }),
    );
    const ref = `cs_test_${payment.id.slice(0, 8)}`;

    const unpaid = stripeEvent('checkout.session.completed', payment.id, ref, 'unpaid');
    const r1 = await env.app.inject({
      method: 'POST',
      url: '/api/webhooks/stripe',
      headers: { 'content-type': 'application/json', 'stripe-signature': signStripePayload(unpaid) },
      payload: unpaid,
    });
    expect(json(r1).result).toBeUndefined();

    const expired = stripeEvent('checkout.session.expired', payment.id, ref);
    await env.app.inject({
      method: 'POST',
      url: '/api/webhooks/stripe',
      headers: { 'content-type': 'application/json', 'stripe-signature': signStripePayload(expired) },
      payload: expired,
    });
    const [row] = await env.ctx.db.select().from(schema.payments).where(eq(schema.payments.id, payment.id));
    expect(row!.status).toBe('FAILED');
  });

  it('hides online payment when no provider is configured', async () => {
    const noStripe = await createTestEnv({ withStripe: false });
    try {
      const guest = await joinAs(noStripe);
      expect(guest.join.restaurant.onlinePaymentsEnabled).toBe(false);
      await order(noStripe, guest, [['Kheer', 1]]);
      const res = await noStripe.app.inject({
        method: 'POST',
        url: '/api/guest/payments',
        headers: guest.headers,
        payload: { method: 'ONLINE' },
      });
      expect(json(res).error.code).toBe('ONLINE_PAYMENTS_DISABLED');
    } finally {
      await noStripe.close();
    }
  });
});

describe('US-11 outbox, WhatsApp and daily reports', () => {
  it('delivers outbox messages and retries failures with backoff', async () => {
    await env.ctx.db.insert(schema.outboxMessages).values({
      restaurantId: env.restaurantId,
      recipient: '+923000000000',
      payload: { kind: 'test', text: 'hello' },
    });
    env.notifier.failNext = 1;
    expect(await processOutboxBatch(env.ctx, silent)).toBe(1);
    let [msg] = await env.ctx.db.select().from(schema.outboxMessages);
    expect(msg).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'simulated outage' });
    expect(msg!.availableAt.getTime()).toBeGreaterThan(Date.now() + 10_000);

    // Not due yet: nothing is claimed.
    expect(await processOutboxBatch(env.ctx, silent)).toBe(0);

    await env.ctx.db.update(schema.outboxMessages).set({ availableAt: new Date(Date.now() - 1000) });
    expect(await processOutboxBatch(env.ctx, silent)).toBe(1);
    [msg] = await env.ctx.db.select().from(schema.outboxMessages);
    expect(msg).toMatchObject({ status: 'SENT', attempts: 2 });
    expect(env.notifier.sent).toEqual([
      { recipient: '+923000000000', payload: { kind: 'test', text: 'hello' } },
    ]);
  });

  it('gives up after the maximum number of attempts', async () => {
    await env.ctx.db.insert(schema.outboxMessages).values({
      restaurantId: env.restaurantId,
      recipient: '+923000000000',
      payload: { kind: 'test', text: 'x' },
      attempts: OUTBOX_MAX_ATTEMPTS - 1,
    });
    env.notifier.failNext = 1;
    await processOutboxBatch(env.ctx, silent);
    const [msg] = await env.ctx.db.select().from(schema.outboxMessages);
    expect(msg!.status).toBe('FAILED');
  });

  it('two workers never send the same message twice', async () => {
    await env.ctx.db.insert(schema.outboxMessages).values(
      Array.from({ length: 30 }, (_, i) => ({
        restaurantId: env.restaurantId,
        recipient: '+923000000000',
        payload: { kind: 'test' as const, text: `m${i}` },
      })),
    );
    await Promise.all([processOutboxBatch(env.ctx, silent, 20), processOutboxBatch(env.ctx, silent, 20)]);
    await processOutboxBatch(env.ctx, silent, 20);
    const texts = env.notifier.sent.map((s) => s.payload.text);
    expect(texts).toHaveLength(30);
    expect(new Set(texts).size).toBe(30);
  });

  it('builds WhatsApp Cloud API requests for text and template modes', async () => {
    const calls: { url: string; body: unknown; auth: string | null }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        body: JSON.parse(String(init.body)),
        auth: new Headers(init.headers).get('authorization'),
      });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const text = new WhatsAppCloudNotifier(
      { token: 'tok', phoneNumberId: '123', apiVersion: 'v21.0', templateLang: 'en' },
      fakeFetch,
    );
    await text.send('+923001234567', { kind: 'test', text: 'Line 1\nLine 2' });
    expect(calls[0]).toEqual({
      url: 'https://graph.facebook.com/v21.0/123/messages',
      auth: 'Bearer tok',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: '923001234567',
        type: 'text',
        text: { preview_url: false, body: 'Line 1\nLine 2' },
      },
    });

    const tpl = new WhatsAppCloudNotifier(
      {
        token: 'tok',
        phoneNumberId: '123',
        apiVersion: 'v21.0',
        templateName: 'tableflow_alert',
        templateLang: 'en',
      },
      fakeFetch,
    );
    await tpl.send('+923001234567', { kind: 'test', text: 'Line 1\n\nLine 2' });
    expect(calls[1]!.body).toMatchObject({
      type: 'template',
      template: {
        name: 'tableflow_alert',
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Line 1 · Line 2' }] }],
      },
    });

    const failing = new WhatsAppCloudNotifier(
      { token: 't', phoneNumberId: '1', apiVersion: 'v21.0', templateLang: 'en' },
      (async () => new Response('{"error":"bad"}', { status: 400 })) as unknown as typeof fetch,
    );
    await expect(failing.send('+92300', { kind: 'test', text: 'x' })).rejects.toThrow(/WhatsApp API 400/);
  });

  it('sends the daily report exactly once per local day, after the configured time', async () => {
    await env.ctx.db.update(schema.restaurants).set({ whatsappTo: '+923001234567', reportTime: '23:00' });
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Chicken Biryani', 1]]);
    const kitchen = await loginAs(env, 'KITCHEN');
    await transition(env, kitchen, o.id, 'PREPARING');

    // 17:59 UTC = 22:59 in Karachi: too early.
    const day = new Date().toISOString().slice(0, 10);
    // Pin the order inside that Karachi day (15:00 local) so the test holds at any wall-clock time.
    await env.ctx.db
      .update(schema.orders)
      .set({ placedAt: new Date(`${day}T10:00:00Z`) })
      .where(eq(schema.orders.id, o.id));
    expect(await runDailyReportTick(env.ctx, silent, new Date(`${day}T17:59:00Z`))).toBe(0);
    // 18:05 UTC = 23:05 in Karachi: send, once, even when two instances tick together.
    const [a, b] = await Promise.all([
      runDailyReportTick(env.ctx, silent, new Date(`${day}T18:05:00Z`)),
      runDailyReportTick(env.ctx, silent, new Date(`${day}T18:06:00Z`)),
    ]);
    expect(a + b).toBe(1);
    const msgs = await env.ctx.db.select().from(schema.outboxMessages);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.payload.kind).toBe('daily_report');

    const [restaurant] = await env.ctx.db.select().from(schema.restaurants);
    const text = await buildDailyReport(env.ctx, restaurant!, day);
    expect(text).toContain('Ember & Saffron');
    expect(text).toContain('Chicken Biryani');
  });

  it('queues a report on demand', async () => {
    const owner = await loginAs(env, 'OWNER');
    const missing = await env.app.inject({
      method: 'POST',
      url: '/api/admin/reports/daily/send',
      headers: owner,
    });
    expect(json(missing).error.code).toBe('NO_WHATSAPP_NUMBER');
    await env.ctx.db.update(schema.restaurants).set({ whatsappTo: '+923001234567' });
    const owner2 = await loginAs(env, 'OWNER');
    const ok = await env.app.inject({
      method: 'POST',
      url: '/api/admin/reports/daily/send',
      headers: owner2,
    });
    expect(json(ok).queued).toBe(true);
    const outbox = json(await env.app.inject({ method: 'GET', url: '/api/admin/outbox', headers: owner2 }));
    expect(outbox.messages[0].preview).toContain('daily report');
  });
});

describe('realtime over SSE', () => {
  it('pushes committed changes to the right guests and staff, across a real LISTEN connection', async () => {
    const stop = startListener(env.ctx.config.DATABASE_URL, env.ctx.hub, silent);
    await env.app.listen({ port: 0, host: '127.0.0.1' });
    const address = env.app.server.address();
    const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    try {
      const t1 = await joinAs(env, 'T1', 'device-sse-0001');
      const t2 = await joinAs(env, 'T2', 'device-sse-0002');
      const kitchen = await loginAs(env, 'KITCHEN');

      const collect = async (url: string, headers: Record<string, string>) => {
        const ctrl = new AbortController();
        const res = await fetch(url, { headers, signal: ctrl.signal });
        const reader = res.body!.getReader();
        const events: string[] = [];
        let buffer = '';
        const pump = (async () => {
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += new TextDecoder().decode(value);
              for (const m of buffer.matchAll(/event: ([\w.]+)/g))
                if (!events.includes(m[1]!) || m[1] !== 'ready') events.push(m[1]!);
              buffer = '';
            }
          } catch {
            /* aborted */
          }
        })();
        return { res, events, stop: () => (ctrl.abort(), pump) };
      };

      const guest1 = await collect(`${base}/api/guest/stream`, t1.headers);
      const guest2 = await collect(`${base}/api/guest/stream`, t2.headers);
      const staff = await collect(`${base}/api/staff/stream`, kitchen);
      expect(guest1.res.headers.get('content-type')).toContain('text/event-stream');
      // Give the LISTEN connection a moment to be established.
      await new Promise((r) => setTimeout(r, 400));

      await order(env, t1, [['Kheer', 1]]);
      await new Promise((r) => setTimeout(r, 600));

      expect(staff.events).toContain('order.created');
      expect(guest1.events).toContain('order.created');
      expect(guest2.events).not.toContain('order.created');

      await Promise.all([guest1.stop(), guest2.stop(), staff.stop()]);
    } finally {
      await stop();
    }
  });

  it('never emits events for rolled-back transactions', async () => {
    const received: string[] = [];
    const stop = startListener(env.ctx.config.DATABASE_URL, env.ctx.hub, silent);
    const unsub = env.ctx.hub.subscribe({ kind: 'staff', restaurantId: env.restaurantId }, (e) =>
      received.push(e.type),
    );
    try {
      await new Promise((r) => setTimeout(r, 400));
      const { notify } = await import('../src/lib/events');
      await env.ctx.db
        .transaction(async (tx) => {
          await notify(tx, { type: 'order.created', restaurantId: env.restaurantId });
          throw new Error('rollback');
        })
        .catch(() => undefined);
      await notify(env.ctx.db, { type: 'menu.updated', restaurantId: env.restaurantId });
      await new Promise((r) => setTimeout(r, 400));
      expect(received).toEqual(['menu.updated']);
    } finally {
      unsub();
      await stop();
    }
  });
});

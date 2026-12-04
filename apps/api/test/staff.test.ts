import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '../src/db/client';
import {
  createOtherRestaurant,
  createTestEnv,
  joinAs,
  json,
  loginAs,
  order,
  PASSWORD,
  transition,
  type TestEnv,
} from './helpers';

let env: TestEnv;
beforeEach(async () => {
  env = await createTestEnv();
});
afterEach(async () => {
  await env.close();
});

describe('US-12 staff auth', () => {
  it('logs in, returns the profile, and sets a hardened cookie', async () => {
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'OWNER@ember-saffron.test', password: PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    expect(json(res).user.role).toBe('OWNER');
    const cookie = res.cookies.find((c) => c.name === 'tf_session')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe('Lax');
    // Only the hash of the token is stored.
    const [stored] = await env.ctx.db.select().from(schema.authSessions);
    expect(stored!.tokenHash).not.toBe(cookie.value);
    expect(stored!.tokenHash).toHaveLength(64);
  });

  it('gives the same error for unknown emails and wrong passwords', async () => {
    const a = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nobody@x.test', password: 'whatever-123' },
    });
    const b = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@ember-saffron.test', password: 'wrong-password' },
    });
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(json(a).error).toEqual(json(b).error);
  });

  it('logout and deactivation revoke sessions', async () => {
    const waiter = await loginAs(env, 'WAITER');
    expect((await env.app.inject({ method: 'GET', url: '/api/auth/me', headers: waiter })).statusCode).toBe(
      200,
    );
    await env.app.inject({ method: 'POST', url: '/api/auth/logout', headers: waiter });
    expect((await env.app.inject({ method: 'GET', url: '/api/auth/me', headers: waiter })).statusCode).toBe(
      401,
    );

    const cashier = await loginAs(env, 'CASHIER');
    await env.ctx.db.update(schema.users).set({ isActive: false }).where(eq(schema.users.role, 'CASHIER'));
    expect((await env.app.inject({ method: 'GET', url: '/api/auth/me', headers: cashier })).statusCode).toBe(
      401,
    );
  });

  it('blocks cross-site state-changing requests', async () => {
    const owner = await loginAs(env, 'OWNER');
    const res = await env.app.inject({
      method: 'PATCH',
      url: '/api/admin/settings',
      headers: { ...owner, origin: 'https://evil.example' },
      payload: { name: 'Pwned' },
    });
    expect(res.statusCode).toBe(403);
    // A foreign page aimed at the server's local-network address is refused too.
    const viaLan = await env.app.inject({
      method: 'PATCH',
      url: '/api/admin/settings',
      headers: { ...owner, host: '192.168.1.50:3000', origin: 'https://evil.example' },
      payload: { name: 'Pwned' },
    });
    expect(viaLan.statusCode).toBe(403);
  });

  it('accepts same-origin requests from a phone using the local-network address', async () => {
    const owner = await loginAs(env, 'OWNER');
    const res = await env.app.inject({
      method: 'PATCH',
      url: '/api/admin/settings',
      headers: { ...owner, host: '192.168.1.50:3000', origin: 'http://192.168.1.50:3000' },
      payload: { tagline: 'Open late' },
    });
    expect(res.statusCode).toBe(200);
  });

  it('rate-limits login attempts', async () => {
    const limited = await (await import('./helpers')).createTestEnv({ rateLimit: true });
    try {
      const codes: number[] = [];
      for (let i = 0; i < 11; i++) {
        const r = await limited.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { email: 'owner@ember-saffron.test', password: 'nope-nope-nope' },
        });
        codes.push(r.statusCode);
      }
      expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
      expect(codes[10]).toBe(429);
      // The lock is per account: colleagues on the same network (one public IP) can still sign in.
      const colleague = await limited.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'kitchen@ember-saffron.test', password: PASSWORD },
      });
      expect(colleague.statusCode).toBe(200);
    } finally {
      await limited.close();
    }
  });
});

describe('US-6 kitchen display and RBAC', () => {
  it('runs the kitchen flow with an ETA and item strike-through', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [
      ['Mixed Grill Platter', 1],
      ['Mint Margarita', 2],
    ]);
    const kitchen = await loginAs(env, 'KITCHEN');

    const active = json(
      await env.app.inject({ method: 'GET', url: '/api/staff/orders?scope=active', headers: kitchen }),
    );
    expect(active.orders).toHaveLength(1);
    expect(active.orders[0].items.map((i: { station: string }) => i.station).sort()).toEqual([
      'BAR',
      'KITCHEN',
    ]);

    const accepted = json(await transition(env, kitchen, o.id, 'PREPARING'));
    expect(accepted.order.etaMinutes).toBe(30); // slowest dish, nothing else cooking
    expect(accepted.order.acceptedAt).toBeTruthy();

    const itemId = accepted.order.items[0].id;
    const struck = await env.app.inject({
      method: 'PATCH',
      url: `/api/staff/order-items/${itemId}`,
      headers: kitchen,
      payload: { prepared: true },
    });
    expect(json(struck).order.items.find((i: { id: string }) => i.id === itemId).prepared).toBe(true);

    expect(json(await transition(env, kitchen, o.id, 'READY')).order.status).toBe('READY');
  });

  it('lets the kitchen override the ETA', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const kitchen = await loginAs(env, 'KITCHEN');
    expect(json(await transition(env, kitchen, o.id, 'PREPARING', { etaMinutes: 7 })).order.etaMinutes).toBe(
      7,
    );
  });

  it('enforces the role matrix', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const waiter = await loginAs(env, 'WAITER');
    const kitchen = await loginAs(env, 'KITCHEN');

    expect((await transition(env, waiter, o.id, 'PREPARING')).statusCode).toBe(403);
    expect(
      (await env.app.inject({ method: 'GET', url: '/api/admin/analytics', headers: kitchen })).statusCode,
    ).toBe(403);
    expect(
      (await env.app.inject({ method: 'GET', url: '/api/admin/staff', headers: waiter })).statusCode,
    ).toBe(403);
    expect(
      (
        await env.app.inject({
          method: 'GET',
          url: '/api/admin/audit',
          headers: await loginAs(env, 'MANAGER'),
        })
      ).statusCode,
    ).toBe(403);
    expect((await env.app.inject({ method: 'GET', url: '/api/staff/floor' })).statusCode).toBe(401);

    // Kitchen can 86 an item; waiters cannot.
    const item = await env.ctx.db.select().from(schema.menuItems).where(eq(schema.menuItems.name, 'Kheer'));
    const url = `/api/staff/menu/items/${item[0]!.id}/availability`;
    expect(
      (await env.app.inject({ method: 'POST', url, headers: waiter, payload: { isAvailable: false } }))
        .statusCode,
    ).toBe(403);
    expect(
      (await env.app.inject({ method: 'POST', url, headers: kitchen, payload: { isAvailable: false } }))
        .statusCode,
    ).toBe(200);
  });

  it('lets exactly one of two simultaneous taps win', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const kitchen = await loginAs(env, 'KITCHEN');
    const manager = await loginAs(env, 'MANAGER');
    const [a, b] = await Promise.all([
      transition(env, kitchen, o.id, 'PREPARING'),
      transition(env, manager, o.id, 'REJECTED', { reason: 'Out of stock' }),
    ]);
    const codes = [a.statusCode, b.statusCode].sort();
    expect(codes).toEqual([200, 409]);
  });

  it('rejects illegal transitions with 409', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const manager = await loginAs(env, 'MANAGER');
    const res = await transition(env, manager, o.id, 'SERVED');
    expect(res.statusCode).toBe(409);
    expect(json(res).error.code).toBe('INVALID_TRANSITION');
  });

  it('records manager cancellations in the audit log and removes them from the bill', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 2]]);
    const manager = await loginAs(env, 'MANAGER');
    await transition(env, manager, o.id, 'PREPARING');
    await transition(env, manager, o.id, 'CANCELLED', { reason: 'Guest changed mind' });
    const logs = await env.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, 'order.cancelled'));
    expect(logs).toHaveLength(1);
    expect(logs[0]!.data).toMatchObject({ reason: 'Guest changed mind' });
    const view = json(
      await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers }),
    );
    expect(view.bill.total).toBe(0);
  });
});

describe('US-7 & US-9 floor, bill and payment lifecycle', () => {
  it('cash at table: guest intent → cashier confirms → PAID → clear table → guest rejoins a fresh session', async () => {
    const guest = await joinAs(env, 'T5');
    const o = await order(env, guest, [['Chicken Biryani', 1]]);
    const kitchen = await loginAs(env, 'KITCHEN');
    for (const to of ['PREPARING', 'READY', 'SERVED']) await transition(env, kitchen, o.id, to);

    const intent = await env.app.inject({
      method: 'POST',
      url: '/api/guest/payments',
      headers: guest.headers,
      payload: { method: 'CASH', tip: 5000 },
    });
    expect(intent.statusCode).toBe(201);
    const payment = json(intent).payment;
    expect(payment).toMatchObject({ status: 'PENDING', method: 'CASH', amount: 114_950, tip: 5_000 }); // 950 + 5% + 16%

    const cashier = await loginAs(env, 'CASHIER');
    const floor = json(await env.app.inject({ method: 'GET', url: '/api/staff/floor', headers: cashier }));
    const t5 = floor.tables.find((t: { label: string }) => t.label === 'T5');
    expect(t5.session.status).toBe('BILL_REQUESTED');
    expect(t5.session.openRequests).toBe(1);

    const confirm = await env.app.inject({
      method: 'POST',
      url: `/api/staff/payments/${payment.id}/confirm`,
      headers: cashier,
      payload: {},
    });
    expect(confirm.statusCode).toBe(200);
    const detail = json(
      await env.app.inject({ method: 'GET', url: `/api/staff/sessions/${t5.session.id}`, headers: cashier }),
    );
    expect(detail.session.status).toBe('PAID');
    expect(detail.bill).toMatchObject({ balance: 0, tips: 5_000 });
    expect(detail.requests.every((r: { status: string }) => r.status === 'RESOLVED')).toBe(true);

    const close = await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${t5.session.id}/close`,
      headers: cashier,
      payload: {},
    });
    expect(json(close).session.status).toBe('CLOSED');

    const stale = await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers });
    expect(stale.statusCode).toBe(409);
    expect(json(stale).error.code).toBe('SESSION_CLOSED');

    const fresh = await joinAs(env, 'T5');
    expect(fresh.join.session.id).not.toBe(t5.session.id);
    const view = json(
      await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: fresh.headers }),
    );
    expect(view.orders).toHaveLength(0);
  });

  it('voids leftover cash offers once settled, and credits the cashier with answering the bill request', async () => {
    const first = await joinAs(env, 'T2', 'device-first-0001');
    const second = await joinAs(env, 'T2', 'device-second-002');
    await order(env, first, [['Kheer', 1]]);
    // Both phones offer to pay the whole bill in cash.
    const a = json(
      await env.app.inject({
        method: 'POST',
        url: '/api/guest/payments',
        headers: first.headers,
        payload: { method: 'CASH', tip: 0 },
      }),
    ).payment;
    const b = json(
      await env.app.inject({
        method: 'POST',
        url: '/api/guest/payments',
        headers: second.headers,
        payload: { method: 'CARD_AT_COUNTER', tip: 0 },
      }),
    ).payment;
    expect(a.status).toBe('PENDING');
    expect(b.status).toBe('PENDING');

    const cashier = await loginAs(env, 'CASHIER');
    expect(
      (
        await env.app.inject({
          method: 'POST',
          url: `/api/staff/payments/${a.id}/confirm`,
          headers: cashier,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);

    const [leftover] = await env.ctx.db.select().from(schema.payments).where(eq(schema.payments.id, b.id));
    expect(leftover!.status).toBe('CANCELLED');
    const late = await env.app.inject({
      method: 'POST',
      url: `/api/staff/payments/${b.id}/confirm`,
      headers: cashier,
      payload: {},
    });
    expect(json(late).error.code).toBe('PAYMENT_NOT_PENDING');

    const [cashierUser] = await env.ctx.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.role, 'CASHIER'));
    const requests = await env.ctx.db
      .select()
      .from(schema.serviceRequests)
      .where(eq(schema.serviceRequests.sessionId, first.join.session.id));
    expect(requests).toHaveLength(1); // the second offer updated the open bill request rather than adding one
    expect(requests[0]).toMatchObject({
      type: 'REQUEST_BILL',
      status: 'RESOLVED',
      acknowledgedBy: cashierUser!.id,
    });
    expect(requests[0]!.acknowledgedAt).not.toBeNull();
  });

  it('supports split payments and refuses to overpay', async () => {
    const guest = await joinAs(env);
    await order(env, guest, [['Mint Margarita', 2]]); // 900 + 45 + 144 = 1089
    const waiter = await loginAs(env, 'WAITER');
    const sid = guest.join.session.id;
    const half = await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${sid}/payments`,
      headers: waiter,
      payload: { method: 'CASH', amount: 54_450 },
    });
    expect(half.statusCode).toBe(201);
    const over = await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${sid}/payments`,
      headers: waiter,
      payload: { method: 'CARD_AT_COUNTER', amount: 60_000 },
    });
    expect(over.statusCode).toBe(400);
    expect(json(over).error.code).toBe('AMOUNT_EXCEEDS_BALANCE');
    const rest = await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${sid}/payments`,
      headers: waiter,
      payload: { method: 'CARD_AT_COUNTER', amount: 54_450 },
    });
    expect(rest.statusCode).toBe(201);
    const view = json(
      await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers }),
    );
    expect(view.session.status).toBe('PAID');
    expect(view.payments.filter((p: { status: string }) => p.status === 'SUCCEEDED')).toHaveLength(2);
  });

  it('reopens a paid bill when the table orders more', async () => {
    const guest = await joinAs(env);
    await order(env, guest, [['Soft Drink', 1]]);
    const cashier = await loginAs(env, 'CASHIER');
    const sid = guest.join.session.id;
    await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${sid}/payments`,
      headers: cashier,
      payload: { method: 'CASH', amount: 24_200 },
    });
    expect(
      json(await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers })).session
        .status,
    ).toBe('PAID');
    await order(env, guest, [['Kheer', 1]]);
    expect(
      json(await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers })).session
        .status,
    ).toBe('OPEN');
  });

  it('guards table closing: balance due, food in flight, manager-only force', async () => {
    const guest = await joinAs(env);
    await order(env, guest, [['Kheer', 1]]);
    const sid = guest.join.session.id;
    const cashier = await loginAs(env, 'CASHIER');
    const due = await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${sid}/close`,
      headers: cashier,
      payload: {},
    });
    expect(json(due).error.code).toBe('BALANCE_DUE');
    const forceByCashier = await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${sid}/close`,
      headers: cashier,
      payload: { force: true },
    });
    expect(forceByCashier.statusCode).toBe(403);
    const manager = await loginAs(env, 'MANAGER');
    const forced = await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${sid}/close`,
      headers: manager,
      payload: { force: true },
    });
    expect(json(forced).session.status).toBe('CLOSED');
    const logs = await env.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, 'session.force_closed'));
    expect(logs).toHaveLength(1);
  });

  it('never lets staff confirm an online payment by hand', async () => {
    const guest = await joinAs(env);
    await order(env, guest, [['Kheer', 1]]);
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/guest/payments',
      headers: guest.headers,
      payload: { method: 'ONLINE' },
    });
    const cashier = await loginAs(env, 'CASHIER');
    const confirm = await env.app.inject({
      method: 'POST',
      url: `/api/staff/payments/${json(res).payment.id}/confirm`,
      headers: cashier,
      payload: {},
    });
    expect(confirm.statusCode).toBe(403);
  });

  it('acknowledges and resolves service requests', async () => {
    const guest = await joinAs(env);
    const r = json(
      await env.app.inject({
        method: 'POST',
        url: '/api/guest/requests',
        headers: guest.headers,
        payload: { type: 'WATER' },
      }),
    ).request;
    const waiter = await loginAs(env, 'WAITER');
    const list = json(await env.app.inject({ method: 'GET', url: '/api/staff/requests', headers: waiter }));
    expect(list.requests).toHaveLength(1);
    const ack = await env.app.inject({
      method: 'POST',
      url: `/api/staff/requests/${r.id}/transition`,
      headers: waiter,
      payload: { to: 'ACKNOWLEDGED' },
    });
    expect(json(ack).request.status).toBe('ACKNOWLEDGED');
    const done = await env.app.inject({
      method: 'POST',
      url: `/api/staff/requests/${r.id}/transition`,
      headers: waiter,
      payload: { to: 'RESOLVED' },
    });
    expect(json(done).request.status).toBe('RESOLVED');
    // A fresh press after resolution opens a new request.
    const again = await env.app.inject({
      method: 'POST',
      url: '/api/guest/requests',
      headers: guest.headers,
      payload: { type: 'WATER' },
    });
    expect(again.statusCode).toBe(201);
  });
});

describe('tenant isolation', () => {
  it('staff of one restaurant cannot see or touch another restaurant', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const other = await createOtherRestaurant(env);

    expect((await transition(env, other.staff, o.id, 'PREPARING')).statusCode).toBe(404);
    expect(
      (
        await env.app.inject({
          method: 'GET',
          url: `/api/staff/sessions/${guest.join.session.id}`,
          headers: other.staff,
        })
      ).statusCode,
    ).toBe(404);
    const orders = json(
      await env.app.inject({ method: 'GET', url: '/api/staff/orders?scope=today', headers: other.staff }),
    );
    expect(orders.orders).toHaveLength(0);
    const menu = json(await env.app.inject({ method: 'GET', url: '/api/admin/menu', headers: other.staff }));
    expect(menu.categories).toHaveLength(0);
    const kheer = await env.ctx.db.select().from(schema.menuItems).where(eq(schema.menuItems.name, 'Kheer'));
    const patch = await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/items/${kheer[0]!.id}`,
      headers: other.staff,
      payload: { price: 1 },
    });
    expect(patch.statusCode).toBe(404);
  });

  it('returns 400 rather than a database error for malformed ids', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const res = await env.app.inject({
      method: 'GET',
      url: '/api/staff/sessions/not-a-uuid',
      headers: manager,
    });
    expect(res.statusCode).toBe(400);
  });
});

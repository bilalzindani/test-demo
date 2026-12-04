import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '../src/db/client';
import { signGuestToken } from '../src/lib/crypto';
import {
  createTestEnv,
  idemKey,
  joinAs,
  json,
  loginAs,
  menuItem,
  order,
  tableToken,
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

describe('rate limits on a shared network', () => {
  it('gives each guest device its own allowance, even when the whole room shares one IP', async () => {
    const limited = await createTestEnv({ rateLimit: true });
    try {
      const a = await joinAs(limited, 'T1', 'device-aaaa-0001');
      const b = await joinAs(limited, 'T2', 'device-bbbb-0002');
      const call = (headers: Record<string, string>) =>
        limited.app.inject({
          method: 'POST',
          url: '/api/guest/requests',
          headers,
          payload: { type: 'WATER' },
        });
      const codes: number[] = [];
      for (let i = 0; i < 21; i++) codes.push((await call(a.headers)).statusCode);
      expect(codes.slice(0, 20).every((c) => c < 300)).toBe(true);
      expect(codes[20]).toBe(429);
      // Same IP (inject always uses 127.0.0.1), different guest: unaffected.
      expect((await call(b.headers)).statusCode).toBeLessThan(300);
      // A forged token does not earn a fresh allowance: it is counted against the IP and refused.
      const forged = await call({ authorization: 'Bearer forged.token' });
      expect(forged.statusCode).toBe(401);
    } finally {
      await limited.close();
    }
  });

  it('never rate-limits the web app’s own files', async () => {
    const limited = await createTestEnv({ rateLimit: true });
    try {
      let limitedCount = 0;
      for (let i = 0; i < 620; i++) {
        const res = await limited.app.inject({ method: 'GET', url: `/assets/chunk-${i % 20}.js` });
        if (res.statusCode === 429) limitedCount++;
      }
      expect(limitedCount).toBe(0);
    } finally {
      await limited.close();
    }
  });
});

describe('public demo directory', () => {
  it('is hidden unless DEMO_MODE is on', async () => {
    env.ctx.config.DEMO_MODE = false;
    expect((await env.app.inject({ method: 'GET', url: '/api/public/demo' })).statusCode).toBe(404);
  });

  it('lists demo tables and the demo staff logins, never secrets', async () => {
    env.ctx.config.DEMO_MODE = true;
    const res = await env.app.inject({ method: 'GET', url: '/api/public/demo' });
    expect(res.statusCode).toBe(200);
    const body = json(res);
    expect(body.restaurant.slug).toBe('ember-and-saffron');
    expect(body.tables.map((t: { label: string }) => t.label)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
    expect(body.logins.map((l: { role: string }) => l.role)).toEqual([
      'OWNER',
      'MANAGER',
      'KITCHEN',
      'WAITER',
      'CASHIER',
    ]);
    expect(res.body).not.toMatch(/passwordHash|\$argon2|\$scrypt/i);
  });
});

describe('US-1 scan and join', () => {
  it('joins a table and returns a scoped guest token', async () => {
    const guest = await joinAs(env, 'T3');
    expect(guest.join.table.label).toBe('T3');
    expect(guest.join.session.status).toBe('OPEN');
    expect(guest.join.restaurant.name).toBe('Ember & Saffron');
    expect(guest.join.restaurant.wifiPassword).toBe('karahi2026');
  });

  it('puts every device at the same table into one shared session', async () => {
    const a = await joinAs(env, 'T1', 'device-aaaa-0001');
    const b = await joinAs(env, 'T1', 'device-bbbb-0002');
    expect(a.join.session.id).toBe(b.join.session.id);
  });

  it('opens exactly one session when many phones scan at the same instant', async () => {
    const qrToken = await tableToken(env, 'T2');
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        env.app.inject({
          method: 'POST',
          url: '/api/public/join',
          payload: { qrToken, deviceId: `device-race-${i}000` },
        }),
      ),
    );
    const ids = new Set(results.map((r) => json(r).session.id));
    expect(results.every((r) => r.statusCode === 200)).toBe(true);
    expect(ids.size).toBe(1);
  });

  it('rejects unknown and deactivated QR codes', async () => {
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/public/join',
      payload: { qrToken: 'NotARealToken123456789', deviceId: 'device-x-0001' },
    });
    expect(res.statusCode).toBe(404);
    expect(json(res).error.code).toBe('QR_INVALID');

    const token = await tableToken(env, 'T4');
    await env.ctx.db
      .update(schema.diningTables)
      .set({ isActive: false })
      .where(eq(schema.diningTables.qrToken, token));
    const res2 = await env.app.inject({
      method: 'POST',
      url: '/api/public/join',
      payload: { qrToken: token, deviceId: 'device-x-0001' },
    });
    expect(res2.statusCode).toBe(404);
  });

  it('rejects tampered or forged guest tokens', async () => {
    const guest = await joinAs(env);
    const tampered = guest.token.slice(0, -2) + (guest.token.endsWith('A') ? 'BB' : 'AA');
    const res = await env.app.inject({
      method: 'GET',
      url: '/api/guest/session',
      headers: { authorization: `Bearer ${tampered}` },
    });
    expect(res.statusCode).toBe(401);

    const forged = signGuestToken(
      { s: guest.join.session.id, r: guest.join.restaurant.id, d: 'x' },
      'wrong-secret-wrong-secret-wrong-secret',
    );
    const res2 = await env.app.inject({
      method: 'GET',
      url: '/api/guest/session',
      headers: { authorization: `Bearer ${forged}` },
    });
    expect(res2.statusCode).toBe(401);
  });
});

describe('US-2 menu', () => {
  it('flags sold-out items, hides archived ones and closed time windows', async () => {
    const guest = await joinAs(env);
    const naan = await menuItem(env, guest, 'Garlic Naan');
    await env.ctx.db
      .update(schema.menuItems)
      .set({ isAvailable: false })
      .where(eq(schema.menuItems.id, naan.id));
    await env.ctx.db
      .update(schema.menuItems)
      .set({ isActive: false })
      .where(eq(schema.menuItems.name, 'Tandoori Roti'));
    // A window that is never open: 00:00 → 00:01 local is closed for 1439 minutes of the day, so use a zero-width trick:
    await env.ctx.db
      .update(schema.menuCategories)
      .set({ availableFrom: '03:00', availableTo: '03:01' })
      .where(eq(schema.menuCategories.name, 'Desserts'));

    const res = await env.app.inject({ method: 'GET', url: '/api/guest/menu', headers: guest.headers });
    const items = json(res).categories.flatMap(
      (c: { items: { name: string; isAvailable: boolean }[] }) => c.items,
    );
    const names = json(res).categories.map((c: { name: string }) => c.name);
    expect(items.find((i: { name: string }) => i.name === 'Garlic Naan').isAvailable).toBe(false);
    expect(items.find((i: { name: string }) => i.name === 'Tandoori Roti')).toBeUndefined();
    const now = new Date();
    const karachiMinutes = (now.getUTCHours() * 60 + now.getUTCMinutes() + 300) % 1440;
    if (karachiMinutes !== 180) expect(names).not.toContain('Desserts');
  });
});

describe('US-3 order', () => {
  it('prices orders on the server from ids and modifiers only', async () => {
    const guest = await joinAs(env);
    const karahi = await menuItem(env, guest, 'Chicken Karahi');
    const [size, style, spice] = karahi.modifierGroups;
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/guest/orders',
      headers: guest.headers,
      payload: {
        idempotencyKey: idemKey(),
        guestName: 'Ali',
        items: [
          {
            menuItemId: karahi.id,
            quantity: 2,
            optionIds: [size!.options[1]!.id, style!.options[1]!.id, spice!.options[0]!.id],
            // Attempted tampering: unknown fields are ignored.
            price: 1,
            unitPrice: 1,
          },
        ],
        subtotal: 1,
      },
    });
    expect(res.statusCode).toBe(201);
    const o = json(res).order;
    // (1800 + 1400 full + 250 makhni) × 2 = 6900 rupees
    expect(o.subtotal).toBe(690_000);
    expect(o.items[0].unitPrice).toBe(345_000);
    expect(o.items[0].modifiers.map((m: { option: string }) => m.option)).toEqual([
      'Full (serves 4)',
      'White (makhni)',
      'Mild',
    ]);
    expect(o.status).toBe('PLACED');
    expect(o.mine).toBe(true);
    expect(o.number).toBe(1);
  });

  it('is idempotent: retrying the same key returns the same order, even concurrently', async () => {
    const guest = await joinAs(env);
    const biryani = await menuItem(env, guest, 'Chicken Biryani');
    const payload = {
      idempotencyKey: idemKey(),
      items: [{ menuItemId: biryani.id, quantity: 1, optionIds: [] }],
    };
    const results = await Promise.all(
      [1, 2, 3, 4].map(() =>
        env.app.inject({ method: 'POST', url: '/api/guest/orders', headers: guest.headers, payload }),
      ),
    );
    const ids = new Set(results.map((r) => json(r).order.id));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    const count = await env.ctx.db.select().from(schema.orders);
    expect(count).toHaveLength(1);
  });

  it('rejects sold-out items, bad modifier selections and paused ordering', async () => {
    const guest = await joinAs(env);
    const naan = await menuItem(env, guest, 'Garlic Naan');
    await env.ctx.db
      .update(schema.menuItems)
      .set({ isAvailable: false })
      .where(eq(schema.menuItems.id, naan.id));
    const soldOut = await env.app.inject({
      method: 'POST',
      url: '/api/guest/orders',
      headers: guest.headers,
      payload: { idempotencyKey: idemKey(), items: [{ menuItemId: naan.id, quantity: 1 }] },
    });
    expect(soldOut.statusCode).toBe(409);
    expect(json(soldOut).error.code).toBe('ITEM_UNAVAILABLE');

    const karahi = await menuItem(env, guest, 'Chicken Karahi');
    const both = await env.app.inject({
      method: 'POST',
      url: '/api/guest/orders',
      headers: guest.headers,
      payload: {
        idempotencyKey: idemKey(),
        items: [
          {
            menuItemId: karahi.id,
            quantity: 1,
            optionIds: karahi.modifierGroups[0]!.options.map((o) => o.id),
          },
        ],
      },
    });
    expect(both.statusCode).toBe(400);
    expect(json(both).error.code).toBe('SELECTION_COUNT');

    await env.ctx.db.update(schema.restaurants).set({ orderingEnabled: false });
    const paused = await env.app.inject({
      method: 'POST',
      url: '/api/guest/orders',
      headers: guest.headers,
      payload: {
        idempotencyKey: idemKey(),
        items: [{ menuItemId: (await menuItem(env, guest, 'Kheer')).id, quantity: 1 }],
      },
    });
    expect(paused.statusCode).toBe(409);
    expect(json(paused).error.code).toBe('ORDERING_PAUSED');
  });

  it('validates the body shape', async () => {
    const guest = await joinAs(env);
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/guest/orders',
      headers: guest.headers,
      payload: { idempotencyKey: idemKey(), items: [] },
    });
    expect(res.statusCode).toBe(400);
    expect(json(res).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('US-4 tracking and cancellation', () => {
  it('lets only the ordering device cancel, and only before the kitchen accepts', async () => {
    const a = await joinAs(env, 'T1', 'device-aaaa-0001');
    const b = await joinAs(env, 'T1', 'device-bbbb-0002');
    const o1 = await order(env, a, [['Kheer', 1]]);

    const byOther = await env.app.inject({
      method: 'POST',
      url: `/api/guest/orders/${o1.id}/cancel`,
      headers: b.headers,
    });
    expect(byOther.statusCode).toBe(409);
    expect(json(byOther).error.code).toBe('CANNOT_CANCEL');

    const mine = await env.app.inject({
      method: 'POST',
      url: `/api/guest/orders/${o1.id}/cancel`,
      headers: a.headers,
    });
    expect(mine.statusCode).toBe(200);
    expect(json(mine).order.status).toBe('CANCELLED');

    const o2 = await order(env, a, [['Kheer', 1]]);
    const kitchen = await loginAs(env, 'KITCHEN');
    await transition(env, kitchen, o2.id, 'PREPARING');
    const late = await env.app.inject({
      method: 'POST',
      url: `/api/guest/orders/${o2.id}/cancel`,
      headers: a.headers,
    });
    expect(late.statusCode).toBe(409);
  });

  it('cannot reach orders from another table', async () => {
    const a = await joinAs(env, 'T1', 'device-aaaa-0001');
    const other = await joinAs(env, 'T2', 'device-aaaa-0001');
    const o = await order(env, a, [['Kheer', 1]]);
    const res = await env.app.inject({
      method: 'POST',
      url: `/api/guest/orders/${o.id}/cancel`,
      headers: other.headers,
    });
    expect(res.statusCode).toBe(404);
  });

  it('shows the shared tab with a live bill', async () => {
    const a = await joinAs(env, 'T1', 'device-aaaa-0001');
    const b = await joinAs(env, 'T1', 'device-bbbb-0002');
    await order(env, a, [['Chicken Biryani', 2]]);
    await order(env, b, [['Mint Margarita', 2]]);
    const view = json(await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: b.headers }));
    expect(view.orders).toHaveLength(2);
    expect(view.orders.filter((o: { mine: boolean }) => o.mine)).toHaveLength(1);
    // (950×2 + 450×2) = 2800; service 5% = 140; tax 16% = 448
    expect(view.bill).toMatchObject({
      subtotal: 280_000,
      serviceCharge: 14_000,
      tax: 44_800,
      total: 338_800,
      balance: 338_800,
    });
  });
});

describe('US-5 service requests', () => {
  it('deduplicates repeated waiter calls and marks bill requests on the session', async () => {
    const guest = await joinAs(env);
    const first = await env.app.inject({
      method: 'POST',
      url: '/api/guest/requests',
      headers: guest.headers,
      payload: { type: 'CALL_WAITER' },
    });
    const again = await env.app.inject({
      method: 'POST',
      url: '/api/guest/requests',
      headers: guest.headers,
      payload: { type: 'CALL_WAITER' },
    });
    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(200);
    expect(json(again).request.id).toBe(json(first).request.id);

    await env.app.inject({
      method: 'POST',
      url: '/api/guest/requests',
      headers: guest.headers,
      payload: { type: 'REQUEST_BILL' },
    });
    const view = json(
      await env.app.inject({ method: 'GET', url: '/api/guest/session', headers: guest.headers }),
    );
    expect(view.session.status).toBe('BILL_REQUESTED');
    expect(view.requests).toHaveLength(2);
  });
});

describe('US-8 reviews', () => {
  it('requires served food, accepts one review per guest, alerts on low ratings and links to Google', async () => {
    await env.ctx.db
      .update(schema.restaurants)
      .set({ whatsappTo: '+923001234567', googlePlaceId: 'ChIJtest123' });
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);

    const early = await env.app.inject({
      method: 'POST',
      url: '/api/guest/reviews',
      headers: guest.headers,
      payload: { rating: 5 },
    });
    expect(early.statusCode).toBe(409);
    expect(json(early).error.code).toBe('REVIEW_TOO_EARLY');

    const kitchen = await loginAs(env, 'KITCHEN');
    for (const to of ['PREPARING', 'READY', 'SERVED'])
      expect((await transition(env, kitchen, o.id, to)).statusCode).toBe(200);

    const res = await env.app.inject({
      method: 'POST',
      url: '/api/guest/reviews',
      headers: guest.headers,
      payload: { rating: 2, compliments: ['Friendly staff'], comment: 'Food was cold' },
    });
    expect(res.statusCode).toBe(201);
    // Every rating gets the Google link: no review gating.
    expect(json(res).googleReviewUrl).toContain('placeid=ChIJtest123');

    const outbox = await env.ctx.db.select().from(schema.outboxMessages);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.payload.kind).toBe('low_rating');
    expect(outbox[0]!.payload.text).toContain('Food was cold');
    expect(outbox[0]!.recipient).toBe('+923001234567');

    const dup = await env.app.inject({
      method: 'POST',
      url: '/api/guest/reviews',
      headers: guest.headers,
      payload: { rating: 5 },
    });
    expect(dup.statusCode).toBe(409);
  });

  it('publishes only public, positive reviews with first names', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const kitchen = await loginAs(env, 'KITCHEN');
    for (const to of ['PREPARING', 'READY', 'SERVED']) await transition(env, kitchen, o.id, to);
    await env.app.inject({
      method: 'POST',
      url: '/api/guest/reviews',
      headers: guest.headers,
      payload: {
        rating: 5,
        compliments: ['Delicious food'],
        guestName: 'Zainab Khan',
        comment: 'Best karahi in town',
      },
    });
    const pub = json(
      await env.app.inject({ method: 'GET', url: '/api/public/restaurants/ember-and-saffron/reviews' }),
    );
    expect(pub.average).toBe(5);
    expect(pub.reviews[0].guestName).toBe('Zainab');
    expect(pub.reviews[0]).not.toHaveProperty('deviceId');
  });
});

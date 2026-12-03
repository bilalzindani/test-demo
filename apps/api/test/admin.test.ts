import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '../src/db/client';
import { createTestEnv, joinAs, json, loginAs, order, PASSWORD, transition, type TestEnv } from './helpers';

let env: TestEnv;
beforeEach(async () => {
  env = await createTestEnv();
});
afterEach(async () => {
  await env.close();
});

const categoryId = async (env: TestEnv, name: string) =>
  (await env.ctx.db.select().from(schema.menuCategories).where(eq(schema.menuCategories.name, name)))[0]!.id;

describe('US-10 menu management', () => {
  it('creates an item with modifiers that guests can order immediately', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const res = await env.app.inject({
      method: 'POST',
      url: '/api/admin/items',
      headers: manager,
      payload: {
        categoryId: await categoryId(env, 'From the Grill'),
        name: 'Chapli Kebab',
        description: 'Peshawari style',
        price: 90_000,
        prepMinutes: 15,
        spiceLevel: 2,
        tags: ['new'],
        modifierGroups: [
          {
            name: 'Pieces',
            minSelect: 1,
            maxSelect: 1,
            options: [{ name: '2 pcs' }, { name: '4 pcs', priceDelta: 80_000 }],
          },
        ],
      },
    });
    expect(res.statusCode).toBe(201);

    const guest = await joinAs(env);
    const menu = json(
      await env.app.inject({ method: 'GET', url: '/api/guest/menu', headers: guest.headers }),
    );
    const chapli = menu.categories
      .flatMap((c: { items: unknown[] }) => c.items)
      .find((i: { name: string }) => i.name === 'Chapli Kebab');
    expect(chapli.modifierGroups[0].options).toHaveLength(2);
    expect(chapli.isVeg).toBe(false);
  });

  it('PATCH changes only what was sent and audits price changes', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const [kheer] = await env.ctx.db
      .select()
      .from(schema.menuItems)
      .where(eq(schema.menuItems.name, 'Kheer'));
    await env.ctx.db
      .update(schema.menuItems)
      .set({ isAvailable: false })
      .where(eq(schema.menuItems.id, kheer!.id));

    const res = await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/items/${kheer!.id}`,
      headers: manager,
      payload: { price: 50_000 },
    });
    expect(res.statusCode).toBe(200);
    const [after] = await env.ctx.db
      .select()
      .from(schema.menuItems)
      .where(eq(schema.menuItems.id, kheer!.id));
    expect(after!.price).toBe(50_000);
    expect(after!.isAvailable).toBe(false); // untouched
    expect(after!.allergens).toEqual(['dairy', 'nuts']); // untouched

    const [log] = await env.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, 'menu_item.price_changed'));
    expect(log!.data).toMatchObject({ from: 45_000, to: 50_000 });
  });

  it('keeps option ids when an edit resubmits unchanged option groups, so open carts stay valid', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const admin = json(await env.app.inject({ method: 'GET', url: '/api/admin/menu', headers: manager }));
    const karahi = admin.categories
      .flatMap((c: { items: unknown[] }) => c.items)
      .find((i: { name: string }) => i.name === 'Chicken Karahi');
    type Group = {
      name: string;
      minSelect: number;
      maxSelect: number;
      options: { id: string; name: string; priceDelta: number; isAvailable: boolean }[];
    };
    const groups = (karahi.modifierGroups as Group[]).map((g) => ({
      name: g.name,
      minSelect: g.minSelect,
      maxSelect: g.maxSelect,
      options: g.options.map(({ name, priceDelta, isAvailable }) => ({ name, priceDelta, isAvailable })),
    }));
    const optionIds = (gs: Group[]) => gs.flatMap((g) => g.options.map((o) => o.id));
    const before = optionIds(karahi.modifierGroups);

    // What the editor sends: every field, including the untouched groups.
    const res = await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/items/${karahi.id}`,
      headers: manager,
      payload: { price: 190_000, modifierGroups: groups },
    });
    expect(res.statusCode).toBe(200);
    const after = json(await env.app.inject({ method: 'GET', url: '/api/admin/menu', headers: manager }))
      .categories.flatMap((c: { items: unknown[] }) => c.items)
      .find((i: { name: string }) => i.name === 'Chicken Karahi');
    expect(optionIds(after.modifierGroups)).toEqual(before);
    // A price-only edit is one audit entry, not two.
    const logs = await env.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, karahi.id));
    expect(logs.map((l) => l.action)).toEqual(['menu_item.price_changed']);

    // Changing an option does rebuild the groups, and says so.
    groups[0]!.options[1]!.priceDelta = 150_000;
    await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/items/${karahi.id}`,
      headers: manager,
      payload: { modifierGroups: groups },
    });
    const [updated] = await env.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, 'menu_item.updated'));
    expect(updated!.data).toMatchObject({ modifiersReplaced: true });
  });

  it('keeps old orders priced as they were when the menu price changes', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const manager = await loginAs(env, 'MANAGER');
    const [kheer] = await env.ctx.db
      .select()
      .from(schema.menuItems)
      .where(eq(schema.menuItems.name, 'Kheer'));
    await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/items/${kheer!.id}`,
      headers: manager,
      payload: { price: 99_900 },
    });
    const orders = json(
      await env.app.inject({ method: 'GET', url: '/api/staff/orders?scope=today', headers: manager }),
    );
    expect(orders.orders.find((x: { id: string }) => x.id === o.id).subtotal).toBe(45_000);
  });

  it('archives items instead of deleting them, and protects non-empty categories', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const [kheer] = await env.ctx.db
      .select()
      .from(schema.menuItems)
      .where(eq(schema.menuItems.name, 'Kheer'));
    expect(
      (await env.app.inject({ method: 'DELETE', url: `/api/admin/items/${kheer!.id}`, headers: manager }))
        .statusCode,
    ).toBe(204);
    const [archived] = await env.ctx.db
      .select()
      .from(schema.menuItems)
      .where(eq(schema.menuItems.id, kheer!.id));
    expect(archived!.isActive).toBe(false);

    const del = await env.app.inject({
      method: 'DELETE',
      url: `/api/admin/categories/${await categoryId(env, 'Desserts')}`,
      headers: manager,
    });
    expect(del.statusCode).toBe(409);
    expect(json(del).error.code).toBe('CATEGORY_NOT_EMPTY');

    const created = json(
      await env.app.inject({
        method: 'POST',
        url: '/api/admin/categories',
        headers: manager,
        payload: { name: 'Specials', station: 'KITCHEN' },
      }),
    );
    expect(
      (
        await env.app.inject({
          method: 'DELETE',
          url: `/api/admin/categories/${created.category.id}`,
          headers: manager,
        })
      ).statusCode,
    ).toBe(204);
  });

  it('validates availability windows and modifier rules', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const halfWindow = await env.app.inject({
      method: 'POST',
      url: '/api/admin/categories',
      headers: manager,
      payload: { name: 'Brunch', availableFrom: '09:00' },
    });
    expect(halfWindow.statusCode).toBe(400);
    const badGroup = await env.app.inject({
      method: 'POST',
      url: '/api/admin/items',
      headers: manager,
      payload: {
        categoryId: await categoryId(env, 'Desserts'),
        name: 'X',
        price: 100,
        modifierGroups: [{ name: 'Pick', minSelect: 2, maxSelect: 1, options: [{ name: 'a' }] }],
      },
    });
    expect(badGroup.statusCode).toBe(400);
  });
});

describe('US-10 tables and QR', () => {
  it('creates tables with unguessable tokens and rotates them', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const created = json(
      await env.app.inject({
        method: 'POST',
        url: '/api/admin/tables',
        headers: manager,
        payload: { label: 'P1', area: 'Patio', seats: 2 },
      }),
    );
    expect(created.table.qrToken).toMatch(/^[A-Za-z0-9]{22}$/);

    const dup = await env.app.inject({
      method: 'POST',
      url: '/api/admin/tables',
      headers: manager,
      payload: { label: 'P1' },
    });
    expect(json(dup).error.code).toBe('TABLE_LABEL_TAKEN');

    const oldToken = created.table.qrToken;
    const rotated = json(
      await env.app.inject({
        method: 'POST',
        url: `/api/admin/tables/${created.table.id}/rotate-qr`,
        headers: manager,
      }),
    );
    expect(rotated.table.qrToken).not.toBe(oldToken);
    const oldScan = await env.app.inject({
      method: 'POST',
      url: '/api/public/join',
      payload: { qrToken: oldToken, deviceId: 'device-zz-0001' },
    });
    expect(oldScan.statusCode).toBe(404);
    const newScan = await env.app.inject({
      method: 'POST',
      url: '/api/public/join',
      payload: { qrToken: rotated.table.qrToken, deviceId: 'device-zz-0001' },
    });
    expect(newScan.statusCode).toBe(200);
  });
});

describe('US-10 staff management', () => {
  it('lets managers manage staff but never owners', async () => {
    const manager = await loginAs(env, 'MANAGER');
    const mkOwner = await env.app.inject({
      method: 'POST',
      url: '/api/admin/staff',
      headers: manager,
      payload: { name: 'Sneaky', email: 'sneaky@x.test', role: 'OWNER', password: 'long-enough-password' },
    });
    expect(mkOwner.statusCode).toBe(403);

    const waiter = json(
      await env.app.inject({
        method: 'POST',
        url: '/api/admin/staff',
        headers: manager,
        payload: {
          name: 'New Waiter',
          email: 'New.Waiter@ember-saffron.test',
          role: 'WAITER',
          password: 'long-enough-password',
        },
      }),
    );
    expect(waiter.user.email).toBe('new.waiter@ember-saffron.test');
    const login = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'new.waiter@ember-saffron.test', password: 'long-enough-password' },
    });
    expect(login.statusCode).toBe(200);

    const [owner] = await env.ctx.db.select().from(schema.users).where(eq(schema.users.role, 'OWNER'));
    const demote = await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/staff/${owner!.id}`,
      headers: manager,
      payload: { role: 'WAITER' },
    });
    expect(demote.statusCode).toBe(403);

    const dupEmail = await env.app.inject({
      method: 'POST',
      url: '/api/admin/staff',
      headers: manager,
      payload: {
        name: 'Dup',
        email: 'WAITER@ember-saffron.test',
        role: 'WAITER',
        password: 'long-enough-password',
      },
    });
    expect(json(dupEmail).error.code).toBe('EMAIL_TAKEN');
  });

  it('protects the last owner and signs out reset accounts', async () => {
    const owner = await loginAs(env, 'OWNER');
    const [me] = await env.ctx.db.select().from(schema.users).where(eq(schema.users.role, 'OWNER'));
    const self = await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/staff/${me!.id}`,
      headers: owner,
      payload: { isActive: false },
    });
    expect(json(self).error.code).toBe('SELF_CHANGE');

    const waiterSession = await loginAs(env, 'WAITER');
    const [waiter] = await env.ctx.db.select().from(schema.users).where(eq(schema.users.role, 'WAITER'));
    const reset = await env.app.inject({
      method: 'POST',
      url: `/api/admin/staff/${waiter!.id}/reset-password`,
      headers: owner,
      payload: { password: 'brand-new-password' },
    });
    expect(reset.statusCode).toBe(204);
    expect(
      (await env.app.inject({ method: 'GET', url: '/api/auth/me', headers: waiterSession })).statusCode,
    ).toBe(401);
    const oldPw = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'waiter@ember-saffron.test', password: PASSWORD },
    });
    expect(oldPw.statusCode).toBe(401);
  });
});

describe('US-10 settings, reviews, audit', () => {
  it('validates settings, masks secrets in the audit log, and is owner-only to change', async () => {
    const owner = await loginAs(env, 'OWNER');
    const bad = await env.app.inject({
      method: 'PATCH',
      url: '/api/admin/settings',
      headers: owner,
      payload: { timezone: 'Nowhere/City' },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await env.app.inject({
      method: 'PATCH',
      url: '/api/admin/settings',
      headers: owner,
      payload: { wifiPassword: 'new-secret', taxBps: 500, whatsappTo: '+923001112233' },
    });
    expect(json(ok).restaurant).toMatchObject({
      taxBps: 500,
      whatsappTo: '+923001112233',
      wifiPassword: 'new-secret',
    });

    const audit = json(await env.app.inject({ method: 'GET', url: '/api/admin/audit', headers: owner }));
    const entry = audit.entries.find((e: { action: string }) => e.action === 'settings.updated');
    expect(entry.data.wifiPassword).toEqual({ from: '••••', to: '••••' });
    expect(entry.user.name).toBe('Ayesha Malik');

    const manager = await loginAs(env, 'MANAGER');
    expect(
      (
        await env.app.inject({
          method: 'PATCH',
          url: '/api/admin/settings',
          headers: manager,
          payload: { taxBps: 0 },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await env.app.inject({ method: 'GET', url: '/api/admin/settings', headers: manager })).statusCode,
    ).toBe(200);
  });

  it('hides reviews from the public page', async () => {
    const guest = await joinAs(env);
    const o = await order(env, guest, [['Kheer', 1]]);
    const kitchen = await loginAs(env, 'KITCHEN');
    for (const to of ['PREPARING', 'READY', 'SERVED']) await transition(env, kitchen, o.id, to);
    await env.app.inject({
      method: 'POST',
      url: '/api/guest/reviews',
      headers: guest.headers,
      payload: { rating: 5, comment: 'Lovely' },
    });

    const manager = await loginAs(env, 'MANAGER');
    const list = json(await env.app.inject({ method: 'GET', url: '/api/admin/reviews', headers: manager }));
    expect(list.reviews[0].tableLabel).toBe('T1');
    await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/reviews/${list.reviews[0].id}`,
      headers: manager,
      payload: { isPublic: false },
    });
    const pub = json(
      await env.app.inject({ method: 'GET', url: '/api/public/restaurants/ember-and-saffron/reviews' }),
    );
    expect(pub.count).toBe(0);
  });
});

describe('US-10 analytics', () => {
  it('reports revenue, top items, payment mix and kitchen timing for today', async () => {
    const guest = await joinAs(env);
    const o1 = await order(env, guest, [
      ['Chicken Biryani', 2],
      ['Mint Margarita', 1],
    ]); // 1900 + 450 = 2350
    const o2 = await order(env, guest, [['Kheer', 1]]); // 450
    const kitchen = await loginAs(env, 'KITCHEN');
    await transition(env, kitchen, o2.id, 'REJECTED', { reason: 'No milk' });
    for (const to of ['PREPARING', 'READY', 'SERVED']) await transition(env, kitchen, o1.id, to);
    const cashier = await loginAs(env, 'CASHIER');
    // 2350 + 5% (117.5) + 16% (376) = 2843.50
    await env.app.inject({
      method: 'POST',
      url: `/api/staff/sessions/${guest.join.session.id}/payments`,
      headers: cashier,
      payload: { method: 'CASH', amount: 284_350, tip: 10_000 },
    });

    const owner = await loginAs(env, 'OWNER');
    const a = json(await env.app.inject({ method: 'GET', url: '/api/admin/analytics', headers: owner }));
    expect(a.kpis).toMatchObject({
      revenue: 235_000,
      orders: 1,
      avgOrderValue: 235_000,
      itemsSold: 3,
      tips: 10_000,
      cancelledOrders: 1,
      sessions: 1,
    });
    expect(a.kpis.avgPrepMinutes).not.toBeNull();
    expect(a.topItems[0]).toEqual({ name: 'Chicken Biryani', quantity: 2, revenue: 190_000 });
    expect(a.paymentMix).toEqual([{ method: 'CASH', amount: 284_350, count: 1 }]);
    expect(a.byHour).toHaveLength(24);
    expect(a.byHour.reduce((s: number, h: { revenue: number }) => s + h.revenue, 0)).toBe(235_000);
    expect(a.byDay).toHaveLength(1);
  });

  it('exports CSV with spreadsheet-injection protection', async () => {
    const guest = await joinAs(env);
    const biryani = (
      await env.ctx.db.select().from(schema.menuItems).where(eq(schema.menuItems.name, 'Chicken Biryani'))
    )[0]!;
    await env.app.inject({
      method: 'POST',
      url: '/api/guest/orders',
      headers: guest.headers,
      payload: {
        idempotencyKey: 'csv-key-0001',
        guestName: '=HYPERLINK("http://evil")',
        items: [{ menuItemId: biryani.id, quantity: 1 }],
      },
    });
    const owner = await loginAs(env, 'OWNER');
    const res = await env.app.inject({
      method: 'GET',
      url: '/api/admin/analytics/export.csv',
      headers: owner,
    });
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body.split('\n')[0]).toContain('order_number');
    expect(res.body).toContain(`"'=HYPERLINK(""http://evil"")"`);
  });

  it('rejects inverted or oversized ranges', async () => {
    const owner = await loginAs(env, 'OWNER');
    const inv = await env.app.inject({
      method: 'GET',
      url: '/api/admin/analytics?from=2026-05-02&to=2026-05-01',
      headers: owner,
    });
    expect(inv.statusCode).toBe(400);
    const big = await env.app.inject({
      method: 'GET',
      url: '/api/admin/analytics?from=2020-01-01&to=2026-01-01',
      headers: owner,
    });
    expect(big.statusCode).toBe(400);
  });
});

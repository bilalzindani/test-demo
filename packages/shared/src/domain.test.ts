import { describe, expect, it } from 'vitest';
import {
  applyBps,
  canManageRole,
  canTransition,
  categoryPatchSchema,
  computeBill,
  computeLinePrice,
  defaultSelection,
  formatMoney,
  isWithinWindow,
  itemPatchSchema,
  localClock,
  minutesRemaining,
  nextStatuses,
  placeOrderSchema,
  settingsSchema,
  splitEqually,
  suggestEta,
  toMinor,
  validateModifierSelection,
  wifiQrPayload,
  type ModifierGroupDef,
} from './index';

describe('money', () => {
  it('applies basis points with half-up integer rounding', () => {
    expect(applyBps(10_000, 1_600)).toBe(1_600);
    expect(applyBps(12_345, 1_600)).toBe(1_975); // 1975.2
    expect(applyBps(5, 1_000)).toBe(1); // 0.5 rounds up
    expect(applyBps(4, 1_000)).toBe(0); // 0.4 rounds down
    expect(applyBps(0, 1_600)).toBe(0);
  });

  it('rejects non-integer money', () => {
    expect(() => applyBps(10.5, 100)).toThrow(RangeError);
    expect(() => computeLinePrice({ basePrice: 1.2, optionDeltas: [], quantity: 1 })).toThrow(RangeError);
  });

  it('converts major to minor units', () => {
    expect(toMinor('1,250.50', 'PKR')).toBe(125_050);
    expect(toMinor(1500, 'JPY')).toBe(1500);
  });

  it('formats whole amounts without decimals', () => {
    expect(formatMoney(125_000, 'PKR', 'en-US')).toMatch(/1,250$/);
    expect(formatMoney(125_050, 'PKR', 'en-US')).toMatch(/1,250\.50$/);
  });
});

describe('pricing', () => {
  it('computes line price from base and modifier deltas', () => {
    expect(computeLinePrice({ basePrice: 180_000, optionDeltas: [0, 15_000], quantity: 2 })).toEqual({
      unitPrice: 195_000,
      lineTotal: 390_000,
    });
  });

  it('refuses negative unit prices', () => {
    expect(() => computeLinePrice({ basePrice: 100, optionDeltas: [-200], quantity: 1 })).toThrow();
  });

  it('computes a bill ignoring cancelled orders and counting only succeeded payments', () => {
    const bill = computeBill({
      orders: [
        { status: 'SERVED', subtotal: 200_000 },
        { status: 'PREPARING', subtotal: 50_000 },
        { status: 'CANCELLED', subtotal: 999_999 },
        { status: 'REJECTED', subtotal: 999_999 },
      ],
      payments: [
        { status: 'SUCCEEDED', amount: 100_000, tip: 5_000 },
        { status: 'PENDING', amount: 50_000, tip: 0 },
        { status: 'FAILED', amount: 50_000, tip: 0 },
      ],
      taxBps: 1_600,
      serviceBps: 500,
    });
    expect(bill).toEqual({
      subtotal: 250_000,
      serviceCharge: 12_500,
      tax: 40_000,
      total: 302_500,
      paid: 100_000,
      tips: 5_000,
      balance: 202_500,
    });
  });

  it('never reports a negative balance', () => {
    const bill = computeBill({
      orders: [{ status: 'SERVED', subtotal: 1_000 }],
      payments: [{ status: 'SUCCEEDED', amount: 5_000, tip: 0 }],
      taxBps: 0,
      serviceBps: 0,
    });
    expect(bill.balance).toBe(0);
  });

  it('splits a total into shares that sum exactly', () => {
    const shares = splitEqually(100_001, 3);
    expect(shares).toEqual([33_334, 33_334, 33_333]);
    expect(shares.reduce((a, b) => a + b)).toBe(100_001);
  });
});

describe('order state machine', () => {
  const kitchen = { kind: 'staff', role: 'KITCHEN' } as const;
  const waiter = { kind: 'staff', role: 'WAITER' } as const;
  const manager = { kind: 'staff', role: 'MANAGER' } as const;

  it('lets the kitchen accept, reject and finish orders', () => {
    expect(canTransition('PLACED', 'PREPARING', kitchen)).toBe(true);
    expect(canTransition('PLACED', 'REJECTED', kitchen)).toBe(true);
    expect(canTransition('PREPARING', 'READY', kitchen)).toBe(true);
  });

  it('stops waiters from cooking and kitchen from cancelling accepted orders', () => {
    expect(canTransition('PLACED', 'PREPARING', waiter)).toBe(false);
    expect(canTransition('PREPARING', 'CANCELLED', kitchen)).toBe(false);
    expect(canTransition('PREPARING', 'CANCELLED', manager)).toBe(true);
  });

  it('lets only the owning guest cancel, and only while PLACED', () => {
    expect(canTransition('PLACED', 'CANCELLED', { kind: 'guest', ownsOrder: true })).toBe(true);
    expect(canTransition('PLACED', 'CANCELLED', { kind: 'guest', ownsOrder: false })).toBe(false);
    expect(canTransition('PREPARING', 'CANCELLED', { kind: 'guest', ownsOrder: true })).toBe(false);
  });

  it('rejects illegal edges for everyone', () => {
    expect(canTransition('SERVED', 'PLACED', manager)).toBe(false);
    expect(canTransition('PLACED', 'SERVED', manager)).toBe(false);
    expect(canTransition('CANCELLED', 'PREPARING', manager)).toBe(false);
  });

  it('lists next statuses per actor', () => {
    expect(nextStatuses('READY', waiter)).toEqual(['SERVED']);
    expect(nextStatuses('READY', manager)).toEqual(['SERVED', 'CANCELLED']);
  });
});

describe('roles', () => {
  it('stops managers from managing owners', () => {
    expect(canManageRole('MANAGER', 'OWNER')).toBe(false);
    expect(canManageRole('MANAGER', 'WAITER')).toBe(true);
    expect(canManageRole('OWNER', 'OWNER')).toBe(true);
    expect(canManageRole('WAITER', 'KITCHEN')).toBe(false);
  });
});

describe('modifiers', () => {
  const groups: ModifierGroupDef[] = [
    {
      id: 'size',
      name: 'Size',
      minSelect: 1,
      maxSelect: 1,
      options: [
        { id: 'half', name: 'Half', priceDelta: 0, isAvailable: true },
        { id: 'full', name: 'Full', priceDelta: 120_000, isAvailable: true },
      ],
    },
    {
      id: 'extras',
      name: 'Extras',
      minSelect: 0,
      maxSelect: 2,
      options: [
        { id: 'raita', name: 'Raita', priceDelta: 15_000, isAvailable: true },
        { id: 'salad', name: 'Salad', priceDelta: 10_000, isAvailable: true },
        { id: 'naan', name: 'Naan', priceDelta: 8_000, isAvailable: false },
      ],
    },
  ];

  it('accepts a valid selection and snapshots it in group order', () => {
    const r = validateModifierSelection(groups, ['raita', 'full']);
    expect(r).toEqual({
      ok: true,
      selected: [
        { group: 'Size', option: 'Full', priceDelta: 120_000 },
        { group: 'Extras', option: 'Raita', priceDelta: 15_000 },
      ],
    });
  });

  it('enforces required groups', () => {
    const r = validateModifierSelection(groups, ['raita']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('exactly 1');
  });

  it('enforces max selections, availability, existence and duplicates', () => {
    expect(validateModifierSelection(groups, ['half', 'full'])).toMatchObject({
      ok: false,
      code: 'SELECTION_COUNT',
    });
    expect(validateModifierSelection(groups, ['half', 'naan'])).toMatchObject({
      ok: false,
      code: 'OPTION_UNAVAILABLE',
    });
    expect(validateModifierSelection(groups, ['half', 'ghost'])).toMatchObject({
      ok: false,
      code: 'OPTION_NOT_FOUND',
    });
    expect(validateModifierSelection(groups, ['half', 'half'])).toMatchObject({
      ok: false,
      code: 'DUPLICATE_OPTION',
    });
  });

  it('pre-selects required options', () => {
    expect(defaultSelection(groups)).toEqual(['half']);
  });
});

describe('eta', () => {
  it('uses the slowest dish plus capped kitchen load', () => {
    expect(suggestEta([10, 25, 15], 0)).toBe(25);
    expect(suggestEta([10], 3)).toBe(16);
    expect(suggestEta([10], 100)).toBe(40);
    expect(suggestEta([], 0)).toBe(15);
  });

  it('counts down remaining minutes', () => {
    const acceptedAt = new Date('2026-01-01T12:00:00Z');
    expect(minutesRemaining(acceptedAt, 20, new Date('2026-01-01T12:05:30Z'))).toBe(15);
    expect(minutesRemaining(acceptedAt, 20, new Date('2026-01-01T13:00:00Z'))).toBe(0);
  });
});

describe('time', () => {
  it('handles plain and midnight-wrapping windows', () => {
    expect(isWithinWindow(9 * 60, '08:00', '12:00')).toBe(true);
    expect(isWithinWindow(12 * 60, '08:00', '12:00')).toBe(false);
    expect(isWithinWindow(23 * 60, '22:00', '02:00')).toBe(true);
    expect(isWithinWindow(60, '22:00', '02:00')).toBe(true);
    expect(isWithinWindow(3 * 60, '22:00', '02:00')).toBe(false);
    expect(isWithinWindow(3 * 60, null, null)).toBe(true);
  });

  it('reads the wall clock in a timezone', () => {
    // 2026-03-01 20:30 UTC is 01:30 the next day in Karachi (UTC+5)
    expect(localClock(new Date('2026-03-01T20:30:00Z'), 'Asia/Karachi')).toEqual({
      date: '2026-03-02',
      minutes: 90,
    });
  });
});

describe('schemas', () => {
  it('keeps PATCH bodies sparse (no defaults injected)', () => {
    expect(itemPatchSchema.parse({ price: 100 })).toEqual({ price: 100 });
    expect(categoryPatchSchema.parse({ name: 'Grill' })).toEqual({ name: 'Grill' });
  });

  it('requires both ends of an availability window', () => {
    expect(categoryPatchSchema.safeParse({ availableFrom: '08:00' }).success).toBe(false);
    expect(categoryPatchSchema.safeParse({ availableFrom: '08:00', availableTo: '12:00' }).success).toBe(
      true,
    );
  });

  it('defaults option ids and rejects empty carts', () => {
    const parsed = placeOrderSchema.parse({
      idempotencyKey: 'abc12345',
      items: [{ menuItemId: '0b4a4f5e-8d0a-4b55-9d5f-0a3f5d9d6c11', quantity: 1 }],
    });
    expect(parsed.items[0]?.optionIds).toEqual([]);
    expect(placeOrderSchema.safeParse({ idempotencyKey: 'abc12345', items: [] }).success).toBe(false);
  });

  it('normalises empty optional settings to null and validates WhatsApp numbers', () => {
    expect(settingsSchema.parse({ wifiPassword: '', whatsappTo: '' })).toEqual({
      wifiPassword: null,
      whatsappTo: null,
    });
    expect(settingsSchema.safeParse({ whatsappTo: '03001234567' }).success).toBe(false);
    expect(settingsSchema.safeParse({ timezone: 'Mars/Olympus' }).success).toBe(false);
  });
});

describe('wifi qr', () => {
  it('escapes special characters', () => {
    expect(wifiQrPayload('Ember;Guest', 'p:ss')).toBe('WIFI:T:WPA;S:Ember\\;Guest;P:p\\:ss;;');
  });
});

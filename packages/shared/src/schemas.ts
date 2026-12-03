import { z } from 'zod';
import { ALLERGENS, COMPLIMENTS, ITEM_TAGS, PAYMENT_METHODS, REQUEST_TYPES, STATIONS } from './constants';
import { ORDER_STATUSES } from './orders';
import { ROLES } from './roles';
import { isHHMM, isValidTimeZone } from './time';

/** Upper bound on any single price: 10 million in major units. */
const MAX_MINOR = 1_000_000_000;

const minor = z.int().min(0).max(MAX_MINOR);
const hhmm = z.string().refine(isHHMM, 'Use 24-hour HH:MM');
const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional();

// ── Guest ────────────────────────────────────────────────────────────────────

export const joinSchema = z.object({
  qrToken: z.string().regex(/^[A-Za-z0-9]{10,64}$/, 'Invalid QR code'),
  deviceId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Invalid device id'),
});

export const placeOrderSchema = z.object({
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,80}$/),
  guestName: trimmed(40).optional(),
  note: trimmed(300).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.uuid(),
        quantity: z.int().min(1).max(50),
        optionIds: z.array(z.uuid()).max(30).default([]),
        note: trimmed(200).optional(),
      }),
    )
    .min(1, 'Your cart is empty')
    .max(50),
});
export type PlaceOrderInput = z.input<typeof placeOrderSchema>;

export const serviceRequestSchema = z.object({
  type: z.enum(REQUEST_TYPES),
  note: trimmed(200).optional(),
});

export const guestPaymentSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  /** Amount towards the bill. Omit to pay the whole balance. */
  amount: z.int().positive().max(MAX_MINOR).optional(),
  tip: minor.default(0),
});
export type GuestPaymentInput = z.input<typeof guestPaymentSchema>;

export const reviewSchema = z.object({
  rating: z.int().min(1).max(5),
  compliments: z.array(z.enum(COMPLIMENTS)).max(COMPLIMENTS.length).default([]),
  comment: trimmed(1000).optional(),
  guestName: trimmed(40).optional(),
});
export type ReviewInput = z.input<typeof reviewSchema>;

// ── Staff: auth & operations ───────────────────────────────────────────────────

export const loginSchema = z.object({
  email: z.email().max(200),
  password: z.string().min(1).max(200),
});

export const orderTransitionSchema = z.object({
  to: z.enum(ORDER_STATUSES),
  etaMinutes: z.int().min(1).max(240).optional(),
  reason: trimmed(200).optional(),
});

export const orderItemPatchSchema = z.object({ prepared: z.boolean() });

export const requestTransitionSchema = z.object({ to: z.enum(['ACKNOWLEDGED', 'RESOLVED']) });

export const staffPaymentSchema = z.object({
  method: z.enum(['CASH', 'CARD_AT_COUNTER']),
  amount: z.int().positive().max(MAX_MINOR),
  tip: minor.default(0),
});

export const confirmPaymentSchema = z.object({
  amount: z.int().positive().max(MAX_MINOR).optional(),
  tip: minor.optional(),
});

export const closeSessionSchema = z.object({ force: z.boolean().default(false) });

export const availabilitySchema = z.object({ isAvailable: z.boolean() });

export const ordersQuerySchema = z.object({
  scope: z.enum(['active', 'today', 'range']).default('active'),
  status: z.enum(ORDER_STATUSES).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

// ── Staff: management ──────────────────────────────────────────────────────────

const categoryFields = {
  name: z.string().trim().min(1).max(60),
  description: optionalText(300),
  station: z.enum(STATIONS),
  availableFrom: hhmm.nullable().optional(),
  availableTo: hhmm.nullable().optional(),
  isActive: z.boolean(),
  sortOrder: z.int().min(0).max(10_000),
};
const windowRule = (c: { availableFrom?: string | null; availableTo?: string | null }) =>
  c.availableFrom === undefined && c.availableTo === undefined
    ? true
    : Boolean(c.availableFrom) === Boolean(c.availableTo);
const windowMessage = {
  message: 'Set both start and end of the availability window, or neither',
  path: ['availableTo'],
};
export const categorySchema = z
  .object({
    ...categoryFields,
    station: categoryFields.station.default('KITCHEN'),
    isActive: categoryFields.isActive.default(true),
    sortOrder: categoryFields.sortOrder.default(0),
  })
  .refine(windowRule, windowMessage);
/** PATCH bodies have no defaults, so omitted fields stay untouched. */
export const categoryPatchSchema = z.object(categoryFields).partial().refine(windowRule, windowMessage);

export const modifierGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    minSelect: z.int().min(0).max(20),
    maxSelect: z.int().min(1).max(20),
    options: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(60),
          priceDelta: z.int().min(-MAX_MINOR).max(MAX_MINOR).default(0),
          isAvailable: z.boolean().default(true),
        }),
      )
      .min(1)
      .max(30),
  })
  .refine((g) => g.minSelect <= g.maxSelect, {
    message: 'Minimum cannot exceed maximum',
    path: ['minSelect'],
  })
  .refine((g) => g.maxSelect <= g.options.length, {
    message: 'Maximum exceeds number of options',
    path: ['maxSelect'],
  });

const itemFields = {
  categoryId: z.uuid(),
  name: z.string().trim().min(1).max(80),
  description: optionalText(500),
  price: minor,
  imageUrl: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .nullable()
    .optional(),
  isVeg: z.boolean(),
  spiceLevel: z.int().min(0).max(3),
  allergens: z.array(z.enum(ALLERGENS)),
  tags: z.array(z.enum(ITEM_TAGS)),
  prepMinutes: z.int().min(1).max(180),
  isAvailable: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.int().min(0).max(10_000),
  /** When present, replaces all of the item's modifier groups. */
  modifierGroups: z.array(modifierGroupSchema).max(10).optional(),
};
export const itemSchema = z.object({
  ...itemFields,
  isVeg: itemFields.isVeg.default(false),
  spiceLevel: itemFields.spiceLevel.default(0),
  allergens: itemFields.allergens.default([]),
  tags: itemFields.tags.default([]),
  prepMinutes: itemFields.prepMinutes.default(15),
  isAvailable: itemFields.isAvailable.default(true),
  isActive: itemFields.isActive.default(true),
  sortOrder: itemFields.sortOrder.default(0),
});
export const itemPatchSchema = z.object(itemFields).partial();
export type ItemInput = z.input<typeof itemSchema>;

const tableFields = {
  label: z.string().trim().min(1).max(20),
  area: optionalText(40),
  seats: z.int().min(1).max(50),
  isActive: z.boolean(),
  sortOrder: z.int().min(0).max(10_000),
};
export const tableSchema = z.object({
  ...tableFields,
  seats: tableFields.seats.default(4),
  isActive: tableFields.isActive.default(true),
  sortOrder: tableFields.sortOrder.default(0),
});
export const tablePatchSchema = z.object(tableFields).partial();

const password = z.string().min(10, 'Use at least 10 characters').max(200);

export const staffCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(200),
  role: z.enum(ROLES),
  password,
});
export const staffPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
});
export const resetPasswordSchema = z.object({ password });

export const settingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    tagline: optionalText(140),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter ISO currency code'),
    timezone: z.string().refine(isValidTimeZone, 'Unknown timezone'),
    taxBps: z.int().min(0).max(10_000),
    serviceBps: z.int().min(0).max(10_000),
    wifiSsid: optionalText(64),
    wifiPassword: optionalText(64),
    googlePlaceId: optionalText(200),
    whatsappTo: z
      .string()
      .trim()
      .regex(/^\+[1-9]\d{6,14}$/, 'Use international format, e.g. +923001234567')
      .nullable()
      .optional()
      .or(z.literal('').transform(() => null)),
    reportTime: hhmm,
    orderingEnabled: z.boolean(),
    brandColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullable()
      .optional(),
  })
  .partial();
export type SettingsInput = z.input<typeof settingsSchema>;

export const analyticsQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export const reviewPatchSchema = z.object({ isPublic: z.boolean() });

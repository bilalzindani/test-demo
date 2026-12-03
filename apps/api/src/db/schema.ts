import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  REQUEST_STATUSES,
  REQUEST_TYPES,
  ROLES,
  SESSION_STATUSES,
  STATIONS,
  type SelectedModifier,
} from '@tableflow/shared';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const id = () => uuid('id').primaryKey().defaultRandom();
const emptyTextArray = sql`'{}'::text[]`;

export const roleEnum = pgEnum('staff_role', ROLES);
export const stationEnum = pgEnum('station', STATIONS);
export const sessionStatusEnum = pgEnum('session_status', SESSION_STATUSES);
export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);
export const requestTypeEnum = pgEnum('request_type', REQUEST_TYPES);
export const requestStatusEnum = pgEnum('request_status', REQUEST_STATUSES);
export const paymentMethodEnum = pgEnum('payment_method', PAYMENT_METHODS);
export const paymentStatusEnum = pgEnum('payment_status', PAYMENT_STATUSES);
export const outboxStatusEnum = pgEnum('outbox_status', ['PENDING', 'SENT', 'FAILED']);

export const restaurants = pgTable(
  'restaurants',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    tagline: text('tagline'),
    currency: text('currency').notNull().default('PKR'),
    timezone: text('timezone').notNull().default('Asia/Karachi'),
    taxBps: integer('tax_bps').notNull().default(0),
    serviceBps: integer('service_bps').notNull().default(0),
    wifiSsid: text('wifi_ssid'),
    wifiPassword: text('wifi_password'),
    googlePlaceId: text('google_place_id'),
    whatsappTo: text('whatsapp_to'),
    reportTime: text('report_time').notNull().default('23:30'),
    orderingEnabled: boolean('ordering_enabled').notNull().default(true),
    brandColor: text('brand_color'),
    logoUrl: text('logo_url'),
    orderSeq: integer('order_seq').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    check('restaurants_tax_bps_range', sql`${t.taxBps} between 0 and 10000`),
    check('restaurants_service_bps_range', sql`${t.serviceBps} between 0 and 10000`),
    check('restaurants_currency_format', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

export const users = pgTable(
  'users',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: roleEnum('role').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: ts('last_login_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('users_email_unique').on(sql`lower(${t.email})`),
    index('users_restaurant_idx').on(t.restaurantId),
  ],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: ts('expires_at').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (t) => [index('auth_sessions_user_idx').on(t.userId)],
);

export const diningTables = pgTable(
  'dining_tables',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    area: text('area'),
    seats: integer('seats').notNull().default(4),
    qrToken: text('qr_token').notNull().unique(),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('dining_tables_label_unique').on(t.restaurantId, t.label),
    check('dining_tables_seats_range', sql`${t.seats} between 1 and 50`),
  ],
);

export const menuCategories = pgTable(
  'menu_categories',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    station: stationEnum('station').notNull().default('KITCHEN'),
    availableFrom: text('available_from'),
    availableTo: text('available_to'),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('menu_categories_restaurant_idx').on(t.restaurantId, t.sortOrder)],
);

export const menuItems = pgTable(
  'menu_items',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => menuCategories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description'),
    price: integer('price').notNull(),
    imageUrl: text('image_url'),
    isVeg: boolean('is_veg').notNull().default(false),
    spiceLevel: integer('spice_level').notNull().default(0),
    allergens: text('allergens').array().notNull().default(emptyTextArray),
    tags: text('tags').array().notNull().default(emptyTextArray),
    prepMinutes: integer('prep_minutes').notNull().default(15),
    isAvailable: boolean('is_available').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('menu_items_restaurant_idx').on(t.restaurantId),
    index('menu_items_category_idx').on(t.categoryId, t.sortOrder),
    check('menu_items_price_nonneg', sql`${t.price} >= 0`),
    check('menu_items_spice_range', sql`${t.spiceLevel} between 0 and 3`),
    check('menu_items_prep_range', sql`${t.prepMinutes} between 1 and 180`),
  ],
);

export const modifierGroups = pgTable(
  'modifier_groups',
  {
    id: id(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => menuItems.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    minSelect: integer('min_select').notNull().default(0),
    maxSelect: integer('max_select').notNull().default(1),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [
    index('modifier_groups_item_idx').on(t.itemId),
    check(
      'modifier_groups_select_range',
      sql`${t.minSelect} >= 0 and ${t.maxSelect} >= 1 and ${t.minSelect} <= ${t.maxSelect}`,
    ),
  ],
);

export const modifierOptions = pgTable(
  'modifier_options',
  {
    id: id(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => modifierGroups.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    priceDelta: integer('price_delta').notNull().default(0),
    isAvailable: boolean('is_available').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('modifier_options_group_idx').on(t.groupId)],
);

export const diningSessions = pgTable(
  'dining_sessions',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    tableId: uuid('table_id')
      .notNull()
      .references(() => diningTables.id, { onDelete: 'restrict' }),
    status: sessionStatusEnum('status').notNull().default('OPEN'),
    openedAt: ts('opened_at').notNull().defaultNow(),
    closedAt: ts('closed_at'),
    closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    // At most one live session per table: concurrent first scans cannot open two.
    uniqueIndex('dining_sessions_one_live_per_table')
      .on(t.tableId)
      .where(sql`${t.status} <> 'CLOSED'`),
    index('dining_sessions_restaurant_idx').on(t.restaurantId, t.openedAt),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => diningSessions.id, { onDelete: 'cascade' }),
    tableId: uuid('table_id')
      .notNull()
      .references(() => diningTables.id, { onDelete: 'restrict' }),
    number: integer('number').notNull(),
    status: orderStatusEnum('status').notNull().default('PLACED'),
    deviceId: text('device_id').notNull(),
    guestName: text('guest_name'),
    note: text('note'),
    subtotal: integer('subtotal').notNull(),
    etaMinutes: integer('eta_minutes'),
    idempotencyKey: text('idempotency_key').notNull(),
    placedAt: ts('placed_at').notNull().defaultNow(),
    acceptedAt: ts('accepted_at'),
    readyAt: ts('ready_at'),
    servedAt: ts('served_at'),
    cancelledAt: ts('cancelled_at'),
    closedReason: text('closed_reason'),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('orders_idempotency_unique').on(t.sessionId, t.idempotencyKey),
    uniqueIndex('orders_number_unique').on(t.restaurantId, t.number),
    index('orders_restaurant_status_idx').on(t.restaurantId, t.status),
    index('orders_restaurant_placed_idx').on(t.restaurantId, t.placedAt),
    index('orders_session_idx').on(t.sessionId),
    check('orders_subtotal_nonneg', sql`${t.subtotal} >= 0`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: id(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    menuItemId: uuid('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    station: stationEnum('station').notNull().default('KITCHEN'),
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
    modifiers: jsonb('modifiers').$type<SelectedModifier[]>().notNull().default([]),
    note: text('note'),
    lineTotal: integer('line_total').notNull(),
    prepared: boolean('prepared').notNull().default(false),
  },
  (t) => [
    index('order_items_order_idx').on(t.orderId),
    index('order_items_menu_item_idx').on(t.menuItemId),
    check('order_items_quantity_range', sql`${t.quantity} between 1 and 50`),
  ],
);

export const serviceRequests = pgTable(
  'service_requests',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => diningSessions.id, { onDelete: 'cascade' }),
    tableId: uuid('table_id')
      .notNull()
      .references(() => diningTables.id, { onDelete: 'restrict' }),
    type: requestTypeEnum('type').notNull(),
    status: requestStatusEnum('status').notNull().default('OPEN'),
    note: text('note'),
    createdAt: createdAt(),
    acknowledgedAt: ts('acknowledged_at'),
    acknowledgedBy: uuid('acknowledged_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: ts('resolved_at'),
  },
  (t) => [
    // Pressing "Call waiter" twice must not create two open requests.
    uniqueIndex('service_requests_one_open_per_type')
      .on(t.sessionId, t.type)
      .where(sql`${t.status} <> 'RESOLVED'`),
    index('service_requests_restaurant_status_idx').on(t.restaurantId, t.status),
  ],
);

export const payments = pgTable(
  'payments',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => diningSessions.id, { onDelete: 'cascade' }),
    method: paymentMethodEnum('method').notNull(),
    status: paymentStatusEnum('status').notNull().default('PENDING'),
    amount: integer('amount').notNull(),
    tip: integer('tip').notNull().default(0),
    provider: text('provider').notNull().default('manual'),
    providerRef: text('provider_ref'),
    deviceId: text('device_id'),
    createdAt: createdAt(),
    confirmedAt: ts('confirmed_at'),
    confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('payments_provider_ref_unique')
      .on(t.provider, t.providerRef)
      .where(sql`${t.providerRef} is not null`),
    index('payments_session_idx').on(t.sessionId),
    index('payments_restaurant_created_idx').on(t.restaurantId, t.createdAt),
    check('payments_amount_positive', sql`${t.amount} > 0`),
    check('payments_tip_nonneg', sql`${t.tip} >= 0`),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => diningSessions.id, { onDelete: 'cascade' }),
    deviceId: text('device_id').notNull(),
    rating: integer('rating').notNull(),
    compliments: text('compliments').array().notNull().default(emptyTextArray),
    comment: text('comment'),
    guestName: text('guest_name'),
    isPublic: boolean('is_public').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('reviews_one_per_guest_session').on(t.sessionId, t.deviceId),
    index('reviews_restaurant_created_idx').on(t.restaurantId, t.createdAt),
    check('reviews_rating_range', sql`${t.rating} between 1 and 5`),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('audit_logs_restaurant_created_idx').on(t.restaurantId, t.createdAt)],
);

export interface OutboxPayload {
  text: string;
  /** Template parameters, used when a WhatsApp template is configured. */
  params?: string[];
  kind: 'low_rating' | 'daily_report' | 'test';
}

export const outboxMessages = pgTable(
  'outbox_messages',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull().default('whatsapp'),
    recipient: text('recipient').notNull(),
    payload: jsonb('payload').$type<OutboxPayload>().notNull(),
    status: outboxStatusEnum('status').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    availableAt: ts('available_at').notNull().defaultNow(),
    sentAt: ts('sent_at'),
    createdAt: createdAt(),
  },
  (t) => [index('outbox_pending_idx').on(t.status, t.availableAt)],
);

export const reportRuns = pgTable(
  'report_runs',
  {
    id: id(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    reportDate: date('report_date', { mode: 'string' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('report_runs_once_per_day').on(t.restaurantId, t.reportDate)],
);

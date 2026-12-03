# Data Model

PostgreSQL 16. Every id is a `uuid` with default `gen_random_uuid()`. Every timestamp is `timestamptz`. All
money is `integer` **minor units**. Every tenant-owned table has `restaurant_id` with a foreign key and an index.

```mermaid
erDiagram
  restaurants ||--o{ users : employs
  restaurants ||--o{ dining_tables : has
  restaurants ||--o{ menu_categories : has
  menu_categories ||--o{ menu_items : contains
  menu_items ||--o{ modifier_groups : has
  modifier_groups ||--o{ modifier_options : has
  dining_tables ||--o{ dining_sessions : hosts
  dining_sessions ||--o{ orders : has
  orders ||--o{ order_items : contains
  dining_sessions ||--o{ service_requests : raises
  dining_sessions ||--o{ payments : settles
  dining_sessions ||--o{ reviews : receives
  users ||--o{ auth_sessions : holds
  restaurants ||--o{ audit_logs : records
  restaurants ||--o{ outbox_messages : sends
  restaurants ||--o{ report_runs : runs
```

## restaurants
| column | type | notes |
|--------|------|-------|
| slug | text unique | used in public URLs |
| name, tagline | text | |
| currency | char(3) | ISO 4217, e.g. `PKR` |
| timezone | text | IANA, e.g. `Asia/Karachi` |
| tax_bps, service_bps | int | basis points, check 0–10 000 |
| wifi_ssid, wifi_password | text null | |
| google_place_id | text null | builds the Google review link |
| whatsapp_to | text null | E.164 number for alerts and reports |
| report_time | text | `HH:MM` local time, default `23:30` |
| ordering_enabled | bool | pause switch |
| brand_color, logo_url | text null | |
| order_seq | int | per-restaurant ticket counter |

## users
`restaurant_id`, `name`, `email` (unique, lower-cased), `password_hash`, `role` enum
(`OWNER`, `MANAGER`, `KITCHEN`, `WAITER`, `CASHIER`), `is_active`, `last_login_at`.

## auth_sessions
`user_id`, `token_hash` (unique, sha256 hex), `expires_at`, `ip`, `user_agent`.

## dining_tables
`restaurant_id`, `label` (unique per restaurant), `area`, `seats`, `qr_token` (unique, 22-char base62),
`is_active`, `sort_order`.

## menu_categories
`restaurant_id`, `name`, `description`, `station` enum (`KITCHEN`, `BAR`), `available_from` and
`available_to` (`HH:MM`, nullable; a window may wrap midnight), `is_active`, `sort_order`.

## menu_items
`restaurant_id`, `category_id`, `name`, `description`, `price` (minor), `image_url`, `is_veg`,
`spice_level` 0–3, `allergens text[]`, `tags text[]`, `prep_minutes`, `is_available` (sold-out switch),
`is_active` (archived when false), `sort_order`.

## modifier_groups / modifier_options
Groups: `item_id`, `name`, `min_select`, `max_select` (check `0 ≤ min ≤ max`, `max ≥ 1`), `sort_order`.
Options: `group_id`, `name`, `price_delta` (minor, may be 0), `is_available`, `sort_order`.

## dining_sessions
`restaurant_id`, `table_id`, `status` enum (`OPEN`, `BILL_REQUESTED`, `PAID`, `CLOSED`), `opened_at`,
`closed_at`, `closed_by`.
**Partial unique index** `(table_id) WHERE status <> 'CLOSED'` allows one live session per table.

## orders
`restaurant_id`, `session_id`, `table_id`, `number` (per-restaurant sequence), `status` enum (`PLACED`,
`PREPARING`, `READY`, `SERVED`, `REJECTED`, `CANCELLED`), `device_id`, `guest_name`, `note`, `subtotal`,
`eta_minutes`, `idempotency_key`, `placed_at`, `accepted_at`, `ready_at`, `served_at`, `closed_reason`,
`cancelled_at`, `updated_at`.
Unique `(session_id, idempotency_key)`; index `(restaurant_id, status)` and `(restaurant_id, placed_at)`.

## order_items
`order_id`, `menu_item_id` (nullable, set null on delete), `name` (snapshot), `station` (snapshot),
`unit_price` (base plus modifiers, snapshot), `quantity` (check 1–50), `modifiers jsonb`
(`[{group, option, priceDelta}]`), `note`, `line_total`, `prepared` bool.

## service_requests
`restaurant_id`, `session_id`, `table_id`, `type` enum (`CALL_WAITER`, `WATER`, `REQUEST_BILL`), `status`
enum (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`), `note`, `created_at`, `acknowledged_at`, `acknowledged_by`,
`resolved_at`.
Partial unique index `(session_id, type) WHERE status <> 'RESOLVED'` makes the button press idempotent.

## payments
`restaurant_id`, `session_id`, `method` enum (`ONLINE`, `CASH`, `CARD_AT_COUNTER`), `status` enum
(`PENDING`, `SUCCEEDED`, `FAILED`, `CANCELLED`), `amount` (towards the bill), `tip`, `provider`
(`stripe` or `manual`), `provider_ref` (unique when not null), `device_id`, `created_at`, `confirmed_at`,
`confirmed_by`.

## reviews
`restaurant_id`, `session_id`, `device_id`, `rating` 1–5, `compliments text[]`, `comment`, `guest_name`,
`is_public`, `created_at`. Unique `(session_id, device_id)`.

## audit_logs
`restaurant_id`, `user_id`, `action` (e.g. `menu_item.price_changed`), `entity_type`, `entity_id`,
`data jsonb`, `created_at`.

## outbox_messages
`restaurant_id`, `channel` (`whatsapp`), `recipient`, `payload jsonb`, `status` (`PENDING`, `SENT`,
`FAILED`), `attempts`, `last_error`, `available_at`, `sent_at`, `created_at`.
Index `(status, available_at)`.

## report_runs
`restaurant_id`, `report_date` (local date), `created_at`. Unique `(restaurant_id, report_date)`; this
unique constraint is the cross-instance "send once" lock.

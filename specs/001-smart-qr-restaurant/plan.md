# Implementation Plan: Smart QR Restaurant Platform

Links: [spec](./spec.md) · [data model](./data-model.md) · [API contract](./contracts/api.md) ·
[tasks](./tasks.md) · [constitution](../constitution.md)

## 1. Architecture

```mermaid
flowchart LR
  subgraph Clients
    G[Guest phone<br/>/t/:qrToken]
    K[Kitchen display<br/>/kitchen]
    F[Floor / cashier<br/>/floor]
    A[Owner dashboard<br/>/admin]
  end
  subgraph API["API instance (Fastify, stateless, N replicas)"]
    R[REST routes] --> D[(PostgreSQL)]
    R -- "NOTIFY inside tx" --> D
    L[LISTEN tf_events] --> S[SSE hub]
    W[Outbox worker] --> D
    C[Daily-report scheduler] --> D
  end
  G & K & F & A -- HTTPS JSON --> R
  S -- Server-Sent Events --> G & K & F & A
  D -- notifications --> L
  W -- HTTPS --> WA[WhatsApp Cloud API]
  R -- Checkout session --> ST[Stripe]
  ST -- signed webhook --> R
```

One container serves the API at `/api/*` and the built SPA for every other path. Postgres is the only
stateful dependency.

## 2. Technology choices

| Concern | Choice | Why |
|---------|--------|-----|
| Language | TypeScript 6 (strict) end to end | One language; shared domain code between client and server |
| Monorepo | pnpm workspaces | Fast, strict dependency isolation |
| API | Fastify 5 | Fast, mature, first-class hooks, good logging (pino) |
| Validation | Zod 4 | One schema library for client and server |
| DB | PostgreSQL 16 | Transactions, partial unique indexes, `LISTEN/NOTIFY`, `SKIP LOCKED` |
| Data access | Drizzle ORM + `pg` | Typed SQL with no binary engines; SQL migrations under version control |
| Realtime | SSE + Postgres `LISTEN/NOTIFY` | Simpler than WebSockets, works through proxies, scales horizontally |
| Payments | Stripe Checkout behind a `PaymentProvider` port | Hosted PCI scope, signed webhooks; local gateways can be added as adapters |
| Messaging | WhatsApp Cloud API behind a `Notifier` port | What the reel promises; console adapter for development |
| Web | React 19, Vite, React Router 7, TanStack Query 5, Tailwind CSS 4 | Fast builds; Query gives caching and refetch-on-event |
| QR | `qrcode` | Generates SVG QR codes in the browser for print |
| Tests | Vitest (unit and integration against real Postgres), Playwright (E2E) | Constitution VI |
| Packaging | Multi-stage Dockerfile, docker-compose, GitHub Actions CI | Constitution VII |

## 3. Code layout

```
packages/shared/      domain logic used by API and web (pure, unit-tested)
  src/money.ts        minor-unit helpers and formatting
  src/pricing.ts      line price, bill totals (subtotal → service → tax → tips → balance)
  src/orders.ts       order state machine and per-role transition rules
  src/modifiers.ts    modifier selection validation
  src/eta.ts          ETA estimate
  src/roles.ts        roles and permission matrix
  src/schemas.ts      Zod request schemas shared with the client
apps/api/
  src/config.ts       env parsing (fail fast)
  src/db/             Drizzle schema, client, migrations, seed
  src/lib/            errors, auth (scrypt, sessions, guest tokens), events (NOTIFY/LISTEN, SSE hub), audit
  src/modules/        one folder per bounded context: auth, guest, menu, tables, orders, requests,
                      billing, reviews, analytics, staff, settings, notifications, reports
  src/app.ts          Fastify factory (used by server and tests)
  src/server.ts       process entry: listen, workers, graceful shutdown
apps/web/
  src/guest/          guest PWA (menu, cart, tracker, bill, review)
  src/kitchen/        KDS
  src/floor/          waiter and cashier view
  src/admin/          owner dashboard
  src/lib/            api client, SSE client, formatting, i18n-ready strings
e2e/                  Playwright journey tests
```

## 4. Identity and access

### Staff
- `POST /api/auth/login` checks email and password (`scrypt`, N=2^15, r=8, p=1, 16-byte salt,
  timing-safe compare) and creates a row in `auth_sessions` storing **sha256(token)**. The raw token goes in
  cookie `tf_session` (`httpOnly; Secure in production; SameSite=Lax; Path=/`), with a 12-hour sliding expiry.
- Every staff request loads the session with its user and restaurant and rejects inactive users.
- CSRF: cookies are `SameSite=Lax`, mutations require `application/json`, and an `Origin` check runs against
  `APP_ORIGIN` for state-changing methods.
- Login is limited to 10 attempts per IP and per email every 15 minutes.

### Guests
- `POST /api/public/join {qrToken, deviceId}` returns a **guest token**:
  `base64url(payload).base64url(HMAC-SHA256(GUEST_TOKEN_SECRET, payload))`, where the payload is
  `{ s: diningSessionId, r: restaurantId, d: deviceId, iat }` with a 12-hour lifetime.
- The token travels as `Authorization: Bearer`, so no cookie and no CSRF surface. The SSE stream uses the
  same header through a `fetch`-based SSE client.
- Each guest request checks that the session is not `CLOSED`. A closed session returns `409 SESSION_CLOSED`
  and the client silently re-joins with the QR token in its URL (spec US-1.6).

### Role matrix (enforced in `packages/shared/src/roles.ts` and on every route)

| Permission | Owner | Manager | Kitchen | Waiter | Cashier |
|------------|:-----:|:-------:|:-------:|:------:|:-------:|
| View KDS, accept/reject/ready orders | ✓ | ✓ | ✓ | | |
| Mark served | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cancel accepted order | ✓ | ✓ | | | |
| Toggle item sold-out | ✓ | ✓ | ✓ | | |
| Handle service requests | ✓ | ✓ | | ✓ | ✓ |
| Record payments, close tables | ✓ | ✓ | | ✓ | ✓ |
| Edit menu and prices, tables, reviews | ✓ | ✓ | | | |
| View analytics | ✓ | ✓ | | | |
| Manage staff | ✓ | ✓ (not owners) | | | |
| Settings, audit log | ✓ | | | | |

## 5. Domain rules

### Money and bill (pure function `computeBill`)
```
subtotal       = Σ order.subtotal   (orders not REJECTED/CANCELLED)
serviceCharge  = round(subtotal × serviceBps / 10 000)
tax            = round(subtotal × taxBps / 10 000)
total          = subtotal + serviceCharge + tax
paid           = Σ payment.amount   (SUCCEEDED)        // tips tracked separately
balance        = max(total − paid, 0)
```
Rounding is half-up to integer minor units. Tips never reduce the balance.

### Order state machine
```
PLACED ──accept(eta)──▶ PREPARING ──▶ READY ──▶ SERVED
  │ reject(reason)         │ cancel(reason, mgr)  │ cancel(mgr)
  ▼                        ▼                      ▼
REJECTED               CANCELLED              CANCELLED
PLACED ──cancel (guest who placed it, or staff)──▶ CANCELLED
```
Transitions are checked by `canTransition(from, to, actor)` in shared code and atomically in SQL
(`UPDATE ... WHERE id = $1 AND status = $from`) to prevent races between two KDS screens.

### ETA
`suggestEta = max(item.prepMinutes) + min(2 × ordersCurrentlyPreparing, 30)`. The kitchen confirms or
overrides it on accept; the guest then sees `acceptedAt + etaMinutes` as a countdown.

### Dining session lifecycle
`OPEN → BILL_REQUESTED → PAID → CLOSED`. It becomes `PAID` automatically when the balance reaches zero and
returns to `OPEN` when a new order arrives. Only staff move it to `CLOSED`. A partial unique index
guarantees **at most one non-closed session per table**, so concurrent first scans cannot create two.

## 6. Realtime

1. Inside the write transaction the service calls `pg_notify('tf_events', json)`. Postgres delivers it only
   if the transaction commits.
2. Each API instance holds one dedicated `LISTEN tf_events` connection (with auto-reconnect) and forwards
   events to its in-memory SSE hub.
3. The hub routes events to staff connections of the same `restaurantId` and to guest connections of the
   same `diningSessionId`.
4. Events are small invalidation hints: `{type, restaurantId, sessionId?, orderId?}`. Clients map event
   types to TanStack Query keys and refetch.
5. SSE sends a heartbeat comment every 25 s. Clients reconnect with exponential backoff and refetch
   everything on reconnect, which covers any events missed during the gap.

## 7. Payments

```mermaid
sequenceDiagram
  participant G as Guest
  participant API
  participant S as Stripe
  G->>API: POST /guest/payments {method: ONLINE, amount, tip}
  API->>API: validate amount ≤ balance; insert payment(PENDING)
  API->>S: create Checkout Session (metadata: paymentId)
  API-->>G: {checkoutUrl}
  G->>S: pay
  S-->>API: webhook checkout.session.completed (signed)
  API->>API: verify signature; payment → SUCCEEDED; recompute balance; NOTIFY
  S-->>G: redirect /pay/return?payment=:id
  G->>API: GET /guest/payments/:id (poll until SUCCEEDED)
```
For cash or counter payments the guest creates `PENDING` with method `CASH` or `CARD_AT_COUNTER`, and the
bill request appears on the floor. A cashier confirms the actual amount, which marks it `SUCCEEDED`. Staff
can also record a payment directly. When `STRIPE_SECRET_KEY` is not set, online payment is hidden from
guests.

## 8. Notifications and reports

- **Outbox:** domain code inserts `outbox_messages` rows in the same transaction. A worker polls every 2 s
  with `SELECT … FOR UPDATE SKIP LOCKED LIMIT 20`, sends, and on failure retries with exponential backoff
  (attempt n waits 2^n × 10 s, up to 8 attempts) before marking the message `FAILED`.
- **Notifier port:** `WhatsAppCloudNotifier` posts to `graph.facebook.com/{version}/{phoneNumberId}/messages`
  (text, or a template when configured). `ConsoleNotifier` is the development fallback.
- **Daily report:** a ticker runs every minute. For each restaurant whose local time is at or past
  `report_time` and which has no `report_runs` row for that local date, it inserts the row (a unique
  constraint makes this the cross-instance lock), builds the summary and enqueues it to the outbox.

## 9. Errors and API conventions
- JSON everywhere. Errors use `{ "error": { "code": "ITEM_UNAVAILABLE", "message": "…", "details"?: … } }`.
- Zod failures return `400 VALIDATION_ERROR` with the issue list; auth failures return `401`; role failures
  return `403`; missing resources return `404`; state conflicts return `409`.
- Every response carries `x-request-id`.

## 10. Security checklist
Helmet with a strict CSP (self only, plus Stripe redirect), rate limits (global plus login and join),
parameterised SQL only, server-side pricing, tenant scoping in every query, hashed session tokens,
signature-verified webhooks, no secrets in the client bundle, validated config, minimal container user.

## 11. Testing strategy
- `packages/shared`: unit tests for pricing, rounding, state machine, modifiers and ETA.
- `apps/api`: integration tests through `app.inject()` against `tableflow_test`, with a fresh schema per run
  and table truncation between tests. Covers every route group, RBAC denials, tenant isolation, idempotency,
  race-safe transitions, the Stripe webhook (signed with a test secret), the outbox and the daily report.
- `e2e`: Playwright drives the real build: guest orders, the kitchen accepts and finishes, the waiter
  serves, the guest pays cash, the cashier confirms, the guest reviews, and the dashboard reflects it.

## 12. Deployment
- `docker compose up` runs Postgres plus the app. On start the app runs migrations, then optionally seeds
  the demo tenant (`SEED_DEMO=true`).
- Required production env: `DATABASE_URL`, `APP_ORIGIN`, `SESSION_SECRET`, `GUEST_TOKEN_SECRET`. Optional:
  Stripe keys, WhatsApp keys.
- Put the app behind TLS (Caddy, Nginx or a managed load balancer). SSE needs proxy buffering off for
  `/api/*/stream` (the app sends `X-Accel-Buffering: no`).

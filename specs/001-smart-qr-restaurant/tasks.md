# Tasks: Smart QR Restaurant Platform

`[P]` = can run in parallel with its neighbours. Each task lists the spec stories it satisfies.

## Phase 0: Foundation
- [x] T001 Monorepo: pnpm workspaces, TS strict base config, ESLint and Prettier, Vitest
- [x] T002 `packages/shared`: money, pricing, order state machine, modifiers, ETA, roles, Zod schemas, with unit tests
- [x] T003 API skeleton: config (Zod env), Fastify factory, error handler, request ids, helmet, rate limit, health and ready
- [x] T004 Drizzle schema matching `data-model.md`, SQL migration, migrate runner
- [x] T005 Seed script: demo tenant *Ember & Saffron* (menu with modifiers, 12 tables, five staff roles)

## Phase 1: Guest core (US-1 to US-5, US-8)
- [x] T010 Guest token sign and verify; `POST /public/join` with race-safe session open (US-1)
- [x] T011 `GET /guest/menu` with availability windows and sold-out flags (US-2)
- [x] T012 `POST /guest/orders`: server pricing, modifier validation, idempotency, NOTIFY (US-3)
- [x] T013 `GET /guest/session`: orders, bill, requests, payments, ETA suggestion (US-4, US-7)
- [x] T014 Guest cancel while `PLACED` (US-4)
- [x] T015 Service requests, idempotent per type (US-5)
- [x] T016 Reviews with the Google link and low-rating alert enqueued to the outbox (US-8)

## Phase 2: Staff operations (US-6, US-7, US-9)
- [x] T020 Staff auth: scrypt, DB sessions, login rate limit, `me`, logout (US-12)
- [x] T021 RBAC guard and tenant scoping helpers (US-12)
- [x] T022 KDS endpoints: list, transition (atomic compare-and-set), item prepared, sold-out toggle (US-6)
- [x] T023 Floor endpoint, request transitions, session detail (US-9)
- [x] T024 Payments: guest intents, staff record or confirm, auto-`PAID`, close table (US-7)
- [x] T025 `PaymentProvider` port with Stripe Checkout adapter and signed webhook (US-7)

## Phase 3: Realtime (constitution V)
- [x] T030 NOTIFY-in-transaction helper, LISTEN connection with reconnect, SSE hub with routing and heartbeats
- [x] T031 `/guest/stream` and `/staff/stream`

## Phase 4: Management (US-10, US-11)
- [x] T040 Menu CRUD, including replace-all modifier groups and audit of price changes
- [x] T041 Tables CRUD and QR rotation
- [x] T042 Staff CRUD with role guard (managers cannot touch owners), password reset, session revocation
- [x] T043 Settings and the audit log
- [x] T044 Analytics (KPIs, by hour, by day, top items, payment mix, prep time, response time, ratings) and CSV export
- [x] T045 Outbox worker with backoff, WhatsApp Cloud and console notifiers
- [x] T046 Daily-report scheduler (once per local day, cross-instance safe) and send-now

## Phase 5: Web app
- [x] T050 Web foundation: Vite, Tailwind, router, query client, API client, fetch-SSE client, design tokens
- [x] T051 Guest: join, menu (search, filters, sold out), item sheet with modifiers, cart with upsell, place order
- [x] T052 Guest: order tracker with ETA countdown, waiter and water buttons, WiFi card, bill with split, tip and pay, review
- [x] T053 Login and the role-aware app shell
- [x] T054 Kitchen display: columns, timers, sound, ETA on accept, item strike-through, station filter, 86 panel
- [x] T055 Floor: table grid, request queue, ready-to-serve, bill drawer with cash or card record and close table
- [x] T056 Admin: overview with charts, orders, menu editor, tables with QR printing, staff, reviews, settings, audit

## Phase 6: Quality and delivery
- [x] T060 [P] API integration tests per route group, including RBAC and tenant isolation
- [x] T061 [P] Playwright E2E for the full journey
- [x] T062 Dockerfile (multi-stage, non-root), docker-compose, `.env.example`
- [x] T063 GitHub Actions CI: install, typecheck, lint, unit, integration (Postgres service), build, E2E
- [x] T064 README: product overview, architecture, local dev, deploy, configuration

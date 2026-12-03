# Tasks: Smart QR Restaurant Platform

`[P]` = can run in parallel with its neighbours. Each task lists the spec stories it satisfies.

## Phase 0: Foundation
- [ ] T001 Monorepo: pnpm workspaces, TS strict base config, ESLint and Prettier, Vitest
- [ ] T002 `packages/shared`: money, pricing, order state machine, modifiers, ETA, roles, Zod schemas, with unit tests
- [ ] T003 API skeleton: config (Zod env), Fastify factory, error handler, request ids, helmet, rate limit, health and ready
- [ ] T004 Drizzle schema matching `data-model.md`, SQL migration, migrate runner
- [ ] T005 Seed script: demo tenant *Ember & Saffron* (menu with modifiers, 12 tables, five staff roles)

## Phase 1: Guest core (US-1 to US-5, US-8)
- [ ] T010 Guest token sign and verify; `POST /public/join` with race-safe session open (US-1)
- [ ] T011 `GET /guest/menu` with availability windows and sold-out flags (US-2)
- [ ] T012 `POST /guest/orders`: server pricing, modifier validation, idempotency, NOTIFY (US-3)
- [ ] T013 `GET /guest/session`: orders, bill, requests, payments, ETA suggestion (US-4, US-7)
- [ ] T014 Guest cancel while `PLACED` (US-4)
- [ ] T015 Service requests, idempotent per type (US-5)
- [ ] T016 Reviews with the Google link and low-rating alert enqueued to the outbox (US-8)

## Phase 2: Staff operations (US-6, US-7, US-9)
- [ ] T020 Staff auth: scrypt, DB sessions, login rate limit, `me`, logout (US-12)
- [ ] T021 RBAC guard and tenant scoping helpers (US-12)
- [ ] T022 KDS endpoints: list, transition (atomic compare-and-set), item prepared, sold-out toggle (US-6)
- [ ] T023 Floor endpoint, request transitions, session detail (US-9)
- [ ] T024 Payments: guest intents, staff record or confirm, auto-`PAID`, close table (US-7)
- [ ] T025 `PaymentProvider` port with Stripe Checkout adapter and signed webhook (US-7)

## Phase 3: Realtime (constitution V)
- [ ] T030 NOTIFY-in-transaction helper, LISTEN connection with reconnect, SSE hub with routing and heartbeats
- [ ] T031 `/guest/stream` and `/staff/stream`

## Phase 4: Management (US-10, US-11)
- [ ] T040 Menu CRUD, including replace-all modifier groups and audit of price changes
- [ ] T041 Tables CRUD and QR rotation
- [ ] T042 Staff CRUD with role guard (managers cannot touch owners), password reset, session revocation
- [ ] T043 Settings and the audit log
- [ ] T044 Analytics (KPIs, by hour, by day, top items, payment mix, prep time, response time, ratings) and CSV export
- [ ] T045 Outbox worker with backoff, WhatsApp Cloud and console notifiers
- [ ] T046 Daily-report scheduler (once per local day, cross-instance safe) and send-now

## Phase 5: Web app
- [ ] T050 Web foundation: Vite, Tailwind, router, query client, API client, fetch-SSE client, design tokens
- [ ] T051 Guest: join, menu (search, filters, sold out), item sheet with modifiers, cart with upsell, place order
- [ ] T052 Guest: order tracker with ETA countdown, waiter and water buttons, WiFi card, bill with split, tip and pay, review
- [ ] T053 Login and the role-aware app shell
- [ ] T054 Kitchen display: columns, timers, sound, ETA on accept, item strike-through, station filter, 86 panel
- [ ] T055 Floor: table grid, request queue, ready-to-serve, bill drawer with cash or card record and close table
- [ ] T056 Admin: overview with charts, orders, menu editor, tables with QR printing, staff, reviews, settings, audit

## Phase 6: Quality and delivery
- [ ] T060 [P] API integration tests per route group, including RBAC and tenant isolation
- [ ] T061 [P] Playwright E2E for the full journey
- [ ] T062 Dockerfile (multi-stage, non-root), docker-compose, `.env.example`
- [ ] T063 GitHub Actions CI: install, typecheck, lint, unit, integration (Postgres service), build, E2E
- [ ] T064 README: product overview, architecture, local dev, deploy, configuration

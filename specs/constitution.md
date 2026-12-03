# Project Constitution

These principles govern every spec, plan and line of code in this repository. A change that breaks one of
them needs a written exception in the relevant `plan.md`.

## I. Spec first
Work follows the spec-driven loop: **specify → plan → tasks → implement → verify**. Every feature has a
`spec.md` (what and why, user stories, acceptance criteria) before code exists. Requirements trace back to
an ID in `research.md`.

## II. The server is the source of truth
- Clients never send prices, totals, tax or status they are not allowed to set. The server recomputes
  everything from the database.
- Money is stored and computed as **integer minor units** (paisa or cents). Floats never touch money.
- Every write that matters runs in a **database transaction**. Invariants are enforced by constraints
  (unique, check, foreign key) as well as in code.

## III. Secure by default
- Guests are anonymous but **scoped**: a guest token grants access to exactly one dining session.
- Staff use server-side sessions in `httpOnly`, `Secure`, `SameSite=Lax` cookies. Passwords are hashed with
  `scrypt`. Role-based access is checked on every staff route.
- All input is validated with Zod at the edge. Rate limits apply to public endpoints. Security headers and a
  strict CSP are on.
- Every tenant-owned row carries `restaurant_id`, and every query filters by it. Cross-tenant access is a
  test case, not an assumption.

## IV. Reliable side effects
- External calls (WhatsApp, payment providers) never run inside a request transaction. They go through a
  **transactional outbox** with retries and backoff.
- Payment success is accepted **only** from a signature-verified webhook.
- Mutations that a flaky network can repeat (placing orders) take an **idempotency key**.

## V. Real time without lying
Realtime events (Server-Sent Events fed by Postgres `LISTEN/NOTIFY`) are **invalidation hints**. Clients
re-fetch the truth over REST. Losing an event can delay a screen; it can never corrupt it. This also works
across many API instances.

## VI. Tested where it matters
- Pure domain logic (pricing, state machine, validation) has unit tests.
- Every API route is covered by integration tests against a real Postgres.
- The full guest-to-kitchen-to-payment-to-review journey has an end-to-end browser test.
- CI runs typecheck, lint, unit, integration and build on every push.

## VII. Operable
Structured JSON logs with request IDs, `/api/health` and `/api/ready` probes, config validated at boot
(fail fast), graceful shutdown, versioned SQL migrations, and a single container image.

## VIII. Simple, then clever
Prefer boring, well-understood technology. No dependency without a reason. Code is written for the next
developer to read.

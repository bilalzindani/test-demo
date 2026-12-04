# TableFlow: smart QR ordering for restaurants

Guests scan the QR code on their table, browse the menu, order, call a waiter, split and pay the bill and
leave a review, all from their phone with no app to install. Orders land on a kitchen display. Floor staff see
every table, request and payment live. The owner gets a dashboard, WhatsApp alerts and a daily report.

The demo restaurant, **Ember & Saffron** (a coal-fired grill and karahi house in Lahore), is fictional and
seeded automatically.

| Guest phone | Kitchen display | Floor | Owner dashboard |
| --- | --- | --- | --- |
| `/t/<table QR token>` | `/kitchen` | `/floor` | `/admin` |

## What it does

The concept comes from an Instagram reel about digitising a restaurant
([research and transcript](specs/001-smart-qr-restaurant/research.md)). Everything the reel promises is
here. So are the parts a real restaurant needs that the reel skips, plus a set of features to stand out.

**From the reel**

- A unique QR code per table that opens the restaurant's own site in that table's context.
- A digital menu with photos, descriptions, prices, options (half/full, spice level, extras) and dietary tags.
- Cart, order placement and a **live ETA** that counts down as the kitchen works.
- Buttons for *call a waiter*, *water* and *bring the bill*. The WiFi password is one tap away.
- A **kitchen display** (KDS) with New, Cooking and Ready columns, an audible chime, ageing colours and
  per-dish strike-through.
- **Payment three ways**: online (Stripe Checkout), cash at the table, or card at the counter.
- An **owner dashboard** for menu, prices, availability, tables, orders, staff and sales.
- **WhatsApp notifications** and an **automated daily report**.
- One-tap **ratings with compliments**, shown on the site, with a hand-off to the restaurant's Google review
  form.

**Production gaps the reel glosses over**

- **Prank-order protection.** A photographed QR code can't silently order food: the kitchen accepts each
  order, the guest token is tied to the table's current visit, and a leaked code can be rotated in one click.
- **Shared table tab.** Every phone at a table joins one live session and one bill.
- **The server prices everything.** Client prices are ignored, and money is stored in integer minor units.
  Tax and service charge are configurable.
- **Idempotent ordering.** A flaky connection never double-submits an order.
- **Sold out mid-service.** The kitchen switches a dish off and it disappears from every guest's menu at once.
- **Roles.** Owner, manager, kitchen, waiter and cashier each see only what they need. A waiter can't
  change prices, and only a manager can force-close a table.
- **Verified payments.** Online payments only count once Stripe's signed webhook arrives, never on a browser
  redirect.
- **Google's rules.** Every guest is offered the Google review link. Asking only happy guests ("review
  gating") breaks Google's policy, so the app doesn't do it.

**Stand-out extras**

- Split the bill by share or amount, with tips. The balance updates live on every phone.
- Service recovery: a rating of 3★ or lower alerts the manager on WhatsApp while the guest is still there.
- Printable A4 table tent cards with the order QR and a WiFi auto-join QR.
- Time-windowed menus (breakfast until noon) and kitchen/bar stations on the KDS.
- Analytics: sales by hour or day, busiest hours, best sellers, payment mix, kitchen time, waiter response
  time and ratings, with CSV export.
- An audit log of price changes, voids, payments, staff and settings changes.
- Reliable notifications through a transactional outbox with retries.
- Multi-tenant data model, so one deployment can serve many restaurants.

## How it was built: spec-driven development

The brief asked to "follow some kind of framework of Spectrum or something". We read that as
**spec-driven development** (the approach of GitHub's Spec Kit): write down what to build and why, agree on the
rules, then plan, break into tasks and implement, with every requirement traceable back to its source.

| Step | Document |
| --- | --- |
| Research: the reel's transcript, features, gaps and differentiators | [`research.md`](specs/001-smart-qr-restaurant/research.md) |
| Constitution: the non-negotiable engineering principles | [`constitution.md`](specs/constitution.md) |
| Specification: user stories and acceptance criteria | [`spec.md`](specs/001-smart-qr-restaurant/spec.md) |
| Plan: architecture and technology choices | [`plan.md`](specs/001-smart-qr-restaurant/plan.md) |
| Data model and API contract | [`data-model.md`](specs/001-smart-qr-restaurant/data-model.md), [`contracts/api.md`](specs/001-smart-qr-restaurant/contracts/api.md) |
| Tasks: the implementation checklist | [`tasks.md`](specs/001-smart-qr-restaurant/tasks.md) |

Tests are named after the user stories they prove (`US-6 kitchen display and RBAC`, and so on).

## Architecture

```mermaid
flowchart LR
  subgraph Browsers
    G[Guest phone] --- K[Kitchen display]
    F[Floor tablet] --- O[Owner dashboard]
  end
  Browsers -- HTTPS + SSE --> API
  subgraph Server["One container (scale horizontally)"]
    API[Fastify API + static web app]
    W[Workers: outbox sender, daily reports]
  end
  API <--> DB[(PostgreSQL)]
  W <--> DB
  DB -- LISTEN/NOTIFY --> API
  API -- Checkout --> S[Stripe]
  S -- signed webhook --> API
  W --> WA[WhatsApp Cloud API]
```

- **packages/shared**: domain rules shared by server and browser: pricing, the order state machine, ETA,
  modifier validation, permissions and the Zod request schemas.
- **apps/api**: Fastify 5, Drizzle ORM and PostgreSQL 16, bundled with tsup. Realtime uses Server-Sent Events
  fed by Postgres `LISTEN/NOTIFY`, so every instance sees every change. Workers claim outbox rows with
  `SKIP LOCKED`, and migrations take an advisory lock, so several instances can run side by side.
- **apps/web**: React 19, React Router 7, TanStack Query and Tailwind 4, built with Vite. Realtime events
  are treated as hints to refetch, and a full refresh runs on every reconnect, so a dropped connection never
  leaves stale data on screen.

## Run it on your computer

### The easy way: Docker (Windows, Mac or Linux)

You only need [Docker Desktop](https://www.docker.com/products/docker-desktop/) (on Linux, Docker Engine
with the Compose plugin). No Node, no database to install.

1. Install Docker Desktop, open it, and wait until it says it is running.
2. Unzip TableFlow, then start it:
   - **Windows:** double-click `run-with-docker.cmd`.
   - **Mac or Linux:** open a terminal in the folder and run `sh run-with-docker.sh`.
3. The first run downloads and builds everything, which takes a few minutes. Your browser then opens
   <http://localhost:3000>.

The script creates `.env.docker` once, with a random secret for signing guest tokens; keep that file private.

| To... | Run |
| --- | --- |
| Stop (keeps your data) | `docker compose --env-file .env.docker down` |
| Start again | the script again, or `docker compose --env-file .env.docker up -d` |
| Erase all data and start fresh | `docker compose --env-file .env.docker down -v` |
| See the app's log | `docker compose --env-file .env.docker logs -f app` |

If port 3000 is already taken, edit `.env.docker`: set `HOST_PORT=3001` and
`PUBLIC_ORIGIN=http://localhost:3001`, then run the script again.

### Order from your phone

The guest side is meant for phones, and it works on your home network:

1. Connect your phone to the same Wi-Fi as the computer.
2. Find the computer's local IP address: on Windows run `ipconfig` and read *IPv4 Address*; on a Mac run
   `ipconfig getifaddr en0`; on Linux run `hostname -I`. It looks like `192.168.1.23`.
3. On the computer, open `http://<that address>:3000`, sign in as the owner and open **Tables & QR**. The QR
   codes now point at that address: scan one with your phone's camera. You can also open the same address
   on the phone and pick a demo table from the home page.
4. If your computer asks whether to allow Docker through the firewall, allow it on private networks.

Keep the kitchen display (`/kitchen`) and the floor view (`/floor`) open on the computer to watch the order
arrive. Online payment and WhatsApp stay off until you add real keys (see *Connecting the real services*);
paying cash or at the counter works straight away.

**Demo staff logins** (password `ember-demo-2026`, set with `SEED_PASSWORD`):

| Role | Email | Lands on |
| --- | --- | --- |
| Owner | `owner@ember-saffron.test` | Dashboard, settings, staff |
| Manager | `manager@ember-saffron.test` | Dashboard, menu, voids, force-close |
| Kitchen | `kitchen@ember-saffron.test` | Kitchen display |
| Waiter | `waiter@ember-saffron.test` | Floor |
| Cashier | `cashier@ember-saffron.test` | Floor and payments |

### For development

You need Node 22, pnpm 10 (`corepack enable`) and PostgreSQL 16.

```bash
pnpm install
cp .env.example .env          # set GUEST_TOKEN_SECRET; the defaults suit local development
createdb tableflow            # or point DATABASE_URL at any Postgres 16 database
pnpm dev                      # API on :3000, web app with hot reload on http://localhost:5173
```

On first start the API runs its migrations and seeds Ember & Saffron. The home page lists demo tables.

## Tests

| Command | What it covers |
| --- | --- |
| `pnpm test` | Unit tests for the shared domain rules, and API integration tests against a real Postgres (`TEST_DATABASE_URL`, default `postgres://postgres:postgres@localhost:5432/tableflow_test`) |
| `pnpm build && pnpm test:e2e` | Playwright journeys against the production build on a fresh database (`E2E_DATABASE_URL`): a full table visit across four devices, live requests and sold-out updates, and access control |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check` | Static checks |

CI runs all of these, then builds the Docker image ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

## Deploy

The [Dockerfile](Dockerfile) builds one image that serves the API, the realtime stream, the workers and the
web app on port 3000. It runs as a non-root user and applies migrations on boot. Put it behind an https
reverse proxy or load balancer, give it a PostgreSQL 16 database, and set the configuration below.

- Liveness: `GET /api/health`. Readiness (checks the database): `GET /api/ready`.
- Set `TRUST_PROXY=true` behind a proxy, so client IPs (for rate limiting) and https are detected.
- To run several instances, keep `WORKERS_ENABLED=true` everywhere (work is claimed safely) or set it on
  just one.
- Back up the database. It holds everything, including audit history.

### Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `APP_ORIGIN` | yes | Public URL, e.g. `https://dine.example.com`. Must be https in production (localhost is allowed for a trial). Used for CSRF checks and payment return URLs |
| `GUEST_TOKEN_SECRET` | yes | 32+ random characters; signs guest table tokens |
| `TRUST_PROXY` | behind a proxy | Trust `X-Forwarded-*` headers |
| `MIGRATE_ON_BOOT` | | Apply migrations at start-up (on by default in the image) |
| `SEED_DEMO`, `SEED_PASSWORD` | | Seed the fictional demo restaurant into an empty database |
| `DEMO_MODE` | | List demo tables and logins on the landing page. **Never enable for a real restaurant** |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | for online payment | Without them, guests pay cash or at the counter |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME` | for WhatsApp | Without them, messages are written to the server log and still listed in the outbox in *Settings* |
| `WORKERS_ENABLED` | | Run the outbox sender and report scheduler in this instance (default `true`) |
| `LOG_LEVEL`, `PORT`, `HOST` | | Logging and binding |

### Connecting the real services

- **Stripe.** Create a webhook endpoint at `https://<your domain>/api/webhooks/stripe` for
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` and
  `checkout.session.async_payment_failed`. Then set both Stripe variables. Card details never touch this
  server.
- **WhatsApp Cloud API.** Create an app in Meta for Developers and add a phone number. Business-initiated
  messages need an approved template with one body parameter, which you name in `WHATSAPP_TEMPLATE_NAME`.
  The owner enters the number that receives alerts in *Settings*.
- **Google reviews.** In *Settings*, enter the restaurant's Google Place ID. Guests then get a button that
  copies their comment and opens Google's review form.

## Project layout

```
apps/
  api/        Fastify server, Drizzle schema and migrations (drizzle/), workers, integration tests
  web/        React app: guest, kitchen, floor and admin surfaces
packages/
  shared/     Domain rules, schemas and types used by both
e2e/          Playwright journeys and the production-build test server
specs/        Research, constitution, spec, plan, data model, API contract, tasks
```

## Known limits

- Dish photos are https links; there is no image upload or storage service.
- One currency and one tax rate per restaurant; no per-item tax classes.
- No printer integration: the KDS replaces kitchen tickets.
- The data model is multi-tenant, but there is no sign-up flow yet: a new restaurant and its owner account are
  created directly in the database.

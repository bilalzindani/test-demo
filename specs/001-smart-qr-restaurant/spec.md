# Feature Spec 001: Smart QR Restaurant Platform

**Status:** Implemented · **Working product name:** TableFlow · **Demo tenant:** *Ember & Saffron*, a fictional
Lahore-style grill and karahi house (currency PKR, timezone Asia/Karachi).

## Summary
A restaurant puts a unique QR code on every table. Guests scan it to browse the menu, order, track their
food, call a waiter, get the WiFi password, pay (online, cash at the table, or at the counter) and leave a
review. Orders land on a live kitchen display. Waiters get a live floor view. Owners get a dashboard for
menu, tables, staff, orders, sales, reviews and settings, plus WhatsApp alerts and automated daily reports.

## Actors
| Actor | Description |
|-------|-------------|
| Guest | Anonymous diner holding a phone. Identified only by a per-device id and an optional first name |
| Kitchen | Cooks working the kitchen display (KDS) on a tablet or TV |
| Waiter | Floor staff answering calls and serving food |
| Cashier | Takes cash or card payments and closes tables |
| Manager | Runs service: everything above plus menu, tables, cancellations and reviews |
| Owner | Everything, including staff, settings and the audit log |

---

## User stories and acceptance criteria

Priorities: **P1** = the reel's core promise; **P2** = needed for production; **P3** = differentiators.

### US-1 Scan and join a table (P1) · R1, R2, X1, G2
*As a guest, I scan the QR on my table and the restaurant's menu opens for that table.*
1. Each table has a unique, unguessable QR token (at least 128 bits of entropy) that encodes `/t/{token}`.
2. Scanning opens the guest app showing the restaurant name, the table label and the menu, with no login.
3. If the table already has an open session, the guest **joins** it. Otherwise a new session starts.
4. Every device on the same table sees the same orders and the same bill, updated live.
5. An unknown, deactivated or rotated token shows a friendly "This QR code is no longer valid" screen.
6. After the table is closed by staff, a device still on the old session is moved into a fresh session
   the next time it acts, and never sees the previous party's bill.

### US-2 Browse the menu (P1) · R3, X8, X15, G6
1. Categories and items show name, description, price, veg marker, spice level, allergens, prep time and
   tags such as Bestseller or Chef's special.
2. Items the kitchen marked unavailable show as **Sold out** and cannot be added to the cart.
3. Categories with an availability window (for example 08:00–12:00) show only inside that window, in the
   restaurant's timezone.
4. Guests can search by name and filter by *veg only* and *not spicy*.

### US-3 Cart and order (P1) · R4, G3, G4, G5, X14
1. Items with modifier groups (such as Size: Half or Full, or Extras) open a sheet that enforces each
   group's min and max selections.
2. The cart shows line totals, an item note and an order note. Quantities run from 1 to 50 per line.
3. Placing an order sends **only ids, quantities, option ids and notes**. The server recomputes every price
   and rejects unavailable items or options and invalid modifier selections with a clear message.
4. Every placement carries an idempotency key. Retrying the same key returns the original order and never
   creates a duplicate.
5. The cart offers up to three "Complete your meal" suggestions from categories not yet in the cart.
6. Ordering is refused when the restaurant has paused ordering.

### US-4 Track the order (P1) · R5, X2, X3
1. Status runs `PLACED → PREPARING → READY → SERVED`, with `REJECTED` and `CANCELLED` as side exits.
2. Before acceptance the guest sees an estimated wait: the longest item prep time plus kitchen load.
3. When the kitchen accepts, it confirms or adjusts the ETA, and the guest sees a live countdown.
4. A guest can cancel their own order only while it is `PLACED`.
5. Status changes reach every device on the table within about 2 seconds, without a manual refresh.

### US-5 Call a waiter, ask for water, get the WiFi (P1) · R6, R7
1. Buttons for **Call waiter** and **Water** create a service request. Pressing again while one is open
   does not create duplicates; the guest sees "Waiter is on the way" once staff acknowledge.
2. The WiFi network name and password are shown with a copy button when configured.

### US-6 Kitchen display (P1) · R8, X2, X9
1. The KDS shows live columns **New**, **Cooking** and **Ready**, oldest first, each ticket showing table,
   order number, items with modifiers and notes, and an age timer that turns amber and then red.
2. New tickets play a sound. Accepting asks for an ETA with a pre-filled suggestion.
3. Cooks can strike through individual items as they finish them.
4. The KDS can filter by station (Kitchen or Bar).
5. Cooks can toggle an item Sold out without leaving the KDS.

### US-7 Bill and payment (P1) · R9, R10, X4, G8, G9
1. The bill shows every non-cancelled order, subtotal, service charge, tax, tips, amount paid and balance.
2. **Pay online:** the guest pays the full balance or a share (with an equal-split helper), plus an
   optional tip, through a hosted checkout. The payment counts **only** after the provider's signed
   webhook confirms it.
3. **Cash at table** or **Pay at counter:** the guest's choice creates a pending payment and a bill request
   that staff see on the floor view. A cashier confirms the amount received.
4. When the balance reaches zero the session is `PAID`. Staff then clear the table, which closes the session.
5. A guest ordering again after paying reopens the bill.

### US-8 Rate and review (P1) · R14, R15, X5, G10
1. Once at least one order is served, the guest can rate 1–5 stars, tap compliment chips and add an
   optional comment, with one review per guest per session.
2. Every guest, whatever their rating, is offered a button that copies their comment and opens the
   restaurant's Google review form (compliant with Google's policy against review gating).
3. Reviews show on the restaurant's public page (average and recent comments). Managers can hide abusive
   ones.
4. A rating of 3 or below creates an instant WhatsApp alert to the manager and a dashboard alert.

### US-9 Floor view for waiters and cashiers (P1) · R6, R9, R10
1. A live grid of tables shows free, occupied, needs attention (open request), bill requested or paid.
2. A live queue of open requests with age timers supports Acknowledge and Resolve.
3. A "Ready to serve" list lets waiters mark orders as served.
4. Opening a table shows its bill. Cashiers record cash or card payments and close the table.

### US-10 Owner dashboard (P1) · R11, X10
1. **Overview:** today's revenue, orders, average order value, open tables, average rating and average prep
   time; revenue by hour; top items; payment mix. A date range can be chosen. Data exports as CSV.
2. **Menu:** create, edit, reorder and archive categories and items with prices, modifiers, tags, station,
   prep time, image URL and availability window. Toggle availability.
3. **Tables:** create, edit and deactivate tables; rotate QR; print tent cards (menu QR plus WiFi QR).
4. **Orders:** live and historical list with filters; managers can cancel with a reason.
5. **Staff:** invite or create users with roles, deactivate them and reset passwords. Managers cannot
   create or modify owners.
6. **Reviews:** list, filter by rating, hide or show.
7. **Settings:** name, tagline, currency, timezone, tax, service charge, WiFi, Google Place ID, WhatsApp
   number, daily report time, and an ordering on/off switch.
8. **Audit log:** who changed what and when, for prices, cancellations, payments, staff and settings.

### US-11 WhatsApp notifications and automated reports (P2) · R12, R13, X12
1. Configurable alerts go to the owner or manager WhatsApp number for low ratings and an end-of-day report.
2. The daily report (revenue, orders, average order value, top items, rating) sends automatically at the
   configured local time, **exactly once per day** even with several API instances. It can also be sent on
   demand.
3. Delivery goes through an outbox with retries and exponential backoff. Without WhatsApp credentials,
   messages go to the log (dev mode).

### US-12 Security and operations (P2) · G1, G7, constitution III and VII
1. Role matrix enforced server-side (see `plan.md`).
2. Login is rate-limited; sessions can be revoked; deactivating a user kills their sessions.
3. Health and readiness probes, structured logs, graceful shutdown, migrations on deploy.

---

## Non-functional requirements
| Area | Requirement |
|------|-------------|
| Performance | Guest menu payload under 100 KB for 100 items; p95 API latency under 150 ms on modest hardware |
| Realtime | Event-to-screen under 2 s; clients reconnect automatically with backoff |
| Mobile | Guest app is mobile-first and usable one-handed on a 360 px wide screen |
| Accessibility | WCAG 2.1 AA contrast, keyboard-operable, labelled controls |
| Scale | Stateless API; horizontal scaling through Postgres `LISTEN/NOTIFY` fan-out |
| Privacy | No personal data needed from guests; first name optional |

## Out of scope (v1)
Delivery and takeaway, inventory and recipe costing, POS hardware and receipt printers, loyalty programmes,
native mobile apps, managed image upload (image URLs are supported), multi-currency within a tenant.

## Assumptions
- Tax is computed on the food subtotal; the service charge is computed on the subtotal and is not taxed.
  Both rates are configurable per restaurant (basis points). This lives in one pure function.
- Online payment goes through **Stripe Checkout** behind a `PaymentProvider` interface. Local gateways
  (JazzCash, Easypaisa, Safepay) slot in as adapters.
- WhatsApp uses the **Meta WhatsApp Cloud API**. Business-initiated messages outside the 24-hour window
  require approved templates; the adapter supports templates.

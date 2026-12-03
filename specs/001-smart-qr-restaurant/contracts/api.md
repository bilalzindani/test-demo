# API Contract (v1)

Base path `/api`. JSON only. Request schemas are the Zod schemas in `packages/shared/src/schemas.ts`.
Errors use `{ "error": { "code", "message", "details"? } }`.

Auth: **G** = guest bearer token, **S(roles)** = staff cookie with one of the roles, **–** = public.

## Platform
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | – | Liveness: `{status:"ok"}` |
| GET | `/ready` | – | Readiness: checks the DB |

## Guest
| Method | Path | Auth | Body / query | Returns |
|--------|------|------|--------------|---------|
| POST | `/public/join` | – | `{qrToken, deviceId}` | `{token, restaurant, table, session}` |
| GET | `/public/restaurants/:slug/reviews` | – | | `{average, count, reviews[]}` |
| GET | `/guest/menu` | G | | `{categories[{…, items[{…, modifierGroups[{…, options[]}]}]}]}` |
| GET | `/guest/session` | G | | `{session, table, restaurant, orders[], bill, requests[], payments[], myReview, etaSuggestion}` |
| POST | `/guest/orders` | G | `{idempotencyKey, guestName?, note?, items[{menuItemId, quantity, optionIds[], note?}]}` | `201 {order}`, or `200` on idempotent replay |
| POST | `/guest/orders/:id/cancel` | G | | `{order}` |
| POST | `/guest/requests` | G | `{type: CALL_WAITER, WATER or REQUEST_BILL, note?}` | `{request}` |
| POST | `/guest/payments` | G | `{method, amount?, tip?}` | `{payment, checkoutUrl?}` |
| GET | `/guest/payments/:id` | G | | `{payment}` |
| POST | `/guest/reviews` | G | `{rating, compliments[], comment?, guestName?}` | `201 {review, googleReviewUrl?}` |
| GET | `/guest/stream` | G | | `text/event-stream` |

## Staff: auth
| Method | Path | Auth | Body | Returns |
|--------|------|------|------|---------|
| POST | `/auth/login` | – | `{email, password}` | `{user, restaurant}` and sets cookie |
| POST | `/auth/logout` | S(any) | | `204` |
| GET | `/auth/me` | S(any) | | `{user, restaurant}` |

## Staff: operations
| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| GET | `/staff/stream` | any | SSE for the restaurant |
| GET | `/staff/orders?scope=active\|today\|all&status=&from=&to=` | any | Orders with items and table |
| POST | `/staff/orders/:id/transition` | per state machine | `{to, etaMinutes?, reason?}` |
| PATCH | `/staff/order-items/:id` | KITCHEN+ | `{prepared}` |
| GET | `/staff/requests?status=open` | any | Service requests |
| POST | `/staff/requests/:id/transition` | WAITER, CASHIER, MANAGER, OWNER | `{to: ACKNOWLEDGED or RESOLVED}` |
| GET | `/staff/floor` | any | Tables with live session, balance, flags |
| GET | `/staff/sessions/:id` | any | Full bill and history |
| POST | `/staff/sessions/:id/payments` | payment roles | Record `{method: CASH or CARD_AT_COUNTER, amount, tip?}` |
| POST | `/staff/payments/:id/confirm` | payment roles | Confirm a pending cash or counter payment `{amount?, tip?}` |
| POST | `/staff/sessions/:id/close` | payment roles | Clear the table (requires zero balance unless `{force:true}` by a manager) |
| POST | `/staff/menu/items/:id/availability` | KITCHEN+ | `{isAvailable}` |

## Staff: management
| Method | Path | Roles |
|--------|------|-------|
| GET | `/admin/menu` | MANAGER, OWNER, KITCHEN (read) |
| POST/PATCH/DELETE | `/admin/categories[/:id]` | MANAGER, OWNER |
| POST/PATCH/DELETE | `/admin/items[/:id]` | MANAGER, OWNER (body may include `modifierGroups`, which replaces them all) |
| GET/POST/PATCH | `/admin/tables[/:id]` | MANAGER, OWNER |
| POST | `/admin/tables/:id/rotate-qr` | MANAGER, OWNER |
| GET/POST/PATCH | `/admin/staff[/:id]` | MANAGER, OWNER |
| POST | `/admin/staff/:id/reset-password` | MANAGER, OWNER |
| GET/PATCH | `/admin/settings` | OWNER (GET also MANAGER) |
| GET | `/admin/reviews?rating=` | MANAGER, OWNER |
| PATCH | `/admin/reviews/:id` | MANAGER, OWNER `{isPublic}` |
| GET | `/admin/analytics?from=&to=` | MANAGER, OWNER |
| GET | `/admin/analytics/export.csv?from=&to=` | MANAGER, OWNER |
| GET | `/admin/audit?limit=&before=` | OWNER |
| POST | `/admin/reports/daily/send` | OWNER, MANAGER |
| GET | `/admin/outbox` | OWNER |

## Webhooks
| Method | Path | Auth | Handles |
|--------|------|------|---------|
| POST | `/webhooks/stripe` | Stripe signature | `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_failed` |

## SSE event types
`order.created`, `order.updated`, `request.created`, `request.updated`, `session.updated`,
`payment.updated`, `menu.updated`, `review.created`, `table.updated`.
Payload: `{ type, restaurantId, sessionId?, entityId? }`.

import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  guestPaymentSchema,
  joinSchema,
  placeOrderSchema,
  reviewSchema,
  serviceRequestSchema,
  type JoinResponse,
} from '@tableflow/shared';
import { schema } from '../db/client';
import { DEMO_SLUG, DEMO_STAFF } from '../db/seed';
import { guestOf, requireGuest } from '../lib/auth';
import { signGuestToken } from '../lib/crypto';
import { AppError, notFound } from '../lib/errors';
import { openEventStream } from '../lib/events';
import { idParams, parse, slugParams } from '../lib/validate';
import { createGuestPayment } from '../services/billing';
import { loadGuestMenu } from '../services/menu';
import { placeOrder, transitionOrder } from '../services/orders';
import { openServiceRequest } from '../services/requests';
import { publicReviews, submitReview } from '../services/reviews';
import { toPayment, toPublicRestaurant, toRequest, toSession, toTable } from '../services/serializers';
import { findOrOpenSession } from '../services/sessions';
import { loadGuestView } from '../services/views';

export async function publicRoutes(app: FastifyInstance) {
  const { ctx } = app;

  /** Scanning a table QR lands here: join (or open) the table's live session. */
  app.post(
    '/public/join',
    // Per IP, and guests on the venue's Wi-Fi share one: room for a full house scanning at once.
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req): Promise<JoinResponse> => {
      const body = parse(joinSchema, req.body);
      const found = await findOrOpenSession(ctx, body.qrToken);
      if (!found)
        throw new AppError(
          404,
          'QR_INVALID',
          'This QR code is no longer valid. Please ask a member of staff.',
        );
      const { table, restaurant, session } = found;
      return {
        token: signGuestToken(
          { s: session.id, r: restaurant.id, d: body.deviceId },
          ctx.config.GUEST_TOKEN_SECRET,
        ),
        restaurant: toPublicRestaurant(restaurant, ctx),
        table: toTable(table),
        session: toSession(session),
      };
    },
  );

  /** Demo deployments only: lets a visitor pick a table without a printed QR code. */
  app.get('/public/demo', async () => {
    if (!ctx.config.DEMO_MODE) throw notFound('Route');
    const [restaurant] = await ctx.db
      .select()
      .from(schema.restaurants)
      .orderBy(asc(schema.restaurants.createdAt))
      .limit(1);
    if (!restaurant) throw notFound('Restaurant');
    const tables = await ctx.db
      .select({
        label: schema.diningTables.label,
        area: schema.diningTables.area,
        qrToken: schema.diningTables.qrToken,
      })
      .from(schema.diningTables)
      .where(and(eq(schema.diningTables.restaurantId, restaurant.id), eq(schema.diningTables.isActive, true)))
      .orderBy(asc(schema.diningTables.sortOrder))
      .limit(6);
    // The seeded demo restaurant also advertises its staff logins so visitors can try every role.
    const logins =
      restaurant.slug === DEMO_SLUG ? DEMO_STAFF.map(({ role, email, name }) => ({ role, email, name })) : [];
    return {
      restaurant: { name: restaurant.name, tagline: restaurant.tagline, slug: restaurant.slug },
      tables,
      logins,
    };
  });

  app.get('/public/restaurants/:slug/reviews', async (req) => {
    const { slug } = parse(slugParams, req.params);
    const [restaurant] = await ctx.db
      .select({ id: schema.restaurants.id })
      .from(schema.restaurants)
      .where(eq(schema.restaurants.slug, slug));
    if (!restaurant) throw notFound('Restaurant');
    return publicReviews(ctx, restaurant.id);
  });
}

export async function guestRoutes(app: FastifyInstance) {
  const { ctx } = app;
  app.addHook('preHandler', requireGuest);

  app.get('/guest/menu', async (req) => {
    const { restaurant } = guestOf(req);
    return loadGuestMenu(ctx.db, restaurant);
  });

  app.get('/guest/session', async (req) => loadGuestView(ctx, guestOf(req)));

  app.post(
    '/guest/orders',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = parse(placeOrderSchema, req.body);
      const { order, replayed } = await placeOrder(ctx, guestOf(req), body);
      reply.code(replayed ? 200 : 201);
      return { order };
    },
  );

  app.post('/guest/orders/:id/cancel', async (req) => {
    const { id } = parse(idParams, req.params);
    const guest = guestOf(req);
    const order = await transitionOrder(ctx, {
      restaurant: guest.restaurant,
      orderId: id,
      to: 'CANCELLED',
      actor: { kind: 'guest', ownsOrder: false },
      actorDeviceId: guest.deviceId,
      guestSessionId: guest.session.id,
    });
    return { order };
  });

  app.post(
    '/guest/requests',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = parse(serviceRequestSchema, req.body);
      const guest = guestOf(req);
      const { request, created } = await openServiceRequest(
        ctx.db,
        guest.restaurant,
        guest.session,
        body.type,
        body.note || null,
      );
      const [table] = await ctx.db
        .select({ label: schema.diningTables.label })
        .from(schema.diningTables)
        .where(eq(schema.diningTables.id, request.tableId));
      reply.code(created ? 201 : 200);
      return { request: toRequest(request, table?.label ?? '') };
    },
  );

  app.post(
    '/guest/payments',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = parse(guestPaymentSchema, req.body);
      const { payment, checkoutUrl } = await createGuestPayment(ctx, guestOf(req), body);
      reply.code(201);
      return { payment: toPayment(payment), checkoutUrl };
    },
  );

  app.get('/guest/payments/:id', async (req) => {
    const { id } = parse(idParams, req.params);
    const guest = guestOf(req);
    const [payment] = await ctx.db
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.id, id), eq(schema.payments.sessionId, guest.session.id)));
    if (!payment) throw notFound('Payment');
    return { payment: toPayment(payment) };
  });

  app.post(
    '/guest/reviews',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = parse(reviewSchema, req.body);
      const result = await submitReview(ctx, guestOf(req), body);
      reply.code(201);
      return result;
    },
  );

  app.get('/guest/stream', async (req, reply) => {
    const { restaurant, session } = guestOf(req);
    openEventStream(req, reply, ctx.hub, {
      kind: 'guest',
      restaurantId: restaurant.id,
      sessionId: session.id,
    });
  });
}

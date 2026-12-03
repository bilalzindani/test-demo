import type { FastifyInstance } from 'fastify';
import { AppError, notFound } from '../lib/errors';
import { applyProviderOutcome } from '../services/billing';
import type { WebhookOutcome } from '../services/payment-provider';

/**
 * Payment provider webhooks. Registered as its own encapsulated plugin so the raw-body
 * JSON parser (needed for signature verification) does not leak into other routes.
 */
export async function webhookRoutes(app: FastifyInstance) {
  const { ctx } = app;
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer', bodyLimit: 512 * 1024 },
    (_req, body, done) => done(null, body),
  );

  app.post('/webhooks/stripe', { config: { rateLimit: false } }, async (req) => {
    const provider = ctx.payments;
    if (!provider || provider.name !== 'stripe') throw notFound('Webhook');
    let outcome: WebhookOutcome;
    try {
      const sig = req.headers['stripe-signature'];
      outcome = provider.parseWebhook(req.body as Buffer, Array.isArray(sig) ? sig[0] : sig);
    } catch (err) {
      req.log.warn({ err }, 'Rejected Stripe webhook');
      throw new AppError(400, 'INVALID_SIGNATURE', 'Webhook signature verification failed.');
    }
    if (outcome.kind === 'ignored') return { received: true };
    const result = await applyProviderOutcome(ctx, outcome);
    req.log.info({ paymentId: outcome.paymentId, kind: outcome.kind, result }, 'Stripe webhook processed');
    return { received: true, result };
  });
}

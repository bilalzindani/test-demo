import Stripe from 'stripe';

export interface CheckoutRequest {
  paymentId: string;
  currency: string;
  /** Amount towards the bill, minor units. */
  amount: number;
  /** Tip, minor units. */
  tip: number;
  description: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  providerRef: string;
  url: string;
}

export type WebhookOutcome =
  | { kind: 'succeeded'; paymentId: string; providerRef: string; amountTotal: number | null }
  | { kind: 'failed'; paymentId: string; providerRef: string }
  | { kind: 'ignored' };

/**
 * Port for online payment gateways. Stripe ships today; JazzCash, Easypaisa or Safepay
 * adapters implement the same two methods.
 */
export interface PaymentProvider {
  readonly name: string;
  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>;
  /** Verifies the signature and maps the event. Throws when the signature is invalid. */
  parseWebhook(rawBody: Buffer, signature: string | undefined): WebhookOutcome;
}

export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe';
  private readonly stripe: Stripe;

  constructor(
    secretKey: string,
    private readonly webhookSecret: string,
  ) {
    this.stripe = new Stripe(secretKey, { maxNetworkRetries: 2, timeout: 15_000 });
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutSession> {
    const currency = req.currency.toLowerCase();
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      {
        quantity: 1,
        price_data: { currency, unit_amount: req.amount, product_data: { name: req.description } },
      },
    ];
    if (req.tip > 0) {
      lineItems.push({
        quantity: 1,
        price_data: { currency, unit_amount: req.tip, product_data: { name: 'Tip for the team' } },
      });
    }
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        line_items: lineItems,
        success_url: req.successUrl,
        cancel_url: req.cancelUrl,
        client_reference_id: req.paymentId,
        metadata: { paymentId: req.paymentId },
        payment_intent_data: { metadata: { paymentId: req.paymentId } },
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      },
      { idempotencyKey: `checkout-${req.paymentId}` },
    );
    if (!session.url) throw new Error('Stripe did not return a checkout URL');
    return { providerRef: session.id, url: session.url };
  }

  parseWebhook(rawBody: Buffer, signature: string | undefined): WebhookOutcome {
    if (!signature) throw new Error('Missing Stripe-Signature header');
    const event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    return mapStripeEvent(event);
  }
}

export function mapStripeEvent(event: Stripe.Event): WebhookOutcome {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const s = event.data.object;
      const paymentId = s.metadata?.paymentId ?? s.client_reference_id;
      // Delayed methods complete with payment_status "unpaid"; wait for async_payment_succeeded.
      if (!paymentId || s.payment_status !== 'paid') return { kind: 'ignored' };
      return { kind: 'succeeded', paymentId, providerRef: s.id, amountTotal: s.amount_total };
    }
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed': {
      const s = event.data.object;
      const paymentId = s.metadata?.paymentId ?? s.client_reference_id;
      return paymentId ? { kind: 'failed', paymentId, providerRef: s.id } : { kind: 'ignored' };
    }
    default:
      return { kind: 'ignored' };
  }
}

import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { AppContext } from '../context';
import type { DbOrTx } from '../db/client';
import { schema } from '../db/client';
import type { OutboxPayload } from '../db/schema';

export interface Notifier {
  readonly name: string;
  send(recipient: string, payload: OutboxPayload): Promise<void>;
}

/** Development fallback: writes messages to the log instead of sending them. */
export class ConsoleNotifier implements Notifier {
  readonly name = 'console';
  constructor(private readonly log: FastifyBaseLogger) {}
  async send(recipient: string, payload: OutboxPayload): Promise<void> {
    this.log.info({ recipient, kind: payload.kind, text: payload.text }, 'Notification (console notifier)');
  }
}

export interface WhatsAppConfig {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
  /** If set, messages are sent as this approved template with the text as its single body parameter. */
  templateName?: string;
  templateLang: string;
}

/**
 * Meta WhatsApp Cloud API. Free-form text only reaches people who messaged the business in the last
 * 24 hours; for unsolicited alerts and reports, configure an approved template.
 */
export class WhatsAppCloudNotifier implements Notifier {
  readonly name = 'whatsapp';
  constructor(
    private readonly cfg: WhatsAppConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  buildBody(recipient: string, payload: OutboxPayload): Record<string, unknown> {
    const to = recipient.replace(/^\+/, '');
    if (this.cfg.templateName) {
      // Template parameters may not contain newlines or tabs.
      const params = payload.params ?? [payload.text.replace(/\s*\n+\s*/g, ' · ').replace(/\t/g, ' ')];
      return {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: this.cfg.templateName,
          language: { code: this.cfg.templateLang },
          components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }],
        },
      };
    }
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: false, body: payload.text },
    };
  }

  async send(recipient: string, payload: OutboxPayload): Promise<void> {
    const url = `https://graph.facebook.com/${this.cfg.apiVersion}/${this.cfg.phoneNumberId}/messages`;
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.cfg.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(this.buildBody(recipient, payload)),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`WhatsApp API ${res.status}: ${body.slice(0, 300)}`);
    }
  }
}

/** Writes a message to the outbox. Call inside the transaction that caused it. */
export async function enqueueMessage(
  db: DbOrTx,
  msg: { restaurantId: string; recipient: string; payload: OutboxPayload; channel?: string },
): Promise<void> {
  await db.insert(schema.outboxMessages).values({
    restaurantId: msg.restaurantId,
    recipient: msg.recipient,
    payload: msg.payload,
    channel: msg.channel ?? 'whatsapp',
  });
}

export const OUTBOX_MAX_ATTEMPTS = 8;
const LEASE_SECONDS = 120;

export function retryDelayMs(attempts: number): number {
  return Math.min(2 ** attempts * 10_000, 6 * 60 * 60 * 1000);
}

/**
 * Claims due messages with SKIP LOCKED and a short lease, sends them outside any transaction,
 * then records the outcome. Safe to run on many instances at once.
 */
export async function processOutboxBatch(
  ctx: AppContext,
  log: FastifyBaseLogger,
  batchSize = 20,
): Promise<number> {
  const claimed = await ctx.db.transaction(async (tx) => {
    const due = await tx
      .select({ id: schema.outboxMessages.id })
      .from(schema.outboxMessages)
      .where(
        and(eq(schema.outboxMessages.status, 'PENDING'), lte(schema.outboxMessages.availableAt, sql`now()`)),
      )
      .orderBy(schema.outboxMessages.availableAt)
      .limit(batchSize)
      .for('update', { skipLocked: true });
    if (due.length === 0) return [];
    return tx
      .update(schema.outboxMessages)
      .set({ availableAt: sql`now() + make_interval(secs => ${LEASE_SECONDS})` })
      .where(
        inArray(
          schema.outboxMessages.id,
          due.map((d) => d.id),
        ),
      )
      .returning();
  });

  for (const msg of claimed) {
    try {
      await ctx.notifier.send(msg.recipient, msg.payload);
      await ctx.db
        .update(schema.outboxMessages)
        .set({ status: 'SENT', sentAt: new Date(), attempts: msg.attempts + 1, lastError: null })
        .where(eq(schema.outboxMessages.id, msg.id));
    } catch (err) {
      const attempts = msg.attempts + 1;
      const failed = attempts >= OUTBOX_MAX_ATTEMPTS;
      log.warn(
        { err, outboxId: msg.id, attempts },
        failed ? 'Outbox message failed permanently' : 'Outbox send failed, will retry',
      );
      await ctx.db
        .update(schema.outboxMessages)
        .set({
          attempts,
          status: failed ? 'FAILED' : 'PENDING',
          lastError: String((err as Error)?.message ?? err).slice(0, 500),
          availableAt: new Date(Date.now() + retryDelayMs(attempts)),
        })
        .where(eq(schema.outboxMessages.id, msg.id));
    }
  }
  return claimed.length;
}

export function startOutboxWorker(
  ctx: AppContext,
  log: FastifyBaseLogger,
  intervalMs = 2_000,
): () => Promise<void> {
  let running: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    if (running) return;
    running = processOutboxBatch(ctx, log)
      .catch((err) => log.error({ err }, 'Outbox worker tick failed'))
      .finally(() => (running = null));
  }, intervalMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await running;
  };
}

import { sql } from 'drizzle-orm';
import { buildApp } from './app';
import { loadConfig } from './config';
import type { AppContext } from './context';
import { createDb } from './db/client';
import { runMigrations } from './db/migrate';
import { seedDemo } from './db/seed';
import { EventHub, startListener } from './lib/events';
import { ConsoleNotifier, WhatsAppCloudNotifier, startOutboxWorker } from './services/notifications';
import { StripePaymentProvider } from './services/payment-provider';
import { startReportScheduler } from './services/reports';

async function main() {
  const config = loadConfig();
  const { db, pool } = createDb(config.DATABASE_URL, config.DATABASE_POOL_MAX);

  const ctx: AppContext = {
    config,
    db,
    pool,
    hub: new EventHub(),
    payments:
      config.STRIPE_SECRET_KEY && config.STRIPE_WEBHOOK_SECRET
        ? new StripePaymentProvider(config.STRIPE_SECRET_KEY, config.STRIPE_WEBHOOK_SECRET)
        : null,
    // Replaced below once the logger exists.
    notifier: undefined as unknown as AppContext['notifier'],
  };

  const app = await buildApp(ctx);
  const log = app.log;
  ctx.notifier =
    config.WHATSAPP_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID
      ? new WhatsAppCloudNotifier({
          token: config.WHATSAPP_TOKEN,
          phoneNumberId: config.WHATSAPP_PHONE_NUMBER_ID,
          apiVersion: config.WHATSAPP_API_VERSION,
          templateLang: config.WHATSAPP_TEMPLATE_LANG,
          ...(config.WHATSAPP_TEMPLATE_NAME ? { templateName: config.WHATSAPP_TEMPLATE_NAME } : {}),
        })
      : new ConsoleNotifier(log);

  if (config.MIGRATE_ON_BOOT) {
    await runMigrations({ db, pool });
    log.info('Database migrations applied');
  }
  if (config.SEED_DEMO) {
    const [{ n } = { n: 0 }] = (await db.execute(sql`select count(*)::int as n from restaurants`)).rows as {
      n: number;
    }[];
    if (n === 0) {
      await seedDemo(db, log);
    }
  }

  log.info(
    { payments: ctx.payments?.name ?? 'none', notifier: ctx.notifier.name },
    'Integrations configured',
  );

  const stoppers: (() => Promise<void>)[] = [startListener(config.DATABASE_URL, ctx.hub, log)];
  if (config.WORKERS_ENABLED) {
    stoppers.push(startOutboxWorker(ctx, log), startReportScheduler(ctx, log));
  }

  await app.listen({ host: config.HOST, port: config.PORT });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info({ signal }, 'Shutting down');
    const force = setTimeout(() => process.exit(1), 15_000);
    force.unref();
    try {
      await app.close();
      await Promise.all(stoppers.map((stop) => stop()));
      await pool.end();
      process.exit(0);
    } catch (err) {
      log.error({ err }, 'Error during shutdown');
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

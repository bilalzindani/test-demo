// Starts the production build (API + built SPA from one process) against a fresh database,
// so every E2E run begins from the same seeded demo restaurant.
// Used by playwright.config.ts as its webServer; run `pnpm build` first.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// pg is a dependency of the API package; resolve it from there (pnpm keeps packages isolated).
const pg = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');

const port = process.env.E2E_PORT ?? '4100';
const url = new URL(
  process.env.E2E_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/tableflow_e2e',
);
const database = url.pathname.slice(1);
if (!/^[a-z0-9_]+$/i.test(database)) throw new Error(`Unsafe E2E database name: ${database}`);

for (const file of ['apps/api/dist/server.js', 'apps/web/dist/index.html']) {
  if (!existsSync(new URL(`../${file}`, import.meta.url))) {
    console.error(`Missing ${file}. Run \`pnpm build\` before the E2E suite.`);
    process.exit(1);
  }
}

const adminUrl = new URL(url);
adminUrl.pathname = '/postgres';
const admin = new pg.Client({ connectionString: adminUrl.toString() });
await admin.connect();
await admin.query(`drop database if exists "${database}" with (force)`);
await admin.query(`create database "${database}"`);
await admin.end();

const server = spawn(process.execPath, ['apps/api/dist/server.js'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    // "test" keeps the build's behaviour but allows a plain-http origin on localhost.
    NODE_ENV: 'test',
    PORT: port,
    HOST: '127.0.0.1',
    LOG_LEVEL: process.env.E2E_LOG_LEVEL ?? 'warn',
    DATABASE_URL: url.toString(),
    APP_ORIGIN: `http://localhost:${port}`,
    GUEST_TOKEN_SECRET: 'e2e-guest-token-secret-not-for-production-use',
    STATIC_DIR: 'apps/web/dist',
    MIGRATE_ON_BOOT: 'true',
    SEED_DEMO: 'true',
    DEMO_MODE: 'true',
    SEED_PASSWORD: 'ember-demo-2026',
    // No payment or WhatsApp keys: the suite covers the cash flow and the outbox, never live providers.
    STRIPE_SECRET_KEY: '',
    STRIPE_WEBHOOK_SECRET: '',
    WHATSAPP_TOKEN: '',
  },
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));

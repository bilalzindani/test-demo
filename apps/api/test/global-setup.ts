import pg from 'pg';
import { createDb } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';

/** Recreates the test schema from the migrations, so tests always run against the real DDL. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/tableflow_test';
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(
    'drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;',
  );
  await admin.end();
  const handle = createDb(url, 2);
  await runMigrations(handle);
  await handle.pool.end();
}

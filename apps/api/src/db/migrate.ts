import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, type DbHandle } from './client';

/** Arbitrary constant: every instance contends for the same advisory lock while migrating. */
const MIGRATION_LOCK_KEY = 727_100_001;

function migrationsFolder(): string {
  if (process.env.MIGRATIONS_DIR) return process.env.MIGRATIONS_DIR;
  const here = path.dirname(fileURLToPath(import.meta.url));
  // src/db → ../../drizzle in dev; dist → ../drizzle in the build.
  return here.endsWith(path.join('src', 'db')) ? path.resolve(here, '../../drizzle') : path.resolve(here, '../drizzle');
}

/** Applies pending migrations under a Postgres advisory lock, so parallel boots are safe. */
export async function runMigrations({ db, pool }: DbHandle): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await migrate(db, { migrationsFolder: migrationsFolder() });
  } finally {
    await client.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => undefined);
    client.release();
  }
}

const isEntry = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isEntry) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const handle = createDb(url, 2);
  runMigrations(handle)
    .then(() => console.log('Migrations applied'))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => handle.pool.end());
}

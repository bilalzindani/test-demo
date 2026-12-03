import { createDb } from '../db/client';
import { runMigrations } from '../db/migrate';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const handle = createDb(url, 2);
try {
  await runMigrations(handle);
  console.log('Migrations applied');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await handle.pool.end();
}

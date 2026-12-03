import { eq } from 'drizzle-orm';
import { createDb, schema } from '../db/client';
import { seedDemo } from '../db/seed';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const { db, pool } = createDb(url, 2);
try {
  const id = await seedDemo(db, { info: (o, m) => console.log(m ?? '', JSON.stringify(o, null, 2)) });
  const tables = await db
    .select({ label: schema.diningTables.label, token: schema.diningTables.qrToken })
    .from(schema.diningTables)
    .where(eq(schema.diningTables.restaurantId, id));
  const origin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
  console.log('\nGuest links (open on a phone or in a browser):');
  for (const t of tables) console.log(`  ${t.label.padEnd(4)} ${origin}/t/${t.token}`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await pool.end();
}

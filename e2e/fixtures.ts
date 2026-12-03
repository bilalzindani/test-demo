import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
  type APIRequestContext,
  devices,
} from '@playwright/test';

export const PASSWORD = process.env.E2E_PASSWORD ?? 'ember-demo-2026';

export const STAFF = {
  owner: 'owner@ember-saffron.test',
  manager: 'manager@ember-saffron.test',
  kitchen: 'kitchen@ember-saffron.test',
  waiter: 'waiter@ember-saffron.test',
  cashier: 'cashier@ember-saffron.test',
} as const;

export interface DemoTable {
  label: string;
  area: string;
  qrToken: string;
}

/** The demo directory lists the seeded tables with their QR tokens (DEMO_MODE only). */
export async function demoTables(request: APIRequestContext): Promise<DemoTable[]> {
  const res = await request.get('/api/public/demo');
  expect(res.ok(), 'the server must run with DEMO_MODE=true and the demo restaurant seeded').toBeTruthy();
  return ((await res.json()) as { tables: DemoTable[] }).tables;
}

export async function table(request: APIRequestContext, label: string): Promise<DemoTable> {
  const t = (await demoTables(request)).find((x) => x.label === label);
  if (!t) throw new Error(`Demo table ${label} not found`);
  return t;
}

/** A guest's phone: its own browser context, as if a stranger scanned the table's QR code. */
export async function guestPhone(
  browser: Browser,
  t: DemoTable,
): Promise<{ context: BrowserContext; page: Page }> {
  const { defaultBrowserType: _ignored, ...phone } = devices['iPhone 13'];
  const context = await browser.newContext({ ...phone });
  const page = await context.newPage();
  await page.goto(`/t/${t.qrToken}`);
  await expect(page.getByRole('heading', { name: 'Ember & Saffron' })).toBeVisible();
  return { context, page };
}

/** A staff device, signed in, landing on its role's home screen. */
export async function staffDevice(
  browser: Browser,
  email: string,
  home: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(`**${home}`);
  return { context, page };
}

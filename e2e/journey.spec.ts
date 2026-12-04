import { expect, test } from '@playwright/test';
import { guestPhone, staffDevice, STAFF, table } from './fixtures';

/**
 * The whole visit, across four devices at once, with every hand-off arriving in real time:
 * scan → order → kitchen → serve → pay in cash → review → clear table → owner dashboard.
 */
test('a table’s visit from QR scan to the owner’s dashboard', async ({ browser, request }) => {
  const t1 = await table(request, 'T1');
  // Unique per run, so the suite can also be pointed at a long-running server (E2E_BASE_URL).
  const comment = `Seekh kebabs were perfect (${Date.now().toString(36)})`;
  const guest = await guestPhone(browser, t1);
  const g = guest.page;

  // ── Guest orders from the menu ──────────────────────────────────────────────
  await g.getByRole('button', { name: 'Add Seekh Kebab (4 pcs)' }).click();
  await g.getByRole('button', { name: 'Add Mint Margarita' }).click();
  await g.getByRole('button', { name: /View order/ }).click();
  await expect(g.getByRole('dialog', { name: 'Your order' })).toBeVisible();
  await g.getByLabel(/Your name/).fill('Sara');
  await g.getByRole('button', { name: 'Send to kitchen' }).click();
  await expect(g.getByText('Waiting for the kitchen to accept')).toBeVisible();

  // ── Kitchen accepts, cooks and calls it ready ───────────────────────────────
  const kitchen = await staffDevice(browser, STAFF.kitchen, '/kitchen');
  const k = kitchen.page;
  const ticket = k.locator('article', { hasText: 'T1' });
  await expect(ticket).toContainText('Seekh Kebab (4 pcs)');
  await ticket.getByRole('button', { name: 'Accept', exact: true }).click();
  // The guest sees the order being cooked, with an ETA, without refreshing.
  await expect(g.getByText(/min/).first()).toBeVisible();
  await ticket.getByRole('button', { name: /Seekh Kebab/ }).click(); // strike through one dish
  await ticket.getByRole('button', { name: /Mark ready/ }).click();
  await expect(g.getByText(/on its way/).first()).toBeVisible();

  // ── Floor serves it ─────────────────────────────────────────────────────────
  const cashier = await staffDevice(browser, STAFF.cashier, '/floor');
  const f = cashier.page;
  await f.locator('li', { hasText: 'T1' }).getByRole('button', { name: 'Served' }).click();

  // ── Guest asks to pay the whole bill in cash ────────────────────────────────
  await g.getByRole('button', { name: /^Bill/ }).click();
  await expect(g.getByText('Left to pay')).toBeVisible();
  await g.getByRole('button', { name: /Request to pay/ }).click();
  await expect(g.getByText('Waiter on the way')).toBeVisible();

  // ── Cashier sees the bill request and confirms the cash ─────────────────────
  await f.getByRole('button', { name: /^Table T1:/ }).click();
  const drawer = f.getByRole('dialog', { name: 'Table T1' });
  await expect(drawer.getByText(/by cash/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Confirm received' }).click();
  await expect(g.getByText('All settled')).toBeVisible();

  // ── Guest leaves a review ───────────────────────────────────────────────────
  await g.getByRole('radio', { name: /5 stars/ }).click();
  await g.getByRole('button', { name: 'Delicious food' }).click();
  await g.getByLabel(/Anything else/).fill(comment);
  await g.getByRole('button', { name: 'Send feedback' }).click();
  await expect(g.getByText('Thank you for the feedback')).toBeVisible();

  // ── Cashier clears the table; the guest's screen closes the visit ───────────
  await drawer.getByRole('button', { name: 'Clear table', exact: true }).click();
  await expect(g.getByText('Thanks for dining with us')).toBeVisible();

  // ── The owner sees the sale and the review ──────────────────────────────────
  const owner = await staffDevice(browser, STAFF.owner, '/admin');
  const a = owner.page;
  await expect(a.getByText('Best sellers')).toBeVisible();
  await expect(a.getByText('Rs 1,500').first()).toBeVisible(); // 1,050 + 450, before tax and service
  await expect(a.getByText('Seekh Kebab (4 pcs)').first()).toBeVisible();
  await a.getByRole('link', { name: 'Reviews' }).click();
  await expect(a.getByText(comment)).toBeVisible();
  await a.getByRole('link', { name: 'Audit log' }).click();
  await expect(a.getByText('Confirmed payment').first()).toBeVisible();

  for (const c of [guest, kitchen, cashier, owner]) await c.context.close();
});

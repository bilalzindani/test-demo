import { expect, test } from '@playwright/test';
import { guestPhone, staffDevice, STAFF, table } from './fixtures';

test('a guest’s call reaches the floor live and is answered', async ({ browser, request }) => {
  const guest = await guestPhone(browser, await table(request, 'T2'));
  const waiter = await staffDevice(browser, STAFF.waiter, '/floor');
  const g = guest.page;
  const f = waiter.page;

  await g.getByRole('button', { name: 'Call a waiter, water or the bill' }).click();
  await g.getByRole('button', { name: /Water, please/ }).click();

  const request_ = f.locator('li', { hasText: 'T2' }).filter({ hasText: /water/i });
  await expect(request_).toBeVisible();
  await request_.getByRole('button', { name: /On my way/ }).click();
  await request_.getByRole('button', { name: /Done/ }).click();
  await expect(f.locator('li', { hasText: 'T2' }).filter({ hasText: /water/i })).toHaveCount(0);

  await guest.context.close();
  await waiter.context.close();
});

test('a dish switched off in the kitchen disappears from guests’ menus immediately', async ({
  browser,
  request,
}) => {
  const guest = await guestPhone(browser, await table(request, 'T3'));
  const kitchen = await staffDevice(browser, STAFF.kitchen, '/kitchen');
  const g = guest.page;
  const k = kitchen.page;
  await expect(g.getByRole('button', { name: 'Add Kheer' })).toBeVisible();

  await k.getByRole('button', { name: 'Sold out' }).click();
  const kheer = k.getByRole('switch', { name: 'Kheer available' });
  await kheer.click();
  await expect(kheer).toHaveAttribute('aria-checked', 'false');

  // No refresh on the guest's phone: the change arrives over the event stream.
  await expect(g.getByRole('button', { name: 'Add Kheer' })).toHaveCount(0);
  await expect(g.getByRole('button', { name: /^Kheer, .*sold out$/ })).toBeVisible();

  await kheer.click(); // back in stock
  await expect(g.getByRole('button', { name: 'Add Kheer' })).toBeVisible();

  await guest.context.close();
  await kitchen.context.close();
});

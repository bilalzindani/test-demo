import { expect, test } from '@playwright/test';
import { PASSWORD, staffDevice, STAFF } from './fixtures';

test('staff screens require a sign-in and return to the page asked for', async ({ page }) => {
  await page.goto('/admin/menu');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fmenu/);
  await page.getByLabel('Email').fill(STAFF.manager);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/menu$/);
});

test('a wrong password is refused without saying which part was wrong', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(STAFF.owner);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/email or password/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('roles only reach their own screens', async ({ browser }) => {
  const kitchen = await staffDevice(browser, STAFF.kitchen, '/kitchen');
  await kitchen.page.goto('/admin');
  await expect(kitchen.page).toHaveURL(/\/kitchen$/);
  await kitchen.context.close();
});

test('an unknown or replaced QR code explains what to do', async ({ page }) => {
  await page.goto('/t/thisIsNotARealTableToken01');
  await expect(page.getByRole('heading', { name: 'This QR code isn’t active' })).toBeVisible();
});

test('the API never serves the app shell for unknown API routes', async ({ request }) => {
  const res = await request.get('/api/does-not-exist');
  expect(res.status()).toBe(404);
  expect(await res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
});

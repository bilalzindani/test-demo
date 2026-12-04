import { expect, test } from '@playwright/test';
import { waitForModel } from './helpers';

test.describe('shop', () => {
  test('home lists the furniture and filters it', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('See it in your room');
    const cards = page.locator('.grid > a');
    expect(await cards.count()).toBeGreaterThanOrEqual(30);

    await page.getByRole('navigation', { name: 'Categories' }).getByRole('link', { name: 'Sofas' }).click();
    await expect(page).toHaveURL(/\/c\/sofas$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Sofas' })).toBeVisible();
    const sofaCount = await cards.count();
    expect(sofaCount).toBeGreaterThanOrEqual(3);
    expect(sofaCount).toBeLessThan(10);

    await page.getByRole('searchbox').fill('flying carpet');
    await expect(cards).toHaveCount(0);
    await expect(page.locator('.empty')).toContainText('Nothing matches');
    await page.getByRole('searchbox').fill('leather');
    await expect(cards.first()).toContainText('Leather');
  });

  test('a catalogue product shows its real size', async ({ page }) => {
    await page.goto('/p/chester-leather-sofa');
    expect(await waitForModel(page)).toContain('W 181 × D 82 × H 71 cm');
    await expect(page.locator('.dims')).toContainText('181 cm');
  });

  test('made-to-measure: changing options rebuilds the 3D model at the new size', async ({ page }) => {
    await page.goto('/p/haven-modular-sofa');
    expect(await waitForModel(page)).toContain('W 220 × D 95 × H 82 cm');
    await expect(page.getByTestId('price')).toHaveText(/1,890/);

    await page.getByRole('button', { name: /^2-seater/ }).click();
    await expect(page).toHaveURL(/size=2-seater/);
    await expect(page.locator('.viewer-truesize')).toContainText('W 180 × D 95');
    await expect(page.getByTestId('price')).toHaveText(/1,590/);

    await page.getByRole('button', { name: /^Chaise on left/ }).click();
    await expect(page.locator('.viewer-truesize')).toContainText('W 180 × D 160');

    // The URL is shareable: reloading keeps the exact configuration.
    await page.reload();
    expect(await waitForModel(page)).toContain('W 180 × D 160');
  });

  test('desktop: “View in your room” gives a QR code for the same configuration', async ({ page }) => {
    await page.goto('/p/haven-modular-sofa?size=4-seater&fabric=velvet-emerald');
    await waitForModel(page);
    await page.getByTestId('view-in-room').first().click();
    const dialog = page.getByRole('dialog', { name: 'See it in your room' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.qr img')).toBeVisible();
    const link = await dialog.getByRole('textbox', { name: 'AR link' }).inputValue();
    expect(link).toMatch(/\/p\/haven-modular-sofa\?/);
    expect(link).toContain('size=4-seater');
    expect(link).toContain('fabric=velvet-emerald');
    expect(link).toContain('ar=1');
    // Running on this computer (localhost): explains how to reach it from a phone.
    await expect(dialog.getByRole('note')).toContainText('only works on this computer');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('fit checker compares the piece with the measured space', async ({ page }) => {
    await page.goto('/p/haven-modular-sofa');
    await waitForModel(page);
    const result = page.locator('.fit-result');
    await page.getByLabel(/Space width/).fill('200');
    await page.getByLabel(/Space depth/).fill('120');
    await expect(result).toContainText('Too big');
    await expect(result).toContainText('20 cm too wide');
    await page.getByLabel(/Space width/).fill('2.5m');
    await expect(result).toContainText('It fits');
  });

  test('units switch between centimetres and inches everywhere', async ({ page }) => {
    await page.goto('/p/chester-leather-sofa');
    await waitForModel(page);
    await page.getByRole('group', { name: 'Units' }).getByRole('button', { name: 'in' }).click();
    await expect(page.locator('.viewer-truesize')).toContainText('W 71¼ × D 32¼ × H 28 in');
    await page.reload();
    await expect(page.locator('.viewer-truesize')).toContainText(' in', { timeout: 60_000 });
  });
});

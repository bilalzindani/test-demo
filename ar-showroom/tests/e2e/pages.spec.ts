import { expect, test } from '@playwright/test';
import { waitForModel } from './helpers';

test.describe('pages', () => {
  test('“How it works” explains every phone and names this device', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How “View in your room” works');
    const table = page.locator('.support-table');
    for (const row of ['Android with Chrome', 'iPhone / iPad', 'Other Android phones', 'Laptop / desktop']) {
      await expect(table).toContainText(row);
    }
    await expect(page.getByText('This device:')).toContainText('No AR camera on this device');
  });

  test('saving a product lists it under Saved, and unsaving removes it', async ({ page }) => {
    await page.goto('/p/chester-leather-sofa');
    await waitForModel(page);
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await save.click();
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('link', { name: 'Saved items: 1' })).toBeVisible();

    await page.getByRole('link', { name: 'Saved items: 1' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Saved' })).toBeVisible();
    const card = page.getByTestId('product-card');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('Chester');

    // Kept across visits.
    await page.reload();
    await expect(card).toHaveCount(1);

    await card.click();
    await page.getByRole('button', { name: 'Saved', exact: true }).click();
    await page.getByRole('link', { name: 'Saved items: 0' }).click();
    await expect(page.locator('.empty')).toContainText('Nothing saved yet');
  });

  test('unknown pages and products say so', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('We couldn’t find that');
    await page.goto('/p/no-such-product');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('We couldn’t find that');
    await expect(page.getByText('This product isn’t in the showroom')).toBeVisible();
    await page.getByRole('link', { name: 'Back to the showroom' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('the embeddable viewer works on its own, for other shops', async ({ page }) => {
    await page.goto('/embed/haven-modular-sofa?size=4-seater');
    await expect(page.locator('.embed__bar')).toContainText('Haven Modular Sofa');
    await expect(page.locator('.embed__bar')).toContainText('true size');
    await expect(page.locator('.embed .viewer-truesize')).toBeVisible({ timeout: 60_000 });
    // No shop header or footer inside someone else's page.
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
    await page.getByRole('button', { name: 'View in your room' }).click();
    const link = await page.getByRole('dialog').getByRole('textbox', { name: 'AR link' }).inputValue();
    expect(link).toContain('size=4-seater');
  });

  test('installable, and keeps working offline for pieces already viewed', async ({ page, context }) => {
    // A Draco-compressed model, so the decoder has to work offline too.
    await page.goto('/p/arched-gilt-mirror');
    await waitForModel(page);
    const manifest = await page.evaluate(async () => {
      const href = document.querySelector('link[rel="manifest"]')!.getAttribute('href')!;
      return (await fetch(href)).json();
    });
    expect(manifest.display).toBe('minimal-ui');
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);

    // Once the service worker is in charge, a visit stores the app, the model and the decoder.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await waitForModel(page);
    await page.waitForFunction(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(r.url);
      return urls.some((u) => u.endsWith('/models/arched-gilt-mirror.glb')) && urls.some((u) => /draco_decoder-.*\.wasm$/.test(u));
    });

    await context.setOffline(true);
    await page.reload();
    expect(await waitForModel(page)).toContain('W 49 × D 2.6 × H 74 cm');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arched Gilt Mirror');
    await context.setOffline(false);
  });

  test('no errors in the console while browsing', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    for (const path of ['/', '/c/rugs', '/p/haven-modular-sofa', '/p/arched-gilt-mirror', '/studio', '/about', '/saved']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    expect(errors).toEqual([]);
  });
});

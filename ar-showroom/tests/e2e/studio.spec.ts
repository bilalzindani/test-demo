import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fixture, toastHost, waitForModel } from './helpers';

/** Real-world size of a GLB file, measured the way an AR viewer would load it. */
async function glbSize(bytes: Buffer): Promise<{ size: THREE.Vector3; min: THREE.Vector3 }> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const box = new THREE.Box3().setFromObject(gltf.scene, true);
  return { size: box.getSize(new THREE.Vector3()), min: box.min.clone() };
}

test.describe('Studio', () => {
  test('a model saved in centimetres is fixed, resized, saved and keeps its real size everywhere', async ({ page }) => {
    await page.goto('/studio');
    await page.getByTestId('studio-file').setInputFiles(fixture('box-in-centimetres.glb'));
    const badge = page.getByTestId('studio-viewer').locator('.viewer-truesize');

    // 90 "metres" tall: the Studio spots the unit mistake and offers the fix.
    await expect(page.getByText(/probably made in centimetres/)).toBeVisible();
    await page.getByRole('button', { name: 'It’s in centimetres' }).click();
    await expect(badge).toHaveText(/W 50 × D 55 × H 90 cm/);
    await expect(page.getByText(/probably made in/)).toBeHidden();
    await expect(page.getByTestId('studio-width')).toHaveValue('50');

    // Turning a quarter swaps width and depth.
    await page.getByRole('button', { name: 'Turn left' }).click();
    await expect(badge).toHaveText(/W 55 × D 50 × H 90 cm/);
    await page.getByRole('button', { name: 'Turn right' }).click();
    await expect(badge).toHaveText(/W 50 × D 55 × H 90 cm/);

    // One measurement sets the rest…
    await page.getByTestId('studio-width').fill('100');
    await page.getByTestId('studio-width').press('Enter');
    await expect(badge).toHaveText(/W 100 × D 110 × H 180 cm/);
    // …or, unlocked, one side alone.
    await page.getByLabel(/Keep proportions/).uncheck();
    await page.getByTestId('studio-height').fill('75');
    await page.getByTestId('studio-height').press('Enter');
    await expect(badge).toHaveText(/W 100 × D 110 × H 75 cm/);
    await expect(page.getByText('Stretched to exact measurements', { exact: false })).toBeVisible();
    // Nonsense sizes are refused.
    await page.getByTestId('studio-depth').fill('0');
    await page.getByTestId('studio-depth').press('Enter');
    await expect(toastHost(page)).toContainText('Enter a size between 1 cm and 20 m');
    await expect(badge).toHaveText(/W 100 × D 110 × H 75 cm/);

    await page.getByLabel('Name').fill('Oak sideboard');
    await page.getByLabel('Category').selectOption({ label: 'Storage' });
    await page.getByLabel(/Price/).fill('849');
    await page.getByTestId('studio-save').click();

    const saved = page.locator('.notice--success');
    await expect(saved).toContainText('Oak sideboard is ready.');
    const mine = page.getByTestId('my-product').filter({ hasText: 'Oak sideboard' });
    await expect(mine).toContainText('W 100 × D 110 × H 75 cm · floor');
    await expect(mine.locator('img')).toHaveAttribute('src', /^data:image\//);

    // The downloadable GLB (for Scene Viewer or another website) is at the same true size, on the floor.
    const [download] = await Promise.all([page.waitForEvent('download'), mine.getByRole('button', { name: 'GLB' }).click()]);
    expect(download.suggestedFilename()).toBe('oak-sideboard.glb');
    const glb = await readFile(await download.path());
    expect(glb.subarray(0, 4).toString('latin1')).toBe('glTF');
    const { size, min } = await glbSize(glb);
    expect(size.x).toBeCloseTo(1.0, 3);
    expect(size.z).toBeCloseTo(1.1, 3);
    expect(size.y).toBeCloseTo(0.75, 3);
    expect(min.y).toBeCloseTo(0, 4);

    // Its product page loads the stored model back at the same size, and survives a reload.
    await saved.getByRole('link', { name: /Open its page/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Oak sideboard' })).toBeVisible();
    expect(await waitForModel(page)).toContain('W 100 × D 110 × H 75 cm');
    await expect(page.getByTestId('price')).toHaveText(/849/);
    await page.reload();
    expect(await waitForModel(page)).toContain('W 100 × D 110 × H 75 cm');

    // Listed in the shop with the other furniture.
    await page.goto('/c/storage');
    const card = page.getByTestId('product-card').filter({ hasText: 'Oak sideboard' });
    await expect(card).toContainText('My product');
  });

  test('glTF with separate files: asks for the missing ones, then loads', async ({ page }) => {
    await page.goto('/studio');
    const input = page.getByTestId('studio-file');
    await input.setInputFiles(fixture('box.gltf'));
    await expect(page.getByRole('alert')).toContainText('weren’t selected: box.bin');

    await input.setInputFiles([fixture('box.gltf'), fixture('box.bin')]);
    await expect(page.getByTestId('studio-viewer').locator('.viewer-truesize')).toHaveText(/W 50 × D 55 × H 90 cm/);
    // Already in metres: nothing to fix.
    await expect(page.getByText(/probably made in/)).toHaveCount(0);
    await expect(page.getByLabel('Name')).toHaveValue('box');
  });

  test('the sample model shows how it works', async ({ page }) => {
    await page.goto('/studio');
    await page.getByRole('button', { name: 'Try a sample' }).click();
    await expect(page.getByTestId('studio-viewer').locator('.viewer-truesize')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByLabel('Name')).toHaveValue('Sample lounge chair');
    await expect(page.getByLabel('Category')).toHaveValue('armchairs');
  });
});

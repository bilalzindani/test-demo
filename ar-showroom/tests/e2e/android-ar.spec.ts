import { expect, test, type Page } from '@playwright/test';
import { WEBXR_MOCK, anchors, arLabels, arText, setPose, toastHost, waitForModel, xr } from './helpers';

/**
 * Live AR on Android (WebXR), on a simulated phone: a room with a floor 1.4 m below the phone and
 * a wall 4.6 m ahead (fixtures/webxr-mock.js).
 */
test.beforeEach(async ({ context }) => {
  await context.addInitScript({ path: WEBXR_MOCK });
});

async function startAR(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitForModel(page);
  await expect(page.locator('.ar-cta__note')).toContainText('Opens your camera');
  const button = page.getByTestId('view-in-room').first();
  await button.scrollIntoViewIfNeeded();
  await button.tap();
  await expect(page.getByTestId('ar-root')).toHaveAttribute('data-active', 'true');
}

test('places a made-to-measure sofa at true size, then moves, turns, adds and measures', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __xr: { surfacesAfterMs: number } }).__xr.surfacesAfterMs = 2500;
  });
  await startAR(page, '/p/haven-modular-sofa');

  // Camera opened straight from the tap, with the features true-to-life placement needs.
  const [request] = await xr<{ userActivation: boolean; required: string[]; optional: string[] }[]>(page, 'x.requests');
  expect(request.userActivation).toBe(true);
  expect(request.required).toContain('hit-test');
  expect(request.optional).toEqual(expect.arrayContaining(['dom-overlay', 'anchors', 'light-estimation']));

  // Scanning: no surface yet, so placing is not possible.
  await expect(page.getByTestId('ar-root')).toContainText('Point your phone at the floor');
  await expect(page.getByTestId('ar-place')).toBeDisabled();

  // Floor found: the sofa follows the reticle, labelled with its real size.
  await expect(page.getByTestId('ar-place')).toBeEnabled({ timeout: 30_000 });
  await expect.poll(() => arLabels(page)).toEqual(expect.arrayContaining(['220 cm', '95 cm', '82 cm']));
  await expect(page.getByText('True size · 100%')).toBeVisible();

  await page.getByTestId('ar-place').tap();
  const card = page.getByTestId('ar-card');
  await expect(card).toContainText('Haven Modular Sofa');
  await expect(card).toContainText('W 220 × D 95 × H 82 cm');

  // Anchored where the centre of the screen meets the floor.
  const expected = await xr<number[]>(page, 'x.castRay(0, 0).point');
  await expect.poll(async () => (await anchors(page)).length).toBe(1);
  const [placed] = await anchors(page);
  expect(placed.y).toBeCloseTo(-1.4, 3);
  expect(Math.hypot(placed.x - expected[0], placed.z - expected[2])).toBeLessThan(0.05);

  // One-finger drag slides it across the floor and re-anchors it.
  const layer = await page.getByTestId('ar-gestures').boundingBox();
  const x0 = layer!.x + layer!.width / 2;
  const y0 = layer!.y + layer!.height * 0.55;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x0 - i * 15, y0);
  await page.mouse.up();
  await expect.poll(async () => (await anchors(page))[0]?.x ?? 0).toBeLessThan(placed.x - 0.2);
  expect((await anchors(page))[0].y).toBeCloseTo(-1.4, 3); // still on the floor

  await card.getByRole('button', { name: 'Turn right' }).tap();

  // A second piece from the sheet.
  await page.getByRole('button', { name: 'Add item' }).tap();
  await page.getByRole('dialog', { name: 'Add another item' }).getByRole('button', { name: /Arc Coffee Table/ }).tap();
  await setPose(page, { pitch: -0.55 });
  await expect(page.getByTestId('ar-place')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('ar-place').tap();
  await expect(card).toContainText('Arc Coffee Table');
  await expect.poll(async () => (await anchors(page)).length).toBe(2);

  // Tape measure between two floor points exactly 1.5 m apart.
  await page.getByRole('button', { name: 'Measure' }).tap();
  await setPose(page, { x: -1, z: 0, yaw: 0, pitch: -0.5 });
  await page.getByRole('button', { name: 'Add point' }).tap();
  await setPose(page, { x: 0.5 });
  await page.getByRole('button', { name: 'Add point' }).tap();
  await expect.poll(() => arLabels(page)).toContain('1.50 m');
  await page.getByRole('button', { name: 'Done' }).tap();

  // Remove the table; the sofa stays.
  await card.getByRole('button', { name: 'Remove' }).tap();
  await expect.poll(async () => (await anchors(page)).length).toBe(1);

  // Leaving AR returns to the product page and frees the session.
  await page.getByRole('button', { name: 'Close AR' }).tap();
  await expect(page.getByTestId('ar-root')).toHaveAttribute('data-active', 'false');
  expect(await xr<boolean>(page, 'x.session === null')).toBe(true);
  await expect(page.getByRole('heading', { level: 1, name: 'Haven Modular Sofa' })).toBeVisible();

  // …and AR can be started again.
  await page.getByTestId('view-in-room').first().tap();
  await expect(page.getByTestId('ar-place')).toBeVisible();
  await page.getByRole('button', { name: 'Close AR' }).tap();
  await expect(page.getByTestId('ar-root')).toHaveAttribute('data-active', 'false');
});

test('wall items only snap to walls, flat against them', async ({ page }) => {
  await startAR(page, '/p/arched-gilt-mirror');
  // Looking at the floor: not a valid surface for a mirror.
  await setPose(page, { pitch: -0.6 });
  await expect(page.getByTestId('ar-root')).toContainText('Point your phone at the wall');
  await expect(page.getByTestId('ar-place')).toBeDisabled();

  // Looking straight at the wall.
  await setPose(page, { pitch: 0.05 });
  await expect(page.getByTestId('ar-place')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('ar-place').tap();
  await expect.poll(async () => (await anchors(page)).length).toBe(1);
  const [a] = await anchors(page);
  expect(a.z).toBeCloseTo(-4.6, 3); // on the wall plane
  await expect(page.getByTestId('ar-card')).toContainText('W 49 × D 2.6 × H 74 cm');
  // Turning is a floor-item action.
  await expect(page.getByTestId('ar-card').getByRole('button', { name: 'Turn right' })).toHaveCount(0);
});

test('a refused camera permission explains what to do', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __xr: { denyCamera: boolean } }).__xr.denyCamera = true;
  });
  await page.goto('/p/haven-modular-sofa');
  await waitForModel(page);
  await page.getByTestId('view-in-room').first().tap();
  await expect(toastHost(page)).toContainText('Camera permission is needed');
  await expect(page.getByTestId('ar-root')).toHaveAttribute('data-active', 'false');
});

test('if AR fails while starting, the camera closes and the page comes back', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __xr: { failHitTest: boolean } }).__xr.failHitTest = true;
  });
  await page.goto('/p/haven-modular-sofa');
  await waitForModel(page);
  await page.getByTestId('view-in-room').first().tap();
  await expect(toastHost(page)).toContainText('AR couldn’t start. Check that “Google Play Services for AR”');
  await expect(page.getByTestId('ar-root')).toHaveAttribute('data-active', 'false');
  expect(await xr<boolean>(page, 'x.session === null')).toBe(true);
  expect(await arText(page)).toBe('');
});

test('the QR link from a computer opens straight into AR with the same options', async ({ page }) => {
  await page.goto('/p/haven-modular-sofa?size=2-seater&fabric=velvet-emerald&ar=1');
  const dialog = page.getByRole('dialog', { name: 'Ready to see it in your room?' });
  await expect(dialog).toBeVisible();
  await expect(page).not.toHaveURL(/ar=1/);
  await dialog.getByRole('button', { name: 'Open camera' }).tap();
  await expect(page.getByTestId('ar-place')).toBeEnabled({ timeout: 30_000 });
  await expect.poll(() => arLabels(page)).toContain('180 cm');
});

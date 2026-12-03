import { expect, test, type Page } from '@playwright/test';
import * as THREE from 'three';
import { fixture, waitForModel } from './helpers';
import { inspectUsdz } from './usdz';

/**
 * iPhone/iPad: AR goes through Apple AR Quick Look with a USDZ made on the device. Chromium stands
 * in for Safari: it reports rel="ar" support, and the AR link's click is recorded instead of
 * followed. The USDZ is then opened here and measured.
 */
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    const supports = DOMTokenList.prototype.supports;
    DOMTokenList.prototype.supports = function (token: string) {
      return token === 'ar' ? true : supports.call(this, token);
    };
    const w = window as unknown as { __quickLook: string[] };
    w.__quickLook = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (this.rel === 'ar') w.__quickLook.push(this.href);
      else click.call(this);
    };
  });
});

interface QuickLookLaunch {
  params: URLSearchParams;
  usdz: ReturnType<typeof inspectUsdz>;
  bytes: Buffer;
}

async function openQuickLook(page: Page): Promise<QuickLookLaunch> {
  await expect(page.locator('.ar-cta__note')).toContainText('Opens your camera');
  await page.getByTestId('view-in-room').first().tap();
  await page.waitForFunction(() => (window as unknown as { __quickLook: string[] }).__quickLook.length > 0, null, { timeout: 90_000 });
  const href = await page.evaluate(() => (window as unknown as { __quickLook: string[] }).__quickLook.at(-1)!);
  const [blobUrl, hash] = href.split('#');
  expect(blobUrl).toMatch(/^blob:/);
  const base64 = await page.evaluate(async (url) => {
    const blob = await (await fetch(url)).blob();
    return new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(blob);
    });
  }, blobUrl);
  const bytes = Buffer.from(base64, 'base64');
  return { params: new URLSearchParams(hash), usdz: inspectUsdz(new Uint8Array(bytes)), bytes };
}

function expectValidUsdz({ usdz, bytes }: QuickLookLaunch, alignment: 'horizontal' | 'vertical'): void {
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK');
  // Apple's USDZ rules: the scene file first, nothing compressed, every file 64-byte aligned.
  expect(usdz.files[0].name).toBe('model.usda');
  for (const f of usdz.files) {
    expect(f.method, f.name).toBe(0);
    expect(f.dataOffset % 64, f.name).toBe(0);
  }
  expect(usdz.model).toContain('metersPerUnit = 1');
  expect(usdz.model).toContain('upAxis = "Y"');
  expect(usdz.model).toContain('preliminary:anchoring:type = "plane"');
  expect(usdz.model).toContain(`preliminary:planeAnchoring:alignment = "${alignment}"`);
}

function sizeOf(box: THREE.Box3): { width: number; height: number; depth: number } {
  const s = box.getSize(new THREE.Vector3());
  return { width: s.x, height: s.y, depth: s.z };
}

test('a made-to-measure sofa opens in Quick Look at its exact size, with scaling locked', async ({ page }) => {
  await page.goto('/p/haven-modular-sofa?size=2-seater&fabric=velvet-emerald');
  expect(await waitForModel(page)).toContain('W 180 × D 95 × H 82 cm');
  const launch = await openQuickLook(page);

  // People can't pinch it bigger or smaller, and the banner names the exact configuration.
  expect(launch.params.get('allowsContentScaling')).toBe('0');
  expect(launch.params.get('checkoutTitle')).toBe('Haven Modular Sofa');
  expect(launch.params.get('checkoutSubtitle')).toBe('W 180 × D 95 × H 82 cm · true size');
  expect(launch.params.get('price')).toMatch(/1,710/);

  expectValidUsdz(launch, 'horizontal');
  const size = sizeOf(launch.usdz.bounds);
  expect(size.width).toBeCloseTo(1.8, 3);
  expect(size.depth).toBeCloseTo(0.95, 3);
  expect(size.height).toBeCloseTo(0.82, 3);
  // Standing on the floor plane, centred on the anchor.
  expect(launch.usdz.bounds.min.y).toBeCloseTo(0, 3);
  expect((launch.usdz.bounds.min.x + launch.usdz.bounds.max.x) / 2).toBeCloseTo(0, 3);
  // Photo textures go in as JPEG: keeps the file small enough to open quickly on a phone.
  expect(launch.usdz.files.some((f) => f.name.endsWith('.jpg'))).toBe(true);
  expect(launch.bytes.length).toBeLessThan(8_000_000);
});

test('a wall mirror anchors to walls, its back flat on the wall', async ({ page }) => {
  await page.goto('/p/arched-gilt-mirror');
  await waitForModel(page);
  const launch = await openQuickLook(page);
  expectValidUsdz(launch, 'vertical');
  const size = sizeOf(launch.usdz.bounds);
  expect(size.width).toBeCloseTo(0.4865, 3);
  expect(size.height).toBeCloseTo(0.7442, 3);
  expect(size.depth).toBeCloseTo(0.026, 3);
  // Origin = back centre: the back touches the wall, the front comes out of it.
  expect(launch.usdz.bounds.min.z).toBeCloseTo(0, 3);
  expect((launch.usdz.bounds.min.y + launch.usdz.bounds.max.y) / 2).toBeCloseTo(0, 3);
});

test('a Studio upload saved in the wrong units reaches Quick Look at the corrected real size', async ({ page }) => {
  await page.goto('/studio');
  await page.getByTestId('studio-file').setInputFiles(fixture('box-in-centimetres.glb'));
  await page.getByRole('button', { name: 'It’s in centimetres' }).tap();
  await expect(page.getByTestId('studio-viewer').locator('.viewer-truesize')).toContainText('W 50 × D 55 × H 90 cm');
  await page.getByLabel('Name').fill('Test cabinet');
  await page.getByTestId('studio-save').tap();
  await page.getByRole('link', { name: /Open its page/ }).tap();

  expect(await waitForModel(page)).toContain('W 50 × D 55 × H 90 cm');
  const launch = await openQuickLook(page);
  expectValidUsdz(launch, 'horizontal');
  const size = sizeOf(launch.usdz.bounds);
  expect(size.width).toBeCloseTo(0.5, 3);
  expect(size.depth).toBeCloseTo(0.55, 3);
  expect(size.height).toBeCloseTo(0.9, 3);
  // The file was centred on its middle; the Studio moved the origin to the floor.
  expect(launch.usdz.bounds.min.y).toBeCloseTo(0, 3);
});

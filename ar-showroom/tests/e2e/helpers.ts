import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const WEBXR_MOCK = fileURLToPath(new URL('./fixtures/webxr-mock.js', import.meta.url));
export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

/** Waits until the product's 3D model is on screen and returns the "Real size" badge text. */
export async function waitForModel(page: Page): Promise<string> {
  const badge = page.locator('.viewer-truesize');
  await expect(badge).toBeVisible({ timeout: 60_000 });
  return (await badge.textContent()) ?? '';
}

/** State of the simulated WebXR phone (see fixtures/webxr-mock.js). */
export function xr<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(`(() => { const x = window.__xr; return ${fn}; })()`) as Promise<T>;
}

export async function setPose(page: Page, pose: Partial<Record<'x' | 'y' | 'z' | 'yaw' | 'pitch', number>>): Promise<void> {
  await page.evaluate((p) => Object.assign((window as unknown as { __xr: { pose: object } }).__xr.pose, p), pose);
  // Let a few XR frames run with the new pose (software rendering is slow).
  const start = await xr<number>(page, 'x.frames');
  await page.waitForFunction((n) => (window as unknown as { __xr: { frames: number } }).__xr.frames >= n + 3, start);
}

export async function arText(page: Page): Promise<string> {
  return (await page.getByTestId('ar-root').innerText()).replace(/\s+/g, ' ');
}

/** Visible in-room dimension labels. */
export async function arLabels(page: Page): Promise<string[]> {
  return page.$$eval('.ar-label', (els) => els.filter((e) => (e as HTMLElement).style.display !== 'none').map((e) => e.textContent ?? ''));
}

export interface AnchorInfo {
  x: number;
  y: number;
  z: number;
}

export function anchors(page: Page): Promise<AnchorInfo[]> {
  return xr<AnchorInfo[]>(
    page,
    'x.session ? [...x.session._anchors].map((a) => { const p = a.anchorSpace._transform.position; return { x: p.x, y: p.y, z: p.z }; }) : []',
  );
}

/** The pop-up message area (a status region; the fit checker is another). */
export const toastHost = (page: Page) => page.locator('.toast-host');

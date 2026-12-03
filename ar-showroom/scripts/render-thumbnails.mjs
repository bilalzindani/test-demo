#!/usr/bin/env node
/**
 * Renders consistent catalogue thumbnails with the app's own 3D viewer in headless Chromium.
 *
 *   npm run dev            (in another terminal)
 *   npm run assets:thumbs  [-- --only id1,id2] [--base http://localhost:5173] [--debug]
 *
 * Output: public/thumbs/<id>.webp (transparent background, 800×800).
 * --debug also writes PNGs on a grey background to scripts/.cache/thumbs-debug/ for inspection.
 */
import { chromium } from 'playwright';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const base = arg('--base', 'http://localhost:5173').replace(/\/$/, '');
const only = arg('--only', null)?.split(',');
const debug = args.includes('--debug');
const extraQuery = arg('--query', '');
const SIZE = 800;

async function productIds() {
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/catalog.generated.json'), 'utf8'));
  const src = await fs.readFile(path.join(ROOT, 'src/data/madeToMeasure.ts'), 'utf8');
  const configurable = [...src.matchAll(/kind: 'configurable',\s*id: '([^']+)'/g)].map((m) => m[1]);
  const customSrc = await fs.readFile(path.join(ROOT, 'src/data/customProducts.ts'), 'utf8');
  const custom = [...customSrc.matchAll(/^\s*id: '([^']+)'/gm)].map((m) => m[1]); // skips commented-out examples
  return [...configurable, ...catalog.products.map((p) => p.id), ...custom];
}

const ids = only ?? (await productIds());
const outDir = path.join(ROOT, 'public/thumbs');
const debugDir = path.join(ROOT, 'scripts/.cache/thumbs-debug');
await fs.mkdir(outDir, { recursive: true });
if (debug) await fs.mkdir(debugDir, { recursive: true });

const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 1 });
page.on('console', (msg) => {
  if (msg.type() === 'error') console.error('  [page]', msg.text());
});

let failures = 0;
for (const id of ids) {
  const t0 = Date.now();
  try {
    await page.goto(`${base}/__thumb/${id}${extraQuery ? `?${extraQuery}` : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__thumb?.ready === true, null, { timeout: 180000 });
    const state = await page.evaluate(() => window.__thumb);
    if (state.error) throw new Error(state.error);
    const png = await page.locator('canvas').first().screenshot({ omitBackground: true });
    // Trim the transparent border, then fit into a square with even padding.
    const trimmed = await sharp(png).trim({ threshold: 1 }).toBuffer();
    const square = sharp(trimmed)
      .resize(Math.round(SIZE * 0.92), Math.round(SIZE * 0.92), { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .extend({ top: 32, bottom: 32, left: 32, right: 32, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .resize(SIZE, SIZE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
    const webp = await square.clone().webp({ quality: 82, alphaQuality: 90, effort: 5 }).toBuffer();
    await fs.writeFile(path.join(outDir, `${id}.webp`), webp);
    if (debug) {
      const flat = await square.clone().flatten({ background: '#e9e4dc' }).png().toBuffer();
      await fs.writeFile(path.join(debugDir, `${id}.png`), flat);
    }
    const d = state.dimensions;
    console.log(
      `✓ ${id.padEnd(30)} ${(webp.length / 1024).toFixed(0).padStart(4)} KB  ` +
        `${(d.width * 100).toFixed(1)} × ${(d.depth * 100).toFixed(1)} × ${(d.height * 100).toFixed(1)} cm  ${((Date.now() - t0) / 1000).toFixed(1)}s`,
    );
  } catch (err) {
    failures++;
    console.error(`✗ ${id}: ${err.message}`);
  }
}

await browser.close();
if (failures) {
  console.error(`${failures} thumbnail(s) failed`);
  process.exit(1);
}

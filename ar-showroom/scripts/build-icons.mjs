#!/usr/bin/env node
/**
 * App icons from the logo mark (same drawing as LogoMark in src/ui/components/Icon.tsx):
 *   public/icons/favicon.svg            browser tab
 *   public/icons/icon-192.png, -512     installed app (Android, desktop)
 *   public/icons/icon-maskable-512.png  Android adaptive icon (artwork inside the 80% safe zone)
 *   public/icons/apple-touch-icon.png   iPhone home screen (iOS rounds the corners itself)
 *
 * Usage: node scripts/build-icons.mjs
 */
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const INK = '#1d1c1a';
const ACCENT = '#e7a07f';

const ARTWORK = `
  <path d="M7 11V8.5A1.5 1.5 0 0 1 8.5 7H11M21 7h2.5A1.5 1.5 0 0 1 25 8.5V11M25 21v2.5a1.5 1.5 0 0 1-1.5 1.5H21M11 25H8.5A1.5 1.5 0 0 1 7 23.5V21" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  <path d="M10.5 19.5v-4a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4M9.5 16.5h1v3h11v-3h1v4.2H9.5z" fill="${ACCENT}"/>
  <path d="M11 20.7v1.3M21 20.7v1.3" stroke="${ACCENT}" stroke-width="1.4" stroke-linecap="round"/>`;

/** rounded: tile with rounded corners; otherwise full-bleed with the artwork scaled to `scale`. */
function svg({ rounded, scale = 1 }) {
  const art = scale === 1 ? ARTWORK : `<g transform="translate(16 16) scale(${scale}) translate(-16 -16)">${ARTWORK}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" ${rounded ? 'rx="9"' : ''} fill="${INK}"/>${art}
</svg>
`;
}

async function png(source, size, file) {
  await sharp(Buffer.from(source), { density: Math.ceil((72 * size) / 32) })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(join(OUT, file));
}

await mkdir(OUT, { recursive: true });
const tile = svg({ rounded: true });
await writeFile(join(OUT, 'favicon.svg'), tile);
await png(tile, 192, 'icon-192.png');
await png(tile, 512, 'icon-512.png');
await png(svg({ rounded: false, scale: 0.82 }), 512, 'icon-maskable-512.png');
await png(svg({ rounded: false, scale: 0.9 }), 180, 'apple-touch-icon.png');
console.log(`Wrote icons to ${OUT}`);

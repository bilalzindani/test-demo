// QA helper: bundle once, render a list of frames as stills, then a labelled contact sheet.
// usage: node scripts/qa.mjs <tag> <frame> [frame...]
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const [tag, ...frames] = process.argv.slice(2);
const SHELL = '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
const out = path.resolve('out/qa');
mkdirSync(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve(process.env.ENTRY || 'src/index.ts'), publicDir: path.resolve('public') });
const browserExecutable = existsSync(SHELL) ? SHELL : undefined;
const composition = await selectComposition({ serveUrl, id: 'EveryFrame', inputProps: { bgm: true }, browserExecutable });
const files = [];
for (const fr of frames.map(Number)) {
  const output = path.join(out, `${tag}-${fr}.png`);
  await renderStill({ composition, serveUrl, frame: fr, output, scale: Number(process.env.SCALE || 0.5), browserExecutable, inputProps: { bgm: true } });
  files.push(output);
}
const sheet = path.join(out, `sheet-${tag}.png`);
execFileSync('montage', [...files.flatMap((f) => ['-label', path.basename(f, '.png'), f]), '-tile', '3x', '-geometry', '+6+6', '-pointsize', '18', '-background', '#777', sheet]);
console.log(sheet);

// Dumps every garment atlas + thumbnail to PNG for inspection.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const outDir = process.argv[2];
fs.mkdirSync(outDir, { recursive: true });
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html' : file.endsWith('js') || file.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:${server.address().port}/dev/atlas.html`);
const items = await page.evaluate(() => window.dump());
for (const it of items) {
  fs.writeFileSync(path.join(outDir, it.name), Buffer.from(it.url.split(',')[1], 'base64'));
}
console.log('wrote', items.map((i) => i.name).join(' '));
await browser.close();
server.close();

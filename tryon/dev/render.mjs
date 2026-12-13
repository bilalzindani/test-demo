// Offline renderer: pushes a video through the try-on engine in headless Chromium.
// usage: node dev/render.mjs <video> <garmentId> <outDir> [--fps 24] [--start 0] [--end 5] [--layout side|after]
//        [--frames t1,t2,...] [--debug 0|1|2] [--size M] [--length Regular]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const [video, garment, outDir] = args;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
fs.mkdirSync(outDir, { recursive: true });

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.task': 'application/octet-stream', '.tflite': 'application/octet-stream', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  let file = p.startsWith('/__video') ? path.resolve(video) : path.join(root, p);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const stat = fs.statSync(file);
  const type = mime[path.extname(file)] || 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const [s, e] = range.replace('bytes=', '').split('-');
    const start = +s, end = e ? +e : stat.size - 1;
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Content-Type': type });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Length': stat.size, 'Content-Type': type, 'Accept-Ranges': 'bytes' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.type(), m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const q = [];
if (opt('delegate')) q.push('delegate=' + opt('delegate'));
if (args.includes('--skel')) q.push('skel=1');
await page.goto(`http://localhost:${port}/dev/render.html?${q.join('&')}`);
const delegate = await page.evaluate(() => window.ready);
console.log('ready, delegate =', delegate);
const [W, H, dur] = await page.evaluate((s) => window.load(s), '/__video.mp4');
console.log('video', W, H, dur);
await page.evaluate(([g, s, l]) => window.setGarment(g, s, l), [garment, opt('size'), opt('length')]);

const layout = opt('layout', 'side');
const debug = +opt('debug', 0);
let times;
if (opt('frames')) times = opt('frames').split(',').map(Number);
else {
  const fps = +opt('fps', 24), start = +opt('start', 0), end = Math.min(+opt('end', dur), dur - 0.05);
  times = [];
  for (let t = start; t <= end; t += 1 / fps) times.push(+t.toFixed(4));
}
const t0 = Date.now();
for (let i = 0; i < times.length; i++) {
  const url = await page.evaluate(([t, l, d, w]) => window.frame(t, l, d, w), [times[i], layout, debug, i === 0 ? 3 : 0]);
  fs.writeFileSync(path.join(outDir, `f_${String(i).padStart(4, '0')}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  if (i % 24 === 0) console.log(`frame ${i}/${times.length} t=${times[i]} ${((Date.now() - t0) / (i + 1)).toFixed(0)}ms/frame`);
}
await browser.close();
server.close();
console.log('done', times.length, 'frames');

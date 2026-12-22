// Build a self-contained copy of the scene for static hosts that only allow a
// few CDNs (e.g. a Claude artifact): three.js comes from jsDelivr (same r170
// build as vendor/), the four sign fonts from Google Fonts, everything else is
// copied as is.  Output: low-water/dist/
//   node tools/build_artifact.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist');
const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

if (fs.existsSync(out) && !fs.existsSync(path.join(out, 'index.html'))) throw new Error('dist/ holds something else');
fs.rmSync(out, { recursive: true, force: true });
const copy = (rel, transform) => {
  const src = path.join(root, rel), dst = path.join(out, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (transform) fs.writeFileSync(dst, transform(fs.readFileSync(src, 'utf8')));
  else fs.copyFileSync(src, dst);
};
const walk = (rel) => fs.readdirSync(path.join(root, rel), { withFileTypes: true })
  .flatMap(d => d.isDirectory() ? walk(path.join(rel, d.name)) : [path.join(rel, d.name)]);

// pages and code
copy('index.html', (s) => s.replace('<script type="module" src="js/main.js"></script>',
  '<script>self.LOWWATER_HOSTED = 1;</script>\n<script type="module" src="js/main.js"></script>'));
copy('CREDITS.md');
for (const f of walk('css')) copy(f, (s) => s.replace(/@font-face \{[^}]*\}\n/g, '')); // the page's own font files are refused there; js/render/textures.js asks Google Fonts instead
let rewrites = 0;
for (const f of walk('js')) copy(f, (s) => s.replace(/(['"])(?:\.\.\/)+vendor\/three\.module\.min\.js\1/g, () => { rewrites++; return `'${THREE_CDN}'`; }));
// data
for (const dir of ['assets/bake', 'assets/sfx', 'assets/tex', 'assets/models', 'assets/sky']) for (const f of walk(dir)) if (!/\.f32$|materials\.json$|sky\.json$/.test(f)) copy(f); // those are only for the light baker
// refuse to emit anything a restrictive host would not serve
const SERVED = /\.(html|css|js|mjs|json|md|txt|png|jpg|jpeg|webp|mp3|ogg|wav|woff2?|ttf|otf|svg)$/i;

const all = walkOut('.');
const bad = all.filter(f => !SERVED.test(f));
if (bad.length) { console.error('unservable files:', bad); process.exit(1); }
const files = all.length;
const bytes = all.reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0);
console.log(`dist: ${files} files, ${(bytes / 1048576).toFixed(1)} MB, ${rewrites} three.js imports -> CDN`);
function walkOut(rel) { return fs.readdirSync(path.join(out, rel), { withFileTypes: true }).flatMap(d => d.isDirectory() ? walkOut(path.join(rel, d.name)) : [path.join(rel, d.name)]); }

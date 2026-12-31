// Render chosen frames of a timeline as stills, bundling once (much faster than `remotion still` per frame).
//   node tools/stills.mjs <timeline.json> <out-dir> <t1> [t2 …]    times in seconds; writes <out-dir>/t<sec>.jpg
//   add --scale=0.5 for half size, --sheet to also tile them into <out-dir>/stills.jpg
//   --jobs=3 frames at a time, in one shared browser
//   --comp=<id> renders another composition (a product reel); give "-" as the timeline to use its default props
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const [tlPath, outDir, ...times] = args.filter((a) => !a.startsWith("--"));
const props = tlPath === "-" ? {} : JSON.parse(fs.readFileSync(path.resolve(root, tlPath), "utf8"));
const scale = Number(flags.scale ?? 0.5);
fs.mkdirSync(path.resolve(root, outDir), { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts"), publicDir: path.join(root, "public") });
const browserExecutable = "/opt/pw-browsers/chromium";
const chromiumOptions = { gl: "swangle" }; // software WebGL, for the 3D reels
const puppeteerInstance = await openBrowser("chrome", { browserExecutable, chromiumOptions });
const composition = await selectComposition({ serveUrl, id: flags.comp ?? "Launch", inputProps: props, puppeteerInstance });
const files = times.map((s) => path.resolve(root, outDir, `t${Number(s).toFixed(2)}.jpg`));
const queue = times.map((s, i) => ({ frame: Math.min(composition.durationInFrames - 1, Math.round(Number(s) * composition.fps)), output: files[i] }));
const onBrowserLog = (l) => l.type === "error" && console.error(l.text);
await Promise.all(
  Array.from({ length: Number(flags.jobs ?? 3) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const t0 = Date.now();
      await renderStill({ serveUrl, composition, ...job, inputProps: props, imageFormat: "jpeg", jpegQuality: 85, scale, puppeteerInstance, chromiumOptions, onBrowserLog, timeoutInMilliseconds: 90000 });
      console.log(job.output, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
  }),
);
await puppeteerInstance.close({ silent: true });
if ("sheet" in flags && files.length) {
  const cols = Math.min(4, files.length);
  const inputs = files.flatMap((f) => ["-i", f]);
  const rows = Math.ceil(files.length / cols);
  const layout = files.map((_, i) => `${(i % cols) === 0 ? "0" : Array.from({ length: i % cols }, (_, k) => "w0").join("+")}_${Math.floor(i / cols) === 0 ? "0" : Array.from({ length: Math.floor(i / cols) }, () => "h0").join("+")}`).join("|");
  const sheet = path.resolve(root, outDir, "stills.jpg");
  if (files.length === 1) fs.copyFileSync(files[0], sheet); // xstack needs two inputs or more
  else execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", `xstack=inputs=${files.length}:layout=${layout}:fill=black`, "-frames:v", "1", sheet]);
  console.log(sheet, `(${cols}×${rows})`);
}

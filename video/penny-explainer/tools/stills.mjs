// Render a set of stills (by time in seconds) from one bundle, with the same GL backend as the video render.
// usage: node tools/stills.mjs <outDir> <t1> <t2> ...     (env: COMP=Penny|PennyV2, STILL_SCALE=0.5, CHROMIUM=/path/to/chromium)
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";

const [outDir, ...times] = process.argv.slice(2);
const scale = parseFloat(process.env.STILL_SCALE ?? "0.5");
const browserExecutable = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium";
const chromiumOptions = { gl: "swangle" };
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const composition = await selectComposition({ serveUrl, id: process.env.COMP ?? "Penny", browserExecutable, chromiumOptions });
for (const ts of times) {
  const frame = Math.round(parseFloat(ts) * 30);
  await renderStill({ serveUrl, composition, frame, output: path.join(outDir, `t${ts}.png`), browserExecutable, chromiumOptions, scale });
  process.stdout.write(`${ts} `);
}
console.log("done");

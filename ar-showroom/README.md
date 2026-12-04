# Roomora: AR furniture showroom

Pick a piece of furniture, tap **View in your room**, point your phone at the floor, and the piece appears in your room
through the camera at its **exact real-world size**. You can walk around it, move it, turn it, add more pieces and measure the space.
On a computer, a QR code carries the same piece, size and fabric over to your phone.

It's a static web app: no app store and no backend. It runs in the phone's browser and deploys to any HTTPS host.
The brand name, colours and currency are set in one file, so any furniture company can rebrand it.

## What's in it

| | |
| --- | --- |
| **Catalogue** | 40 products: 34 real, photo-scanned pieces (Poly Haven, CC0) and 6 made-to-measure pieces you configure. Includes search and categories. |
| **Product page** | 3D viewer you can spin, real W × D × H, measurement lines, a 175 cm person for scale, cm/inches, a "Will it fit?" check against your measured space, and saved items. |
| **Made to measure** | Sofa (2/3/4 seats, chaise left/right), bed (EU and US mattress sizes), coffee table, dining table, rug and shelving. Each is built in code at exactly the chosen size, with fabric and wood textures at their real repeat size. Price follows the options. Every option combination is in the link. |
| **AR on Android** | Live AR inside the page (WebXR). Floor scanning, a placement marker, and tap to place. Drag to move, twist with two fingers to turn. Several pieces at once, copy and remove, dimension labels, a tape measure and wall items on walls. Pieces are anchored so they stay put, and lit by the room's own light. |
| **AR on iPhone/iPad** | Apple AR Quick Look with a USDZ made on the phone for the exact configuration, with size locked at 100% and a price banner. |
| **Studio** | Upload any GLB/glTF (from a 3D artist, a scanning app or a photo-to-3D service). It spots files saved in the wrong units, lets you turn the model to face forward, and you type one real measurement. It then becomes a product you can view in AR, download as GLB/USDZ, or embed on another site. Stored in the browser. |
| **Embed** | `/embed/<product>` is a bare viewer and AR button for an `<iframe>` in Shopify, WooCommerce or any site. |
| **PWA** | Installable. Models you've viewed open instantly next time and work offline. |

## True size: how it's guaranteed

Getting the size right is the whole point, so it is enforced at every step and checked by tests:

1. **Everything is in metres**, the unit WebXR, ARKit and ARCore use. One unit in a file is one metre in your room.
2. **Scale is locked.** Our WebXR mode has no pinch-to-scale, Quick Look gets `#allowsContentScaling=0`, and Scene Viewer gets `resizable=false`.
3. **Catalogue models are measured.** `scripts/build-assets.mjs` measures every model and compares it with the manufacturer-published
   size. The build fails above 2% difference. It also moves the origin to the floor contact point (or the back of wall items), so pieces
   stand on the floor instead of floating or sinking.
4. **Made-to-measure pieces are built to size.** A unit test builds every option combination and checks each one is within 1 mm.
5. **Studio uploads are normalised.** It spots wrong units, puts the origin on the floor, and you set the real size.
6. **Tests check the result.** They read every GLB back and compare it with its listed size (±1 mm). They open the iPhone USDZ the
   app produces and measure the model inside. A simulated Android phone places a sofa and checks it lands on the floor where you aimed.

## Which phones work

| Device | How AR opens | What you can do |
| --- | --- | --- |
| Android with Chrome (ARCore phones, most since 2019) | Live AR in the page (WebXR) | Everything: several items, move/turn/copy, measure, labels, real-light shading |
| iPhone / iPad, iOS 12+ (Safari) | Apple AR Quick Look | Place, move, turn, with size locked and a price banner |
| Other Android phones | Google Scene Viewer | Catalogue models (made-to-measure and Studio items need WebXR or Quick Look) |
| Laptop / desktop | QR code to continue on a phone | 3D viewer, dimensions, fit check |

AR needs **HTTPS** (browsers only give the camera to secure sites); `localhost` counts as secure.

## Run it

Needs [Node.js](https://nodejs.org) 22.12 or newer (the LTS version is fine).

**Easiest:** double-click `START-WINDOWS.bat` (Windows) or `START-MAC.command` (Mac). They install what's needed the first time,
then let you choose between this computer and your phone. Plain-language steps are in [`HOW-TO-RUN.txt`](HOW-TO-RUN.txt).

**From a terminal:**

```bash
cd ar-showroom
npm install
npm run dev          # http://localhost:5173
```

**On your phone:** `npm run dev:https` serves on your local network over HTTPS, which phones need for the camera. Open the
`https://<your-computer's-IP>:5173` Network address it prints on the computer and scan a product's QR code, or type the address
on a phone on the same Wi-Fi. The certificate is self-signed, so browsers warn first: continue anyway.

| Command | |
| --- | --- |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the built site |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright) against the production build. First time: `npx playwright install chromium` |
| `npm run assets` | Rebuild catalogue models and textures from Poly Haven (downloads are cached in `scripts/.cache/`) |
| `npm run assets:thumbs` | Re-render product pictures (with `npm run dev` running) |
| `npm run assets:icons` | Regenerate app icons |

## Make it yours

* **Brand:** `src/config/brand.ts` sets the name, currency, price locale, contact email and an optional "Buy now" link template.
  The link is used on product pages and in the iPhone AR banner. Colours are CSS variables at the top of `src/styles/global.css`.
  Also update `index.html` (title, description), `public/manifest.webmanifest` and the logo in `scripts/build-icons.mjs`.
* **Your own products, no code:** use the Studio. Those products live in that browser only.
* **Your own products in the catalogue, for everyone:**
  1. In the Studio, upload the model, set its real size, save it, then press **GLB** under *My products*. That file is true-scale with
     the right origin.
  2. Copy it to `public/models/<id>.glb` and add an entry to `src/data/customProducts.ts` (there's a commented example). Copy the
     size from the Studio, in metres.
  3. Run `npm run assets:thumbs -- --only <id>` with the dev server running, for its picture.
  4. `npm test` confirms the file matches the size you listed.
* **More Poly Haven pieces:** add them to `scripts/assets.config.mjs` and run `npm run assets:models`.
* **Made-to-measure ranges:** options and size rules are in `src/data/madeToMeasure.ts`; the 3D builders are in
  `src/three/configurable/`.

### Embed on another website

```html
<iframe src="https://YOUR-SITE/embed/haven-modular-sofa?size=3-seater&fabric=velvet-emerald"
        allow="xr-spatial-tracking; fullscreen" style="width:100%;aspect-ratio:4/3;border:0"></iframe>
```

`allow="xr-spatial-tracking"` is what lets Android AR start inside the frame.

## Deploy

The output of `npm run build` is plain files in `dist/`.

* **Vercel** and **Netlify** work as they are: `vercel.json` and `netlify.toml` set up page routing and caching. They also set the
  correct content types for `.glb` (Scene Viewer downloads models directly) and `.usdz`.
* **Any other static host:** every unknown path must serve `index.html` (single-page app). `.glb` files need
  `Content-Type: model/gltf-binary`.
* **In a sub-folder** (e.g. GitHub Pages): build with `BASE_PATH=/your-folder/ npm run build`. Then copy `dist/index.html` to
  `dist/404.html` so links to product pages work.

## How it's built

Vite, React 19, TypeScript and three.js. There is no router or state library, and no backend.

```
ar-showroom/
├─ scripts/                  build-time tools (Node)
│  ├─ assets.config.mjs      the curated catalogue: Poly Haven id → name, price, category, placement
│  ├─ build-assets.mjs       download → clean up → origin to floor/wall → compress → verify size → catalogue JSON
│  ├─ build-textures.mjs     fabric/wood/marble/metal textures with their real repeat size
│  ├─ render-thumbnails.mjs  product pictures rendered by the app's own viewer
│  ├─ build-icons.mjs        app icons
│  └─ make-test-fixtures.mjs small 3D files for the Studio tests
├─ public/                   models/, textures/, thumbs/, icons/, sw.js (offline), manifest.webmanifest
├─ src/
│  ├─ config/brand.ts        white-label settings
│  ├─ data/                  catalogue (generated + made-to-measure + customProducts.ts), types
│  ├─ three/                 rendering, no React: viewer, loader, contact shadows, dimension lines,
│  │                         person for scale, modelFactory (product + options → 3D object in metres),
│  │                         configurable/ (made-to-measure builders and materials)
│  ├─ ar/                    device detection, launch (WebXR / Quick Look / Scene Viewer / QR),
│  │                         webxr/ARExperience.ts (the in-browser AR engine), ARHost.tsx (its on-screen controls),
│  │                         quicklook.ts (USDZ export), sceneViewer.ts
│  ├─ studio/                import, true-scale normalisation, export, IndexedDB storage
│  ├─ ui/                    pages and components
│  └─ utils/                 units (cm/in, parsing "6'2\"" etc.), fit checker, formatting
└─ tests/
   ├─ unit/                  units, fit, catalogue sizes (every GLB measured), made-to-measure sizes, Studio maths
   └─ e2e/                   shop, Studio, pages/PWA, Android AR on a simulated phone, iPhone USDZ
```

The **Android AR tests** run in normal Chromium, using a simulated WebXR phone (`tests/e2e/fixtures/webxr-mock.js`). It has a
virtual room, a camera you can move, floor/wall hit-testing, anchors and light estimation, so scanning → placing → moving → measuring
runs on every test run. The **iPhone tests** let Chromium stand in for Safari, take the USDZ the app produces, check Apple's format
rules, and measure the model inside. None of this replaces trying it on real phones: see
[`docs/DEVICE-TEST-CHECKLIST.md`](docs/DEVICE-TEST-CHECKLIST.md).

More background: [`docs/PLAN.md`](docs/PLAN.md) (product plan and decisions).

## Limits worth knowing

* **Studio items are stored in the browser that created them.** Another device or browser can't see them until you add them to the
  catalogue (above).
* **Scene Viewer** (Android phones without WebXR) can only show catalogue models: it needs a file URL, and made-to-measure pieces
  are built on the device.
* **iPhone "Add to Home Screen"** opens the site in Safari rather than as a separate app window, because AR Quick Look needs Safari.
* **Prices are sample values.** There is no checkout. Set `buyUrlTemplate` to send people to your shop.

## Credits

3D models and material textures: [Poly Haven](https://polyhaven.com), CC0 (public domain). Each product page credits its authors.
Font: Inter (SIL Open Font License).

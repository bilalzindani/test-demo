# Roomora — AR furniture showroom: product plan

> Working name **Roomora** ("See it in your room. True to size."). The name, colours,
> currency and contact details live in one file (`src/config/brand.ts`), so the
> whole app can be re-branded for any furniture company in minutes.

## 1. What problem this solves

The reference reel shows the biggest problem furniture brands have selling online.
A shopper can't tell whether a sofa will **fit** or **look right** in their room,
so they don't buy, or they buy and return it. The fix is to let them:

1. pick a piece of furniture,
2. tap **View in your room** (on a computer they scan a QR code, which opens the
   phone),
3. point the phone at the floor while it **scans** the surface, and
4. see the 3D furniture **live through the camera** at its **exact real-world size**.
   They can walk around it, move it, turn it, and measure the space.

## 2. Who uses it

| User | What they get |
| --- | --- |
| **Shopper** | Catalog, 3D viewer with real dimensions, "Will it fit?" check, live AR at 1:1 scale, a measuring tape, and several pieces placed in the room at once. |
| **Furniture brand** (the business customer) | **Studio**: upload any 3D model (from a 3D artist, a 3D scan or an AI "photo → 3D" generator), type the real W × D × H from the spec sheet, and the app scales the model to exact size. Then test it in AR and export print-ready QR codes, an embed snippet for their website, and GLB/USDZ files. |

## 3. User flows

### Shopper on a phone

```
Catalog → Product page (3D viewer, dimensions, options)
       → [View in your room]
          Android (Chrome): live WebXR camera inside the app
             "Move your phone slowly to scan the floor" → floor found
             → furniture appears on the floor marker, following your aim
             → tap to place → drag to move, twist with two fingers to rotate
             → add more items · measure tape · dimension labels · exit
          iPhone/iPad (Safari): Apple AR Quick Look
             (a USDZ file is generated on the device, with the size locked to 100%)
```

### Shopper on a computer

```
Product page → [View in your room] → QR code (it remembers the chosen size, fabric and finish)
            → scan with the phone → the same product opens with a one-tap "Open camera"
```

### Brand in the Studio

```
Upload .glb → fix orientation (90° turns, front arrow) → enter real size
           → auto scale, centre and drop to floor → preview + AR test
           → save to "My products" (stored on the device) → export GLB / USDZ, QR, embed
```

## 4. Realism and true scale (the main requirement)

* **Everything is in metres**, the unit WebXR, ARKit/Quick Look and ARCore/Scene Viewer all use.
  A sofa that is 1.81 m wide in the file shows up 1.81 m wide in your room.
* **Scale is locked at 100%.** Pinch-to-zoom is disabled in our AR mode, in Quick Look
  (`allowsContentScaling=0`) and in Scene Viewer (`resizable=false`).
* **Real models, checked:** the catalogue uses photo-scanned/PBR furniture from
  Poly Haven (CC0, free for commercial use). The asset pipeline compares every model's
  measured bounding box against the published real-world size, and the build
  fails if they differ by more than 2%.
* **Made-to-measure products** (sofa, bed, tables, rug, shelving) are built in code
  at the exact size you choose, e.g. a US Queen bed is exactly 60 × 80 in plus its frame.
  Fabric weave and wood grain use textures with known real-world tile sizes, so
  the texture is to scale too.
* **Grounding:** each model has a soft contact shadow rendered from its own shape,
  plus a real-time shadow, so it sits on your floor instead of floating.
* **Lighting:** on Android the app uses the phone's light estimate (ARCore lighting
  estimation), so the model matches your room's brightness, colour and reflections. It falls back to a
  neutral studio light. Colours use Khronos PBR Neutral tone mapping, which is made
  to keep product colours accurate.
* **Stability:** placed items use WebXR anchors (where supported), so they stay
  put while you walk around.

## 5. Device support

| Device / browser | AR technology | Notes |
| --- | --- | --- |
| Android, Chrome (ARCore devices) | **WebXR** `immersive-ar` + hit-test + dom-overlay + light estimation + anchors | Full feature set: multiple items, measure, labels, options inside AR. |
| Android, other browsers | Google **Scene Viewer** (intent) | Catalogue items only, scale locked. |
| iPhone / iPad (iOS 13+), Safari & Chrome | Apple **AR Quick Look** (USDZ made on the device) | Size locked to 100%, floor or wall placement, product banner. |
| Meta Quest browser | WebXR (passthrough) | Basic place-on-select. |
| Desktop | 3D viewer + **QR hand-off** | The QR code carries the configuration. |

## 6. Architecture

```
ar-showroom/
├─ scripts/                 build-time tools (Node)
│  ├─ assets.config.mjs     curated catalogue: Poly Haven id → product info, price, placement
│  ├─ build-assets.mjs      download → optimise → centre/floor-align → GLB → verify size → catalog JSON
│  ├─ build-textures.mjs    fabric/wood/marble textures for made-to-measure (real tile sizes)
│  └─ render-thumbnails.mjs headless Chromium renders consistent product shots
├─ public/
│  ├─ models/*.glb          optimised true-scale models (origin = bottom centre, front = +Z)
│  ├─ textures/             material library
│  ├─ thumbs/*.webp         rendered thumbnails
│  └─ sw.js, manifest       PWA (installable, caches models for offline/fast reloads)
└─ src/
   ├─ config/brand.ts       white-label settings
   ├─ data/                 catalogue types, generated catalogue, made-to-measure definitions
   ├─ three/                rendering engine (no React)
   │  ├─ viewer.ts          product viewer: orbit, studio light, shadows, dimension overlay
   │  ├─ contactShadow.ts   shape-accurate soft shadows
   │  ├─ dimensions.ts      W/D/H measurement lines
   │  ├─ modelFactory.ts    one entry point: product + options → THREE.Object3D (metres)
   │  ├─ configurable/      parametric sofa, bed, tables, rug, shelving + material library
   │  └─ ar/                capabilities, WebXR session, gestures, reticle, measure,
   │                        Quick Look (USDZ export), Scene Viewer intent
   ├─ studio/               upload, normalise to real size, IndexedDB storage, export
   ├─ ui/                   React pages and components (catalogue, product, AR overlay, studio)
   └─ utils/                units (cm/in), fit checker, URL state, device detection
```

* **Stack:** Vite + React + TypeScript + three.js. A small built-in router (no router dependency).
* **No backend needed.** It is a static site, so it deploys to Vercel, Netlify or any HTTPS host.
  HTTPS is required for camera/AR.
* **Embeddable:** `/embed/<product>` shows a 3D viewer and AR button that brands can
  `<iframe>` into Shopify, WooCommerce or custom sites.

## 7. Build phases

1. **Plan** (this document).
2. **Asset pipeline:** a curated set of about 30 real models, optimised and size-verified, with thumbnails.
3. **Catalogue and product page:** 3D viewer, dimension overlay, cm/in, "Will it fit?".
4. **AR:** WebXR experience (scan → preview → place → move/rotate → multi-item → measure),
   Quick Look with on-device USDZ, Scene Viewer fallback, QR hand-off.
5. **Made-to-measure:** parametric furniture with size, fabric and finish options.
6. **Studio:** bring-your-own model → true size → save, AR test, export, QR, embed.
7. **Quality:** unit tests (units, fit, scaling, geometry sizes, catalogue integrity), browser
   tests including a simulated WebXR session, PWA, docs, then deploy.

## 8. Testing strategy

* **Unit (Vitest):** unit conversion and formatting, fit checker, Studio scale maths, every
  made-to-measure option combination producing a model of exactly the requested size (±1 mm),
  every catalogue GLB matching its catalogue dimensions.
* **Browser (Playwright + Chromium):** catalogue, product viewer rendering, QR hand-off, Studio
  upload → rescale → save, iOS USDZ export (file produced, metres, correct size). A
  **fake WebXR runtime** stands in for a phone, so the scan → place → move → rotate → measure
  flow runs and is screenshotted in CI.
* **On real devices** (needs a phone, after deploy): Android Chrome and iPhone Safari checklist in
  `docs/DEVICE-TEST-CHECKLIST.md`.

## 9. What comes next (roadmap ideas)

* **AI photo → 3D:** connect a 3D-generation API (e.g. Meshy, Tripo, Hunyuan3D) behind a small
  server function, so a brand uploads product photos and gets a draft model. The Studio then
  fixes its scale, the step AI generators get wrong.
* **Backend/CMS** for brands: shared catalogues, analytics (AR opens, placements, time in AR),
  and leads/checkout integration (Shopify/WooCommerce apps).
* **Room planner:** save a whole AR arrangement and reopen it later. This needs persistent anchors.
* **Wall colour, floor and rug try-on**, and placing items on tables and shelves with physics snapping.

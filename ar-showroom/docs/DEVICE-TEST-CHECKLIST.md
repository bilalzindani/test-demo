# Real-device test checklist

The automated tests run a simulated Android phone and check the iPhone USDZ file, but only real phones can show how camera
tracking, lighting and Apple's and Google's AR apps behave. Run this list after each deploy that touches AR, models or the Studio.

## What you need

* The site on **HTTPS**: a deploy, or `npm run dev:https` on the same Wi-Fi (accept the certificate warning).
* An **Android phone with ARCore** (check "Google Play Services for AR" is installed) and **Chrome**.
* An **iPhone or iPad** with iOS 12 or newer and **Safari**.
* A **tape measure** and some masking tape. A clear patch of floor, 2 × 2 m or more, and a wall.

## 1. True size (most important)

| # | Step | Expected |
| --- | --- | --- |
| 1.1 | On the floor, tape out a rectangle of 110 × 60 cm. | |
| 1.2 | Open **Arc Coffee Table**, choose *110 × 60*, tap **View in your room** and place it over the taped rectangle. | Its edges line up with the tape to within about 2 cm, on Android and on iPhone. |
| 1.3 | Android: **Measure** from one tape edge to the other along the 110 cm side. | The reading is 1.08–1.12 m. |
| 1.4 | Measure a real door's width with the tape measure, then with **Measure** in AR. | The two agree within about 2 cm. |
| 1.5 | Place **Chester Leather Sofa** and hold the tape measure along its front, in the camera view. | About 181 cm. |
| 1.6 | Try to pinch the model bigger or smaller (Android and iPhone). | The size does not change. |

Tracking accuracy depends on light and floor texture. On a plain, shiny or dark floor, expect a few centimetres of error and slower
scanning; that's the phone's AR system, not the app.

## 2. Android (Chrome)

| # | Step | Expected |
| --- | --- | --- |
| 2.1 | Product page → **View in your room**. | The camera permission prompt appears, then the camera opens with "Point your phone at the floor". |
| 2.2 | Move the phone slowly over the floor. | Within a few seconds a floor marker appears and the furniture follows it. |
| 2.3 | Tap **Place**. | The piece stays where it was placed. Walk around it: it stays put and doesn't slide or float. |
| 2.4 | Drag it with one finger; twist with two fingers; use **Turn left/right**. | It slides along the floor and turns; it never leaves the floor. |
| 2.5 | **Show dimensions**. | W/D/H labels match the product page and stay readable at the screen edges. |
| 2.6 | **Add item** → a second piece → place it. **Copy**, then **Remove** one. | Both pieces are shown; copy and remove act on the selected one. |
| 2.7 | Turn the room lights down, then up. | The furniture gets darker and lighter with the room within a few seconds; shadows are on the floor. |
| 2.8 | **Arched Gilt Mirror** → View in your room → aim at the floor, then at a wall. | It won't place on the floor ("Point your phone at the wall"); on the wall it sits flat against it. |
| 2.9 | **Close AR**. | You're back on the product page; the camera is off. View in your room works again. |
| 2.10 | Switch to another app mid-AR and come back. | AR ends cleanly, or resumes; it never shows a frozen or black screen you can't leave. |
| 2.11 | Deny the camera permission (site settings → reset, then deny). | A message explains the camera permission is needed. |
| 2.12 | Made-to-measure: **Haven Modular Sofa**, choose *4-seater*, *Chaise on left* → AR. | The labels show 260 × 160 cm; it has the chosen shape and fabric. |

## 3. iPhone / iPad (Safari)

| # | Step | Expected |
| --- | --- | --- |
| 3.1 | Product page, wait 2 seconds, then **View in your room**. | AR Quick Look opens. The first time for a configuration, "Preparing your 3D model…" may show briefly. |
| 3.2 | **AR** tab → place on the floor. | It stands on the floor at true size (see section 1). |
| 3.3 | Look at the banner. | Name, size "… · true size", price and **Save to my list** (or **Buy now** if a shop link is set). |
| 3.4 | Tap the banner button, then close Quick Look. | The product is now in **Saved** (or the shop page opens). |
| 3.5 | Mirror → View in your room. | It goes on a wall, not the floor. |
| 3.6 | Change the sofa to *2-seater, Velvet Emerald*, then View in your room again. | Quick Look shows the 180 cm green version. |
| 3.7 | Repeat 3.1–3.2 in **Chrome for iOS**. | Record whether Quick Look opens (Apple controls this; if not, the page falls back to the QR code). |

## 4. Computer → phone hand-off

| # | Step | Expected |
| --- | --- | --- |
| 4.1 | On a laptop, configure the sofa (size, fabric) → **View in your room**. | A QR code appears. |
| 4.2 | Scan it with each phone's camera app. | The same product opens with the same options and asks "Ready to see it in your room?". **Open camera** starts AR. |

## 5. Studio on a phone

| # | Step | Expected |
| --- | --- | --- |
| 5.1 | Studio → **Choose file** → pick a `.glb` from Files/Downloads. | The model loads; a unit warning appears if it was saved in cm/mm. |
| 5.2 | Set one real measurement → save → open its page → View in your room. | It shows at the size you set. |

## 6. App, offline and speed

| # | Step | Expected |
| --- | --- | --- |
| 6.1 | Android: Chrome menu → **Install app** / Add to Home screen. | It installs with the Roomora icon and opens. |
| 6.2 | View two products, turn on airplane mode, reopen them. | They still load, including their 3D models. |
| 6.3 | On mobile data, open a product you haven't viewed before. | The 3D model appears within about 5 seconds on 4G. |
| 6.4 | Place three pieces and walk around for 5 minutes. | Motion stays smooth; the phone gets warm but not hot. |

## Results

Copy this table for each round of testing.

| Device | OS | Browser | Sections passed | Failures / notes |
| --- | --- | --- | --- | --- |
| | | | | |

# Khaadi — Winter '26 (unofficial concept)

A one-page store concept for a Pakistani winter collection, built as a pitch piece.
**Not affiliated with or endorsed by Khaadi.** Garments, prices and artwork are illustrative,
and the brand name belongs to its owner. Checkout is disabled and the newsletter form sends nothing.

## Open it

There is no build step. Open `index.html` in a browser, or serve the folder:

```
cd khaadi-winter
python3 -m http.server 8000   # then visit http://localhost:8000
```

## What's on the page

| Section | What it does |
|---|---|
| **Intro** | The word KHAADI is cut out of a dark sheet. The rail loads behind the letters while you watch, and the counter tracks real image decodes. Scroll, tap or press a key and the camera zooms through the "I" into the hero. |
| **The rail** (hero) | The rail draws itself in and eight pieces drop onto it in perspective. Scroll or drag to walk the rail; garments swing when you brush past. The copy swaps per piece. Click a piece to open it. |
| **Stories** | Instagram-style circles above the rail. The viewer has progress bars, tap to skip, hold to pause, swipe between groups (cube turn), product tags, a size sheet ("Add to bag · keep watching"), like and share. |
| **Product page** | Opens from the garment itself. Drag or toggle to turn it front and back, pick a size, add to bag, and step to the previous or next piece. |
| **Try on** | One mannequin, eight pieces. Scroll changes the outfit. |
| **Woven once.** | Cut-out letters mask a winter scene, then zoom through to full bleed. Diagonal wipes move through Hunza, Lahore fog and Murree, each with a shoppable caption. |
| **Walk the store** | A 3D room: the rail on the back wall, khussa and topi/potli shelves on the side walls. The pill bar moves the camera between walls. Tap an item to pull it forward, choose a size and add it to the bag. |
| **Bag, letter, footer** | Bag drawer, newsletter form, and a footer where the wordmark is filled with an ajrak pattern that follows the pointer. |

## Files

- `index.html`: markup for every section and overlay
- `css/style.css`: all styles, including responsive and reduced-motion rules
- `js/data.js`: the collection (pieces, store items, lookbook scenes)
- `js/art.js`: generated SVG art for garments, mannequin, footwear and landscapes
- `js/app.js`: interactions (intro, rail, product page, try-on, lookbook, store, stories, bag)

## Using real photography

Every image is drawn in code, so the demo needs no photos. To use real product shots, add URLs to a
piece in `js/data.js` and they replace the drawn art:

```js
{ id: 'khaddar-kurta', /* … */ img: 'photos/kurta-front.png', imgBack: 'photos/kurta-back.png', imgBare: 'photos/kurta-flat.png' }
```

`img` and `imgBack` are the front and back on a hanger. `imgBare` is the front without the hanger,
used on the try-on mannequin. Use transparent PNG or WebP cut-outs about 460×660, with the hanger
hook at the top centre.

// The town's painted boards and bills: which cell of the sheet drawn in js/render/art.js holds what. No drawing here, the baker reads it too.
export const TOWN = { bell: [0, 0], stores: [1, 0], pask: [0, 1], office: [1, 1], fish: [0, 2], boats: [1, 2], battery: [0, 3], quarry: [1, 3] };
export const FINGER = ['THE BATHS', 'THE QUAY', 'LIGHTHOUSE', 'OLD BATTERY'];
// texture rectangles, bottom left to top right
export const townUV = (k) => { const e = 1.5; if (k in TOWN) { const [i, j] = TOWN[k]; return [(i * 1024 + e) / 2048, 1 - (j * 128 + 128 - e) / 1024, (i * 1024 + 1024 - e) / 2048, 1 - (j * 128 + e) / 1024]; } if (k === 'sign') return [e / 2048, e / 1024, (512 - e) / 2048, 0.5 - e / 1024]; if (typeof k === 'number') return [(512 + k * 256 + e) / 2048, e / 1024, (768 + k * 256 - e) / 2048, 0.5 - e / 1024]; const f = FINGER.indexOf(k); return [(1536 + 20) / 2048, 1 - (640 + f * 128 - 16) / 1024, (1536 + 436) / 2048, 1 - (512 + f * 128 + 16) / 1024]; };

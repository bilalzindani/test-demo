import type { ModelProduct } from './types';

/**
 * Your own ready-made products, listed in the shop next to the built-in ones.
 *
 * To add one:
 *   1. Upload the 3D model in the Studio, set its real size, save it, then press “GLB” under
 *      My products. That file is already true-scale, with the origin where AR expects it.
 *   2. Copy it to public/models/<id>.glb and add an entry below. Copy the size from the Studio,
 *      in metres.
 *   3. Render its picture with the dev server running: npm run assets:thumbs -- --only <id>
 *
 * `npm test` checks that every model file is exactly the size listed (±1 mm).
 */
export const CUSTOM_PRODUCTS: ModelProduct[] = [
  // {
  //   kind: 'model',
  //   id: 'oak-sideboard',
  //   name: 'Oak Sideboard',
  //   category: 'storage',
  //   price: 849,
  //   placement: 'floor', // or 'wall' for mirrors, art and wall shelves
  //   description: 'Solid oak sideboard with three soft-close doors.',
  //   highlights: ['Solid oak', 'Soft-close doors'],
  //   model: 'models/oak-sideboard.glb',
  //   thumbnail: 'thumbs/oak-sideboard.webp',
  //   dimensions: { width: 1.6, depth: 0.45, height: 0.75 },
  //   triangles: 24000, // shown on the product page
  //   fileSize: 1200000, // bytes
  //   materials: ['oak'],
  // },
];

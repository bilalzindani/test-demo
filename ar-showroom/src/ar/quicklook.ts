import * as THREE from 'three';
import type { Placement } from '../data/types';

/**
 * iPhone/iPad: Apple AR Quick Look. We export the exact object shown in the viewer (any size or
 * fabric) to USDZ on the device, then open it through an <a rel="ar"> link.
 *   - true scale is locked: #allowsContentScaling=0 (Quick Look otherwise lets people pinch-resize)
 *   - floor items anchor to horizontal planes, wall items to vertical planes
 *   - optional Apple Pay-style banner with a call-to-action button
 */
const usdzCache = new Map<string, Promise<Blob>>();

export function exportUSDZ(key: string, makeObject: () => Promise<THREE.Object3D>, placement: Placement): Promise<Blob> {
  let p = usdzCache.get(key);
  if (!p) {
    p = (async () => {
      const [{ USDZExporter }, object] = await Promise.all([import('three/addons/exporters/USDZExporter.js'), makeObject()]);
      const scene = new THREE.Scene();
      scene.add(object);
      // The exporter writes each node's local matrix as it stands: make sure they are current.
      scene.updateMatrixWorld(true);
      const exporter = new USDZExporter();
      const data = await exporter.parseAsync(scene, {
        ar: {
          anchoring: { type: 'plane' },
          planeAnchoring: { alignment: placement === 'wall' ? 'vertical' : 'horizontal' },
        },
        includeAnchoringProperties: true,
        quickLookCompatible: true,
        maxTextureSize: 1024,
      });
      return new Blob([data], { type: 'model/vnd.usdz+zip' });
    })();
    p.catch(() => usdzCache.delete(key));
    usdzCache.set(key, p);
    // Keep memory bounded: a few configurations is plenty.
    if (usdzCache.size > 6) usdzCache.delete(usdzCache.keys().next().value!);
  }
  return p;
}

export interface QuickLookBanner {
  title: string;
  subtitle?: string;
  price?: string;
  callToAction?: string;
  onTap?: () => void;
}

export function openQuickLook(usdz: Blob, banner?: QuickLookBanner): void {
  const url = URL.createObjectURL(usdz);
  const params = new URLSearchParams();
  params.set('allowsContentScaling', '0');
  if (banner) {
    params.set('checkoutTitle', banner.title);
    if (banner.subtitle) params.set('checkoutSubtitle', banner.subtitle);
    if (banner.price) params.set('price', banner.price);
    if (banner.callToAction) params.set('callToAction', banner.callToAction);
  }
  const anchor = document.createElement('a');
  anchor.setAttribute('rel', 'ar');
  // Safari only treats rel="ar" links with an image child as AR links.
  anchor.appendChild(document.createElement('img'));
  anchor.href = `${url}#${params.toString().replace(/\+/g, '%20')}`;
  anchor.style.display = 'none';
  if (banner?.onTap) {
    const onMessage = (event: Event) => {
      if ((event as MessageEvent).data === '_apple_ar_quicklook_button_tapped') banner.onTap?.();
    };
    anchor.addEventListener('message', onMessage, false);
  }
  document.body.appendChild(anchor);
  anchor.click();
  // The link must stay alive while Quick Look is open for the banner callback; tidy up later.
  setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 120_000);
}

import type { Product, Selection } from '../data/types';
import { normalizeSelection } from '../data/madeToMeasure';
import { productDimensions, productPrice } from '../data/catalog';
import { buildProductModel } from '../three/modelFactory';
import { absoluteUrl } from '../utils/assets';
import { formatDimensions } from '../utils/units';
import { formatPrice } from '../utils/format';
import { toast, toggleSaved, savedStore, unitsStore } from '../state/store';
import { BRAND } from '../config/brand';
import type { ARSupport } from './support';
import { exportUSDZ, openQuickLook } from './quicklook';
import { openSceneViewer } from './sceneViewer';
import { ARExperience } from './webxr/ARExperience';

export function selectionKey(product: Product, selection: Selection): string {
  const sel = product.kind === 'configurable' ? normalizeSelection(product, selection) : {};
  return `${product.id}?${new URLSearchParams(sel).toString()}`;
}

/** Product page URL that opens straight into AR on a phone (used by the QR code). */
export function arHandoffUrl(product: Product, selection: Selection): string {
  const sel = product.kind === 'configurable' ? normalizeSelection(product, selection) : {};
  const q = new URLSearchParams({ ...sel, ar: '1' });
  return absoluteUrl(`p/${encodeURIComponent(product.id)}?${q.toString()}`);
}

export function buyUrl(product: Product): string | null {
  return BRAND.buyUrlTemplate ? BRAND.buyUrlTemplate.replace('{id}', encodeURIComponent(product.id)) : null;
}

/** iOS: generate the USDZ ahead of time so the AR button opens instantly. */
export function prepareQuickLook(product: Product, selection: Selection): Promise<Blob> {
  return exportUSDZ(
    selectionKey(product, selection),
    async () => (await buildProductModel(product, selection)).object,
    product.placement,
  );
}

async function launchQuickLook(product: Product, selection: Selection): Promise<void> {
  const slow = setTimeout(() => toast('Preparing your 3D model for AR…', 4000), 400);
  try {
    const usdz = await prepareQuickLook(product, selection);
    clearTimeout(slow);
    const dims = formatDimensions(productDimensions(product, selection), unitsStore.get());
    const buy = buyUrl(product);
    openQuickLook(usdz, {
      title: product.name,
      subtitle: `${dims} · true size`,
      price: formatPrice(productPrice(product, selection)),
      callToAction: buy ? 'Buy now' : savedStore.get().includes(product.id) ? 'Saved ✓' : 'Save to my list',
      onTap: () => {
        if (buy) window.location.href = buy;
        else if (!savedStore.get().includes(product.id)) {
          toggleSaved(product.id);
          toast(`Saved ${product.name}`);
        }
      },
    });
  } catch (err) {
    clearTimeout(slow);
    console.error(err);
    toast('Couldn’t prepare this model for AR. Please try again.');
  }
}

export interface LaunchOptions {
  support: ARSupport;
  /** Desktop / no AR: show the "continue on your phone" QR code. */
  onNeedsPhone: () => void;
}

/**
 * Opens the camera with the product at true size. Call directly from a click handler:
 * WebXR needs the user gesture.
 */
export function launchAR(product: Product, selection: Selection, { support, onNeedsPhone }: LaunchOptions): void {
  const sceneViewer = () =>
    product.kind === 'model'
      ? openSceneViewer({
          glbUrl: absoluteUrl(product.model),
          title: product.name,
          pageUrl: window.location.href,
          placement: product.placement,
        })
      : toast(
          `This browser can’t show ${product.kind === 'configurable' ? 'made-to-measure items' : 'Studio items'} in AR. Try Chrome on Android or Safari on iPhone.`,
          5000,
        );

  switch (support.mode) {
    case 'webxr':
      ARExperience.start({ product, selection }).catch((err: Error) => {
        console.warn('WebXR AR failed to start', err);
        if (err.name === 'NotAllowedError') toast('Camera permission is needed to place furniture in your room.', 5000);
        // Catalogue models can still open in Google's own AR viewer.
        else if (support.isAndroid && product.kind === 'model') sceneViewer();
        else if (support.isAndroid)
          toast('AR couldn’t start. Check that “Google Play Services for AR” is installed and up to date, then try again.', 6000);
        else toast('AR couldn’t start on this device.', 4000);
      });
      return;
    case 'quicklook':
      void launchQuickLook(product, selection);
      return;
    case 'sceneviewer':
      sceneViewer();
      return;
    default:
      onNeedsPhone();
  }
}

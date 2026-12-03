import { useEffect, useRef } from 'react';
import { findBuiltinProduct } from '../../data/catalog';
import { buildProductModel } from '../../three/modelFactory';
import { ProductViewer } from '../../three/viewer';
import type { Selection } from '../../data/types';

declare global {
  interface Window {
    __thumb?: { ready: boolean; error?: string; dimensions?: unknown };
  }
}

/**
 * Renders one product on a transparent background with a fixed camera. Used by
 * scripts/render-thumbnails.mjs (headless Chromium) to make consistent catalogue images.
 */
export default function ThumbPage({ id, query }: { id: string; query: URLSearchParams }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.__thumb = { ready: false };
    const product = findBuiltinProduct(id);
    if (!product || !ref.current) {
      window.__thumb = { ready: true, error: `Unknown product ${id}` };
      return;
    }
    const azimuth = Number(query.get('az') ?? (product.placement === 'wall' ? 12 : 32));
    const elevation = Number(query.get('el') ?? (product.placement === 'wall' ? 4 : 16));
    const viewer = new ProductViewer(ref.current, {
      controls: false,
      preserveDrawingBuffer: true,
      view: { azimuth, elevation },
      padding: Number(query.get('pad') ?? 0.06),
      maxPixelRatio: 1,
    });
    if (query.get('dims') === '1') viewer.setDimensionsVisible(true);
    if (query.get('figure') === '1') viewer.setFigureVisible(true);
    const selection: Selection = Object.fromEntries([...query.entries()].filter(([k]) => !['az', 'el', 'pad', 'dims', 'figure'].includes(k)));
    let cancelled = false;
    buildProductModel(product, selection)
      .then((model) => {
        if (cancelled) return;
        viewer.setModel(model);
        viewer.renderNow();
        requestAnimationFrame(() => {
          viewer.renderNow();
          window.__thumb = { ready: true, dimensions: model.dimensions };
        });
      })
      .catch((err: Error) => {
        window.__thumb = { ready: true, error: err.message };
      });
    return () => {
      cancelled = true;
      viewer.dispose();
    };
  }, [id, query]);

  return <div ref={ref} className="thumb-stage" style={{ position: 'fixed', inset: 0, background: 'transparent' }} />;
}

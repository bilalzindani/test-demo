import { useEffect, useRef, useState } from 'react';
import type { Product, Selection } from '../../data/types';
import { ProductViewer } from '../../three/viewer';
import { buildProductModel, type BuiltModel } from '../../three/modelFactory';
import { selectionKey } from '../../ar/launch';
import { unitsStore, useStore } from '../../state/store';
import { formatDimensions } from '../../utils/units';
import { assetUrl } from '../../utils/assets';
import { Icon } from './Icon';

interface Props {
  product: Product;
  selection: Selection;
  /** Embedded/compact mode hides the hint. */
  compact?: boolean;
}

/**
 * The interactive 3D product view: rotate/zoom, dimension guides, a 1.75 m person for scale.
 * Rebuilds the model when options change and keeps the camera angle.
 */
export function Viewer3D({ product, selection, compact }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<ProductViewer | null>(null);
  const modelRef = useRef<BuiltModel | null>(null);
  const units = useStore(unitsStore);
  const [progress, setProgress] = useState<number | null>(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [showDims, setShowDims] = useState(true);
  const [showFigure, setShowFigure] = useState(false);
  const [dims, setDims] = useState(product.kind === 'configurable' ? null : product.dimensions);
  const key = selectionKey(product, selection);
  const productRef = useRef(product.id);

  useEffect(() => {
    if (!hostRef.current) return;
    let viewer: ProductViewer;
    try {
      viewer = new ProductViewer(hostRef.current, { controls: true });
    } catch (err) {
      console.error(err);
      setFailed('3D isn’t available in this browser (WebGL is turned off).');
      return;
    }
    viewerRef.current = viewer;
    return () => {
      viewer.dispose();
      modelRef.current?.dispose();
      modelRef.current = null;
      viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    let cancelled = false;
    const sameProduct = productRef.current === product.id && modelRef.current !== null;
    productRef.current = product.id;
    if (!sameProduct) setProgress(0);
    buildProductModel(product, selection, (f) => !cancelled && setProgress(f))
      .then((model) => {
        if (cancelled) {
          model.dispose();
          return;
        }
        viewer.setModel(model, { keepView: sameProduct });
        modelRef.current?.dispose();
        modelRef.current = model;
        setDims(model.dimensions);
        setProgress(null);
        setFailed(null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        console.error(err);
        setFailed(err.message || 'Couldn’t load the 3D model.');
        setProgress(null);
      });
    return () => {
      cancelled = true;
    };
    // `key` captures product + normalised selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => viewerRef.current?.setUnits(units), [units]);
  useEffect(() => viewerRef.current?.setDimensionsVisible(showDims), [showDims]);
  useEffect(() => viewerRef.current?.setFigureVisible(showFigure), [showFigure]);

  return (
    <div className="viewer-box" data-testid="viewer">
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      {failed && (
        <div className="viewer-box__loading" style={{ pointerEvents: 'auto', padding: 24, textAlign: 'center' }}>
          <div>
            {product.thumbnail && <img src={assetUrl(product.thumbnail)} alt="" style={{ maxWidth: 360, margin: '0 auto 12px' }} />}
            <p className="tip">{failed}</p>
          </div>
        </div>
      )}
      {progress !== null && !failed && (
        <div className="viewer-box__loading" aria-live="polite">
          <div style={{ display: 'grid', justifyItems: 'center', gap: 10 }}>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <span style={{ width: `${Math.max(6, progress * 100)}%` }} />
            </div>
            <small className="tip" style={{ margin: 0 }}>
              Loading 3D model…
            </small>
          </div>
        </div>
      )}
      {dims && (
        <div className="viewer-truesize" title="The 3D model is exactly the size of the real product">
          <Icon name="ruler" /> Real size · {formatDimensions(dims, units)}
        </div>
      )}
      <div className="viewer-toolbar">
        <button
          type="button"
          className="icon-btn"
          aria-pressed={showDims}
          onClick={() => setShowDims((v) => !v)}
          aria-label="Show dimensions"
          title="Dimensions"
        >
          <Icon name="dims" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-pressed={showFigure}
          onClick={() => setShowFigure((v) => !v)}
          aria-label="Show a 175 cm person for scale"
          title="Person for scale (175 cm)"
        >
          <Icon name="person" />
        </button>
        <button type="button" className="icon-btn" onClick={() => viewerRef.current?.resetView()} aria-label="Reset view" title="Reset view">
          <Icon name="reset" />
        </button>
      </div>
      {!compact && progress === null && !failed && (
        <div className="viewer-hint">
          <Icon name="rotateRight" /> Drag to turn · pinch or scroll to zoom
        </div>
      )}
    </div>
  );
}

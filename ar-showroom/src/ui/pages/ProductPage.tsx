import { useEffect, useMemo, useState } from 'react';
import type { Product, Selection } from '../../data/types';
import { categoryLabel, productDimensions } from '../../data/catalog';
import { describeSelection, normalizeSelection } from '../../data/madeToMeasure';
import { Link, replaceQuery } from '../../router';
import { BRAND } from '../../config/brand';
import { savedStore, toast, toggleSaved, unitsStore, useStore } from '../../state/store';
import { formatBytes } from '../../utils/format';
import { useARSupport } from '../../ar/support';
import { arHandoffUrl, buyUrl, launchAR, prepareQuickLook, selectionKey } from '../../ar/launch';
import { useDocumentTitle, useProduct } from '../hooks';
import { Viewer3D } from '../components/Viewer3D';
import { DimensionsPanel, FitChecker, OptionsPanel, priceLabel } from '../components/ProductParts';
import { QrModal } from '../components/QrModal';
import { Modal } from '../components/Modal';
import { PageSpinner } from '../components/Chrome';
import { Icon } from '../components/Icon';
import NotFoundPage from './NotFoundPage';

export default function ProductPage({ id, query }: { id: string; query: URLSearchParams }) {
  const { product, loading } = useProduct(id);
  if (loading) return <PageSpinner />;
  if (!product) return <NotFoundPage message="This product isn’t in the showroom (Studio items only exist on the device that created them)." />;
  return <ProductView key={product.id} product={product} query={query} />;
}

function ProductView({ product, query }: { product: Product; query: URLSearchParams }) {
  const units = useStore(unitsStore);
  const saved = useStore(savedStore).includes(product.id);
  const support = useARSupport();
  const selection: Selection = useMemo(
    () => (product.kind === 'configurable' ? normalizeSelection(product, Object.fromEntries(query.entries())) : {}),
    [product, query],
  );
  const key = selectionKey(product, selection);
  const dims = productDimensions(product, selection);
  const [qrOpen, setQrOpen] = useState(false);
  const [arPrompt, setArPrompt] = useState(query.get('ar') === '1');
  useDocumentTitle(`${product.name} · ${BRAND.name}`);

  const setSelection = (next: Selection) => replaceQuery(new URLSearchParams(next));
  const startAR = () => {
    if (!support) return;
    launchAR(product, selection, {
      support,
      onNeedsPhone: () =>
        product.kind === 'studio'
          ? toast('Studio items are saved in this browser only. Open the Studio on your phone and add the model there, or download its GLB/USDZ.', 7000)
          : setQrOpen(true),
    });
  };

  // iPhone/iPad: build the USDZ in the background so "View in your room" opens instantly.
  useEffect(() => {
    if (support?.mode !== 'quicklook') return;
    const t = setTimeout(() => prepareQuickLook(product, selection).catch(() => undefined), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [support?.mode, key]);

  // Opened from the desktop QR code: one tap to start (camera access needs a tap).
  useEffect(() => {
    if (query.get('ar') !== '1') return;
    const q = new URLSearchParams(query);
    q.delete('ar');
    replaceQuery(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: product.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Link copied');
      }
    } catch {
      /* cancelled */
    }
  };

  const buy = buyUrl(product);
  const arNote =
    support?.mode === 'none'
      ? 'You’ll get a QR code to open it on your phone.'
      : support?.mode === 'sceneviewer' && product.kind !== 'model'
        ? 'Made-to-measure AR needs Chrome with Google Play Services for AR.'
        : 'Opens your camera. Shown at exact real size, locked at 100%.';

  const ArButton = ({ block }: { block?: boolean }) => (
    <button
      type="button"
      className={`btn btn--accent btn--lg${block ? ' btn--block' : ''}`}
      onClick={startAR}
      disabled={!support}
      data-testid="view-in-room"
    >
      <Icon name="ar" /> View in your room
    </button>
  );

  return (
    <div className="container">
      <div className="product">
        <div className="product__viewer">
          <Viewer3D product={product} selection={selection} />
        </div>

        <div className="product__info">
          <div className="product__title">
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <Link to="/">Shop</Link>
              <Icon name="chevronRight" style={{ width: 14, height: 14 }} />
              <Link to={`/c/${product.category}`}>{categoryLabel(product.category)}</Link>
            </nav>
            <h1>{product.name}</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span className="product__price" data-testid="price">
                {priceLabel(product, selection)}
              </span>
              {product.kind === 'configurable' && <span className="tip" style={{ margin: 0 }}>{describeSelection(product, selection)}</span>}
            </div>
          </div>

          <p className="product__desc">{product.description}</p>
          {product.highlights.length > 0 && (
            <ul className="highlights">
              {product.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}

          {product.kind === 'configurable' && <OptionsPanel product={product} selection={selection} onChange={setSelection} />}

          <section className="panel ar-cta" aria-label="Augmented reality">
            <ArButton block />
            <div className="btn-row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => toggleSaved(product.id)} aria-pressed={saved}>
                <Icon name="heart" filled={saved} /> {saved ? 'Saved' : 'Save'}
              </button>
              <button type="button" className="btn btn--sm btn--ghost" onClick={share}>
                <Icon name="link" /> Share
              </button>
              {support?.mode !== 'none' || product.kind === 'studio' ? null : (
                <button type="button" className="btn btn--sm btn--ghost" onClick={() => setQrOpen(true)}>
                  <Icon name="qr" /> QR code
                </button>
              )}
              {buy && (
                <a className="btn btn--sm btn--primary" href={buy}>
                  Buy now
                </a>
              )}
            </div>
            <p className="ar-cta__note">{arNote}</p>
          </section>

          <DimensionsPanel dims={dims} units={units} />
          <FitChecker dims={dims} category={product.category} units={units} />

          <section className="panel" aria-labelledby="specs-title">
            <h2 id="specs-title">Details</h2>
            <dl className="specs">
              <dt>Category</dt>
              <dd>{categoryLabel(product.category)}</dd>
              <dt>Goes on</dt>
              <dd>{product.placement === 'wall' ? 'A wall (AR snaps it to walls)' : 'The floor or any flat surface'}</dd>
              {product.kind === 'model' && (
                <>
                  <dt>3D model</dt>
                  <dd>
                    {product.triangles.toLocaleString()} triangles · {formatBytes(product.fileSize)}
                  </dd>
                </>
              )}
              {product.kind === 'configurable' && (
                <>
                  <dt>3D model</dt>
                  <dd>Generated to your exact size and fabric</dd>
                </>
              )}
              {product.credit && (
                <>
                  <dt>3D source</dt>
                  <dd>
                    <a href={product.credit.url} target="_blank" rel="noreferrer">
                      {product.credit.source}
                    </a>
                    {product.credit.authors.length > 0 && ` · ${product.credit.authors.join(', ')}`} · {product.credit.license}
                  </dd>
                </>
              )}
            </dl>
          </section>
        </div>
      </div>

      <div className="sticky-cta">
        <div className="sticky-cta__price">
          {priceLabel(product, selection)}
          <small>{product.name}</small>
        </div>
        <ArButton />
      </div>

      {qrOpen && <QrModal url={arHandoffUrl(product, selection)} productName={product.name} onClose={() => setQrOpen(false)} />}
      {arPrompt && support && support.mode !== 'none' && (
        <Modal title="Ready to see it in your room?" onClose={() => setArPrompt(false)}>
          <p>
            Stand where you can see the spot for the <strong>{product.name}</strong>, then open the camera and point it at the floor
            {product.placement === 'wall' ? ' or wall' : ''}.
          </p>
          <button
            type="button"
            className="btn btn--accent btn--lg btn--block"
            onClick={() => {
              setArPrompt(false);
              startAR();
            }}
          >
            <Icon name="camera" /> Open camera
          </button>
        </Modal>
      )}
    </div>
  );
}

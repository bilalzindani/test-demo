import { useMemo, useState } from 'react';
import { normalizeSelection } from '../../data/madeToMeasure';
import { productDimensions } from '../../data/catalog';
import { useARSupport } from '../../ar/support';
import { arHandoffUrl, launchAR } from '../../ar/launch';
import { unitsStore, useStore } from '../../state/store';
import { formatDimensions } from '../../utils/units';
import { useProduct } from '../hooks';
import { Viewer3D } from '../components/Viewer3D';
import { QrModal } from '../components/QrModal';
import { Icon } from '../components/Icon';
import { PageSpinner } from '../components/Chrome';

/**
 * Minimal page for embedding the 3D viewer + AR button in another shop:
 * <iframe src=".../embed/<id>" allow="xr-spatial-tracking; fullscreen" ...>
 */
export default function EmbedPage({ id, query }: { id: string; query: URLSearchParams }) {
  const { product, loading } = useProduct(id);
  const support = useARSupport();
  const units = useStore(unitsStore);
  const [qr, setQr] = useState(false);
  const selection = useMemo(
    () => (product?.kind === 'configurable' ? normalizeSelection(product, Object.fromEntries(query.entries())) : {}),
    [product, query],
  );
  if (loading) return <PageSpinner />;
  if (!product) return <p style={{ padding: 20 }}>Product not found.</p>;

  return (
    <div className="embed">
      <Viewer3D product={product} selection={selection} compact />
      <div className="embed__bar">
        <div>
          <strong>{product.name}</strong>
          <div className="tip" style={{ margin: 0 }}>
            {formatDimensions(productDimensions(product, selection), units)} · true size
          </div>
        </div>
        <button
          type="button"
          className="btn btn--accent"
          disabled={!support}
          onClick={() => support && launchAR(product, selection, { support, onNeedsPhone: () => setQr(true) })}
        >
          <Icon name="ar" /> View in your room
        </button>
      </div>
      {qr && <QrModal url={arHandoffUrl(product, selection)} productName={product.name} onClose={() => setQr(false)} />}
    </div>
  );
}

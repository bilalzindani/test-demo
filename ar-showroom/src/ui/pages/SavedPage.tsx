import { savedStore, useStore } from '../../state/store';
import { Link } from '../../router';
import { useAllProducts, useDocumentTitle } from '../hooks';
import { ProductCard } from '../components/ProductParts';
import { BRAND } from '../../config/brand';

export default function SavedPage() {
  const saved = useStore(savedStore);
  const products = useAllProducts().filter((p) => saved.includes(p.id));
  useDocumentTitle(`Saved · ${BRAND.name}`);
  return (
    <div className="container page">
      <h1>Saved</h1>
      <p className="page__lead">Pieces you liked. Saved on this device.</p>
      {products.length ? (
        <div className="grid">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <p>Nothing saved yet. Tap “Save” on a product to keep it here.</p>
          <Link to="/" className="btn btn--primary">
            Browse the showroom
          </Link>
        </div>
      )}
    </div>
  );
}

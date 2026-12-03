import { useMemo, useState } from 'react';
import { CATEGORIES, categoryLabel } from '../../data/catalog';
import type { CategoryId, Product } from '../../data/types';
import { Link } from '../../router';
import { BRAND } from '../../config/brand';
import { assetUrl } from '../../utils/assets';
import { useAllProducts, useDocumentTitle } from '../hooks';
import { ProductCard } from '../components/ProductParts';
import { Icon } from '../components/Icon';

function matches(p: Product, q: string): boolean {
  if (!q) return true;
  const hay = `${p.name} ${p.description} ${categoryLabel(p.category)} ${p.highlights.join(' ')}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

export default function HomePage({ category }: { category?: string }) {
  const products = useAllProducts();
  const [query, setQuery] = useState('');
  const cat = CATEGORIES.find((c) => c.id === category)?.id as CategoryId | undefined;
  const list = useMemo(() => products.filter((p) => (!cat || p.category === cat) && matches(p, query)), [products, cat, query]);
  useDocumentTitle(cat ? `${categoryLabel(cat)} · ${BRAND.name}` : `${BRAND.name} · ${BRAND.tagline}`);

  return (
    <div className="container">
      {!cat && (
        <>
          <section className="hero" aria-labelledby="hero-title">
            <div>
              <span className="hero__eyebrow">
                <Icon name="ar" /> Augmented reality · true to size
              </span>
              <h1 id="hero-title">See it in your room before you buy it.</h1>
              <p>
                Pick a piece, point your phone at the floor and it appears in your room at its exact real size, in the fabric and size you
                chose. Walk around it, check the gap to the wall, then decide.
              </p>
              <div className="hero__actions">
                <Link to="/p/haven-modular-sofa" className="btn btn--primary btn--lg">
                  <Icon name="ar" /> Try it with a sofa
                </Link>
                <a href="#shop" className="btn btn--lg">
                  Browse all furniture
                </a>
              </div>
            </div>
            <div className="hero__visual">
              <img src={assetUrl('thumbs/haven-modular-sofa.webp')} alt="Haven modular sofa in oat bouclé" width={800} height={800} />
              <div className="hero__badge">
                <Icon name="ruler" />
                <div>
                  <strong>Measured to the millimetre</strong>
                  Every 3D model matches the real product
                </div>
              </div>
            </div>
          </section>

          <section className="steps" aria-label="How it works">
            <div className="step">
              <span className="step__num">1</span>
              <div>
                <h3>Pick a piece</h3>
                <p>Choose furniture, and for made-to-measure items its size, layout and fabric.</p>
              </div>
            </div>
            <div className="step">
              <span className="step__num">2</span>
              <div>
                <h3>Point at your floor</h3>
                <p>Tap “View in your room”. Your camera finds the floor, or a wall for mirrors and art.</p>
              </div>
            </div>
            <div className="step">
              <span className="step__num">3</span>
              <div>
                <h3>Place & walk around it</h3>
                <p>Drag to move, twist to turn. It always stays exactly true to size.</p>
              </div>
            </div>
          </section>
        </>
      )}

      <section id="shop" aria-labelledby="shop-title" style={{ paddingTop: cat ? 24 : 0 }}>
        <div className="shop-toolbar">
          <h2 id="shop-title">{cat ? categoryLabel(cat) : 'The showroom'}</h2>
          <label className="search">
            <Icon name="search" />
            <span className="visually-hidden">Search furniture</span>
            <input type="search" placeholder="Search sofas, oak, round…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
        <nav className="chips" aria-label="Categories">
          <Link to="/" className="chip" aria-current={!cat ? 'page' : undefined}>
            All
          </Link>
          {CATEGORIES.filter((c) => products.some((p) => p.category === c.id)).map((c) => (
            <Link key={c.id} to={`/c/${c.id}`} className="chip" aria-current={cat === c.id ? 'page' : undefined}>
              {c.label}
            </Link>
          ))}
        </nav>
        {list.length ? (
          <div className="grid">
            {list.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <p className="empty">Nothing matches “{query}”. Try another word.</p>
        )}
      </section>
    </div>
  );
}

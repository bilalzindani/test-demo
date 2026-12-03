import type { Route } from '../../router';
import { Link } from '../../router';
import { BRAND } from '../../config/brand';
import { savedStore, toastStore, unitsStore, useStore } from '../../state/store';
import { Icon, LogoMark } from './Icon';

export function Header({ route }: { route: Route }) {
  const saved = useStore(savedStore).length;
  const units = useStore(unitsStore);
  const current = (name: Route['name']) => (route.name === name ? 'page' : undefined);
  return (
    <header className="app-header">
      <div className="container app-header__inner">
        <Link to="/" className="logo" aria-label={`${BRAND.name} home`}>
          <LogoMark />
          {BRAND.name}
        </Link>
        <nav className="nav" aria-label="Main">
          <Link to="/" aria-current={route.name === 'home' || route.name === 'product' ? 'page' : undefined}>
            <Icon name="store" />
            <span className="nav__label">Shop</span>
          </Link>
          <Link to="/studio" aria-current={current('studio')}>
            <Icon name="upload" />
            <span className="nav__label">Studio</span>
          </Link>
          <Link to="/saved" aria-current={current('saved')} aria-label={`Saved items: ${saved}`}>
            <Icon name="heart" />
            <span className="nav__label">Saved</span>
            {saved > 0 && <span className="count">{saved}</span>}
          </Link>
          <Link to="/about" aria-current={current('about')}>
            <Icon name="help" />
            <span className="nav__label">How it works</span>
          </Link>
        </nav>
        <div className="unit-toggle" role="group" aria-label="Units">
          <button type="button" aria-pressed={units === 'metric'} onClick={() => unitsStore.set('metric')}>
            cm
          </button>
          <button type="button" aria-pressed={units === 'imperial'} onClick={() => unitsStore.set('imperial')}>
            in
          </button>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="app-footer">
      <div className="container app-footer__grid">
        <div>
          <strong style={{ color: 'var(--ink)' }}>{BRAND.name}</strong> · {BRAND.tagline}
          <br />
          Every product is modelled at its exact real-world size.
        </div>
        <div>
          3D furniture models and material scans: <a href="https://polyhaven.com" target="_blank" rel="noreferrer">Poly Haven</a> (CC0).
          <br />
          <Link to="/about">How AR and true scale work</Link> · <Link to="/studio">Add your own products</Link>
        </div>
      </div>
    </footer>
  );
}

export function ToastHost() {
  const toasts = useStore(toastStore);
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div className="toast" key={t.id}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function PageSpinner() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '50vh' }}>
      <div className="spinner spinner--dark" aria-label="Loading" />
    </div>
  );
}

import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useLocation, type Route } from './router';
import { Footer, Header, PageSpinner, ToastHost } from './ui/components/Chrome';
import { ARHost } from './ar/ARHost';
import HomePage from './ui/pages/HomePage';

// Everything except the shop front is split out, so the first page loads without three.js.
const ProductPage = lazy(() => import('./ui/pages/ProductPage'));
const StudioPage = lazy(() => import('./ui/pages/StudioPage'));
const SavedPage = lazy(() => import('./ui/pages/SavedPage'));
const AboutPage = lazy(() => import('./ui/pages/AboutPage'));
const EmbedPage = lazy(() => import('./ui/pages/EmbedPage'));
const ThumbPage = lazy(() => import('./ui/pages/ThumbPage'));
const NotFoundPage = lazy(() => import('./ui/pages/NotFoundPage'));

function Page({ route, query }: { route: Route; query: URLSearchParams }): ReactNode {
  switch (route.name) {
    case 'home':
      return <HomePage category={route.category} />;
    case 'product':
      return <ProductPage id={route.id} query={query} />;
    case 'studio':
      return <StudioPage />;
    case 'saved':
      return <SavedPage />;
    case 'about':
      return <AboutPage />;
    default:
      return <NotFoundPage />;
  }
}

export default function App() {
  const { route, query } = useLocation();

  // Warm up the product page chunk (and three.js with it) once the shop front is idle.
  useEffect(() => {
    const warm = () => void import('./ui/pages/ProductPage');
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 2000);
  }, []);

  if (route.name === 'thumb') {
    return (
      <Suspense fallback={null}>
        <ThumbPage id={route.id} query={query} />
      </Suspense>
    );
  }

  if (route.name === 'embed') {
    return (
      <>
        <Suspense fallback={<PageSpinner />}>
          <EmbedPage id={route.id} query={query} />
        </Suspense>
        <ToastHost />
        <ARHost />
      </>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header route={route} />
      <main id="main">
        <Suspense fallback={<PageSpinner />}>
          <Page route={route} query={query} />
        </Suspense>
      </main>
      <Footer />
      <ToastHost />
      <ARHost />
    </>
  );
}

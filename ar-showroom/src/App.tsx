import { lazy, Suspense } from 'react';
import { useLocation } from './router';

const ThumbPage = lazy(() => import('./ui/pages/ThumbPage'));

export default function App() {
  const { route, query } = useLocation();
  if (route.name === 'thumb') {
    return (
      <Suspense fallback={null}>
        <ThumbPage id={route.id} query={query} />
      </Suspense>
    );
  }
  return <p>Loading…</p>;
}

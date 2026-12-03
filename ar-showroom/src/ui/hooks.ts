import { useEffect, useState } from 'react';
import { BUILTIN_PRODUCTS, findBuiltinProduct } from '../data/catalog';
import type { Product, StudioProduct } from '../data/types';
import { useStore } from '../state/store';
import { getStudioProduct, listStudioProducts, studioRevision } from '../studio/studioStore';

/** Studio products saved on this device (empty until loaded). */
export function useStudioProducts(): StudioProduct[] {
  const revision = useStore(studioRevision);
  const [items, setItems] = useState<StudioProduct[]>([]);
  useEffect(() => {
    let alive = true;
    listStudioProducts().then((list) => alive && setItems(list));
    return () => {
      alive = false;
    };
  }, [revision]);
  return items;
}

/** Everything that can be shown: built-in catalogue plus this device's Studio items. */
export function useAllProducts(): Product[] {
  const studio = useStudioProducts();
  return studio.length ? [...studio, ...BUILTIN_PRODUCTS] : BUILTIN_PRODUCTS;
}

export function useProduct(id: string): { product: Product | undefined; loading: boolean } {
  const builtin = findBuiltinProduct(id);
  const revision = useStore(studioRevision);
  const [state, setState] = useState<{ id: string; product: Product | undefined; loading: boolean }>(() => ({
    id,
    product: builtin,
    loading: !builtin,
  }));
  useEffect(() => {
    if (builtin) {
      setState({ id, product: builtin, loading: false });
      return;
    }
    let alive = true;
    setState({ id, product: undefined, loading: true });
    getStudioProduct(id)
      .then((p) => alive && setState({ id, product: p, loading: false }))
      .catch(() => alive && setState({ id, product: undefined, loading: false }));
    return () => {
      alive = false;
    };
  }, [id, builtin, revision]);
  if (state.id !== id) return { product: builtin, loading: !builtin };
  return { product: state.product, loading: state.loading };
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}

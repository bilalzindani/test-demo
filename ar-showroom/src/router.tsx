import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from 'react';

/**
 * A ~60-line router: history API + simple path patterns. Respects the deployment base path,
 * so the app also works when hosted in a sub-folder.
 */
export type Route =
  | { name: 'home'; category?: string }
  | { name: 'product'; id: string }
  | { name: 'studio' }
  | { name: 'saved' }
  | { name: 'about' }
  | { name: 'embed'; id: string }
  | { name: 'thumb'; id: string }
  | { name: 'notfound' };

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export function parseRoute(pathname: string): Route {
  let path = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  path = '/' + path.replace(/^\/+|\/+$/g, '');
  const seg = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (seg.length === 0) return { name: 'home' };
  if (seg[0] === 'c' && seg[1]) return { name: 'home', category: seg[1] };
  if (seg[0] === 'p' && seg[1]) return { name: 'product', id: seg[1] };
  if (seg[0] === 'embed' && seg[1]) return { name: 'embed', id: seg[1] };
  if (seg[0] === '__thumb' && seg[1]) return { name: 'thumb', id: seg[1] };
  if (seg[0] === 'studio') return { name: 'studio' };
  if (seg[0] === 'saved') return { name: 'saved' };
  if (seg[0] === 'about') return { name: 'about' };
  return { name: 'notfound' };
}

/** Builds an in-app href (with base path). */
export function href(path: string): string {
  return BASE + (path.startsWith('/') ? path : `/${path}`);
}

const listeners = new Set<() => void>();

export function navigate(path: string, { replace = false, scroll = true } = {}): void {
  const url = href(path);
  if (replace) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
  listeners.forEach((l) => l());
  if (scroll) window.scrollTo({ top: 0 });
}

/** Updates only the query string (keeps scroll position, no history entry). */
export function replaceQuery(params: URLSearchParams): void {
  const q = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}`);
  listeners.forEach((l) => l());
}

export function useLocation(): { route: Route; query: URLSearchParams } {
  const read = () => ({ route: parseRoute(window.location.pathname), query: new URLSearchParams(window.location.search) });
  const [loc, setLoc] = useState(read);
  useEffect(() => {
    const update = () => setLoc(read());
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return loc;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; children: ReactNode };

export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (rest.target && rest.target !== '_self') return;
    e.preventDefault();
    navigate(to);
  };
  return (
    <a href={href(to)} onClick={handle} {...rest}>
      {children}
    </a>
  );
}

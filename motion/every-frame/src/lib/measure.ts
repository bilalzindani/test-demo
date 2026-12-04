import type React from 'react';

// Exact DOM text measurement (supports font-variation-settings). Cached.
const cache = new Map<string, { w: number; h: number }>();
export const measure = (text: string, style: React.CSSProperties) => {
  const key = text + '|' + JSON.stringify(style);
  const hit = cache.get(key);
  if (hit) return hit;
  const el = document.createElement('span');
  Object.assign(el.style, {
    position: 'absolute', left: '-99999px', top: '0', whiteSpace: 'pre', visibility: 'hidden',
  });
  for (const [k, v] of Object.entries(style)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (el.style as any)[k] = typeof v === 'number' && !['lineHeight', 'opacity', 'fontWeight'].includes(k) ? `${v}px` : v;
  }
  el.textContent = text;
  document.body.appendChild(el);
  const r = el.getBoundingClientRect();
  document.body.removeChild(el);
  const out = { w: r.width, h: r.height };
  cache.set(key, out);
  return out;
};

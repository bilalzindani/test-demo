import type React from 'react';

// Exact DOM text measurement (supports font-variation-settings). Cached.
const cache = new Map<string, { w: number; h: number }>();
const apply = (el: HTMLElement, style: React.CSSProperties) => {
  for (const [k, v] of Object.entries(style)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (el.style as any)[k] = typeof v === 'number' && !['lineHeight', 'opacity', 'fontWeight'].includes(k) ? `${v}px` : v;
  }
};
export const measure = (text: string, style: React.CSSProperties) => {
  const key = text + '|' + JSON.stringify(style);
  const hit = cache.get(key);
  if (hit) return hit;
  const el = document.createElement('span');
  Object.assign(el.style, { position: 'absolute', left: '-99999px', top: '0', whiteSpace: 'pre', visibility: 'hidden' });
  apply(el, style);
  el.textContent = text;
  document.body.appendChild(el);
  const r = el.getBoundingClientRect();
  document.body.removeChild(el);
  const out = { w: r.width, h: r.height };
  cache.set(key, out);
  return out;
};

// Distance from the top of a one-line block set in `style` to its baseline, as the browser lays it out.
const bcache = new Map<string, number>();
export const baseline = (style: React.CSSProperties) => {
  const key = JSON.stringify(style);
  const hit = bcache.get(key);
  if (hit !== undefined) return hit;
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'absolute', left: '-99999px', top: '0', visibility: 'hidden' });
  apply(box, style);
  box.appendChild(document.createTextNode('x'));
  const mark = document.createElement('span');
  Object.assign(mark.style, { display: 'inline-block', width: '0', height: '0', verticalAlign: 'baseline' });
  box.appendChild(mark);
  document.body.appendChild(box);
  const b = mark.getBoundingClientRect().top - box.getBoundingClientRect().top;
  document.body.removeChild(box);
  bcache.set(key, b);
  return b;
};

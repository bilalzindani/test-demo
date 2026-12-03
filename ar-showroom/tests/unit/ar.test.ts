import { describe, expect, it } from 'vitest';
import { sceneViewerUrl } from '../../src/ar/sceneViewer';

describe('Google Scene Viewer link', () => {
  const base = { glbUrl: 'https://shop.example/models/chair.glb', title: 'Oak & Linen Chair', pageUrl: 'https://shop.example/p/chair' };

  it('opens the model locked at true size, falling back to the product page', () => {
    const url = sceneViewerUrl({ ...base, placement: 'floor' });
    expect(url.startsWith('intent://arvr.google.com/scene-viewer/1.0?')).toBe(true);
    const query = new URLSearchParams(url.slice(url.indexOf('?') + 1, url.indexOf('#')));
    expect(query.get('file')).toBe(base.glbUrl);
    expect(query.get('resizable')).toBe('false');
    expect(query.get('mode')).toBe('ar_preferred');
    expect(query.get('title')).toBe('Oak & Linen Chair');
    expect(query.has('enable_vertical_placement')).toBe(false);
    expect(url).toContain(';package=com.google.android.googlequicksearchbox;');
    expect(url).toContain(`S.browser_fallback_url=${encodeURIComponent(base.pageUrl)};`);
    expect(url.endsWith(';end;')).toBe(true);
  });

  it('lets wall items go on walls', () => {
    const url = sceneViewerUrl({ ...base, placement: 'wall' });
    expect(url).toContain('enable_vertical_placement=true');
  });
});

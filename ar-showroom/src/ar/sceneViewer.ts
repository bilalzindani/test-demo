import type { Placement } from '../data/types';

/**
 * Android without WebXR: hand the GLB to Google Scene Viewer (part of Google Play Services for AR).
 * resizable=false keeps the model at its true size. Scene Viewer downloads the file itself, so it
 * must be a public URL: catalogue models only (made-to-measure items need WebXR or Quick Look).
 */
export function sceneViewerUrl(opts: { glbUrl: string; title: string; pageUrl: string; placement: Placement }): string {
  const params = new URLSearchParams({
    file: opts.glbUrl,
    mode: 'ar_preferred',
    resizable: 'false',
    title: opts.title,
    link: opts.pageUrl,
  });
  if (opts.placement === 'wall') params.set('enable_vertical_placement', 'true');
  const fallback = encodeURIComponent(opts.pageUrl);
  return (
    `intent://arvr.google.com/scene-viewer/1.0?${params.toString()}` +
    `#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;` +
    `S.browser_fallback_url=${fallback};end;`
  );
}

export function openSceneViewer(opts: Parameters<typeof sceneViewerUrl>[0]): void {
  window.location.href = sceneViewerUrl(opts);
}

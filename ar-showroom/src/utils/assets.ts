/** Resolves a site-relative asset path ("models/x.glb") against the deployment base path. */
export function assetUrl(path: string): string {
  if (/^(data:|blob:|https?:)/i.test(path)) return path;
  return import.meta.env.BASE_URL + path.replace(/^\//, '');
}

/** Absolute URL (needed by Scene Viewer, QR codes and share links). */
export function absoluteUrl(path: string): string {
  return new URL(assetUrl(path), window.location.href).toString();
}

import { useEffect, useState } from 'react';

/**
 * Which AR technology this device can use, best first:
 *   webxr       Chrome/Samsung Internet on ARCore Android (and Quest): our own in-browser AR,
 *               supports made-to-measure items, several items at once, measuring.
 *   quicklook   iPhone/iPad (Safari and every iOS browser): Apple AR Quick Look with a USDZ we
 *               generate on the device, so any size/fabric works.
 *   sceneviewer Android without WebXR: Google Scene Viewer (catalogue models only).
 *   none        Desktop or unsupported: show a QR code to continue on a phone.
 */
export type ARMode = 'webxr' | 'quicklook' | 'sceneviewer' | 'none';

export interface ARSupport {
  mode: ARMode;
  webxr: boolean;
  quickLook: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
}

function detectSync(): Omit<ARSupport, 'webxr' | 'mode'> {
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const anchor = document.createElement('a');
  // Safari (and every iOS browser, all WebKit) advertise AR Quick Look links this way.
  const quickLook = Boolean(anchor.relList?.supports?.('ar'));
  const isMobile = isIOS || isAndroid || /Mobi/i.test(ua);
  return { quickLook, isIOS, isAndroid, isMobile };
}

let cached: Promise<ARSupport> | null = null;

export function detectARSupport(): Promise<ARSupport> {
  if (!cached) {
    cached = (async () => {
      const base = detectSync();
      let webxr = false;
      try {
        const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
        if (xr && window.isSecureContext) {
          webxr = await Promise.race([
            xr.isSessionSupported('immersive-ar'),
            new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2500)),
          ]);
        }
      } catch {
        webxr = false;
      }
      // macOS Safari also supports rel="ar" (3D preview only): desktops get the QR hand-off instead.
      const mode: ARMode = webxr ? 'webxr' : base.quickLook && base.isIOS ? 'quicklook' : base.isAndroid ? 'sceneviewer' : 'none';
      return { ...base, webxr, mode };
    })();
  }
  return cached;
}

/** For tests and the ?armode= debug switch. */
export function overrideARSupport(support: ARSupport | null): void {
  cached = support ? Promise.resolve(support) : null;
}

export function useARSupport(): ARSupport | null {
  const [support, setSupport] = useState<ARSupport | null>(null);
  useEffect(() => {
    let alive = true;
    detectARSupport().then((s) => alive && setSupport(s));
    return () => {
      alive = false;
    };
  }, []);
  return support;
}

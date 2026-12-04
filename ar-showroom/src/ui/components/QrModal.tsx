import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { toast } from '../../state/store';

/**
 * When the site runs on someone's own computer, a phone can't follow the link: "localhost" only
 * exists on that computer, and phones only open the camera for https:// pages.
 */
function localTestingProblem(url: string): 'localhost' | 'http' | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return 'localhost';
  return u.protocol === 'https:' ? null : 'http';
}

/** Desktop → phone hand-off: the QR opens this product (same size/fabric) straight into AR. */
export function QrModal({ url, productName, onClose }: { url: string; productName: string; onClose: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M', color: { dark: '#1d1c1a', light: '#ffffff' } })
      .then(setSrc)
      .catch(() => setSrc(null));
  }, [url]);

  const problem = localTestingProblem(url);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch {
      toast('Copy the link from the box');
    }
  };

  return (
    <Modal title="See it in your room" onClose={onClose}>
      <p>
        Scan with your phone camera to place the <strong>{productName}</strong> in your room at its real size, with the options you chose.
      </p>
      {problem && (
        <p className="notice notice--info" role="note">
          {problem === 'localhost'
            ? 'This address only works on this computer, so your phone can’t open it. '
            : 'Phones only turn on the camera for secure (https://) pages. '}
          To try AR on your phone, start Roomora in phone mode (<code>npm run dev:https</code>, or option 2 in the start file), open
          its <strong>https://</strong> Network address in this browser, and show this code again.
        </p>
      )}
      <div className="qr">{src ? <img src={src} alt={`QR code that opens ${productName} in AR`} /> : <div className="spinner spinner--dark" />}</div>
      <ul className="device-list">
        <li>
          <Icon name="phone" /> iPhone & iPad: iOS 12 or newer, in Safari
        </li>
        <li>
          <Icon name="phone" /> Android: Chrome with Google Play Services for AR
        </li>
      </ul>
      <div className="copy-row" style={{ marginTop: 14 }}>
        <input readOnly value={url} aria-label="AR link" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn btn--sm" onClick={copy}>
          <Icon name="copy" /> Copy
        </button>
      </div>
    </Modal>
  );
}

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { toast } from '../../state/store';

/** Desktop → phone hand-off: the QR opens this product (same size/fabric) straight into AR. */
export function QrModal({ url, productName, onClose }: { url: string; productName: string; onClose: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M', color: { dark: '#1d1c1a', light: '#ffffff' } })
      .then(setSrc)
      .catch(() => setSrc(null));
  }, [url]);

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
      <div className="qr">{src ? <img src={src} alt={`QR code that opens ${productName} in AR`} /> : <div className="spinner spinner--dark" />}</div>
      <ul className="device-list">
        <li>
          <Icon name="phone" /> iPhone & iPad: iOS 12 or newer, any browser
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

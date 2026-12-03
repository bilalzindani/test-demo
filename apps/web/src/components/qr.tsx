import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { cn } from './ui';

/** Renders a QR code as inline SVG (crisp at any print size). Error correction M survives smudges on table tents. */
export function QrCode({ value, className, label }: { value: string; className?: string; label: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toString(value, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
      color: { dark: '#1c1917', light: '#ffffff' },
    })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(null));
    return () => {
      live = false;
    };
  }, [value]);
  return (
    <div
      role="img"
      aria-label={label}
      className={cn('aspect-square [&>svg]:size-full', className)}
      // The SVG string comes from the qrcode library, not from user input.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}

export async function qrPngDataUrl(value: string, size = 1024): Promise<string> {
  return QRCode.toDataURL(value, { errorCorrectionLevel: 'M', margin: 2, width: size });
}

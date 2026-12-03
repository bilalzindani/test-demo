import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ArrowLeft, Printer } from 'lucide-react';
import { wifiQrPayload, type AdminTableDto } from '@tableflow/shared';
import { Button, PageSpinner } from '../../components/ui';
import { QrCode } from '../../components/qr';
import { request } from '../../lib/api';
import { useDocumentTitle } from '../../lib/hooks';
import { useStaff } from '../../lib/staff';
import { tableUrl } from './Tables';

/** Print-ready table tent cards: the ordering QR, plus a WiFi QR that joins the network in one scan. */
export default function PrintTables() {
  useDocumentTitle('Print table cards');
  const { restaurant } = useStaff();
  const tables = useQuery({
    queryKey: ['tables'],
    queryFn: () => request<{ tables: AdminTableDto[] }>('/admin/tables'),
  });
  const active = (tables.data?.tables ?? []).filter((t) => t.isActive);
  const brand = restaurant.brandColor ?? '#1c1917';

  return (
    <div className="min-h-dvh bg-stone-200 print:bg-white">
      <div className="no-print sticky top-0 z-10 flex items-center gap-3 border-b border-stone-300 bg-white px-4 py-3">
        <Link
          to="/admin/tables"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="size-4" /> Tables
        </Link>
        <p className="flex-1 text-sm text-stone-500">
          {active.length} cards · two per A4 page. Fold along the dashed line.
        </p>
        <Button onClick={() => window.print()}>
          <Printer className="size-4" /> Print
        </Button>
      </div>
      {tables.isPending && <PageSpinner />}
      <div className="mx-auto grid max-w-[210mm] gap-6 p-6 print:block print:max-w-none print:p-0">
        {active.map((t) => (
          <section
            key={t.id}
            className="mx-auto flex h-[140mm] w-[180mm] flex-col overflow-hidden rounded-xl bg-white shadow print:mb-[8mm] print:break-inside-avoid print:rounded-none print:shadow-none print:outline print:outline-1 print:outline-stone-300"
          >
            {/* Back half (upside down when folded, faces the other side of the table) */}
            <div
              className="flex flex-1 rotate-180 items-center justify-center gap-6 px-8"
              style={{ color: brand }}
            >
              <CardFace restaurantName={restaurant.name} label={t.label} url={tableUrl(t.qrToken)} />
            </div>
            <div className="border-t-2 border-dashed border-stone-300" />
            <div className="flex flex-1 items-center justify-center gap-6 px-8" style={{ color: brand }}>
              <CardFace restaurantName={restaurant.name} label={t.label} url={tableUrl(t.qrToken)} />
              {restaurant.wifiSsid && (
                <div className="flex flex-col items-center gap-1 text-stone-700">
                  <QrCode
                    value={wifiQrPayload(restaurant.wifiSsid, restaurant.wifiPassword)}
                    label="WiFi QR code"
                    className="size-[28mm]"
                  />
                  <p className="text-[10pt] font-semibold">Free WiFi</p>
                  <p className="text-[8pt]">{restaurant.wifiSsid}</p>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function CardFace({ restaurantName, label, url }: { restaurantName: string; label: string; url: string }) {
  return (
    <>
      <QrCode value={url} label={`Order QR for table ${label}`} className="size-[48mm]" />
      <div className="max-w-[70mm]">
        <p className="font-display text-[20pt] leading-tight font-semibold">{restaurantName}</p>
        <p className="mt-2 text-[13pt] font-semibold text-stone-900">Scan to see the menu, order and pay</p>
        <p className="mt-1 text-[9pt] text-stone-500">No app needed. Point your phone camera at the code.</p>
        <p className="mt-3 inline-block rounded-lg bg-stone-900 px-3 py-1 text-[16pt] font-black text-white">
          Table {label}
        </p>
      </div>
    </>
  );
}

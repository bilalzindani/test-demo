import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ExternalLink, Pencil, Plus, Printer, RefreshCw } from 'lucide-react';
import type { AdminTableDto } from '@tableflow/shared';
import {
  Badge,
  Button,
  Card,
  cn,
  EmptyState,
  ErrorNotice,
  Field,
  Input,
  PageSpinner,
  Sheet,
  Switch,
} from '../../components/ui';
import { QrCode, qrPngDataUrl } from '../../components/qr';
import { useToast } from '../../components/toast';
import { errorMessage, fieldErrors, request } from '../../lib/api';
import { PageHeader } from './common';

export const tableUrl = (qrToken: string) => `${window.location.origin}/t/${qrToken}`;

export default function Tables() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<AdminTableDto | 'new' | null>(null);
  const [rotating, setRotating] = useState<AdminTableDto | null>(null);
  const tables = useQuery({
    queryKey: ['tables'],
    queryFn: () => request<{ tables: AdminTableDto[] }>('/admin/tables'),
  });

  const rotate = useMutation({
    mutationFn: (id: string) =>
      request<{ table: AdminTableDto }>(`/admin/tables/${id}/rotate-qr`, { method: 'POST' }),
    onSuccess: ({ table }) => {
      toast.success(`Table ${table.label} has a new QR code. Print it and replace the old one.`);
      setRotating(null);
      void qc.invalidateQueries({ queryKey: ['tables'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const download = async (t: AdminTableDto) => {
    const a = document.createElement('a');
    a.href = await qrPngDataUrl(tableUrl(t.qrToken));
    a.download = `table-${t.label}-qr.png`;
    a.click();
  };

  const list = tables.data?.tables ?? [];
  return (
    <>
      <PageHeader
        title="Tables & QR codes"
        description="Each table has its own QR code. Scanning it opens the menu with orders tied to that table."
        actions={
          <>
            <Link
              to="/admin/tables/print"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-medium hover:bg-stone-50"
            >
              <Printer className="size-4" /> Print table cards
            </Link>
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> Table
            </Button>
          </>
        }
      />
      {tables.isPending && <PageSpinner />}
      {tables.isError && (
        <ErrorNotice message={errorMessage(tables.error)} onRetry={() => void tables.refetch()} />
      )}
      {tables.data && list.length === 0 && (
        <Card>
          <EmptyState
            title="No tables yet"
            action={<Button onClick={() => setEditing('new')}>Add a table</Button>}
          >
            Add your tables, then print a QR card for each one.
          </EmptyState>
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((t) => (
          <Card key={t.id} className={cn('flex gap-4 p-4', !t.isActive && 'opacity-60')}>
            <QrCode
              value={tableUrl(t.qrToken)}
              label={`QR code for table ${t.label}`}
              className="size-28 shrink-0 rounded-lg border border-stone-200"
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold">{t.label}</span>
                {!t.isActive && <Badge tone="red">Inactive</Badge>}
              </div>
              <p className="text-sm text-stone-500">
                {t.area ?? 'No area'} · {t.seats} seats
              </p>
              <div className="mt-auto flex flex-wrap gap-1 pt-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditing(t)}
                  aria-label={`Edit table ${t.label}`}
                >
                  <Pencil className="size-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void download(t)}
                  aria-label={`Download QR for table ${t.label}`}
                >
                  <Download className="size-4" />
                </Button>
                <a
                  href={tableUrl(t.qrToken)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center rounded-lg px-3 text-stone-700 hover:bg-stone-100"
                  aria-label={`Open guest view for table ${t.label}`}
                >
                  <ExternalLink className="size-4" />
                </a>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setRotating(t)}
                  aria-label={`Replace QR code for table ${t.label}`}
                >
                  <RefreshCw className="size-4" />
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {editing && (
        <TableForm
          table={editing === 'new' ? null : editing}
          nextSort={list.length}
          onClose={() => setEditing(null)}
        />
      )}
      <Sheet
        open={Boolean(rotating)}
        onClose={() => setRotating(null)}
        bottom={false}
        title={`Replace the QR code for ${rotating?.label ?? ''}?`}
        footer={
          <div className="flex justify-end gap-2 pb-1">
            <Button variant="ghost" onClick={() => setRotating(null)}>
              Keep current code
            </Button>
            <Button
              variant="danger"
              loading={rotate.isPending}
              onClick={() => rotating && rotate.mutate(rotating.id)}
            >
              Replace code
            </Button>
          </div>
        }
      >
        <p className="text-sm text-stone-600">
          The printed code on this table stops working immediately. Do this if a code was photographed and
          shared, or someone is ordering to the table from outside. Guests already seated keep their session.
        </p>
      </Sheet>
    </>
  );
}

function TableForm({
  table,
  nextSort,
  onClose,
}: {
  table: AdminTableDto | null;
  nextSort: number;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    label: table?.label ?? '',
    area: table?.area ?? '',
    seats: String(table?.seats ?? 4),
    isActive: table?.isActive ?? true,
  });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        label: f.label,
        area: f.area,
        seats: Number.parseInt(f.seats, 10) || 1,
        isActive: f.isActive,
        ...(table ? {} : { sortOrder: nextSort }),
      };
      return table
        ? request(`/admin/tables/${table.id}`, { method: 'PATCH', body })
        : request('/admin/tables', { body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tables'] });
      void qc.invalidateQueries({ queryKey: ['floor'] });
      onClose();
    },
  });
  const errs = fieldErrors(save.error);
  return (
    <Sheet
      open
      onClose={onClose}
      bottom={false}
      title={table ? `Edit table ${table.label}` : 'New table'}
      footer={
        <div className="flex justify-end pb-1">
          <Button
            variant="dark"
            loading={save.isPending}
            disabled={!f.label.trim()}
            onClick={() => save.mutate()}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Label" hint="What’s printed on the card, e.g. T4" error={errs.label}>
          {(id) => (
            <Input
              id={id}
              value={f.label}
              maxLength={20}
              onChange={(e) => setF({ ...f, label: e.target.value })}
            />
          )}
        </Field>
        <Field label="Seats" error={errs.seats}>
          {(id) => (
            <Input
              id={id}
              inputMode="numeric"
              value={f.seats}
              onChange={(e) => setF({ ...f, seats: e.target.value.replace(/\D/g, '') })}
            />
          )}
        </Field>
        <Field label="Area" hint="Groups tables on the floor view, e.g. Rooftop" className="sm:col-span-2">
          {(id) => (
            <Input
              id={id}
              value={f.area}
              maxLength={40}
              onChange={(e) => setF({ ...f, area: e.target.value })}
            />
          )}
        </Field>
        <label className="flex items-center justify-between gap-3 text-sm font-medium sm:col-span-2">
          Active (QR code accepts orders)
          <Switch checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Active" />
        </label>
        {save.isError && !Object.keys(errs).length && (
          <p className="text-sm text-red-600 sm:col-span-2">{errorMessage(save.error)}</p>
        )}
      </div>
    </Sheet>
  );
}

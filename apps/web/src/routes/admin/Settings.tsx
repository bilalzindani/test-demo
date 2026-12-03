import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import {
  can,
  googleReviewUrl,
  type MeResponse,
  type OutboxMessageDto,
  type RestaurantSettingsDto,
} from '@tableflow/shared';
import { Badge, Button, Card, Field, Input, Switch } from '../../components/ui';
import { useToast } from '../../components/toast';
import { errorMessage, fieldErrors, request } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { useStaff } from '../../lib/staff';
import { PageHeader } from './common';

const toPct = (bps: number) => String(bps / 100);
const toBps = (pct: string) => Math.round((Number.parseFloat(pct) || 0) * 100);

export default function Settings() {
  const { user, restaurant } = useStaff();
  const editable = can(user.role, 'settings.manage');
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState(() => ({
    name: restaurant.name,
    tagline: restaurant.tagline ?? '',
    currency: restaurant.currency,
    timezone: restaurant.timezone,
    taxPct: toPct(restaurant.taxBps),
    servicePct: toPct(restaurant.serviceBps),
    wifiSsid: restaurant.wifiSsid ?? '',
    wifiPassword: restaurant.wifiPassword ?? '',
    googlePlaceId: restaurant.googlePlaceId ?? '',
    whatsappTo: restaurant.whatsappTo ?? '',
    reportTime: restaurant.reportTime,
    orderingEnabled: restaurant.orderingEnabled,
    brandColor: restaurant.brandColor ?? '#c2410c',
  }));
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const save = useMutation({
    mutationFn: () =>
      request<{ restaurant: RestaurantSettingsDto }>('/admin/settings', {
        method: 'PATCH',
        body: {
          name: f.name,
          tagline: f.tagline,
          currency: f.currency.toUpperCase(),
          timezone: f.timezone,
          taxBps: toBps(f.taxPct),
          serviceBps: toBps(f.servicePct),
          wifiSsid: f.wifiSsid,
          wifiPassword: f.wifiPassword,
          googlePlaceId: f.googlePlaceId,
          whatsappTo: f.whatsappTo,
          reportTime: f.reportTime,
          orderingEnabled: f.orderingEnabled,
          brandColor: f.brandColor,
        },
      }),
    onSuccess: ({ restaurant: updated }) => {
      qc.setQueryData<MeResponse | null>(['me'], (me) => (me ? { ...me, restaurant: updated } : me));
      toast.success('Settings saved');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const errs = fieldErrors(save.error);
  const dis = !editable;

  return (
    <>
      <PageHeader
        title="Settings"
        description={
          editable ? 'Changes apply to guests straight away.' : 'Only the owner can change these settings.'
        }
        actions={
          editable && (
            <Button loading={save.isPending} onClick={() => save.mutate()}>
              Save changes
            </Button>
          )
        }
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Restaurant">
          <Field label="Name" error={errs.name}>
            {(id) => (
              <Input id={id} disabled={dis} value={f.name} onChange={(e) => set({ name: e.target.value })} />
            )}
          </Field>
          <Field label="Tagline" hint="Shown under the name on the guest menu.">
            {(id) => (
              <Input
                id={id}
                disabled={dis}
                value={f.tagline}
                maxLength={140}
                onChange={(e) => set({ tagline: e.target.value })}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Brand colour">
              {(id) => (
                <div className="flex items-center gap-2">
                  <input
                    id={id}
                    type="color"
                    disabled={dis}
                    value={f.brandColor}
                    onChange={(e) => set({ brandColor: e.target.value })}
                    className="h-10 w-14 cursor-pointer rounded-lg border border-stone-300 bg-white p-1"
                  />
                  <span className="font-mono text-sm text-stone-500">{f.brandColor}</span>
                </div>
              )}
            </Field>
            <Field label="Ordering from tables">
              {() => (
                <label className="flex h-10 items-center gap-2 text-sm">
                  <Switch
                    disabled={dis}
                    checked={f.orderingEnabled}
                    onChange={(v) => set({ orderingEnabled: v })}
                    label="Ordering enabled"
                  />
                  {f.orderingEnabled ? 'Open' : 'Paused'}
                </label>
              )}
            </Field>
          </div>
        </Section>

        <Section title="Money & time">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Currency" hint="ISO code, e.g. PKR" error={errs.currency}>
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  value={f.currency}
                  maxLength={3}
                  onChange={(e) => set({ currency: e.target.value.toUpperCase() })}
                />
              )}
            </Field>
            <Field label="Timezone" hint="e.g. Asia/Karachi" error={errs.timezone}>
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  value={f.timezone}
                  onChange={(e) => set({ timezone: e.target.value })}
                />
              )}
            </Field>
            <Field label="Tax (%)" hint="On the food subtotal" error={errs.taxBps}>
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  inputMode="decimal"
                  value={f.taxPct}
                  onChange={(e) => set({ taxPct: e.target.value.replace(/[^\d.]/g, '') })}
                />
              )}
            </Field>
            <Field label="Service charge (%)" error={errs.serviceBps}>
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  inputMode="decimal"
                  value={f.servicePct}
                  onChange={(e) => set({ servicePct: e.target.value.replace(/[^\d.]/g, '') })}
                />
              )}
            </Field>
          </div>
        </Section>

        <Section
          title="Guest WiFi"
          description="Shown in the guest app and printed as a scan-to-join QR on table cards."
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Network name">
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  value={f.wifiSsid}
                  onChange={(e) => set({ wifiSsid: e.target.value })}
                />
              )}
            </Field>
            <Field label="Password">
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  value={f.wifiPassword}
                  onChange={(e) => set({ wifiPassword: e.target.value })}
                />
              )}
            </Field>
          </div>
        </Section>

        <Section title="Reviews & reports">
          <Field
            label="Google Place ID"
            hint={
              f.googlePlaceId ? (
                <a
                  href={googleReviewUrl(f.googlePlaceId)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-stone-700 underline"
                >
                  Test the review link <ExternalLink className="size-3" />
                </a>
              ) : (
                'Lets every guest jump to your Google review page after rating their visit.'
              )
            }
          >
            {(id) => (
              <Input
                id={id}
                disabled={dis}
                value={f.googlePlaceId}
                placeholder="ChIJ…"
                onChange={(e) => set({ googlePlaceId: e.target.value })}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="WhatsApp number" hint="Daily report and low-rating alerts" error={errs.whatsappTo}>
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  inputMode="tel"
                  placeholder="+923001234567"
                  value={f.whatsappTo}
                  onChange={(e) => set({ whatsappTo: e.target.value })}
                />
              )}
            </Field>
            <Field label="Daily report time" error={errs.reportTime}>
              {(id) => (
                <Input
                  id={id}
                  disabled={dis}
                  type="time"
                  value={f.reportTime}
                  onChange={(e) => set({ reportTime: e.target.value })}
                />
              )}
            </Field>
          </div>
        </Section>
      </div>
      {can(user.role, 'audit.view') && <Outbox />}
    </>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-5">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-stone-500">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </Card>
  );
}

function Outbox() {
  const { restaurant } = useStaff();
  const outbox = useQuery({
    queryKey: ['outbox'],
    queryFn: () => request<{ messages: OutboxMessageDto[] }>('/admin/outbox'),
    refetchInterval: 15_000,
  });
  const msgs = outbox.data?.messages ?? [];
  return (
    <Card className="mt-5 p-5">
      <h2 className="font-semibold">Recent WhatsApp messages</h2>
      <p className="mt-0.5 text-sm text-stone-500">
        Daily reports and alerts are queued and retried automatically if WhatsApp is unreachable.
      </p>
      {msgs.length === 0 ? (
        <p className="mt-4 text-sm text-stone-400">Nothing sent yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-stone-100 text-sm">
          {msgs.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <Badge tone={m.status === 'SENT' ? 'green' : m.status === 'FAILED' ? 'red' : 'amber'}>
                {m.status.toLowerCase()}
              </Badge>
              <span className="min-w-0 flex-1 truncate" title={m.preview}>
                {m.preview}
              </span>
              <span className="text-xs text-stone-500">{dateTime(m.createdAt, restaurant.timezone)}</span>
              {m.lastError && <span className="w-full truncate text-xs text-red-600">{m.lastError}</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, Copy, GlassWater, HandPlatter, ReceiptText, Wifi } from 'lucide-react';
import {
  REQUEST_TYPE_LABELS,
  type GuestSessionView,
  type RequestType,
  type ServiceRequestDto,
} from '@tableflow/shared';
import { Badge, cn, Input, Sheet } from '../../components/ui';
import { requestWithStatus } from '../../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  view: GuestSessionView;
  token: string;
  onDone: (message: string) => void;
  onError: (err: unknown) => void;
}

const ACTIONS: { type: RequestType; label: string; hint: string; icon: typeof HandPlatter }[] = [
  { type: 'CALL_WAITER', label: 'Call a waiter', hint: 'Someone will come to your table', icon: HandPlatter },
  { type: 'WATER', label: 'Water, please', hint: 'Still water for the table', icon: GlassWater },
  {
    type: 'REQUEST_BILL',
    label: 'Bring the bill',
    hint: 'Or pay right here in the Bill tab',
    icon: ReceiptText,
  },
];

export function ServiceSheet({ open, onClose, view, token, onDone, onError }: Props) {
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const { restaurant, requests } = view;
  const openByType = new Map(requests.filter((r) => r.status !== 'RESOLVED').map((r) => [r.type, r]));

  const send = useMutation({
    mutationFn: (type: RequestType) =>
      requestWithStatus<{ request: ServiceRequestDto }>('/guest/requests', {
        token,
        body: { type, note: note.trim() || undefined },
      }),
    onSuccess: ({ status }, type) => {
      setNote('');
      onDone(
        status === 200
          ? 'Already on its way: the team has your request.'
          : `${REQUEST_TYPE_LABELS[type]}. The team has been notified.`,
      );
      onClose();
    },
    onError,
  });

  const copyWifi = async () => {
    try {
      await navigator.clipboard.writeText(restaurant.wifiPassword ?? '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Need anything?" description={`Table ${view.table.label}`}>
      <div className="grid gap-2">
        {ACTIONS.map((a) => {
          const pending = openByType.get(a.type);
          return (
            <button
              key={a.type}
              type="button"
              disabled={send.isPending}
              onClick={() => send.mutate(a.type)}
              className="flex items-center gap-4 rounded-2xl border border-stone-200 px-4 py-4 text-left transition hover:border-stone-300 active:scale-[0.99] disabled:opacity-60"
            >
              <span className="grid size-11 place-items-center rounded-full bg-brand/10 text-brand">
                <a.icon className="size-5" />
              </span>
              <span className="flex-1">
                <span className="block font-semibold">{a.label}</span>
                <span className="block text-sm text-stone-500">{a.hint}</span>
              </span>
              {pending && (
                <Badge tone={pending.status === 'ACKNOWLEDGED' ? 'green' : 'blue'}>
                  {pending.status === 'ACKNOWLEDGED' ? 'Coming' : 'Sent'}
                </Badge>
              )}
            </button>
          );
        })}
      </div>
      <Input
        className="mt-3"
        placeholder="Add a note (optional), e.g. two extra plates"
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        aria-label="Note for the waiter"
      />

      {restaurant.wifiSsid && (
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-stone-50 px-4 py-3">
          <Wifi className="size-5 text-stone-500" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">{restaurant.wifiSsid}</p>
            {restaurant.wifiPassword ? (
              <p className="font-mono text-stone-600">{restaurant.wifiPassword}</p>
            ) : (
              <p className="text-stone-500">No password</p>
            )}
          </div>
          {restaurant.wifiPassword && (
            <button
              type="button"
              onClick={copyWifi}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium',
                copied ? 'text-emerald-700' : 'text-stone-700 hover:bg-stone-200/60',
              )}
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}{' '}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

import { Flame, Leaf } from 'lucide-react';
import { ORDER_STATUS_LABELS, type OrderStatus } from '@tableflow/shared';
import { Badge, cn, type Tone } from '../../components/ui';

export function VegMark({ veg, className }: { veg: boolean; className?: string }) {
  return veg ? (
    <span
      title="Vegetarian"
      className={cn('inline-flex items-center gap-1 text-xs font-medium text-emerald-700', className)}
    >
      <Leaf className="size-3.5" aria-hidden />
      <span className="sr-only">Vegetarian</span>
    </span>
  ) : null;
}

export function Spice({ level }: { level: number }) {
  if (level <= 0) return null;
  const label = ['', 'Mild heat', 'Spicy', 'Very spicy'][level] ?? 'Spicy';
  return (
    <span title={label} className="inline-flex items-center text-red-600">
      {Array.from({ length: level }, (_, i) => (
        <Flame key={i} className="size-3.5 -ml-0.5 first:ml-0" aria-hidden />
      ))}
      <span className="sr-only">{label}</span>
    </span>
  );
}

const TAG_LABEL: Record<string, { label: string; tone: Tone }> = {
  bestseller: { label: 'Bestseller', tone: 'amber' },
  'chef-special': { label: 'Chef’s special', tone: 'violet' },
  signature: { label: 'Signature', tone: 'brand' },
  new: { label: 'New', tone: 'green' },
};

export function Tags({ tags }: { tags: string[] }) {
  const known = tags.filter((t) => TAG_LABEL[t]);
  if (!known.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {known.map((t) => (
        <Badge key={t} tone={TAG_LABEL[t]!.tone}>
          {TAG_LABEL[t]!.label}
        </Badge>
      ))}
    </span>
  );
}

const STATUS_TONE: Record<OrderStatus, Tone> = {
  PLACED: 'blue',
  PREPARING: 'amber',
  READY: 'green',
  SERVED: 'neutral',
  REJECTED: 'red',
  CANCELLED: 'red',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

import { formatMoney } from '@tableflow/shared';

export const money = (minor: number, currency: string) => formatMoney(minor, currency);

export function minutesSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

export function ago(iso: string, now: number): string {
  const m = minutesSince(iso, now);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min ago`;
  return new Date(iso).toLocaleDateString();
}

export function clock(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone });
}

export function dateTime(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', timeZone });
}

/** YYYY-MM-DD for "today" in a restaurant's timezone. */
export function localDate(timeZone: string, offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** "25 min", "1 h 05 min": long waits stay readable on tickets and tiles. */
export function duration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/** Compact form for tight spots (ticket headers, table cards): "12m", "6h05". */
export function shortDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const pct = (bps: number) => `${(bps / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;

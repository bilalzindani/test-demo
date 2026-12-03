/**
 * Small, dependency-free chart kit for the owner dashboard.
 * Follows the dataviz method: thin marks (<= 24px, 4px rounded data-end, square at the baseline),
 * hairline recessive grid, 2px surface gaps, hover + keyboard tooltips that never gate
 * (every chart has a table view), and text in text inks, never in the series colour.
 * Palette: validated reference slots 1-3 (blue, orange, aqua) on the white card surface.
 */
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Table2, ChartColumn } from 'lucide-react';
import { cn } from './ui';

export const VIZ = {
  series: ['#257de0', '#f47230', '#00b894'] as const,
  muted: '#d0d0d0',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  inkSecondary: '#666666',
};

/** Integer counts: a top tick whose half is also a whole number (2, 4, 6, 10, 20, 40, 60, 100…). */
export function niceMaxInt(value: number): number {
  if (value <= 2) return 2;
  const exp = 10 ** Math.floor(Math.log10(value));
  const f = value / exp;
  return (f <= 2 ? 2 : f <= 4 ? 4 : f <= 6 ? 6 : 10) * exp;
}

/** Rounds up to 1, 2, 2.5 or 5 × 10^n so axis ticks land on clean numbers. */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  const f = value / exp;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * exp;
}

export function compact(n: number): string {
  return new Intl.NumberFormat('en', {
    notation: n >= 10_000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(n);
}

// ── Container with table-view twin ───────────────────────────────────────────

export function ChartCard({
  title,
  subtitle,
  table,
  children,
  className,
  dim,
}: {
  title: string;
  subtitle?: ReactNode;
  table: ReactNode;
  children: ReactNode;
  className?: string;
  dim?: boolean;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className={cn('rounded-2xl border border-stone-200 bg-white p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <figcaption>
          <p className="font-semibold text-stone-900">{title}</p>
          {subtitle && <p className="mt-0.5 text-sm text-stone-500">{subtitle}</p>}
        </figcaption>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-800"
          aria-pressed={asTable}
        >
          {asTable ? <ChartColumn className="size-3.5" /> : <Table2 className="size-3.5" />}{' '}
          {asTable ? 'Chart' : 'Table'}
        </button>
      </div>
      {/* Refetch keeps the frame: the previous render stays, dimmed, until fresh data lands. */}
      <div className={cn('transition-opacity', dim && 'opacity-50')}>{asTable ? table : children}</div>
    </figure>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="max-h-72 overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-white text-left text-xs text-stone-500">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={cn('py-1.5 font-medium', i > 0 && 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular divide-y divide-stone-100">
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => (
                <td key={ci} className={cn('py-1.5', ci > 0 && 'text-right')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Stat tile ────────────────────────────────────────────────────────────────

export function StatTile({
  label,
  value,
  hint,
  hero,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  hero?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col rounded-2xl border border-stone-200 bg-white p-4',
        hero && 'justify-between p-5',
        className,
      )}
    >
      <p className="text-sm text-stone-500">{label}</p>
      <div>
        {/* Proportional figures for standalone numbers; the system sans, never a display face. */}
        <p
          className={cn(
            'mt-1 font-sans font-semibold tracking-tight text-stone-900',
            hero ? 'text-5xl sm:text-6xl' : 'text-2xl',
          )}
        >
          {value}
        </p>
        {hint && <p className={cn('mt-1 text-stone-500', hero ? 'text-sm' : 'text-xs')}>{hint}</p>}
      </div>
    </div>
  );
}

// ── Column chart (one series, optional emphasis) ─────────────────────────────

export interface Column {
  key: string;
  label: string;
  value: number;
  detail?: string;
}

interface ColumnChartProps {
  data: Column[];
  format: (v: number) => string;
  /** Emphasis form: this column in the accent, the rest in the de-emphasis gray. */
  emphasize?: number;
  height?: number;
  labelEvery?: number;
  label: string;
  /** Axis ticks, e.g. money in major units. Defaults to compact numbers. */
  tick?: (v: number) => string;
  /** Whole-number data (counts): ticks stay whole. */
  integer?: boolean;
}

export function ColumnChart({
  data,
  format,
  emphasize,
  height = 180,
  labelEvery = 1,
  label,
  tick = compact,
  integer,
}: ColumnChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const descId = useId();
  const top = Math.max(0, ...data.map((d) => d.value));
  const max = integer ? niceMaxInt(top) : niceMax(top);
  const ticks = [max, max / 2, 0];

  const onKey = (e: KeyboardEvent) => {
    if (!data.length) return;
    if (e.key === 'ArrowRight') setActive((i) => Math.min(data.length - 1, (i ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setActive((i) => Math.max(0, (i ?? data.length) - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(data.length - 1);
    else return;
    e.preventDefault();
  };
  const cur = active !== null ? data[active] : undefined;

  return (
    <div>
      {/* Headroom above the plot so a direct label on the tallest column never meets the caption. */}
      <div className="flex gap-2 pt-5">
        {/* Y axis: clean ticks, recessive */}
        <div
          className="tabular relative w-12 shrink-0 text-right text-[11px] text-stone-500"
          style={{ height }}
          aria-hidden
        >
          {ticks.map((t, i) => (
            <span
              key={i}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
            >
              {tick(t)}
            </span>
          ))}
        </div>
        <div
          className="relative min-w-0 flex-1 rounded-sm focus-visible:outline-2"
          style={{ height }}
          tabIndex={0}
          role="group"
          aria-label={`${label}. Use the arrow keys to read each value.`}
          aria-describedby={descId}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((_, i) => (
            <div
              key={i}
              className="absolute inset-x-0 h-px"
              style={{
                top: `${(i / (ticks.length - 1)) * 100}%`,
                background: i === ticks.length - 1 ? VIZ.axis : VIZ.grid,
              }}
            />
          ))}
          <div className="absolute inset-0 flex items-end">
            {data.map((d, i) => {
              const h = max ? (d.value / max) * 100 : 0;
              const color =
                emphasize === undefined ? VIZ.series[0] : i === emphasize ? VIZ.series[0] : VIZ.muted;
              return (
                // The whole band is the hit target, not just the painted column.
                <div
                  key={d.key}
                  className="relative flex h-full flex-1 items-end justify-center px-px"
                  onPointerEnter={() => setActive(i)}
                >
                  {h > 0 && (
                    <div
                      className="w-full max-w-6 rounded-t-[4px] transition-[filter]"
                      style={{
                        height: `${h}%`,
                        background: color,
                        filter: active === i ? 'brightness(1.12)' : undefined,
                        outline: active === i ? `2px solid ${color}` : undefined,
                        outlineOffset: 1,
                      }}
                    />
                  )}
                  {emphasize === i && d.value > 0 && (
                    <span
                      className="tabular absolute -translate-y-full pb-1 text-[11px] font-semibold whitespace-nowrap text-stone-800"
                      style={{ bottom: `${h}%` }}
                    >
                      {format(d.value)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {cur && active !== null && (
            <div
              role="status"
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-lg"
              style={{ left: `${((active + 0.5) / data.length) * 100}%` }}
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <span className="inline-block h-0.5 w-3 rounded" style={{ background: VIZ.series[0] }} />{' '}
                {format(cur.value)}
              </span>
              <span className="text-stone-300">{cur.label}</span>
              {cur.detail && <span className="block text-stone-400">{cur.detail}</span>}
            </div>
          )}
          <span id={descId} className="sr-only" aria-live="polite">
            {cur ? `${cur.label}: ${format(cur.value)}${cur.detail ? `, ${cur.detail}` : ''}` : ''}
          </span>
        </div>
      </div>
      <div className="ml-14 flex text-[11px] text-stone-500" aria-hidden>
        {data.map((d, i) => (
          <span key={d.key} className="flex-1 overflow-visible pt-1.5 text-center whitespace-nowrap">
            {i % labelEvery === 0 ? d.label : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Ranked horizontal bars (meter list) ──────────────────────────────────────

export function RankedBars({
  rows,
  format,
  secondary,
}: {
  rows: { label: string; value: number }[];
  format: (v: number) => string;
  secondary?: (i: number) => string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  // One label column for every row (so bars share a baseline), sized to the longest label, capped.
  const labelCh = Math.min(20, Math.max(3, ...rows.map((r) => r.label.length)));
  const columns = `minmax(0, ${labelCh + 1}ch) 1fr auto`;
  return (
    <ul className="space-y-2.5">
      {rows.map((r, i) => (
        <li
          key={r.label}
          className="grid items-center gap-3 text-sm"
          style={{ gridTemplateColumns: columns }}
          title={`${r.label}: ${format(r.value)}`}
        >
          <span className="truncate text-stone-700">{r.label}</span>
          <span className="h-3 overflow-hidden" aria-hidden>
            {/* Square at the baseline (left), 4px rounded data-end. */}
            <span
              className="block h-full rounded-r-[4px]"
              style={{ width: `${(r.value / max) * 100}%`, background: VIZ.series[0] }}
            />
          </span>
          <span className="tabular text-right font-medium text-stone-900">
            {format(r.value)}
            {secondary && <span className="ml-2 font-normal text-stone-500">{secondary(i)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ── Tall segmented bar (one whole, <= 6 parts) ───────────────────────────────

export function SegmentedBar({
  parts,
  format,
  label,
}: {
  parts: { label: string; value: number }[];
  format: (v: number) => string;
  label: string;
}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const [active, setActive] = useState<number | null>(null);
  if (total <= 0)
    return <p className="py-6 text-center text-sm text-stone-400">No payments in this period</p>;
  const shown = parts
    .map((p, i) => ({ ...p, color: VIZ.series[i % VIZ.series.length]!, share: p.value / total }))
    .filter((p) => p.value > 0);
  return (
    <div>
      <div
        className="relative flex h-7 gap-0.5"
        role="img"
        aria-label={`${label}: ${shown.map((p) => `${p.label} ${format(p.value)} (${Math.round(p.share * 100)}%)`).join(', ')}`}
      >
        {shown.map((p, i) => (
          <div
            key={p.label}
            className="flex h-full items-center overflow-visible rounded-[4px] px-2 text-xs font-semibold text-white"
            style={{ width: `${p.share * 100}%`, background: p.color }}
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
          >
            {/* Printed only where it fits; otherwise the legend, tooltip and table carry it. */}
            {p.share >= 0.12 && `${Math.round(p.share * 100)}%`}
          </div>
        ))}
        {active !== null && shown[active] && (
          <div className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-lg">
            <span className="block text-sm font-semibold">{format(shown[active].value)}</span>
            <span className="text-stone-300">
              {shown[active].label} · {Math.round(shown[active].share * 100)}%
            </span>
          </div>
        )}
      </div>
      <ul className="mt-4 space-y-1.5 text-sm">
        {shown.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
            <span className="flex-1 text-stone-700">{p.label}</span>
            <span className="tabular font-medium text-stone-900">{format(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

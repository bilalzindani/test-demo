import type { ReactNode } from 'react';
import { useDocumentTitle } from '../../lib/hooks';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  useDocumentTitle(`${title} · TableFlow`);
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-stone-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Text field for an amount typed in major units ("1250.50"), stored as integer minor units. */
export const majorString = (minor: number, exponent = 2) =>
  (minor / 10 ** exponent).toFixed(minor % 10 ** exponent === 0 ? 0 : exponent);

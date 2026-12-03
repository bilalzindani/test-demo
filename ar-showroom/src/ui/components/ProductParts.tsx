import { useMemo, useState, type ReactNode } from 'react';
import type { ConfigurableProduct, Product, Selection } from '../../data/types';
import { Link } from '../../router';
import { formatPrice } from '../../utils/format';
import { formatDimensions, formatLength, parseLength, type Dimensions, type UnitSystem } from '../../utils/units';
import { checkFit, clearanceText, CLEARANCE_TIPS } from '../../utils/fit';
import { productDimensions, productPrice } from '../../data/catalog';
import { unitsStore, useStore, savedStore } from '../../state/store';
import { assetUrl } from '../../utils/assets';
import { Icon } from './Icon';

// ── Product card ────────────────────────────────────────────────────────────

export function ProductCard({ product }: { product: Product }) {
  const units = useStore(unitsStore);
  const saved = useStore(savedStore).includes(product.id);
  const dims = productDimensions(product);
  const badge = product.kind === 'configurable' ? 'Made to measure' : product.kind === 'studio' ? 'My product' : product.badge;
  return (
    <Link to={`/p/${encodeURIComponent(product.id)}`} className="card" data-testid="product-card">
      <div className="card__media">
        {product.thumbnail ? (
          <img src={assetUrl(product.thumbnail)} alt="" loading="lazy" decoding="async" width={400} height={400} />
        ) : (
          <Icon name="cube" />
        )}
        {badge && <span className={`card__badge${product.kind !== 'model' ? ' card__badge--mtm' : ''}`}>{badge}</span>}
        <span className="card__ar">
          <Icon name="ar" /> View in AR
        </span>
        {saved && (
          <span className="card__badge" style={{ left: 'auto', right: 10 }} aria-label="Saved">
            <Icon name="heart" filled style={{ width: 13, height: 13, color: 'var(--accent)', verticalAlign: '-2px' }} />
          </span>
        )}
      </div>
      <div className="card__body">
        <span className="card__name">{product.name}</span>
        <span className="card__dims">{formatDimensions(dims, units)}</span>
        <span className="card__price">
          {product.kind === 'configurable' && <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 13 }}>from </span>}
          {product.price > 0 ? formatPrice(productPrice(product)) : '—'}
        </span>
      </div>
    </Link>
  );
}

// ── Options (made-to-measure) ───────────────────────────────────────────────

export function OptionsPanel({
  product,
  selection,
  onChange,
}: {
  product: ConfigurableProduct;
  selection: Selection;
  onChange: (next: Selection) => void;
}) {
  return (
    <section className="panel" aria-labelledby="options-title">
      <h2 id="options-title">Make it yours</h2>
      {product.options.map((group) => {
        const current = group.choices.find((c) => c.id === selection[group.id]);
        return (
          <div className="option-group" key={group.id} role="group" aria-label={group.label}>
            <div className="option-group__label">
              {group.label}
              {current && <span>{current.label}</span>}
            </div>
            {group.kind === 'swatch' ? (
              <div className="swatches">
                {group.choices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="swatch"
                    style={{ background: c.swatch }}
                    aria-pressed={selection[group.id] === c.id}
                    aria-label={`${c.label}${c.priceDelta ? `, +${formatPrice(c.priceDelta)}` : ''}`}
                    title={`${c.label}${c.priceDelta ? ` (+${formatPrice(c.priceDelta)})` : ''}`}
                    onClick={() => onChange({ ...selection, [group.id]: c.id })}
                  />
                ))}
              </div>
            ) : (
              <div className="size-choices">
                {group.choices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="size-choice"
                    aria-pressed={selection[group.id] === c.id}
                    onClick={() => onChange({ ...selection, [group.id]: c.id })}
                  >
                    <strong>{c.label}</strong>
                    {(c.hint || c.priceDelta) && (
                      <small>
                        {c.hint}
                        {c.hint && c.priceDelta ? ' · ' : ''}
                        {c.priceDelta ? `+${formatPrice(c.priceDelta)}` : ''}
                      </small>
                    )}
                  </button>
                ))}
              </div>
            )}
            {group.id === 'shape' && <p className="tip">Left/right as you face the sofa.</p>}
          </div>
        );
      })}
    </section>
  );
}

// ── Dimensions ──────────────────────────────────────────────────────────────

export function DimensionsPanel({ dims, units }: { dims: Dimensions; units: UnitSystem }) {
  const other: UnitSystem = units === 'metric' ? 'imperial' : 'metric';
  const cells: [string, number][] = [
    ['Width', dims.width],
    ['Depth', dims.depth],
    ['Height', dims.height],
  ];
  return (
    <section className="panel" aria-labelledby="dims-title">
      <h2 id="dims-title">Dimensions</h2>
      <div className="dims">
        {cells.map(([label, m]) => (
          <div className="dims__cell" key={label}>
            <span>{label}</span>
            <strong>{formatLength(m, units)}</strong>
            <span>{formatLength(m, other)}</span>
          </div>
        ))}
      </div>
      <p className="dims__note">
        <Icon name="check" /> Measured from the 3D model itself: what you see in AR is exactly this size.
      </p>
    </section>
  );
}

// ── Fit checker ─────────────────────────────────────────────────────────────

export function FitChecker({ dims, category, units }: { dims: Dimensions; category: string; units: UnitSystem }) {
  const [inputs, setInputs] = useState({ width: '', depth: '', height: '' });
  const parsed = useMemo(
    () => ({
      width: parseLength(inputs.width, units),
      depth: parseLength(inputs.depth, units),
      height: parseLength(inputs.height, units),
    }),
    [inputs, units],
  );
  const ready = parsed.width != null && parsed.depth != null;
  const result = ready ? checkFit(dims, { width: parsed.width!, depth: parsed.depth!, height: parsed.height }) : null;
  const tip = CLEARANCE_TIPS[category];
  const unitLabel = units === 'metric' ? 'cm' : 'in';
  const f = (m: number) => formatLength(Math.abs(m), units);

  let body: ReactNode = <>Enter the free space you measured to check this fits.</>;
  let tone = 'idle';
  if (result) {
    const { spare } = result;
    if (result.fits) {
      tone = 'ok';
      body = (
        <>
          <strong>{result.rotated ? 'Fits if you turn it sideways' : 'It fits'}</strong>
          {f(spare.width)} to spare in width, {f(spare.depth)} in depth
          {spare.height != null ? `, ${f(spare.height)} in height` : ''}.
          {tip && tip.meters > 0 && Math.min(spare.width, spare.depth) < tip.meters && (
            <> Tight for walking around, though: {clearanceText(tip.text, units).replace(/^./, (c) => c.toLowerCase())}</>
          )}
        </>
      );
    } else {
      tone = 'bad';
      const over = (Object.entries(spare) as [string, number | null][]).filter(([, v]) => v != null && v < 0);
      body = (
        <>
          <strong>Too big for this space</strong>
          {over.map(([k, v]) => `${f(v!)} too ${k === 'width' ? 'wide' : k === 'depth' ? 'deep' : 'tall'}`).join(', ')}
          . Try a smaller size{category === 'sofas' || category === 'rugs' ? ' or layout' : ''}.
        </>
      );
    }
  }

  return (
    <section className="panel" aria-labelledby="fit-title">
      <h2 id="fit-title">Will it fit?</h2>
      <div className="fit-inputs">
        {(['width', 'depth', 'height'] as const).map((k) => (
          <div className="field" key={k}>
            <label htmlFor={`fit-${k}`}>
              {k === 'width' ? 'Space width' : k === 'depth' ? 'Space depth' : 'Max height'} ({unitLabel})
            </label>
            <input
              id={`fit-${k}`}
              inputMode="decimal"
              autoComplete="off"
              placeholder={k === 'height' ? 'optional' : units === 'metric' ? 'e.g. 240' : 'e.g. 94'}
              value={inputs[k]}
              onChange={(e) => setInputs((s) => ({ ...s, [k]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <div className={`fit-result fit-result--${tone}`} role="status" aria-live="polite">
        <Icon name={tone === 'ok' ? 'check' : tone === 'bad' ? 'close' : 'ruler'} />
        <div>{body}</div>
      </div>
      {tip && <p className="tip">{clearanceText(tip.text, units)}</p>}
    </section>
  );
}

export function priceLabel(product: Product, selection: Selection): string {
  return product.price > 0 ? formatPrice(productPrice(product, selection)) : 'Price on request';
}

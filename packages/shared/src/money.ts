/**
 * Money is always an integer number of minor units (paisa, cents...).
 * Never use floats for stored or computed amounts.
 */

/** Currencies whose minor unit exponent is not 2. Everything else defaults to 2. */
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX', 'XAF', 'XOF']);

export function currencyExponent(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
}

export function assertMinor(value: number, label = 'amount'): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be an integer number of minor units, got ${value}`);
  }
}

/**
 * amount × bps / 10 000, rounded half-up, using integer arithmetic only.
 * Both arguments must be non-negative integers.
 */
export function applyBps(amount: number, bps: number): number {
  assertMinor(amount);
  assertMinor(bps, 'bps');
  if (amount < 0 || bps < 0) throw new RangeError('applyBps expects non-negative values');
  return Math.floor((amount * bps + 5_000) / 10_000);
}

/** Converts a major-unit decimal typed by a human (e.g. "1250.50") to minor units. */
export function toMinor(major: number | string, currency: string): number {
  const exp = currencyExponent(currency);
  const n = typeof major === 'string' ? Number(major.replace(/,/g, '')) : major;
  if (!Number.isFinite(n)) throw new RangeError(`Invalid amount: ${major}`);
  return Math.round(n * 10 ** exp);
}

export function toMajor(minor: number, currency: string): number {
  return minor / 10 ** currencyExponent(currency);
}

/**
 * Formats minor units for display. Whole amounts drop the decimals ("Rs 1,250"),
 * fractional ones keep them ("Rs 1,250.50").
 */
export function formatMoney(minor: number, currency: string, locale = 'en-PK'): string {
  const exp = currencyExponent(currency);
  const whole = exp === 0 || minor % 10 ** exp === 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: whole ? 0 : exp,
    maximumFractionDigits: whole ? 0 : exp,
  }).format(toMajor(minor, currency));
}

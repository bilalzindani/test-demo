/**
 * White-label settings. Change these to re-brand the whole app for a furniture company.
 * Colours are also exposed as CSS variables in src/styles/global.css.
 */
export const BRAND = {
  name: 'Roomora',
  tagline: 'See it in your room. True to size.',
  description:
    'Browse furniture in 3D and place it in your own room through your phone camera, at exact real-world size.',
  /** ISO 4217 currency code used for all prices. Prices in the catalogue are sample values. */
  currency: 'USD',
  /** Locale for number/price formatting. `undefined` = the visitor's browser locale. */
  locale: undefined as string | undefined,
  /** Shown in the footer and the Studio. Leave empty to hide. */
  contactEmail: '',
  /** Optional: send shoppers to your real store. `{id}` is replaced with the product id. */
  buyUrlTemplate: '',
} as const;

export type Brand = typeof BRAND;

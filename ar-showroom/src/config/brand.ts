/**
 * White-label settings. Change these to re-brand the whole app for a furniture company.
 * Colours are exposed as CSS variables in src/styles/global.css.
 */
export interface Brand {
  name: string;
  tagline: string;
  description: string;
  /** ISO 4217 currency code used for all prices. Prices in the catalogue are sample values. */
  currency: string;
  /** Locale for number/price formatting. `undefined` = the visitor's browser locale. */
  locale: string | undefined;
  /** Shown in the footer and the Studio. Leave empty to hide. */
  contactEmail: string;
  /**
   * Optional: send shoppers to your real store ("Buy now" on the product page and in the iOS AR
   * banner). `{id}` is replaced with the product id, e.g. 'https://shop.example.com/products/{id}'.
   */
  buyUrlTemplate: string;
}

export const BRAND: Brand = {
  name: 'Roomora',
  tagline: 'See it in your room. True to size.',
  description:
    'Browse furniture in 3D and place it in your own room through your phone camera, at exact real-world size.',
  currency: 'USD',
  locale: undefined,
  contactEmail: '',
  buyUrlTemplate: '',
};

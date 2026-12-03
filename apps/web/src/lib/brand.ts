import type { CSSProperties } from 'react';

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

const INK_DARK = '#1c1917';
const INK_DARK_L = luminance(INK_DARK);

/** CSS variables that re-skin the guest app in the restaurant's colour, with a readable ink colour on top. */
export function brandStyle(color: string | null | undefined): CSSProperties | undefined {
  if (!color || !/^#[0-9a-fA-F]{6}$/.test(color)) return undefined;
  const l = luminance(color);
  // Pick whichever of white / near-black has the higher WCAG contrast ratio against the brand colour.
  const ink = 1.05 / (l + 0.05) >= (l + 0.05) / (INK_DARK_L + 0.05) ? '#ffffff' : INK_DARK;
  return { '--color-brand': color, '--color-brand-ink': ink } as CSSProperties;
}

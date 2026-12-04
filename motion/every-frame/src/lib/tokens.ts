import type React from 'react';

// ── Palette: a risograph pencil test. Paper, three spot inks, a pencil. ───────────────────
// Blue is the key plate (type, lines). Yellow is the second plate (floods, highlighter, the misregistered
// double hit). Fluorescent pink is the third plate and belongs to the dot alone: whatever is pink, the dot did.
export const C = {
  paper: '#f3ead9', // warm animation paper
  paper2: '#e6d9bf', // the sheet under the sheet, tape
  blue: '#2c43c6', // riso blue
  blueDeep: '#1d2b86', // blue over blue (two hits): the desk
  yellow: '#ffc93a', // sunflower
  pink: '#ff4f9a', // fluorescent pink: the dot
  graphite: '#36323b', // pencil
  red: '#e8452c', // pink over yellow (overprint), for the one thing that hurts: the impact frame
};

export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export type Ground = 'cream' | 'blue' | 'yellow';
export type GroundInk = { bg: string; fg: string; hand: string; dim: string; line: string; plate: string };
export const GROUND: Record<Ground, GroundInk> = {
  // fg: the ink type is printed in · hand: pencil notes · plate: the misregistered second hit under big type
  cream: { bg: C.paper, fg: C.blue, hand: C.graphite, dim: alpha(C.graphite, 0.58), line: alpha(C.graphite, 0.3), plate: C.yellow },
  blue: { bg: C.blue, fg: C.paper, hand: C.paper, dim: alpha(C.paper, 0.66), line: alpha(C.paper, 0.34), plate: C.yellow },
  yellow: { bg: C.yellow, fg: C.blue, hand: C.graphite, dim: alpha(C.graphite, 0.62), line: alpha(C.graphite, 0.34), plate: C.paper },
};

// ── Type: one face for the things the film is about, one hand for the animator's notes ────
export const F = {
  display: '"Fraunces", Georgia, serif',
  hand: '"Caveat", "Comic Sans MS", cursive',
};

// Fraunces, set big: optical size 144, fully soft, wonky. Variable weight 100–900.
export const display = (size: number, wght = 900, track = -0.02, italic = false): React.CSSProperties => ({
  fontFamily: F.display,
  fontStyle: italic ? 'italic' : 'normal',
  fontSize: size,
  fontVariationSettings: `'wght' ${wght.toFixed(1)}, 'opsz' 144, 'SOFT' 100, 'WONK' 1`,
  letterSpacing: `${track}em`,
  lineHeight: 0.9,
  whiteSpace: 'pre',
});

// Caveat, the animator's pencil. Variable weight 400–700.
export const hand = (size: number, wght = 560, track = 0): React.CSSProperties => ({
  fontFamily: F.hand,
  fontSize: size,
  fontVariationSettings: `'wght' ${wght}`,
  letterSpacing: `${track}em`,
  lineHeight: 1,
  whiteSpace: 'pre',
});

// Glyph geometry measured from the font files with fontTools (opsz 144, SOFT 100, WONK 1), in em.
export const GLYPH = {
  // tittle of the roman i by weight: centre x from the glyph origin, centre y above the baseline, diameter
  iDot: { 100: [0.0975, 0.5858, 0.075], 300: [0.1079, 0.5863, 0.1], 500: [0.1235, 0.5872, 0.137], 700: [0.1391, 0.588, 0.175], 900: [0.1495, 0.5885, 0.2] } as Record<number, [number, number, number]>,
  dotlessTop: { 100: 0.4285, 300: 0.4345, 500: 0.4435, 700: 0.4525, 900: 0.4585 } as Record<number, number>,
  // italic i at wght 800: tittle centre and diameter
  iDotItalic800: [0.236, 0.602, 0.2] as [number, number, number],
  // k at wght 900: the stem spans x 0.0555–0.245 em, ascender 0.755 em, x-height 0.448 em
  kStem: [0.0555, 0.245] as [number, number],
  xHeight900: 0.448,
  ascender900: 0.755,
  // period at wght 800: centre x, centre y above baseline, diameter
  period800: [0.1368, 0.092, 0.21] as [number, number, number],
};

export const W = 1920;
export const H = 1080;
export const MARGIN = 150;

import type React from 'react';

// ── Palette: three inks and a pencil. Strict. ─────────────────────────────
export const C = {
  ink: '#0d0d0c', // warm near-black
  ink2: '#191917',
  bone: '#ece8df', // paper
  bone2: '#dcd6ca',
  signal: '#ff3d1c', // vermilion: the "decision" colour, only for the thing that matters
  pencil: '#8d877c', // annotations, hairlines
};

export type Ground = 'ink' | 'bone' | 'signal';
export const GROUND: Record<Ground, { bg: string; fg: string; dim: string; line: string }> = {
  ink: { bg: C.ink, fg: C.bone, dim: 'rgba(236,232,223,0.48)', line: 'rgba(236,232,223,0.22)' },
  bone: { bg: C.bone, fg: C.ink, dim: 'rgba(13,13,12,0.5)', line: 'rgba(13,13,12,0.2)' },
  signal: { bg: C.signal, fg: C.ink, dim: 'rgba(13,13,12,0.58)', line: 'rgba(13,13,12,0.28)' },
};

export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// ── Type ───────────────────────────────────────────────────────────────────
export const F = {
  sans: '"Archivo", "Helvetica Neue", Arial, sans-serif',
  serif: '"Instrument Serif", Georgia, serif',
  mono: '"JetBrains Mono", "SF Mono", Menlo, monospace',
};

// Archivo with explicit variable axes (wght 100–900, wdth 62–125)
export const archivo = (size: number, wght = 800, wdth = 100, track = -0.04): React.CSSProperties => ({
  fontFamily: F.sans,
  fontSize: size,
  fontVariationSettings: `'wght' ${wght.toFixed(1)}, 'wdth' ${wdth.toFixed(2)}`,
  letterSpacing: `${track}em`,
  lineHeight: 0.9,
  whiteSpace: 'pre',
});

export const serifItalic = (size: number): React.CSSProperties => ({
  fontFamily: F.serif,
  fontStyle: 'italic',
  fontWeight: 400,
  fontSize: size,
  letterSpacing: '-0.01em',
  lineHeight: 1,
  whiteSpace: 'pre',
});

export const mono = (size: number, wght = 500, track = 0.06): React.CSSProperties => ({
  fontFamily: F.mono,
  fontSize: size,
  fontVariationSettings: `'wght' ${wght}`,
  letterSpacing: `${track}em`,
  lineHeight: 1.2,
  whiteSpace: 'pre',
  fontVariantNumeric: 'tabular-nums',
});

// Narrative caption (Q11: >= 56px effective height)
export const caption = (size = 58): React.CSSProperties => ({ ...archivo(size, 520, 100, -0.02), lineHeight: 1.05 });

export const W = 1920;
export const H = 1080;
export const MARGIN = 150;

import type React from "react";
// Penny brand system — warm copper/amber/blush on ink, cream for daylight moments,
// teal as the "done / matched" signal.
export const C = {
  ink: "#09080C",
  ink2: "#121018",
  plum: "#2A1530",
  cream: "#FBF6EF",
  creamDeep: "#F3E9DC",
  text: "#F6F1EA",
  textDim: "rgba(246,241,234,0.56)",
  textFaint: "rgba(246,241,234,0.32)",
  inkText: "#17141C",
  copper: "#FF7A45",
  amber: "#FFB547",
  blush: "#FF8FA3",
  rose: "#E8506E",
  peach: "#FFD3B0",
  teal: "#5FE3CC",
  tealDeep: "#1E9C8A",
  red: "#FF5A5F",
  violet: "#9C8CFF",
  sky: "#7CC6FF",
};

export const GRADIENT_TEXT = `linear-gradient(100deg, ${C.copper} 0%, ${C.amber} 38%, ${C.blush} 72%, ${C.copper} 100%)`;

// Typography is set per cut through CSS variables on the composition root (see TYPE below),
// so every scene reads the same tokens and v1/v2 differ only in the values.
export const FONT = {
  sans: "var(--font-sans)",
  serif: "var(--font-serif)",
  mono: "var(--font-mono)",
  receipt: "var(--font-receipt)",
};

export type Cut = "v1" | "v2";

/** Accent-serif size: v1's Instrument Serif is condensed, so it runs larger than DM Serif Display does in v2. */
export const serifPx = (px: number) => `calc(${px}px * var(--serif-scale))`;

/** Small UI labels: plain sans in v1, tracked uppercase Geist Mono in v2. */
export const label = (px: number): React.CSSProperties => ({
  fontFamily: "var(--font-label)",
  fontSize: `calc(${px}px * var(--label-scale))`,
  textTransform: "var(--label-case)" as React.CSSProperties["textTransform"],
  letterSpacing: "var(--label-track)",
});

const vars = (o: Record<string, string | number>) => o as React.CSSProperties;

export const TYPE: Record<Cut, React.CSSProperties> = {
  v1: vars({
    "--font-sans": "'Inter Var', 'Inter', system-ui, sans-serif",
    "--font-serif": "'Instrument Serif', Georgia, serif",
    "--font-mono": "monospace",
    "--font-receipt": "'Courier New', monospace",
    "--font-label": "var(--font-sans)",
    "--head-weight": 520,
    "--head-track": "-0.042em",
    "--serif-scale": 1,
    "--serif-weight": 400,
    "--serif-track": "-0.01em",
    "--label-scale": 1,
    "--label-case": "none",
    "--label-track": "normal",
  }),
  // Geist ≈ SF Pro Display (the references' face) · DM Serif Display italic for the accent words:
  // a bold, high-contrast display italic that carries the gradient · Geist Mono for data labels,
  // as in the IncomeAI reel. All three are SIL OFL 1.1.
  v2: vars({
    "--font-sans": "'Geist', system-ui, sans-serif",
    "--font-serif": "'DM Serif Display', Georgia, serif",
    "--font-mono": "'Geist Mono', ui-monospace, monospace",
    "--font-receipt": "'Geist Mono', ui-monospace, monospace",
    "--font-label": "'Geist Mono', ui-monospace, monospace",
    "--head-weight": 540,
    "--head-track": "-0.045em",
    "--serif-scale": 0.87,
    "--serif-weight": 400,
    "--serif-track": "-0.02em",
    "--label-scale": 0.8,
    "--label-case": "uppercase",
    "--label-track": "0.06em",
  }),
};

export const glass = (radius = 28, strength = 1): React.CSSProperties => ({
  background: `linear-gradient(180deg, rgba(255,255,255,${0.085 * strength}) 0%, rgba(255,255,255,${0.035 * strength}) 100%)`,
  border: "1px solid rgba(255,255,255,0.13)",
  borderRadius: radius,
  boxShadow:
    "0 50px 120px -20px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.03)",
});

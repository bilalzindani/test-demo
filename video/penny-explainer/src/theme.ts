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

export type Cut = "v1" | "v2" | "v3";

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

const V2_TYPE = vars({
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
});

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
  v2: V2_TYPE,
  // v3 keeps the v2 type
  v3: V2_TYPE,
};

// v3's light floor: a warm pastel ground. Scenes on it get ink words and dark UI cards through these variables;
// everywhere else the fallbacks (the v1/v2 values) apply, so v1 and v2 render exactly as before.
export const FLOOR = { base: "#F4E7DB", deep: "#EBD9CA" };
export const INK_ACCENT = "linear-gradient(100deg, #FF6A3D 0%, #E8506E 45%, #A9408F 80%, #FF6A3D 100%)";
export const LIGHT_FLOOR = vars({
  "--floor-fg": C.inkText,
  "--floor-dim": "rgba(23,20,28,0.42)",
  "--accent-grad": INK_ACCENT,
  "--glass-bg": "linear-gradient(180deg, #241F2A 0%, #18151D 100%)",
  "--glass-border": "1px solid rgba(255,255,255,0.08)",
  "--glass-shadow": "0 44px 90px -24px rgba(74,38,26,0.5), 0 10px 24px -8px rgba(74,38,26,0.25), inset 0 1px 0 rgba(255,255,255,0.12)",
  "--scene-bg": "transparent",
  "--hi-exit": FLOOR.base,
});

export const glass = (radius = 28, strength = 1): React.CSSProperties => ({
  background: `var(--glass-bg, linear-gradient(180deg, rgba(255,255,255,${0.085 * strength}) 0%, rgba(255,255,255,${0.035 * strength}) 100%))`,
  border: "var(--glass-border, 1px solid rgba(255,255,255,0.13))",
  borderRadius: radius,
  boxShadow:
    "var(--glass-shadow, 0 50px 120px -20px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.03))",
  // a card is dark in every cut, so words inside it stay light even on v3's light floor
  ...vars({ "--floor-fg": C.text, "--floor-dim": C.textDim, "--accent-grad": GRADIENT_TEXT }),
});

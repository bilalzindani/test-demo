import React from "react";
import type { Palette } from "./timeline";

export const PaletteContext = React.createContext<Palette | null>(null);
export const usePal = (): Palette => {
  const p = React.useContext(PaletteContext);
  if (!p) throw new Error("no palette");
  return p;
};

/** "#RRGGBB" + alpha → rgba() */
export const alpha = (hex: string, a: number): string => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export const gradText = (p: Palette) => `linear-gradient(100deg, ${p.a1} 0%, ${p.a2} 38%, ${p.a3} 72%, ${p.a1} 100%)`;
export const inkGrad = (p: Palette) => `linear-gradient(100deg, ${p.inkAccent[0]} 0%, ${p.inkAccent[1]} 45%, ${p.inkAccent[2]} 80%, ${p.inkAccent[0]} 100%)`;

export const FONT = {
  sans: "'Geist', system-ui, sans-serif",
  serif: "'DM Serif Display', Georgia, serif",
  mono: "'Geist Mono', ui-monospace, monospace",
};

/** Accent serif runs a little small next to Geist: scale it up. */
export const serifPx = (px: number) => px * 0.87;

/** Small UI labels: tracked uppercase Geist Mono. */
export const label = (px: number): React.CSSProperties => ({
  fontFamily: FONT.mono,
  fontSize: px * 0.8,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
});

const vars = (o: Record<string, string | number>) => o as React.CSSProperties;

/** Text and card colours for a scene on a dark ground (the defaults). */
export const darkVars = (p: Palette) =>
  vars({
    "--fg": p.text,
    "--fg-dim": alpha(p.text, 0.56),
    "--fg-faint": alpha(p.text, 0.32),
    "--accent-grad": gradText(p),
    "--glass-bg": "linear-gradient(180deg, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0.035) 100%)",
    "--glass-border": "1px solid rgba(255,255,255,0.13)",
    "--glass-shadow": "0 50px 120px -20px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.03)",
  });

/** On the light floor: ink words, a deeper accent gradient, and dark UI cards. */
export const lightVars = (p: Palette) =>
  vars({
    "--fg": p.inkText,
    "--fg-dim": alpha(p.inkText, 0.42),
    "--fg-faint": alpha(p.inkText, 0.28),
    "--accent-grad": inkGrad(p),
    "--glass-bg": `linear-gradient(180deg, ${p.card} 0%, ${p.ink} 160%)`,
    "--glass-border": "1px solid rgba(255,255,255,0.08)",
    "--glass-shadow": `0 44px 90px -24px ${alpha(p.deep, 0.5)}, 0 10px 24px -8px ${alpha(p.deep, 0.25)}, inset 0 1px 0 rgba(255,255,255,0.12)`,
  });

/** A UI card. Cards are dark on every floor, so the words inside them are always light. */
export const glass = (p: Palette, radius = 28): React.CSSProperties => ({
  background: "var(--glass-bg)",
  border: "var(--glass-border)",
  borderRadius: radius,
  boxShadow: "var(--glass-shadow)",
  color: p.text,
  ...vars({ "--fg": p.text, "--fg-dim": alpha(p.text, 0.56), "--fg-faint": alpha(p.text, 0.32), "--accent-grad": gradText(p) }),
});

/** An opaque dark card (toasts, inputs, pills) that reads the same on any floor. */
export const solid = (p: Palette, radius = 28): React.CSSProperties => ({
  ...glass(p, radius),
  background: alpha(p.card, 0.95),
});

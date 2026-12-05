import React from "react";
import type { Floor, Look, Palette } from "./timeline";

/** The look a timeline without one gets: the original aurora style. */
export const AURORA: Look = {
  name: "aurora",
  floors: "penny",
  ground: "aurora",
  font: { head: "Geist", sans: "Geist", accent: "DM Serif Display", mono: "Geist Mono", weight: 540, tracking: -0.045, accentItalic: true, accentScale: 1.01, upper: false },
  align: "center",
  enter: "blur",
  accent: "serif",
  cut: "blur",
  mark: "orb",
  card: "glass",
  reveal: "light",
  payoff: "dusk",
  end: "black",
  grain: 0.075,
  vignette: 0.5,
  glow: 1,
  push: 0.035,
  punch: 1.08,
  score: "bright",
};

export const LookContext = React.createContext<{ look: Look; initial: string }>({ look: AURORA, initial: "A" });
export const useLook = () => React.useContext(LookContext).look;
export const useInitial = () => React.useContext(LookContext).initial;

const rgb = (h: string) => {
  const x = parseInt(h.replace("#", ""), 16);
  return [(x >> 16) & 255, (x >> 8) & 255, x & 255].map((v) => v / 255);
};
/** Relative luminance (WCAG) of a "#RRGGBB" colour. */
export const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Mix two "#RRGGBB" colours. */
export const mixHex = (a: string, b: string, t: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return "#" + x.map((v, i) => Math.round((v * (1 - t) + y[i] * t) * 255).toString(16).padStart(2, "0")).join("");
};

/** The flat colour of a floor (the ground may add light, texture or shapes on top). */
export const floorBg = (f: Floor | string, p: Palette): string => {
  if (f === "light") return p.floor;
  if (f === "black") return "#050407";
  if (f === "accent") return p.accentFloor ?? p.a1;
  if (/^c\d$/.test(f)) {
    const bs = p.blocks && p.blocks.length ? p.blocks : [p.a1, p.a2, p.a3];
    return bs[Number(f.slice(1)) % bs.length];
  }
  return p.ink;
};

/** Whether words on this floor are set dark (on a light ground) or light. */
export const floorTone = (f: Floor | string, p: Palette): "light" | "dark" => {
  if (f === "light") return "light";
  if (f === "dark" || f === "black" || f === "own") return "dark";
  return lum(floorBg(f, p)) > 0.36 ? "light" : "dark";
};

/** Floors that are a field of one colour (accent, blocks): their accent is set in ink or paper, not a hue. */
export const isField = (f: Floor | string) => f === "accent" || /^c\d$/.test(f);

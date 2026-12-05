import React from "react";
import type { Floor, Look, Palette } from "./timeline";
import { floorBg, floorTone, isField, lum, mixHex } from "./look";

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

/** The look's typefaces, as CSS variables set once on the film's root (Launch.tsx, rootVars). */
export const FONT = {
  head: "var(--font-head)",
  sans: "var(--font-sans)",
  serif: "var(--font-accent)",
  mono: "var(--font-mono)",
};

/** Accent-font size: DM Serif runs small next to Geist (× 0.87 of a 1.16× size); other looks scale by --accent-k. */
export const serifPx = (px: number) => `calc(${(px * 0.87).toFixed(2)}px * var(--accent-k, 1))`;

const stack = (f: string, fallback: string) => `'${f}', ${fallback}`;

/** Root variables for a look: fonts, accent-font style and size, letter case. */
export const rootVars = (look: Look) =>
  vars({
    "--font-head": stack(look.font.head, look.font.head.includes("Mono") ? "ui-monospace, monospace" : look.font.head.includes("Serif") ? "Georgia, serif" : "system-ui, sans-serif"),
    "--font-sans": stack(look.font.sans, look.font.sans.includes("Mono") ? "ui-monospace, monospace" : "system-ui, sans-serif"),
    "--font-accent": stack(look.font.accent, look.font.accentItalic ? "Georgia, serif" : "system-ui, sans-serif"),
    "--font-mono": stack(look.font.mono, "ui-monospace, monospace"),
    "--accent-style": look.font.accentItalic ? "italic" : "normal",
    "--accent-weight": look.font.accentItalic ? 400 : Math.min(900, look.font.weight + 100),
    "--accent-k": look.font.accentScale / 1.01,
    "--radius-k": radiusK(look),
  });

const radiusK = (look: Look) =>
  ({ glass: 1, raised: 0.75, flat: look.ground === "block" ? 1.25 : 0.2, key: 0.45, bracket: 0.12, paper: 0.6 })[look.card] ?? 1;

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

/** Card treatment by look (looks.json "card"): background, border and shadow of every UI card. */
export const cardVars = (p: Palette, look: Look, tone: "light" | "dark") => {
  const c = p.a2;
  const corner = (pos: string) => `linear-gradient(${c},${c}) ${pos}/26px 2px no-repeat, linear-gradient(${c},${c}) ${pos}/2px 26px no-repeat`;
  switch (look.card) {
    case "raised":
      return vars({
        "--glass-bg": `linear-gradient(180deg, ${mixHex(p.card, "#FFFFFF", 0.035)} 0%, ${p.card} 100%)`,
        "--glass-border": "1px solid rgba(255,255,255,0.085)",
        "--glass-shadow": "0 40px 90px -24px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.08)",
      });
    case "flat":
      return vars({ "--glass-bg": p.card, "--glass-border": "1px solid rgba(255,255,255,0.04)", "--glass-shadow": "none" });
    case "key":
      return vars({ "--glass-bg": p.card, "--glass-border": "3px solid #15121C", "--glass-shadow": `12px 12px 0 ${tone === "light" ? p.a1 : p.a2}` });
    case "bracket":
      return vars({
        "--glass-bg": `${["top left", "top right", "bottom left", "bottom right"].map(corner).join(", ")}, ${alpha(p.card, 0.82)}`,
        "--glass-border": `1px solid ${alpha(c, 0.28)}`,
        "--glass-shadow": `0 0 60px ${alpha(c, 0.08)}, inset 0 0 40px ${alpha(c, 0.05)}`,
      });
    case "paper":
      return vars({
        "--glass-bg": p.card,
        "--glass-border": "1px solid rgba(255,255,255,0.05)",
        "--glass-shadow": "0 34px 60px -30px rgba(48,32,16,0.6), 0 8px 18px -8px rgba(48,32,16,0.35)",
      });
    default:
      return tone === "light"
        ? vars({
            "--glass-bg": `linear-gradient(180deg, ${p.card} 0%, ${p.ink} 160%)`,
            "--glass-border": "1px solid rgba(255,255,255,0.08)",
            "--glass-shadow": `0 44px 90px -24px ${alpha(p.deep, 0.5)}, 0 10px 24px -8px ${alpha(p.deep, 0.25)}, inset 0 1px 0 rgba(255,255,255,0.12)`,
          })
        : vars({
            "--glass-bg": "linear-gradient(180deg, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0.035) 100%)",
            "--glass-border": "1px solid rgba(255,255,255,0.13)",
            "--glass-shadow": "0 50px 120px -20px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.03)",
          });
  }
};

/** Words, accents and cards on a floor: --fg (text), --accent-grad / --accent-solid (the accent word),
 * --accent-on (text on an accent box), --accent-2 (a second plate), and the card variables. */
export const floorVars = (floor: Floor | string, p: Palette, look: Look) => {
  const tone = floorTone(floor, p);
  const bg = floorBg(floor, p);
  const fg = tone === "light" ? p.inkText : p.text;
  let solid: string;
  let grad: string;
  if (isField(floor)) {
    // a field of colour: the accent overprints in ink, or in paper where ink would not read
    solid = lum(bg) > 0.16 ? "#121014" : mixHex(bg, "#FFFFFF", 0.82);
    // print: the other ink overprints the field when it reads on it
    if (look.ground === "print" && p.a1.toLowerCase() !== bg.toLowerCase() && Math.abs(lum(p.a1) - lum(bg)) > 0.12) solid = p.a1;
    if (solid.toLowerCase() === fg.toLowerCase()) solid = tone === "light" ? p.ink : p.floor;
    grad = `linear-gradient(90deg, ${solid}, ${solid})`;
  } else if (tone === "light") {
    solid = p.inkAccent[0];
    grad = inkGrad(p);
  } else {
    solid = p.a1;
    grad = gradText(p);
  }
  const on = lum(solid) > 0.4 ? "#121014" : lum(bg) > 0.3 && Math.abs(lum(bg) - lum(solid)) > 0.25 ? bg : "#FFFFFF";
  // the second plate of a double hit: the other ink, or the paper colour where the other ink would not read
  const other = Math.abs(lum(solid) - lum(p.a1)) > Math.abs(lum(solid) - lum(p.a2)) ? p.a1 : p.a2;
  const plate = isField(floor) ? alpha(solid, 0.45) : Math.abs(lum(other) - lum(bg)) > 0.2 ? other : tone === "light" ? p.a1 : p.text;
  return vars({
    "--fg": fg,
    "--fg-dim": alpha(fg, tone === "light" ? 0.42 : 0.56),
    "--fg-faint": alpha(fg, tone === "light" ? 0.28 : 0.32),
    "--accent-grad": grad,
    "--accent-solid": solid,
    "--accent-on": on,
    "--accent-2": plate,
    "--plate-blend": tone === "light" ? "multiply" : "normal",
    "--floor-bg": bg,
    ...cardVars(p, look, tone),
  });
};

/** A UI card. Cards are dark on every floor, so the words inside them are always light. */
export const glass = (p: Palette, radius = 28): React.CSSProperties => ({
  background: "var(--glass-bg)",
  border: "var(--glass-border)",
  borderRadius: `calc(${radius}px * var(--radius-k, 1))`,
  boxShadow: "var(--glass-shadow)",
  color: p.text,
  ...vars({
    "--fg": p.text,
    "--fg-dim": alpha(p.text, 0.56),
    "--fg-faint": alpha(p.text, 0.32),
    "--accent-grad": gradText(p),
    "--accent-solid": p.a1,
    "--accent-on": lum(p.a1) > 0.4 ? "#121014" : "#FFFFFF",
    "--accent-2": p.a2,
  }),
});

/** An opaque dark card (toasts, inputs, pills) that reads the same on any floor. */
export const solid = (p: Palette, radius = 28): React.CSSProperties => ({
  ...glass(p, radius),
  background: alpha(p.card, 0.95),
});

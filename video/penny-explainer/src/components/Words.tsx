import React from "react";
import { C, FONT, GRADIENT_TEXT, serifPx } from "../theme";
import { ease, phraseWords, tw } from "../lib/time";

export type WordStyle = "normal" | "dim" | "accent" | "serif" | "ink" | "inkDim" | "inkAccent";

type Props = {
  id: string;
  t: number;
  size?: number;
  styles?: Partial<Record<number, WordStyle>>;
  base?: WordStyle;
  lead?: number; // seconds before the spoken word to start revealing
  exitAt?: number; // time to start the exit
  exitDur?: number;
  align?: "left" | "center";
  lineHeight?: number;
  render?: Partial<Record<number, (p: number) => React.ReactNode>>; // custom renderer per word index
  breakAfter?: number[]; // word indices followed by a line break
  range?: [number, number]; // inclusive word index range to show
  style?: React.CSSProperties;
};

const wordCss = (s: WordStyle, size: number): React.CSSProperties => {
  switch (s) {
    case "dim":
      return { color: `var(--floor-dim, ${C.textDim})` };
    case "ink":
      return { color: C.inkText };
    case "inkDim":
      return { color: "rgba(23,20,28,0.45)" };
    case "serif":
      return { fontFamily: FONT.serif, fontStyle: "italic", fontWeight: "var(--serif-weight)", fontSize: serifPx(size * 1.14), letterSpacing: "var(--serif-track)" };
    case "inkAccent":
      return {
        fontFamily: FONT.serif,
        fontStyle: "italic",
        fontWeight: "var(--serif-weight)",
        fontSize: serifPx(size * 1.16),
        letterSpacing: "var(--serif-track)",
        backgroundImage: "linear-gradient(100deg, #FF6A3D 0%, #E8506E 45%, #A9408F 80%, #FF6A3D 100%)",
        backgroundSize: "220% 100%",
        WebkitBackgroundClip: "text",
        backgroundClip: "text",
        color: "transparent",
        paddingRight: "0.08em",
      };
    case "accent":
      return {
        fontFamily: FONT.serif,
        fontStyle: "italic",
        fontWeight: "var(--serif-weight)",
        fontSize: serifPx(size * 1.16),
        letterSpacing: "var(--serif-track)",
        backgroundImage: `var(--accent-grad, ${GRADIENT_TEXT})`,
        backgroundSize: "220% 100%",
        WebkitBackgroundClip: "text",
        backgroundClip: "text",
        color: "transparent",
        paddingRight: "0.08em",
      };
    default:
      return { color: `var(--floor-fg, ${C.text})` };
  }
};

/** Kinetic headline: every word blurs/rises in exactly when the narrator says it. */
export const Words: React.FC<Props> = ({
  id,
  t,
  size = 84,
  styles = {},
  base = "normal",
  lead = 0.07,
  exitAt,
  exitDur = 0.35,
  align = "center",
  lineHeight = 1.12,
  render = {},
  breakAfter = [],
  range,
  style,
}) => {
  const all = phraseWords(id);
  const r0 = range ? range[0] : 0;
  const words = range ? all.slice(range[0], range[1] + 1) : all;
  const exitP = exitAt === undefined ? 0 : tw(t, [exitAt, exitAt + exitDur], [0, 1], ease.in);
  return (
    <div
      style={{
        fontFamily: FONT.sans,
        fontWeight: "var(--head-weight)" as unknown as number,
        fontSize: size,
        letterSpacing: "var(--head-track)",
        lineHeight,
        textAlign: align,
        whiteSpace: "pre-wrap",
        opacity: 1 - exitP,
        filter: exitP > 0 ? `blur(${exitP * 14}px)` : undefined,
        transform: `translateY(${-exitP * 22}px)`,
        ...style,
      }}
    >
      {words.map((w, j) => {
        const i = j + r0;
        const s0 = w.start - lead;
        const p = tw(t, [s0, s0 + 0.42], [0, 1], ease.out);
        const kind = styles[i] ?? base;
        const isAccent = kind === "accent" || kind === "inkAccent";
        const shimmer = isAccent ? tw(t, [s0, s0 + 1.6], [100, 0], ease.soft) : 0;
        const custom = render[i];
        return (
          <React.Fragment key={i}>
            <span
              style={{
                display: "inline-block",
                opacity: p,
                filter: p < 1 ? `blur(${(1 - p) * 16}px)` : undefined,
                transform: `translateY(${(1 - p) * size * 0.28}px) scale(${0.96 + 0.04 * p})`,
                transformOrigin: "50% 80%",
                ...wordCss(kind, size),
                ...(isAccent ? { backgroundPosition: `${shimmer}% 0` } : {}),
              }}
            >
              {custom ? custom(p) : w.text.replace("I'm", "I’m").replace("I'll", "I’ll")}
            </span>
            {j < words.length - 1 ? (breakAfter.includes(i) ? <br /> : " ") : null}
          </React.Fragment>
        );
      })}
    </div>
  );
};

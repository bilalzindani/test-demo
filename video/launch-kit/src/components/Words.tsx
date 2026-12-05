import React from "react";
import { FONT, serifPx } from "../lib/brand";
import { ease, tw } from "../lib/time";
import type { Word } from "../lib/timeline";

type Props = {
  words: Word[];
  t: number;
  size?: number;
  accent?: number[]; // word indices set in the italic serif with the moving gradient
  dim?: number[];
  lead?: number; // seconds before the spoken word to start revealing
  exitAt?: number;
  exitDur?: number;
  align?: "left" | "center";
  lineHeight?: number;
  breakAfter?: number[];
  range?: [number, number]; // inclusive word index range to show
  render?: Partial<Record<number, (p: number) => React.ReactNode>>;
  maxWidth?: number;
  style?: React.CSSProperties;
};

const pretty = (s: string) => s.replace(/'/g, "’");

/** Kinetic headline: every word blurs and rises in exactly when it is spoken. Colours come from the floor (--fg…). */
export const Words: React.FC<Props> = ({
  words: all,
  t,
  size = 88,
  accent = [],
  dim = [],
  lead = 0.07,
  exitAt,
  exitDur = 0.35,
  align = "center",
  lineHeight = 1.12,
  breakAfter = [],
  range,
  render = {},
  maxWidth,
  style,
}) => {
  const r0 = range ? range[0] : 0;
  const words = range ? all.slice(range[0], range[1] + 1) : all;
  const exitP = exitAt === undefined ? 0 : tw(t, [exitAt, exitAt + exitDur], [0, 1], ease.in);
  return (
    <div
      style={{
        fontFamily: FONT.sans,
        fontWeight: 540,
        fontSize: size,
        letterSpacing: "-0.045em",
        lineHeight,
        textAlign: align,
        whiteSpace: "pre-wrap",
        maxWidth,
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
        const isAccent = accent.includes(i);
        const shimmer = isAccent ? tw(t, [s0, s0 + 1.6], [100, 0], ease.soft) : 0;
        const custom = render[i];
        const css: React.CSSProperties = isAccent
          ? {
              fontFamily: FONT.serif,
              fontStyle: "italic",
              fontWeight: 400,
              fontSize: serifPx(size * 1.16),
              letterSpacing: "-0.02em",
              backgroundImage: "var(--accent-grad)",
              backgroundSize: "220% 100%",
              backgroundPosition: `${shimmer}% 0`,
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
              paddingRight: "0.08em",
            }
          : { color: dim.includes(i) ? "var(--fg-dim)" : "var(--fg)" };
        return (
          <React.Fragment key={i}>
            <span
              style={{
                display: "inline-block",
                opacity: p,
                filter: p < 1 ? `blur(${(1 - p) * 16}px)` : undefined,
                transform: `translateY(${(1 - p) * size * 0.28}px) scale(${0.96 + 0.04 * p})`,
                transformOrigin: "50% 80%",
                ...css,
              }}
            >
              {custom ? custom(p) : pretty(w.text)}
            </span>
            {j < words.length - 1 ? (breakAfter.includes(i) ? <br /> : " ") : null}
          </React.Fragment>
        );
      })}
    </div>
  );
};

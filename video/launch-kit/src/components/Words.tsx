import React from "react";
import { Easing } from "remotion";
import { FONT, serifPx } from "../lib/brand";
import { useLook } from "../lib/look";
import { clamp01, ease, rand, spr, tw } from "../lib/time";
import type { Look, Word } from "../lib/timeline";

type Props = {
  words: Word[];
  t: number;
  size?: number;
  accent?: number[]; // word indices set in the look's accent treatment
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
const precise = Easing.bezier(0.7, 0, 0.2, 1);
const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&$@*+=<>/";

/** Glyph noise that locks left to right as p goes 0 → 1 (scramble). */
const scrambled = (text: string, p: number, t: number, seed: number) =>
  text
    .split("")
    .map((ch, i) => {
      if (i < Math.floor(p * text.length + 1e-6) || ch === " " || /[.,!?'’]/.test(ch)) return ch;
      return GLYPHS[Math.floor(rand(seed * 31 + i * 7 + Math.floor(t * 30)) * GLYPHS.length)];
    })
    .join("");

/** How a word arrives, by the look (looks.json "enter"). Returns the word's style and, for typing, how much shows. */
const arrive = (look: Look, t: number, s0: number, size: number, seed: number): { css: React.CSSProperties; shown?: number; mask?: boolean } => {
  switch (look.enter) {
    case "light": {
      // ghosted on the stage from the start, lit when spoken, with a short glint
      const p = tw(t, [s0, s0 + 0.32], [0, 1], ease.out);
      const g = tw(t, [s0, s0 + 0.1]) * (1 - tw(t, [s0 + 0.12, s0 + 0.7]));
      return { css: { opacity: 0.13 + 0.87 * p, textShadow: g > 0.01 ? `0 0 ${18 + 26 * g}px rgba(255,255,255,${0.55 * g})` : undefined } };
    }
    case "mask": {
      const p = tw(t, [s0, s0 + 0.32], [0, 1], precise);
      return { css: { transform: `translateY(${(1 - p) * 108}%)` }, mask: true };
    }
    case "slam": {
      if (t < s0) return { css: { opacity: 0 } };
      const p = tw(t, [s0, s0 + 0.13], [0, 1], ease.out);
      const j = t < s0 + 0.07 ? (rand(seed + Math.floor(t * 30)) - 0.5) * 8 : 0;
      return { css: { transform: `translate(${j}px, ${-j * 0.6}px) scale(${1 + 0.32 * (1 - p)})`, transformOrigin: "50% 70%" } };
    }
    case "pop": {
      const p = spr(t, s0, { stiffness: 320, damping: 14 });
      return { css: { opacity: tw(t, [s0, s0 + 0.08]), transform: `translateY(${(1 - p) * size * 0.35}px) scale(${0.4 + 0.6 * p})`, transformOrigin: "50% 90%" } };
    }
    case "type": {
      // characters typed at ~32 a second from the word's start
      return { css: {}, shown: Math.max(0, (t - s0) * 32) };
    }
    default: {
      const p = tw(t, [s0, s0 + 0.42], [0, 1], ease.out);
      return {
        css: { opacity: p, filter: p < 1 ? `blur(${(1 - p) * 16}px)` : undefined, transform: `translateY(${(1 - p) * size * 0.28}px) scale(${0.96 + 0.04 * p})`, transformOrigin: "50% 80%" },
      };
    }
  }
};

/** The accent word's treatment, by the look (looks.json "accent"). */
const AccentWord: React.FC<{ look: Look; text: string; t: number; s0: number; size: number; seed: number }> = ({ look, text, t, s0, size, seed }) => {
  switch (look.accent) {
    case "signal":
      return (
        <span style={{ color: "var(--accent-solid)", fontWeight: "var(--accent-weight)" as unknown as number, textShadow: look.glow > 0 ? "0 0 34px var(--accent-solid)" : undefined }}>{text}</span>
      );
    case "box": {
      const q = tw(t, [s0 - 0.04, s0 + 0.2], [0, 1], precise);
      return (
        <span
          style={{
            color: q > 0.5 ? "var(--accent-on)" : "var(--fg)",
            backgroundImage: "linear-gradient(var(--accent-solid), var(--accent-solid))",
            backgroundSize: `${q * 100}% 100%`,
            backgroundRepeat: "no-repeat",
            padding: "0 0.12em 0.04em",
            margin: "0 0.07em",
            borderRadius: "0.14em",
          }}
        >
          {text}
        </span>
      );
    }
    case "underline": {
      const q = tw(t, [s0 + 0.28, s0 + 0.62], [0, 1], ease.inOut);
      return (
        <span style={{ position: "relative", color: "var(--accent-solid)", fontFamily: FONT.serif, fontStyle: "var(--accent-style)" as React.CSSProperties["fontStyle"], fontWeight: 400, fontSize: serifPx(size * 1.16), letterSpacing: "-0.01em", paddingRight: "0.06em" }}>
          {text}
          <svg viewBox="0 0 100 12" preserveAspectRatio="none" style={{ position: "absolute", left: "-2%", width: "104%", bottom: "-0.06em", height: "0.2em", overflow: "visible" }}>
            <path d="M1 8 C 20 5, 45 9, 62 6 S 90 4, 99 5" fill="none" stroke="var(--accent-solid)" strokeOpacity={0.78} strokeWidth={size * 0.075} strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - q} />
          </svg>
        </span>
      );
    }
    case "double": {
      // two plates: the second lands off register and is pulled in, a fixed misregistration is left
      const k = spr(t, s0 + 0.05, { stiffness: 260, damping: 11 });
      const dx = 4 + (1 - k) * 18;
      const dy = 3 - (1 - k) * 12;
      return (
        <span style={{ position: "relative", display: "inline-block" }}>
          <span style={{ position: "absolute", left: dx, top: dy, color: "var(--accent-2)", opacity: 0.9 }}>{text}</span>
          <span style={{ position: "relative", color: "var(--accent-solid)", mixBlendMode: "var(--plate-blend)" as React.CSSProperties["mixBlendMode"] }}>{text}</span>
        </span>
      );
    }
    case "select":
      // the word stays in the floor's colour; Words draws the selection frame around where it lands
      return <span>{text}</span>;
    case "scramble": {
      const q = tw(t, [s0, s0 + 0.55], [0, 1], (x) => x);
      return (
        <span style={{ color: q >= 1 ? "var(--accent-solid)" : "var(--fg)", textShadow: q >= 1 && t < s0 + 0.62 ? "0 0 26px var(--accent-solid)" : "0 0 12px var(--accent-solid)" }}>
          {q >= 1 ? text : scrambled(text, q, t, seed)}
        </span>
      );
    }
    default: {
      const shimmer = tw(t, [s0, s0 + 1.6], [100, 0], ease.soft);
      return (
        <span
          style={{
            fontFamily: FONT.serif,
            fontStyle: "var(--accent-style)" as React.CSSProperties["fontStyle"],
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
          }}
        >
          {text}
        </span>
      );
    }
  }
};

/*
 * The "select" accent: the word gets picked like a layer in a design tool. A hairline frame in the signal colour
 * with a faint fill snaps onto the word's final place, then four square handles pop at the corners. It frames where
 * the word lands, not the word in motion, so it sits outside the entrance (and outside a mask's clip).
 * Learned from the selection handles in motion-remix (MaksZeD, MIT); the code is ours.
 */
const SelectFrame: React.FC<{ t: number; s0: number; size: number; settle: number }> = ({ t, s0, size, settle }) => {
  const q = tw(t, [s0 + settle, s0 + settle + 0.12], [0, 1], ease.out);
  if (q <= 0) return null;
  const k = spr(t, s0 + settle + 0.08, { stiffness: 420, damping: 16 });
  const sw = Math.max(2, Math.round(size * 0.026));
  const hs = Math.max(9, Math.round(size * 0.12));
  return (
    <span
      style={{
        position: "absolute",
        left: "-0.1em",
        right: "-0.1em",
        top: "0.08em",
        bottom: "0.02em",
        border: `${sw}px solid var(--accent-solid)`,
        opacity: q,
        transform: `scale(${1.05 - 0.05 * q})`,
        pointerEvents: "none",
      }}
    >
      <span style={{ position: "absolute", inset: 0, background: "var(--accent-solid)", opacity: 0.1 }} />
      {[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => (
        <span
          key={`${x}${y}`}
          style={{
            position: "absolute",
            left: x ? undefined : -hs / 2 - sw / 2,
            right: x ? -hs / 2 - sw / 2 : undefined,
            top: y ? undefined : -hs / 2 - sw / 2,
            bottom: y ? -hs / 2 - sw / 2 : undefined,
            width: hs,
            height: hs,
            background: "#FFFFFF",
            border: `${sw}px solid var(--accent-solid)`,
            boxSizing: "border-box",
            transform: `scale(${k})`,
          }}
        />
      ))}
    </span>
  );
};

/** Kinetic headline: every word arrives exactly when it is spoken, in the look's manner. Colours come from the
 * floor (--fg…), the face and the accent treatment from the look. */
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
  const look = useLook();
  size = size * (look.font.size ?? 1);
  const r0 = range ? range[0] : 0;
  const words = range ? all.slice(range[0], range[1] + 1) : all;
  const exitP = exitAt === undefined ? 0 : tw(t, [exitAt, exitAt + exitDur], [0, 1], ease.in);
  const flat = look.glow <= 0;
  const leftHead = look.align === "left" && align === "center" && size >= 70;
  // the word being typed shows a caret (type)
  const typing = look.enter === "type" ? words.findIndex((w) => t >= w.start - lead && (t - (w.start - lead)) * 32 < w.text.length + 4) : -1;
  return (
    <div
      style={{
        fontFamily: FONT.head,
        fontWeight: look.font.weight,
        fontSize: size,
        letterSpacing: `${look.font.tracking}em`,
        // tight tracking also closes the word space; give it back on heavy faces so words do not run together
        wordSpacing: look.font.weight >= 700 ? `${Math.max(0, -look.font.tracking - 0.02) * 1.6 + 0.02}em` : undefined,
        textTransform: look.font.upper ? "uppercase" : undefined,
        lineHeight,
        textAlign: leftHead ? "left" : align,
        whiteSpace: "pre-wrap",
        maxWidth: leftHead ? Math.min(maxWidth ?? 1640, 1640) : maxWidth,
        marginLeft: leftHead ? "auto" : undefined,
        marginRight: leftHead ? "auto" : undefined,
        opacity: 1 - exitP,
        filter: exitP > 0 && !flat ? `blur(${exitP * 14}px)` : undefined,
        transform: flat ? `translateY(${-exitP * 60}px)` : `translateY(${-exitP * 22}px)`,
        ...style,
      }}
    >
      {words.map((w, j) => {
        const i = j + r0;
        const s0 = w.start - lead;
        const a = arrive(look, t, s0, size, i * 13 + 5);
        const isAccent = accent.includes(i);
        const custom = render[i];
        const text = pretty(w.text);
        let content: React.ReactNode;
        if (custom) content = custom(clamp01((t - s0) / 0.42));
        else if (isAccent) content = <AccentWord look={look} text={text} t={t} s0={s0} size={size} seed={i * 17 + 3} />;
        else content = text;
        if (a.shown !== undefined && !custom) {
          // typed: the shown characters, the rest kept for layout but invisible, a block caret while typing
          const n = Math.floor(a.shown);
          const done = n >= text.length;
          content = (
            <>
              <span style={{ position: "relative" }}>
                {done && isAccent ? content : <span style={{ color: isAccent ? "var(--accent-solid)" : undefined }}>{text.slice(0, n)}</span>}
                {j === typing && Math.floor(t * 4) % 2 === 0 ? <span style={{ position: "absolute", left: "100%", top: "0.08em", width: "0.55em", height: "0.9em", marginLeft: "0.06em", background: "var(--accent-solid)" }} /> : null}
              </span>
              {!done ? <span style={{ opacity: 0 }}>{text.slice(n)}</span> : null}
            </>
          );
        }
        const span = (
          <span style={{ display: "inline-block", color: dim.includes(i) ? "var(--fg-dim)" : "var(--fg)", ...a.css }}>{content}</span>
        );
        const placed = a.mask ? <span style={{ display: "inline-block", overflow: "hidden", verticalAlign: "bottom", padding: "0.06em 0.04em 0.16em", margin: "-0.06em -0.04em -0.16em" }}>{span}</span> : span;
        return (
          <React.Fragment key={i}>
            {isAccent && !custom && look.accent === "select" ? (
              <span style={{ position: "relative", display: "inline-block", verticalAlign: a.mask ? "bottom" : undefined }}>
                {placed}
                {/* snap on once the word has landed: a springy entrance overshoots its box for a moment */}
                <SelectFrame t={t} s0={s0} size={size} settle={look.enter === "pop" || look.enter === "slam" ? 0.3 : 0.12} />
              </span>
            ) : (
              placed
            )}
            {j < words.length - 1 ? (breakAfter.includes(i) ? <br /> : " ") : null}
          </React.Fragment>
        );
      })}
    </div>
  );
};

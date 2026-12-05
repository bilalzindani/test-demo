import React from "react";
import { AbsoluteFill } from "remotion";
import type { Beat, Timeline, Word } from "../lib/timeline";
import { Words } from "../components/Words";
import { clamp01, ease, spr, tw } from "../lib/time";
import { alpha, usePal } from "../lib/brand";

export type SceneProps = { b: Beat; t: number; tl: Timeline; follow: Beat[] };

/** The beat's spoken line as a kinetic headline (accent and dim words from the spec). */
export const Say: React.FC<{
  b: Beat;
  t: number;
  size?: number;
  words?: Word[];
  from?: number;
  to?: number;
  align?: "left" | "center";
  maxWidth?: number;
  exitAt?: number;
  breakAfter?: number[];
  style?: React.CSSProperties;
  render?: Partial<Record<number, (p: number) => React.ReactNode>>;
}> = ({ b, t, size = 88, words, from = 0, to, ...rest }) => {
  const ws = words ?? b.words;
  return <Words words={ws} t={t} size={size} accent={words ? [] : b.accent} dim={words ? [] : b.dim} range={[from, to ?? ws.length - 1]} {...rest} />;
};

export const Center: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", ...style }}>{children}</AbsoluteFill>
);

/** A springy arrival: rises, sharpens and settles from t0. */
export const popIn = (t: number, t0: number, dist = 34, from = 0.86): React.CSSProperties => {
  const p = spr(t, t0, { stiffness: 240, damping: 18 });
  const o = tw(t, [t0, t0 + 0.16], [0, 1]);
  return {
    opacity: o,
    transform: `translateY(${(1 - p) * dist}px) scale(${from + (1 - from) * p})`,
    filter: o < 0.99 ? `blur(${(1 - o) * 10}px)` : undefined,
  };
};

/** Leaves by sliding up and blurring out from t0. */
export const leave = (t: number, t0: number, d = 0.3): React.CSSProperties => {
  const p = tw(t, [t0, t0 + d], [0, 1], ease.in);
  return p <= 0 ? {} : { opacity: 1 - p, transform: `translateY(${-p * 40}px) scale(${1 - p * 0.04})`, filter: `blur(${p * 12}px)` };
};

/** Counts a number up between t0 and t1 (keeps any prefix/suffix of the target string, e.g. "$12,480" or "98%"). */
export const countTo = (target: string, t: number, t0: number, t1: number): string => {
  const m = target.match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
  if (!m) return target;
  const [, pre, num, post] = m;
  const n = parseFloat(num.replace(/,/g, ""));
  const dec = (num.split(".")[1] || "").length;
  const v = n * ease.out(clamp01((t - t0) / Math.max(0.01, t1 - t0)));
  const s = v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return `${pre}${s}${post}`;
};

/** A small rounded status chip. */
export const Chip: React.FC<{ text: string; color: string; style?: React.CSSProperties; solid?: boolean }> = ({ text, color, style, solid }) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      padding: "6px 14px",
      borderRadius: 999,
      fontSize: 19,
      fontWeight: 600,
      color: solid ? "#fff" : color,
      background: solid ? color : alpha(color, 0.16),
      border: `1px solid ${alpha(color, solid ? 0 : 0.4)}`,
      whiteSpace: "nowrap",
      ...style,
    }}
  >
    {text}
  </span>
);

/** Four-point sparkle that blooms and fades at t0. */
export const Sparkle: React.FC<{ x: number; y: number; s: number; t: number; t0: number; color?: string }> = ({ x, y, s, t, t0, color }) => {
  const pal = usePal();
  const p = tw(t, [t0, t0 + 0.25]) * (1 - tw(t, [t0 + 0.35, t0 + 0.9]));
  if (p <= 0) return null;
  return (
    <svg width={s} height={s} viewBox="-10 -10 20 20" style={{ position: "absolute", left: x - s / 2, top: y - s / 2, opacity: p, transform: `scale(${0.4 + p * 0.8}) rotate(${(t - t0) * 90}deg)` }}>
      <path d="M0 -10 C1 -2, 2 -1, 10 0 C2 1, 1 2, 0 10 C-1 2, -2 1, -10 0 C-2 -1, -1 -2, 0 -10Z" fill={color ?? pal.tint} style={{ filter: `drop-shadow(0 0 6px ${pal.a2})` }} />
    </svg>
  );
};

/** Index of the first word at or after `from` whose start is ≥ time. */
export const wordAt = (ws: Word[], time: number) => Math.max(0, ws.findIndex((w) => w.start >= time - 0.01));

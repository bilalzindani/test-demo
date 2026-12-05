import React from "react";
import { FONT, alpha, usePal } from "../lib/brand";
import { lum, useInitial, useLook } from "../lib/look";
import { Orb } from "./Orb";

type Props = {
  size: number;
  t: number;
  glow?: number; // 0..2 outer glow strength
  energy?: number; // 0..1 thinking
  dusk?: boolean;
  style?: React.CSSProperties;
};

/** The product's mark, drawn by the look (looks.json "mark"): the liquid orb, an app tile, a flat disc,
 * a riso stamp, a HUD reticle or an editorial ring. Same props everywhere, so every scene can use it. */
export const Mark: React.FC<Props> = (props) => {
  const look = useLook();
  switch (look.mark) {
    case "tile":
      return <Tile {...props} />;
    case "disc":
      return <Disc {...props} />;
    case "stamp":
      return <Stamp {...props} />;
    case "reticle":
      return <Reticle {...props} />;
    case "ring":
      return <Ring {...props} />;
    default:
      return <Orb {...props} />;
  }
};

const Letter: React.FC<{ s: number; color: string; font?: string; italic?: boolean; weight?: number; k?: number }> = ({ s, color, font, italic, weight = 700, k = 0.52 }) => {
  const initial = useInitial();
  return (
    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontFamily: font ?? FONT.head, fontStyle: italic ? "italic" : "normal", fontWeight: weight, fontSize: s * k, lineHeight: 1, color, letterSpacing: 0 }}>
      {initial}
    </div>
  );
};

/* keynote: an app tile with a glass edge and a light sweep */
const Tile: React.FC<Props> = ({ size: s, t, glow = 1, energy = 0, style }) => {
  const p = usePal();
  const period = energy > 0 ? 1.1 : 3.2;
  const ph = ((t % period) / period) * 260 - 80;
  return (
    <div style={{ position: "relative", width: s, height: s, ...style }}>
      <div style={{ position: "absolute", inset: -s * 0.6, borderRadius: "50%", background: `radial-gradient(circle, ${alpha(p.a1, 0.28 * glow)} 0%, ${alpha(p.a1, 0)} 62%)` }} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: s * 0.26,
          overflow: "hidden",
          background: `linear-gradient(150deg, ${p.a2} 0%, ${p.a1} 48%, ${p.deep} 100%)`,
          boxShadow: `inset 0 ${Math.max(1, s * 0.012)}px 0 rgba(255,255,255,0.45), inset 0 ${-s * 0.04}px ${s * 0.08}px rgba(0,0,0,0.25), 0 ${s * 0.12}px ${s * 0.3}px rgba(0,0,0,0.5)`,
        }}
      >
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(115deg, rgba(255,255,255,0) ${ph - 14}%, rgba(255,255,255,0.42) ${ph}%, rgba(255,255,255,0) ${ph + 14}%)` }} />
        <Letter s={s} color="#FFFFFF" weight={650} />
      </div>
    </div>
  );
};

/* swiss, blocks: a flat disc with the initial knocked out; thinking turns a quarter wedge */
const Disc: React.FC<Props> = ({ size: s, t, energy = 0, style }) => {
  // the disc is the floor's accent colour (signal on paper, ink on a colour field); the initial is cut out of it
  const fill = "var(--accent-solid)";
  const hole = "var(--floor-bg, #EEECE7)";
  return (
    <div style={{ position: "relative", width: s, height: s, ...style }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: fill }} />
      {energy > 0 ? <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: `conic-gradient(from ${t * 360}deg, ${alpha("#FFFFFF", 0.5)} 0deg 90deg, transparent 90deg)` }} /> : null}
      <Letter s={s} color={hole} weight={800} k={0.56} />
    </div>
  );
};

/* riso: a stamped disc printed in two inks, off register, with a halftone body */
const Stamp: React.FC<Props> = ({ size: s, t, style }) => {
  const p = usePal();
  const wob = Math.sin(t * 2.1) * s * 0.01;
  // the body in the brand's own ink, the halftone and the ring in the other plate
  const body = p.accentFloor ?? p.a1;
  const plate = Math.abs(lum(body) - lum(p.a1)) > Math.abs(lum(body) - lum(p.a2)) ? p.a1 : p.a2;
  return (
    <div style={{ position: "relative", width: s, height: s, ...style }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: body }} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          backgroundImage: `radial-gradient(circle, ${plate} ${s * 0.018}px, rgba(0,0,0,0) ${s * 0.018 + 0.8}px)`,
          backgroundSize: `${s * 0.06}px ${s * 0.06}px`,
          mixBlendMode: "multiply",
          opacity: 0.7,
          transform: `translate(${s * 0.03 + wob}px, ${s * 0.02}px)`,
        }}
      />
      <div style={{ position: "absolute", inset: -s * 0.05, borderRadius: "50%", border: `${Math.max(2, s * 0.022)}px solid ${plate}`, transform: `translate(${-s * 0.025}px, ${s * 0.02}px)`, mixBlendMode: "multiply" }} />
      <Letter s={s} color={p.floor} weight={800} k={0.58} />
    </div>
  );
};

/* HUD: a reticle — dashed ring, inner ring, four brackets turning, the initial in the warm accent */
const Reticle: React.FC<Props> = ({ size: s, t, energy = 0, style }) => {
  const p = usePal();
  const r = t * (20 + energy * 160);
  const c = p.a2;
  return (
    <div style={{ position: "relative", width: s, height: s, ...style }}>
      <svg viewBox="-50 -50 100 100" width={s} height={s} style={{ position: "absolute", inset: 0, overflow: "visible", filter: `drop-shadow(0 0 ${s * 0.04}px ${alpha(c, 0.8)})` }}>
        <circle r={46} fill={alpha(c, 0.06)} stroke={c} strokeWidth={1} strokeDasharray="3 4" transform={`rotate(${r})`} />
        <circle r={34} fill="none" stroke={alpha(c, 0.7)} strokeWidth={1.4} />
        {[0, 90, 180, 270].map((a) => (
          <path key={a} d="M -40 -48 L -48 -48 L -48 -40" fill="none" stroke={c} strokeWidth={2} transform={`rotate(${a - r * 0.5})`} />
        ))}
        <line x1={-56} y1={0} x2={-38} y2={0} stroke={alpha(c, 0.6)} strokeWidth={1} />
        <line x1={38} y1={0} x2={56} y2={0} stroke={alpha(c, 0.6)} strokeWidth={1} />
      </svg>
      <Letter s={s} color={p.a1} font={FONT.mono} weight={700} k={0.42} />
    </div>
  );
};

/* editorial: a hairline ring with the initial in the italic serif and a dot in orbit */
const Ring: React.FC<Props> = ({ size: s, t, energy = 0, style }) => {
  const a = t * (0.8 + energy * 4);
  return (
    <div style={{ position: "relative", width: s, height: s, ...style }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", border: `${Math.max(1.5, s * 0.012)}px solid var(--fg)` }} />
      <div style={{ position: "absolute", left: s / 2 + Math.cos(a) * s * 0.5 - s * 0.045, top: s / 2 + Math.sin(a) * s * 0.5 - s * 0.045, width: s * 0.09, height: s * 0.09, borderRadius: "50%", background: "var(--accent-solid)" }} />
      <Letter s={s} color="var(--accent-solid)" font={FONT.serif} italic weight={400} k={0.62} />
    </div>
  );
};

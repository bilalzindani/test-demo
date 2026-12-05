import React from "react";
import { alpha, usePal } from "../lib/brand";

type Props = {
  size: number;
  t: number;
  glow?: number; // 0..2 outer glow strength
  energy?: number; // 0..1 extra swirl speed and brightness (thinking)
  dusk?: boolean; // cooler, moonlit version for the payoff sky
  style?: React.CSSProperties;
};

/** The product's mark: a liquid orb in the brand colours, with a rim light. It breathes and swirls. */
export const Orb: React.FC<Props> = ({ size: s, t, glow = 1, energy = 0, dusk = false, style }) => {
  const p = usePal();
  const k = t * (1 + energy * 2.5);
  const r = (a: number, b: number, ph: number) => 50 + a * Math.sin(k * b + ph);
  const blob = `${r(4, 1.3, 0)}% ${r(4, 1.1, 1)}% ${r(4, 1.7, 2)}% ${r(4, 0.9, 3)}% / ${r(4, 1.2, 4)}% ${r(4, 1.5, 5)}% ${r(4, 1.0, 6)}% ${r(4, 1.4, 7)}%`;
  const body = dusk
    ? `radial-gradient(circle at 34% 30%, #FFF6E8 0%, ${p.tint} 22%, ${p.a3} 52%, ${p.deep} 82%, #2A2140 100%)`
    : `radial-gradient(circle at 32% 28%, #FFF6EA 0%, ${p.a2} 16%, ${p.a1} 40%, ${p.a3} 70%, ${p.deep} 100%)`;
  const swirl = `conic-gradient(from 0deg, ${alpha(p.a2, 0)} 0deg, ${alpha(p.a2, 0.95)} 60deg, ${alpha(p.a3, 0)} 120deg, ${alpha(p.a3, 0.85)} 190deg, ${alpha(p.good, 0)} 250deg, ${alpha(p.good, dusk ? 0.4 : 0.75)} 300deg, ${alpha(p.a2, 0)} 360deg)`;
  return (
    <div style={{ position: "relative", width: s, height: s, ...style }}>
      <div
        style={{
          position: "absolute",
          inset: -s * 0.9,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${alpha(dusk ? p.tint : p.a1, 0.42 * glow)} 0%, ${alpha(p.a3, 0.18 * glow)} 28%, ${alpha(p.a3, 0)} 60%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: blob,
          overflow: "hidden",
          background: body,
          boxShadow: `inset 0 ${-s * 0.07}px ${s * 0.14}px ${alpha(p.good, dusk ? 0.35 : 0.7)}, inset 0 ${s * 0.05}px ${s * 0.1}px rgba(255,255,255,0.55), 0 ${s * 0.08}px ${s * 0.3}px ${alpha(p.a1, 0.35 * glow)}`,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "-25%",
            top: "-25%",
            width: "150%",
            height: "150%",
            background: swirl,
            transform: `rotate(${k * 55}deg)`,
            filter: `blur(${s * 0.07}px)`,
            mixBlendMode: "screen",
            opacity: 0.85 + energy * 0.15,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: "-10%",
            top: "-10%",
            width: "120%",
            height: "120%",
            background: "conic-gradient(from 180deg, rgba(255,255,255,0) 0deg, rgba(255,255,255,0.45) 40deg, rgba(255,255,255,0) 90deg, rgba(255,255,255,0) 360deg)",
            transform: `rotate(${-k * 35}deg)`,
            filter: `blur(${s * 0.09}px)`,
            mixBlendMode: "soft-light",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: "18%",
            top: "12%",
            width: "34%",
            height: "22%",
            borderRadius: "50%",
            background: "radial-gradient(ellipse, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0) 70%)",
            transform: "rotate(-24deg)",
            filter: `blur(${s * 0.02}px)`,
          }}
        />
      </div>
      <div style={{ position: "absolute", inset: 0, borderRadius: blob, border: `${Math.max(1, s * 0.006)}px solid rgba(255,255,255,0.35)`, mixBlendMode: "overlay" }} />
    </div>
  );
};

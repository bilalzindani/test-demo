import React from "react";

type Props = {
  size: number;
  t: number;
  glow?: number; // 0..2 outer glow strength
  energy?: number; // 0..1 extra swirl speed / brightness (thinking)
  variant?: "penny" | "dusk";
  style?: React.CSSProperties;
};

/** Penny — a liquid copper orb with a teal rim light. Slowly breathes and swirls. */
export const Orb: React.FC<Props> = ({ size: s, t, glow = 1, energy = 0, variant = "penny", style }) => {
  const k = t * (1 + energy * 2.5);
  const r = (a: number, b: number, ph: number) => 50 + a * Math.sin(k * b + ph);
  const blob = `${r(4, 1.3, 0)}% ${r(4, 1.1, 1)}% ${r(4, 1.7, 2)}% ${r(4, 0.9, 3)}% / ${r(4, 1.2, 4)}% ${r(4, 1.5, 5)}% ${r(4, 1.0, 6)}% ${r(4, 1.4, 7)}%`;
  const body =
    variant === "penny"
      ? "radial-gradient(circle at 32% 28%, #FFF4E4 0%, #FFC98A 16%, #FF8E57 40%, #F2577A 70%, #7E3A92 100%)"
      : "radial-gradient(circle at 34% 30%, #FFF6E8 0%, #FFE0B5 22%, #F7A6A0 52%, #8C6BD8 82%, #3B2A6B 100%)";
  const swirl =
    variant === "penny"
      ? "conic-gradient(from 0deg, rgba(255,214,150,0) 0deg, rgba(255,214,150,0.95) 60deg, rgba(255,143,163,0) 120deg, rgba(255,143,163,0.85) 190deg, rgba(95,227,204,0) 250deg, rgba(95,227,204,0.75) 300deg, rgba(255,214,150,0) 360deg)"
      : "conic-gradient(from 0deg, rgba(255,230,200,0) 0deg, rgba(255,230,200,0.9) 70deg, rgba(156,140,255,0) 140deg, rgba(156,140,255,0.8) 220deg, rgba(255,180,170,0) 300deg)";
  return (
    <div style={{ position: "relative", width: s, height: s, ...style }}>
      {/* outer bloom */}
      <div
        style={{
          position: "absolute",
          inset: -s * 0.9,
          borderRadius: "50%",
          background:
            variant === "penny"
              ? `radial-gradient(circle, rgba(255,122,69,${0.42 * glow}) 0%, rgba(255,143,163,${0.18 * glow}) 28%, rgba(255,143,163,0) 60%)`
              : `radial-gradient(circle, rgba(255,214,170,${0.4 * glow}) 0%, rgba(156,140,255,${0.18 * glow}) 30%, rgba(0,0,0,0) 60%)`,
        }}
      />
      {/* body */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: blob,
          overflow: "hidden",
          background: body,
          boxShadow: `inset 0 ${-s * 0.07}px ${s * 0.14}px rgba(95,227,204,${variant === "penny" ? 0.7 : 0.35}), inset 0 ${s * 0.05}px ${s * 0.1}px rgba(255,255,255,0.55), 0 ${s * 0.08}px ${s * 0.3}px rgba(255,122,69,${0.35 * glow})`,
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
            background:
              "conic-gradient(from 180deg, rgba(255,255,255,0) 0deg, rgba(255,255,255,0.45) 40deg, rgba(255,255,255,0) 90deg, rgba(255,255,255,0) 360deg)",
            transform: `rotate(${-k * 35}deg)`,
            filter: `blur(${s * 0.09}px)`,
            mixBlendMode: "soft-light",
          }}
        />
        {/* specular */}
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
      {/* glass rim */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: blob,
          border: `${Math.max(1, s * 0.006)}px solid rgba(255,255,255,0.35)`,
          mixBlendMode: "overlay",
        }}
      />
    </div>
  );
};

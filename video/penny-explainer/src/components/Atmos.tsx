import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";

type Blob = { x: number; y: number; w: number; h: number; color: string; drift?: number; phase?: number };

/** Soft light fields built from radial gradients (cheap to render, no CSS blur). */
export const Glow: React.FC<{ t: number; blobs: Blob[]; opacity?: number; style?: React.CSSProperties }> = ({
  t,
  blobs,
  opacity = 1,
  style,
}) => (
  <AbsoluteFill style={{ opacity, ...style }}>
    {blobs.map((b, i) => {
      const d = b.drift ?? 30;
      const ph = b.phase ?? i * 1.7;
      const x = b.x + Math.sin(t * 0.35 + ph) * d;
      const y = b.y + Math.cos(t * 0.27 + ph * 1.3) * d * 0.6;
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: x - b.w / 2,
            top: y - b.h / 2,
            width: b.w,
            height: b.h,
            borderRadius: "50%",
            background: `radial-gradient(closest-side, ${b.color} 0%, rgba(0,0,0,0) 100%)`,
          }}
        />
      );
    })}
  </AbsoluteFill>
);

/** Warm horizon aurora used through the product walkthrough. */
export const WarmAurora: React.FC<{ t: number; rise?: number; intensity?: number }> = ({ t, rise = 1, intensity = 1 }) => {
  const y = 1080 + (1 - rise) * 500;
  return (
    <Glow
      t={t}
      opacity={intensity}
      blobs={[
        { x: 420, y: y - 40, w: 1500, h: 620, color: "rgba(255,122,69,0.55)", drift: 70 },
        { x: 1300, y: y - 10, w: 1600, h: 560, color: "rgba(255,181,71,0.42)", drift: 80, phase: 2 },
        { x: 960, y: y + 60, w: 2300, h: 520, color: "rgba(232,80,110,0.38)", drift: 60, phase: 4 },
        { x: 1650, y: y - 120, w: 900, h: 420, color: "rgba(156,140,255,0.22)", drift: 90, phase: 1 },
        { x: 200, y: y - 160, w: 700, h: 380, color: "rgba(95,227,204,0.14)", drift: 70, phase: 3 },
      ]}
    />
  );
};

/** Film grain + vignette that sits on top of everything. */
export const Finish: React.FC<{ frame: number; vignette?: number }> = ({ frame, vignette = 0.55 }) => {
  const ox = (frame * 37) % 256;
  const oy = (frame * 61) % 256;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,${vignette}) 100%)`,
        }}
      />
      <AbsoluteFill style={{ overflow: "hidden", opacity: 0.075, mixBlendMode: "overlay" }}>
        <Img
          src={staticFile("grain.png")}
          style={{ position: "absolute", left: -ox, top: -oy, width: 1920 + 256, height: 1080 + 256, objectFit: "none" }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

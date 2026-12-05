import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { alpha, usePal } from "../lib/brand";

type Blob = { x: number; y: number; w: number; h: number; color: string; drift?: number; phase?: number };

/** Soft light fields built from radial gradients (cheap to render, no CSS blur). */
export const Glow: React.FC<{ t: number; blobs: Blob[]; opacity?: number; style?: React.CSSProperties }> = ({ t, blobs, opacity = 1, style }) => (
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

/** A low aurora on the horizon in the brand colours: the dark floor's light. */
export const Aurora: React.FC<{ t: number; rise?: number; intensity?: number }> = ({ t, rise = 0.82, intensity = 0.95 }) => {
  const p = usePal();
  const y = 1080 + (1 - rise) * 500;
  return (
    <Glow
      t={t}
      opacity={intensity}
      blobs={[
        { x: 420, y: y - 40, w: 1500, h: 620, color: alpha(p.a1, 0.55), drift: 70 },
        { x: 1300, y: y - 10, w: 1600, h: 560, color: alpha(p.a2, 0.42), drift: 80, phase: 2 },
        { x: 960, y: y + 60, w: 2300, h: 520, color: alpha(p.a3, 0.38), drift: 60, phase: 4 },
        { x: 1650, y: y - 120, w: 900, h: 420, color: alpha(p.extra[0] ?? p.a3, 0.22), drift: 90, phase: 1 },
        { x: 200, y: y - 160, w: 700, h: 380, color: alpha(p.good, 0.14), drift: 70, phase: 3 },
      ]}
    />
  );
};

/** Film grain and vignette over everything. */
export const Finish: React.FC<{ frame: number; vignette?: number }> = ({ frame, vignette = 0.5 }) => {
  const ox = (frame * 37) % 256;
  const oy = (frame * 61) % 256;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,${vignette}) 100%)` }} />
      <AbsoluteFill style={{ overflow: "hidden", opacity: 0.075, mixBlendMode: "overlay" }}>
        <Img src={staticFile("grain.png")} style={{ position: "absolute", left: -ox, top: -oy, width: 1920 + 256, height: 1080 + 256, objectFit: "none" }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** The ground under a scene. */
export const Ground: React.FC<{ t: number; floor: "dark" | "light" | "black" }> = ({ t, floor }) => {
  const p = usePal();
  if (floor === "light")
    return (
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 110% 95% at 50% 38%, ${p.floor} 45%, ${p.floorDeep} 100%)` }}>
        <Glow
          t={t}
          blobs={[
            { x: 240, y: 1030, w: 1600, h: 720, color: alpha(p.a1, 0.3), drift: 60 },
            { x: 1720, y: 980, w: 1400, h: 660, color: alpha(p.a3, 0.26), drift: 70, phase: 2 },
            { x: 1640, y: 40, w: 1200, h: 540, color: alpha(p.extra[0] ?? p.a3, 0.22), drift: 80, phase: 3 },
            { x: 280, y: 30, w: 1000, h: 460, color: alpha(p.a2, 0.3), drift: 60, phase: 1 },
          ]}
        />
      </AbsoluteFill>
    );
  if (floor === "black") return <AbsoluteFill style={{ background: "#050407" }} />;
  return (
    <AbsoluteFill style={{ background: p.ink }}>
      <Aurora t={t} />
    </AbsoluteFill>
  );
};

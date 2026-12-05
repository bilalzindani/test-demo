import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import { FONT, alpha, usePal } from "../lib/brand";
import { floorBg, floorTone, mixHex, useLook } from "../lib/look";
import { ease, tw } from "../lib/time";
import type { Floor } from "../lib/timeline";

type Blob = { x: number; y: number; w: number; h: number; color: string; drift?: number; phase?: number };

/** Soft light fields built from radial gradients (cheap to render, no CSS blur). Flat looks (glow 0) have none. */
export const Glow: React.FC<{ t: number; blobs: Blob[]; opacity?: number; style?: React.CSSProperties }> = ({ t, blobs, opacity = 1, style }) => {
  const look = useLook();
  if (look.glow <= 0) return null;
  return (
    <AbsoluteFill style={{ opacity: opacity * Math.min(1, look.glow), ...style }}>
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
};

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

/** Film grain, vignette and the look's surface (scanlines) over everything. */
export const Finish: React.FC<{ frame: number; vignette?: number }> = ({ frame, vignette = 0.5 }) => {
  const look = useLook();
  const ox = (frame * 37) % 256;
  const oy = (frame * 61) % 256;
  const v = vignette * (look.vignette / 0.5);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {v > 0.01 ? <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,${v}) 100%)` }} /> : null}
      {look.ground === "hud" ? (
        <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 1px, rgba(0,0,0,0) 2px, rgba(0,0,0,0) 4px)", opacity: 0.9 }} />
      ) : null}
      {look.grain > 0 ? (
        <AbsoluteFill style={{ overflow: "hidden", opacity: look.grain, mixBlendMode: look.ground === "print" ? "multiply" : "overlay" }}>
          <div style={{ position: "absolute", left: -ox, top: -oy, width: 1920 + 256, height: 1080 + 256, backgroundImage: `url(${staticFile("grain.png")})`, backgroundRepeat: "repeat" }} />
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

type GroundProps = { t: number; floor: Floor; since?: number; index?: number; label?: string };

/** The ground under a scene, drawn by the look (looks.json "ground"). `since` is the time since the scene cut in,
 * `index` its number in the film, `label` the product name for the looks that print a running head. */
export const Ground: React.FC<GroundProps> = (props) => {
  const look = useLook();
  const R = { aurora: AuroraGround, stage: StageGround, paper: PaperGround, print: PrintGround, hud: HudGround, block: BlockGround, editorial: EditorialGround }[look.ground] ?? AuroraGround;
  return <R {...props} />;
};

const Flat: React.FC<{ color: string; children?: React.ReactNode }> = ({ color, children }) => <AbsoluteFill style={{ background: color, overflow: "hidden" }}>{children}</AbsoluteFill>;

const AuroraGround: React.FC<GroundProps> = ({ t, floor }) => {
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
  if (floor === "black") return <Flat color="#050407" />;
  if (floor !== "dark")
    return (
      <Flat color={floorBg(floor, p)}>
        <Glow t={t} blobs={[{ x: 960, y: 1100, w: 2200, h: 700, color: "rgba(255,255,255,0.25)", drift: 50 }]} />
      </Flat>
    );
  return (
    <AbsoluteFill style={{ background: p.ink }}>
      <Aurora t={t} />
    </AbsoluteFill>
  );
};

/* keynote: a near-black stage, a hairline grid on a 48 px module, one cool light, and a soft band of light that
   crosses the stage after each cut */
const StageGround: React.FC<GroundProps> = ({ t, floor, since = 99 }) => {
  const p = usePal();
  if (floor === "black") return <Flat color="#030305" />;
  const light = floorTone(floor, p) === "light";
  const bg = floorBg(floor, p);
  const line = light ? "rgba(0,0,0," : "rgba(255,255,255,";
  const sweep = tw(since, [0, 1.1], [-40, 140], ease.inOut);
  return (
    <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 60% 48% at 50% 0%, ${light ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.065)"} 0%, rgba(0,0,0,0) 100%)` }} />
      <AbsoluteFill
        style={{
          backgroundImage: `repeating-linear-gradient(0deg, ${line}0.06) 0 1px, transparent 1px 192px), repeating-linear-gradient(90deg, ${line}0.06) 0 1px, transparent 1px 192px), repeating-linear-gradient(0deg, ${line}0.028) 0 1px, transparent 1px 48px), repeating-linear-gradient(90deg, ${line}0.028) 0 1px, transparent 1px 48px)`,
          backgroundPosition: "0 12px, 0 0, 0 12px, 0 0",
          maskImage: "radial-gradient(ellipse 80% 75% at 50% 45%, #000 30%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 75% at 50% 45%, #000 30%, transparent 100%)",
        }}
      />
      <Glow t={t} blobs={[{ x: 1520, y: 180, w: 1500, h: 900, color: alpha(p.a1, 0.14), drift: 40 }, { x: 300, y: 1000, w: 1200, h: 600, color: alpha(p.a2, 0.07), drift: 50, phase: 2 }]} />
      {since < 1.2 ? (
        <AbsoluteFill style={{ background: `linear-gradient(105deg, rgba(255,255,255,0) ${sweep - 18}%, ${alpha(p.tint, light ? 0.25 : 0.07)} ${sweep}%, rgba(255,255,255,0) ${sweep + 18}%)` }} />
      ) : null}
    </AbsoluteFill>
  );
};

/** A running head: a hairline rule with small mono labels (paper, editorial). */
const RunningHead: React.FC<{ color: string; left: string; right: string; y: number; rule?: boolean }> = ({ color, left, right, y, rule = true }) => (
  <div style={{ position: "absolute", left: 96, right: 96, top: y, display: "flex", justifyContent: "space-between", alignItems: "flex-end", fontFamily: FONT.mono, fontSize: 17, letterSpacing: "0.08em", textTransform: "uppercase", color, paddingBottom: 10, borderBottom: rule ? `1px solid ${color}` : undefined }}>
    <span>{left}</span>
    <span>{right}</span>
  </div>
);

/* swiss: flat paper, ink or signal, twelve column guides, a running head with the scene number */
const PaperGround: React.FC<GroundProps> = ({ floor, index = 0, label = "" }) => {
  const p = usePal();
  if (floor === "black") return <Flat color="#0A0A0A" />;
  const bg = floorBg(floor, p);
  const light = floorTone(floor, p) === "light";
  const ink = light ? p.ink : p.floor;
  const colW = (1920 - 2 * 96 - 11 * 24) / 12;
  return (
    <Flat color={bg}>
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} style={{ position: "absolute", top: 0, bottom: 0, left: 96 + i * (colW + 24), width: colW, borderLeft: `1px solid ${alpha(ink, 0.055)}`, borderRight: `1px solid ${alpha(ink, 0.055)}` }} />
      ))}
      <RunningHead color={alpha(ink, 0.55)} left={`${String(index + 1).padStart(2, "0")} — ${label}`} right={floor === "accent" ? "●" : "○"} y={40} />
    </Flat>
  );
};

/** A halftone field: dots of `color` on a screen of `pitch` px, faded by a radial mask around (x, y). */
const Halftone: React.FC<{ color: string; x: number; y: number; r: number; pitch?: number; dot?: number; opacity?: number }> = ({ color, x, y, r, pitch = 9, dot = 2.6, opacity = 1 }) => (
  <div
    style={{
      position: "absolute",
      left: x - r,
      top: y - r,
      width: 2 * r,
      height: 2 * r,
      opacity,
      backgroundImage: `radial-gradient(circle, ${color} ${dot}px, rgba(0,0,0,0) ${dot + 0.8}px)`,
      backgroundSize: `${pitch}px ${pitch}px`,
      transform: "rotate(15deg)",
      maskImage: "radial-gradient(circle closest-side, #000 0%, rgba(0,0,0,0.55) 45%, transparent 100%)",
      WebkitMaskImage: "radial-gradient(circle closest-side, #000 0%, rgba(0,0,0,0.55) 45%, transparent 100%)",
    }}
  />
);

/* riso: paper or a full ink field, two halftone blooms in the other ink, slightly off register */
const PrintGround: React.FC<GroundProps> = ({ t, floor, index = 0 }) => {
  const p = usePal();
  if (floor === "black") return <Flat color={mixHex(p.ink, "#000000", 0.4)} />;
  const bg = floorBg(floor, p);
  const light = floorTone(floor, p) === "light";
  const c1 = floor === "accent" ? p.a2 : light ? p.a1 : p.a1;
  const c2 = floor === "accent" ? p.ink : light ? p.a2 : p.a2;
  const s = index % 2 ? -1 : 1;
  return (
    <Flat color={bg}>
      <Halftone color={alpha(c1, light ? 0.55 : 0.5)} x={960 + s * 640 + Math.sin(t * 0.3) * 30} y={860} r={620} />
      <Halftone color={alpha(c2, light ? 0.4 : 0.35)} x={960 - s * 700 + 6} y={180 + 4} r={480} pitch={11} dot={3.2} />
    </Flat>
  );
};

/* HUD: a dark field tinted by the hue, a fading dot grid, a radial lift, corner micro-data */
const HudGround: React.FC<GroundProps> = ({ t, floor, label = "" }) => {
  const p = usePal();
  if (floor === "black") return <Flat color="#010203" />;
  const bg = floorBg(floor, p);
  const tc = (x: number) => String(Math.floor(x)).padStart(2, "0");
  const f = Math.floor((t % 1) * 30);
  return (
    <Flat color={bg}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 55% 50% at 50% 50%, ${alpha(p.a2, 0.1)} 0%, rgba(0,0,0,0) 100%)` }} />
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(circle, ${alpha(p.a2, 0.28)} 1.2px, rgba(0,0,0,0) 1.8px)`,
          backgroundSize: "36px 36px",
          maskImage: "radial-gradient(ellipse 70% 65% at 50% 50%, #000 10%, transparent 90%)",
          WebkitMaskImage: "radial-gradient(ellipse 70% 65% at 50% 50%, #000 10%, transparent 90%)",
        }}
      />
      <div style={{ position: "absolute", left: 56, top: 44, fontFamily: FONT.mono, fontSize: 18, letterSpacing: "0.12em", color: alpha(p.a2, 0.7) }}>
        <span style={{ color: p.a1 }}>● </span>REC {tc(t / 60)}:{tc(t % 60)}:{tc(f)}
      </div>
      <div style={{ position: "absolute", right: 56, top: 44, fontFamily: FONT.mono, fontSize: 18, letterSpacing: "0.12em", color: alpha(p.a2, 0.7), textTransform: "uppercase" }}>{label} · SYS OK</div>
      <div style={{ position: "absolute", left: 56, bottom: 40, fontFamily: FONT.mono, fontSize: 15, letterSpacing: "0.12em", color: alpha(p.a2, 0.45) }}>
        X {(412.7 + Math.sin(t * 0.7) * 30).toFixed(1)} · Y {(88.2 + Math.cos(t * 0.5) * 12).toFixed(1)} · Z 1.00
      </div>
      <div style={{ position: "absolute", right: 56, bottom: 40, display: "flex", gap: 4 }}>
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} style={{ width: 6, height: 6 + 14 * Math.abs(Math.sin(t * 3 + i * 0.7)), background: alpha(p.a2, 0.5), alignSelf: "flex-end" }} />
        ))}
      </div>
    </Flat>
  );
};

/* blocks: a field of colour per scene with big geometric shapes (a disc, a half-disc, a bar) sliding behind */
const BlockGround: React.FC<GroundProps> = ({ t, floor, since = 99, index = 0 }) => {
  const p = usePal();
  if (floor === "black") return <Flat color="#0B0A0E" />;
  const bg = floorBg(floor, p);
  const light = floorTone(floor, p) === "light";
  const shade = mixHex(bg, light ? "#000000" : "#FFFFFF", 0.1);
  const shade2 = mixHex(bg, light ? "#FFFFFF" : "#000000", 0.14);
  const k = index % 3;
  const slide = tw(since, [0, 0.7], [1, 0], ease.out) * 160;
  const drift = t * 14;
  return (
    <Flat color={bg}>
      {k === 0 ? (
        <>
          <div style={{ position: "absolute", left: 1180 + slide - drift % 60, top: 420, width: 1000, height: 1000, borderRadius: "50%", background: shade }} />
          <div style={{ position: "absolute", left: -260, top: -320 - slide, width: 760, height: 760, borderRadius: "50%", background: shade2, clipPath: "inset(50% 0 0 0)" }} />
        </>
      ) : k === 1 ? (
        <>
          <div style={{ position: "absolute", left: -300 - slide, top: 560, width: 1100, height: 1100, borderRadius: "50%", background: shade }} />
          <div style={{ position: "absolute", right: 120, top: -200 + slide, width: 220, height: 900, borderRadius: 110, background: shade2, transform: `rotate(${18 + Math.sin(t * 0.4) * 3}deg)` }} />
        </>
      ) : (
        <>
          <div style={{ position: "absolute", left: 1350 - slide, top: -380, width: 900, height: 900, borderRadius: "50%", background: shade, clipPath: "inset(0 0 0 50%)" }} />
          <div style={{ position: "absolute", left: 140, top: 760 + slide, width: 520, height: 520, borderRadius: "50%", background: shade2 }} />
        </>
      )}
    </Flat>
  );
};

/* editorial: cream paper (or ink, or the signal) with a masthead rule and a folio, a warm lamp in one corner */
const EditorialGround: React.FC<GroundProps> = ({ t, floor, index = 0, label = "" }) => {
  const p = usePal();
  if (floor === "black") return <Flat color="#0F0D0B" />;
  const bg = floorBg(floor, p);
  const light = floorTone(floor, p) === "light";
  const ink = light ? p.ink : p.floor;
  return (
    <Flat color={bg}>
      <Glow t={t} blobs={[{ x: 280, y: 120, w: 1400, h: 900, color: light ? "rgba(255,246,228,0.9)" : alpha(p.tint, 0.1), drift: 20 }]} />
      <RunningHead color={alpha(ink, 0.5)} left={label} right={`No. ${String(index + 1).padStart(2, "0")}`} y={44} />
      <div style={{ position: "absolute", left: 96, right: 96, bottom: 52, borderTop: `1px solid ${alpha(ink, 0.25)}`, paddingTop: 10, display: "flex", justifyContent: "center", fontFamily: FONT.mono, fontSize: 15, letterSpacing: "0.1em", color: alpha(ink, 0.45) }}>
        — {index + 1} —
      </div>
    </Flat>
  );
};

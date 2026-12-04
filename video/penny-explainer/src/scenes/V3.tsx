import React from "react";
import { AbsoluteFill } from "remotion";
import { Camera, CircleCheckBig, Link2 } from "lucide-react";
import { C, FLOOR, FONT, GRADIENT_TEXT, glass, label, serifPx } from "../theme";
import { ease, spr, tw } from "../lib/time";
import { Glow } from "../components/Atmos";
import vo3 from "../data/vo_v3.json";

// v3-only scenes. Times here are v3 seconds (see src/data/v3.json).

type W3 = { text: string; start: number; end: number; phrase: string };
const WORDS3 = vo3.words as W3[];
const word3 = (phrase: string, i = 0) => WORDS3.filter((w) => w.phrase === phrase)[i];

/* ───────────────────────── the light floor ───────────────────────── */

/** Warm pastel ground for the product walkthrough: cream with drifting peach, blush and lilac light. */
export const Floor: React.FC<{ t: number }> = ({ t }) => (
  <AbsoluteFill style={{ background: `radial-gradient(ellipse 110% 95% at 50% 38%, ${FLOOR.base} 45%, ${FLOOR.deep} 100%)` }}>
    <Glow
      t={t}
      blobs={[
        { x: 240, y: 1030, w: 1600, h: 720, color: "rgba(255,170,120,0.42)", drift: 60 },
        { x: 1720, y: 980, w: 1400, h: 660, color: "rgba(255,150,175,0.32)", drift: 70, phase: 2 },
        { x: 1640, y: 40, w: 1200, h: 540, color: "rgba(190,176,255,0.30)", drift: 80, phase: 3 },
        { x: 280, y: 30, w: 1000, h: 460, color: "rgba(255,214,166,0.40)", drift: 60, phase: 1 },
      ]}
    />
  </AbsoluteFill>
);

/* ───────────────────────── "Until now." (inserted bar after the problem) ───────────────────────── */

export const UntilNow: React.FC<{ t: number; from: number }> = ({ t, from }) => {
  const words = WORDS3.filter((w) => w.phrase === "until");
  const nowT = words[1].start;
  const push = tw(t, [from, from + 2], [1, 1.07], (x) => x);
  const ember = tw(t, [from, from + 0.06]) * tw(t, [from + 0.1, from + 1.4], [1, 0.35], ease.out);
  const line = tw(t, [nowT - 0.02, nowT + 0.55], [0, 1], ease.out);
  const lineFade = 1 - tw(t, [nowT + 0.5, nowT + 1.0]);
  return (
    <AbsoluteFill style={{ background: "#050407", overflow: "hidden" }}>
      <Glow
        t={t}
        opacity={ember}
        blobs={[
          { x: 960, y: 1210, w: 2300, h: 720, color: "rgba(255,122,69,0.5)", drift: 20 },
          { x: 960, y: 1260, w: 1100, h: 420, color: "rgba(255,206,150,0.45)", drift: 20, phase: 2 },
        ]}
      />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", transform: `scale(${push})` }}>
        <div
          style={{
            fontFamily: FONT.sans,
            fontWeight: "var(--head-weight)" as unknown as number,
            fontSize: 176,
            letterSpacing: "var(--head-track)",
            color: C.text,
            whiteSpace: "nowrap",
            display: "flex",
            alignItems: "baseline",
            gap: "0.26em",
          }}
        >
          {words.map((w, i) => {
            const p = tw(t, [w.start - 0.07, w.start + 0.33], [0, 1], ease.out);
            const accent = i === 1;
            const shimmer = tw(t, [w.start, w.start + 1.4], [100, 0], ease.soft);
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  opacity: p,
                  filter: p < 1 ? `blur(${(1 - p) * 18}px)` : undefined,
                  transform: `translateY(${(1 - p) * 46}px) scale(${0.96 + 0.04 * p})`,
                  ...(accent
                    ? {
                        fontFamily: FONT.serif,
                        fontStyle: "italic",
                        fontWeight: "var(--serif-weight)" as unknown as number,
                        fontSize: serifPx(176 * 1.16),
                        letterSpacing: "var(--serif-track)",
                        backgroundImage: GRADIENT_TEXT,
                        backgroundSize: "220% 100%",
                        backgroundPosition: `${shimmer}% 0`,
                        WebkitBackgroundClip: "text",
                        backgroundClip: "text",
                        color: "transparent",
                        paddingRight: "0.08em",
                      }
                    : {}),
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
        {/* a seam of light opens under "now." */}
        <div
          style={{
            position: "absolute",
            left: 960 - 520 * line,
            top: 668,
            width: 1040 * line,
            height: 3,
            borderRadius: 2,
            opacity: lineFade,
            background: "linear-gradient(90deg, rgba(255,122,69,0), rgba(255,226,190,1) 50%, rgba(255,122,69,0))",
            boxShadow: "0 0 26px 4px rgba(255,170,100,0.55)",
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ───────────────────────── "Snap. Match. Close." (inserted bar before the evenings line) ───────────────────────── */

type Panel = { phrase: string; at: number; icon: typeof Camera; floor: "light" | "ink" | "copper" };

const tile = (bg: string, size = 224): React.CSSProperties => ({
  width: size,
  height: size,
  borderRadius: size * 0.26,
  background: bg,
  display: "grid",
  placeItems: "center",
  flexShrink: 0,
});

export const Triple: React.FC<{ t: number; from: number }> = ({ t, from }) => {
  const panels: Panel[] = [
    { phrase: "snap", at: from + 0.5, icon: Camera, floor: "light" },
    { phrase: "match", at: from + 1.0, icon: Link2, floor: "ink" },
    { phrase: "close", at: from + 1.5, icon: CircleCheckBig, floor: "copper" },
  ];
  // the first half-beat: three empty steps line up, then each word gets its own hard cut on the beat
  if (t < panels[0].at) {
    const push = tw(t, [from, panels[0].at], [1, 1.04], (x) => x);
    return (
      <AbsoluteFill style={{ background: "#0A090E", overflow: "hidden" }}>
        <Glow t={t} blobs={[{ x: 960, y: 1180, w: 2200, h: 640, color: "rgba(255,122,69,0.42)" }]} />
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", transform: `scale(${push})` }}>
          <div style={{ display: "flex", gap: 56 }}>
            {panels.map((p, i) => {
              const s = spr(t, from + i * 0.07, { stiffness: 260, damping: 18 });
              const Icon = p.icon;
              return (
                <div key={i} style={{ ...tile("", 230), ...glass(60), opacity: s > 0.01 ? 1 : 0, transform: `translateY(${(1 - s) * 140}px) scale(${0.8 + 0.2 * s})` }}>
                  <Icon size={96} color={C.peach} strokeWidth={1.6} style={{ opacity: 0.5 }} />
                </div>
              );
            })}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    );
  }
  const k = panels.filter((p) => t >= p.at).length - 1;
  const p = panels[k];
  const local = t - p.at;
  const pop = tw(local, [0, 0.3], [1.12, 1], ease.out);
  const drift = 1 + local * 0.03;
  const w = word3(p.phrase);
  const Icon = p.icon;
  const bg =
    p.floor === "light"
      ? `radial-gradient(ellipse 110% 95% at 50% 38%, ${FLOOR.base} 45%, ${FLOOR.deep} 100%)`
      : p.floor === "ink"
        ? "#0A090E"
        : `linear-gradient(135deg, ${C.copper} 0%, #FF944F 48%, ${C.amber} 100%)`;
  const ink = p.floor !== "ink";
  const wordStyle: React.CSSProperties =
    p.floor === "ink"
      ? {
          fontFamily: FONT.serif,
          fontStyle: "italic",
          fontWeight: "var(--serif-weight)" as unknown as number,
          fontSize: serifPx(250 * 1.16),
          letterSpacing: "var(--serif-track)",
          backgroundImage: GRADIENT_TEXT,
          backgroundSize: "220% 100%",
          backgroundPosition: `${tw(local, [0, 0.5], [90, 20], ease.soft)}% 0`,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          paddingRight: "0.08em",
        }
      : {
          fontFamily: FONT.sans,
          fontWeight: 640,
          fontSize: 250,
          letterSpacing: "-0.055em",
          color: C.inkText,
        };
  const flash = p.floor === "light" ? 1 - tw(local, [0.02, 0.2]) : 0;
  const corners = tw(local, [0, 0.22], [1.25, 1], ease.out);
  const draw = tw(local, [0.06, 0.38], [0, 1], ease.inOut);
  const ring = tw(local, [0, 0.45], [0, 1], ease.out);
  return (
    <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
      {p.floor === "light" ? (
        <Glow
          t={t}
          blobs={[
            { x: 260, y: 1020, w: 1600, h: 720, color: "rgba(255,170,120,0.45)" },
            { x: 1700, y: 60, w: 1200, h: 540, color: "rgba(190,176,255,0.3)", phase: 3 },
          ]}
        />
      ) : p.floor === "ink" ? (
        <Glow t={t} blobs={[{ x: 960, y: 1180, w: 2200, h: 640, color: "rgba(95,227,204,0.22)" }, { x: 400, y: 1100, w: 1200, h: 560, color: "rgba(255,122,69,0.3)", phase: 2 }]} />
      ) : (
        <Glow t={t} blobs={[{ x: 1500, y: 100, w: 1400, h: 700, color: "rgba(255,236,200,0.45)" }]} />
      )}
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", transform: `scale(${pop * drift})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 70, position: "relative" }}>
          <div
            style={{
              ...tile(p.floor === "light" ? "linear-gradient(180deg, #241F2A, #17141C)" : p.floor === "ink" ? `linear-gradient(135deg, ${C.teal}, ${C.tealDeep})` : "#FFF6EC"),
              boxShadow: ink ? "0 40px 80px -24px rgba(74,38,26,0.55)" : `0 0 ${70 * (1 - ring) + 30}px rgba(95,227,204,0.45)`,
              position: "relative",
            }}
          >
            <Icon size={112} color={p.floor === "light" ? C.peach : p.floor === "ink" ? "#fff" : C.copper} strokeWidth={1.9} />
            {p.floor === "copper" ? (
              <div style={{ position: "absolute", inset: -22 - ring * 60, borderRadius: 80 + ring * 40, border: `4px solid rgba(255,246,236,${0.9 * (1 - ring)})` }} />
            ) : null}
          </div>
          <div style={{ lineHeight: 1, whiteSpace: "nowrap", ...wordStyle }}>{w.text}</div>
          {p.floor === "light"
            ? // viewfinder corners snap around the subject
              [0, 1, 2, 3].map((c) => {
                const r = c % 2 === 1;
                const b = c > 1;
                return (
                  <div
                    key={c}
                    style={{
                      position: "absolute",
                      [r ? "right" : "left"]: -70,
                      [b ? "bottom" : "top"]: -70,
                      width: 90,
                      height: 90,
                      borderStyle: "solid",
                      borderColor: C.inkText,
                      borderWidth: `${b ? 0 : 6}px ${r ? 6 : 0}px ${b ? 6 : 0}px ${r ? 0 : 6}px`,
                      borderRadius: 18,
                      transform: `translate(${(r ? 1 : -1) * (corners - 1) * 200}px, ${(b ? 1 : -1) * (corners - 1) * 200}px)`,
                    }}
                  />
                );
              })
            : null}
          {p.floor === "ink" ? (
            <svg width={900} height={60} style={{ position: "absolute", left: 300, bottom: -90, overflow: "visible" }}>
              <defs>
                <linearGradient id="tripleLn" x1="0" x2="1">
                  <stop offset="0" stopColor={C.amber} />
                  <stop offset="1" stopColor={C.teal} />
                </linearGradient>
              </defs>
              <path d="M 20 30 C 260 -20, 600 80, 880 30" fill="none" stroke="url(#tripleLn)" strokeWidth={6} strokeLinecap="round" pathLength={1} strokeDasharray={`${draw} 1`} style={{ filter: "drop-shadow(0 0 10px rgba(255,181,71,0.8))" }} />
              <circle cx={20} cy={30} r={11} fill={C.amber} />
              <circle cx={880} cy={30} r={11 * draw} fill={C.teal} />
            </svg>
          ) : null}
        </div>
      </AbsoluteFill>
      {/* step marker */}
      <div style={{ position: "absolute", bottom: 86, width: 1920, display: "flex", justifyContent: "center", gap: 14 }}>
        {panels.map((_, i) => (
          <div
            key={i}
            style={{
              width: i === k ? 64 : 14,
              height: 14,
              borderRadius: 7,
              background: ink ? (i <= k ? C.inkText : "rgba(23,20,28,0.22)") : i <= k ? C.text : "rgba(246,241,234,0.25)",
            }}
          />
        ))}
      </div>
      <div style={{ position: "absolute", top: 80, left: 100, ...label(26), color: ink ? "rgba(23,20,28,0.55)" : C.textDim }}>
        {`0${k + 1} / 03`}
      </div>
      <AbsoluteFill style={{ background: "#FFFFFF", opacity: flash * 0.85 }} />
    </AbsoluteFill>
  );
};

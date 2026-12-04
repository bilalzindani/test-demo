import React from "react";
import { AbsoluteFill } from "remotion";
import { ArrowRight, CircleCheck, Clock, Coins, FileText, Receipt, TriangleAlert } from "lucide-react";
import { C, FONT, GRADIENT_TEXT, glass, serifPx } from "../theme";
import { ease, ev, rand, spr, tw, wordAt } from "../lib/time";
import { Words } from "../components/Words";
import { Orb } from "../components/Orb";
import { Glow } from "../components/Atmos";
import { Cursor } from "../components/Cursor";
import { useCut } from "../lib/cut";

/* ───────────────────────── S14 · "Stop closing in weeks. Start closing in hours." ───────────────────────── */

const BUBBLES = [
  { x: 360, y: 300, s: 110, flip: "bubble0" },
  { x: 1560, y: 280, s: 120, flip: "bubble1" },
  { x: 250, y: 720, s: 96, flip: "bubble2" },
  { x: 1690, y: 700, s: 104, flip: "bubble3" },
  { x: 720, y: 190, s: 84, flip: "bubble4" },
  { x: 1230, y: 860, s: 90, flip: "bubble5" },
  { x: 640, y: 880, s: 78, flip: "bubble2" },
  { x: 1260, y: 170, s: 74, flip: "bubble4" },
  { x: 120, y: 470, s: 70, flip: "bubble1" },
  { x: 1820, y: 480, s: 72, flip: "bubble3" },
];

export const StopStart: React.FC<{ t: number }> = ({ t }) => {
  const v3 = useCut() === "v3";
  const enter = tw(t, [33.8, 34.3], [0, 1], ease.out);
  const out = tw(t, [38.45, 38.85], [0, 1], ease.in);
  const startT = wordAt("start", 0);
  const flipWord = tw(t, [startT - 0.08, startT + 0.22], [0, 1], ease.inOut);
  const after = tw(t, [startT - 0.1, startT + 0.6]);
  const weeks = tw(t, [wordAt("stop", 5) - 0.06, wordAt("stop", 5) + 0.3], [0, 1], ease.out);
  const hoursT = ev("hours");
  const hours = spr(t, hoursT - 0.04, { stiffness: 260, damping: 14 });
  const weeksOut = tw(t, [hoursT - 0.12, hoursT + 0.05]);
  const burst = tw(t, [hoursT, hoursT + 0.7], [0, 1], ease.out);
  const lead = tw(t, [wordAt("stop", 0) - 0.1, wordAt("stop", 0) + 0.3], [0, 1], ease.out);
  const closing = tw(t, [wordAt("stop", 1) - 0.1, wordAt("stop", 1) + 0.3], [0, 1], ease.out);
  return (
    <AbsoluteFill
      style={{
        // v3 cuts from the light floor to this dark scene on the beat instead of fading
        opacity: (v3 ? (t >= 33.8 ? 1 : 0) : Math.min(1, enter * 1.4)) * (1 - out),
        filter: out > 0 ? `blur(${out * 18}px)` : enter < 1 ? `blur(${(1 - enter) * 12}px)` : undefined,
        transform: `scale(${1.1 - 0.1 * enter + out * 0.25})`,
        fontFamily: FONT.sans,
        color: C.text,
      }}
    >
      <AbsoluteFill style={{ background: "#09070C" }} />
      <Glow
        t={t}
        opacity={0.55 + after * 0.6}
        blobs={[
          { x: 960, y: 1180, w: 2400, h: 820, color: "rgba(232,80,110,0.55)" },
          { x: 500, y: 1100, w: 1300, h: 600, color: "rgba(255,122,69,0.4)", phase: 2 },
          { x: 1500, y: 1100, w: 1300, h: 600, color: "rgba(156,140,255,0.32)", phase: 3 },
        ]}
      />
      {/* floating work bubbles */}
      {BUBBLES.map((b, i) => {
        const f = tw(t, [ev(b.flip) + (i >= 6 ? 0.07 : 0), ev(b.flip) + 0.25 + (i >= 6 ? 0.07 : 0)], [0, 1], ease.out);
        const bob = Math.sin(t * 1.4 + i) * 10;
        const sink = (1 - after) * (t - 33.8) * 8;
        const rise = after * (t - startT) * -20;
        const Grey = [FileText, Receipt, Clock, TriangleAlert][i % 4];
        const Good = [CircleCheck, Coins][i % 2];
        const near = b.s / 120;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: b.x - b.s / 2,
              top: b.y - b.s / 2 + bob + sink + rise,
              width: b.s,
              height: b.s,
              borderRadius: "50%",
              ...glass(b.s / 2),
              background: f > 0.5 ? `radial-gradient(circle at 35% 30%, rgba(95,227,204,0.35), rgba(30,156,138,0.15))` : "rgba(255,255,255,0.06)",
              display: "grid",
              placeItems: "center",
              transform: `rotateY(${f * 180}deg) scale(${1 + Math.sin(f * Math.PI) * 0.15})`,
              filter: `blur(${(1 - near) * 4}px)`,
              boxShadow: f > 0.5 ? `0 0 40px rgba(95,227,204,0.45)` : "0 20px 40px rgba(0,0,0,0.4)",
              opacity: tw(t, [33.9 + i * 0.04, 34.3 + i * 0.04]),
            }}
          >
            <div style={{ transform: `rotateY(${f > 0.5 ? 180 : 0}deg)` }}>
              {f > 0.5 ? <Good size={b.s * 0.42} color={i % 2 ? C.amber : C.teal} /> : <Grey size={b.s * 0.4} color="rgba(246,241,234,0.35)" />}
            </div>
          </div>
        );
      })}
      {/* burst */}
      <div
        style={{
          position: "absolute",
          left: 960 - 800,
          top: 540 - 800,
          width: 1600,
          height: 1600,
          borderRadius: "50%",
          background: `radial-gradient(circle, rgba(255,230,200,${0.5 * burst * (1 - burst)}) 0%, rgba(255,181,71,${0.3 * burst * (1 - burst)}) 25%, rgba(0,0,0,0) 60%)`,
          transform: `scale(${0.4 + burst})`,
        }}
      />
      {/* capsule */}
      <div
        style={{
          position: "absolute",
          left: 960 - 620,
          top: 540 - 110,
          width: 1240,
          height: 220,
          borderRadius: 110,
          ...glass(110),
          background: `linear-gradient(180deg, rgba(255,255,255,${0.1 + after * 0.04}), rgba(255,255,255,0.03))`,
          display: "flex",
          alignItems: "center",
          padding: "0 60px 0 34px",
          boxSizing: "border-box",
          gap: 40,
          transform: `scale(${0.9 + 0.1 * enter})`,
          boxShadow: `0 60px 120px rgba(0,0,0,0.6), 0 0 ${after * 80}px rgba(255,140,80,0.35), inset 0 1px 0 rgba(255,255,255,0.2)`,
        }}
      >
        <div style={{ filter: `saturate(${0.25 + after * 0.75}) brightness(${0.75 + after * 0.25})` }}>
          <Orb size={160} t={t} glow={0.25 + after * 1.0} energy={after * 0.5} />
        </div>
        <div style={{ fontSize: 76, fontWeight: 560, letterSpacing: "-0.045em", display: "flex", alignItems: "baseline", gap: 22, whiteSpace: "nowrap" }}>
          <span style={{ position: "relative", display: "inline-block", width: 190, height: 92, overflow: "hidden", verticalAlign: "bottom" }}>
            <span style={{ position: "absolute", left: 0, top: -flipWord * 92, opacity: lead * (1 - flipWord), filter: lead < 1 ? `blur(${(1 - lead) * 10}px)` : undefined }}>Stop</span>
            <span style={{ position: "absolute", left: 0, top: 92 - flipWord * 92, opacity: flipWord }}>Start</span>
          </span>
          <span style={{ opacity: closing, filter: closing < 1 ? `blur(${(1 - closing) * 10}px)` : undefined, color: C.textDim }}>closing in</span>
          <span style={{ position: "relative", display: "inline-block", width: 290 }}>
            <span
              style={{
                fontFamily: FONT.serif,
                fontStyle: "italic",
                fontSize: serifPx(96),
                letterSpacing: "var(--serif-track)",
                color: "rgba(246,241,234,0.42)",
                opacity: weeks * (1 - weeksOut),
                filter: weeks < 1 ? `blur(${(1 - weeks) * 10}px)` : undefined,
                position: "absolute",
                left: 0,
                bottom: -14,
                transform: `translateY(${weeksOut * 40}px)`,
              }}
            >
              weeks
            </span>
            <span
              style={{
                fontFamily: FONT.serif,
                fontStyle: "italic",
                fontSize: serifPx(104),
                letterSpacing: "var(--serif-track)",
                backgroundImage: GRADIENT_TEXT,
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
                position: "absolute",
                left: 0,
                bottom: -18,
                paddingRight: 10,
                transform: `scale(${hours}) translateY(${(1 - Math.min(1, hours)) * -30}px)`,
                transformOrigin: "30% 70%",
                opacity: hours > 0.02 ? 1 : 0,
                filter: `drop-shadow(0 0 ${24 * burst * (1 - burst) + 4}px rgba(255,181,71,0.7))`,
              }}
            >
              hours
            </span>
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ───────────────────────── S15 · "Get your evenings back." ───────────────────────── */

export const Evenings: React.FC<{ t: number }> = ({ t }) => {
  const v3 = useCut() === "v3"; // v3 cuts in here straight from "Close."
  const enter = v3 ? 1 : tw(t, [38.5, 38.95], [0, 1], ease.out);
  const out = tw(t, [40.32, 40.62], [0, 1], ease.in);
  const moon = spr(t, ev("moon"), { stiffness: 240, damping: 13 });
  const sunset = tw(t, [38.5, 40.6], [0, 1], ease.soft);
  return (
    <AbsoluteFill style={{ opacity: Math.min(1, enter * 1.4) * (1 - out), fontFamily: FONT.sans }}>
      <AbsoluteFill style={{ background: "linear-gradient(180deg, #0E0B1E 0%, #1E1433 45%, #4A2140 72%, #A2434A 90%, #FF8A4C 100%)" }} />
      <div
        style={{
          position: "absolute",
          left: 960 - 520,
          top: 1010 + sunset * 120,
          width: 1040,
          height: 1040,
          borderRadius: "50%",
          background: "radial-gradient(circle, #FFE2B8 0%, #FFB26B 30%, rgba(255,122,69,0.5) 52%, rgba(255,122,69,0) 70%)",
        }}
      />
      {Array.from({ length: 70 }).map((_, i) => {
        const x = rand(i + 1) * 1920;
        const y = rand(i + 101) * 720;
        const tw0 = 0.5 + 0.5 * Math.sin(t * (2 + rand(i + 7) * 4) + i);
        const show = tw(t, [38.7 + rand(i + 3) * 1.0, 39.0 + rand(i + 3) * 1.0]);
        const big = i % 9 === 0;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: big ? 5 : 3,
              height: big ? 5 : 3,
              borderRadius: "50%",
              background: "#FFF3E0",
              opacity: show * (0.25 + 0.75 * tw0) * (1 - y / 900),
              boxShadow: big ? "0 0 10px #FFE2B8" : undefined,
            }}
          />
        );
      })}
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          transform: `scale(${1.06 - 0.06 * enter + out * 0.1})`,
          filter: out > 0 ? `blur(${out * 14}px)` : undefined,
        }}
      >
        <Words
          id="evenings"
          t={t}
          size={108}
          styles={{ 2: "accent", 3: "accent" }}
          render={{
            1: () => (
              <span style={{ display: "inline-flex", alignItems: "baseline" }}>
                y
                <span style={{ display: "inline-block", width: 66, height: 66, margin: "0 4px", transform: `translateY(2px) scale(${moon})` }}>
                  <Orb size={66} t={t} variant="dusk" glow={0.8} />
                </span>
                ur
              </span>
            ),
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ───────────────────────── S16 · Logo + "Try Penny free today." ───────────────────────── */

export const Cta: React.FC<{ t: number }> = ({ t }) => {
  const hit = ev("logoImpact");
  const orbIn = spr(t, hit, { stiffness: 160, damping: 13 });
  const ring = tw(t, [hit, hit + 0.9], [0, 1], ease.out);
  const brandT = wordAt("cta", 1) - 0.1;
  const dock = tw(t, [brandT - 0.42, brandT + 0.1], [0, 1], ease.inOut);
  const mark = tw(t, [brandT - 0.05, brandT + 0.45], [0, 1], ease.out);
  const tag = tw(t, [brandT + 0.15, brandT + 0.65], [0, 1], ease.out);
  const pill = spr(t, ev("ctaShimmer") - 0.08, { stiffness: 240, damping: 15 });
  const shimmer = tw(t, [ev("ctaShimmer"), ev("ctaShimmer") + 0.9], [-30, 130], ease.inOut);
  const click = ev("ctaClick");
  const press = t > click - 0.06 && t < click + 0.16 ? 0.94 : 1;
  const fade = tw(t, [ev("fadeOut"), 45.0], [0, 1], ease.in);
  const horizon = tw(t, [hit - 0.1, hit + 1.2], [0, 1], ease.out);
  const orbSize = 230 - dock * 112;
  const orbX = 960 - dock * 238;
  const orbY = 430 - dock * 20;
  return (
    <AbsoluteFill style={{ background: "#050407", fontFamily: FONT.sans, color: C.text, opacity: tw(t, [40.3, 40.5]) }}>
      {/* eclipse horizon */}
      <div
        style={{
          position: "absolute",
          left: 960 - 1500,
          top: 900 - (horizon * 60),
          width: 3000,
          height: 3000,
          borderRadius: "50%",
          background: "#050407",
          boxShadow: `0 -2px 0 rgba(255,210,170,${0.7 * horizon}), 0 -30px 90px rgba(255,122,69,${0.55 * horizon}), 0 -120px 260px rgba(232,80,110,${0.3 * horizon})`,
        }}
      />
      {/* impact ring */}
      <div
        style={{
          position: "absolute",
          left: 960 - 400,
          top: 430 - 400,
          width: 800,
          height: 800,
          borderRadius: "50%",
          border: `2px solid rgba(255,214,170,${0.8 * (1 - ring)})`,
          transform: `scale(${0.2 + ring * 1.4})`,
          boxShadow: `0 0 60px rgba(255,140,80,${0.6 * (1 - ring)})`,
        }}
      />
      <div style={{ position: "absolute", left: orbX - orbSize / 2, top: orbY - orbSize / 2, transform: `scale(${orbIn})` }}>
        <Orb size={orbSize} t={t} glow={1.1 - dock * 0.4} />
      </div>
      {/* wordmark */}
      <div
        style={{
          position: "absolute",
          left: 960 - 150,
          top: orbY - 112,
          fontSize: 190,
          fontWeight: 640,
          letterSpacing: "-0.06em",
          lineHeight: 1,
          opacity: mark,
          filter: mark < 1 ? `blur(${(1 - mark) * 16}px)` : undefined,
          transform: `translateX(${(1 - mark) * 60}px)`,
          clipPath: `inset(-20% ${(1 - mark) * 100}% -30% 0)`,
        }}
      >
        penny
      </div>
      <div
        style={{
          position: "absolute",
          width: 1920,
          top: 545,
          textAlign: "center",
          fontFamily: FONT.serif,
          fontStyle: "italic",
          fontSize: serifPx(50),
          color: C.textDim,
          opacity: tag,
          transform: `translateY(${(1 - tag) * 20}px)`,
        }}
      >
        your AI bookkeeper
      </div>
      {/* CTA pill */}
      <div
        style={{
          position: "absolute",
          left: 960 - 230,
          top: 680,
          width: 460,
          height: 104,
          borderRadius: 52,
          background: `linear-gradient(100deg, ${C.copper}, ${C.amber})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          fontSize: 38,
          fontWeight: 650,
          letterSpacing: "-0.03em",
          color: "#1A0F0A",
          overflow: "hidden",
          transform: `scale(${pill * press})`,
          boxShadow: `0 20px 60px rgba(255,122,69,0.45), 0 0 ${t > click ? 70 * (1 - tw(t, [click, click + 0.8])) : 0}px rgba(255,214,170,0.8)`,
        }}
      >
        Try Penny free <ArrowRight size={34} strokeWidth={2.6} />
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${shimmer}%`,
            width: 120,
            background: "linear-gradient(100deg, rgba(255,255,255,0), rgba(255,255,255,0.65), rgba(255,255,255,0))",
            transform: "skewX(-20deg)",
          }}
        />
      </div>
      <Cursor
        t={t}
        path={[
          { t: 42.05, x: 1400, y: 980 },
          { t: 42.68, x: 1080, y: 744 },
          { t: 43.4, x: 1120, y: 790 },
        ]}
        clicks={[click]}
        vanish={43.6}
      />
      <AbsoluteFill style={{ background: "#000", opacity: fade }} />
    </AbsoluteFill>
  );
};

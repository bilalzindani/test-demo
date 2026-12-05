import React from "react";
import { AbsoluteFill } from "remotion";
import { ease, keys, spr, tw } from "../lib/time";
import { FONT, alpha, floorVars, serifPx, usePal } from "../lib/brand";
import { floorBg, lum, useLook } from "../lib/look";
import { ev, findWord } from "../lib/timeline";
import { Glow } from "../components/Atmos";
import { Icon } from "../components/Icon";
import { Mark as Orb } from "../components/Mark";
import { Cursor } from "../components/Cursor";
import { SceneProps, Say } from "./common";

/* ───────────────────────── reveal: the mark says hello on the first drop ─────────────────────────
 * "Hi, I'm <Name>, your <role>." A white flash, the mark pops beside "Hi, I'm <Name>," and on "your"
 * the line swaps for the role while the mark grows to the centre; then the camera zooms into the mark
 * and comes out on the next floor. Lines without "your" stay beside the mark.
 * Moments: drop (= in), swap, zoom.
 */
export const Reveal: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const d0 = ev(b, "drop", b.in);
  const split = findWord(b.words, "your");
  const hasSwap = split > 0;
  const swap = ev(b, "swap", hasSwap ? b.words[split].start - 0.18 : b.out + 9);
  const zoom = ev(b, "zoom", b.out - 0.3);
  const enter = 1 - tw(t, [d0 - 0.08, d0 + 0.5], [0, 1], ease.out);
  const orbIn = spr(t, d0, { stiffness: 210, damping: 13 });
  const swapP = tw(t, [swap, swap + 0.55], [0, 1], ease.inOut);
  const zoomP = tw(t, [zoom, zoom + 0.3], [0, 1], ease.in);
  const orbSize = 150 + swapP * 210;
  const orbX = keys(swapP, [0, 1], [565, 960]);
  const orbY = keys(swapP, [0, 1], [540, 370]);
  const look = useLook();
  const next = floorBg(b.data?.next ?? "dark", p);
  const first = hasSwap ? split - 1 : b.words.length - 1;
  return (
    <AbsoluteFill style={{ background: floorBg(look.reveal, p), overflow: "hidden", ...floorVars(look.reveal, p, look) }}>
      <Glow
        t={t}
        blobs={[
          { x: 520, y: -40, w: 1500, h: 520, color: alpha(p.a2, 0.55), drift: 80 },
          { x: 1450, y: -60, w: 1400, h: 520, color: alpha(p.good, 0.4), drift: 90, phase: 2 },
          { x: 960, y: 1180, w: 1900, h: 420, color: alpha(p.tint, 0.5), drift: 60 },
        ]}
      />
      <AbsoluteFill style={{ transform: `scale(${1 + zoomP * 0.95})`, transformOrigin: `${orbX}px ${orbY}px`, filter: zoomP > 0 ? `blur(${zoomP * 14}px)` : undefined }}>
        <div style={{ position: "absolute", left: orbX - orbSize / 2, top: orbY - orbSize / 2, transform: `scale(${orbIn})`, opacity: 1 - swapP * 0.12 }}>
          <Orb size={orbSize} t={t} glow={0.9 + swapP * 0.5} />
        </div>
        <div style={{ position: "absolute", left: 680, top: 470, opacity: 1 - swapP, filter: swapP > 0 ? `blur(${swapP * 16}px)` : undefined, whiteSpace: "nowrap" }}>
          <Say b={b} t={t} size={hasSwap ? 104 : 96} to={first} align="left" />
        </div>
        {hasSwap ? (
          <div style={{ position: "absolute", width: 1920, top: 600, textAlign: "center" }}>
            <Say b={b} t={t} size={110} from={split} />
          </div>
        ) : null}
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "#FFFFFF", opacity: enter }} />
      <AbsoluteFill style={{ background: next, opacity: tw(t, [zoom + 0.06, zoom + 0.26], [0, 1], ease.in) }} />
    </AbsoluteFill>
  );
};

/* ───────────────────────── cta: the end card ─────────────────────────
 * The mark hits on a bar line with a ring and an eclipse horizon, docks beside the wordmark as the
 * name is said, the tagline settles under it, the CTA pill springs up with a shimmer and a cursor clicks
 * it; then fade to black. Moments: logo, brand, shimmer, click, fadeOut.
 */
export const Cta: React.FC<SceneProps> = ({ b, t, tl }) => {
  const p = usePal();
  const hit = ev(b, "logo", b.in);
  const brandT = ev(b, "brand", hit + 0.8);
  const shimmerT = ev(b, "shimmer", brandT + 0.9);
  const click = ev(b, "click", shimmerT + 1.0);
  const fadeT = ev(b, "fadeOut", tl.duration - 0.7);
  const orbIn = spr(t, hit, { stiffness: 160, damping: 13 });
  const ring = tw(t, [hit, hit + 0.9], [0, 1], ease.out);
  const dock = tw(t, [brandT - 0.42, brandT + 0.1], [0, 1], ease.inOut);
  const mark = tw(t, [brandT - 0.05, brandT + 0.45], [0, 1], ease.out);
  const tag = tw(t, [brandT + 0.15, brandT + 0.65], [0, 1], ease.out);
  const pill = spr(t, shimmerT - 0.08, { stiffness: 240, damping: 15 });
  const shimmer = tw(t, [shimmerT, shimmerT + 0.9], [-30, 130], ease.inOut);
  const press = t > click - 0.06 && t < click + 0.16 ? 0.94 : 1;
  const fade = tw(t, [fadeT, fadeT + 0.7], [0, 1], ease.in);
  const horizon = tw(t, [hit - 0.1, hit + 1.2], [0, 1], ease.out);
  const word = tl.wordmark || tl.product.toLowerCase();
  const fs = word.length > 9 ? 150 : 190;
  const ww = word.length * fs * 0.54;
  const W = 118 + 40 + ww;
  const left = 960 - W / 2;
  const orbSize = 230 - dock * 112;
  const orbX = keys(dock, [0, 1], [960, left + 59]);
  const orbY = 430 - dock * 20;
  const ctaText = tl.cta || `Try ${tl.product}`;
  const pillW = Math.max(400, ctaText.length * 21 + 140);
  const look = useLook();
  const endBg = look.end === "light" ? p.floor : look.end === "dark" ? p.ink : "#050407";
  const pillInk = look.name === "aurora" ? p.ink : lum(p.a1) > 0.35 ? "#121014" : "#FFFFFF";
  return (
    <AbsoluteFill style={{ background: endBg, fontFamily: FONT.sans, color: "var(--fg)", overflow: "hidden", ...floorVars(look.end === "light" ? "light" : "dark", p, look) }}>
      <div
        style={{
          position: "absolute",
          left: 960 - 1500,
          top: 900 - horizon * 60,
          width: 3000,
          height: 3000,
          borderRadius: "50%",
          background: endBg,
          boxShadow: `0 -2px 0 ${alpha(p.tint, 0.7 * horizon)}, 0 -30px 90px ${alpha(p.a1, 0.55 * horizon)}, 0 -120px 260px ${alpha(p.a3, 0.3 * horizon)}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 960 - 400,
          top: 430 - 400,
          width: 800,
          height: 800,
          borderRadius: "50%",
          border: `2px solid ${alpha(p.tint, 0.8 * (1 - ring))}`,
          transform: `scale(${0.2 + ring * 1.4})`,
          boxShadow: `0 0 60px ${alpha(p.a1, 0.6 * (1 - ring))}`,
          opacity: t >= hit ? 1 : 0,
        }}
      />
      <div style={{ position: "absolute", left: orbX - orbSize / 2, top: orbY - orbSize / 2, transform: `scale(${orbIn})` }}>
        <Orb size={orbSize} t={t} glow={1.1 - dock * 0.4} />
      </div>
      <div
        style={{
          position: "absolute",
          left: left + 118 + 40,
          top: orbY - fs * 0.59,
          fontSize: fs,
          fontFamily: FONT.head,
          fontWeight: look.font.weight < 500 ? look.font.weight : 640,
          letterSpacing: `${look.font.tracking - 0.015}em`,
          textTransform: look.font.upper ? "uppercase" : undefined,
          lineHeight: 1,
          whiteSpace: "nowrap",
          opacity: mark,
          filter: mark < 1 ? `blur(${(1 - mark) * 16}px)` : undefined,
          transform: `translateX(${(1 - mark) * 60}px)`,
          clipPath: `inset(-20% ${(1 - mark) * 100}% -30% 0)`,
        }}
      >
        {word}
      </div>
      <div
        style={{
          position: "absolute",
          width: 1920,
          top: 545,
          textAlign: "center",
          fontFamily: FONT.serif,
          fontStyle: "var(--accent-style)" as React.CSSProperties["fontStyle"],
          fontSize: serifPx(50),
          color: "var(--fg-dim)",
          opacity: tag,
          transform: `translateY(${(1 - tag) * 20}px)`,
        }}
      >
        {tl.tagline}
      </div>
      <div
        style={{
          position: "absolute",
          left: 960 - pillW / 2,
          top: 680,
          width: pillW,
          height: 104,
          borderRadius: "calc(52px * var(--radius-k, 1))",
          background: look.glow > 0 ? `linear-gradient(100deg, ${p.a1}, ${p.a2})` : p.a1,
          border: look.card === "key" ? "3px solid #15121C" : undefined,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          fontSize: 38,
          fontWeight: 650,
          letterSpacing: "-0.03em",
          color: pillInk,
          overflow: "hidden",
          transform: `scale(${pill * press})`,
          boxShadow: `0 20px 60px ${alpha(p.a1, 0.45)}, 0 0 ${t > click ? 70 * (1 - tw(t, [click, click + 0.8])) : 0}px ${alpha(p.tint, 0.8)}`,
        }}
      >
        {ctaText} <Icon name="arrow-right" size={34} strokeWidth={2.6} />
        <div style={{ position: "absolute", top: 0, bottom: 0, left: `${shimmer}%`, width: 120, background: "linear-gradient(100deg, rgba(255,255,255,0), rgba(255,255,255,0.65), rgba(255,255,255,0))", transform: "skewX(-20deg)" }} />
      </div>
      {tl.url ? (
        <div style={{ position: "absolute", width: 1920, top: 815, textAlign: "center", fontFamily: FONT.mono, fontSize: 24, letterSpacing: "0.04em", color: "var(--fg-faint)", opacity: tw(t, [shimmerT + 0.2, shimmerT + 0.7]) }}>
          {tl.url}
        </div>
      ) : null}
      <Cursor
        t={t}
        path={[
          { t: click - 1.35, x: 1400, y: 980 },
          { t: click - 0.72, x: 960 + pillW * 0.26, y: 744 },
          { t: click + 0.0, x: 960 + pillW * 0.3, y: 750 },
          { t: click + 0.6, x: 960 + pillW * 0.36, y: 796 },
        ]}
        clicks={[click]}
        vanish={click + 0.8}
      />
      <AbsoluteFill style={{ background: "#000", opacity: fade }} />
    </AbsoluteFill>
  );
};

import React from "react";
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Check, Droplets, Fingerprint, Gem, Hand, Settings, ShieldCheck, ShieldPlus, Pointer } from "lucide-react";
import { FPS, ease, rand, spr, tw } from "../lib/time";
import { loadFonts } from "../lib/fonts";

loadFonts();

/*
 * Signature Combo — a 24 s vertical launch reel for a brand of mobile LCD and touch panels, cut from the brand's own
 * footage (reels/signature-combo/prep.sh) on a 120 BPM grid shared with its soundtrack (reels/signature-combo/timeline.py).
 *
 *   0–2.5    a gold line draws, the crowned S opens out of it
 *   2.5–4.5  INTRODUCING · SIGNATURE Combo · Mobile LCD & Touch Panels; zooms through into
 *   4.5–12.5 01 MADE · 02 TESTED · 03 SEALED · 04 READY: the line, inside a phone-panel frame, cut on the beat
 *   12.5–14.5 the holographic boxes: QUALITY · TRUST · ALWAYS
 *   14.5–16.5 the panel with its film, and the box's four promises
 *   16.5–18.5 the film's four, one a beat
 *   18.5–24  the end card: the lockup with a holographic sweep, Your trust · Our priority, Your Best Choice
 *
 * The brand's colours are black, cream and foil gold; the type follows its packaging: classical capitals (Cinzel),
 * a script for "Combo" (Great Vibes) and spaced geometric capitals (Montserrat).
 */

export const SIG_DURATION = 24;
const W = 1080;
const H = 1920;
const clipSrc = (n: string) => staticFile(`projects/signature-combo/clips/${n}.mp4`);

const GOLD =
  "linear-gradient(100deg, #6B4A14 0%, #B8892F 14%, #F8E8AC 28%, #D8AE52 40%, #8A6320 54%, #EED48A 70%, #B07F2C 84%, #6B4A14 100%)";
const HOLO =
  "linear-gradient(100deg, #F6C9FF 0%, #9FEAFF 14%, #BDFFB0 28%, #FFF1A0 42%, #FFC1A0 56%, #EFA8FF 70%, #A0C2FF 84%, #F6C9FF 100%)";
const INK = "#060508";
const CREAM = "#EFE3C6";
const SOFT_GOLD = "#D9B865";
const SERIF = "Cinzel";
const SCRIPT = "Great Vibes";
const SANS = "Montserrat";

/* ───────────────────────────── materials ───────────────────────────── */

/** Foil type: a gold gradient clipped to the glyphs, drifting slowly; optional holographic overlay and a glint. */
const Foil: React.FC<{ t: number; children: React.ReactNode; style?: React.CSSProperties; holo?: number; glint?: number; shift?: number; shadow?: boolean }> = ({
  t,
  children,
  style,
  holo = 0,
  glint,
  shift = 0,
  shadow = true,
}) => {
  const pos = (t * 14 + shift) % 250;
  const g = glint !== undefined ? tw(t, [glint, glint + 0.75], [-25, 125], ease.inOut) : -50;
  // padding goes on every layer, so the holographic and glint layers sit exactly on the gold glyphs
  const { padding, paddingLeft, paddingRight, ...outer } = style ?? {};
  const pad: React.CSSProperties = { padding, paddingLeft, paddingRight, boxSizing: "border-box" };
  const clip: React.CSSProperties = { WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", ...pad };
  return (
    <span style={{ position: "relative", display: "inline-block", ...outer }}>
      <span style={{ ...clip, backgroundImage: GOLD, backgroundSize: "250% 100%", backgroundPosition: `${pos}% 0`, filter: shadow ? "drop-shadow(0 8px 26px rgba(0,0,0,0.6))" : undefined }}>
        {children}
      </span>
      {holo > 0.001 ? (
        <span aria-hidden style={{ ...clip, position: "absolute", inset: 0, backgroundImage: HOLO, backgroundSize: "300% 100%", backgroundPosition: `${(t * 70 + shift) % 300}% 0`, opacity: holo, mixBlendMode: "screen" }}>
          {children}
        </span>
      ) : null}
      {g > -20 && g < 120 ? (
        <span aria-hidden style={{ ...clip, position: "absolute", inset: 0, backgroundImage: `linear-gradient(105deg, transparent ${g - 10}%, rgba(255,250,230,0.95) ${g}%, transparent ${g + 10}%)`, mixBlendMode: "screen" }}>
          {children}
        </span>
      ) : null}
    </span>
  );
};

/** The crown that sits on the S. */
const Crown: React.FC<{ w: number }> = ({ w }) => (
  <svg width={w} height={w * 0.72} viewBox="0 0 100 72" style={{ display: "block", overflow: "visible", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.5))" }}>
    <defs>
      <linearGradient id="sig-crown" x1="0" x2="1" y1="0" y2="1">
        <stop offset="0" stopColor="#FBEDB5" />
        <stop offset="0.45" stopColor="#D2A445" />
        <stop offset="1" stopColor="#7A561C" />
      </linearGradient>
    </defs>
    <path d="M10 60 L6 22 L30 42 L50 10 L70 42 L94 22 L90 60 Z" fill="url(#sig-crown)" />
    <rect x="10" y="58" width="80" height="11" rx="2" fill="url(#sig-crown)" />
    <circle cx="6" cy="19" r="6" fill="url(#sig-crown)" />
    <circle cx="50" cy="7" r="6" fill="url(#sig-crown)" />
    <circle cx="94" cy="19" r="6" fill="url(#sig-crown)" />
  </svg>
);

/** The crowned S. `crown` 0 → 1 drops the crown on. */
const Monogram: React.FC<{ t: number; size: number; crown?: number; glint?: number; holo?: number }> = ({ t, size, crown = 1, glint, holo = 0 }) => (
  <div style={{ position: "relative", width: size * 0.62, height: size * 0.9, display: "flex", alignItems: "center", justifyContent: "center" }}>
    <Foil t={t} glint={glint} holo={holo} style={{ fontFamily: SERIF, fontWeight: 700, fontSize: size, lineHeight: 1 }}>
      S
    </Foil>
    <div
      style={{
        position: "absolute",
        left: "58%",
        top: size * 0.02,
        transform: `translate(-50%, ${-(1 - crown) * size * 0.35}px) rotate(${14 - 6 * (1 - crown)}deg)`,
        opacity: Math.min(1, crown * 1.6),
      }}
    >
      <Crown w={size * 0.3} />
    </div>
  </div>
);

/** Drifting gold dust: soft points rising and twinkling, a few out of focus. */
const Dust: React.FC<{ t: number; n?: number; o?: number; burst?: number }> = ({ t, n = 70, o = 1, burst }) => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    {Array.from({ length: n }, (_, i) => {
      const depth = rand(i * 1.7 + 3);
      const sp = 18 + depth * 70;
      const x0 = rand(i * 7.1) * W;
      let y = (((rand(i * 5.7) * H - t * sp) % H) + H) % H;
      let x = x0 + Math.sin(t * 0.6 + i) * 24;
      if (burst !== undefined && t >= burst) {
        const k = ease.out(Math.min(1, (t - burst) / 1.6));
        const a = rand(i * 2.3) * Math.PI * 2;
        x = 540 + Math.cos(a) * (60 + depth * 700) * k;
        y = 900 + Math.sin(a) * (60 + depth * 900) * k;
      }
      const s = 2 + depth * 7;
      const tw_ = 0.35 + 0.65 * Math.abs(Math.sin(t * (1 + rand(i) * 3) + i));
      return (
        <div
          key={i}
          style={{
            position: "absolute",
            left: x,
            top: y,
            width: s,
            height: s,
            borderRadius: "50%",
            background: "radial-gradient(circle, #FFF6D2 0%, #E2BA5C 45%, rgba(226,186,92,0) 72%)",
            opacity: o * tw_ * (0.3 + 0.7 * depth),
            filter: depth > 0.82 ? "blur(2.5px)" : undefined,
          }}
        />
      );
    })}
  </AbsoluteFill>
);

/** A soft bloom of light (screen-blended). */
const Flare: React.FC<{ x: number; y: number; r: number; o: number; color?: string }> = ({ x, y, r, o, color = "255,226,150" }) =>
  o > 0.002 ? (
    <div
      style={{
        position: "absolute",
        left: x - r,
        top: y - r,
        width: r * 2,
        height: r * 2,
        borderRadius: "50%",
        background: `radial-gradient(circle, rgba(255,255,245,${o}) 0%, rgba(${color},${o * 0.55}) 22%, rgba(${color},0) 70%)`,
        mixBlendMode: "screen",
        pointerEvents: "none",
      }}
    />
  ) : null;

/** The black stage: a warm glow from above and a faint gold horizon. */
const Stage: React.FC<{ t: number; glow?: number }> = ({ t, glow = 1 }) => (
  <AbsoluteFill style={{ background: INK }}>
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 70% 42% at 50% ${38 + Math.sin(t * 0.4) * 3}%, rgba(150,110,40,${0.32 * glow}) 0%, rgba(60,40,14,${0.18 * glow}) 45%, rgba(0,0,0,0) 75%)`,
      }}
    />
    <AbsoluteFill style={{ background: "radial-gradient(ellipse 120% 60% at 50% 115%, rgba(120,86,30,0.22), rgba(0,0,0,0) 60%)" }} />
  </AbsoluteFill>
);

/** Film grain and a vignette over everything. */
const Finish: React.FC<{ frame: number }> = ({ frame }) => {
  const ox = Math.floor(rand(frame * 3.1) * 256);
  const oy = Math.floor(rand(frame * 7.7) * 256);
  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      <div style={{ position: "absolute", left: -ox, top: -oy, width: W + 256, height: H + 256, backgroundImage: `url(${staticFile("grain.png")})`, backgroundRepeat: "repeat", opacity: 0.07, mixBlendMode: "overlay" }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 70% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.62) 100%)" }} />
    </AbsoluteFill>
  );
};

/** A flash on the downbeats: warm white, two or three frames. */
const Flash: React.FC<{ t: number; at: number[] }> = ({ t, at }) => {
  const o = Math.max(0, ...at.map((a) => (t >= a && t < a + 0.2 ? 0.75 * (1 - (t - a) / 0.2) ** 2 : 0)));
  return o > 0.002 ? <AbsoluteFill style={{ background: `rgba(255,244,214,${o})`, mixBlendMode: "screen", pointerEvents: "none" }} /> : null;
};

/* ───────────────────────────── footage ───────────────────────────── */

type Shot = { clip: string; a: number; b: number; rate?: number; skip?: number };

/** Shots played back to back in whatever box contains them, each from its own start. */
const Shots: React.FC<{ shots: Shot[]; style?: React.CSSProperties }> = ({ shots, style }) => (
  <>
    {shots.map((s, i) => (
      <Sequence key={i} from={Math.round(s.a * FPS)} durationInFrames={Math.max(1, Math.round((s.b - s.a) * FPS))} layout="none">
        <AbsoluteFill>
          <OffthreadVideo src={clipSrc(s.clip)} muted playbackRate={s.rate ?? 1} trimBefore={Math.round((s.skip ?? 0) * FPS)} style={{ width: "100%", height: "100%", objectFit: "cover", ...style }} />
        </AbsoluteFill>
      </Sequence>
    ))}
  </>
);

/** A phone panel: foil-gold rim, black bezel, a drop notch, glass glare; the footage plays on its screen. */
const Panel: React.FC<{
  t: number;
  shots: Shot[];
  x: number;
  y: number;
  w: number;
  h: number;
  cuts?: number[];
  tf?: string; // the panel's own transform; a slam on each cut is added after it
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({ t, shots, x, y, w, h, cuts = [], tf, style, children }) => {
  const last = [...cuts].reverse().find((c) => t >= c);
  const slam = last === undefined ? 0 : 1 - tw(t, [last, last + 0.22], [0, 1], ease.out);
  const flash = last === undefined ? 0 : Math.max(0, 1 - (t - last) / 0.12);
  const r = w * 0.11;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        ...style,
        transform: `${tf ?? `perspective(2600px) rotateY(${Math.sin(t * 0.7) * 5}deg) rotateX(${Math.cos(t * 0.5) * 2.5}deg)`} scale(${1 + 0.06 * slam})`,
      }}
    >
      {/* rim */}
      <div style={{ position: "absolute", inset: 0, borderRadius: r, background: GOLD, backgroundSize: "200% 200%", backgroundPosition: `${(t * 20) % 200}% 50%`, boxShadow: "0 40px 120px rgba(0,0,0,0.75), 0 0 60px rgba(214,170,80,0.18)" }} />
      {/* bezel */}
      <div style={{ position: "absolute", inset: 4, borderRadius: r - 4, background: "#030304" }} />
      {/* screen */}
      <div style={{ position: "absolute", inset: 16, borderRadius: r - 14, overflow: "hidden", background: "#000" }}>
        <Shots shots={shots} />
        {children}
        <div style={{ position: "absolute", inset: 0, background: `rgba(255,248,230,${0.55 * flash})` }} />
        {/* glass glare */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `linear-gradient(118deg, rgba(255,255,255,0) ${18 + ((t * 9) % 60)}%, rgba(255,255,255,0.13) ${26 + ((t * 9) % 60)}%, rgba(255,255,255,0) ${36 + ((t * 9) % 60)}%)`,
          }}
        />
        <div style={{ position: "absolute", inset: 0, boxShadow: "inset 0 0 60px rgba(0,0,0,0.65)" }} />
      </div>
      {/* drop notch */}
      <div style={{ position: "absolute", left: w / 2 - 15, top: 16, width: 30, height: 26, borderRadius: "0 0 15px 15px", background: "#030304" }} />
    </div>
  );
};

/** Footage filling the frame, dark and soft, as the room behind a scene. */
const Room: React.FC<{ shots: Shot[]; dim?: number; blur?: number; scale?: number }> = ({ shots, dim = 0.42, blur = 26, scale = 1.15 }) => (
  <AbsoluteFill style={{ transform: `scale(${scale})`, filter: `blur(${blur}px) brightness(${dim}) saturate(0.8)` }}>
    <Shots shots={shots} />
  </AbsoluteFill>
);

/* ───────────────────────────── type pieces ───────────────────────────── */

/** Spaced capitals in the sans. */
const Caps: React.FC<{ children: React.ReactNode; size?: number; color?: string; track?: number; weight?: number; style?: React.CSSProperties }> = ({
  children,
  size = 30,
  color = SOFT_GOLD,
  track = 0.32,
  weight = 600,
  style,
}) => (
  <div style={{ fontFamily: SANS, fontWeight: weight, fontSize: size, letterSpacing: `${track}em`, color, textTransform: "uppercase", whiteSpace: "nowrap", paddingLeft: `${track}em`, ...style }}>{children}</div>
);

/** A thin gold rule that grows from its centre. */
const Rule: React.FC<{ w: number; p: number; style?: React.CSSProperties }> = ({ w, p, style }) => (
  <div style={{ width: w * p, height: 2, background: "linear-gradient(90deg, rgba(217,184,101,0), #E8C979 30%, #E8C979 70%, rgba(217,184,101,0))", ...style }} />
);

/** SIGNATURE, letter by letter: each letter lands from large and soft, in a slight stagger. */
const Signature: React.FC<{ t: number; at: number; size: number; glint?: number; holo?: number; stagger?: number }> = ({ t, at, size, glint, holo = 0, stagger = 0.035 }) => (
  <div style={{ display: "flex", justifyContent: "center", fontFamily: SERIF, fontWeight: 600, fontSize: size, letterSpacing: "0.04em", lineHeight: 1 }}>
    {"SIGNATURE".split("").map((ch, i) => {
      const s0 = at + i * stagger;
      const p = tw(t, [s0, s0 + 0.24], [0, 1], ease.out);
      return (
        <span key={i} style={{ display: "inline-block", opacity: Math.min(1, p * 2.2), transform: `translateY(${(1 - p) * -40}px) scale(${1 + 1.1 * (1 - p)})`, filter: p < 1 ? `blur(${(1 - p) * 14}px)` : undefined }}>
          <Foil t={t} glint={glint} holo={holo} shift={i * 11}>
            {ch}
          </Foil>
        </span>
      );
    })}
  </div>
);

/** "Combo" in script, written from the left, between two rules. */
const Combo: React.FC<{ t: number; at: number; size: number; holo?: number; glint?: number }> = ({ t, at, size, holo = 0, glint }) => {
  const p = tw(t, [at, at + 0.55], [0, 1], ease.inOut);
  const rp = tw(t, [at - 0.05, at + 0.45], [0, 1], ease.out);
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 22 }}>
      <div style={{ width: 170, display: "flex", justifyContent: "flex-end" }}>
        <Rule w={170} p={rp} />
      </div>
      <div style={{ clipPath: `inset(-30% ${(1 - p) * 100}% -30% -10%)` }}>
        <Foil t={t} holo={holo} glint={glint} style={{ fontFamily: SCRIPT, fontSize: size, lineHeight: 1, padding: "0 0.12em" }}>
          Combo
        </Foil>
      </div>
      <div style={{ width: 170 }}>
        <Rule w={170} p={rp} />
      </div>
    </div>
  );
};

/** A word that rises into a mask and leaves upward. */
const MaskWord: React.FC<{ t: number; a: number; b: number; children: React.ReactNode; style?: React.CSSProperties; exit?: boolean }> = ({ t, a, b, children, style, exit = true }) => {
  if (t < a || t >= b) return null;
  const pin = tw(t, [a, a + 0.32], [0, 1], ease.out);
  const pout = exit ? tw(t, [b - 0.16, b], [0, 1], ease.in) : 0;
  return (
    <div style={{ overflow: "hidden", padding: "0.08em 0.1em", ...style }}>
      <div style={{ transform: `translateY(${(1 - pin) * 105 - pout * 105}%)` }}>{children}</div>
    </div>
  );
};

/** An icon in a gold ring. */
const Badge: React.FC<{ Icon: React.FC<{ size?: number; color?: string; strokeWidth?: number }>; size?: number; p?: number }> = ({ Icon, size = 92, p = 1 }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: "50%",
      border: "2px solid #D9B865",
      background: "radial-gradient(circle at 35% 30%, rgba(217,184,101,0.25), rgba(10,8,6,0.9) 70%)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      transform: `scale(${p})`,
      boxShadow: "0 0 28px rgba(217,184,101,0.25)",
      flexShrink: 0,
    }}
  >
    <Icon size={size * 0.48} color="#F1D88E" strokeWidth={1.6} />
  </div>
);

/* ───────────────────────────── scenes ───────────────────────────── */

const LINE_Y = 960;

/** 0–4.5: the line, the crowned S, the name; then a zoom through it into the line. */
const Opening: React.FC<{ t: number }> = ({ t }) => {
  if (t >= 4.5) return null;
  const line = tw(t, [0.3, 1.0], [0, 1], ease.inOut);
  const lineOut = tw(t, [1.0, 1.4], [1, 0], ease.in);
  const open = tw(t, [0.95, 1.6], [0, 1], ease.inOut);
  const crown = spr(t, 1.8, { stiffness: 260, damping: 13 });
  // the S rises to its place in the lockup on the downbeat
  const up = tw(t, [2.5, 2.85], [0, 1], ease.out);
  const sSize = 560 - (560 - 250) * up;
  const sY = LINE_Y - (LINE_Y - 560) * up;
  const push = 1 + 0.05 * tw(t, [1.6, 2.5], [0, 1], ease.soft);
  // zoom through
  const z = tw(t, [4.22, 4.5], [0, 1], ease.in);
  return (
    <AbsoluteFill style={{ transform: `scale(${1 + 1.6 * z})`, filter: z > 0 ? `blur(${z * 18}px)` : undefined, opacity: 1 - z }}>
      {/* the gold line */}
      <div style={{ position: "absolute", left: 540 - 420 * line, top: LINE_Y - 1, width: 840 * line, height: 2, opacity: lineOut, background: "linear-gradient(90deg, rgba(232,201,121,0), #F3DB97 25%, #FFF5D6 50%, #F3DB97 75%, rgba(232,201,121,0))" }} />
      <Flare x={540} y={LINE_Y} r={420} o={0.55 * Math.sin(Math.PI * tw(t, [0.75, 1.6], [0, 1], (x) => x))} />
      {/* the crowned S, opening out of the line */}
      <div
        style={{
          position: "absolute",
          left: 540,
          top: sY,
          transform: `translate(-50%, -50%) scale(${push})`,
          clipPath: `inset(${(1 - open) * 50}% -20% ${(1 - open) * 50}% -20%)`,
        }}
      >
        <Monogram t={t} size={sSize} crown={crown} glint={2.05} />
      </div>
      <Flare x={600} y={sY - sSize * 0.42} r={120} o={0.8 * Math.max(0, 1 - Math.abs(t - 1.92) / 0.18)} />
      {/* the name */}
      {t >= 2.45 ? (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: 380, display: "flex", justifyContent: "center", opacity: tw(t, [2.55, 2.9]) }}>
            <Caps size={28} track={0.6} color="#BFA165">
              Introducing
            </Caps>
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: 790 }}>
            <Signature t={t} at={2.5} size={132} glint={4.0} />
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: 930 }}>
            <Combo t={t} at={3.15} size={150} glint={4.05} />
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: 1140, display: "flex", justifyContent: "center" }}>
            <div style={{ opacity: tw(t, [3.65, 3.95]), transform: `translateY(${(1 - tw(t, [3.65, 4.0])) * 16}px)`, letterSpacing: 0 }}>
              <Caps size={34} track={0.3 + 0.2 * (1 - tw(t, [3.65, 4.1]))} color={CREAM} weight={700}>
                Mobile LCD &amp; Touch Panels
              </Caps>
            </div>
          </div>
        </>
      ) : null}
    </AbsoluteFill>
  );
};

/** 4.5–12.5: four bars, four words; the line plays on a panel's screen, cut on the beat. */
const STEPS: { a: number; b: number; n: string; word: string; sub: string }[] = [
  { a: 4.5, b: 6.5, n: "01", word: "MADE.", sub: "Panel by panel" },
  { a: 6.5, b: 8.5, n: "02", word: "TESTED.", sub: "Quality checked" },
  { a: 8.5, b: 10.5, n: "03", word: "SEALED.", sub: "Signature film" },
  { a: 10.5, b: 12.5, n: "04", word: "READY.", sub: "Packed to ship" },
];
const LINE_SHOTS: Shot[] = [
  { clip: "made1", a: 4.5, b: 5.5, rate: 1.15 },
  { clip: "made2", a: 5.5, b: 6.5, rate: 1.15 },
  { clip: "test1", a: 6.5, b: 7.5 },
  { clip: "test2", a: 7.5, b: 8.5 },
  { clip: "hero1", a: 8.5, b: 9.5, rate: 0.85 },
  { clip: "pack", a: 9.5, b: 10.5, rate: 1.2 },
  { clip: "label", a: 10.5, b: 11.0, rate: 1.3 },
  { clip: "crate", a: 11.0, b: 11.5, rate: 1.2 },
  { clip: "rows", a: 11.5, b: 12.0, rate: 1.4, skip: 0.6 },
  { clip: "carton", a: 12.0, b: 12.6, rate: 1.3 },
];
const LINE_CUTS = LINE_SHOTS.map((s) => s.a);

const Line: React.FC<{ t: number }> = ({ t }) => {
  if (t < 4.5 || t >= 12.5) return null;
  const into = tw(t, [4.5, 4.85], [0, 1], ease.out);
  // the panel fills the frame on the way out
  const grow = tw(t, [12.18, 12.5], [0, 1], ease.in);
  const pw = 700;
  const ph = 1330;
  const px = (W - pw) / 2;
  const py = 480;
  const scan = tw(t, [6.7, 7.4], [0, 1], ease.inOut);
  const pass = spr(t, 7.5, { stiffness: 340, damping: 15 });
  const step = STEPS.find((s) => t >= s.a && t < s.b) ?? STEPS[0];
  const fit = (w: string) => Math.min(210, 980 / (w.length * 0.8));
  return (
    <AbsoluteFill>
      <Room shots={LINE_SHOTS} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(6,5,8,0.92) 0%, rgba(6,5,8,0.45) 30%, rgba(6,5,8,0.35) 70%, rgba(6,5,8,0.85) 100%)" }} />
      <Dust t={t} n={40} o={0.7} />
      {/* the step's number, word and line */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 118, display: "flex", flexDirection: "column", alignItems: "center", opacity: 1 - grow }}>
        {STEPS.map((s) => (
          <MaskWord key={s.n} t={t} a={s.a} b={s.b} exit={s.n !== "04"}>
            <Caps size={27} track={0.42} color="#C9AA68">
              {s.n} — {s.sub}
            </Caps>
          </MaskWord>
        ))}
        {STEPS.map((s) => (
          <MaskWord key={s.word} t={t} a={s.a + 0.04} b={s.b} exit={s.n !== "04"} style={{ marginTop: 6 }}>
            <Foil t={t} glint={s.a + 0.35} style={{ fontFamily: SERIF, fontWeight: 700, fontSize: fit(s.word), lineHeight: 1, letterSpacing: "0.02em" }}>
              {s.word}
            </Foil>
          </MaskWord>
        ))}
      </div>
      <Panel
        t={t}
        shots={LINE_SHOTS}
        x={px}
        y={py}
        w={pw}
        h={ph}
        cuts={LINE_CUTS}
        style={{ opacity: into }}
        tf={`perspective(2600px) translateY(${(1 - into) * 220 - grow * 220}px) rotateY(${Math.sin(t * 0.7) * 5 * (1 - grow)}deg) rotateX(${Math.cos(t * 0.5) * 2.5 * (1 - grow)}deg) scale(${(0.92 + 0.08 * into) * (1 + 1.9 * grow)})`}
      >
        {/* 02: a test line sweeps the screen, then the panel passes */}
        {step.n === "02" && t < 7.45 && scan > 0 ? (
          <>
            <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${scan * 100}%`, background: "rgba(120,255,190,0.10)" }} />
            <div style={{ position: "absolute", left: -20, right: -20, top: `calc(${scan * 100}% - 3px)`, height: 6, background: "#C6FFE3", boxShadow: "0 0 30px 10px rgba(110,255,190,0.65)" }} />
          </>
        ) : null}
        {step.n === "02" && t >= 7.5 ? (
          <div style={{ position: "absolute", left: 0, right: 0, top: 70, display: "flex", justifyContent: "center" }}>
            <div
              style={{
                transform: `scale(${pass})`,
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "16px 30px 16px 18px",
                borderRadius: 999,
                background: "rgba(8,7,6,0.86)",
                border: "2px solid #D9B865",
                boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
              }}
            >
              <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#D9B865", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Check size={30} color="#0A0806" strokeWidth={3} />
              </div>
              <Caps size={28} track={0.22} color="#F3E2B0" weight={700}>
                QC Passed
              </Caps>
            </div>
          </div>
        ) : null}
      </Panel>
    </AbsoluteFill>
  );
};

/** 12.5–14.5: the holographic boxes; QUALITY · TRUST · ALWAYS, a word a beat. */
const Finish3: React.FC<{ t: number }> = ({ t }) => {
  if (t < 12.5 || t >= 14.5) return null;
  const words: [string, number][] = [
    ["QUALITY", 12.5],
    ["TRUST", 13.0],
    ["ALWAYS", 13.5],
  ];
  const out = tw(t, [14.22, 14.5], [0, 1], ease.in);
  const foil = t >= 14.0;
  return (
    <AbsoluteFill style={{ opacity: 1 - out * 0.9, transform: `scale(${1 + 0.5 * out})`, filter: out > 0 ? `blur(${out * 14}px)` : undefined }}>
      <AbsoluteFill style={{ transform: `scale(${1.12 - 0.06 * tw(t, [12.5, 14.5], [0, 1], (x) => x)})`, filter: "brightness(0.5) contrast(1.15) saturate(1.2)" }}>
        <Shots shots={[{ clip: "holo", a: 12.5, b: 14.0, rate: 0.9, skip: 0.2 }, { clip: "foil", a: 14.0, b: 14.5, rate: 1.0 }]} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 80% 45% at 50% 50%, rgba(6,5,8,0.75), rgba(6,5,8,0.25) 80%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 560, display: "flex", flexDirection: "column", alignItems: "center", gap: 34, transform: `scale(${foil ? 1.04 : 1})` }}>
        {words.map(([w, a], i) => {
          const p = tw(t, [a, a + 0.3], [0, 1], ease.out);
          return (
            <React.Fragment key={w}>
              {i > 0 ? <Rule w={300} p={tw(t, [a - 0.05, a + 0.3], [0, 1], ease.out)} /> : null}
              <div style={{ opacity: Math.min(1, p * 2), transform: `scale(${1.25 - 0.25 * p})`, filter: p < 1 ? `blur(${(1 - p) * 10}px)` : undefined }}>
                <Foil t={t} holo={0.55} shift={i * 40} glint={a + 0.2} style={{ fontFamily: SERIF, fontWeight: 700, fontSize: 150, lineHeight: 1, letterSpacing: "0.08em", paddingLeft: "0.08em" }}>
                  {w}
                </Foil>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** 14.5–16.5: the panel with its film; the box's four promises pop in under it. */
const PROMISES: { Icon: React.FC<any>; l1: string; l2: string; at: number }[] = [
  { Icon: ShieldCheck, l1: "Premium", l2: "Quality", at: 14.75 },
  { Icon: Pointer, l1: "High", l2: "Responsiveness", at: 15.25 },
  { Icon: Gem, l1: "Crystal Clear", l2: "Display", at: 15.75 },
  { Icon: Settings, l1: "Perfect", l2: "Fit", at: 16.25 },
];
const Promises: React.FC<{ t: number }> = ({ t }) => {
  if (t < 14.5 || t >= 16.5) return null;
  const into = tw(t, [14.5, 14.8], [0, 1], ease.out);
  const pw = 560;
  const ph = 1064;
  return (
    <AbsoluteFill>
      <Stage t={t} />
      <Dust t={t} n={50} o={0.8} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 160, display: "flex", justifyContent: "center", opacity: tw(t, [14.6, 14.9]) }}>
        <Caps size={26} track={0.45} color="#BFA165">
          Mobile LCD &amp; Touch Panels
        </Caps>
      </div>
      <Panel
        t={t}
        shots={[{ clip: "hero2", a: 14.5, b: 16.5, rate: 0.6, skip: 0.7 }]}
        x={(W - pw) / 2}
        y={250}
        w={pw}
        h={ph}
        cuts={[14.5]}
        style={{ opacity: Math.min(1, into * 1.5), filter: into < 1 ? `blur(${(1 - into) * 12}px)` : undefined }}
        tf={`perspective(2600px) rotateY(${-12 + 16 * tw(t, [14.5, 16.5], [0, 1], ease.soft)}deg) rotateX(3deg) scale(${1.35 - 0.35 * into})`}
      />
      <div style={{ position: "absolute", left: 60, right: 60, top: 1410, display: "grid", gridTemplateColumns: "1fr 1fr", rowGap: 54, columnGap: 30 }}>
        {PROMISES.map(({ Icon, l1, l2, at }) => {
          const p = spr(t, at, { stiffness: 320, damping: 16 });
          return (
            <div key={l2} style={{ display: "flex", alignItems: "center", gap: 22, opacity: Math.min(1, p * 2), transform: `translateY(${(1 - p) * 30}px)` }}>
              <Badge Icon={Icon} size={96} p={0.6 + 0.4 * p} />
              <div>
                <Caps size={23} track={0.18} color="#BFA165" weight={600}>
                  {l1}
                </Caps>
                <Caps size={27} track={0.12} color={CREAM} weight={800} style={{ marginTop: 6 }}>
                  {l2}
                </Caps>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** 16.5–18.5: the film's four, one a beat, over the panel in hand. */
const FILM: { Icon: React.FC<any>; l1: string; l2: string; at: number }[] = [
  { Icon: ShieldPlus, l1: "Scratch", l2: "Resistant", at: 16.5 },
  { Icon: Fingerprint, l1: "Anti", l2: "Fingerprint", at: 17.0 },
  { Icon: Hand, l1: "Smooth", l2: "Touch", at: 17.5 },
  { Icon: Droplets, l1: "Bubble", l2: "Free", at: 18.0 },
];
const Film: React.FC<{ t: number }> = ({ t }) => {
  if (t < 16.5 || t >= 18.5) return null;
  const cur = [...FILM].reverse().find((f) => t >= f.at)!;
  const p = tw(t, [cur.at, cur.at + 0.18], [0, 1], ease.out);
  const idx = FILM.indexOf(cur);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ filter: "brightness(0.42) contrast(1.1)", transform: `scale(${1.1 + 0.04 * (t - 16.5)})` }}>
        <Shots shots={[{ clip: "hero1", a: 16.5, b: 17.5, rate: 0.7 }, { clip: "back", a: 17.5, b: 18.5, rate: 0.8, skip: 0.3 }]} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 75% 40% at 50% 50%, rgba(6,5,8,0.7), rgba(6,5,8,0.15) 85%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 640, display: "flex", flexDirection: "column", alignItems: "center", gap: 36 }}>
        <div style={{ transform: `scale(${1.5 - 0.5 * p}) rotate(${(1 - p) * -25}deg)`, opacity: p }}>
          <Badge Icon={cur.Icon} size={150} />
        </div>
        <div style={{ textAlign: "center", transform: `scale(${1.3 - 0.3 * p})`, filter: p < 1 ? `blur(${(1 - p) * 10}px)` : undefined, opacity: Math.min(1, p * 2) }}>
          <Caps size={44} track={0.5} color="#CDB070" weight={600}>
            {cur.l1}
          </Caps>
          <Foil t={t} glint={cur.at + 0.1} style={{ fontFamily: SERIF, fontWeight: 700, fontSize: cur.l2.length > 9 ? 116 : 140, lineHeight: 1.05, letterSpacing: "0.03em", marginTop: 8 }}>
            {cur.l2.toUpperCase()}
          </Foil>
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 20 }}>
          {FILM.map((_, i) => (
            <div key={i} style={{ width: i === idx ? 46 : 14, height: 6, borderRadius: 3, background: i <= idx ? "#D9B865" : "rgba(217,184,101,0.3)" }} />
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** 18.5–24: the end card. */
const EndCard: React.FC<{ t: number }> = ({ t }) => {
  if (t < 18.5) return null;
  const a = 18.5;
  const m = tw(t, [a, a + 0.35], [0, 1], ease.out);
  const holo = Math.sin(Math.PI * tw(t, [19.0, 20.1], [0, 1], (x) => x)) * 0.85 + Math.sin(Math.PI * tw(t, [22.45, 23.3], [0, 1], (x) => x)) * 0.5;
  const push = 1 + 0.035 * tw(t, [a, SIG_DURATION], [0, 1], (x) => x);
  const fade = tw(t, [23.35, 24.0], [0, 1], ease.in);
  const tag = tw(t, [19.75, 20.2], [0, 1], ease.out);
  const best = tw(t, [20.9, 21.6], [0, 1], ease.inOut);
  return (
    <AbsoluteFill>
      <Stage t={t} glow={1.2} />
      <Dust t={t} n={80} o={0.9} burst={22.5} />
      <AbsoluteFill style={{ transform: `scale(${push})` }}>
        <div style={{ position: "absolute", left: 540, top: 520, transform: `translate(-50%, -50%) scale(${1.6 - 0.6 * m})`, opacity: m, filter: m < 1 ? `blur(${(1 - m) * 16}px)` : undefined }}>
          <Monogram t={t} size={270} crown={spr(t, a + 0.12, { stiffness: 260, damping: 13 })} holo={holo} glint={22.5} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 760 }}>
          <Signature t={t} at={a + 0.05} size={132} stagger={0.03} holo={holo} glint={22.55} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 900 }}>
          <Combo t={t} at={a + 0.4} size={150} holo={holo} glint={22.6} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 1110, display: "flex", justifyContent: "center", opacity: tw(t, [a + 0.85, a + 1.2]) }}>
          <Caps size={32} track={0.3} color={CREAM} weight={700}>
            Mobile LCD &amp; Touch Panels
          </Caps>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 1230, display: "flex", flexDirection: "column", alignItems: "center", gap: 26 }}>
          <Rule w={560} p={tag} />
          <div style={{ opacity: tag, transform: `translateY(${(1 - tag) * 14}px)` }}>
            <Caps size={30} track={0.34} color={SOFT_GOLD} weight={600}>
              Your trust · Our priority
            </Caps>
          </div>
          <div style={{ opacity: tw(t, [20.35, 20.75]) }}>
            <Caps size={24} track={0.4} color="#A88E58" weight={600}>
              Quality | Trust | Always
            </Caps>
          </div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 1450, display: "flex", justifyContent: "center", clipPath: `inset(-20% ${(1 - best) * 100}% -20% 0)` }}>
          <Foil t={t} glint={22.7} style={{ fontFamily: SCRIPT, fontSize: 112, lineHeight: 1.2, padding: "0 0.15em" }}>
            Your Best Choice
          </Foil>
        </div>
      </AbsoluteFill>
      <Flare x={540} y={900} r={700} o={0.35 * Math.max(0, 1 - Math.abs(t - 22.55) / 0.35)} />
      {fade > 0 ? <AbsoluteFill style={{ background: `rgba(0,0,0,${fade})` }} /> : null}
    </AbsoluteFill>
  );
};

/* ───────────────────────────── the reel ───────────────────────────── */

export type SignatureProps = { audio: string | null };

export const SignatureReel: React.FC<SignatureProps> = ({ audio }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  return (
    <AbsoluteFill style={{ background: INK, overflow: "hidden" }}>
      {t < 4.5 ? (
        <>
          <Stage t={t} glow={tw(t, [0.6, 2.5], [0.2, 1], ease.soft)} />
          <Dust t={t} o={tw(t, [0, 1.4], [0, 1], ease.soft)} />
        </>
      ) : null}
      <Opening t={t} />
      <Line t={t} />
      <Finish3 t={t} />
      <Promises t={t} />
      <Film t={t} />
      <EndCard t={t} />
      <Flash t={t} at={[2.5, 4.5, 12.5, 14.5, 18.5]} />
      <Finish frame={frame} />
      {audio ? <Audio src={staticFile(audio)} /> : null}
    </AbsoluteFill>
  );
};

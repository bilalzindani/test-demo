import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import * as THREE from "three";
import { clamp01, ease, rand, tw } from "../lib/time";
import { loadFonts } from "../lib/fonts";
import { Kit3D, project } from "./signature/kit3d";
import { BEAT, CUT, FEAT, LAYERS, World, at, camLayers, layerAnchor } from "./signature/scenes3d";

/*
 * Signature Combo, mobile LCD and touch panels: the launch reel. Vertical, real 3D, cut to a licensed track (140 BPM).
 * A cracked screen bursts and the new panel spins in; hundreds of them; what is inside; the film's four promises; the
 * factory's own footage on a wall of panels; the boxes; the gold S; the name.
 *
 * Three layers a frame: the page behind (colour and giant type), the 3D canvas (transparent), and the type in front.
 */

loadFonts();

export const SIG_DURATION = 23;
const W = 1080;
const H = 1920;
const ANTON = "Anton";
const SANS = "Montserrat";
const GOLD = "linear-gradient(100deg, #8A6320 0%, #E9C46A 22%, #FFF3C4 38%, #D8A23E 56%, #F6DC92 76%, #9A6C22 100%)";
const INK = "#15110A";
const CREAM = "#F4ECDC";

const on = (t: number, a: number, b: number) => t >= a && t < b;

/* ───────────────────────────── type ───────────────────────────── */

/** Anton's letter widths, in ems, so a line can be sized to fit exactly. */
const ADV: Record<string, number> = { "A": 0.485, "B": 0.479, "C": 0.474, "D": 0.493, "E": 0.412, "F": 0.399, "G": 0.485, "H": 0.499, "I": 0.227, "J": 0.466, "K": 0.472, "L": 0.397, "M": 0.746, "N": 0.498, "O": 0.486, "P": 0.472, "Q": 0.494, "R": 0.477, "S": 0.461, "T": 0.396, "U": 0.474, "V": 0.469, "W": 0.712, "X": 0.484, "Y": 0.446, "Z": 0.410, " ": 0.234, ".": 0.229, "?": 0.492, "+": 0.355 };
const ems = (text: string) => [...text].reduce((w, c) => w + (ADV[c] ?? 0.5), 0);

/** One line of Anton, cut to fill `w`, that slams in on its beat and leaves by `b`. */
const Slam: React.FC<{ t: number; a: number; b: number; y: number; text: string; w?: number; max?: number; color?: string; gold?: boolean; from?: "scale" | "left" | "right" | "up"; still?: boolean; shadow?: boolean }> = ({
  t,
  a,
  b,
  y,
  text,
  w = 980,
  max = 520,
  color = "#FFFFFF",
  gold,
  from = "scale",
  still,
  shadow = true,
}) => {
  if (!on(t, a, b)) return null;
  const size = Math.min(max, w / ems(text));
  const p = still ? 1 : tw(t, [a, a + 0.2], [0, 1], ease.out);
  const out = tw(t, [b - 0.1, b], [0, 1], ease.in);
  const drift = (t - a) * 0.035;
  const x = from === "left" ? -(1 - p) * 900 : from === "right" ? (1 - p) * 900 : 0;
  const dy = from === "up" ? (1 - p) * 420 : 0;
  const sc = (from === "scale" ? 1 + 0.7 * (1 - p) : 1) * (1 + drift) * (1 + 0.25 * out);
  const g = (1 - p) * 26 + (p > 0.98 ? 0 : 3);
  const ghost = g > 1 ? `drop-shadow(${g}px 0 0 rgba(255,40,90,0.7)) drop-shadow(${-g}px 0 0 rgba(40,200,255,0.7))` : "";
  return (
    <div style={{ position: "absolute", left: 0, top: y - size * 0.6, width: W, textAlign: "center", fontFamily: ANTON, fontSize: size, lineHeight: 1.2, whiteSpace: "nowrap", opacity: Math.min(1, p * 3) * (1 - out), transform: `translate(${x}px, ${dy}px) scale(${sc})`, filter: `${ghost}${shadow ? " drop-shadow(0 10px 34px rgba(0,0,0,0.45))" : ""}` || undefined }}>
      <span style={gold ? { backgroundImage: GOLD, backgroundSize: "200% 100%", backgroundPosition: `${(t * 90) % 200}% 0`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } : { color }}>{text}</span>
    </div>
  );
};

const Caps: React.FC<{ y: number; o: number; size?: number; track?: number; color?: string; weight?: number; children: string }> = ({ y, o, size = 40, track = 0.3, color = "#F1DDA6", weight = 600, children }) =>
  o > 0.002 ? <div style={{ position: "absolute", left: 0, width: W, top: y, textAlign: "center", fontFamily: SANS, fontWeight: weight, fontSize: size, letterSpacing: `${track + 0.25 * (1 - o)}em`, paddingLeft: `${track}em`, boxSizing: "border-box", color, opacity: o, whiteSpace: "nowrap", textTransform: "uppercase" }}>{children}</div> : null;

/* ───────────────────────────── the page behind ───────────────────────────── */

const Fill: React.FC<{ css: string; children?: React.ReactNode }> = ({ css, children }) => <AbsoluteFill style={{ background: css, overflow: "hidden" }}>{children}</AbsoluteFill>;

/** Rows of the name running both ways. */
const Marquee: React.FC<{ t: number; color: string; o: number }> = ({ t, color, o }) => (
  <AbsoluteFill style={{ transform: "rotate(-8deg) scale(1.25)", opacity: o }}>
    {Array.from({ length: 8 }, (_, i) => (
      <div key={i} style={{ position: "absolute", top: -60 + i * 262, left: (i % 2 ? -900 : -300) + (i % 2 ? 1 : -1) * t * 420, whiteSpace: "nowrap", fontFamily: ANTON, fontSize: 250, lineHeight: 1.05, color: i % 2 ? color : "transparent", WebkitTextStroke: i % 2 ? undefined : `4px ${color}` }}>
        SIGNATURE&nbsp;COMBO&nbsp;SIGNATURE&nbsp;COMBO
      </div>
    ))}
  </AbsoluteFill>
);

/** The gold sweeps from the corner of the box. */
const Sweeps: React.FC<{ p: number }> = ({ p }) => (
  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
    <defs>
      <linearGradient id="sg" x1="0" x2="1" y1="1" y2="0">
        <stop offset="0" stopColor="#8A6320" />
        <stop offset="0.35" stopColor="#F2D68C" />
        <stop offset="0.6" stopColor="#B8862D" />
        <stop offset="1" stopColor="#F9EBBB" />
      </linearGradient>
    </defs>
    <g transform={`translate(${(1 - p) * 420} ${(1 - p) * 420})`}>
      <path d="M 380 1920 C 760 1800, 990 1560, 1080 1230 L 1080 1920 Z" fill="#141217" />
      <path d="M 330 1920 C 740 1790, 980 1540, 1080 1180 L 1080 1262 C 990 1580, 780 1810, 410 1920 Z" fill="url(#sg)" />
    </g>
    <g transform={`translate(${-(1 - p) * 320} ${-(1 - p) * 320})`}>
      <path d="M 0 0 L 420 0 C 220 60, 70 190, 0 400 Z" fill="url(#sg)" />
      <path d="M 0 0 L 360 0 C 180 60, 55 170, 0 340 Z" fill="#141217" />
    </g>
  </svg>
);

const Backdrop: React.FC<{ t: number }> = ({ t }) => {
  if (t < CUT.drop) {
    const g = tw(t, [at(1) - 0.1, CUT.drop], [0, 1], ease.inOut);
    return (
      <Fill css="#050406">
        <AbsoluteFill style={{ opacity: g, background: "radial-gradient(ellipse 85% 70% at 55% 42%, #FFF6D8 0%, #FFD76E 18%, #F0A423 42%, #8A4E08 72%, #1A0D02 100%)" }} />
      </Fill>
    );
  }
  if (t < CUT.swarm) {
    const u = t - CUT.drop;
    return (
      <Fill css="radial-gradient(ellipse 90% 70% at 50% 45%, #FFD676 0%, #EFA927 38%, #B26A0C 78%, #7A4406 100%)">
        <Marquee t={u} color="rgba(70,34,0,0.42)" o={tw(u, [0.05, 0.3])} />
      </Fill>
    );
  }
  if (t < CUT.layers) return <Fill css="radial-gradient(ellipse 60% 40% at 50% 50%, #6A3F08 0%, #241303 55%, #060403 100%)" />;
  if (t < CUT.feat)
    return (
      <Fill css="radial-gradient(ellipse 90% 70% at 45% 42%, #FFFDF7 0%, #F3EADA 55%, #DCCDB2 100%)">
        <Sweeps p={tw(t, [CUT.layers, CUT.layers + 0.6])} />
      </Fill>
    );
  if (t < CUT.wall)
    return (
      <Fill
        css={
          [
            "radial-gradient(ellipse 80% 45% at 50% 55%, #8E2A04 0%, #3A0D02 45%, #0A0302 100%)",
            "radial-gradient(ellipse 90% 65% at 50% 45%, #FFDC82 0%, #F0AC2C 45%, #A9630A 100%)",
            "radial-gradient(ellipse 100% 70% at 30% 30%, #17C6E0 0%, #3B3BE0 45%, #5A0FA8 75%, #1B0440 100%)",
            "radial-gradient(ellipse 95% 70% at 55% 35%, #7DF5E4 0%, #12B5A6 42%, #046A6B 75%, #02272E 100%)",
          ][FEAT.filter((f) => t >= f).length - 1]
        }
      />
    );
  if (t < CUT.boxes) return <Fill css="radial-gradient(ellipse 70% 50% at 50% 50%, #3B2408 0%, #100A04 60%, #050303 100%)" />;
  if (t < CUT.hush) return <Fill css="radial-gradient(ellipse 80% 60% at 50% 45%, #C27F1C 0%, #7C4A0A 45%, #2A1703 100%)" />;
  if (t < CUT.logo) return <Fill css="#050406" />;
  const u = t - CUT.logo;
  const k = 0.55 + 0.45 * Math.exp(-u * 1.6);
  return (
    <Fill css={`radial-gradient(ellipse 85% 48% at 50% 34%, rgba(214,146,38,${0.75 * k}) 0%, rgba(110,64,10,${0.7 * k}) 38%, rgba(10,6,3,0) 78%), #070504`}>
      <div style={{ position: "absolute", left: W / 2 - 1500, top: 650 - 1500, width: 3000, height: 3000, borderRadius: "50%", opacity: 0.5 * k + 0.12, background: `repeating-conic-gradient(from ${u * 9}deg, rgba(255,214,130,0.30) 0deg 3deg, rgba(255,214,130,0) 7deg 15deg)`, WebkitMaskImage: "radial-gradient(circle, #000 0%, transparent 55%)", maskImage: "radial-gradient(circle, #000 0%, transparent 55%)" }} />
    </Fill>
  );
};

/* ───────────────────────────── the words ───────────────────────────── */

const WORDS: { a: string; b: string; dark?: boolean }[] = [
  { a: "SCRATCH", b: "RESISTANT" },
  { a: "ANTI", b: "FINGERPRINT", dark: true },
  { a: "SMOOTH", b: "TOUCH" },
  { a: "BUBBLE", b: "FREE" },
];

const Behind: React.FC<{ t: number }> = ({ t }) => (
  <>
    {WORDS.map((w, i) => (
      <Slam key={i} t={t} a={FEAT[i]} b={FEAT[i] + 2 * BEAT} y={300} text={w.a} w={980} max={430} color={w.dark ? INK : "#FFFFFF"} from={i % 2 ? "right" : "left"} shadow={false} />
    ))}
    <Slam t={t} a={at(5, 3)} b={CUT.feat} y={300} text="ONE" w={980} max={430} color={INK} shadow={false} />
  </>
);

const Labels: React.FC<{ t: number }> = ({ t }) => (
  <>
    {LAYERS.map((l, i) => {
      const o = tw(t, [l.at + 0.05, l.at + 0.3]) * (1 - tw(t, [at(5, 2) + 0.12, at(5, 3) - 0.1]));
      if (o < 0.01) return null;
      const [x, y] = project(camLayers(t), layerAnchor(t, i));
      const edge = l.side > 0 ? W - 70 : 70;
      const ly = y - 46;
      return (
        <React.Fragment key={i}>
          <svg width={W} height={H} style={{ position: "absolute", inset: 0, opacity: o }}>
            <circle cx={x} cy={y} r={9} fill="#C8952F" stroke="#FFF" strokeWidth={3} />
            <polyline points={`${x},${y} ${x + l.side * 46},${ly} ${x + (edge - x) * o},${ly}`} fill="none" stroke={INK} strokeWidth={3} />
          </svg>
          <div style={{ position: "absolute", top: ly - 38, [l.side > 0 ? "right" : "left"]: 48, padding: "13px 26px 14px", borderRadius: 40, background: INK, fontFamily: SANS, fontWeight: 700, fontSize: 36, color: "#FFE3A0", opacity: o, transform: `translateX(${l.side * (1 - o) * 80}px)`, whiteSpace: "nowrap", boxShadow: "0 10px 30px rgba(40,25,0,0.35)" }}>{l.name}</div>
        </React.Fragment>
      );
    })}
  </>
);

const Front: React.FC<{ t: number }> = ({ t }) => {
  const L = CUT.logo;
  return (
    <>
      <Slam t={t} a={0} b={at(1) - 0.02} y={360} text="CRACKED" still max={420} />
      <Slam t={t} a={BEAT} b={at(1) - 0.02} y={1500} text="SCREEN?" max={420} from="up" />
      <Slam t={t} a={at(1)} b={CUT.drop} y={360} text="MAKE IT" max={420} from="left" />
      <Slam t={t} a={at(1, 2)} b={CUT.drop} y={1500} text="NEW." max={520} from="right" />

      <Slam t={t} a={at(3, 2)} b={CUT.layers - 0.02} y={800} text="MOBILE LCD" w={1000} max={420} />
      <Slam t={t} a={at(3, 3)} b={CUT.layers - 0.02} y={1080} text="+ TOUCH PANELS" w={1000} max={420} gold />

      <Slam t={t} a={CUT.layers + 0.04} b={at(5, 3) - 0.02} y={300} text="LCD + TOUCH" w={900} max={280} color={INK} from="up" shadow={false} />
      <Slam t={t} a={at(5, 3) + BEAT / 2} b={CUT.feat} y={1500} text="COMBO" w={960} max={420} gold />
      <Labels t={t} />

      {WORDS.map((w, i) => (
        <Slam key={i} t={t} a={FEAT[i] + BEAT * 0.5} b={FEAT[i] + 2 * BEAT} y={1500} text={w.b} w={960} max={420} from={i % 2 ? "left" : "right"} />
      ))}

      {["TESTED.", "SEALED.", "PACKED.", "READY."].map((w, i) => (
        <Slam key={w} t={t} a={at(8, i)} b={at(8, i + 1)} y={1480} text={w} w={900} max={400} gold={i === 3} />
      ))}

      <Caps y={1560} size={50} track={0.34} o={tw(t, [CUT.hush + 0.1, CUT.hush + 0.6]) * (1 - tw(t, [at(10, 2) - 0.12, at(10, 2)]))}>
        Your trust
      </Caps>
      <Caps y={1560} size={50} track={0.34} o={tw(t, [at(10, 2), at(10, 2) + 0.4]) * (1 - tw(t, [L - 0.15, L - 0.03]))}>
        Our priority
      </Caps>

      <Caps y={858} size={39} track={0.13} weight={700} color="#FFF3D2" o={tw(t, [at(11, 2), at(11, 2) + 0.4])}>
        Mobile LCD &amp; touch panels
      </Caps>
      <Slam t={t} a={at(12)} b={99} y={1610} text="YOUR BEST CHOICE" w={900} max={200} gold />
    </>
  );
};

/** Gold dust thrown out on the last hit. */
const Dust: React.FC<{ t: number }> = ({ t }) => {
  const u = t - CUT.logo;
  if (u < 0) return null;
  return (
    <>
      {Array.from({ length: 90 }, (_, i) => {
        const a = rand(i * 2.3) * Math.PI * 2;
        const d = 0.25 + rand(i * 1.7);
        const k = ease.out(clamp01(u / 2.4));
        const s = 3 + 9 * rand(i * 4.1) ** 2;
        const o = (1 - 0.75 * clamp01(u / 3.2)) * (0.45 + 0.55 * Math.sin(u * (3 + 5 * rand(i)) + i));
        return <div key={i} style={{ position: "absolute", left: 540 + Math.cos(a) * d * 720 * k - s / 2, top: 640 + Math.sin(a) * d * 980 * k + 50 * u * u * rand(i * 9.1) - s / 2, width: s, height: s, borderRadius: "50%", background: "radial-gradient(circle, #FFFBE6 0%, #F2C65E 50%, rgba(242,198,94,0) 75%)", opacity: Math.max(0, o) }} />;
      })}
    </>
  );
};

/** A white frame or two on the big cuts. */
const Flash: React.FC<{ t: number }> = ({ t }) => {
  const o = [
    [CUT.drop, 0.55],
    [CUT.layers, 0.5],
    [FEAT[0], 0.35],
    [FEAT[1], 0.35],
    [FEAT[2], 0.35],
    [FEAT[3], 0.35],
    [CUT.wall, 0.5],
    [CUT.logo, 0.8],
  ].reduce((m, [h, k]) => (t >= h && t < h + 0.3 ? Math.max(m, k * Math.exp(-(t - h) * 16)) : m), 0);
  return o > 0.01 ? <AbsoluteFill style={{ background: "#FFF9E8", opacity: o }} /> : null;
};

/** `dpr` is the 3D canvas's resolution: 0.5 draws a quarter of the pixels, for quick drafts. */
export type SignatureProps = { audio: string | null; dpr?: number; fps?: number };

export const SignatureReel: React.FC<SignatureProps> = ({ audio, dpr = 1 }) => {
  const t = useCurrentFrame() / useVideoConfig().fps; // any frame rate: the final is drawn at 60 and blended to 30
  const end = tw(t, [SIG_DURATION - 0.35, SIG_DURATION - 0.05], [0, 1], ease.inOut);
  return (
    <AbsoluteFill style={{ background: "#050406", color: CREAM }}>
      <Backdrop t={t} />
      <Behind t={t} />
      <AbsoluteFill>
        <ThreeCanvas width={W} height={H} dpr={dpr} gl={{ alpha: true, antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }} camera={{ fov: 32, position: [0, 0, 5] }}>
          <Kit3D>
            <World t={t} />
          </Kit3D>
        </ThreeCanvas>
      </AbsoluteFill>
      <Dust t={t} />
      <Front t={t} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 75% at 50% 48%, rgba(0,0,0,0) 60%, rgba(0,0,0,0.38) 100%)" }} />
      <Flash t={t} />
      {end > 0 ? <AbsoluteFill style={{ background: "#050406", opacity: end }} /> : null}
      {audio ? <Audio src={staticFile(audio)} /> : null}
    </AbsoluteFill>
  );
};

import React from "react";
import { AbsoluteFill, Audio, Easing, staticFile, useCurrentFrame } from "remotion";
import { FPS, ease, rand, tw } from "./lib/time";
import { loadFonts } from "./lib/fonts";
import { PaletteContext, FONT, floorVars, rootVars } from "./lib/brand";
import { AURORA, LookContext, isField } from "./lib/look";
import type { Beat, Look, Punch, Timeline } from "./lib/timeline";
import { Finish, Ground } from "./components/Atmos";
import { SCENES } from "./scenes";

loadFonts();

/*
 * The whole film, driven by one timeline (tools/plan.py writes it from a spec and its voice take) and drawn in
 * the timeline's look (tools/looks.json). Layers, back to front: each scene in its own window over its own ground,
 * arriving by the look's cut (a hard cut, an expand out of a card, a knife wipe, a stamp, a glitch, a push, a
 * page slide, a staircase of pixel tiles or a halftone of growing dots) · the camera punch-ins · grain, scanlines and
 * vignette · the mix.
 */

const XF = 0.35; // soft crossfade length
const OWN_CAMERA = new Set(["reveal", "triple", "cta"]);
/** How long each kind of cut takes, and which ones keep the outgoing scene underneath while they run. */
const CUT_D: Record<Look["cut"], number> = { blur: 0, expand: 0.22, wipe: 0.24, stamp: 0.18, glitch: 0.1, push: 0.3, slide: 0.32, pixel: 0.3, dots: 0.36 };
const UNDER = new Set<Look["cut"]>(["expand", "wipe", "push", "slide", "pixel", "dots"]);
/** Cuts that reveal the next scene through a grid of cells, led by a band of cells in the signal colour. */
const TILED = new Set<Look["cut"]>(["pixel", "dots"]);
const precise = Easing.bezier(0.7, 0, 0.2, 1);

type Win = { b: Beat; follow: Beat[]; from: number; to: number; softIn: boolean; softOut: boolean };

export const windows = (tl: Timeline): Win[] => {
  const ws: Win[] = [];
  for (const b of tl.beats) {
    if (b.scene === "same" && ws.length) ws[ws.length - 1].follow.push(b);
    else ws.push({ b, follow: [], from: b.in, to: b.out, softIn: b.cut === "soft", softOut: false });
  }
  ws.forEach((w, i) => {
    const n = ws[i + 1];
    w.to = n ? n.b.in : tl.duration;
    w.softOut = !!n && n.b.cut === "soft";
  });
  return ws;
};

const camera = (punches: Punch[], t: number): React.CSSProperties | undefined => {
  const p = punches.find((q) => t >= q.at && t < q.until);
  if (!p) return undefined;
  // one-frame reframe on the hit, then a slow push while it holds; scale ≥ 1 about a point in frame keeps it covered
  return { transform: `scale(${p.s * (1 + 0.012 * (t - p.at))})`, transformOrigin: `${p.x}px ${p.y}px` };
};

/** The incoming scene during the look's cut (p: 0 → 1 over CUT_D). */
const cutIn = (cut: Look["cut"], p: number): { transform?: string; clipPath?: string; filter?: string } => {
  if (p >= 1) return {};
  switch (cut) {
    case "expand": {
      const e = ease.out(p);
      return { clipPath: `inset(${(1 - e) * 30}% ${(1 - e) * 36}% round ${(1 - e) * 56}px)` };
    }
    case "wipe":
      return { clipPath: `inset(0 ${(1 - precise(p)) * 100}% 0 0)` };
    case "stamp": {
      const e = ease.out(p);
      return { transform: `scale(${1 + 0.11 * (1 - e)}) rotate(${-1.4 * (1 - e)}deg)`, filter: `brightness(${1 + 0.25 * (1 - e)})` };
    }
    case "push":
      return { transform: `translateY(${(1 - ease.inOut(p)) * 1080}px)` };
    case "slide":
      return { transform: `translateX(${(1 - ease.out(p)) * 1920}px)` };
    case "pixel":
    case "dots":
      return { clipPath: `path('${cells(cut, p, 0)}')` };
    default:
      return {};
  }
};

/*
 * The tiled cuts. A grid of cells, each with its own threshold: a diagonal staircase from the lower left with a
 * little jitter, so the edge reads as steps rather than a line. pixel: a square cell switches on whole when p passes
 * its threshold. dots: a disc grows from the cell's centre until neighbours merge (a halftone that fills in). The
 * band just ahead of the edge is drawn first in the signal colour (TileFront), so the cut has a leading edge.
 * Learned from the tile and dot-matrix transitions in motion-remix (MaksZeD, MIT); the code is ours.
 */
const CELL = { pixel: 60, dots: 54 } as const;
const cellGrid = (cut: "pixel" | "dots") => {
  const c = CELL[cut];
  const cols = Math.ceil(1920 / c);
  const rows = Math.ceil(1080 / c);
  const out: { x: number; y: number; th: number }[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const diag = (i / (cols - 1)) * 0.62 + ((rows - 1 - j) / (rows - 1)) * 0.38;
      out.push({ x: i * c, y: j * c, th: diag * 0.78 + rand(i * 131 + j * 17 + (cut === "dots" ? 7 : 0)) * 0.12 });
    }
  return out;
};
const GRIDS = { pixel: cellGrid("pixel"), dots: cellGrid("dots") };
/** The union of the cells shown at progress p (shifted ahead by `lead`), as an SVG path in frame pixels. */
const cells = (cut: Look["cut"], p: number, lead: number): string => {
  if (cut !== "pixel" && cut !== "dots") return "";
  const c = CELL[cut];
  // thresholds are spread over [0, 1 - span], so every cell is fully on at p = 1 and the clip can drop without a jump
  const span = cut === "pixel" ? 0.1 : 0.24;
  const parts: string[] = [];
  for (const g of GRIDS[cut]) {
    const th = (g.th / 0.9) * (1 - span);
    if (cut === "pixel") {
      if (p + lead >= th + span) parts.push(`M${g.x} ${g.y}h${c}v${c}h${-c}Z`);
    } else {
      const k = Math.min(1, Math.max(0, (p + lead - th) / span));
      if (k <= 0) continue;
      const r = (k * c * 0.74).toFixed(1);
      const cx = g.x + c / 2;
      const cy = g.y + c / 2;
      parts.push(`M${(cx - Number(r)).toFixed(1)} ${cy}a${r} ${r} 0 1 0 ${2 * Number(r)} 0a${r} ${r} 0 1 0 ${-2 * Number(r)} 0Z`);
    }
  }
  return parts.length ? parts.join("") : "M0 0Z";
};

/** The leading band of a tiled cut, in the incoming floor's signal colour (`vars`), under the incoming scene. */
const TileFront: React.FC<{ cut: Look["cut"]; p: number; vars: React.CSSProperties }> = ({ cut, p, vars }) => (
  <AbsoluteFill style={{ ...vars, background: "var(--accent-solid)", clipPath: `path('${cells(cut, p, cut === "dots" ? 0.14 : 0.07)}')`, pointerEvents: "none" }} />
);

/** The outgoing scene, still underneath, while the next one cuts in. */
const cutOut = (cut: Look["cut"], p: number): { transform?: string; filter?: string } => {
  if (p <= 0) return {};
  switch (cut) {
    case "expand":
      return { transform: `scale(${1 - 0.05 * ease.out(p)})`, filter: `brightness(${1 - 0.55 * p})` };
    case "push":
      return { transform: `translateY(${-ease.inOut(p) * 1080}px)` };
    case "slide":
      return { transform: `translateX(${-ease.out(p) * 520}px)`, filter: `brightness(${1 - 0.4 * p})` };
    default:
      return {};
  }
};

export const Launch: React.FC<Timeline> = (tl) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const look = tl.look ?? AURORA;
  const ws = React.useMemo(() => windows(tl), [tl]);
  const cur = [...ws].reverse().find((w) => t >= w.from) ?? ws[0];
  const floor = cur?.b.floor ?? "dark";
  const D = CUT_D[look.cut] ?? 0;
  const ctx = React.useMemo(() => ({ look, initial: (tl.product || "A").trim().charAt(0).toUpperCase() }), [look, tl.product]);
  const vig = floor === "light" || isField(floor) ? 0.12 : floor === "own" ? 0.3 : 0.5;
  return (
    <LookContext.Provider value={ctx}>
      <PaletteContext.Provider value={tl.palette}>
        <AbsoluteFill style={{ background: tl.palette.ink, fontFamily: FONT.sans, ...rootVars(look), ...floorVars("dark", tl.palette, look) }}>
          <AbsoluteFill style={camera(tl.punches, t)}>
            {ws.map((w, i) => {
              const next = ws[i + 1];
              const hardIn = i > 0 && !w.softIn && D > 0;
              const nextHard = !!next && !next.softIn && D > 0;
              const under = nextHard && UNDER.has(look.cut) ? D : 0;
              const end = w.to + (w.softOut ? XF : 0) + under;
              if (t < w.from || t >= end) return null;
              const Scene = SCENES[w.b.scene];
              if (!Scene) return null;
              const inP = w.softIn ? tw(t, [w.from, w.from + XF], [0, 1], ease.out) : 1;
              const outP = w.softOut ? tw(t, [w.to, w.to + XF], [0, 1], ease.in) : 0;
              const o = inP * (1 - outP);
              const blur = (1 - inP) * 14 + outP * 10;
              const cin = hardIn ? cutIn(look.cut, Math.min(1, (t - w.from) / D)) : {};
              const cout = under ? cutOut(look.cut, Math.max(0, (t - w.to) / D)) : {};
              // a slow push through every hold, so no frame is ever still (scenes with their own camera opt out)
              const push = OWN_CAMERA.has(w.b.scene) ? 1 : 1 + look.push * Math.min(1, Math.max(0, (t - w.from) / Math.max(1, w.to - w.from)));
              const filters = [blur > 0.05 ? `blur(${blur}px)` : "", cin.filter ?? "", cout.filter ?? ""].filter(Boolean).join(" ");
              const glitching = hardIn && look.cut === "glitch" && t < w.from + D;
              const front = hardIn && TILED.has(look.cut) && t < w.from + D;
              const body = (
                <>
                  {w.b.floor !== "own" ? <Ground t={t} floor={w.b.floor} since={t - w.from} index={i} label={tl.product} /> : null}
                  <Scene b={w.b} t={t} tl={tl} follow={w.follow} />
                </>
              );
              return (
                <React.Fragment key={i}>
                {front ? <TileFront cut={look.cut} p={Math.min(1, (t - w.from) / D)} vars={floorVars(w.b.floor === "own" ? "dark" : w.b.floor, tl.palette, look)} /> : null}
                <AbsoluteFill
                  style={{
                    ...floorVars(w.b.floor === "own" ? "dark" : w.b.floor, tl.palette, look),
                    opacity: o,
                    filter: filters || undefined,
                    clipPath: cin.clipPath,
                    transform: `${cin.transform ?? ""} ${cout.transform ?? ""} scale(${push * (1 + 0.03 * outP)})`,
                    overflow: "hidden",
                  }}
                >
                  {body}
                  {glitching ? <Glitch t={t} seed={i} /> : null}
                  {hardIn && look.cut === "wipe" && t < w.from + D ? <WipeEdge p={precise(Math.min(1, (t - w.from) / D))} color={tl.palette.a1} /> : null}
                </AbsoluteFill>
                </React.Fragment>
              );
            })}
          </AbsoluteFill>
          <Finish frame={frame} vignette={vig} />
          {tl.audio ? <Audio src={staticFile(tl.audio)} /> : null}
        </AbsoluteFill>
      </PaletteContext.Provider>
    </LookContext.Provider>
  );
};

/** The knife edge of a wipe: a bar of the signal colour riding the edge. */
const WipeEdge: React.FC<{ p: number; color: string }> = ({ p, color }) => (
  <div style={{ position: "absolute", top: 0, bottom: 0, left: p * 1920 - 30, width: 30, background: color }} />
);

/** Three frames of tearing on a cut: displaced bands and a colour split. */
const Glitch: React.FC<{ t: number; seed: number }> = ({ t, seed }) => {
  const f = Math.floor(t * FPS);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {Array.from({ length: 7 }, (_, k) => {
        const r = rand(seed * 97 + f * 13 + k);
        const y = Math.floor(rand(seed * 31 + f * 7 + k * 3) * 1080);
        const h = 8 + Math.floor(r * 70);
        return (
          <div
            key={k}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: y,
              height: h,
              background: k % 3 === 0 ? "var(--accent-solid)" : k % 3 === 1 ? "rgba(255,255,255,0.65)" : "rgba(0,0,0,0.8)",
              mixBlendMode: k % 3 === 2 ? "normal" : "screen",
              opacity: 0.55,
              transform: `translateX(${(r - 0.5) * 220}px)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from "remotion";
import { FPS, ease, tw } from "./lib/time";
import { loadFonts } from "./lib/fonts";
import { PaletteContext, darkVars, lightVars, FONT } from "./lib/brand";
import type { Beat, Floor, Punch, Timeline } from "./lib/timeline";
import { Finish, Ground } from "./components/Atmos";
import { SCENES } from "./scenes";

loadFonts();

/*
 * The whole film, driven by one timeline (tools/plan.py writes it from a spec and its voice take).
 * Layers, back to front: the floor (dark aurora, light pastel or black) · the scenes, each in its own
 * window with a soft (blur crossfade) or hard arrival · the camera punch-ins · grain and vignette · the mix.
 */

const XF = 0.35; // soft crossfade length
const OWN_CAMERA = new Set(["reveal", "triple", "cta"]);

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

const floorVars = (floor: Floor, tl: Timeline) => (floor === "light" ? lightVars(tl.palette) : darkVars(tl.palette));

export const Launch: React.FC<Timeline> = (tl) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const ws = React.useMemo(() => windows(tl), [tl]);
  const cur = [...ws].reverse().find((w) => t >= w.from) ?? ws[0];
  const floor = cur?.b.floor ?? "dark";
  return (
    <PaletteContext.Provider value={tl.palette}>
      <AbsoluteFill style={{ background: tl.palette.ink, fontFamily: FONT.sans, ...darkVars(tl.palette) }}>
        <AbsoluteFill style={camera(tl.punches, t)}>
          {floor !== "own" ? <Ground t={t} floor={floor} /> : null}
          {ws.map((w, i) => {
            const end = w.to + (w.softOut ? XF : 0);
            if (t < w.from || t >= end) return null;
            const Scene = SCENES[w.b.scene];
            if (!Scene) return null;
            const inP = w.softIn ? tw(t, [w.from, w.from + XF], [0, 1], ease.out) : 1;
            const outP = w.softOut ? tw(t, [w.to, w.to + XF], [0, 1], ease.in) : 0;
            const o = inP * (1 - outP);
            const blur = (1 - inP) * 14 + outP * 10;
            // a slow push through every hold, so no frame is ever still (scenes with their own camera opt out)
            const push = OWN_CAMERA.has(w.b.scene) ? 1 : 1 + 0.035 * Math.min(1, Math.max(0, (t - w.from) / Math.max(1, w.to - w.from)));
            return (
              <AbsoluteFill
                key={i}
                style={{
                  ...floorVars(w.b.floor, tl),
                  opacity: o,
                  filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
                  transform: `scale(${push * (1 + 0.03 * outP)})`,
                }}
              >
                <Scene b={w.b} t={t} tl={tl} follow={w.follow} />
              </AbsoluteFill>
            );
          })}
        </AbsoluteFill>
        <Finish frame={frame} vignette={floor === "light" ? 0.12 : floor === "own" ? 0.3 : 0.5} />
        {tl.audio ? <Audio src={staticFile(tl.audio)} /> : null}
      </AbsoluteFill>
    </PaletteContext.Provider>
  );
};

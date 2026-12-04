import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from "remotion";
import { FPS, tw } from "./lib/time";
import { loadFonts } from "./lib/fonts";
import { C, Cut, TYPE } from "./theme";
import { Finish, WarmAurora } from "./components/Atmos";
import { Effortless, HiPenny, Problem } from "./scenes/Intro";
import { Connect, Rest, Show, Snap } from "./scenes/Workflow";
import { Categorized, Matched, Reconciled } from "./scenes/Automation";
import { Ask, Dashboard, Picture } from "./scenes/Insights";
import { Cta, Evenings, StopStart } from "./scenes/Outro";

loadFonts();

type SceneDef = { from: number; to: number; C: React.FC<{ t: number }> };

// Overlapping windows: each scene handles its own enter/exit inside its window.
const SCENES: SceneDef[] = [
  { from: 0, to: 2.48, C: Problem },
  { from: 2.1, to: 4.62, C: Effortless },
  { from: 4.4, to: 7.65 , C: HiPenny },
  { from: 7.35, to: 9.6, C: Show },
  { from: 9.05, to: 11.3, C: Connect },
  { from: 10.95, to: 12.7, C: Snap },
  { from: 12.35, to: 14.6, C: Rest },
  { from: 14.2, to: 16.95, C: Categorized },
  { from: 16.6, to: 19.05, C: Matched },
  { from: 18.7, to: 22.65, C: Reconciled },
  { from: 22.25, to: 24.8, C: Picture },
  { from: 24.3, to: 29.65, C: Dashboard },
  { from: 29.15, to: 34.15, C: Ask },
  { from: 33.7, to: 38.9, C: StopStart },
  { from: 38.45, to: 40.9, C: Evenings },
  { from: 40.3, to: 45.0, C: Cta },
];

export const Penny: React.FC<{ cut?: Cut }> = ({ cut = "v1" }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  // Persistent warm aurora behind the product walkthrough (S4 → S10).
  const wf = tw(t, [7.3, 7.7]) * (1 - tw(t, [22.2, 22.7]));
  return (
    <AbsoluteFill style={{ background: C.ink, ...TYPE[cut] }}>
      {wf > 0 ? (
        <AbsoluteFill style={{ opacity: wf }}>
          <WarmAurora t={t} rise={0.82 + Math.sin(t * 0.4) * 0.04} intensity={0.95} />
        </AbsoluteFill>
      ) : null}
      {SCENES.map(({ from, to, C: Scene }, i) =>
        t >= from && t < to ? (
          <AbsoluteFill key={i}>
            <Scene t={t} />
          </AbsoluteFill>
        ) : null,
      )}
      <Finish frame={frame} vignette={0.5 - 0.38 * tw(t, [4.35, 4.6]) * (1 - tw(t, [7.35, 7.6]))} />
      {/* v1: synthesized SFX · v2: CC0 library SFX (assets/sfx) */}
      <Audio src={staticFile(cut === "v2" ? "audio/mix_v2.wav" : "audio/mix.wav")} />
    </AbsoluteFill>
  );
};

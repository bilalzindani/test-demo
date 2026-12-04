import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from "remotion";
import { FPS, tw } from "./lib/time";
import { loadFonts } from "./lib/fonts";
import { CutContext } from "./lib/cut";
import { C, LIGHT_FLOOR, TYPE } from "./theme";
import { Finish, WarmAurora } from "./components/Atmos";
import { Effortless, HiPenny, Problem } from "./scenes/Intro";
import { Connect, Rest, Show, Snap } from "./scenes/Workflow";
import { Categorized, Matched, Reconciled } from "./scenes/Automation";
import { Ask, Dashboard, Picture } from "./scenes/Insights";
import { Cta, Evenings, StopStart } from "./scenes/Outro";
import { Floor, Triple, UntilNow } from "./scenes/V3";
import v3 from "./data/v3.json";

loadFonts();

/*
 * Penny v3 (49 s). It plays the v2 scenes on a remapped clock, with two inserted bars:
 *   "Until now." after the problem, and "Snap. Match. Close." before "Get your evenings back."
 * Other changes from v2: a light pastel floor (ink words, dark UI cards) through the walkthrough
 * and the insights, a hard cut at each change of floor on the beat, beat-synced punch-ins,
 * and the month-end close number in the dashboard.
 */

const [A, B] = v3.inserts; // v2 seconds
const A0 = A.at; // insert A in v3 seconds: [A0, A1)
const A1 = A.at + A.len;
const B0 = B.at + A.len; // insert B in v3 seconds: [B0, B1)
const B1 = B0 + B.len;
export const V3_DURATION = v3.duration;

/** v3 seconds → v2 seconds (null inside an inserted bar). */
const toV2 = (t: number): number | null => (t < A0 ? t : t < A1 ? null : t < B0 ? t - A.len : t < B1 ? null : t - A.len - B.len);

type SceneDef = { from: number; to: number; C: React.FC<{ t: number }>; light?: boolean };

// v2-time windows as in Penny.tsx, trimmed so each change of floor is a hard cut:
// problem | insert A | effortless … matched (light from 7.2) | reconciled, picture (dark) |
// dashboard, ask (light) | stop/start | insert B | evenings, CTA
const SCENES: SceneDef[] = [
  { from: 0, to: A.at, C: Problem },
  { from: A.at, to: 4.62, C: Effortless },
  { from: 4.4, to: 7.65, C: HiPenny, light: true },
  { from: 7.35, to: 9.6, C: Show, light: true },
  { from: 9.05, to: 11.3, C: Connect, light: true },
  { from: 10.95, to: 12.7, C: Snap, light: true },
  { from: 12.35, to: 14.6, C: Rest, light: true },
  { from: 14.2, to: 16.95, C: Categorized, light: true },
  { from: 16.6, to: 19.0, C: Matched, light: true },
  { from: 19.0, to: 22.65, C: Reconciled },
  { from: 22.25, to: 24.5, C: Picture },
  { from: 24.5, to: 29.65, C: Dashboard, light: true },
  { from: 29.15, to: 34.15, C: Ask, light: true },
  { from: 33.7, to: B.at, C: StopStart },
  { from: B.at, to: 40.9, C: Evenings },
  { from: 40.3, to: 45.0, C: Cta },
];

/** The light floor is up (v2 seconds). HiPenny brings its own cream before 7.2. */
const floorOn = (t2: number) => (t2 >= 7.2 && t2 < 19.0) || (t2 >= 24.5 && t2 < 33.8);

// Punch-ins (v3 seconds): a one-frame reframe on a beat, a slow push while it holds, and a hard cut back.
// Scaling about a point inside the frame by s ≥ 1 always keeps the frame covered.
type Punch = { at: number; until: number; s: number; x: number; y: number };
// Each lands on a sound (the click, the chime, the pop, the ding) and lets go on the next scene change.
const PUNCHES: Punch[] = [
  { at: 11.98, until: 13.05, s: 1.14, x: 1290, y: 600 }, // Connect: the first toggle clicks on
  { at: 22.55, until: 24.3, s: 1.1, x: 1250, y: 420 }, // Reconciled: 100%, then month-end struck
  { at: 33.85, until: 35.8, s: 1.08, x: 880, y: 440 }, // Ask: the answer pops
  { at: 39.9, until: 40.5, s: 1.08, x: 960, y: 560 }, // "…in hours."
];
const camera = (t: number): React.CSSProperties | undefined => {
  const p = PUNCHES.find((q) => t >= q.at && t < q.until);
  if (!p) return undefined;
  return { transform: `scale(${p.s * (1 + 0.012 * (t - p.at))})`, transformOrigin: `${p.x}px ${p.y}px` };
};

export const PennyV3: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const t2 = toV2(t);

  let body: React.ReactNode;
  let light = 0;
  if (t2 === null) {
    body = t < A1 ? <UntilNow t={t} from={A0} /> : <Triple t={t} from={B0} />;
  } else {
    const floor = floorOn(t2);
    // the aurora stays behind the dark "Reconciled" beat only
    const aurora = t2 >= 19.0 ? 1 - tw(t2, [22.2, 22.7]) : 0;
    light = Math.max(floor ? 1 : 0, tw(t2, [4.35, 4.6]) * (1 - tw(t2, [7.35, 7.6])));
    body = (
      <>
        {floor ? <Floor t={t} /> : null}
        {aurora > 0 ? (
          <AbsoluteFill style={{ opacity: aurora }}>
            <WarmAurora t={t2} rise={0.82 + Math.sin(t2 * 0.4) * 0.04} intensity={0.95} />
          </AbsoluteFill>
        ) : null}
        {SCENES.map(({ from, to, C: Scene, light: lit }, i) =>
          t2 >= from && t2 < to ? (
            <AbsoluteFill key={i} style={lit ? LIGHT_FLOOR : undefined}>
              <Scene t={t2} />
            </AbsoluteFill>
          ) : null,
        )}
      </>
    );
  }
  return (
    <CutContext.Provider value="v3">
      <AbsoluteFill style={{ background: C.ink, ...TYPE.v3 }}>
        <AbsoluteFill style={camera(t)}>{body}</AbsoluteFill>
        <Finish frame={frame} vignette={0.5 - 0.38 * light} />
        <Audio src={staticFile("audio/mix_v3.wav")} />
      </AbsoluteFill>
    </CutContext.Provider>
  );
};

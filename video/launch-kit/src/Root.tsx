import React from "react";
import { Composition } from "remotion";
import { Launch } from "./Launch";
import { FPS } from "./lib/time";
import type { Timeline } from "./lib/timeline";
import current from "./data/current.json";
import { SIG_DURATION, SignatureReel } from "./reels/SignatureReel";

// "Launch" renders whatever timeline it is given: by default src/data/current.json (the last project
// `kit.py` built), or any other with --props=projects/<slug>/build/timeline.json.
export const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="Launch"
    component={Launch}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={Math.round((current as unknown as Timeline).duration * FPS)}
    defaultProps={current as unknown as Timeline}
    calculateMetadata={({ props }) => ({ durationInFrames: Math.round(props.duration * FPS) })}
  />
  {/* product reels (src/reels): one composition each, vertical, with their own footage and mix */}
  <Composition
    id="SignatureReel"
    component={SignatureReel}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={SIG_DURATION * FPS}
    defaultProps={{ audio: "projects/signature-combo/music.wav" as string | null, dpr: 1, fps: FPS as number }}
    calculateMetadata={({ props }) => ({ fps: props.fps ?? FPS, durationInFrames: SIG_DURATION * (props.fps ?? FPS) })}
  />
  </>
);

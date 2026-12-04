import { Composition } from "remotion";
import { Penny } from "./Penny";
import { PennyV3, V3_DURATION } from "./PennyV3";
import { FPS, DURATION } from "./lib/time";

const common = { component: Penny, durationInFrames: Math.round(DURATION * FPS), fps: FPS, width: 1920, height: 1080 };

export const RemotionRoot = () => (
  <>
    {/* v1: Inter + Instrument Serif, synthesized SFX */}
    <Composition id="Penny" {...common} defaultProps={{ cut: "v1" as const }} />
    {/* v2: Geist + DM Serif Display italic + Geist Mono, CC0 library SFX */}
    <Composition id="PennyV2" {...common} defaultProps={{ cut: "v2" as const }} />
    {/* v3: 49 s — "Until now." and "Snap. Match. Close.", a light floor, beat-synced punch-ins */}
    <Composition id="PennyV3" component={PennyV3} durationInFrames={Math.round(V3_DURATION * FPS)} fps={FPS} width={1920} height={1080} />
  </>
);

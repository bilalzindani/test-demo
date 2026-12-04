import { Composition } from "remotion";
import { Penny } from "./Penny";
import { FPS, DURATION } from "./lib/time";

export const RemotionRoot = () => (
  <Composition
    id="Penny"
    component={Penny}
    durationInFrames={Math.round(DURATION * FPS)}
    fps={FPS}
    width={1920}
    height={1080}
  />
);

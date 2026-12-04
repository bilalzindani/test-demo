import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { FontGate } from './lib/fonts';
import { PULL_BEATS, SHOTS, ShotKey, TOTAL } from './lib/timeline';
import { SHOT_GROUND, groundAt } from './lib/ground';
import { C, GROUND } from './lib/tokens';
import { Hud } from './components/Hud';
import { BoilDefs, RisoGrain, boilId } from './components/Texture';
import { Chapter, PRE } from './components/PullDown';
import { Soundtrack } from './Soundtrack';
import { Prologue } from './shots/Prologue';
import { Title } from './shots/Title';
import { Stagger } from './shots/Stagger';
import { Anticipate } from './shots/Anticipate';
import { Overshoot } from './shots/Overshoot';
import { Weight } from './shots/Weight';
import { Mask } from './shots/Mask';
import { Timing } from './shots/Timing';
import { Hold } from './shots/Hold';
import { Rhythm } from './shots/Rhythm';
import { Outro } from './shots/Outro';

const COMPONENTS: Record<ShotKey, React.FC> = {
  prologue: Prologue,
  title: Title,
  stagger: Stagger,
  anticipate: Anticipate,
  overshoot: Overshoot,
  weight: Weight,
  mask: Mask,
  timing: Timing,
  hold: Hold,
  rhythm: Rhythm,
  outro: Outro,
};

const PULLS = new Set(PULL_BEATS);
const KEYS = Object.keys(SHOTS) as ShotKey[];

// the last 9 frames go down to the desk, so the film ends on a breath, not a cut
const EndFade: React.FC = () => {
  const f = useCurrentFrame();
  const o = Math.min(1, Math.max(0, (f - (TOTAL - 10)) / 9));
  return o > 0 ? <AbsoluteFill style={{ background: C.blueDeep, opacity: o }} /> : null;
};

// every line in the picture is redrawn a hair differently every two frames (the sheets boil inside Chapter)
const Boiling: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ filter: `url(#${boilId(f)})` }}>{children}</AbsoluteFill>;
};

export const Main: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
  <AbsoluteFill style={{ background: C.paper }}>
    <FontGate>
      <BoilDefs />
      <>
        {KEYS.map((k, i) => {
          const Comp = COMPONENTS[k];
          const { from, to, b0 } = SHOTS[k];
          const enter = PULLS.has(b0);
          const start = enter ? from - PRE : from;
          const g = GROUND[SHOT_GROUND[k]];
          return (
            <Sequence key={k} from={start} durationInFrames={to - start} name={k}>
              <Chapter enter={enter} dur={to - from} name={k} bg={g.bg} under={GROUND[groundAt(from - 4)].bg} ink={g.hand}
                label={`sheet ${String(from).padStart(4, '0')}  ·  sc. ${String(i).padStart(2, '0')}`} paperSeed={5 + i * 3}>
                <Comp />
              </Chapter>
            </Sequence>
          );
        })}
        <EndFade />
        <Boiling><Hud /></Boiling>
      </>
      <RisoGrain />
    </FontGate>
    <Soundtrack bgm={bgm} />
  </AbsoluteFill>
);

import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { FontGate } from './lib/fonts';
import { PULL_BEATS, SHOTS, ShotKey, TOTAL } from './lib/timeline';
import { groundAt } from './lib/ground';
import { Hud } from './components/Hud';
import { Grain, Vignette } from './components/Texture';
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

const COMPONENTS: Partial<Record<ShotKey, React.FC>> = {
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

// the last 9 frames go to ink under the grain, so the film ends on a breath, not a cut
const EndFade: React.FC = () => {
  const f = useCurrentFrame();
  const o = Math.min(1, Math.max(0, (f - (TOTAL - 10)) / 9));
  return o > 0 ? <AbsoluteFill style={{ background: '#0d0d0c', opacity: o }} /> : null;
};

const Finish: React.FC = () => {
  const f = useCurrentFrame();
  const gr = groundAt(f);
  return (
    <>
      <Vignette strength={gr === 'ink' ? 0.5 : 0.16} color={gr === 'ink' ? '0,0,0' : '40,20,10'} inner={0.45} />
      <Grain opacity={gr === 'ink' ? 0.1 : 0.07} blend={gr === 'ink' ? 'soft-light' : 'multiply'} />
    </>
  );
};

export const Main: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => (
  <AbsoluteFill style={{ background: '#0d0d0c' }}>
    <FontGate>
      {(Object.keys(SHOTS) as ShotKey[]).map((k) => {
        const C = COMPONENTS[k];
        if (!C) return null;
        const { from, to, b0, b1 } = SHOTS[k];
        const enter = PULLS.has(b0);
        const exit = PULLS.has(b1);
        const start = enter ? from - PRE : from;
        return (
          <Sequence key={k} from={start} durationInFrames={to - start} name={k}>
            <Chapter enter={enter} exit={exit} dur={to - from} name={k}>
              <C />
            </Chapter>
          </Sequence>
        );
      })}
      <EndFade />
      <Finish />
      <Hud />
    </FontGate>
    <Soundtrack bgm={bgm} />
  </AbsoluteFill>
);

// 02 ANTICIPATE — the word and its dot wind back across the riser bar: lean back (skew), compress on the
// width axis (wdth 100→66), tighten, stretch tall, then tremble. On the drop the dot fires first and the word
// follows a frame later (follow-through), both leaving frame right at full stretch (wdth 125).
// Grammar: video-shotcraft EASE.anticip intent + slam-entrance timing; lemo: anticipation → action → follow-through.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, alpha } from '../lib/tokens';
import { EASE, clamp01, hash, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Caption, Dot } from '../components/Caption';

const L = lf(40);
const WORD = 'ANTICIPATE';
const SIZE = 224;
const LEFT = 150;
const TOP = 380;
const BASE = 0.79 * SIZE;
const R = 18;
const REL = L(48) - 4; // release starts 4 frames before the drop downbeat

export const Anticipate: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.ink;
  const appear = 1; // the frame arrives through the gate already composed
  const w = Math.pow(ramp(f, L(41), REL - L(41), EASE.linear), 1.7); // tension builds, faster at the end
  const rel = clamp01((f - REL) / 4); // 0..1 over the 4 release frames
  const relW = EASE.exit(clamp01((f - REL - 1) / 3)); // word lags the dot by one frame
  const relD = clamp01((f - REL) / 3); // the dot leaves at full speed: a release, not an ease

  const wdth = rel > 0 ? mix(66, 125, relW) : mix(100, 66, w);
  const track = rel > 0 ? mix(-0.05, 0.02, relW) : mix(-0.02, -0.05, w);
  const skew = rel > 0 ? mix(14, -20, relW) : 14 * w;
  const scaleY = rel > 0 ? mix(1.07, 0.9, relW) : 1 + 0.07 * w;
  const tremble = f > L(47) && rel === 0 ? (hash(f * 1.7) - 0.5) * (2 + 6 * w) : 0;
  const pull = -120 * w;
  const tx = rel > 0 ? mix(pull, 2300, relW) : pull + tremble;

  const ST = archivo(SIZE, 900, wdth, track);
  const ww = measure(WORD, ST).w;
  const dotRestX = LEFT + ww + 0.03 * SIZE + R;
  const dotX = rel > 0 ? mix(dotRestX + pull, 2500, relD) : dotRestX + pull + tremble * 1.4;
  const dotY = TOP + BASE - R;

  const uiOut = f >= REL ? 1 : 0;
  const meterOn = ramp(f, L(41), 10, EASE.out) * (1 - uiOut);
  const segs = 14;
  const filled = Math.round(w * segs);

  // motion-blur samples of the word during release
  const samples = rel > 0 ? [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6] : [0];

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      {!uiOut && <Caption text="Pull back before you leap." start={3} color={C.bone} />}
      {samples.map((s, i) => {
        const txs = rel > 0 ? mix(pull, 2300, EASE.exit(clamp01((f - s - REL - 1) / 3))) : tx;
        return (
          <div key={i} style={{
            position: 'absolute', left: LEFT, top: TOP, ...ST, color: C.bone, opacity: (i === 0 ? 1 : 0.18) * appear,
            transform: `translateX(${txs.toFixed(2)}px) skewX(${skew.toFixed(2)}deg) scaleY(${scaleY.toFixed(4)})`,
            transformOrigin: `0 ${BASE}px`, filter: appear < 1 ? `blur(${((1 - appear) * 12).toFixed(1)}px)` : undefined,
          }}>{WORD}</div>
        );
      })}
      <Dot x={dotX} y={dotY} d={R * 2} color={C.signal} sx={rel > 0 ? 1.8 : 1 - 0.22 * w} sy={rel > 0 ? 0.6 : 1 + 0.25 * w} glow={w} opacity={appear} />

      {/* tension meter (technical note) */}
      <div style={{ position: 'absolute', left: LEFT + 4, top: 760, opacity: meterOn }}>
        <div style={{ ...mono(22, 560, 0.16), color: g.dim, marginBottom: 14 }}>TENSION</div>
        <div style={{ display: 'flex', gap: 6 }}>
          {Array.from({ length: segs }, (_, i) => (
            <div key={i} style={{ width: 34, height: 14, background: i < filled ? C.signal : 'transparent', border: `1.5px solid ${i < filled ? C.signal : g.line}` }} />
          ))}
        </div>
        <div style={{ ...mono(26, 520, 0.04), color: alpha(C.bone, 0.7), marginTop: 18 }}>
          {`x ${Math.round(pull).toString().padStart(4)} px    wdth ${wdth.toFixed(0)}    skew ${skew.toFixed(1)}°`}
        </div>
      </div>
    </AbsoluteFill>
  );
};

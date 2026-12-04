// 07 HOLD — the music tape-stops. One bar of real silence (projector off too). Match cut: the dot is exactly
// where TIMING left it; only the world changed. It does not travel. It breathes (a moving hold, 2.5 %),
// and a counter keeps score of the frames we chose to spend on nothing.
// Lemo: >= 2 real silences, a breath before the peak. Shotcraft R1: hold >= 1 s.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, mono } from '../lib/tokens';
import { Caption, Dot } from '../components/Caption';
import { TB } from './Timing';

export const Hold: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.ink;
  const breathe = 1 + 0.025 * Math.sin((f / 40) * Math.PI * 2);
  return (
    <AbsoluteFill style={{ background: g.bg }}>
      <Caption text="Let it breathe." start={8} color={C.bone} />
      <Dot x={TB.x} y={TB.y} d={44} color={C.signal} sx={breathe} sy={breathe} />
      <div style={{ position: 'absolute', left: TB.x - 170, width: 340, top: TB.y + 56, textAlign: 'center', ...mono(32, 560, 0.06), color: 'rgba(236,232,223,0.62)' }}>
        {`HELD  +${String(f).padStart(2, '0')} f`}
      </div>
    </AbsoluteFill>
  );
};

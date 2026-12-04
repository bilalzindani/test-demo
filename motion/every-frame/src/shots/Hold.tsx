// 07 HOLD — the music tape-stops. One bar of real silence (projector off too). Match cut: the dot is exactly
// where TIMING left it; only the world changed. It does not travel. It breathes (a moving hold, 2.5 %), the
// little cartoon breath marks come and go with it, and a pencil tally keeps score of the frames we chose to
// spend on nothing. Lemo: >= 2 real silences, a breath before the peak. Shotcraft R1: hold >= 1 s.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, alpha } from '../lib/tokens';
import { Caption, Dot, Hand, Sheet, Stroke } from '../components/hand';
import { TB } from './Timing';

export const Hold: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.blue;
  const ph = Math.sin((f / 40) * Math.PI * 2);
  const breathe = 1 + 0.025 * ph;
  const marks = Math.max(0, ph); // breath marks show on the in-breath
  const arcs = [-58, -38, -18].map((deg, i) => {
    const a = (deg * Math.PI) / 180, r0 = 40 + 4 * marks, r1 = r0 + 16 + (i % 2) * 6;
    return `M${(TB.x + r0 * Math.cos(a)).toFixed(1)},${(TB.y + r0 * Math.sin(a)).toFixed(1)} L${(TB.x + r1 * Math.cos(a)).toFixed(1)},${(TB.y + r1 * Math.sin(a)).toFixed(1)}`;
  });
  return (
    <AbsoluteFill style={{ background: g.bg }}>
      <Caption text="Let it breathe." start={8} color={C.paper} />
      <Sheet>{arcs.map((d, i) => <Stroke key={i} d={d} color={alpha(C.paper, 0.85)} w={3.4} opacity={marks} />)}</Sheet>
      <Dot x={TB.x} y={TB.y} d={46} sx={breathe} sy={breathe} />
      <Hand text={`held +${String(f).padStart(2, '0')} f`} x={TB.x} y={TB.y + 58} align="center" color={alpha(C.paper, 0.72)} size={46} start={-99} seed={250} />
    </AbsoluteFill>
  );
};

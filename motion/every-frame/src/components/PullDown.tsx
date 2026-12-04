// Chapter transition: the next sheet of animation paper is slid up onto the peg bar, over the last one.
// It carries its punched margin (an Acme round hole and two slots, the sheet number in pencil) above the
// field, lands a hair rotated and squares up on the downbeat. Only this paper casts a shadow (≤ 0.16).
// 7 frames, snap curve cubic-bezier(.7,0,.2,1), landing exactly on the beat as before (the sound is unchanged).
import React from 'react';
import { AbsoluteFill, Freeze, Sequence, useCurrentFrame } from 'remotion';
import { bezier } from '../lib/ease';
import { C, alpha, hand } from '../lib/tokens';
import { Paper, boilId } from './Texture';

export const PRE = 7;
export const LINE = 150; // the punched margin above the field
const SNAP = bezier(0.7, 0, 0.2, 1);
const TRAVEL = 1080 + LINE;

const y = (k: number) => SNAP(Math.min(1, Math.max(0, k / PRE)));

const Margin: React.FC<{ bg: string; under: string; ink: string; label: string }> = ({ bg, under, ink, label }) => {
  const hole: React.CSSProperties = { position: 'absolute', top: 52, background: under, boxShadow: `inset 0 3px 0 ${alpha('#000000', 0.12)}` };
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: -LINE, height: LINE, background: bg }}>
      <div style={{ ...hole, left: 960 - 17, width: 34, height: 34, borderRadius: '50%' }} />
      <div style={{ ...hole, left: 960 - 640 - 56, width: 112, height: 30, borderRadius: 15, top: 54 }} />
      <div style={{ ...hole, left: 960 + 640 - 56, width: 112, height: 30, borderRadius: 15, top: 54 }} />
      <div style={{ position: 'absolute', left: 440, top: 46, ...hand(40, 600), color: ink, transform: 'rotate(-1.5deg)' }}>{label}</div>
      <div style={{ position: 'absolute', left: 40, right: 40, bottom: 18, height: 2, background: alpha(C.graphite, 0.18) }} />
    </div>
  );
};

// motion blur along the slide (vertical), only while fast
const Blur: React.FC<{ amount: number; id: string; children: React.ReactNode }> = ({ amount, id, children }) =>
  amount < 0.5 ? <>{children}</> : (
    <AbsoluteFill style={{ filter: `url(#${id})` }}>
      <svg width={0} height={0} style={{ position: 'absolute' }}>
        <filter id={id} x="0" y="-20%" width="100%" height="140%"><feGaussianBlur stdDeviation={`0 ${amount.toFixed(1)}`} /></filter>
      </svg>
      {children}
    </AbsoluteFill>
  );

// Wraps a chapter (a sheet). `enter`: the sheet starts PRE frames early, frozen on its first frame, sliding up.
// Every sheet carries its own paper texture, so the texture travels with it.
export const Chapter: React.FC<{
  enter: boolean; dur: number; name: string; bg: string; under: string; ink: string; label: string; paperSeed: number; children: React.ReactNode;
}> = ({ enter, name, bg, under, ink, label, paperSeed, children }) => {
  const f = useCurrentFrame(); // 0 = sequence start (PRE frames before the beat if enter)
  const off = enter ? PRE : 0;
  let dy = 0;
  let speed = 0;
  if (enter && f < PRE) {
    dy = TRAVEL * (1 - y(f + 1));
    speed = TRAVEL * (y(f + 1.5) - y(f + 0.5));
  }
  const rot = (dy / TRAVEL) * 2.2;
  const body = (
    <Freeze frame={off} active={enter && f < PRE}>
      <Sequence from={off} name={name}>{children}</Sequence>
    </Freeze>
  );
  return (
    <AbsoluteFill style={{ transform: `translateY(${dy.toFixed(2)}px) rotate(${rot.toFixed(3)}deg)`, transformOrigin: '50% 0' }}>
      {enter && dy > 0 && (
        <div style={{ position: 'absolute', left: -40, right: -40, top: -LINE - 34, height: 34, background: `linear-gradient(to top, ${alpha('#1a1030', 0.16)}, transparent)` }} />
      )}
      <Blur amount={Math.min(22, speed * 0.05)} id={`pd-${name}`}>
        {/* the drawing boils; the paper under it does not */}
        <AbsoluteFill style={{ filter: `url(#${boilId(f)})` }}>{body}</AbsoluteFill>
        <Paper seed={paperSeed} />
      </Blur>
      {enter && dy > 0 && <Margin bg={bg} under={under} ink={ink} label={label} />}
    </AbsoluteFill>
  );
};

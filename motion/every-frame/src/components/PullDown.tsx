// Chapter transition: the film is pulled up through the gate by one frame.
// The incoming frame carries a frame line (with perforations) on its top edge.
// 7 frames, Swiss snap curve cubic-bezier(.7,0,.2,1), lands exactly on the downbeat.
import React from 'react';
import { AbsoluteFill, Freeze, Sequence, useCurrentFrame } from 'remotion';
import { bezier } from '../lib/ease';

export const PRE = 7;
export const LINE = 64; // frame-line height
const SNAP = bezier(0.7, 0, 0.2, 1);
const TRAVEL = 1080 + LINE;

const y = (k: number) => SNAP(Math.min(1, Math.max(0, k / PRE)));

const FrameLine: React.FC = () => (
  <div style={{ position: 'absolute', left: 0, right: 0, top: -LINE, height: LINE, background: '#050505' }}>
    {Array.from({ length: 2 }, (_, side) => (
      <div key={side} style={{ position: 'absolute', top: 14, [side ? 'right' : 'left']: 22, display: 'flex', gap: 0 }}>
        <div style={{ width: 34, height: 36, borderRadius: 6, background: '#2a2824' }} />
      </div>
    ))}
    <div style={{ position: 'absolute', left: 90, right: 90, top: LINE / 2 - 0.5, height: 1, background: 'rgba(236,232,223,0.08)' }} />
  </div>
);

// motion blur along the pull (vertical), only while fast
const Blur: React.FC<{ amount: number; id: string; children: React.ReactNode }> = ({ amount, id, children }) =>
  amount < 0.5 ? <>{children}</> : (
    <AbsoluteFill style={{ filter: `url(#${id})` }}>
      <svg width={0} height={0} style={{ position: 'absolute' }}>
        <filter id={id} x="0" y="-20%" width="100%" height="140%"><feGaussianBlur stdDeviation={`0 ${amount.toFixed(1)}`} /></filter>
      </svg>
      {children}
    </AbsoluteFill>
  );

// Wraps a chapter. `enter`: chapter starts PRE frames early, frozen on its first frame, rising from below.
// `exit`: during its last PRE frames the chapter is pushed up and out.
export const Chapter: React.FC<{ enter: boolean; exit: boolean; dur: number; name: string; children: React.ReactNode }> = ({ enter, exit, dur, name, children }) => {
  const f = useCurrentFrame(); // 0 = sequence start (PRE frames before the beat if enter)
  const off = enter ? PRE : 0;
  let dy = 0;
  let speed = 0;
  if (enter && f < PRE) {
    dy = TRAVEL * (1 - y(f + 1));
    speed = TRAVEL * (y(f + 1.5) - y(f + 0.5));
  }
  const local = f - off;
  if (exit && local >= dur - PRE) {
    const k = local - (dur - PRE);
    dy = -TRAVEL * y(k + 1);
    speed = TRAVEL * (y(k + 1.5) - y(k + 0.5));
  }
  const body = (
    <Freeze frame={off} active={enter && f < PRE}>
      <Sequence from={off} name={name}>{children}</Sequence>
    </Freeze>
  );
  return (
    <AbsoluteFill style={{ transform: `translateY(${dy.toFixed(2)}px)` }}>
      <Blur amount={Math.min(24, speed * 0.06)} id={`pd-${name}`}>{body}</Blur>
      {enter && <FrameLine />}
    </AbsoluteFill>
  );
};

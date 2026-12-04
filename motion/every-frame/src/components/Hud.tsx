import React from 'react';
import { useCurrentFrame } from 'remotion';
import { GROUND, C, mono } from '../lib/tokens';
import { groundAt } from '../lib/ground';
import { BEAT, CHAPTERS, SHOTS, ShotKey, TOTAL, bf } from '../lib/timeline';
import { ramp, EASE } from '../lib/ease';

const pad = (n: number, w = 2) => String(Math.max(0, Math.floor(n))).padStart(w, '0');
const timecode = (f: number) => `${pad(f / 108000)}:${pad((f / 1800) % 60)}:${pad((f / 30) % 60)}:${pad(f % 30)}`;

const chapterAt = (f: number): string => {
  let key: ShotKey = 'prologue';
  for (const k of Object.keys(SHOTS) as ShotKey[]) if (f >= SHOTS[k].from) key = k;
  if (key === 'prologue' && f >= bf(12)) return '00  EASE';
  return CHAPTERS[key];
};

const Corner: React.FC<{ x: number; y: number; sx: number; sy: number; color: string }> = ({ x, y, sx, sy, color }) => (
  <div style={{
    position: 'absolute', left: sx > 0 ? x : x - 22, top: sy > 0 ? y : y - 22, width: 22, height: 22,
    borderLeft: sx > 0 ? `1.5px solid ${color}` : undefined, borderRight: sx < 0 ? `1.5px solid ${color}` : undefined,
    borderTop: sy > 0 ? `1.5px solid ${color}` : undefined, borderBottom: sy < 0 ? `1.5px solid ${color}` : undefined,
  }} />
);

export const Hud: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND[groundAt(f)];
  const inOp = ramp(f, 4, 14, EASE.out);
  const outOp = 1 - ramp(f, bf(108), bf(111) - bf(108), EASE.smooth);
  const op = inOp * outOp;
  if (op <= 0.001) return null;
  const color = g.dim;
  const beatIdx = Math.floor((f + 0.5) / BEAT);
  const inHold = f >= SHOTS.hold.from && f < SHOTS.rhythm.from;
  const musicOn = f >= bf(16) && !inHold && f < bf(112);
  const lit = inHold ? -1 : beatIdx % 4;
  const txt = { ...mono(20, 520, 0.14), color };
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: op, pointerEvents: 'none' }}>
      <Corner x={64} y={64} sx={1} sy={1} color={color} />
      <Corner x={1856} y={64} sx={-1} sy={1} color={color} />
      <Corner x={64} y={1016} sx={1} sy={-1} color={color} />
      <Corner x={1856} y={1016} sx={-1} sy={-1} color={color} />
      <div style={{ position: 'absolute', left: 100, top: 72, ...txt }}>EVERY FRAME IS A DECISION</div>
      <div style={{ position: 'absolute', right: 100, top: 72, ...txt }}>
        {timecode(f)}<span style={{ marginLeft: 26 }}>FR {pad(f, 4)} / {TOTAL}</span>
      </div>
      <div style={{ position: 'absolute', left: 100, bottom: 72, ...txt }}>{chapterAt(f)}</div>
      <div style={{ position: 'absolute', right: 100, bottom: 74, display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ ...txt, marginRight: 8 }}>{musicOn ? '130 BPM' : inHold ? 'SILENCE' : 'METRONOME'}</span>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{
            width: 11, height: 11, boxSizing: 'border-box',
            border: `1.5px solid ${color}`,
            background: i === lit ? (groundAt(f) === 'signal' ? C.ink : C.signal) : 'transparent',
            borderColor: i === lit ? (groundAt(f) === 'signal' ? C.ink : C.signal) : color,
          }} />
        ))}
      </div>
    </div>
  );
};

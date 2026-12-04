// The margin of the sheet: what an animator scribbles around a drawing. Riso registration marks in the
// corners (the three plates never quite agree), the title in pencil, the frame number, the scene on a piece
// of masking tape, and the beat ticked off in four little circles (the lit one coloured in pink).
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { C, GROUND, alpha, hand } from '../lib/tokens';
import { groundAt } from '../lib/ground';
import { BEAT, SHOTS, ShotKey, TOTAL, bf } from '../lib/timeline';
import { ramp, EASE, hash } from '../lib/ease';
import { Sheet, Stroke, Tape, roughEllipse, scribbleDisc } from './hand';

const LABEL: Record<ShotKey, string> = {
  prologue: 'take 1 — linear',
  title: 'study no. 1',
  stagger: 'no. 1 — stagger',
  anticipate: 'no. 2 — anticipate',
  overshoot: 'no. 3 — overshoot',
  weight: 'no. 4 — weight',
  mask: 'no. 5 — mask',
  timing: 'no. 6 — timing',
  hold: 'no. 7 — hold',
  rhythm: 'all of them!',
  outro: 'the end',
};
const labelAt = (f: number) => {
  let key: ShotKey = 'prologue';
  for (const k of Object.keys(SHOTS) as ShotKey[]) if (f >= SHOTS[k].from) key = k;
  if (key === 'prologue' && f >= bf(12)) return 'take 2 — eased';
  return LABEL[key];
};

const Reg: React.FC<{ x: number; y: number; color: string }> = ({ x, y, color }) => {
  const plates: [string, number, number][] = [[color, 0, 0], [C.yellow, 2.4, 1.2], [C.pink, -1.4, 2.2]];
  return (
    <>
      {plates.map(([c, dx, dy], i) => (
        <svg key={i} width={48} height={48} style={{ position: 'absolute', left: x - 24 + dx, top: y - 24 + dy, overflow: 'visible', mixBlendMode: i ? 'multiply' : undefined, opacity: i ? 0.85 : 1 }}>
          <circle cx={24} cy={24} r={11} fill="none" stroke={c} strokeWidth={1.6} />
          <path d="M24 2 V46 M2 24 H46" stroke={c} strokeWidth={1.6} />
        </svg>
      ))}
    </>
  );
};

export const Hud: React.FC = () => {
  const f = useCurrentFrame();
  const gk = groundAt(f);
  const g = GROUND[gk];
  const inOp = ramp(f, 4, 14, EASE.out);
  const outOp = 1 - ramp(f, bf(108), bf(111) - bf(108), EASE.smooth);
  const op = inOp * outOp;
  if (op <= 0.001) return null;
  const color = g.dim;
  const beatIdx = Math.floor((f + 0.5) / BEAT);
  const inHold = f >= SHOTS.hold.from && f < SHOTS.rhythm.from;
  const musicOn = f >= bf(16) && !inHold && f < bf(112);
  const lit = inHold ? -1 : beatIdx % 4;
  const txt = { ...hand(40, 580), color };
  const label = labelAt(f);
  const tapeW = 72 + label.length * 16.5;
  return (
    <div style={{ position: 'absolute', inset: 0, opacity: op, pointerEvents: 'none' }}>
      <Reg x={58} y={58} color={color} />
      <Reg x={1862} y={58} color={color} />
      <Reg x={58} y={1022} color={color} />
      <Reg x={1862} y={1022} color={color} />
      <div style={{ position: 'absolute', left: 108, top: 36, ...txt, transform: 'rotate(-0.8deg)' }}>every frame is a decision</div>
      <div style={{ position: 'absolute', right: 108, top: 36, ...txt, transform: 'rotate(0.6deg)', transformOrigin: '100% 50%' }}>
        {`fr. ${String(Math.min(f, TOTAL - 1)).padStart(4, '0')} / ${TOTAL}`}
      </div>
      <Tape x={96} y={994} w={tapeW} h={54} rot={-1.6} seed={label.length} color={gk === 'blue' ? alpha(C.paper, 0.88) : alpha('#d9c59a', 0.75)}>
        <div style={{ position: 'absolute', left: 30, top: 6, ...hand(38, 620), color: C.graphite }}>{label}</div>
      </Tape>
      <div style={{ position: 'absolute', right: 254, bottom: 36, ...txt }}>{musicOn ? '130 bpm' : inHold ? 'shh…' : 'tick, tock'}</div>
      <Sheet>
        {[0, 1, 2, 3].map((i) => {
          const cx = 1700 + i * 44, cy = 1022;
          return (
            <g key={i}>
              <Stroke d={roughEllipse(cx, cy, 13, 13, 20 + i, 1.08, 0.06)} color={color} w={2} />
              {i === lit && <Stroke d={scribbleDisc(cx, cy, 11, 7 + i + Math.floor(hash(beatIdx) * 4), 6)} color={C.pink} w={4.2} />}
            </g>
          );
        })}
      </Sheet>
    </div>
  );
};

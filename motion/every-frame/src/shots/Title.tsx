// TITLE — the dot flies in (anticipation → arc → squash) and becomes the full stop of the title.
// Paper-coloured Fraunces knocked out of a blue flood, with the yellow plate printed a few px off (the riso
// double hit). Each word lands like a piece of wood type set by hand: a little crooked, with a bounce.
// When the dot locks, it gets circled in pencil. Camera: slow push-in on the dot.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GLYPH, GROUND, display } from '../lib/tokens';
import { EASE, clamp01, hash, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { baseline, measure } from '../lib/measure';
import { Dot, Hand, Sheet, Stroke, Tape, burstLines, roughArrow, roughEllipse, roughLine, speedLines } from '../components/hand';
import { X1, TY } from './Prologue';

const L = lf(24);
const SIZE = 196;
const ST = display(SIZE, 800, -0.02);
const LEFT = 150;
const TOP1 = 292;
const TOP2 = TOP1 + SIZE * 0.94;

export const Title: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.blue;
  const base = baseline(ST);
  const w2 = measure('is a decision', ST).w;
  const [pcx, pcy, pd] = GLYPH.period800;
  const px = LEFT + w2 + pcx * SIZE;
  const py = TOP2 + base - pcy * SIZE;
  const D = pd * SIZE;

  // dot: anticipation (back + squash) → arc → land squash → beat pulses
  const ant = ramp(f, 0, 6, EASE.smooth) * (1 - ramp(f, 6, 4, EASE.out));
  const fly = ramp(f, 6, 16, EASE.smooth);
  const sx0 = X1 + 22 * ant, sy0 = TY;
  const arc = (t: number) => ({ x: mix(sx0, px, t), y: mix(sy0, py, t) - Math.sin(Math.PI * t) * 150 });
  const { x: dx, y: dy } = arc(fly);
  const d = mix(46, D, fly);
  const land = f - 22;
  const sq = land >= 0 ? Math.exp(-land / 4) * Math.cos(land / 1.6) : 0;
  const lock = L(27);
  const pulse = f >= 22 && f < lock ? 0.1 * Math.max(0, 1 - ((f - 22) % 14) / 6) : 0;
  const sxv = (1 + 0.28 * sq + pulse) * (1 - 0.15 * ant), syv = (1 - 0.24 * sq + pulse) * (1 + 0.18 * ant);
  const flying = fly > 0 && fly < 1;
  const prev = arc(ramp(f - 1, 6, 16, EASE.smooth));

  // camera: slow push toward the dot
  const push = mix(1, 1.045, ramp(f, 0, 111, EASE.smooth));

  const word = (text: string, start: number, k: number) => {
    const p = ramp(f, start, 14, EASE.overshoot);
    const o = clamp01((f - start) / 3);
    return (
      <span style={{
        display: 'inline-block', opacity: o,
        transform: `translateY(${((1 - p) * 0.45).toFixed(3)}em) rotate(${((hash(k * 7 + 3) - 0.5) * 3.2 + (1 - p) * 6).toFixed(2)}deg)`,
        transformOrigin: '50% 80%',
      }}>{text}</span>
    );
  };
  const sp = <span style={{ display: 'inline-block', width: '0.22em' }} />;
  const type: React.CSSProperties = { position: 'absolute', left: LEFT, ...ST, color: C.paper, textShadow: `7px 6px 0 ${g.plate}` };

  const circleP = ramp(f, lock + 2, 12, EASE.smooth);
  const ruleP = ramp(f, L(27.5), 16, EASE.smooth);
  const heroArrow = roughArrow(px + 150, py - 120, px + 48, py - 34, 31, 0.2, 18);

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: `${px}px ${py}px` }}>
        {f >= L(26) && (
          <Tape x={LEFT - 6} y={TOP1 - 92} w={690} h={60} rot={-2.2} seed={12} color="rgba(243,234,217,0.92)">
            <Hand text="study no. 1 — on motion design" x={28} y={4} color={C.graphite} size={44} wght={620} start={L(26) + 2} cpf={0.45} seed={8} />
          </Tape>
        )}
        <div style={{ ...type, top: TOP1 }}>{word('Every', L(25), 1)}{sp}{word('frame', L(25.33), 2)}</div>
        <div style={{ ...type, top: TOP2 }}>{word('is', L(25.66), 3)}{sp}{word('a', L(25.83), 4)}{sp}{word('decision', L(26), 5)}</div>

        <Sheet>
          <Stroke d={roughLine(LEFT + 4, TOP2 + SIZE + 40, LEFT + 820, TOP2 + SIZE + 34, 9, 0.01, 1)} p={ruleP} color={g.dim} w={3} />
          {flying && Math.hypot(dx - prev.x, dy - prev.y) > 14 && speedLines(dx, dy, dx - prev.x, dy - prev.y, 110, 14, Math.floor(f / 2) * 5 + 2).map((s, i) => (
            <Stroke key={i} d={s} color={g.dim} w={3} />
          ))}
          {f >= lock && f < lock + 9 && burstLines(px, py, D * 0.95, D * 1.9, 10, 4).map((s, i) => (
            <Stroke key={i} d={s} color={C.yellow} w={4} p={ramp(f, lock, 3, EASE.out)} a={ramp(f, lock + 4, 5, EASE.out)} />
          ))}
          <Stroke d={roughEllipse(px + 2, py - 2, D * 1.25, D * 1.15, 21, 1.18)} p={circleP} color={C.yellow} w={4.5} />
          <Stroke d={heroArrow.shaft} p={ramp(f, lock + 10, 8, EASE.smooth)} color={C.yellow} w={4} />
          <Stroke d={heroArrow.head} p={ramp(f, lock + 17, 4, EASE.out)} color={C.yellow} w={4} />
        </Sheet>
        <Hand text="the hero" x={px + 132} y={py - 196} color={C.yellow} size={56} wght={700} start={lock + 12} seed={14} rot={-6} />
        <Hand text="1,560 frames. 130 bpm. One decision each." x={LEFT + 4} y={TOP2 + SIZE + 52} color={C.paper} size={50} wght={560} start={L(27.75)} cpf={0.45} seed={19} />
        <Dot x={dx} y={dy} d={d} sx={sxv} sy={syv} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

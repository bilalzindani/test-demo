// TITLE — the dot flies in (anticipation → arc → squash) and becomes the period of the title.
// Words clip-reveal from the baseline, flush left. Camera: slow push-in on the dot.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, alpha } from '../lib/tokens';
import { EASE, clamp01, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Dot, Reveal } from '../components/Caption';
import { X1, TY } from './Prologue';

const L = lf(24);
const SIZE = 196;
const ST = archivo(SIZE, 800, 100, -0.045);
const LEFT = 150;
const TOP1 = 300;
const TOP2 = TOP1 + SIZE * 0.92;
const BASE = 0.79 * SIZE; // baseline offset inside a 0.9 line box
const R = 19;

export const Title: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.ink;
  const w2 = measure('is a decision', ST).w;
  const px = LEFT + w2 + 0.02 * SIZE + R;
  const py = TOP2 + BASE - R;

  // dot: anticipation (back + squash) → arc → land squash → beat pulses → lock ring
  const ant = ramp(f, 0, 6, EASE.smooth) * (1 - ramp(f, 6, 4, EASE.out));
  const fly = ramp(f, 6, 16, EASE.smooth);
  const sx0 = X1 + 22 * ant, sy0 = TY;
  const dx = mix(sx0, px, fly);
  const dy = mix(sy0, py, fly) - Math.sin(Math.PI * fly) * 150;
  const d = mix(44, R * 2, fly);
  const land = f - 22;
  const sq = land >= 0 ? Math.exp(-land / 4) * Math.cos(land / 1.6) : 0;
  const lock = L(27);
  const pulse = f >= 22 && f < lock ? 0.1 * Math.max(0, 1 - ((f - 22) % 14) / 6) : 0;
  const ring = ramp(f, lock, 20, EASE.out);
  const sxv = (1 + 0.28 * sq + pulse) * (1 - 0.15 * ant), syv = (1 - 0.24 * sq + pulse) * (1 + 0.18 * ant);

  // camera: slow push toward the dot
  const push = mix(1, 1.045, ramp(f, 0, 111, EASE.smooth));

  const word = (text: string, start: number) => {
    const p = ramp(f, start, 16, EASE.snappy);
    return (
      <span style={{ display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', padding: '0.04em 0.01em 0.22em', margin: '-0.04em -0.01em -0.22em' }}>
        <span style={{ display: 'inline-block', transform: `translateY(calc(${((1 - p) * 100).toFixed(2)}% + ${((1 - p) * 0.3).toFixed(3)}em))` }}>{text}</span>
      </span>
    );
  };
  const sp = <span style={{ display: 'inline-block', width: '0.24em' }} />;

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: `${px}px ${py}px` }}>
        <Reveal start={L(26)} style={{ position: 'absolute', left: LEFT + 4, top: TOP1 - 66, ...mono(32, 560, 0.16), color: g.dim }}>
          STUDY Nº 01 — ON MOTION DESIGN
        </Reveal>
        <div style={{ position: 'absolute', left: LEFT, top: TOP1, ...ST, color: C.bone }}>
          {word('Every', L(25))}{sp}{word('frame', L(25.33))}
        </div>
        <div style={{ position: 'absolute', left: LEFT, top: TOP2, ...ST, color: C.bone }}>
          {word('is', L(25.66))}{sp}{word('a', L(25.83))}{sp}{word('decision', L(26))}
        </div>
        {/* caption row: 1px rule above, technical note */}
        <div style={{ position: 'absolute', left: LEFT + 4, top: TOP2 + SIZE + 44, width: 760, height: 1.5, background: g.line, transform: `scaleX(${ramp(f, L(27.5), 16, EASE.smooth)})`, transformOrigin: '0 0' }} />
        <Reveal start={L(27.75)} style={{ position: 'absolute', left: LEFT + 4, top: TOP2 + SIZE + 58, ...mono(34, 520, 0.03), color: alpha(C.bone, 0.72) }}>
          1,560 frames. 130 BPM. One decision each.
        </Reveal>
        {ring > 0 && ring < 1 && (
          <div style={{ position: 'absolute', left: px - R, top: py - R, width: R * 2, height: R * 2, borderRadius: '50%', border: `2px solid ${C.signal}`, transform: `scale(${1 + ring * 3.2})`, opacity: 0.7 * (1 - ring) }} />
        )}
        <Dot x={dx} y={dy} d={d} color={C.signal} sx={sxv} sy={syv} glow={clamp01(1 - fly) * 0.8} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

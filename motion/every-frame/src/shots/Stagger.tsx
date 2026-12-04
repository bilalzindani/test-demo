// 01 STAGGER — the dot rolls along a rule under the word; each letter clip-rises the moment the dot
// passes beneath it (ripple ordered by distance from the cause). Because the dot itself eases out, the
// offsets bunch up toward the end: a stagger with an ease of its own. A dope sheet draws the offsets live.
// On beat 36 the dot rolls back and the letters hop in reverse order. Camera: slow lateral truck.
// Grammar: video-shotcraft type-assembly-moves (split-text-stagger) + swiss-motion "ripples by distance".
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, alpha } from '../lib/tokens';
import { EASE, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Caption, Dot } from '../components/Caption';

const L = lf(32);
const WORD = 'STAGGER';
const SIZE = 300;
const ST = archivo(SIZE, 900, 108, -0.03);
const LEFT = 150;
const TOP = 300;
const RULE_Y = 640;
const D = 40;

const run1 = (f: number) => mix(-60, 1790, ramp(f, 0, L(35), EASE.out));
const run2 = (f: number) => mix(1790, 176, ramp(f, L(36), L(37.6) - L(36), EASE.smooth));
const dotX = (f: number) => (f < L(36) ? run1(f) : run2(f));

export const Stagger: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.bone;
  const letters = WORD.split('');
  const xs = letters.map((_, i) => LEFT + measure(WORD.slice(0, i), ST).w);
  const ws = letters.map((ch) => measure(ch, ST).w);
  const centers = xs.map((x, i) => x + ws[i] / 2 - SIZE * 0.015);
  // the frame the dot passes under each letter (sampled; deterministic)
  const passAt = (fn: (k: number) => number, from: number, to: number, cx: number, dir: 1 | -1) => {
    for (let k = from; k <= to; k += 0.25) if ((fn(k) - cx) * dir >= 0) return k;
    return to;
  };
  const starts = centers.map((cx) => passAt(run1, 0, L(35), cx, 1));
  const hops = centers.map((cx) => passAt(run2, L(36), L(38), cx, -1));

  const truck = mix(0, -36, ramp(f, 0, 111, EASE.smooth));
  
  // dope sheet geometry
  const CX = LEFT + 4, CY = 760, CW = 820, ROW = 24;
  const fr0 = starts[0];
  const span = 36; // frames shown
  const fx = (fr: number) => CX + 60 + ((fr - fr0) / span) * (CW - 60);
  const sheetIn = ramp(f, 4, 14, EASE.out);

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translateX(${truck.toFixed(2)}px)` }}>
        <Caption text="Nothing arrives all at once." start={3} color={C.ink} />
        {/* letters, each in its own clip */}
        {letters.map((ch, i) => {
          const p = ramp(f, starts[i], 18, EASE.snappy);
          const h = f >= hops[i] ? Math.sin(Math.PI * Math.min(1, (f - hops[i]) / 14)) : 0;
          return (
            <div key={i} style={{ position: 'absolute', left: xs[i] - 6, top: TOP - 30, width: ws[i] + 12, height: SIZE * 0.98 + 30, overflow: 'hidden' }}>
              <div style={{ position: 'absolute', left: 6, top: 30, ...ST, color: C.ink, transform: `translateY(${((1 - p) * 104).toFixed(2)}%) translateY(${(-46 * h).toFixed(2)}px)` }}>{ch}</div>
            </div>
          );
        })}
        {/* the rule the dot rolls on */}
        <div style={{ position: 'absolute', left: 0, width: 1920, top: RULE_Y, height: 2, background: g.line }} />
        <Dot x={dotX(f)} y={RULE_Y - D / 2 - 1} d={D} color={C.signal} sx={1 + Math.min(0.25, Math.abs(dotX(f + 0.5) - dotX(f - 0.5)) / 300)} sy={1} />

        {/* dope sheet: when each letter starts */}
        <div style={{ position: 'absolute', left: CX, top: CY - 42, ...mono(20, 560, 0.12), color: g.dim, opacity: sheetIn }}>START OFFSET PER LETTER (FRAMES)</div>
        <div style={{ position: 'absolute', left: CX, top: CY - 8, width: CW, height: 1.5, background: g.line, opacity: sheetIn }} />
        {Array.from({ length: 10 }, (_, k) => k * 4).map((t) => (
          <div key={t} style={{ position: 'absolute', left: fx(fr0 + t), top: CY, width: 1, height: ROW * letters.length, background: alpha(C.ink, 0.1), opacity: sheetIn }}>
            <div style={{ position: 'absolute', top: ROW * letters.length + 6, left: -14, width: 28, textAlign: 'center', ...mono(16), color: g.dim }}>{t}</div>
          </div>
        ))}
        {letters.map((ch, i) => {
          const len = Math.max(0, Math.min(18, f - starts[i]));
          return (
            <React.Fragment key={i}>
              <div style={{ position: 'absolute', left: CX, top: CY + i * ROW, ...mono(18, 600), color: g.dim, opacity: sheetIn }}>{ch}</div>
              {len > 0 && (
                <div style={{ position: 'absolute', left: fx(starts[i]), top: CY + i * ROW + 5, height: ROW - 10, width: (len / span) * (CW - 60), background: C.signal, opacity: sheetIn }} />
              )}
            </React.Fragment>
          );
        })}
        {/* playhead */}
        {f < starts[0] + span + 6 && (
          <div style={{ position: 'absolute', left: fx(Math.max(fr0, f)), top: CY - 8, width: 2, height: ROW * letters.length + 8, background: C.ink, opacity: sheetIn * (1 - ramp(f, starts[0] + span, 6, EASE.out)) }} />
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

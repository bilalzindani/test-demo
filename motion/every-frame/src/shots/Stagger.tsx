// 01 STAGGER — the dot rolls along a pencil line under the word; each letter rises the moment the dot passes
// beneath it (ripple ordered by distance from the cause). Because the dot itself eases out, the offsets bunch
// up toward the end: a stagger with an ease of its own. An exposure sheet fills in the offsets with
// highlighter as it happens. On beat 36 the dot rolls back and the letters hop in reverse order.
// Camera: slow lateral truck. Grammar: video-shotcraft split-text-stagger + "ripples by distance".
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, alpha, display } from '../lib/tokens';
import { EASE, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { baseline, measure } from '../lib/measure';
import { Caption, Dot, Hand, Sheet, Stroke, roughLine, speedLines } from '../components/hand';

const L = lf(32);
const WORD = 'stagger';
const SIZE = 300;
const ST = display(SIZE, 900, -0.025);
const LEFT = 150;
const TOP = 276;
const RULE_Y = 646;
const D = 44;

const run1 = (f: number) => mix(-60, 1790, ramp(f, 0, L(35), EASE.out));
const run2 = (f: number) => mix(1790, 176, ramp(f, L(36), L(37.6) - L(36), EASE.smooth));
const dotX = (f: number) => (f < L(36) ? run1(f) : run2(f));

export const Stagger: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.cream;
  const letters = WORD.split('');
  const xs = letters.map((_, i) => LEFT + measure(WORD.slice(0, i), ST).w);
  const ws = letters.map((ch) => measure(ch, ST).w);
  const centers = xs.map((x, i) => x + ws[i] / 2 - SIZE * 0.012);
  const base = baseline(ST);
  const clipBottom = TOP + base + 0.29 * SIZE; // below the descenders of the g's
  const passAt = (fn: (k: number) => number, from: number, to: number, cx: number, dir: 1 | -1) => {
    for (let k = from; k <= to; k += 0.25) if ((fn(k) - cx) * dir >= 0) return k;
    return to;
  };
  const starts = centers.map((cx) => passAt(run1, 0, L(35), cx, 1));
  const hops = centers.map((cx) => passAt(run2, L(36), L(38), cx, -1));

  const truck = mix(0, -36, ramp(f, 0, 111, EASE.smooth));
  const x = dotX(f);
  const v = dotX(f + 0.5) - dotX(f - 0.5);
  const roll = (x / (Math.PI * D)) * 360;

  // exposure sheet
  const CX = LEFT + 4, CY = 748, CW = 820, ROW = 27;
  const fr0 = starts[0];
  const span = 36;
  const fx = (fr: number) => CX + 60 + ((fr - fr0) / span) * (CW - 60);
  const sheetIn = ramp(f, 4, 14, EASE.out);

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translateX(${truck.toFixed(2)}px)` }}>
        <Caption text="Nothing arrives all at once." start={3} color={C.graphite} />
        {letters.map((ch, i) => {
          const p = ramp(f, starts[i], 18, EASE.overshoot);
          const h = f >= hops[i] ? Math.sin(Math.PI * Math.min(1, (f - hops[i]) / 14)) : 0;
          const lean = (1 - Math.min(1, p)) * 10 + h * -4;
          return (
            <div key={i} style={{ position: 'absolute', left: xs[i] - 14, top: TOP - 80, width: ws[i] + 34, height: clipBottom - (TOP - 80), overflow: 'hidden' }}>
              <div style={{
                position: 'absolute', left: 14, top: 80, ...ST, color: C.blue, textShadow: `8px 7px 0 ${C.yellow}`,
                transform: `translateY(${((1 - p) * 118).toFixed(2)}%) translateY(${(-50 * h).toFixed(2)}px) rotate(${lean.toFixed(2)}deg)`, transformOrigin: '50% 90%',
              }}>{ch}</div>
            </div>
          );
        })}
        <Sheet>
          <Stroke d={roughLine(-40, RULE_Y, 1980, RULE_Y + 4, 6, 0.004, 1)} color={g.line} w={2.6} />
          {Math.abs(v) > 12 && speedLines(x, RULE_Y - D / 2 - 1, v, 0, Math.min(140, Math.abs(v) * 1.6), 13, Math.floor(f / 2) * 3 + 7).map((d, i) => (
            <Stroke key={i} d={d} color={alpha(C.graphite, 0.55)} w={2.6} />
          ))}
        </Sheet>
        <Dot x={x} y={RULE_Y - D / 2 - 1} d={D} rot={roll} sx={1 + Math.min(0.22, Math.abs(v) / 300)} sy={1 - Math.min(0.1, Math.abs(v) / 700)} />

        {/* exposure sheet: when each letter starts */}
        <div style={{ opacity: sheetIn }}>
          <Hand text="start offset per letter (frames)" x={CX} y={CY - 66} color={g.dim} size={38} start={4} cpf={0.4} seed={23} />
          <Sheet>
            <Stroke d={roughLine(CX, CY - 8, CX + CW, CY - 10, 31, 0.004, 0.6)} color={g.line} w={2.2} />
            {Array.from({ length: 10 }, (_, k) => k * 4).map((t, k) => (
              <Stroke key={t} d={roughLine(fx(fr0 + t), CY, fx(fr0 + t), CY + ROW * letters.length, 40 + k, 0.01, 0.3)} color={alpha(C.graphite, 0.12)} w={1.6} />
            ))}
            {letters.map((_, i) => {
              const len = Math.max(0, Math.min(18, f - starts[i]));
              if (len <= 0) return null;
              const x0 = fx(starts[i]), x1 = x0 + (18 / span) * (CW - 60);
              return <Stroke key={i} d={roughLine(x0, CY + i * ROW + ROW / 2, x1, CY + i * ROW + ROW / 2, 60 + i, 0.01, 1)} p={len / 18} color={C.yellow} w={ROW - 8} cap="butt" blend="multiply" />;
            })}
            {f < starts[0] + span + 6 && (
              <Stroke d={roughLine(fx(Math.max(fr0, f)), CY - 10, fx(Math.max(fr0, f)), CY + ROW * letters.length + 4, 90, 0, 0.2)} color={C.graphite} w={2.4} opacity={1 - ramp(f, starts[0] + span, 6, EASE.out)} />
            )}
          </Sheet>
          {letters.map((ch, i) => (
            <Hand key={i} text={ch} x={CX + 6} y={CY + i * ROW - 6} color={g.dim} size={32} wght={650} start={6 + i} seed={70 + i} />
          ))}
          {Array.from({ length: 10 }, (_, k) => k * 4).map((t) => (
            <Hand key={t} text={String(t)} x={fx(fr0 + t)} y={CY + ROW * letters.length + 4} align="center" color={g.dim} size={28} start={8} seed={80 + t} />
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

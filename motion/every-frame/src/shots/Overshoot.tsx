// 03 OVERSHOOT — drop 1, on a yellow flood. The word that left frame right in ANTICIPATE re-enters from the
// left on a damped spring, sails past its target (the dot, waiting as the full stop), comes back, settles.
// Each letter rides the same spring a quarter-frame behind the one in front (drag + compression), the word
// leans back with speed, and the curve we just felt is plotted by hand underneath.
// Camera: impact shake on the downbeat, then a slow push.
// Grammar: video-shotcraft EASE.overshoot / Q2 "settle"; lemo: one native move, action → follow-through.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, alpha, display } from '../lib/tokens';
import { EASE, clamp, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { baseline, measure } from '../lib/measure';
import { Caption, Dot, Hand, Sheet, Stroke, roughArrow, roughEllipse, roughLine, speedLines } from '../components/hand';

const L = lf(48);
const WORD = 'overshoot';
const SIZE = 220;
const ST = display(SIZE, 900, -0.025);
const LEFT = 150;
const TOP = 318;
const DIST = 1100;
const R = 20;

// damped spring, unit distance: x(0) = -1, settles at 0. Tuned: peak +0.19 at f9, settled (<1%) by f24.
const W0 = 0.36, Z = 0.48, V0 = 0.1;
const WD = W0 * Math.sqrt(1 - Z * Z);
const spring = (t: number) => {
  if (t <= 0) return -1;
  const B = (V0 - Z * W0) / WD;
  return Math.exp(-Z * W0 * t) * (-Math.cos(WD * t) + B * Math.sin(WD * t));
};
const PEAK_T = (() => { let b = 0; for (let t = 0; t < 30; t += 0.05) if (spring(t) > spring(b)) b = t; return b; })();
const PEAK = spring(PEAK_T);
const SETTLE_T = (() => { for (let t = 60; t > 0; t -= 0.25) if (Math.abs(spring(t)) > 0.01) return Math.ceil(t); return 0; })();
const LAG = 0.25;

export const Overshoot: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.yellow;
  const letters = WORD.split('');
  const n = letters.length;
  const xs = letters.map((_, i) => measure(WORD.slice(0, i), ST).w);
  const ww = measure(WORD, ST).w;
  const base = baseline(ST);
  const T = LEFT + ww; // target: the word's resting right edge
  const dotX = T + 0.04 * SIZE + R;
  const dotY = TOP + base - R;

  const k = Math.exp(-f / 3.2);
  const shakeX = f < 14 ? 18 * k * Math.sin(f * 2.3) : 0;
  const shakeY = f < 14 ? 10 * k * Math.cos(f * 2.9) : 0;
  const push = 1 + 0.025 * ramp(f, 12, 96, EASE.smooth);

  const v = (spring(f + 0.5) - spring(f - 0.5)) * DIST;
  const skew = clamp(-v * 0.075, -16, 9);
  const lead = spring(f) * DIST;

  // plot geometry
  const PX = LEFT + 4, PY = 720, PW = 900, PH = 210;
  const SPAN = 48;
  const px = (t: number) => PX + (t / SPAN) * PW;
  const py = (x: number) => PY + PH - ((x + 1) / (1 + 0.32)) * PH;
  const tNow = Math.min(SPAN, f);
  const pts: string[] = [];
  for (let t = 0; t <= tNow; t += 0.5) pts.push(`${t ? 'L' : 'M'}${px(t).toFixed(1)},${py(spring(t)).toFixed(1)}`);
  const plotIn = ramp(f, 2, 12, EASE.out);
  const peakOn = ramp(f, PEAK_T, 8, EASE.snappy);
  const settleOn = ramp(f, SETTLE_T, 8, EASE.snappy);
  const overPx = Math.round(PEAK * DIST);
  const maxReach = Math.max(0, ...Array.from({ length: Math.min(f, 40) + 1 }, (_, t) => spring(t))) * DIST;
  const tgtArrow = roughArrow(T + 120, TOP + SIZE + 70, T + 14, TOP + SIZE + 6, 61, 0.25, 16);

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translate(${shakeX.toFixed(2)}px, ${shakeY.toFixed(2)}px) scale(${push.toFixed(4)})`, transformOrigin: `${T}px ${TOP + base}px` }}>
        <Caption text="Go too far. Then settle." start={10} color={C.graphite} />

        <Sheet>
          {/* target: a dashed pencil line */}
          <Stroke d={roughLine(T, TOP - 60, T, TOP + SIZE + 10, 71, 0.005, 0.3)} color={alpha(C.graphite, 0.5)} w={2.4} opacity={1} />
          <path d={`M${T + 1} ${TOP - 60} V${TOP + SIZE + 10}`} stroke={g.bg} strokeWidth={5} strokeDasharray="10 12" />
          <Stroke d={tgtArrow.shaft} color={g.dim} w={2.6} p={ramp(f, 30, 8, EASE.smooth)} />
          <Stroke d={tgtArrow.head} color={g.dim} w={2.6} p={ramp(f, 37, 4, EASE.out)} />
          {/* how far it went: a dimension line with end ticks */}
          {maxReach > 2 && (
            <>
              <Stroke d={roughLine(T, TOP - 26, T + maxReach, TOP - 26, 72, 0.01, 0.4)} color={C.blue} w={3} />
              <Stroke d={roughLine(T + maxReach, TOP - 40, T + maxReach, TOP - 12, 73, 0.02, 0.2)} color={C.blue} w={3} />
              <Stroke d={roughLine(T, TOP - 40, T, TOP - 12, 74, 0.02, 0.2)} color={C.blue} w={3} />
            </>
          )}
          {Math.abs(v) > 14 && speedLines(LEFT + lead, TOP + base - SIZE * 0.24, v, 0, Math.min(260, Math.abs(v) * 1.3), 40, Math.floor(f / 2) * 3 + 9, 4).map((d, i) => (
            <Stroke key={i} d={d} color={alpha(C.blue, 0.55)} w={4} />
          ))}
        </Sheet>
        <Hand text="target" x={T + 128} y={TOP + SIZE + 54} color={g.dim} size={40} start={32} seed={65} />
        {maxReach > 2 && <Hand text={`+${overPx} px!`} x={T + maxReach / 2} y={TOP - 96} align="center" color={C.blue} size={46} wght={700} start={Math.round(PEAK_T)} seed={66} />}

        {/* the word: every letter on the same spring, a little behind the one in front */}
        {letters.map((ch, i) => {
          const x = spring(f - (n - 1 - i) * LAG) * DIST;
          return (
            <div key={i} style={{ position: 'absolute', left: LEFT + xs[i], top: TOP, ...ST, color: C.blue, textShadow: `7px 6px 0 ${C.paper}`, transform: `translateX(${x.toFixed(2)}px) skewX(${skew.toFixed(2)}deg)`, transformOrigin: `0 ${base}px` }}>{ch}</div>
          );
        })}
        <Dot x={dotX} y={dotY} d={R * 2} />

        {/* the curve, plotted by hand */}
        <div style={{ opacity: plotIn }}>
          <Hand text="position × time" x={PX} y={PY - 76} color={g.dim} size={40} start={2} cpf={0.5} seed={67} />
          <Sheet>
            <Stroke d={roughLine(PX, PY + PH + 4, PX + PW, PY + PH + 2, 75, 0.003, 0.5)} color={g.line} w={2.2} />
            <Stroke d={roughLine(PX, py(0), PX + PW, py(0), 76, 0.003, 0.5)} color={alpha(C.graphite, 0.3)} w={2} />
            <path d={pts.join(' ')} fill="none" stroke={C.blue} strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round" />
            {f < SPAN + 8 && <circle cx={px(tNow)} cy={py(spring(tNow))} r={9} fill={C.pink} />}
            {f >= PEAK_T && <Stroke d={roughEllipse(px(PEAK_T), py(PEAK), 26, 22, 77)} p={peakOn} color={C.graphite} w={3} />}
            {f >= SETTLE_T && <Stroke d={roughLine(px(SETTLE_T), py(0) - 20, px(SETTLE_T), PY + PH + 10, 78, 0.02, 0.3)} p={settleOn} color={C.graphite} w={2.4} />}
          </Sheet>
          <Hand text="target" x={PX + PW + 14} y={py(0) - 24} color={g.dim} size={34} start={4} seed={68} />
          {[0, 12, 24, 36, 48].map((t) => (
            <Hand key={t} text={String(t)} x={px(t)} y={PY + PH + 12} align="center" color={g.dim} size={30} start={4} seed={90 + t} />
          ))}
          {f >= PEAK_T && <Hand text={`too far! +${Math.round(PEAK * 100)}%`} x={px(PEAK_T) + 36} y={py(PEAK) - 56} color={C.graphite} size={44} wght={680} start={Math.round(PEAK_T) + 2} seed={69} rot={-3} />}
          {f >= SETTLE_T && <Hand text={`settled, f${SETTLE_T}`} x={px(SETTLE_T) + 14} y={PY + PH - 56} color={C.graphite} size={42} wght={640} start={SETTLE_T + 2} seed={70} />}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

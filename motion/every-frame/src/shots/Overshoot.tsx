// 03 OVERSHOOT — drop 1. The word that left frame right in ANTICIPATE re-enters from the left on a damped
// spring, sails past its target (the dot, waiting as the period), comes back, settles. Each letter rides the
// same spring a quarter-frame behind the one in front (drag + compression), the word leans back with speed,
// and a live plot draws the curve we just felt. Camera: impact shake on the downbeat, then a slow push.
// Grammar: video-shotcraft EASE.overshoot / Q2 "settle"; lemo: one native move, action → follow-through.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, alpha } from '../lib/tokens';
import { EASE, clamp, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Caption, Dot } from '../components/Caption';

const L = lf(48);
const WORD = 'OVERSHOOT';
const SIZE = 210;
const ST = archivo(SIZE, 900, 104, -0.035);
const LEFT = 150;
const TOP = 330;
const BASE = 0.784 * SIZE;
const DIST = 1100; // px travelled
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

const LAG = 0.25; // frames per letter, measured from the leading letter

export const Overshoot: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.bone;
  const letters = WORD.split('');
  const n = letters.length;
  const xs = letters.map((_, i) => measure(WORD.slice(0, i), ST).w);
  const ww = measure(WORD, ST).w;
  const T = LEFT + ww; // target: the word's resting right edge
  const dotX = T + 0.035 * SIZE + R;
  const dotY = TOP + BASE - R;

  // camera: decaying impact shake on the downbeat, then a slow push toward the target
  const k = Math.exp(-f / 3.2);
  const shakeX = f < 14 ? 18 * k * Math.sin(f * 2.3) : 0;
  const shakeY = f < 14 ? 10 * k * Math.cos(f * 2.9) : 0;
  const push = 1 + 0.025 * ramp(f, 12, 96, EASE.smooth);

  const v = (spring(f + 0.5) - spring(f - 0.5)) * DIST; // px / frame
  const skew = clamp(-v * 0.075, -16, 9);
  const blur = Math.min(14, Math.abs(v) * 0.08);

  // plot geometry
  const PX = LEFT + 4, PY = 700, PW = 900, PH = 220;
  const SPAN = 48;
  const px = (t: number) => PX + (t / SPAN) * PW;
  const py = (x: number) => PY + PH - ((x + 1) / (1 + 0.32)) * PH; // -1 at bottom, +0.32 at top
  const tNow = Math.min(SPAN, f);
  const pts: string[] = [];
  for (let t = 0; t <= tNow; t += 0.5) pts.push(`${px(t).toFixed(1)},${py(spring(t)).toFixed(1)}`);
  const plotIn = ramp(f, 2, 12, EASE.out);
  const peakOn = ramp(f, PEAK_T, 8, EASE.snappy);
  const settleOn = ramp(f, SETTLE_T, 8, EASE.snappy);
  const overPx = Math.round(PEAK * DIST);
  const maxReach = Math.max(0, ...Array.from({ length: Math.min(f, 40) + 1 }, (_, t) => spring(t))) * DIST;

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translate(${shakeX.toFixed(2)}px, ${shakeY.toFixed(2)}px) scale(${push.toFixed(4)})`, transformOrigin: `${T}px ${TOP + BASE}px` }}>
        <Caption text="Go too far. Then settle." start={10} color={C.ink} />

        {/* target hairline + label */}
        <div style={{ position: 'absolute', left: T, top: TOP - 56, width: 0, height: SIZE + 70, borderLeft: `1.5px dashed ${alpha(C.ink, 0.35)}` }} />
        <div style={{ position: 'absolute', left: T + 10, top: TOP + SIZE - 4, ...mono(20, 600, 0.14), color: g.dim }}>TARGET</div>

        {/* overshoot dimension line (appears once the peak is reached) */}
        {maxReach > 2 && (
          <div style={{ position: 'absolute', left: T, top: TOP - 22, width: maxReach, height: 1.5, background: C.ink, opacity: 0.8 }}>
            <div style={{ position: 'absolute', right: -1, top: -7, width: 1.5, height: 16, background: C.ink }} />
            <div style={{ position: 'absolute', left: 0, right: 0, top: -38, textAlign: 'center', ...mono(24, 620, 0.04), color: C.ink, opacity: peakOn }}>{`+${overPx} px`}</div>
          </div>
        )}

        {/* the word: every letter on the same spring, a little behind the one in front */}
        <svg width={0} height={0} style={{ position: 'absolute' }}>
          <filter id="os-blur" x="-20%" y="0" width="140%" height="100%"><feGaussianBlur stdDeviation={`${blur.toFixed(2)} 0`} /></filter>
        </svg>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, filter: blur > 0.6 ? 'url(#os-blur)' : undefined }}>
          {letters.map((ch, i) => {
            const x = spring(f - (n - 1 - i) * LAG) * DIST;
            return (
              <div key={i} style={{ position: 'absolute', left: LEFT + xs[i], top: TOP, ...ST, color: C.ink, transform: `translateX(${x.toFixed(2)}px) skewX(${skew.toFixed(2)}deg)`, transformOrigin: `0 ${BASE}px` }}>{ch}</div>
            );
          })}
        </div>
        <Dot x={dotX} y={dotY} d={R * 2} color={C.signal} />

        {/* live plot of x(t) */}
        <div style={{ opacity: plotIn }}>
          <div style={{ position: 'absolute', left: PX, top: PY - 44, ...mono(20, 600, 0.12), color: g.dim }}>POSITION × TIME  ·  ζ 0.48  ω 0.36 rad/f</div>
          <div style={{ position: 'absolute', left: PX, top: PY - 10, width: PW, height: 1.5, background: g.line }} />
          <div style={{ position: 'absolute', left: PX, top: py(0), width: PW, height: 0, borderTop: `1.5px dashed ${alpha(C.ink, 0.35)}` }} />
          <div style={{ position: 'absolute', left: PX + PW + 12, top: py(0) - 12, ...mono(18, 600, 0.1), color: g.dim }}>TARGET</div>
          {[0, 12, 24, 36, 48].map((t) => (
            <div key={t} style={{ position: 'absolute', left: px(t) - 20, width: 40, top: PY + PH + 12, textAlign: 'center', ...mono(16), color: g.dim }}>{t}</div>
          ))}
          <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
            <polyline points={pts.join(' ')} fill="none" stroke={C.ink} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
            {f < SPAN + 8 && <circle cx={px(tNow)} cy={py(spring(tNow))} r={6} fill={C.ink} />}
            {f >= PEAK_T && <circle cx={px(PEAK_T)} cy={py(PEAK)} r={7} fill="none" stroke={C.ink} strokeWidth={2} opacity={peakOn} />}
            {f >= SETTLE_T && <line x1={px(SETTLE_T)} x2={px(SETTLE_T)} y1={py(0) - 16} y2={PY + PH} stroke={C.ink} strokeWidth={1.5} opacity={settleOn} />}
          </svg>
          <div style={{ position: 'absolute', left: px(PEAK_T) + 14, top: py(PEAK) - 34, ...mono(22, 640, 0.06), color: C.ink, opacity: peakOn }}>{`PEAK +${Math.round(PEAK * 100)}%  f${Math.round(PEAK_T)}`}</div>
          <div style={{ position: 'absolute', left: px(SETTLE_T) + 10, top: PY + PH - 30, ...mono(22, 640, 0.06), color: C.ink, opacity: settleOn }}>{`SETTLED  f${SETTLE_T}`}</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

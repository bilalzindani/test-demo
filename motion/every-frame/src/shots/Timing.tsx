// 06 TIMING — the same move twice. First on threes (a new drawing every 3 frames, onion skins left behind,
// sakuga hold-and-snap), then a 2-frame impact frame (whole-frame hit #2), then on ones: 30 drawings a second,
// smeared along its velocity. Two timing charts underneath show the spacing an animator would draw.
// Grammar: video-shotcraft sakuga (on-3s / on-1s, impact frame); lemo: same subject, different treatment.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, mono, alpha } from '../lib/tokens';
import { EASE, clamp01, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { Caption, Reveal } from '../components/Caption';

const L = lf(72);
export const TA = { x: 330, y: 640 };
export const TB = { x: 1590, y: 640 };
const ARC = 300;
const DUR = 30;
const S3 = L(72.5);
const IMPACT = L(76);
const S1 = IMPACT + 3;
const D = 44;

const pos = (t: number) => {
  const e = EASE.smooth(clamp01(t / DUR));
  return { x: mix(TA.x, TB.x, e), y: TA.y - ARC * 4 * e * (1 - e) };
};

const Chart: React.FC<{ y: number; label: string; ticks: number[]; total: number; on: number; g: typeof GROUND.bone }> = ({ y, label, ticks, total, on, g }) => (
  <div style={{ opacity: on }}>
    <div style={{ position: 'absolute', left: 154, top: y - 14, ...mono(22, 620, 0.1), color: g.fg }}>{label}</div>
    <div style={{ position: 'absolute', left: TA.x, top: y, width: TB.x - TA.x, height: 1.5, background: g.line }} />
    {ticks.map((x, i) => (
      <div key={i} style={{ position: 'absolute', left: x - 1, top: y - 12, width: 2, height: 25, background: i === 0 || i === total - 1 ? C.ink : alpha(C.ink, 0.75) }} />
    ))}
    <div style={{ position: 'absolute', left: TB.x + 24, top: y - 14, ...mono(22, 560, 0.06), color: g.dim }}>{`${ticks.length.toString().padStart(2, '0')} DRAWINGS`}</div>
  </div>
);

export const Timing: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.bone;
  const phase3 = f < IMPACT;
  const t3 = Math.max(0, Math.floor((f - S3) / 3) * 3); // held on threes
  const t1 = Math.max(0, f - S1);
  const p = phase3 ? pos(t3) : pos(t1);

  // on ones: smear along velocity
  const a = pos(t1 - 0.5), b = pos(t1 + 0.5);
  const vx = b.x - a.x, vy = b.y - a.y;
  const speed = phase3 ? 0 : Math.hypot(vx, vy);
  const ang = (Math.atan2(vy, vx) * 180) / Math.PI;
  const stretch = 1 + Math.min(0.9, speed / 70);

  const drawings3 = Array.from({ length: DUR / 3 + 1 }, (_, k) => k * 3).filter((t) => f >= S3 + t);
  const drawings1 = Array.from({ length: DUR + 1 }, (_, k) => k).filter((t) => f >= S1 + t);
  const impact = f === IMPACT || f === IMPACT + 1;

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <Caption text="Same move. Different soul." start={4} color={C.ink} />
      <Reveal start={10} out={IMPACT - 10} style={{ position: 'absolute', left: 154, top: 250, ...mono(34, 640, 0.12), color: C.ink }}>ON THREES  ·  10 DRAWINGS / SEC</Reveal>
      <Reveal start={IMPACT + 3} style={{ position: 'absolute', left: 154, top: 250, ...mono(34, 640, 0.12), color: C.ink }}>ON ONES  ·  30 DRAWINGS / SEC</Reveal>

      {/* the path, faint */}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <path d={Array.from({ length: 61 }, (_, i) => { const q = pos((i / 60) * DUR); return `${i ? 'L' : 'M'}${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' ')}
          fill="none" stroke={alpha(C.ink, 0.16)} strokeWidth={1.5} strokeDasharray="4 8" opacity={ramp(f, 2, 12, EASE.out)} />
      </svg>
      {/* onion skins (threes only) */}
      {phase3 && drawings3.slice(0, -1).map((t) => {
        const q = pos(t);
        return <div key={t} style={{ position: 'absolute', left: q.x - D / 2, top: q.y - D / 2, width: D, height: D, borderRadius: '50%', border: `2px solid ${alpha(C.signal, 0.55)}` }} />;
      })}
      {/* on ones: a short trace */}
      {!phase3 && f < S1 + DUR + 6 && [6, 5, 4, 3, 2, 1].map((k) => {
        const q = pos(t1 - k);
        if (t1 - k < 0) return null;
        return <div key={k} style={{ position: 'absolute', left: q.x - D / 2, top: q.y - D / 2, width: D, height: D, borderRadius: '50%', background: C.signal, opacity: 0.06 * (7 - k) * (speed > 2 ? 1 : 0) }} />;
      })}
      {/* the dot */}
      <div style={{ position: 'absolute', left: p.x - D / 2, top: p.y - D / 2, width: D, height: D, borderRadius: '50%', background: C.signal, transform: `rotate(${ang.toFixed(2)}deg) scale(${stretch.toFixed(3)}, ${(1 / Math.sqrt(stretch)).toFixed(3)})` }} />

      {/* timing charts */}
      <Chart y={860} label="ON 3s" ticks={drawings3.map((t) => pos(t).x)} total={DUR / 3 + 1} on={ramp(f, 6, 12, EASE.out)} g={g} />
      <Chart y={940} label="ON 1s" ticks={drawings1.map((t) => pos(t).x)} total={DUR + 1} on={ramp(f, IMPACT + 2, 10, EASE.out)} g={g} />

      {/* impact frame: two drawings, negative then positive */}
      {impact && (
        <AbsoluteFill style={{ background: C.ink }}>
          <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
            {Array.from({ length: 36 }, (_, i) => {
              const th = (i / 36) * Math.PI * 2 + (f === IMPACT ? 0 : 0.087);
              const w = 0.022 + 0.018 * ((i * 7) % 5) / 5;
              const r0 = f === IMPACT ? 430 : 470, r1 = 1500;
              const pts = [[r0, 0], [r1, -w], [r1, w]].map(([r, dt]) => `${(960 + r * Math.cos(th + dt)).toFixed(1)},${(540 + r * Math.sin(th + dt)).toFixed(1)}`).join(' ');
              return <polygon key={i} points={pts} fill={f === IMPACT ? C.bone : C.signal} />;
            })}
            {f === IMPACT ? <circle cx={960} cy={540} r={380} fill={C.signal} /> : <circle cx={960} cy={540} r={400} fill="none" stroke={C.bone} strokeWidth={34} />}
          </svg>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

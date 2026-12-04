// 06 TIMING — the same move twice. First on threes (a new drawing every 3 frames, pencil onion skins left
// behind, sakuga hold-and-snap), then a 2-frame impact frame (whole-frame hit #2), then on ones: 30 drawings
// a second, smeared along its velocity. Underneath, the timing charts an animator pencils on the drawing.
// Grammar: video-shotcraft sakuga (on-3s / on-1s, impact frame); lemo: same subject, different treatment.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, alpha } from '../lib/tokens';
import { EASE, clamp01, hash, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { Caption, Dot, Hand, Sheet, Stroke, roughLine, wobblyCircle } from '../components/hand';

const L = lf(72);
export const TA = { x: 330, y: 640 };
export const TB = { x: 1590, y: 640 };
const ARC = 300;
const DUR = 30;
const S3 = L(72.5);
const IMPACT = L(76);
const S1 = IMPACT + 3;
const D = 46;

const pos = (t: number) => {
  const e = EASE.smooth(clamp01(t / DUR));
  return { x: mix(TA.x, TB.x, e), y: TA.y - ARC * 4 * e * (1 - e) };
};

const Chart: React.FC<{ y: number; label: string; ticks: number[]; total: number; on: number; seed: number; start: number }> = ({ y, label, ticks, total, on, seed, start }) => (
  <div style={{ opacity: on }}>
    <Hand text={label} x={154} y={y - 30} color={C.blue} size={44} wght={700} start={start} seed={seed} />
    <Sheet>
      <Stroke d={roughLine(TA.x, y, TB.x, y + 3, seed, 0.003, 0.6)} color={alpha(C.graphite, 0.35)} w={2.2} />
      {ticks.map((x, i) => {
        const big = i === 0 || i === total - 1;
        return <Stroke key={i} d={roughLine(x, y - (big ? 18 : 12), x + (hash(seed + i) - 0.5) * 3, y + (big ? 18 : 12), seed + 10 + i, 0.05, 0.2)} color={big ? C.graphite : alpha(C.graphite, 0.8)} w={big ? 3 : 2.2} />;
      })}
    </Sheet>
    <Hand text={`${ticks.length} drawings`} x={TB.x + 30} y={y - 26} color={alpha(C.graphite, 0.62)} size={38} start={start} seed={seed + 3} />
  </div>
);

export const Timing: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.cream;
  const phase3 = f < IMPACT;
  const t3 = Math.max(0, Math.floor((f - S3) / 3) * 3);
  const t1 = Math.max(0, f - S1);
  const p = phase3 ? pos(t3) : pos(t1);

  const a = pos(t1 - 0.5), b = pos(t1 + 0.5);
  const vx = b.x - a.x, vy = b.y - a.y;
  const speed = phase3 ? 0 : Math.hypot(vx, vy);
  const ang = (Math.atan2(vy, vx) * 180) / Math.PI;
  const stretch = 1 + Math.min(0.9, speed / 70);

  const drawings3 = Array.from({ length: DUR / 3 + 1 }, (_, k) => k * 3).filter((t) => f >= S3 + t);
  const drawings1 = Array.from({ length: DUR + 1 }, (_, k) => k).filter((t) => f >= S1 + t);
  const impact = f === IMPACT || f === IMPACT + 1;
  const path = Array.from({ length: 61 }, (_, i) => { const q = pos((i / 60) * DUR); return `${i ? 'L' : 'M'}${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' ');

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <Caption text="Same move. Different soul." start={4} color={C.graphite} />
      {f < IMPACT && <Hand text="on threes — 10 drawings a second" x={154} y={242} color={C.blue} size={52} wght={680} start={10} cpf={0.45} out={IMPACT - 10} seed={220} />}
      {f >= IMPACT + 3 && <Hand text="on ones — 30 drawings a second!" x={154} y={242} color={C.blue} size={52} wght={680} start={IMPACT + 3} cpf={0.45} seed={221} />}

      <Sheet>
        <path d={path} fill="none" stroke={alpha(C.graphite, 0.22)} strokeWidth={2} strokeDasharray="6 10" strokeLinecap="round" opacity={ramp(f, 2, 12, EASE.out)} />
        {phase3 && drawings3.slice(0, -1).map((t) => {
          const q = pos(t);
          return <Stroke key={t} d={wobblyCircle(q.x, q.y, D / 2, 230 + t)} color={alpha(C.pink, 0.7)} w={2.6} />;
        })}
        {!phase3 && f < S1 + DUR + 6 && speed > 2 && [6, 5, 4, 3, 2, 1].map((k) => {
          if (t1 - k < 0) return null;
          const q = pos(t1 - k);
          return <circle key={k} cx={q.x} cy={q.y} r={D / 2} fill={C.pink} opacity={0.06 * (7 - k)} />;
        })}
      </Sheet>
      <div style={{ position: 'absolute', left: p.x, top: p.y, width: 0, height: 0, transform: `rotate(${ang.toFixed(2)}deg) scale(${stretch.toFixed(3)}, ${(1 / Math.sqrt(stretch)).toFixed(3)})` }}>
        <Dot x={0} y={0} d={D} rot={-ang} />
      </div>

      <Chart y={872} label="on 3s" ticks={drawings3.map((t) => pos(t).x)} total={DUR / 3 + 1} on={ramp(f, 6, 12, EASE.out)} seed={240} start={6} />
      <Chart y={962} label="on 1s" ticks={drawings1.map((t) => pos(t).x)} total={DUR + 1} on={ramp(f, IMPACT + 2, 10, EASE.out)} seed={280} start={IMPACT + 2} />

      {/* impact frame: two drawings, a full flood each */}
      {impact && (
        <AbsoluteFill style={{ background: f === IMPACT ? C.blue : C.pink }}>
          <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
            {Array.from({ length: 30 }, (_, i) => {
              const th = (i / 30) * Math.PI * 2 + (f === IMPACT ? 0 : 0.1) + (hash(i) - 0.5) * 0.08;
              const w = 0.025 + 0.025 * hash(i * 7 + 1);
              const r0 = (f === IMPACT ? 420 : 470) + hash(i * 3) * 60, r1 = 1500;
              const pts = [[r0, 0], [r1, -w], [r1, w]].map(([r, dt]) => `${(960 + r * Math.cos(th + dt)).toFixed(1)},${(540 + r * Math.sin(th + dt)).toFixed(1)}`).join(' ');
              return <polygon key={i} points={pts} fill={f === IMPACT ? C.yellow : C.paper} />;
            })}
            {f === IMPACT ? <circle cx={960} cy={540} r={380} fill={C.pink} /> : <circle cx={960} cy={540} r={400} fill="none" stroke={C.blue} strokeWidth={40} />}
          </svg>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

// PROLOGUE — "This is movement." / "This is motion."
// A single keyframe dot travels between two keyframes. First with linear interpolation:
// evenly spaced onion-skin ghosts, every gap the same number, a caption that just pops on.
// Rewind. A graph-editor curve bends from linear into cubic-bezier(.16,1,.3,1). On the first
// downbeat of the music the same dot launches on that curve: the ghosts bunch up toward the
// landing, the gap numbers fall, the caption arrives with care.
// Shot grammar borrowed: speed-ramp-freeze (annotate the frame), blur-slide (caption),
// draw-svg-trace (curve draw-on).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, serifItalic, alpha } from '../lib/tokens';
import { EASE, bezier, clamp01, mix, ramp } from '../lib/ease';
import { bf } from '../lib/timeline';

export const X0 = 300;
export const X1 = 1620;
export const TY = 700;
export const DOT = 44;

const LIN0 = bf(1);
const LIN1 = bf(8);
const REW0 = bf(10);
const REW1 = bf(12);
const GRAPH0 = bf(12);
const MORPH0 = bf(13) + 6;
const MORPH1 = bf(15) + 6;
const LAUNCH = bf(16);
const LAUNCH_DUR = bf(20) - bf(16);
const EXIT0 = bf(22);

const SIG = bezier(0.16, 1, 0.3, 1);

// dot x over time (global frame, prologue starts at 0)
const dotX = (f: number) => {
  if (f < LIN0) return X0;
  if (f < LIN1) return mix(X0, X1, (f - LIN0) / (LIN1 - LIN0));
  if (f < REW0 + 2) return X1;
  if (f < LAUNCH) return mix(X1, X0, ramp(f, REW0 + 2, 22, EASE.smooth));
  return mix(X0, X1, SIG(clamp01((f - LAUNCH) / LAUNCH_DUR)));
};

const linGhosts = Array.from({ length: 17 }, (_, k) => LIN0 + 6 * k).filter((t) => t <= LIN1);
const easeGhosts = Array.from({ length: 14 }, (_, k) => LAUNCH + 4 * k);

const lerpColor = (a: string, b: string, t: number) => {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(mix((pa >> s) & 255, (pb >> s) & 255, t));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

// One row of onion-skin ghosts with the spacing between them written underneath.
const GhostRow: React.FC<{
  f: number; times: number[]; y: number; color: string; filled: boolean; numColor: string; exit: number; labelsOn: number;
}> = ({ f, times, y, color, filled, numColor, exit, labelsOn }) => {
  const xs = times.map((t) => dotX(t));
  return (
    <>
      {times.map((t, i) => {
        if (f < t) return null;
        const born = ramp(f, t, 6, EASE.out);
        const gone = 1 - ramp(f, EXIT0 + 2 + i * 1.2, 9, EASE.exit);
        const s = (0.6 + 0.4 * born) * gone * (1 - exit * 0);
        if (s <= 0.01) return null;
        return (
          <div key={i} style={{
            position: 'absolute', left: xs[i] - DOT / 2, top: y - DOT / 2, width: DOT, height: DOT, borderRadius: '50%',
            boxSizing: 'border-box', border: filled ? 'none' : `2px solid ${color}`, background: filled ? color : 'transparent',
            transform: `scale(${s.toFixed(3)})`, opacity: born,
          }} />
        );
      })}
      {times.slice(1).map((t, i) => {
        if (f < t + 2) return null;
        const gap = xs[i + 1] - xs[i];
        if (gap < 20) return null;
        const op = ramp(f, t + 2, 8, EASE.out) * labelsOn * (1 - ramp(f, EXIT0 + i * 1.2, 8, EASE.exit));
        const l0 = xs[i] + 6, l1 = xs[i + 1] - 6;
        return (
          <React.Fragment key={`n${i}`}>
            <div style={{ position: 'absolute', left: l0, width: Math.max(0, l1 - l0), top: y + 34, height: 1.5, background: numColor, opacity: op * 0.55 }} />
            <div style={{
              position: 'absolute', left: (xs[i] + xs[i + 1]) / 2 - 40, width: 80, top: y + 42, textAlign: 'center',
              ...mono(17, 500, 0.02), color: numColor, opacity: op,
            }}>{Math.round(gap)}</div>
          </React.Fragment>
        );
      })}
    </>
  );
};

const Diamond: React.FC<{ x: number; y: number; color: string; s: number; fill?: string }> = ({ x, y, color, s, fill }) => (
  <div style={{
    position: 'absolute', left: x - 10, top: y - 10, width: 20, height: 20, boxSizing: 'border-box',
    border: `2px solid ${color}`, background: fill ?? GROUND.ink.bg, transform: `rotate(45deg) scale(${s})`,
  }} />
);

export const Prologue: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.ink;

  // ── chrome of the stage ────────────────────────────────────────
  const trackIn = ramp(f, 0, 16, EASE.out);
  const trackOut = ramp(f, EXIT0 + 6, 18, EASE.smooth); // retracts toward the dot (right)
  const keysIn = ramp(f, 8, 10, EASE.overshoot);
  const keysOut = 1 - ramp(f, EXIT0 + 4, 10, EASE.exit);

  // previous take (linear) slides down into a second row on rewind
  const demote = ramp(f, REW0, 18, EASE.smooth);
  const linRowY = TY + 120 * demote;
  const linColor = alpha(C.bone, mix(0.55, 0.32, demote));

  // dot
  const x = dotX(f);
  const launched = f >= LAUNCH;
  const dotColor = launched ? C.signal : C.bone;
  const dotIn = ramp(f, 6, 10, EASE.overshoot);
  const trail = Array.from({ length: 7 }, (_, i) => dotX(f - (i + 1) / 12));

  // captions
  const movementChars = 'This is movement.';
  const flatOn = f >= bf(2);
  const typed = f < REW0 ? movementChars.length : Math.max(0, movementChars.length - Math.floor((f - REW0) / 1.1));
  const capOut = ramp(f, EXIT0, 12, EASE.exit);
  const word = (start: number) => {
    const p = ramp(f, start, 18, EASE.snappy);
    return {
      display: 'inline-block', opacity: p * (1 - capOut),
      filter: `blur(${((1 - p) * 16 + capOut * 10).toFixed(2)}px)`,
      transform: `translateY(${((1 - p) * 0.38 - capOut * 0.12).toFixed(3)}em)`,
    } as React.CSSProperties;
  };

  // graph editor
  const GX = 1180, GY = 600, GS = 340; // origin bottom-left, size
  const graphIn = ramp(f, GRAPH0, 12, EASE.snappy);
  const graphOut = ramp(f, EXIT0, 14, EASE.exit);
  const graphOp = graphIn * (1 - graphOut);
  const diag = ramp(f, GRAPH0 + 4, 14, EASE.smooth);
  const m = ramp(f, MORPH0, MORPH1 - MORPH0, EASE.smooth);
  const p1 = [mix(1 / 3, 0.16, m), mix(1 / 3, 1, m)];
  const p2 = [mix(2 / 3, 0.3, m), mix(2 / 3, 1, m)];
  const P = (u: number, v: number) => [GX + u * GS, GY - v * GS];
  const [a0x, a0y] = P(0, 0), [a1x, a1y] = P(p1[0], p1[1]), [a2x, a2y] = P(p2[0], p2[1]), [a3x, a3y] = P(1, 1);
  const curveColor = lerpColor('#8d877c', C.signal, m);
  const curvePath = `M${a0x} ${a0y} C${a1x} ${a1y} ${a2x} ${a2y} ${a3x} ${a3y}`;
  const handlesOp = ramp(f, MORPH0 - 4, 8, EASE.out);
  const head = launched ? clamp01((f - LAUNCH) / LAUNCH_DUR) : -1;
  const [hx, hy] = head >= 0 ? P(head, SIG(head)) : [0, 0];
  const fmt = (n: number) => n.toFixed(2);
  const label = f < MORPH0 - 4 ? 'linear' : `cubic-bezier(${fmt(p1[0])}, ${fmt(p1[1])}, ${fmt(p2[0])}, ${fmt(p2[1])})`;

  // rewind indicator
  const rewOn = f >= REW0 && f < REW1 + 2 && Math.floor((f - REW0) / 4) % 2 === 0;

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      {/* track: hairline + frame ticks between the two keyframes */}
      <div style={{
        position: 'absolute', left: X0, top: TY - 1, width: X1 - X0, height: 2, background: g.line,
        transform: `scaleX(${(trackIn * (1 - trackOut)).toFixed(4)})`, transformOrigin: trackOut > 0 ? '100% 50%' : '50% 50%',
      }} />
      {Array.from({ length: 25 }, (_, i) => {
        const tx = X0 + ((X1 - X0) * i) / 24;
        const op = ramp(f, 4 + Math.abs(i - 12) * 0.6, 8, EASE.out) * (1 - ramp(f, EXIT0 + 6 + (24 - i) * 0.6, 8, EASE.exit));
        return <div key={i} style={{ position: 'absolute', left: tx - 1, top: TY + (i % 4 === 0 ? -12 : -6), width: 2, height: i % 4 === 0 ? 24 : 12, background: g.line, opacity: op }} />;
      })}
      <Diamond x={X0} y={TY} color={g.dim} s={keysIn * keysOut} />
      <Diamond x={X1} y={TY} color={g.dim} s={keysIn * keysOut} />
      <div style={{ position: 'absolute', left: X0 - 60, top: TY - 56, width: 120, textAlign: 'center', ...mono(18), color: g.dim, opacity: keysIn * keysOut * (1 - demote) }}>KEY 01</div>
      <div style={{ position: 'absolute', left: X1 - 60, top: TY - 56, width: 120, textAlign: 'center', ...mono(18), color: g.dim, opacity: keysIn * keysOut * (1 - demote) }}>KEY 02</div>

      {/* take 1: linear */}
      <GhostRow f={f} times={linGhosts} y={linRowY} color={linColor} filled={false} numColor={alpha(C.bone, mix(0.5, 0.36, demote))} exit={0} labelsOn={1} />
      <div style={{ position: 'absolute', left: X0 - 250, width: 200, textAlign: 'right', top: linRowY - 18, ...mono(32, 520, 0.04), color: alpha(C.bone, 0.5), opacity: demote * (1 - ramp(f, EXIT0, 10, EASE.exit)) }}>linear</div>

      {/* take 2: eased */}
      <GhostRow f={f} times={easeGhosts} y={TY} color={alpha(C.signal, 0.34)} filled numColor={alpha(C.signal, 0.85)} exit={0} labelsOn={1} />
      <div style={{ position: 'absolute', left: X0 - 250, width: 200, textAlign: 'right', top: TY - 18, ...mono(32, 600, 0.04), color: C.signal, opacity: ramp(f, LAUNCH, 10, EASE.out) * (1 - ramp(f, EXIT0, 10, EASE.exit)) }}>eased</div>

      {/* the dot (with sub-frame motion-blur samples) */}
      {trail.map((tx, i) => Math.abs(tx - x) > 2 && (
        <div key={i} style={{ position: 'absolute', left: tx - DOT / 2, top: TY - DOT / 2, width: DOT, height: DOT, borderRadius: '50%', background: dotColor, opacity: 0.16 * (1 - i / 8) }} />
      ))}
      <div style={{
        position: 'absolute', left: x - DOT / 2, top: TY - DOT / 2, width: DOT, height: DOT, borderRadius: '50%',
        background: dotColor, transform: `scale(${dotIn})`,
        boxShadow: launched ? `0 0 40px ${alpha(C.signal, 0.35)}` : undefined,
      }} />

      {/* caption 1: flat, unanimated on purpose */}
      {flatOn && f < REW1 && (
        <div style={{ position: 'absolute', left: X0, top: 318, ...archivo(88, 480, 100, -0.025), color: C.bone }}>
          {movementChars.slice(0, typed)}
          {f >= REW0 && <span style={{ display: 'inline-block', width: 5, height: 80, background: C.bone, marginLeft: 6, verticalAlign: '-10px' }} />}
        </div>
      )}
      {rewOn && (
        <div style={{ position: 'absolute', left: X0, top: 250, ...mono(32, 650, 0.16), color: C.signal }}>◀◀  REWIND</div>
      )}

      {/* caption 2: eased, word by word */}
      {f >= bf(18) && (
        <div style={{ position: 'absolute', left: X0, top: 300, display: 'flex', alignItems: 'baseline', gap: 26, color: C.bone }}>
          <span style={{ ...archivo(88, 480, 100, -0.025), ...word(bf(18)) }}>This</span>
          <span style={{ ...archivo(88, 480, 100, -0.025), ...word(bf(18) + 4) }}>is</span>
          <span style={{ ...serifItalic(120), color: C.signal, ...word(bf(18) + 8) }}>motion.</span>
        </div>
      )}

      {/* graph editor */}
      {graphOp > 0.001 && (
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0, opacity: graphOp, overflow: 'visible' }}>
          <g transform={`translate(${GX + GS / 2} ${GY - GS / 2}) scale(${mix(0.94, 1, graphIn) * mix(1, 0.96, graphOut)}) translate(${-(GX + GS / 2)} ${-(GY - GS / 2)})`}>
            {[0.25, 0.5, 0.75].map((q) => (
              <g key={q} stroke={g.line} strokeWidth={1} strokeDasharray="3 6">
                <line x1={GX + q * GS} y1={GY} x2={GX + q * GS} y2={GY - GS} />
                <line x1={GX} y1={GY - q * GS} x2={GX + GS} y2={GY - q * GS} />
              </g>
            ))}
            <path d={`M${GX} ${GY - GS} V${GY} H${GX + GS}`} fill="none" stroke={g.dim} strokeWidth={2} />
            <text x={GX} y={GY + 34} fill={g.dim} style={{ ...mono(17) }}>time →</text>
            <text x={GX - 16} y={GY - GS} fill={g.dim} textAnchor="end" style={{ ...mono(17) }}>value</text>
            {/* curve: draws on as a straight line, then bends */}
            <path d={curvePath} fill="none" stroke={curveColor} strokeWidth={4.5} strokeLinecap="round"
              strokeDasharray={1000} strokeDashoffset={1000 * (1 - diag)} />
            {/* bezier handles */}
            <g opacity={handlesOp}>
              <line x1={a0x} y1={a0y} x2={a1x} y2={a1y} stroke={alpha(C.bone, 0.55)} strokeWidth={1.5} />
              <line x1={a3x} y1={a3y} x2={a2x} y2={a2y} stroke={alpha(C.bone, 0.55)} strokeWidth={1.5} />
              <rect x={a1x - 8} y={a1y - 8} width={16} height={16} fill={C.ink} stroke={C.bone} strokeWidth={2} />
              <rect x={a2x - 8} y={a2y - 8} width={16} height={16} fill={C.ink} stroke={C.bone} strokeWidth={2} />
            </g>
            <circle cx={a0x} cy={a0y} r={6} fill={C.bone} opacity={diag > 0 ? 1 : 0} />
            <circle cx={a3x} cy={a3y} r={6} fill={C.bone} opacity={diag >= 1 ? 1 : 0} />
            {/* playhead riding the curve during the eased run */}
            {head >= 0 && (
              <g>
                <line x1={hx} y1={hy} x2={hx} y2={GY} stroke={alpha(C.signal, 0.6)} strokeWidth={1.5} strokeDasharray="4 5" />
                <line x1={hx} y1={hy} x2={GX} y2={hy} stroke={alpha(C.signal, 0.6)} strokeWidth={1.5} strokeDasharray="4 5" />
                <circle cx={hx} cy={hy} r={10} fill={C.signal} />
              </g>
            )}
          </g>
        </svg>
      )}
      {graphOp > 0.001 && (
        <div style={{ position: 'absolute', left: GX, top: GY - GS - 64, ...mono(24, 560, 0.02), color: m > 0.02 ? C.signal : g.dim, opacity: graphOp * ramp(f, GRAPH0 + 6, 10, EASE.out) }}>
          {label}
        </div>
      )}
    </AbsoluteFill>
  );
};

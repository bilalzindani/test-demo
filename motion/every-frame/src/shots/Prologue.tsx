// PROLOGUE — "This is movement." / "This is motion."
// A pencil sketch of a dot travels between two keys with linear interpolation: evenly spaced onion skins,
// every gap the same number, a note that just appears. Rewind (the note is rubbed out). A hand-drawn graph
// bends from linear into cubic-bezier(.16,1,.3,1). On the first downbeat the same dot is inked (pink, with
// a shine) and launches on that curve: the onion skins bunch up toward the landing, the gap numbers fall,
// "motion." pops on. Line first, colour second: the drawing comes alive when it is coloured in.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, alpha, display } from '../lib/tokens';
import { EASE, bezier, clamp01, mix, ramp } from '../lib/ease';
import { bf } from '../lib/timeline';
import { Dot, Hand, Sheet, Stroke, burstLines, roughArrow, roughLine, roughPoly, scribbleDisc, speedLines, wobblyCircle } from '../components/hand';

export const X0 = 300;
export const X1 = 1620;
export const TY = 700;
export const DOT = 46;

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

// One row of onion skins with the spacing between them written underneath.
const GhostRow: React.FC<{ f: number; times: number[]; y: number; pencil: boolean; numColor: string; seed: number }> = ({ f, times, y, pencil, numColor, seed }) => {
  const xs = times.map((t) => dotX(t));
  return (
    <>
      <Sheet>
        {times.map((t, i) => {
          if (f < t) return null;
          const born = ramp(f, t, 6, EASE.out);
          const gone = 1 - ramp(f, EXIT0 + 2 + i * 1.2, 9, EASE.exit);
          const s = (0.6 + 0.4 * born) * gone;
          if (s <= 0.01) return null;
          const rad = (DOT / 2) * s;
          return pencil
            ? <Stroke key={i} d={wobblyCircle(xs[i], y, rad, seed + i * 5)} color={alpha(C.graphite, 0.55)} w={2.2} opacity={born} />
            : (
              <g key={i} opacity={born}>
                <circle cx={xs[i]} cy={y} r={rad} fill={alpha(C.pink, 0.3)} />
                <Stroke d={wobblyCircle(xs[i], y, rad, seed + i * 5)} color={alpha(C.pink, 0.75)} w={2.4} />
              </g>
            );
        })}
        {times.slice(1).map((t, i) => {
          if (f < t + 2) return null;
          const gap = xs[i + 1] - xs[i];
          if (gap < 20) return null;
          const op = ramp(f, t + 2, 8, EASE.out) * (1 - ramp(f, EXIT0 + i * 1.2, 8, EASE.exit));
          return <Stroke key={`b${i}`} d={roughLine(xs[i] + 8, y + 36, xs[i + 1] - 8, y + 36, seed + i * 9, 0.03, 0.5)} color={numColor} w={1.8} opacity={op * 0.6} />;
        })}
      </Sheet>
      {times.slice(1).map((t, i) => {
        if (f < t + 2) return null;
        const gap = xs[i + 1] - xs[i];
        if (gap < 20) return null;
        const op = ramp(f, t + 2, 8, EASE.out) * (1 - ramp(f, EXIT0 + i * 1.2, 8, EASE.exit));
        return <Hand key={`n${i}`} text={String(Math.round(gap))} x={(xs[i] + xs[i + 1]) / 2} y={y + 40} align="center" color={numColor} size={30} wght={600} start={t + 2} seed={seed + i * 3} style={{ opacity: op }} />;
      })}
    </>
  );
};

export const Prologue: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.cream;

  // ── the stage, in pencil ───────────────────────────────────────
  const trackIn = ramp(f, 0, 16, EASE.out);
  const trackOut = ramp(f, EXIT0 + 6, 18, EASE.smooth); // rubbed out from the left, toward the dot
  const keysIn = ramp(f, 8, 10, EASE.out);
  const keysOut = 1 - ramp(f, EXIT0 + 4, 10, EASE.exit);

  // the previous take slides down into a second row on rewind
  const demote = ramp(f, REW0, 18, EASE.smooth);
  const linRowY = TY + 120 * demote;

  // dot
  const x = dotX(f);
  const launched = f >= LAUNCH;
  const dotIn = ramp(f, 6, 10, EASE.overshoot);
  const inked = launched ? 1 + 0.3 * Math.exp(-(f - LAUNCH) / 3) * Math.cos((f - LAUNCH) / 1.4) : 1;
  const v = dotX(f + 0.5) - dotX(f - 0.5);

  // captions
  const movementChars = 'This is movement.';
  const flatOn = f >= bf(2);
  const typed = f < REW0 ? movementChars.length : Math.max(0, movementChars.length - Math.floor((f - REW0) / 1.1));
  const capOut = ramp(f, EXIT0, 12, EASE.exit);
  const motionPop = ramp(f, bf(18) + 8, 14, EASE.overshoot);

  // graph, drawn by hand
  const GX = 1180, GY = 600, GS = 340;
  const graphIn = ramp(f, GRAPH0, 12, EASE.snappy);
  const graphOut = ramp(f, EXIT0, 14, EASE.exit);
  const graphOp = graphIn * (1 - graphOut);
  const diag = ramp(f, GRAPH0 + 4, 14, EASE.smooth);
  const m = ramp(f, MORPH0, MORPH1 - MORPH0, EASE.smooth);
  const p1 = [mix(1 / 3, 0.16, m), mix(1 / 3, 1, m)];
  const p2 = [mix(2 / 3, 0.3, m), mix(2 / 3, 1, m)];
  const P = (u: number, vv: number) => [GX + u * GS, GY - vv * GS];
  const [a0x, a0y] = P(0, 0), [a1x, a1y] = P(p1[0], p1[1]), [a2x, a2y] = P(p2[0], p2[1]), [a3x, a3y] = P(1, 1);
  const curveColor = lerpColor(C.graphite, C.pink, m);
  const curvePath = `M${a0x} ${a0y} C${a1x} ${a1y} ${a2x} ${a2y} ${a3x} ${a3y}`;
  const handlesOp = ramp(f, MORPH0 - 4, 8, EASE.out);
  const head = launched ? clamp01((f - LAUNCH) / LAUNCH_DUR) : -1;
  const [hx, hy] = head >= 0 ? P(head, SIG(head)) : [0, 0];
  const fmt = (n: number) => n.toFixed(2).replace(/^0/, '').replace(/\.?0+$/, '') || '0';
  const label = f < MORPH0 - 4 ? 'linear' : `cubic-bezier(${fmt(p1[0])}, ${fmt(p1[1])}, ${fmt(p2[0])}, ${fmt(p2[1])})`;

  const rewOn = f >= REW0 && f < REW1 + 2 && Math.floor((f - REW0) / 4) % 2 === 0;
  const rewArrow = roughArrow(X0 + 250, 228, X0 + 40, 236, 77, -0.25, 18);

  const diamond = (cx: number, cy: number, s: number, seed: number) => roughPoly([[cx, cy - s], [cx + s, cy], [cx, cy + s], [cx - s, cy]], seed);

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <Sheet>
        {/* the track and its frame ticks */}
        <Stroke d={roughLine(X0, TY, X1, TY, 4, 0.004, 0.8)} p={trackIn} a={trackOut} color={g.line} w={2.4} />
        {Array.from({ length: 25 }, (_, i) => {
          const tx = X0 + ((X1 - X0) * i) / 24;
          const op = ramp(f, 4 + Math.abs(i - 12) * 0.6, 8, EASE.out) * (1 - ramp(f, EXIT0 + 6 + (24 - i) * 0.6, 8, EASE.exit));
          const hgt = i % 4 === 0 ? 13 : 7;
          return <Stroke key={i} d={roughLine(tx, TY - hgt, tx, TY + hgt, 50 + i, 0.05, 0.3)} color={g.line} w={2} opacity={op} />;
        })}
        <g opacity={keysIn * keysOut}>
          <Stroke d={diamond(X0, TY, 13, 7)} color={g.dim} w={2.4} />
          <Stroke d={diamond(X1, TY, 13, 19)} color={g.dim} w={2.4} />
        </g>
      </Sheet>
      <Hand text="key 1" x={X0} y={TY - 82} align="center" color={g.dim} size={36} start={10} style={{ opacity: keysOut * (1 - demote) }} />
      <Hand text="key 2" x={X1} y={TY - 82} align="center" color={g.dim} size={36} start={12} style={{ opacity: keysOut * (1 - demote) }} />

      {/* take 1: linear, in pencil */}
      <GhostRow f={f} times={linGhosts} y={linRowY} pencil numColor={alpha(C.graphite, mix(0.62, 0.42, demote))} seed={100} />
      {demote > 0 && <Hand text="linear" x={X0 - 56} y={linRowY - 26} align="right" color={alpha(C.graphite, 0.55)} size={44} start={REW0} style={{ opacity: 1 - ramp(f, EXIT0, 10, EASE.exit) }} />}

      {/* take 2: eased, in ink */}
      <GhostRow f={f} times={easeGhosts} y={TY} pencil={false} numColor={C.blue} seed={300} />
      <Hand text="eased!" x={X0 - 56} y={TY - 28} align="right" color={C.blue} size={48} wght={700} start={LAUNCH} style={{ opacity: 1 - ramp(f, EXIT0, 10, EASE.exit) }} />

      {/* the dot: a pencil sketch until it is inked on the downbeat */}
      <Sheet>
        {launched && Math.abs(v) > 9 && speedLines(x, TY, v, 0, Math.min(150, Math.abs(v) * 2.2), 15, Math.floor(f / 2) * 3 + 1).map((d, i) => (
          <Stroke key={i} d={d} color={alpha(C.graphite, 0.6)} w={2.6} />
        ))}
        {!launched && (
          <g transform={`translate(${x} ${TY}) scale(${dotIn}) translate(${-x} ${-TY})`}>
            <Stroke d={scribbleDisc(x, TY, DOT / 2 - 4, 9, 7)} color={alpha(C.graphite, 0.32)} w={2.4} />
            <Stroke d={wobblyCircle(x, TY, DOT / 2, 13)} color={C.graphite} w={2.8} />
          </g>
        )}
      </Sheet>
      {launched && <Dot x={x} y={TY} d={DOT} sx={inked} sy={inked} />}
      {launched && f < LAUNCH + 8 && (
        <Sheet>{burstLines(X0, TY, 40, 70, 9, 5).map((d, i) => <Stroke key={i} d={d} color={C.pink} w={3.2} p={ramp(f, LAUNCH, 3, EASE.out)} a={ramp(f, LAUNCH + 3, 5, EASE.out)} />)}</Sheet>
      )}

      {/* note 1: flat, unanimated on purpose */}
      {flatOn && f < REW1 && typed > 0 && (
        <Hand text={movementChars.slice(0, typed)} x={X0} y={312} color={C.graphite} size={96} wght={460} start={-99} jitter={1.2} seed={41} />
      )}
      {rewOn && (
        <>
          <Hand text="rewind!" x={X0 + 270} y={196} color={C.blue} size={52} wght={700} start={-99} seed={17} />
          <Sheet><Stroke d={rewArrow.shaft} color={C.blue} w={3.4} /><Stroke d={rewArrow.head} color={C.blue} w={3.4} /></Sheet>
        </>
      )}

      {/* note 2: eased, and the word that is the dot's */}
      {f >= bf(18) && (
        <div style={{ opacity: 1 - capOut }}>
          <Hand text="This is" x={X0} y={312} color={C.graphite} size={96} wght={520} start={bf(18)} cpf={1} seed={41} />
          {motionPop > 0 && (
            <div style={{
              position: 'absolute', left: X0 + 318, top: 262, ...display(158, 800, -0.02, true), color: C.pink,
              textShadow: `5px 4px 0 ${C.yellow}`, transform: `rotate(-4deg) scale(${motionPop.toFixed(4)})`, transformOrigin: '30% 70%',
            }}>motion.</div>
          )}
        </div>
      )}

      {/* the graph */}
      {graphOp > 0.001 && (
        <Sheet style={{ opacity: graphOp }}>
          <g transform={`translate(${GX + GS / 2} ${GY - GS / 2}) scale(${mix(0.94, 1, graphIn) * mix(1, 0.96, graphOut)}) translate(${-(GX + GS / 2)} ${-(GY - GS / 2)})`}>
            {[0.25, 0.5, 0.75].map((q, i) => (
              <g key={q}>
                <Stroke d={roughLine(GX + q * GS, GY, GX + q * GS, GY - GS, 200 + i, 0.01, 0.4)} color={alpha(C.graphite, 0.13)} w={1.6} />
                <Stroke d={roughLine(GX, GY - q * GS, GX + GS, GY - q * GS, 210 + i, 0.01, 0.4)} color={alpha(C.graphite, 0.13)} w={1.6} />
              </g>
            ))}
            <Stroke d={roughLine(GX, GY + 6, GX, GY - GS - 20, 220, 0.01, 0.5)} color={g.dim} w={2.6} p={graphIn} />
            <Stroke d={roughLine(GX - 6, GY, GX + GS + 22, GY, 221, 0.01, 0.5)} color={g.dim} w={2.6} p={graphIn} />
            <Stroke d={`M${GX - 9} ${GY - GS - 6} L${GX} ${GY - GS - 22} L${GX + 9} ${GY - GS - 7}`} color={g.dim} w={2.6} p={graphIn} />
            <Stroke d={`M${GX + GS + 7} ${GY - 9} L${GX + GS + 22} ${GY} L${GX + GS + 7} ${GY + 9}`} color={g.dim} w={2.6} p={graphIn} />
            {/* the curve: drawn on as a straight line, then it bends */}
            <path d={curvePath} fill="none" stroke={curveColor} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray="1 2" strokeDashoffset={1 - diag} />
            <g opacity={handlesOp}>
              <Stroke d={roughLine(a0x, a0y, a1x, a1y, 230, 0.01, 0.3)} color={alpha(C.graphite, 0.6)} w={1.8} />
              <Stroke d={roughLine(a3x, a3y, a2x, a2y, 231, 0.01, 0.3)} color={alpha(C.graphite, 0.6)} w={1.8} />
              <Stroke d={roughPoly([[a1x - 8, a1y - 8], [a1x + 8, a1y - 8], [a1x + 8, a1y + 8], [a1x - 8, a1y + 8]], 232)} color={C.graphite} w={2.2} />
              <Stroke d={roughPoly([[a2x - 8, a2y - 8], [a2x + 8, a2y - 8], [a2x + 8, a2y + 8], [a2x - 8, a2y + 8]], 236)} color={C.graphite} w={2.2} />
            </g>
            {diag > 0 && <circle cx={a0x} cy={a0y} r={6} fill={C.graphite} />}
            {diag >= 1 && <circle cx={a3x} cy={a3y} r={6} fill={C.graphite} />}
            {head >= 0 && (
              <g>
                <Stroke d={roughLine(hx, hy, hx, GY, 240, 0, 0)} color={alpha(C.pink, 0.7)} w={2} />
                <Stroke d={roughLine(hx, hy, GX, hy, 241, 0, 0)} color={alpha(C.pink, 0.7)} w={2} />
                <circle cx={hx} cy={hy} r={11} fill={C.pink} />
              </g>
            )}
          </g>
        </Sheet>
      )}
      {graphOp > 0.001 && (
        <>
          <Hand text="time" x={GX + GS - 40} y={GY + 14} color={g.dim} size={34} start={GRAPH0 + 4} style={{ opacity: graphOp }} />
          <Hand text="value" x={GX - 20} y={GY - GS - 30} align="right" color={g.dim} size={34} start={GRAPH0 + 6} style={{ opacity: graphOp }} />
          <Hand text={label} x={GX} y={GY - GS - 92} color={m > 0.02 ? C.pink : C.graphite} size={44} wght={640} start={GRAPH0 + 6} cpf={0.5} seed={61} style={{ opacity: graphOp }} />
        </>
      )}
    </AbsoluteFill>
  );
};

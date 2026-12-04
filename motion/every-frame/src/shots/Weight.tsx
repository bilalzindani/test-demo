// 04 WEIGHT — the dot drops onto a dotless "ı" four times, one hit per beat. Each landing adds 200 to the
// word's weight axis (100 → 900) and kicks up a puff of pencil dust; each bounce is lower than the last.
// Heavier word, less bounce: mass told by timing. On the fourth hit it stops and stays as the tittle, exactly
// where Fraunces puts its own (geometry measured from the font). Setup for the ending: the dot on the i.
// Camera: a small tilt that follows the dot's height.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GLYPH, GROUND, alpha, display } from '../lib/tokens';
import { EASE, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { baseline, measure } from '../lib/measure';
import { Caption, Dot, Hand, Sheet, Stroke, burstLines, roughEllipse, roughLine, wobblyCircle } from '../components/hand';

const L = lf(56);
const SIZE = 330;
const LEFT = 150;
const TOP = 420;
const HITS = [L(57), L(58), L(59), L(60)];
const APEX = [230, 130, 60];
const WGHT = [100, 300, 500, 700, 900];
const DROP_FROM = 4;
const D = GLYPH.iDot[900][2] * SIZE;

// interpolate a per-weight table
const lerpW = (t: Record<number, number>, w: number) => {
  const lo = Math.max(100, Math.min(700, Math.floor((w - 100) / 200) * 200 + 100));
  return mix(t[lo], t[lo + 200], (w - lo) / 200);
};
const dotXAt = (w: number) => lerpW(Object.fromEntries(Object.entries(GLYPH.iDot).map(([k, v]) => [k, v[0]])), w);

export const Weight: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.cream;
  const hitsDone = HITS.filter((h) => f >= h).length;
  const lastHit = hitsDone ? HITS[hitsDone - 1] : -99;
  const since = f - lastHit;
  const wght = hitsDone ? mix(WGHT[hitsDone - 1], WGHT[hitsDone], ramp(since, 0, 3, EASE.snappy)) : WGHT[0];
  const ST = display(SIZE, wght, -0.02);
  const BASE = TOP + baseline(ST);
  const cx = LEFT + measure('we', ST).w + dotXAt(wght) * SIZE;
  const stemTop = BASE - lerpW(GLYPH.dotlessTop, wght) * SIZE;
  const tittleY = BASE - GLYPH.iDot[900][1] * SIZE;
  const contactY = stemTop - D / 2;

  const heightAt = (fr: number) => {
    if (fr < DROP_FROM) return contactY + 80;
    if (fr < HITS[0]) { const s = (fr - DROP_FROM) / (HITS[0] - DROP_FROM); return (contactY + 80) * (1 - s * s); }
    for (let k = 0; k < 3; k++) if (fr < HITS[k + 1]) { const s = (fr - HITS[k]) / (HITS[k + 1] - HITS[k]); return APEX[k] * 4 * s * (1 - s); }
    const s = (fr - HITS[3]) / 9;
    if (s < 1) return (contactY - tittleY) * s + 26 * 4 * s * (1 - s);
    return contactY - tittleY;
  };
  const h = heightAt(f);
  const y = contactY - h;
  const squashK = hitsDone && since < 7 ? Math.exp(-since / 2) * (0.25 + 0.1 * hitsDone) : 0;
  const sx = 1 + squashK, sy = 1 - squashK * 0.8;
  const wordSquash = hitsDone && since < 10 ? Math.exp(-since / 2.6) * 0.035 * hitsDone : 0;
  const tilt = -Math.max(0, h) * 0.05;

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translateY(${(-tilt).toFixed(2)}px)` }}>
        <Caption text="Weight is how it lands." start={4} color={C.graphite} />
        <div style={{ position: 'absolute', left: LEFT, top: TOP, ...ST, color: C.blue, textShadow: `${(3 + wght / 150).toFixed(1)}px ${(2.5 + wght / 180).toFixed(1)}px 0 ${C.yellow}`, transform: `scaleY(${(1 - wordSquash).toFixed(4)}) scaleX(${(1 + wordSquash * 0.4).toFixed(4)})`, transformOrigin: `0 ${BASE - TOP}px` }}>weıght</div>
        <Sheet>
          {/* apex ghosts: the bounce heights decay */}
          {APEX.map((a, k) => {
            const at = (HITS[k] + HITS[k + 1]) / 2;
            if (f < at) return null;
            return <Stroke key={k} d={wobblyCircle(cx + 34 * (k + 1), contactY - a, D / 2, 120 + k * 7)} color={alpha(C.pink, 0.8)} w={2.6} opacity={ramp(f, at, 6, EASE.out)} />;
          })}
          {/* dust: a puff and a few impact ticks on every landing */}
          {HITS.map((hf, k) => {
            const s = f - hf;
            if (s < 0 || s > 12) return null;
            const e = ramp(s, 0, 12, EASE.out);
            return (
              <g key={k} opacity={1 - ramp(s, 5, 7, EASE.linear)}>
                {[-1, 1].map((side) => [0, 1, 2].map((j) => (
                  <Stroke key={`${side}${j}`} d={wobblyCircle(cx + side * (D * 0.45 + 22 * j + 40 * e), stemTop - 6 - 8 * j * e, 8 + 5 * j * (0.6 + e), 140 + k * 9 + j)} color={alpha(C.graphite, 0.55)} w={2.2} />
                )))}
                {k < 3 && burstLines(cx, stemTop, D * 0.5, D * (0.9 + 0.2 * k), 7, 150 + k).filter((_, i) => i < 4).map((d, i) => <Stroke key={i} d={d} color={C.graphite} w={2.6} p={ramp(s, 0, 2, EASE.out)} a={ramp(s, 3, 4, EASE.out)} />)}
              </g>
            );
          })}
        </Sheet>
        {APEX.map((a, k) => {
          const at = (HITS[k] + HITS[k + 1]) / 2;
          if (f < at) return null;
          return <Hand key={k} text={`${a}`} x={cx + 34 * (k + 1) + D / 2 + 12} y={contactY - a - 22} color={g.dim} size={34} wght={620} start={Math.ceil(at)} seed={130 + k} />;
        })}
        <Dot x={cx} y={y} d={D} sx={sx} sy={sy} />

        {/* the weight ladder: crossed off as we climb it */}
        <Hand text="wght" x={LEFT + 4} y={888} color={g.dim} size={40} start={6} seed={160} />
        {WGHT.map((w, k) => {
          const x0 = LEFT + 150 + k * 128;
          return (
            <React.Fragment key={k}>
              <Hand text={String(w)} x={x0} y={884} color={k === hitsDone ? C.blue : k < hitsDone ? alpha(C.graphite, 0.4) : alpha(C.graphite, 0.32)} size={48} wght={k === hitsDone ? 700 : 560} start={8 + k} seed={170 + k} />
              <Sheet>
                {k < hitsDone && <Stroke d={roughLine(x0 - 6, 916, x0 + 74, 906, 180 + k, 0.03, 0.5)} p={ramp(f, HITS[k], 5, EASE.out)} color={alpha(C.graphite, 0.7)} w={2.6} />}
                {k === hitsDone && <Stroke d={roughEllipse(x0 + 34, 910, 58, 34, 190 + k)} p={ramp(f, k ? HITS[k - 1] + 1 : 8, 7, EASE.smooth)} color={C.blue} w={3} />}
              </Sheet>
            </React.Fragment>
          );
        })}
        <Hand text={`hit ${hitsDone} of 4`} x={LEFT + 830} y={888} color={g.dim} size={40} start={10} seed={200} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

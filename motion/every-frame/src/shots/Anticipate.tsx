// 02 ANTICIPATE — the word and its dot wind back across the riser: lean back, squash (the type is rubber),
// tighten, stretch tall, then tremble. On the drop the dot fires first and the word follows a frame later
// (follow-through), both leaving frame right at full stretch, trailing speed lines.
// Grammar: video-shotcraft EASE.anticip intent + slam-entrance timing; lemo: anticipation → action → follow-through.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, alpha, display } from '../lib/tokens';
import { EASE, clamp01, hash, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { baseline, measure } from '../lib/measure';
import { Caption, Dot, Hand, Sheet, Stroke, roughPoly, scribbleDisc, speedLines } from '../components/hand';

const L = lf(40);
const WORD = 'anticipate';
const SIZE = 224;
const LEFT = 150;
const TOP = 380;
const R = 20;
const REL = L(48) - 4; // release starts 4 frames before the drop downbeat

export const Anticipate: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.blue;
  const w = Math.pow(ramp(f, L(41), REL - L(41), EASE.linear), 1.7); // tension builds, faster at the end
  const rel = clamp01((f - REL) / 4);
  const relW = EASE.exit(clamp01((f - REL - 1) / 3)); // word lags the dot by one frame
  const relD = clamp01((f - REL) / 3);

  const squash = rel > 0 ? mix(0.72, 1.32, relW) : mix(1, 0.72, w); // horizontal scale
  const track = rel > 0 ? mix(-0.05, 0.02, relW) : mix(-0.02, -0.05, w);
  const skew = rel > 0 ? mix(14, -20, relW) : 14 * w;
  const scaleY = rel > 0 ? mix(1.1, 0.88, relW) : 1 + 0.1 * w;
  const tremble = f > L(47) && rel === 0 ? (hash(f * 1.7) - 0.5) * (2 + 6 * w) : 0;
  const pull = -120 * w;
  const tx = rel > 0 ? mix(pull, 2300, relW) : pull + tremble;

  const ST = display(SIZE, 900, track);
  const base = baseline(ST);
  const ww = measure(WORD, ST).w * squash;
  const dotRestX = LEFT + ww + 0.04 * SIZE + R;
  const dotX = rel > 0 ? mix(dotRestX + pull, 2500, relD) : dotRestX + pull + tremble * 1.4;
  const dotY = TOP + base - R;

  const uiOut = f >= REL ? 1 : 0;
  const meterOn = ramp(f, L(41), 10, EASE.out) * (1 - uiOut);
  const segs = 14;
  const filled = Math.round(w * segs);

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      {!uiOut && <Caption text="Pull back before you leap." start={3} color={C.paper} />}
      {rel > 0 && (
        <Sheet>
          {speedLines(LEFT + tx, TOP + base - SIZE * 0.25, 1, 0, 520, 46, 11 + f, 4).map((d, i) => <Stroke key={i} d={d} color={alpha(C.paper, 0.7)} w={4} />)}
          {speedLines(dotX, dotY, 1, 0, 420, 16, 31 + f, 3).map((d, i) => <Stroke key={`d${i}`} d={d} color={C.yellow} w={3.4} />)}
        </Sheet>
      )}
      <div style={{
        position: 'absolute', left: LEFT, top: TOP, ...ST, color: C.paper, textShadow: `7px 6px 0 ${C.yellow}`,
        transform: `translateX(${tx.toFixed(2)}px) skewX(${skew.toFixed(2)}deg) scale(${squash.toFixed(4)}, ${scaleY.toFixed(4)})`,
        transformOrigin: `0 ${base}px`,
      }}>{WORD}</div>
      <Dot x={dotX} y={dotY} d={R * 2} sx={rel > 0 ? 1.8 : 1 - 0.22 * w} sy={rel > 0 ? 0.6 : 1 + 0.25 * w} />

      {/* tension: boxes coloured in with a yellow pencil as it builds */}
      <div style={{ opacity: meterOn }}>
        <Hand text="tension" x={LEFT + 4} y={736} color={g.dim} size={44} start={L(41)} seed={33} />
        <Sheet>
          {Array.from({ length: segs }, (_, i) => {
            const x0 = LEFT + 6 + i * 44, y0 = 800;
            return (
              <g key={i}>
                {i < filled && <Stroke d={scribbleDisc(x0 + 17, y0 + 10, 15, 40 + i, 5)} color={C.yellow} w={5} />}
                <Stroke d={roughPoly([[x0, y0], [x0 + 34, y0], [x0 + 34, y0 + 20], [x0, y0 + 20]], 50 + i * 4)} color={i < filled ? C.yellow : g.line} w={2} />
              </g>
            );
          })}
        </Sheet>
        <Hand text={`pulled back ${Math.round(-pull)} px · squashed to ${Math.round(squash * 100)}% · leaning ${skew.toFixed(0)}°`} x={LEFT + 4} y={838} color={alpha(C.paper, 0.85)} size={42} start={L(41) + 4} cpf={0.3} seed={37} />
      </div>
    </AbsoluteFill>
  );
};

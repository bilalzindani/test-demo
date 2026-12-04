// OUTRO — "Don't just move it. Mean ıt." The dot steps aside, waits for its line, winds up and lands as the
// tittle of the dotless ı (the payoff planted in WEIGHT), exactly where Fraunces Italic puts its own. Then the
// camera pulls all the way back: this frame is one sheet of animation paper on the desk, the drawings we made
// laid out to its left, blank sheets to its right. A pink marker frame stays where the camera was; the row
// slides on by one, and a blank sheet stops inside it. The next one is yours.
// Lemo: an ending that echoes the opening (a dot on a line of frames → a sheet in a row of sheets), scale reveal.
import React from 'react';
import { AbsoluteFill, Freeze, useCurrentFrame } from 'remotion';
import { C, GLYPH, GROUND, alpha, display } from '../lib/tokens';
import { EASE, bezier, clamp01, hash, mix, ramp } from '../lib/ease';
import { lf, SHOTS, TOTAL } from '../lib/timeline';
import { baseline, measure } from '../lib/measure';
import { Dot, Hand, Sheet, Stroke, roughArrow, roughPoly } from '../components/hand';
import { Stagger } from './Stagger';
import { Anticipate } from './Anticipate';
import { Overshoot } from './Overshoot';
import { Weight } from './Weight';
import { Timing } from './Timing';
import { Hold } from './Hold';

const L = lf(100);
const SNAP = bezier(0.7, 0, 0.2, 1);
const S2 = 380;
const ST2 = display(S2, 800, -0.02, true);
const LEFT = 150;
const TOP1 = 262;
const TOP2 = 400;
const D0 = 48;
const WAIT = { x: 1560, y: 300 };
const LAND = L(103.5);
const LEAP = LAND - 10;
const PULL0 = L(106);
const PULL1 = L(108.6);
const S_END = 0.16;
const G = 260; // gap between sheets, full scale
const MARGIN = 150; // punched margin above each sheet
const ADV0 = PULL1 + 4;
const ADV1 = ADV0 + 7;

const CELLS: { C: React.FC; at: number; k: keyof typeof SHOTS }[] = [
  { C: Hold, at: 30, k: 'hold' },
  { C: Timing, at: 100, k: 'timing' },
  { C: Weight, at: 100, k: 'weight' },
  { C: Overshoot, at: 90, k: 'overshoot' },
  { C: Anticipate, at: 60, k: 'anticipate' },
  { C: Stagger, at: 90, k: 'stagger' },
];

// a sheet of animation paper's punched margin
const Punch: React.FC<{ under: string }> = ({ under }) => (
  <div style={{ position: 'absolute', left: 0, top: -MARGIN, width: 1920, height: MARGIN, background: C.paper }}>
    <div style={{ position: 'absolute', left: 943, top: 52, width: 34, height: 34, borderRadius: '50%', background: under }} />
    <div style={{ position: 'absolute', left: 264, top: 54, width: 112, height: 30, borderRadius: 15, background: under }} />
    <div style={{ position: 'absolute', left: 1544, top: 54, width: 112, height: 30, borderRadius: 15, background: under }} />
  </div>
);

export const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.cream;
  const globalF = SHOTS.outro.from + f;

  // tittle of the dotless ı, Fraunces Italic 800
  const base2 = baseline(ST2);
  const [idx, idy, idd] = GLYPH.iDotItalic800;
  const tx = LEFT + measure('Mean ', ST2).w + idx * S2;
  const ty = TOP2 + base2 - idy * S2;
  const DT = idd * S2;

  // dot: hit → step aside → hover → wind-up → leap → land → settle
  let x = 960, y = 540, sx = 1, sy = 1, d = D0;
  const aside = ramp(f, 3, 16, EASE.snappy);
  x = mix(960, WAIT.x, aside); y = mix(540, WAIT.y, aside);
  const hit = 1 + 0.35 * Math.exp(-f / 2.5);
  sx = sy = hit;
  if (f >= 19 && f < LEAP) { y += Math.sin(((f - 19) / 26) * Math.PI * 2) * 4; }
  const wind = ramp(f, LEAP - 6, 6, EASE.out) * (f < LEAP ? 1 : 0);
  if (wind > 0) { sx = 1 + 0.25 * wind; sy = 1 - 0.3 * wind; y += 10 * wind; }
  if (f >= LEAP) {
    const s = clamp01((f - LEAP) / (LAND - LEAP));
    const e = EASE.swift(s);
    x = mix(WAIT.x, tx, e);
    y = mix(WAIT.y + 10, ty, e) - 260 * 4 * s * (1 - s);
    d = mix(D0, DT, e);
    const st = f < LAND ? 0.25 * Math.sin(Math.PI * s) : 0;
    sx = 1 - st * 0.4; sy = 1 + st;
  }
  if (f >= LAND) {
    const k = f - LAND;
    const sq = 0.4 * Math.exp(-k / 1.8) * Math.cos(k * 0.9);
    x = tx; y = ty; d = DT; sx = 1 + sq; sy = 1 - sq * 0.8;
  }

  // the pull-back: exponential (constant perceived speed), in-out
  const pk = ramp(f, PULL0, PULL1 - PULL0, EASE.smooth);
  const s = Math.exp(Math.log(S_END) * pk);
  const adv = SNAP(clamp01((f - ADV0) / (ADV1 - ADV0)));
  const showRow = f >= PULL0 + 2;
  const stride = 1920 + G;
  const row = `translate(960px, 540px) scale(${s.toFixed(5)}) translate(${(-960 - adv * stride).toFixed(2)}px, -540px)`;
  const tilt = (i: number) => (i === 0 ? 0 : (hash(i * 13 + 5) - 0.5) * 3.2);
  const lift = (i: number) => (i === 0 ? 0 : (hash(i * 7 + 2) - 0.5) * 90);
  const cellStyle = (i: number): React.CSSProperties => ({
    position: 'absolute', left: i * stride, top: lift(i), width: 1920, height: 1080,
    transform: `rotate(${tilt(i).toFixed(2)}deg)`, transformOrigin: '50% 40%',
  });
  const num: React.CSSProperties = { position: 'absolute', top: 1080 + 90, width: 1920, textAlign: 'center' };

  const endIn = f >= PULL1 - 2;
  const gateW = 1920 * S_END + 34, gateH = (1080 + MARGIN) * S_END + 34;
  const gateX = 960 - gateW / 2, gateY = 540 - (1080 * S_END) / 2 - MARGIN * S_END - 17;
  const yourArrow = roughArrow(1360, 300, 960 + gateW / 2 + 16, gateY + 40, 91, -0.3, 22);

  return (
    <AbsoluteFill style={{ background: C.blueDeep, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, transform: row, transformOrigin: '0 0' }}>
        {showRow && (
          <>
            {CELLS.map(({ C: Comp, at, k }, n) => (
              <React.Fragment key={k}>
                <div style={cellStyle(-(n + 1))}>
                  <Punch under={C.blueDeep} />
                  <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}><Freeze frame={at}><Comp /></Freeze></div>
                </div>
                <Hand text={String(SHOTS[k].from + at).padStart(4, '0')} x={-(n + 1) * stride + 960} y={num.top as number} align="center" color={alpha(C.paper, 0.7)} size={190} wght={600} start={-99} seed={300 + n} />
              </React.Fragment>
            ))}
            {Array.from({ length: 8 }, (_, n) => n + 1).map((n) => (
              <React.Fragment key={n}>
                <div style={{ ...cellStyle(n), background: C.paper }}><Punch under={C.blueDeep} /></div>
                <Hand text={String(TOTAL + n - 1).padStart(4, '0')} x={n * stride + 960} y={num.top as number} align="center" color={alpha(C.paper, 0.3)} size={190} wght={600} start={-99} seed={320 + n} />
              </React.Fragment>
            ))}
            <Hand text={String(Math.min(globalF, TOTAL - 1)).padStart(4, '0')} x={960} y={num.top as number} align="center" color={C.paper} size={190} wght={700} start={-99} seed={340} />
          </>
        )}
        {/* this sheet */}
        <div style={{ ...cellStyle(0), background: g.bg, overflow: 'visible' }}>
          {showRow && <Punch under={C.blueDeep} />}
          <Hand text="Don't just move it." x={LEFT} y={TOP1} color={C.graphite} size={120} wght={600} start={L(100.5)} cpf={0.9} seed={350} rot={-1.5} />
          <div style={{ position: 'absolute', left: LEFT, top: TOP2, ...ST2, color: C.blue, textShadow: `9px 8px 0 ${C.yellow}` }}>
            {['Mean', 'ıt.'].map((wd, i) => {
              const p = ramp(f, L(102) + i * 6, 16, EASE.overshoot);
              return (
                <React.Fragment key={wd}>
                  {i > 0 && ' '}
                  <span style={{ display: 'inline-block', opacity: clamp01((f - L(102) - i * 6) / 3), transform: `translateY(${((1 - p) * 0.4).toFixed(3)}em) rotate(${((1 - p) * 8 - 1.2).toFixed(2)}deg)`, transformOrigin: '40% 85%' }}>{wd}</span>
                </React.Fragment>
              );
            })}
          </div>
          <Dot x={x} y={y} d={d} sx={sx} sy={sy} />
        </div>
      </div>

      {/* the marker frame stays where the camera was; the row runs through it */}
      {endIn && (
        <>
          <Sheet style={{ opacity: ramp(f, PULL1 - 2, 10, EASE.out) }}>
            <Stroke d={roughPoly([[gateX, gateY], [gateX + gateW, gateY], [gateX + gateW, gateY + gateH], [gateX, gateY + gateH]], 95)} p={ramp(f, PULL1 - 2, 12, EASE.smooth)} color={C.pink} w={6} />
            <Stroke d={yourArrow.shaft} p={ramp(f, ADV1 + 3, 8, EASE.smooth)} color={C.yellow} w={4.5} />
            <Stroke d={yourArrow.head} p={ramp(f, ADV1 + 10, 4, EASE.out)} color={C.yellow} w={4.5} />
          </Sheet>
          <div style={{ position: 'absolute', left: LEFT, top: 800, ...display(76, 800, -0.02), color: C.paper, textShadow: `5px 4px 0 ${C.pink}`, opacity: clamp01((f - PULL1 - 2) / 4) }}>Every frame is a decision.</div>
          <Hand text="study no. 1 · on motion design · 1,560 frames · 130 bpm" x={LEFT + 4} y={906} color={alpha(C.paper, 0.7)} size={44} start={PULL1 + 6} cpf={0.3} seed={360} />
          <Hand text="next frame: yours" x={1380} y={250} color={C.yellow} size={64} wght={700} start={ADV1 + 1} cpf={0.8} seed={370} rot={-4} />
        </>
      )}
    </AbsoluteFill>
  );
};

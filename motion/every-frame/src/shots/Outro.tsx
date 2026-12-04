// OUTRO — "Don't just move it. Mean ıt." The dot steps aside, waits for its line, winds up and lands as the
// tittle of the dotless ı (the payoff planted in WEIGHT). Then the camera pulls all the way back: this frame is
// one cell of a strip of film, the frames we made to its left, blank frames to its right. The gate stays; the
// claw pulls the strip on by one, and a blank frame stops in the gate. The next one is yours.
// Lemo: an ending that echoes the opening (a dot on a line of frames → a frame on a line of frames), scale reveal.
import React from 'react';
import { AbsoluteFill, Freeze, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, serifItalic, alpha } from '../lib/tokens';
import { EASE, bezier, clamp01, mix, ramp } from '../lib/ease';
import { lf, SHOTS, TOTAL } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Caption, Dot, Reveal } from '../components/Caption';
import { Stagger } from './Stagger';
import { Anticipate } from './Anticipate';
import { Overshoot } from './Overshoot';
import { Weight } from './Weight';
import { Timing } from './Timing';
import { Hold } from './Hold';

const L = lf(100);
const SNAP = bezier(0.7, 0, 0.2, 1);
const L1 = archivo(112, 800, 100, -0.035);
const S2 = 380;
const ST2 = serifItalic(S2);
const LEFT = 150;
const TOP1 = 300;
const TOP2 = 440;
const D0 = 48;
const DT = 40; // tittle size
const WAIT = { x: 1560, y: 300 };
const LAND = L(103.5);
const LEAP = LAND - 10;
const PULL0 = L(106);
const PULL1 = L(108.6);
const S_END = 0.16;
const G = 170; // gap between cells, full scale
const ADV0 = PULL1 + 4; // the claw pulls one frame on
const ADV1 = ADV0 + 7;

const CELLS: { C: React.FC; at: number; k: keyof typeof SHOTS }[] = [
  { C: Hold, at: 30, k: 'hold' },
  { C: Timing, at: 100, k: 'timing' },
  { C: Weight, at: 100, k: 'weight' },
  { C: Overshoot, at: 90, k: 'overshoot' },
  { C: Anticipate, at: 60, k: 'anticipate' },
  { C: Stagger, at: 90, k: 'stagger' },
];

export const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.ink;
  const globalF = SHOTS.outro.from + f;

  // tittle position of the dotless ı (Instrument Serif Italic: tittle centre at 0.2105 em, 0.6575 em)
  const penX = LEFT + measure('Mean', ST2).w + S2 * 0.26;
  const tx = penX + 0.2105 * S2;
  const ty = TOP2 + 0.84 * S2 - 0.6575 * S2;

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
  const shiftCells = adv; // strip moves one cell left
  const showStrip = f >= PULL0 + 2;
  const stride = 1920 + G;

  const cellStyle = (i: number): React.CSSProperties => ({
    position: 'absolute', left: i * stride, top: 0, width: 1920, height: 1080, overflow: 'hidden',
  });

  const strip = `translate(960px, 540px) scale(${s.toFixed(5)}) translate(${(-960 - shiftCells * stride).toFixed(2)}px, -540px)`;
  const holes = Array.from({ length: 70 }, (_, k) => -35 + k);

  const endIn = f >= PULL1 - 2;

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, transform: strip, transformOrigin: '0 0' }}>
        {showStrip && (
          <>
            {/* film base + perforations */}
            <div style={{ position: 'absolute', left: -12 * stride, top: -360, width: 25 * stride, height: 1800, background: '#1a1917' }} />
            {holes.map((k) => (
              <React.Fragment key={k}>
                <div style={{ position: 'absolute', left: k * (stride / 4) + 60, top: -270, width: 150, height: 190, borderRadius: 26, background: C.ink }} />
                <div style={{ position: 'absolute', left: k * (stride / 4) + 60, top: 1080 + 80, width: 150, height: 190, borderRadius: 26, background: C.ink }} />
              </React.Fragment>
            ))}
            {/* past frames (frozen) */}
            {CELLS.map(({ C: Comp, at, k }, n) => (
              <React.Fragment key={k}>
                <div style={cellStyle(-(n + 1))}>
                  <Freeze frame={at}><Comp /></Freeze>
                </div>
                <div style={{ position: 'absolute', left: -(n + 1) * stride, top: 1080 + 330, width: 1920, ...mono(150, 560, 0.06), color: g.dim }}>{String(SHOTS[k].from + at).padStart(4, '0')}</div>
              </React.Fragment>
            ))}
            {/* frames still to come */}
            {Array.from({ length: 8 }, (_, n) => n + 1).map((n) => (
              <React.Fragment key={n}>
                <div style={{ ...cellStyle(n), background: C.ink, boxShadow: `inset 0 0 0 6px ${alpha(C.bone, 0.06)}` }} />
                <div style={{ position: 'absolute', left: n * stride, top: 1080 + 330, width: 1920, ...mono(150, 560, 0.06), color: alpha(C.bone, 0.22) }}>{String(TOTAL + n).padStart(4, '0')}</div>
              </React.Fragment>
            ))}
            <div style={{ position: 'absolute', left: 0, top: 1080 + 330, width: 1920, ...mono(150, 640, 0.06), color: C.bone }}>{String(Math.min(globalF, TOTAL - 1)).padStart(4, '0')}</div>
          </>
        )}
        {/* this frame */}
        <div style={{ ...cellStyle(0), background: g.bg }}>
          <Caption text="Don't just move it." start={L(100.5)} each={16} gap={4} color={C.bone} left={LEFT} top={TOP1} size={112} style={L1} />
          <Caption text="Mean ıt." start={L(102)} each={20} gap={6} color={C.bone} left={LEFT} top={TOP2} size={S2} style={{ ...ST2 }} />
          <Dot x={x} y={y} d={d} color={C.signal} sx={sx} sy={sy} />
        </div>
      </div>

      {/* the gate stays where it is; the film runs through it */}
      {endIn && (
        <div style={{ position: 'absolute', left: 960 - (1920 * S_END) / 2 - 10, top: 540 - (1080 * S_END) / 2 - 10, width: 1920 * S_END + 20, height: 1080 * S_END + 20, border: `1.5px solid ${alpha(C.bone, 0.55)}`, opacity: ramp(f, PULL1 - 2, 10, EASE.out) }} />
      )}
      {endIn && (
        <>
          <Reveal start={PULL1 + 2} style={{ position: 'absolute', left: LEFT, top: 820, ...archivo(64, 800, 100, -0.03), color: C.bone }}>Every frame is a decision.</Reveal>
          <Reveal start={PULL1 + 6} style={{ position: 'absolute', left: LEFT + 2, top: 912, ...mono(32, 560, 0.08), color: g.dim }}>{'STUDY Nº 01  ·  ON MOTION DESIGN  ·  1,560 FRAMES  ·  130 BPM'}</Reveal>
          <Reveal start={ADV1 + 1} style={{ position: 'absolute', left: LEFT + 2, top: 200, ...mono(34, 600, 0.12), color: alpha(C.bone, 0.8) }}>NEXT FRAME: YOURS</Reveal>
        </>
      )}
    </AbsoluteFill>
  );
};

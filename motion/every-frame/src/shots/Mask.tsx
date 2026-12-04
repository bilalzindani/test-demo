// 05 MASK — signature shot. Four giant letters cut out of the blue flood are windows onto the paper behind,
// where lanes of the dot's ghosts ratchet sideways on every beat (alternating directions, one frame of delay
// per lane: a woven ripple). The letters are traced in pencil a hair off their cut (hand-cut stencils).
// Then the camera inhales and rushes into the stem of the k, threading between two lanes, until the inside of
// the letter is the whole frame: the next chapter's paper. A transition made of the medium.
// Grammar: video-shotcraft text-as-mask rush (to 46x on t^1.8); lemo: signature shot, transitions inside the film.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, F, GLYPH, GROUND, alpha, display } from '../lib/tokens';
import { EASE, clamp01, mix, ramp } from '../lib/ease';
import { lf, bf } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Caption, Hand } from '../components/hand';

const L = lf(64);
const WORD = 'mask';
const TRACK = -0.01;
const SIZE = 640;
const ST = display(SIZE, 900, TRACK);
const BASELINE = 800;
const LANES = 7;
const LANE_GAP = 68;
const LANE0 = BASELINE - 0.74 * SIZE + 34;
const SPACING = 88;
const D = 30;
const TICK = 10;
const VAR = `'wght' 900, 'opsz' 144, 'SOFT' 100, 'WONK' 1`;

const INHALE = L(70.5) - 6;
const RUSH = L(70.5) + 4;
const RUSH_END = L(71.6);

export const Mask: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.blue;
  const ww = measure(WORD, ST).w;
  const left = (1920 - ww) / 2;
  const xs = WORD.split('').map((_, i) => left + measure(WORD.slice(0, i), ST).w);
  // target: centre of the k's stem, between lanes 3 and 4
  const tx = xs[3] + ((GLYPH.kStem[0] + GLYPH.kStem[1]) / 2) * SIZE;
  const ty = LANE0 + 3.5 * LANE_GAP;

  const push = 1 + 0.06 * ramp(f, 0, INHALE, EASE.smooth);
  const inhale = 1 - 0.045 * ramp(f, INHALE, RUSH - INHALE, EASE.out);
  const p = clamp01((f - RUSH) / (RUSH_END - RUSH));
  const rush = Math.pow(46, Math.pow(p, 1.8));
  const s = push * inhale * rush;
  const cx = mix(tx, 960, EASE.smooth(p)), cy = mix(ty, 540, EASE.smooth(p));
  const cam = `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${s.toFixed(5)}) translate(${(-tx).toFixed(2)} ${(-ty).toFixed(2)})`;

  const beatsIn = (fr: number) => {
    let n = 0;
    for (let b = 65; b <= 72; b++) n += ramp(fr, L(b) - 2, TICK, EASE.snappy);
    return n;
  };

  const circles: React.ReactNode[] = [];
  for (let l = 0; l < LANES; l++) {
    const dir = l % 2 ? -1 : 1;
    const shift = beatsIn(f - l * 1.2) * SPACING * dir + (l % 2) * SPACING * 0.5;
    const y = LANE0 + l * LANE_GAP;
    for (let j = -2; j < 1920 / SPACING + 3; j++) {
      let x = j * SPACING + shift;
      x = ((x % (SPACING * 26)) + SPACING * 26) % (SPACING * 26) - SPACING * 2;
      circles.push(
        <g key={`${l}-${j}`}>
          <circle cx={x} cy={y} r={D / 2} fill={C.pink} />
          <path d={`M${x - 8} ${y - 3} A 9 9 0 0 1 ${x - 2} ${y - 9}`} stroke={alpha(C.paper, 0.9)} strokeWidth={3} fill="none" strokeLinecap="round" />
        </g>,
      );
    }
  }
  const textStyle = { fontFamily: F.display, fontSize: SIZE, fontVariationSettings: VAR, letterSpacing: `${TRACK}em` };

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <mask id="mask-word" maskUnits="userSpaceOnUse" x={-4000} y={-4000} width={10000} height={10000}>
            <rect x={-4000} y={-4000} width={10000} height={10000} fill="black" />
            {WORD.split('').map((ch, i) => (
              <text key={i} x={xs[i]} y={BASELINE} fill="white" style={textStyle}>{ch}</text>
            ))}
          </mask>
        </defs>
        <g transform={cam}>
          {/* the yellow plate: the same letters, printed a few px off */}
          {WORD.split('').map((ch, i) => (
            <text key={i} x={xs[i] + 9} y={BASELINE + 8} fill={C.yellow} style={textStyle}>{ch}</text>
          ))}
          <g mask="url(#mask-word)">
            <rect x={-4000} y={-4000} width={10000} height={10000} fill={C.paper} />
            {circles}
          </g>
        </g>
      </svg>

      {f < L(70.5) && (
        <>
          <Caption text="Type can be a window." start={4} color={C.paper} out={L(69.5)} />
          <Hand text="4 letters · 7 lanes of ghosts · one tick per beat" x={154} y={918} color={g.dim} size={42} start={10} cpf={0.35} out={L(69.5)} seed={210} />
        </>
      )}
    </AbsoluteFill>
  );
};

export const MASK_BONE_AT = bf(71.6);

// 05 MASK — signature shot. Four giant glyphs are windows onto a bone world where lanes of the dot's ghosts
// ratchet sideways on every beat (alternating directions, one frame of delay per lane: a woven ripple).
// Then the camera inhales (a short pull-back) and rushes into the stem of the K, threading between two lanes,
// until the inside of the letter is the whole frame: the next chapter's paper. A transition made of the medium.
// Grammar: video-shotcraft text-as-mask rush (to 46x on t^1.8); lemo: signature shot, transitions inside the film.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, F } from '../lib/tokens';
import { EASE, clamp01, mix, ramp } from '../lib/ease';
import { lf, bf } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Caption, Reveal } from '../components/Caption';

const L = lf(64);
const WORD = 'MASK';
const WDTH = 75;
const TRACK = -0.01;
const SIZE = 640;
const ST = archivo(SIZE, 900, WDTH, TRACK);
const BASELINE = 790;
const CAP = 0.688 * SIZE;
const LANES = 7;
const LANE_GAP = 62;
const LANE0 = BASELINE - CAP + 33;
const SPACING = 88;
const D = 30;
const TICK = 10; // frames per ratchet step

const INHALE = L(70.5) - 6;
const RUSH = L(70.5) + 4;
const RUSH_END = L(71.6);

export const Mask: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.ink;
  const ww = measure(WORD, ST).w;
  const left = (1920 - ww) / 2;
  const xs = WORD.split('').map((_, i) => left + measure(WORD.slice(0, i), ST).w);
  // target: centre of the K's stem (stem spans 0.052–0.248 em at wdth 75), between lanes 3 and 4
  const tx = xs[3] + 0.1496 * SIZE;
  const ty = LANE0 + 3.5 * LANE_GAP;

  // camera: slow push, inhale, rush (exponential zoom on a t^1.8 clock), drifting the target to centre
  const push = 1 + 0.06 * ramp(f, 0, INHALE, EASE.smooth);
  const inhale = 1 - 0.045 * ramp(f, INHALE, RUSH - INHALE, EASE.out);
  const p = clamp01((f - RUSH) / (RUSH_END - RUSH));
  const rush = Math.pow(46, Math.pow(p, 1.8));
  const s = push * inhale * rush;
  const cx = mix(tx, 960, EASE.smooth(p)), cy = mix(ty, 540, EASE.smooth(p));
  const cam = `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${s.toFixed(5)}) translate(${(-tx).toFixed(2)} ${(-ty).toFixed(2)})`;

  // ratchet: each lane advances one spacing per beat, with a one-frame delay per lane, alternating direction
  const beatsIn = (fr: number) => {
    let n = 0;
    for (let b = 65; b <= 72; b++) n += ramp(fr, L(b) - 2, TICK, EASE.snappy);
    return n;
  };
  const textOut = f >= L(69.5) ? 1 : 0;

  const circles: React.ReactNode[] = [];
  for (let l = 0; l < LANES; l++) {
    const dir = l % 2 ? -1 : 1;
    const shift = beatsIn(f - l * 1.2) * SPACING * dir + (l % 2) * SPACING * 0.5;
    const y = LANE0 + l * LANE_GAP;
    for (let j = -2; j < 1920 / SPACING + 3; j++) {
      let x = j * SPACING + shift;
      x = ((x % (SPACING * 26)) + SPACING * 26) % (SPACING * 26) - SPACING * 2;
      circles.push(<circle key={`${l}-${j}`} cx={x} cy={y} r={D / 2} fill={C.signal} />);
    }
  }

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <mask id="mask-word" maskUnits="userSpaceOnUse" x={-4000} y={-4000} width={10000} height={10000}>
            <rect x={-4000} y={-4000} width={10000} height={10000} fill="black" />
            {WORD.split('').map((ch, i) => (
              <text key={i} x={xs[i]} y={BASELINE} fill="white" style={{ fontFamily: F.sans, fontSize: SIZE, fontVariationSettings: `'wght' 900, 'wdth' ${WDTH}` }}>{ch}</text>
            ))}
          </mask>
        </defs>
        <g transform={cam}>
          <g mask="url(#mask-word)">
            <rect x={-4000} y={-4000} width={10000} height={10000} fill={C.bone} />
            {circles}
          </g>
        </g>
      </svg>

      {!textOut || f < L(70.5) ? (
        <>
          <Caption text="Type can be a window." start={4} color={C.bone} out={L(69.5)} />
          <Reveal start={10} out={L(69.5)} style={{ position: 'absolute', left: 154, top: 900, ...mono(22, 560, 0.14), color: g.dim }}>
            {'MASK  ·  4 GLYPHS  ·  7 LANES OF GHOSTS  ·  ONE TICK PER BEAT'}
          </Reveal>
        </>
      ) : null}
    </AbsoluteFill>
  );
};

export const MASK_BONE_AT = bf(71.6);

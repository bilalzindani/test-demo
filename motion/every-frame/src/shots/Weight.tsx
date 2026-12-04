// 04 WEIGHT — the dot drops onto a dotless "ı" four times, one hit per beat. Each landing adds 200 to the
// word's wght axis (100 → 900); each bounce is lower than the last. Heavier word, less bounce: mass told by
// timing. On the fourth hit it stops and stays as the tittle. (Setup for the ending: the dot on the i.)
// Camera: a small tilt that follows the dot's height. Grammar: video-shotcraft squash/settle + variable-axis
// type; lemo: plant early, pay off late.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, archivo, mono, alpha } from '../lib/tokens';
import { EASE, mix, ramp } from '../lib/ease';
import { lf } from '../lib/timeline';
import { measure } from '../lib/measure';
import { Caption, Dot } from '../components/Caption';

const L = lf(56);
const SIZE = 330;
const LEFT = 150;
const TOP = 440;
const BASE = TOP + 0.784 * SIZE; // baseline y
const STEM_TOP = BASE - 0.528 * SIZE;
const TITTLE_Y = BASE - 0.657 * SIZE;
const D = Math.round(0.165 * SIZE);
const HITS = [L(57), L(58), L(59), L(60)];
const APEX = [230, 130, 60]; // bounce heights between hits (px above contact)
const WGHT = [100, 300, 500, 700, 900];
const DROP_FROM = 4; // frame the dot starts falling (after the frame lands in the gate)

const contactY = STEM_TOP - D / 2;

// height above contact (px) and whether we're on an impact frame
const heightAt = (f: number) => {
  if (f < DROP_FROM) return { h: contactY + 80, on: false };
  if (f < HITS[0]) { const s = (f - DROP_FROM) / (HITS[0] - DROP_FROM); return { h: (contactY + 80) * (1 - s * s), on: false }; }
  for (let k = 0; k < 3; k++) {
    if (f < HITS[k + 1]) { const s = (f - HITS[k]) / (HITS[k + 1] - HITS[k]); return { h: APEX[k] * 4 * s * (1 - s), on: false }; }
  }
  // after the last hit: a tiny hop, then rest as the tittle
  const s = (f - HITS[3]) / 9;
  if (s < 1) return { h: (contactY - TITTLE_Y) * s + 26 * 4 * s * (1 - s), on: false };
  return { h: contactY - TITTLE_Y, on: false };
};

export const Weight: React.FC = () => {
  const f = useCurrentFrame();
  const g = GROUND.ink;
  const hitsDone = HITS.filter((h) => f >= h).length;
  const lastHit = hitsDone ? HITS[hitsDone - 1] : -99;
  const since = f - lastHit;
  const wght = hitsDone ? mix(WGHT[hitsDone - 1], WGHT[hitsDone], ramp(since, 0, 3, EASE.snappy)) : WGHT[0];
  const ST = archivo(SIZE, wght, 100, -0.03);
  const pre = measure('we', ST).w;
  const iw = measure('ı', ST).w;
  // the stem is centred in the glyph's advance at every weight (measured: 97/194 at 100 … 159.5/319 at 900);
  // measure() includes the trailing letter-spacing, so add it back to get the true advance.
  const cx = LEFT + pre + (iw + 0.03 * SIZE) / 2;

  const { h } = heightAt(f);
  const y = contactY - h;
  const squashK = hitsDone && since < 7 ? Math.exp(-since / 2) * (0.25 + 0.1 * hitsDone) : 0;
  const sx = 1 + squashK, sy = 1 - squashK * 0.8;
  const wordSquash = hitsDone && since < 10 ? Math.exp(-since / 2.6) * 0.035 * hitsDone : 0;
  const tilt = -Math.max(0, h) * 0.05; // camera follows the dot up a little

  return (
    <AbsoluteFill style={{ background: g.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `translateY(${(-tilt).toFixed(2)}px)` }}>
        <Caption text="Weight is how it lands." start={4} color={C.bone} />
        <div style={{ position: 'absolute', left: LEFT, top: TOP, ...ST, color: C.bone, transform: `scaleY(${(1 - wordSquash).toFixed(4)}) scaleX(${(1 + wordSquash * 0.4).toFixed(4)})`, transformOrigin: `0 ${BASE - TOP}px` }}>weıght</div>
        {/* apex ghosts: the bounce heights decay */}
        {APEX.map((a, k) => {
          const at = (HITS[k] + HITS[k + 1]) / 2;
          if (f < at) return null;
          return (
            <React.Fragment key={k}>
              <div style={{ position: 'absolute', left: cx + 26 * (k + 1) - D / 2, top: contactY - a - D / 2, width: D, height: D, borderRadius: '50%', border: `2px solid ${alpha(C.signal, 0.75)}`, opacity: ramp(f, at, 6, EASE.out) }} />
              <div style={{ position: 'absolute', left: cx + 26 * (k + 1) + D / 2 + 12, top: contactY - a - 12, ...mono(20, 560), color: g.dim, opacity: ramp(f, at, 6, EASE.out) }}>{`${a}`}</div>
            </React.Fragment>
          );
        })}
        <Dot x={cx} y={y} d={D} color={C.signal} sx={sx} sy={sy} />
        {/* wght ladder */}
        <div style={{ position: 'absolute', left: LEFT + 4, top: 880, display: 'flex', alignItems: 'baseline', gap: 34, ...mono(32, 520, 0.02), color: g.dim }}>
          <span style={{ ...mono(20, 600, 0.16) }}>WGHT</span>
          {WGHT.map((w, k) => (
            <span key={k} style={{ color: k === hitsDone ? C.bone : k < hitsDone ? alpha(C.bone, 0.45) : alpha(C.bone, 0.2), borderBottom: k === hitsDone ? `2px solid ${C.signal}` : '2px solid transparent', paddingBottom: 6 }}>{w}</span>
          ))}
          <span style={{ ...mono(20, 600, 0.16), marginLeft: 30 }}>{`HIT ${hitsDone} / 4`}</span>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

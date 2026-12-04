// RHYTHM — drop 2, the peak. A tilted wall of every principle in the film, in every voice the film has:
// Fraunces roman and italic at every weight, and the animator's own hand. The dot hops across it, one word per beat; each word it lands on fills in and punches (overshoot).
// On every bar line the wall turns and the ground flips; the camera follows the dot with a few frames of lag
// and orbits slowly. On beat 99 the whole wall collapses into the dot, which ends dead centre for the outro.
// Grammar: video-shotcraft 3D type wall + beat-locked hits (element-level); lemo: the peak, the group photo.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, GROUND, alpha, display, hand } from '../lib/tokens';
import { EASE, bezier, clamp, clamp01, mix, ramp } from '../lib/ease';
import { BEAT, lf } from '../lib/timeline';
import { RHYTHM_GROUNDS } from '../lib/ground';
import { measure } from '../lib/measure';
import { Caption, Dot, Tape } from '../components/hand';

const L = lf(84);
const WORDS = ['stagger', 'anticipate', 'overshoot', 'weight', 'mask', 'timing', 'hold', 'rhythm'];
const ROWS = 11;
const PITCH = 150;
const FS = 128;
const GAP = 64;
const PER_ROW = 22;
const WG = [900, 200, 900, 500, 900, 300, 800, 200, 900, 400, 900];
const ORI: [number, number][] = [[50, -20], [42, 18], [56, -30], [34, 10]];
const SNAP = bezier(0.7, 0, 0.2, 1);
const D = 48;
const LAND = Array.from({ length: 16 }, (_, n) => L(84 + n));
const C0 = L(99) + 1;
const C1 = L(100) - 1;

type Cell = { r: number; j: number; x: number; w: number; cx: number; cy: number; word: string };

// three voices: upright, italic, handwritten
const rowStyle = (r: number): React.CSSProperties => (r % 3 === 2 ? { ...hand(FS * 1.2, 700, 0), lineHeight: 0.9 } : display(FS, WG[r], -0.02, r % 3 === 1));

const layout = (): Cell[][] =>
  Array.from({ length: ROWS }, (_, r) => {
    const st = rowStyle(r);
    let x = -r * 170 - 500;
    return Array.from({ length: PER_ROW }, (_, j) => {
      const word = WORDS[(j + r * 3) % WORDS.length];
      const w = measure(word, st).w;
      const cell = { r, j, x, w, cx: x + w / 2, cy: r * PITCH + 0.44 * FS, word };
      x += w + GAP;
      return cell;
    });
  });

export const Rhythm: React.FC = () => {
  const f = useCurrentFrame();
  const grid = layout();
  // the path: one word per beat; rows 2/4/6/8 by bar; heading right ~230 px per beat
  const used = new Set<string>();
  const path = LAND.map((_, n) => {
    const r = 2 + 2 * Math.floor(n / 4);
    const X = 300 + n * 230;
    let best = grid[r][0];
    for (const c of grid[r]) if (!used.has(`${c.r}-${c.j}`) && Math.abs(c.cx - X) < Math.abs(best.cx - X)) best = c;
    used.add(`${best.r}-${best.j}`);
    return best;
  });
  const landedAt = new Map<string, number>(path.map((c, n) => [`${c.r}-${c.j}`, LAND[n]]));

  // in-plane dot position + hop height
  const dotAt = (t: number) => {
    if (t <= LAND[0]) return { x: path[0].cx, y: path[0].cy, h: 0, n: 0, s: 0 };
    for (let n = 0; n < 15; n++) {
      if (t < LAND[n + 1]) {
        const s = (t - LAND[n]) / (LAND[n + 1] - LAND[n]);
        const H = (n + 1) % 4 === 0 ? 360 : 190;
        return { x: mix(path[n].cx, path[n + 1].cx, s), y: mix(path[n].cy, path[n + 1].cy, s), h: H * 4 * s * (1 - s), n, s };
      }
    }
    return { x: path[15].cx, y: path[15].cy, h: 0, n: 15, s: 1 };
  };
  const dot = dotAt(f);
  const camP = dotAt(f - 5);

  // bar + orientation
  const bar = clamp(Math.floor((f + 0.5) / (4 * BEAT)), 0, 3);
  const ground = GROUND[RHYTHM_GROUNDS[bar]];
  let [rx, rz] = ORI[0];
  for (let b = 1; b < 4; b++) {
    const k = SNAP(clamp01((f - (L(84 + 4 * b) - 3)) / 8));
    rx = mix(rx, ORI[b][0], k);
    rz = mix(rz, ORI[b][1], k);
  }
  const barStart = L(84 + 4 * bar);
  rz += 5 * clamp01((f - barStart) / (4 * BEAT)) * (bar % 2 ? -1 : 1);
  let zoom = mix(0.94, 1.02, clamp01((f - barStart) / (4 * BEAT)));
  // no camera slam on drop 2 (R4: whole-frame hits are drop 1 and the impact frame only); the cut out of
  // silence is the hit, and the dot carries the accent at element level.

  // collapse into the dot
  const e = ramp(f, C0, C1 - C0, EASE.inCubic);
  const flat = ramp(f, C0, C1 - C0, EASE.smooth);
  rx = mix(rx, 0, flat);
  rz = mix(rz, 0, flat);
  zoom = mix(zoom, 1, flat);
  const camX = mix(camP.x, path[15].cx, flat);
  const camY = mix(camP.y, path[15].cy, flat);

  const sinceLand = f - LAND[Math.min(15, dot.s === 0 || dot.s === 1 ? dot.n : dot.n)];
  const landing = dot.h < 1 && sinceLand >= 0 && sinceLand < 6;
  const sq = landing ? 0.34 * Math.exp(-sinceLand / 1.6) : 0;
  const airStretch = dot.h > 1 ? 0.12 * Math.abs(1 - 2 * dot.s) : 0;
  const dsx = 1 + sq - airStretch * 0.5, dsy = 1 - sq * 0.8 + airStretch;
  const dotZoom = 1 + 0.25 * (1 - ramp(f, 0, 8, EASE.snappy));

  return (
    <AbsoluteFill style={{ background: ground.bg, overflow: 'hidden', perspective: 1500, perspectiveOrigin: '50% 45%' }}>
      <div style={{
        position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformStyle: 'preserve-3d',
        transform: `translate(960px, 540px) rotateX(${rx.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg) scale(${zoom.toFixed(4)}) translate(${(-camX).toFixed(2)}px, ${(-camY).toFixed(2)}px)`,
      }}>
        {grid.flat().map((c) => {
          const key = `${c.r}-${c.j}`;
          const at = landedAt.get(key);
          const on = at !== undefined && f >= at;
          const punch = on ? 1 + 0.14 * (1 - ramp(f, at!, 12, EASE.overshoot)) : 1;
          // collapse: everything flies into the final landing point
          const dx = (path[15].cx - c.cx) * e, dy = (path[15].cy - c.cy) * e;
          const sc = punch * (1 - e);
          if (sc <= 0.01) return null;
          if (Math.abs(c.cx - camX) > 2600 || Math.abs(c.cy - camY) > 1700) return null;
          return (
            <div key={key} style={{
              position: 'absolute', left: c.x, top: c.r * PITCH, ...rowStyle(c.r),
              color: on ? ground.fg : 'transparent', WebkitTextStroke: on ? undefined : `2px ${ground.line}`,
              textShadow: on ? `5px 4px 0 ${ground.plate}` : undefined,
              transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sc.toFixed(4)})`, transformOrigin: `${c.w / 2}px ${0.44 * FS}px`,
              opacity: 1 - e * 0.3,
            }}>{c.word}</div>
          );
        })}
        {/* shadow on the plane while the dot is airborne */}
        {dot.h > 2 && (
          <div style={{ position: 'absolute', left: dot.x - D * 0.6, top: dot.y - D * 0.25, width: D * 1.2, height: D * 0.5, borderRadius: '50%', background: ground.line, opacity: clamp01(1 - dot.h / 500) }} />
        )}
        {/* the dot, billboarded toward the camera, lifted off the wall by its hop */}
        <div style={{
          position: 'absolute', left: dot.x, top: dot.y, width: 0, height: 0,
          transform: `translateZ(${dot.h.toFixed(2)}px) rotateZ(${(-rz).toFixed(3)}deg) rotateX(${(-rx).toFixed(3)}deg) scale(${(dsx * dotZoom).toFixed(3)}, ${(dsy * dotZoom).toFixed(3)})`,
        }}>
          <Dot x={0} y={0} d={D} halo={ground.bg === C.paper ? undefined : C.paper} />
        </div>
      </div>
      {/* caption on a strip of masking tape, so the wall never fights it */}
      <div style={{ position: 'absolute', inset: 0, transform: `scaleX(${(ramp(f, 2, 12, EASE.snappy) * (1 - ramp(f, L(89) + 4, 10, EASE.exit))).toFixed(4)})`, transformOrigin: '100px 0' }}>
        <Tape x={104} y={118} w={measure('All of it. On the beat.', hand(80, 620)).w + 110} h={112} rot={-1.2} seed={9} color={alpha(C.paper, 0.94)} />
      </div>
      <Caption text="All of it. On the beat." start={6} color={C.graphite} out={L(89)} />
    </AbsoluteFill>
  );
};

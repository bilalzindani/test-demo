// The print: paper with fibres and a slow mottle (a new sheet per chapter), riso ink grain that re-rolls on
// twos, and the line boil (every edge in the picture redrawn a hair differently every two frames, three
// drawings cycled). Lemo riso/crayon notes: grain partly boils, paper changes only at cuts, no vignette.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { hash } from '../lib/ease';

const cache = new Map<string, string>();
const svgUrl = (key: string, make: () => string) => {
  const hit = cache.get(key);
  if (hit) return hit;
  const url = `url("data:image/svg+xml;utf8,${encodeURIComponent(make())}")`;
  cache.set(key, url);
  return url;
};

// paper: luminance only, close to white, multiplied over the picture
const paperSvg = (seed: number) =>
  `<svg xmlns='http://www.w3.org/2000/svg' width='1920' height='1080'>` +
  `<filter id='p' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>` +
  `<feTurbulence type='fractalNoise' baseFrequency='0.0028 0.0042' numOctaves='3' seed='${seed}' result='m'/>` +
  `<feColorMatrix in='m' type='matrix' values='0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 0 1' result='mg'/>` +
  `<feComponentTransfer in='mg' result='mott'><feFuncR type='linear' slope='0.12' intercept='0.925'/><feFuncG type='linear' slope='0.12' intercept='0.92'/><feFuncB type='linear' slope='0.12' intercept='0.91'/></feComponentTransfer>` +
  `<feTurbulence type='fractalNoise' baseFrequency='0.018 0.11' numOctaves='2' seed='${seed + 7}' result='fb'/>` +
  `<feColorMatrix in='fb' type='matrix' values='0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 0 1' result='fbg'/>` +
  `<feComponentTransfer in='fbg' result='fib'><feFuncR type='linear' slope='0.22' intercept='0.9'/><feFuncG type='linear' slope='0.22' intercept='0.9'/><feFuncB type='linear' slope='0.22' intercept='0.9'/></feComponentTransfer>` +
  `<feBlend in='mott' in2='fib' mode='multiply'/>` +
  `</filter><rect width='100%' height='100%' filter='url(#p)'/></svg>`;

export const Paper: React.FC<{ seed: number; opacity?: number }> = ({ seed, opacity = 1 }) => (
  <div style={{
    position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: 'multiply', opacity,
    backgroundImage: svgUrl(`paper${seed}`, () => paperSvg(seed)), backgroundSize: '1920px 1080px',
  }} />
);

// riso grain: sparse specks. light = pinholes in the ink, dark = toner dust on the paper
const speckSvg = (seed: number, light: boolean) =>
  `<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512'>` +
  `<filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>` +
  `<feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='1' seed='${seed}' stitchTiles='stitch'/>` +
  `<feColorMatrix type='matrix' values='0 0 0 0 ${light ? 1 : 0.12} 0 0 0 0 ${light ? 0.98 : 0.1} 0 0 0 0 ${light ? 0.94 : 0.14} ${light ? '0 0 -10 0 3.3' : '0 0 10 0 -6.7'}'/>` +
  `</filter><rect width='100%' height='100%' filter='url(#g)'/></svg>`;

export const RisoGrain: React.FC<{ light?: number; dark?: number }> = ({ light = 0.55, dark = 0.35 }) => {
  const f = useCurrentFrame();
  const k = Math.floor(f / 2) % 3; // the grain re-rolls with each print, on twos
  const off = (s: number) => `${Math.floor(hash(k * 13 + s) * 512)}px ${Math.floor(hash(k * 29 + s) * 512)}px`;
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: light, backgroundImage: svgUrl(`l${k}`, () => speckSvg(11 + k, true)), backgroundSize: '512px 512px', backgroundPosition: off(1) }} />
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: dark, mixBlendMode: 'multiply', backgroundImage: svgUrl(`d${k}`, () => speckSvg(31 + k, false)), backgroundSize: '512px 512px', backgroundPosition: off(2) }} />
    </>
  );
};

// line boil: three drawings, on twos. `drift` slow wobble + `edge` a ragged ink edge.
export const BOIL_IDS = ['boil-0', 'boil-1', 'boil-2'];
export const BoilDefs: React.FC<{ drift?: number; edge?: number }> = ({ drift = 3.4, edge = 1.8 }) => (
  <svg width={0} height={0} style={{ position: 'absolute' }}>
    {BOIL_IDS.map((id, i) => (
      <filter key={id} id={id} x="-2%" y="-2%" width="104%" height="104%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.009" numOctaves={1} seed={3 + i * 17} result="lo" />
        <feDisplacementMap in="SourceGraphic" in2="lo" scale={drift} xChannelSelector="R" yChannelSelector="G" result="d1" />
        <feTurbulence type="fractalNoise" baseFrequency="0.22" numOctaves={1} seed={41 + i * 5} result="hi" />
        <feDisplacementMap in="d1" in2="hi" scale={edge} xChannelSelector="G" yChannelSelector="R" />
      </filter>
    ))}
  </svg>
);
export const boilId = (f: number) => BOIL_IDS[Math.floor(f / 2) % 3];

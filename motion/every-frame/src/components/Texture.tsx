// Grain + Vignette, carried over from video-shotcraft demos/_fixtures/Polish.tsx.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { hash } from '../lib/ease';

const grainCache = new Map<string, string>();
const grainTile = (variant: number, tile: number, freq: number) => {
  const key = `${variant}|${tile}|${freq}`;
  const hit = grainCache.get(key);
  if (hit) return hit;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${tile}' height='${tile}'>` +
    `<filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='${variant * 17 + 3}' stitchTiles='stitch'/>` +
    `<feColorMatrix type='matrix' values='0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 0 1'/>` +
    `<feComponentTransfer><feFuncR type='linear' slope='2.4' intercept='-0.7'/><feFuncG type='linear' slope='2.4' intercept='-0.7'/>` +
    `<feFuncB type='linear' slope='2.4' intercept='-0.7'/></feComponentTransfer></filter>` +
    `<rect width='100%' height='100%' filter='url(#g)'/></svg>`;
  const url = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  grainCache.set(key, url);
  return url;
};

export const Grain: React.FC<{ opacity?: number; step?: number; blend?: React.CSSProperties['mixBlendMode'] }> = ({
  opacity = 0.06, step = 2, blend = 'overlay',
}) => {
  const frame = useCurrentFrame();
  const k = Math.floor(frame / Math.max(1, step));
  const tile = 256;
  return (
    <div style={{
      position: 'absolute', inset: 0, pointerEvents: 'none', opacity, mixBlendMode: blend,
      backgroundImage: grainTile(k % 6, tile, 0.85), backgroundSize: `${tile}px ${tile}px`,
      backgroundPosition: `${Math.floor(hash(k * 3 + 1) * tile)}px ${Math.floor(hash(k * 7 + 2) * tile)}px`,
    }} />
  );
};

export const Vignette: React.FC<{ strength?: number; inner?: number; color?: string }> = ({ strength = 0.35, inner = 0.5, color = '0,0,0' }) => {
  const mid = inner + (1 - inner) * 0.55;
  return (
    <div style={{
      position: 'absolute', inset: 0, pointerEvents: 'none',
      background: `radial-gradient(ellipse 72% 72% at 50% 46%, rgba(${color},0) ${inner * 100}%, ` +
        `rgba(${color},${(strength * 0.32).toFixed(3)}) ${(mid * 100).toFixed(1)}%, rgba(${color},${strength.toFixed(3)}) 100%)`,
    }} />
  );
};

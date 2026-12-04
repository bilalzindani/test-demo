// Swiss caption: each word clip-revealed from below its baseline, sitting on column 1.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { EASE, ramp } from '../lib/ease';
import { caption } from '../lib/tokens';

export const Caption: React.FC<{
  text: string; start: number; color: string; left?: number; top?: number; size?: number; each?: number; gap?: number;
  out?: number; style?: React.CSSProperties; italicWords?: string[];
}> = ({ text, start, color, left = 150, top = 160, size = 58, each = 16, gap = 3, out, style }) => {
  const f = useCurrentFrame();
  const words = text.split(' ');
  return (
    <div style={{ position: 'absolute', left, top, display: 'flex', gap: size * 0.26, color, ...caption(size), ...style }}>
      {words.map((w, i) => {
        const p = ramp(f, start + i * gap, each, EASE.snappy);
        const o = out !== undefined ? ramp(f, out + i * 1.5, 10, EASE.exit) : 0;
        return (
          <span key={i} style={{ display: 'inline-block', overflow: 'hidden', padding: '0.08em 0.02em 0.2em', margin: '-0.08em -0.02em -0.2em' }}>
            <span style={{ display: 'inline-block', transform: `translateY(calc(${((1 - p - o) * 100).toFixed(2)}% + ${((1 - p) * 0.3 - o * 0.12).toFixed(3)}em))` }}>{w}</span>
          </span>
        );
      })}
    </div>
  );
};

// A clip-reveal for any single line of text (eyebrows, notes)
export const Reveal: React.FC<{ start: number; each?: number; children: React.ReactNode; style?: React.CSSProperties; out?: number }> = ({ start, each = 16, children, style, out }) => {
  const f = useCurrentFrame();
  const p = ramp(f, start, each, EASE.snappy);
  const o = out !== undefined ? ramp(f, out, 10, EASE.exit) : 0;
  return (
    <div style={{ overflow: 'hidden', padding: '0.1em 0', ...style }}>
      <div style={{ transform: `translateY(calc(${((1 - p - o) * 100).toFixed(2)}% + ${((1 - p) * 0.3 - o * 0.12).toFixed(3)}em))` }}>{children}</div>
    </div>
  );
};

export const Dot: React.FC<{ x: number; y: number; d: number; color: string; sx?: number; sy?: number; glow?: number; opacity?: number }> = ({ x, y, d, color, sx = 1, sy = 1, glow = 0, opacity = 1 }) => (
  <div style={{
    position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: '50%', background: color, opacity,
    transform: `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
    boxShadow: glow > 0 ? `0 0 ${(40 * glow).toFixed(0)}px rgba(255,61,28,${(0.35 * glow).toFixed(2)})` : undefined,
  }} />
);

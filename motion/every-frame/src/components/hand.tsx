// The animator's hand: pencil lines, circles, arrows, scribbles and handwriting, all seeded so that a drawing
// is the same drawing on every frame (the whole picture boils on twos in Main; nothing here re-rolls).
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { EASE, clamp01, hash, ramp } from '../lib/ease';
import { C, alpha, hand } from '../lib/tokens';

const r = (s: number) => hash(s) - 0.5;
type Pt = [number, number];

// Catmull-Rom through the points, as cubic Béziers
export const smoothPath = (pts: Pt[]) => {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
};

// A line drawn by hand: a slight bow, a small overshoot past each end, a faint tremor.
export const roughLine = (x1: number, y1: number, x2: number, y2: number, seed = 1, bow = 0.016, wob = 1.1) => {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  const o1 = Math.min(2 + 5 * hash(seed), L * 0.06), o2 = Math.min(3 + 7 * hash(seed + 1), L * 0.08);
  const b = r(seed + 2) * 2 * bow * L;
  const n = Math.max(3, Math.round(L / 70));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = -o1 / L + t * (1 + (o1 + o2) / L);
    const off = b * 4 * t * (1 - t) + (i === 0 || i === n ? 0 : wob * r(seed * 7 + i * 13));
    pts.push([x1 + dx * s + nx * off, y1 + dy * s + ny * off]);
  }
  return smoothPath(pts);
};

// A circle drawn around something: more than one turn, never quite closing on itself.
export const roughEllipse = (cx: number, cy: number, rx: number, ry: number, seed = 1, turns = 1.14, wob = 0.05) => {
  const a0 = -Math.PI * 0.35 + r(seed) * 0.8;
  const n = Math.round(44 * turns);
  const ph1 = hash(seed + 1) * 6.28, ph2 = hash(seed + 2) * 6.28;
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 - t * turns * Math.PI * 2;
    const k = 1 + wob * 0.6 * Math.sin(2 * a + ph1) + wob * 0.4 * Math.sin(3 * a + ph2) + (t - 0.5) * wob * 1.2;
    pts.push([cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]);
  }
  return smoothPath(pts);
};

// A closed wobbly circle, for things that are drawn rather than circled (ghost dots, onion skins).
export const wobblyCircle = (cx: number, cy: number, rad: number, seed = 1, wob = 0.035) => {
  const ph1 = hash(seed + 1) * 6.28, ph2 = hash(seed + 2) * 6.28, a0 = hash(seed) * 6.28;
  const pts: Pt[] = [];
  for (let i = 0; i <= 26; i++) {
    const a = a0 + (i / 24) * Math.PI * 2; // 2 segments of overlap: the pencil runs past where it started
    const k = 1 + wob * Math.sin(2 * a + ph1) + wob * 0.6 * Math.sin(3 * a + ph2);
    pts.push([cx + rad * k * Math.cos(a), cy + rad * k * Math.sin(a)]);
  }
  return smoothPath(pts);
};

// A curved arrow with a two-stroke head.
export const roughArrow = (x1: number, y1: number, x2: number, y2: number, seed = 1, bend = 0.18, head = 20) => {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  const cx = (x1 + x2) / 2 + nx * bend * L, cy = (y1 + y2) / 2 + ny * bend * L;
  const pts: Pt[] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n, mt = 1 - t;
    const off = i === 0 || i === n ? 0 : 0.9 * r(seed * 5 + i * 3);
    pts.push([mt * mt * x1 + 2 * mt * t * cx + t * t * x2 + nx * off, mt * mt * y1 + 2 * mt * t * cy + t * t * y2 + ny * off]);
  }
  const ta = Math.atan2(y2 - cy, x2 - cx);
  const h1 = ta + Math.PI - 0.5 + r(seed + 9) * 0.2, h2 = ta + Math.PI + 0.48 + r(seed + 10) * 0.2;
  const headD = `M${(x2 + head * Math.cos(h1)).toFixed(1)},${(y2 + head * Math.sin(h1)).toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} L${(x2 + head * 1.05 * Math.cos(h2)).toFixed(1)},${(y2 + head * 1.05 * Math.sin(h2)).toFixed(1)}`;
  return { shaft: smoothPath(pts), head: headD };
};

// Zig-zag scribble filling a circle (a pencil colouring in).
export const scribbleDisc = (cx: number, cy: number, rad: number, seed = 1, rows = 7) => {
  const ang = -0.5 + r(seed) * 0.3;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const pts: Pt[] = [];
  for (let i = 0; i <= rows; i++) {
    const v = -1 + (2 * i) / rows;
    const half = Math.sqrt(Math.max(0, 1 - v * v)) * rad * 0.98;
    const u = i % 2 ? -half : half;
    const px = u, py = v * rad * 0.92;
    pts.push([cx + px * ca - py * sa, cy + px * sa + py * ca]);
  }
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
};

// Cartoon burst: short strokes radiating from a point.
export const burstLines = (cx: number, cy: number, r0: number, r1: number, n: number, seed = 1) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + r(seed + i) * 0.35;
    const a0 = r0 * (0.9 + 0.25 * hash(seed + i * 3)), a1 = r1 * (0.8 + 0.4 * hash(seed + i * 5));
    return `M${(cx + a0 * Math.cos(a)).toFixed(1)},${(cy + a0 * Math.sin(a)).toFixed(1)} L${(cx + a1 * Math.cos(a)).toFixed(1)},${(cy + a1 * Math.sin(a)).toFixed(1)}`;
  });

// A path that draws itself on (visible from a to p, 0..1). pathLength normalises any path to 1.
export const Stroke: React.FC<{ d: string; p?: number; a?: number; color: string; w?: number; opacity?: number; cap?: 'round' | 'butt'; blend?: React.CSSProperties['mixBlendMode']; fill?: string }> = ({ d, p = 1, a = 0, color, w = 3, opacity = 1, cap = 'round', blend, fill = 'none' }) => {
  if (p <= a + 0.001) return null;
  const full = a <= 0 && p >= 1;
  const dash = full ? undefined : a <= 0 ? '1 2' : `0 ${a.toFixed(4)} ${(p - a).toFixed(4)} 3`;
  const offset = full || a > 0 ? undefined : 1 - p;
  return (
    <path d={d} pathLength={1} fill={fill} stroke={color} strokeWidth={w} strokeLinecap={cap} strokeLinejoin="round"
      strokeDasharray={dash} strokeDashoffset={offset} opacity={opacity} style={blend ? { mixBlendMode: blend } : undefined} />
  );
};

// A polygon drawn as separate strokes that overshoot their corners (an architect's sketch).
export const roughPoly = (pts: Pt[], seed = 1, closed = true) => {
  const n = closed ? pts.length : pts.length - 1;
  return Array.from({ length: n }, (_, i) => {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    return roughLine(a[0], a[1], b[0], b[1], seed + i * 3, 0.02, 0.6);
  }).join(' ');
};

// Cartoon speed lines trailing behind something moving along (dx, dy).
export const speedLines = (x: number, y: number, dx: number, dy: number, len: number, spread: number, seed = 1, n = 3) => {
  const L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  return Array.from({ length: n }, (_, i) => {
    const o = (i - (n - 1) / 2) * spread;
    const back = len * (0.7 + 0.5 * hash(seed + i));
    const gap = spread * 0.9 + 6 * hash(seed + i * 3);
    const x0 = x + nx * o - ux * gap, y0 = y + ny * o - uy * gap;
    return roughLine(x0, y0, x0 - ux * back, y0 - uy * back, seed + i * 7, 0.01, 0.4);
  });
};

// Full-frame SVG layer for pencil work.
export const Sheet: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', ...style }}>{children}</svg>
);

// Handwriting, written on letter by letter (a wipe per letter, ~1 frame apart), each letter with its own
// small fixed tilt and lift. `out`: rubbed out from the left.
export const Hand: React.FC<{
  text: string; x: number; y: number; color: string; start?: number; size?: number; wght?: number; cpf?: number;
  rot?: number; out?: number; seed?: number; jitter?: number; align?: 'left' | 'center' | 'right'; style?: React.CSSProperties;
}> = ({ text, x, y, color, start = 0, size = 44, wght = 560, cpf = 0.8, rot = 0, out, seed = 3, jitter = 2.6, align = 'left', style }) => {
  const f = useCurrentFrame();
  if (f < start) return null;
  const chars = Array.from(text);
  const tx = align === 'center' ? '-50%' : align === 'right' ? '-100%' : '0';
  return (
    <div style={{ position: 'absolute', left: x, top: y, color, ...hand(size, wght), transform: `translateX(${tx}) rotate(${rot}deg)`, transformOrigin: align === 'right' ? '100% 60%' : align === 'center' ? '50% 60%' : '0 60%', ...style }}>
      {chars.map((ch, i) => {
        const p = clamp01((f - (start + i * cpf)) / 3);
        const o = out !== undefined ? clamp01((f - (out + i * 0.35)) / 4) : 0;
        if (p <= 0 || o >= 1) return <span key={i} style={{ visibility: 'hidden' }}>{ch}</span>;
        const clip = p < 1 || o > 0 ? `inset(-40% ${((1 - p) * 140 - 20).toFixed(1)}% -40% ${(o * 140 - 20).toFixed(1)}%)` : undefined;
        return (
          <span key={i} style={{
            display: 'inline-block', clipPath: clip,
            transform: ch === ' ' ? undefined : `translateY(${(r(seed + i * 11) * size * 0.05).toFixed(2)}px) rotate(${(r(seed + i * 7) * jitter).toFixed(2)}deg)`,
          }}>{ch}</span>
        );
      })}
    </div>
  );
};

// The film's narrative voice: the animator's note at the top of each sheet.
export const Caption: React.FC<{ text: string; start: number; color: string; left?: number; top?: number; size?: number; out?: number; seed?: number }> = ({
  text, start, color, left = 150, top = 128, size = 80, out, seed = 5,
}) => <Hand text={text} x={left} y={top} start={start} color={color} size={size} wght={620} cpf={0.75} out={out} seed={seed} rot={-1.2} />;

// Yellow highlighter swash behind a word (drawn left to right).
export const Marker: React.FC<{ x: number; y: number; w: number; h: number; p: number; color?: string; seed?: number; opacity?: number }> = ({ x, y, w, h, p, color = C.yellow, seed = 2, opacity = 0.92 }) => (
  <Sheet style={{ mixBlendMode: 'multiply' }}>
    <Stroke d={roughLine(x, y + h / 2, x + w, y + h / 2 + r(seed) * h * 0.25, seed, 0.01, 2)} p={p} color={color} w={h} cap="butt" opacity={opacity} />
  </Sheet>
);

// A strip of masking tape with a pencil label on it.
export const Tape: React.FC<{ x: number; y: number; w: number; h?: number; rot?: number; seed?: number; children?: React.ReactNode; color?: string }> = ({ x, y, w, h = 58, rot = -2, seed = 1, children, color = alpha(C.paper2, 0.9) }) => {
  const teeth = 7;
  const edge = (side: 0 | 1) => Array.from({ length: teeth + 1 }, (_, i) => {
    const py = (i / teeth) * 100;
    const px = side ? 100 - (i % 2 ? 1.6 : 0) - hash(seed + i) * 1.2 : (i % 2 ? 1.6 : 0) + hash(seed + 20 + i) * 1.2;
    return `${px.toFixed(2)}% ${py.toFixed(2)}%`;
  });
  const poly = [...edge(0), ...edge(1).reverse()].join(', ');
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, transform: `rotate(${rot}deg)`, transformOrigin: '0 50%' }}>
      <div style={{ position: 'absolute', inset: 0, background: color, clipPath: `polygon(${poly})`, mixBlendMode: 'multiply' }} />
      <div style={{ position: 'absolute', inset: 0 }}>{children}</div>
    </div>
  );
};

// The protagonist: a flat disc of fluorescent pink with a cartoon shine. `halo`: a paper knock-out ring
// (the riso trap) for when it sits on a flood of another ink.
export const Dot: React.FC<{ x: number; y: number; d: number; color?: string; sx?: number; sy?: number; rot?: number; halo?: string; opacity?: number; shine?: boolean; glow?: number }> = ({
  x, y, d, color = C.pink, sx = 1, sy = 1, rot = 0, halo, opacity = 1, shine = true,
}) => (
  <div style={{
    position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: '50%', background: color, opacity,
    transform: `rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
    boxShadow: halo ? `0 0 0 ${Math.max(3, d * 0.09).toFixed(1)}px ${halo}` : undefined,
  }}>
    {shine && d >= 22 && (
      <div style={{
        position: 'absolute', left: d * 0.17, top: d * 0.15, width: d * 0.5, height: d * 0.5, boxSizing: 'border-box', borderRadius: '50%',
        borderTop: `${(d * 0.085).toFixed(1)}px solid ${alpha(C.paper, 0.9)}`, borderLeft: `${(d * 0.03).toFixed(1)}px solid transparent`,
        transform: 'rotate(-38deg)',
      }} />
    )}
  </div>
);

// write-on progress helper for strokes
export const drawP = (f: number, start: number, dur: number) => ramp(f, start, dur, EASE.smooth);

import React from "react";
import { ease, keys, tw } from "../lib/time";

type Props = {
  t: number;
  path: { t: number; x: number; y: number }[]; // keyframes
  clicks?: number[];
  appear?: number;
  vanish?: number;
  scale?: number;
};

/** Soft white pointer with a click squash and a ripple ring. */
export const Cursor: React.FC<Props> = ({ t, path, clicks = [], appear, vanish, scale = 1 }) => {
  const times = path.map((p) => p.t);
  const x = keys(t, times, path.map((p) => p.x), ease.inOut);
  const y = keys(t, times, path.map((p) => p.y), ease.inOut);
  const a0 = appear ?? path[0].t;
  const op = tw(t, [a0, a0 + 0.2]) * (vanish === undefined ? 1 : 1 - tw(t, [vanish, vanish + 0.2]));
  let squash = 1;
  let ripples: React.ReactNode[] = [];
  clicks.forEach((c, i) => {
    const d = t - c;
    if (d > -0.08 && d < 0.18) squash = Math.min(squash, 0.82 + 0.18 * Math.abs(d < 0 ? d / 0.08 : d / 0.18));
    if (d >= 0 && d < 0.6) {
      const p = d / 0.6;
      ripples.push(
        <div
          key={i}
          style={{
            position: "absolute",
            left: -30 - p * 30,
            top: -30 - p * 30,
            width: 60 + p * 60,
            height: 60 + p * 60,
            borderRadius: "50%",
            border: `2px solid rgba(255,255,255,${0.7 * (1 - p)})`,
            boxShadow: `0 0 24px rgba(255,181,71,${0.5 * (1 - p)})`,
          }}
        />,
      );
    }
  });
  if (op <= 0) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: op, zIndex: 50 }}>
      {ripples}
      <svg
        width={38 * scale}
        height={46 * scale}
        viewBox="0 0 38 46"
        style={{
          position: "absolute",
          left: -4 * scale,
          top: -3 * scale,
          transform: `scale(${squash})`,
          transformOrigin: "4px 3px",
          filter: "drop-shadow(0 6px 10px rgba(0,0,0,0.45))",
        }}
      >
        <path
          d="M4 3 L4 36 L12.5 28.5 L18.5 42 L24.5 39.4 L18.6 26 L30 26 Z"
          fill="#FFFFFF"
          stroke="#121018"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

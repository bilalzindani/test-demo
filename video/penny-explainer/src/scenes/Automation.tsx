import React from "react";
import { AbsoluteFill } from "remotion";
import { Check, CheckCircle2, Link } from "lucide-react";
import { C, FONT, glass } from "../theme";
import { ease, ev, spr, tw } from "../lib/time";
import { Words } from "../components/Words";
import { Paper } from "./Workflow";

/* ───────────────────────── S8 · "Every transaction, categorized." ───────────────────────── */

const TX = [
  { name: "Figment", date: "Mar 14", amt: "−$48.00", cat: "Software", col: C.violet },
  { name: "Northwind Air", date: "Mar 13", amt: "−$612.40", cat: "Travel", col: C.sky },
  { name: "Corner Café", date: "Mar 13", amt: "−$14.20", cat: "Meals", col: C.amber },
  { name: "Paper & Co.", date: "Mar 12", amt: "−$86.15", cat: "Office", col: C.teal },
  { name: "Adwise", date: "Mar 11", amt: "−$1,250.00", cat: "Marketing", col: C.blush },
  { name: "Cloudbase", date: "Mar 10", amt: "−$329.00", cat: "Hosting", col: C.copper },
  { name: "Payroll · March", date: "Mar 01", amt: "−$42,180.00", cat: "Payroll", col: "#7EE08A" },
];

export const Categorized: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [14.25, 14.7], [0, 1], ease.out);
  const out = tw(t, [16.62, 16.92], [0, 1], ease.in);
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(1, enter * 1.5) * (1 - out),
        transform: `scale(${1.18 - 0.18 * enter}) translateY(${-out * 120}px)`,
        filter: enter < 1 || out > 0 ? `blur(${(1 - enter) * 14 + out * 16}px)` : undefined,
      }}
    >
      <div style={{ position: "absolute", left: 140, top: 395 }}>
        <Words id="categorized" t={t} size={84} align="left" breakAfter={[1]} styles={{ 2: "accent" }} lineHeight={1.08} />
      </div>
      <div style={{ position: "absolute", left: 860, top: 0, width: 1000, height: 1080, perspective: 1700 }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `rotateY(-17deg) rotateX(7deg) translateY(${40 - (t - 14.3) * 46}px)`,
            transformOrigin: "0% 50%",
          }}
        >
          {TX.map((x, i) => {
            const rowIn = tw(t, [14.38 + i * 0.1, 14.85 + i * 0.1], [0, 1], ease.out);
            const chipT = ev(`chip${i}`);
            const chip = spr(t, chipT, { stiffness: 340, damping: 15 });
            const glowP = tw(t, [chipT, chipT + 0.1]) * (1 - tw(t, [chipT + 0.15, chipT + 0.6]));
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: 0,
                  top: 150 + i * 116,
                  width: 900,
                  height: 96,
                  ...glass(48),
                  display: "flex",
                  alignItems: "center",
                  padding: "0 34px 0 20px",
                  boxSizing: "border-box",
                  gap: 20,
                  fontFamily: FONT.sans,
                  color: C.text,
                  opacity: rowIn,
                  transform: `translateY(${(1 - rowIn) * 140}px)`,
                  boxShadow: `0 30px 60px rgba(0,0,0,0.45), 0 0 ${40 * glowP}px rgba(255,181,71,${0.5 * glowP}), inset 0 1px 0 rgba(255,255,255,0.14)`,
                }}
              >
                <div
                  style={{
                    width: 58,
                    height: 58,
                    borderRadius: "50%",
                    background: `linear-gradient(135deg, ${x.col}, rgba(255,255,255,0.15))`,
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 700,
                    fontSize: 26,
                    color: "#16131A",
                  }}
                >
                  {x.name[0]}
                </div>
                <div style={{ width: 280 }}>
                  <div style={{ fontSize: 27, fontWeight: 580, letterSpacing: "-0.02em" }}>{x.name}</div>
                  <div style={{ fontSize: 19, color: C.textFaint }}>{x.date}</div>
                </div>
                <div style={{ position: "relative", width: 230, height: 44 }}>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 22,
                      border: "1.5px dashed rgba(255,255,255,0.22)",
                      display: "grid",
                      placeItems: "center",
                      fontSize: 19,
                      color: C.textFaint,
                      opacity: 1 - chip,
                    }}
                  >
                    Uncategorized
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      height: 44,
                      borderRadius: 22,
                      padding: "0 20px",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      background: `${x.col}2E`,
                      border: `1.5px solid ${x.col}88`,
                      color: x.col,
                      fontSize: 21,
                      fontWeight: 620,
                      transform: `scale(${chip})`,
                      transformOrigin: "0% 50%",
                      opacity: chip > 0.01 ? 1 : 0,
                    }}
                  >
                    <div style={{ width: 10, height: 10, borderRadius: "50%", background: x.col }} />
                    {x.cat}
                  </div>
                </div>
                <div style={{ marginLeft: "auto", fontSize: 27, fontWeight: 560, fontVariantNumeric: "tabular-nums" }}>{x.amt}</div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ───────────────────────── S9 · "Every receipt, matched." ───────────────────────── */

const PAIRS = [
  { m: "CORNER CAFÉ", tot: "$14.20", name: "Corner Café", amt: "−$14.20", line: "line1", badge: "badge1", rot: -4 },
  { m: "PAPER & CO.", tot: "$86.15", name: "Paper & Co.", amt: "−$86.15", line: "line2", badge: "badge2", rot: 3 },
  { m: "NORTHWIND AIR", tot: "$612.40", name: "Northwind Air", amt: "−$612.40", line: "line3", badge: "badge3", rot: -2 },
];

export const Matched: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [16.65, 17.1], [0, 1], ease.out);
  const out = tw(t, [18.72, 19.02], [0, 1], ease.in);
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(1, enter * 1.5) * (1 - out),
        transform: `translateY(${(1 - enter) * 160 - out * 60}px) scale(${1 - out * 0.12})`,
        filter: enter < 1 || out > 0 ? `blur(${(1 - enter) * 12 + out * 18}px)` : undefined,
      }}
    >
      <div style={{ position: "absolute", top: 120, width: 1920, textAlign: "center" }}>
        <Words id="matched" t={t} size={84} styles={{ 2: "accent" }} />
      </div>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <linearGradient id="ln" x1="0" x2="1">
            <stop offset="0" stopColor={C.amber} />
            <stop offset="1" stopColor={C.teal} />
          </linearGradient>
        </defs>
        {PAIRS.map((p, i) => {
          const y = 440 + i * 200;
          const d = tw(t, [ev(p.line), ev(p.line) + 0.3], [0, 1], ease.inOut);
          return (
            <g key={i} opacity={tw(t, [ev(p.line) - 0.05, ev(p.line)])}>
              <path
                d={`M 700 ${y} C 860 ${y - 70}, 920 ${y + 70}, 1080 ${y}`}
                fill="none"
                stroke="url(#ln)"
                strokeWidth={4}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - d}
                style={{ filter: "drop-shadow(0 0 8px rgba(255,181,71,0.8))" }}
              />
              <circle cx={700} cy={y} r={8} fill={C.amber} />
              <circle cx={1080} cy={y} r={8 * d} fill={C.teal} />
            </g>
          );
        })}
      </svg>
      {PAIRS.map((p, i) => {
        const y = 440 + i * 200;
        const inL = tw(t, [16.72 + i * 0.08, 17.15 + i * 0.08], [0, 1], ease.out);
        const badge = spr(t, ev(p.badge), { stiffness: 320, damping: 14 });
        return (
          <React.Fragment key={i}>
            <div
              style={{
                position: "absolute",
                left: 560,
                top: y - 88,
                transform: `translateX(${(1 - inL) * -300}px) rotate(${p.rot}deg)`,
                opacity: inL,
                filter: "drop-shadow(0 18px 24px rgba(0,0,0,0.5))",
              }}
            >
              <Paper w={128} merchant={p.m} total={p.tot} lines={3} />
            </div>
            <div
              style={{
                position: "absolute",
                left: 1080,
                top: y - 46,
                width: 600,
                whiteSpace: "nowrap",
                height: 92,
                ...glass(46),
                display: "flex",
                alignItems: "center",
                padding: "0 28px",
                boxSizing: "border-box",
                gap: 16,
                fontFamily: FONT.sans,
                color: C.text,
                transform: `translateX(${(1 - inL) * 300}px)`,
                opacity: inL,
                border: `1px solid rgba(95,227,204,${0.15 + 0.45 * badge})`,
              }}
            >
              <div style={{ fontSize: 26, fontWeight: 580 }}>{p.name}</div>
              <div style={{ fontSize: 24, color: C.textDim, fontVariantNumeric: "tabular-nums" }}>{p.amt}</div>
              <div
                style={{
                  marginLeft: "auto",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 16px",
                  borderRadius: 22,
                  background: "rgba(95,227,204,0.16)",
                  color: C.teal,
                  fontWeight: 650,
                  fontSize: 20,
                  transform: `scale(${badge})`,
                }}
              >
                <Link size={18} strokeWidth={2.6} /> Matched
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};

/* ───────────────────────── S10 · "Reconciled in real time, not at month end." ───────────────────────── */

export const Reconciled: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [18.75, 19.3], [0, 1], ease.out);
  const out = tw(t, [ev("calendarOut"), ev("calendarOut") + 0.38], [0, 1], ease.in);
  const s0 = ev("daysSweep");
  const sweep = tw(t, [s0, s0 + 1.35], [0, 31], (x) => x);
  const done = ev("reconciledDone");
  const ringP = tw(t, [s0, done], [0, 1], (x) => x);
  const ringPop = spr(t, done, { stiffness: 260, damping: 12 });
  const strike = tw(t, [ev("monthEndStrike"), ev("monthEndStrike") + 0.25], [0, 1], ease.inOut);
  const R = 92;
  const circ = 2 * Math.PI * R;
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(1, enter * 1.4) * (1 - out),
        transform: `translateY(${-out * 260}px)`,
        filter: out > 0 ? `blur(${out * 20}px)` : undefined,
      }}
    >
      {/* calendar plane */}
      <div style={{ position: "absolute", left: 790, top: 150, width: 1300, height: 1000, perspective: 1500 }}>
        <div
          style={{
            position: "absolute",
            left: 120,
            top: 120,
            width: 1060,
            transform: `rotateX(${50 - enter * 4}deg) rotateZ(${-12 + (t - 19) * 1.0}deg) translateY(${(1 - enter) * 300 - (t - 19) * 22}px)`,
            transformOrigin: "50% 50%",
            fontFamily: FONT.sans,
            color: C.text,
          }}
        >
          <div style={{ fontSize: 76, fontWeight: 650, letterSpacing: "-0.04em", marginBottom: 18 }}>March</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 140px)", gap: 12 }}>
            {Array.from({ length: 35 }).map((_, k) => {
              const day = k - 2; // month starts on Wednesday
              if (day < 0 || day > 30) return <div key={k} />;
              const lit = tw(sweep, [day, day + 1.2], [0, 1], ease.out);
              const isEnd = day === 30;
              return (
                <div
                  key={k}
                  style={{
                    height: 116,
                    borderRadius: 18,
                    background: isEnd
                      ? `rgba(255,90,95,${0.16 * (1 - strike)})`
                      : `rgba(${lit > 0 ? "95,227,204" : "255,255,255"},${0.05 + lit * 0.1})`,
                    border: `1px solid ${isEnd ? `rgba(255,90,95,${0.6 * (1 - strike) + 0.1})` : `rgba(95,227,204,${0.08 + lit * 0.35})`}`,
                    padding: 14,
                    boxSizing: "border-box",
                    position: "relative",
                    boxShadow: lit > 0 && lit < 1 ? `0 0 30px rgba(95,227,204,${0.6 * (1 - lit)})` : "none",
                  }}
                >
                  <div style={{ fontSize: 28, fontWeight: 600, opacity: 0.85 }}>{day + 1}</div>
                  {!isEnd ? (
                    <div style={{ position: "absolute", right: 14, bottom: 12, opacity: lit, transform: `scale(${0.5 + lit * 0.5})` }}>
                      <CheckCircle2 size={34} color={C.teal} />
                    </div>
                  ) : (
                    <div style={{ position: "absolute", left: 14, bottom: 12, right: 10, fontSize: 17, color: "#FFB3B5", lineHeight: 1.1 }}>
                      Month-end close
                      <div
                        style={{
                          position: "absolute",
                          left: -4,
                          top: "50%",
                          height: 3,
                          width: `${strike * 108}%`,
                          background: "#FFB3B5",
                          borderRadius: 2,
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {/* text */}
      <div style={{ position: "absolute", left: 110, top: 300, transform: `translateX(${(1 - enter) * -80}px)` }}>
        <Words id="reconciled" t={t} size={80} align="left" breakAfter={[1, 3]} styles={{ 2: "accent", 3: "accent", 4: "dim", 5: "dim", 6: "dim", 7: "dim" }} lineHeight={1.12} />
      </div>
      {/* reconciliation ring */}
      <div
        style={{
          position: "absolute",
          left: 1590,
          top: 70,
          width: 260,
          height: 260,
          borderRadius: "50%",
          ...glass(130),
          display: "grid",
          placeItems: "center",
          transform: `scale(${tw(t, [19.0, 19.4], [0.6, 1], ease.back) * (1 + ringPop * 0.06 - Math.max(0, ringPop - 1) * 0.06)})`,
          opacity: tw(t, [19.0, 19.3]),
          boxShadow: `0 0 ${ringPop * 70}px rgba(95,227,204,${ringPop * 0.45}), 0 40px 80px rgba(0,0,0,0.5)`,
          fontFamily: FONT.sans,
          color: C.text,
        }}
      >
        <svg width={260} height={260} style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
          <circle cx={130} cy={130} r={R} stroke="rgba(255,255,255,0.1)" strokeWidth={12} fill="none" />
          <circle
            cx={130}
            cy={130}
            r={R}
            stroke={C.teal}
            strokeWidth={12}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circ * ringP} ${circ}`}
            style={{ filter: "drop-shadow(0 0 8px rgba(95,227,204,0.8))" }}
          />
        </svg>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 54, fontWeight: 650, letterSpacing: "-0.04em", fontVariantNumeric: "tabular-nums" }}>
            {Math.round(ringP * 100)}%
          </div>
          <div style={{ fontSize: 19, color: C.textDim, marginTop: -4 }}>reconciled</div>
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 112,
          top: 690,
          padding: "12px 22px",
          borderRadius: 30,
          background: "rgba(95,227,204,0.14)",
          border: "1px solid rgba(95,227,204,0.4)",
          color: C.teal,
          fontFamily: FONT.sans,
          fontSize: 22,
          fontWeight: 620,
          display: "flex",
          gap: 10,
          alignItems: "center",
          transform: `scale(${spr(t, done + 0.1, { stiffness: 300, damping: 15 })})`,
        }}
      >
        <Check size={22} strokeWidth={3} /> 1,284 transactions · all clear
      </div>
    </AbsoluteFill>
  );
};

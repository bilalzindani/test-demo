import React from "react";
import { AbsoluteFill } from "remotion";
import { ArrowLeftRight, ArrowRight, ArrowUp, FileText, LayoutDashboard, MessageCircle, Receipt, Sun, Timer, TrendingUp, Zap } from "lucide-react";
import { C, FONT, glass, label } from "../theme";
import { ease, ev, keys, spr, tw, wordAt } from "../lib/time";
import { Words } from "../components/Words";
import { Orb } from "../components/Orb";
import { Glow } from "../components/Atmos";
import { Cursor } from "../components/Cursor";
import { useCut } from "../lib/cut";

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

/* ───────────────────────── S11 · "Then you get the full picture." ───────────────────────── */

export const Picture: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [22.3, 22.75], [0, 1], ease.out);
  const zoom = tw(t, [24.18, 24.52], [0, 1], ease.in);
  const grid = tw(t, [22.4, 23.4]);
  return (
    <AbsoluteFill style={{ opacity: enter }}>
      <AbsoluteFill style={{ background: "#07060A", opacity: enter }} />
      <Glow
        t={t}
        blobs={[
          { x: 960, y: 560, w: 1400, h: 700, color: `rgba(255,122,69,${0.12 + zoom * 0.4})` },
          { x: 960, y: 1150, w: 2000, h: 500, color: "rgba(232,80,110,0.18)" },
        ]}
      />
      <AbsoluteFill
        style={{
          opacity: grid * 0.5 * (1 - zoom),
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)",
          backgroundSize: "120px 120px",
          backgroundPosition: `${(t - 22) * -18}px ${(t - 22) * -12}px`,
          maskImage: "radial-gradient(ellipse 60% 60% at 50% 50%, black 20%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 60% 60% at 50% 50%, black 20%, transparent 75%)",
        }}
      />
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          transform: `scale(${1 + zoom * 0.95})`,
          filter: zoom > 0 ? `blur(${zoom * 16}px)` : undefined,
          opacity: 1 - zoom * 0.7,
        }}
      >
        <Words id="picture" t={t} size={100} styles={{ 4: "accent", 5: "accent" }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "#FFE9D2", opacity: zoom * 0.55 }} />
    </AbsoluteFill>
  );
};

/* ───────────────────────── S12 · Dashboard ───────────────────────── */

const Tile: React.FC<{ x: number; y: number; w: number; h: number; children: React.ReactNode; hi?: number }> = ({ x, y, w, h, children, hi = 0 }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: w,
      height: h,
      ...glass(26),
      padding: 30,
      boxSizing: "border-box",
      border: `1px solid rgba(255,181,71,${0.12 + hi * 0.45})`,
      boxShadow: `0 40px 90px rgba(0,0,0,0.5), 0 0 ${hi * 60}px rgba(255,140,80,${hi * 0.35}), inset 0 1px 0 rgba(255,255,255,0.14)`,
    }}
  >
    {children}
  </div>
);

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ ...label(22), color: C.textDim, fontWeight: 500, display: "flex", alignItems: "center", gap: 10 }}>{children}</div>
);

const IN = [42, 48, 45, 52, 58, 55, 61, 64, 60, 68, 72, 78];
const OUT = [38, 40, 44, 41, 45, 47, 46, 49, 50, 48, 51, 52];
const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

export const Dashboard: React.FC<{ t: number }> = ({ t }) => {
  const v3 = useCut() === "v3";
  const d0 = ev("drop2");
  const enter = tw(t, [d0 - 0.18, d0 + 0.45], [0, 1], ease.out);
  const out = tw(t, [ev("dashOut"), ev("dashOut") + 0.35], [0, 1], ease.in);
  // camera: focus point in dashboard space + zoom
  const T = [24.3, 25.55, 26.0, 26.55, 26.85, 27.3, 27.85, 29.4];
  const fx = keys(t, T, [560, 600, 920, 920, 1420, 1420, 800, 800]);
  const fy = keys(t, T, [270, 280, 665, 665, 280, 280, 450, 450]);
  const sc = keys(t, T, [1.95, 1.62, 1.32, 1.36, 1.7, 1.72, 0.97, 1.01]);
  const rx = keys(t, [24.3, 27.8, 29.4], [12, 6, 4]);
  const ry = keys(t, [24.3, 26.0, 27.8, 29.4], [-10, -4, 3, 6]);

  const pl = tw(t, [wordAt("dashboard", 1) - 0.1, wordAt("dashboard", 1) + 0.7], [0, 1], ease.out);
  const plFocus = tw(t, [24.6, 25.0]) * (1 - tw(t, [25.6, 25.9]));
  const chart = tw(t, [ev("chartDraw"), ev("chartDraw") + 0.9], [0, 1], ease.inOut);
  const chartFocus = tw(t, [25.85, 26.1]) * (1 - tw(t, [26.6, 26.85]));
  const runway = tw(t, [ev("runwayCount"), ev("runwayCount") + 0.55], [0, 1], ease.out);
  const runwayFocus = tw(t, [26.8, 27.0]) * (1 - tw(t, [27.4, 27.7]));
  const toast = spr(t, ev("morningToast") - 0.05, { stiffness: 200, damping: 19 });

  const W = 1600;
  const H = 900;
  const chartX = 300;
  const chartY = 560;
  const cw = 1230;
  const ch = 250;
  const step = cw / (IN.length - 1);
  const net = IN.map((v, i) => v - OUT[i] + 30);
  const pts = net.map((v, i) => [chartX + i * step, chartY + ch - (v / 60) * ch] as const);
  const line = pts.map((p, i) => `${i ? "L" : "M"} ${p[0]} ${p[1]}`).join(" ");
  const headIdx = Math.min(IN.length - 1, Math.floor(chart * (IN.length - 1)));
  const head = pts[headIdx];

  return (
    // v3 cuts straight onto the dashboard on the drop
    <AbsoluteFill style={{ opacity: (v3 ? 1 : Math.min(1, enter * 1.3)) * (1 - out) }}>
      <AbsoluteFill style={{ background: "var(--scene-bg, #08070B)" }} />
      <Glow
        t={t}
        blobs={[
          { x: 300, y: 1100, w: 1500, h: 600, color: "rgba(255,122,69,0.45)" },
          { x: 1500, y: 1120, w: 1500, h: 600, color: "rgba(255,181,71,0.35)", phase: 2 },
          { x: 1700, y: -100, w: 1100, h: 500, color: "rgba(156,140,255,0.18)", phase: 3 },
        ]}
      />
      <AbsoluteFill style={{ perspective: 2400, filter: out > 0 ? `blur(${out * 18}px)` : enter < 1 && !v3 ? `blur(${(1 - enter) * 16}px)` : undefined }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: W,
            height: H,
            transformOrigin: "0 0",
            transform: `translate(${960 - fx * sc}px, ${540 - fy * sc}px) scale(${sc * (1.08 - 0.08 * enter)})`,
          }}
        >
          <div style={{ position: "absolute", inset: 0, transform: `rotateX(${rx}deg) rotateY(${ry}deg)`, transformOrigin: `${fx}px ${fy}px`, fontFamily: FONT.sans, color: C.text }}>
            <div style={{ position: "absolute", inset: 0, ...glass(36, 0.8), background: "rgba(18,16,23,0.86)" }} />
            {/* sidebar */}
            <div style={{ position: "absolute", left: 34, top: 36, display: "flex", alignItems: "center", gap: 14 }}>
              <Orb size={40} t={t} glow={0.6} />
              <div style={{ fontSize: 32, fontWeight: 650, letterSpacing: "-0.045em" }}>penny</div>
            </div>
            {[
              [LayoutDashboard, "Overview"],
              [ArrowLeftRight, "Transactions"],
              [Receipt, "Receipts"],
              [FileText, "Reports"],
              [MessageCircle, "Ask Penny"],
            ].map(([Icon, label], i) => {
              const I = Icon as typeof LayoutDashboard;
              return (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    left: 22,
                    top: 130 + i * 64,
                    width: 210,
                    height: 50,
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    padding: "0 14px",
                    boxSizing: "border-box",
                    fontSize: 21,
                    background: i === 0 ? "rgba(255,255,255,0.08)" : "transparent",
                    color: i === 0 ? C.text : C.textDim,
                  }}
                >
                  <I size={22} /> {label as string}
                </div>
              );
            })}
            {/* header */}
            <div style={{ position: "absolute", left: 300, top: 34, fontSize: 40, fontWeight: 650, letterSpacing: "-0.04em" }}>Overview</div>
            <div style={{ position: "absolute", left: 500, top: 42, padding: "6px 16px", borderRadius: 18, background: "rgba(255,255,255,0.07)", fontSize: 19, color: C.textDim }}>
              March · live
            </div>
            <div style={{ position: "absolute", right: 40, top: 40, display: "flex", alignItems: "center", gap: 10, fontSize: 19, color: C.teal }}>
              <div style={{ width: 10, height: 10, borderRadius: "50%", background: C.teal, boxShadow: `0 0 12px ${C.teal}`, opacity: 0.5 + 0.5 * Math.sin(t * 6) }} />
              Synced just now
            </div>
            {/* P&L */}
            <Tile x={300} y={120} w={640} h={400} hi={plFocus}>
              <Label>Profit &amp; Loss · this month</Label>
              {[
                ["Revenue", 128400, 1, C.teal],
                ["Expenses", 80190, 0.62, C.copper],
                ["Net profit", 48210, 0.38, C.amber],
              ].map(([k, v, w, col], i) => (
                <div key={i} style={{ marginTop: i === 0 ? 30 : 22 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24 }}>
                    <span style={{ color: C.textDim }}>{k as string}</span>
                    <span style={{ fontWeight: 620, fontVariantNumeric: "tabular-nums" }}>{money((v as number) * pl)}</span>
                  </div>
                  <div style={{ height: 14, borderRadius: 7, background: "rgba(255,255,255,0.07)", marginTop: 10 }}>
                    <div style={{ height: "100%", width: `${(w as number) * pl * 100}%`, borderRadius: 7, background: col as string, boxShadow: `0 0 16px ${col}` }} />
                  </div>
                </div>
              ))}
              <div style={{ position: "absolute", right: 30, top: 26, padding: "5px 14px", borderRadius: 16, background: "rgba(126,224,138,0.15)", color: "#7EE08A", fontSize: 19, fontWeight: 650, display: "flex", gap: 6, alignItems: "center", opacity: pl }}>
                <TrendingUp size={18} /> +12.4%
              </div>
            </Tile>
            {/* cash */}
            <Tile x={965} y={120} w={300} h={400}>
              <Label>Cash on hand</Label>
              <div style={{ fontSize: 46, fontWeight: 650, letterSpacing: "-0.04em", marginTop: 18, fontVariantNumeric: "tabular-nums" }}>{money(312940 * tw(t, [24.5, 25.6]))}</div>
              <svg width={240} height={150} style={{ marginTop: 34 }}>
                <path d="M0 120 C 30 110, 50 125, 80 95 S 140 90, 160 60 S 210 40, 240 20" fill="none" stroke={C.amber} strokeWidth={4} strokeLinecap="round" />
                <path d="M0 120 C 30 110, 50 125, 80 95 S 140 90, 160 60 S 210 40, 240 20 L 240 150 L 0 150 Z" fill="rgba(255,181,71,0.12)" />
              </svg>
            </Tile>
            {/* runway */}
            <Tile x={1290} y={120} w={280} h={400} hi={runwayFocus}>
              <Label>Runway</Label>
              <svg width={220} height={130} style={{ marginTop: 30 }}>
                <path d="M 20 120 A 90 90 0 0 1 200 120" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={16} strokeLinecap="round" />
                <path
                  d="M 20 120 A 90 90 0 0 1 200 120"
                  fill="none"
                  stroke={C.teal}
                  strokeWidth={16}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray={`${runway * 0.75} 1`}
                  style={{ filter: "drop-shadow(0 0 10px rgba(95,227,204,0.7))" }}
                />
              </svg>
              <div style={{ fontSize: 64, fontWeight: 650, letterSpacing: "-0.05em", marginTop: -10, fontVariantNumeric: "tabular-nums" }}>
                {Math.round(18 * runway)}
                <span style={{ fontSize: 28, color: C.textDim, marginLeft: 8, letterSpacing: "-0.02em" }}>months</span>
              </div>
            </Tile>
            {/* cash flow chart */}
            <Tile x={270} y={545} w={1300} h={330} hi={chartFocus}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <Label>Cash flow · last 12 months</Label>
                <div style={{ display: "flex", gap: 22, ...label(18), color: C.textDim }}>
                  <span><span style={{ color: C.teal }}>●</span> In</span>
                  <span><span style={{ color: C.copper }}>●</span> Out</span>
                  <span><span style={{ color: C.amber }}>●</span> Net</span>
                </div>
              </div>
            </Tile>
            <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
              {IN.map((v, i) => {
                const g = tw(t, [24.55 + i * 0.04, 25.0 + i * 0.04], [0, 1], ease.out);
                const x = chartX + i * step;
                return (
                  <g key={i}>
                    <rect x={x - 22} y={chartY + ch - (v / 90) * ch * g} width={18} height={(v / 90) * ch * g} rx={5} fill="rgba(95,227,204,0.55)" />
                    <rect x={x + 2} y={chartY + ch - (OUT[i] / 90) * ch * g} width={18} height={(OUT[i] / 90) * ch * g} rx={5} fill="rgba(255,122,69,0.55)" />
                    <text x={x} y={chartY + ch + 34} fill="rgba(246,241,234,0.4)" fontSize={17} textAnchor="middle" style={{ fontFamily: "var(--font-label)" }}>
                      {MONTHS[i]}
                    </text>
                  </g>
                );
              })}
              <path d={line} fill="none" stroke={C.amber} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={`${chart} 1`} style={{ filter: "drop-shadow(0 0 10px rgba(255,181,71,0.9))" }} />
              {chart > 0 ? <circle cx={head[0]} cy={head[1]} r={10 + Math.sin(t * 10) * 2} fill="#FFF1DC" style={{ filter: "drop-shadow(0 0 12px #FFB547)" }} /> : null}
            </svg>
          </div>
        </div>
      </AbsoluteFill>
      {/* morning brief toast (screen space) */}
      <div
        style={{
          position: "absolute",
          right: 70,
          top: 70,
          width: 560,
          ...glass(26),
          background: "rgba(30,26,36,0.92)",
          padding: "22px 26px",
          boxSizing: "border-box",
          display: "flex",
          gap: 18,
          fontFamily: FONT.sans,
          color: C.text,
          transform: `translateX(${(1 - toast) * 700}px)`,
          opacity: toast > 0 ? 1 : 0,
        }}
      >
        <div style={{ width: 56, height: 56, borderRadius: 16, background: `linear-gradient(135deg, ${C.amber}, ${C.copper})`, display: "grid", placeItems: "center", flexShrink: 0 }}>
          <Sun size={30} color="#fff" />
        </div>
        <div>
          <div style={{ fontSize: 18, color: C.textDim }}>Penny · 7:00 AM</div>
          <div style={{ fontSize: 24, fontWeight: 620, marginTop: 2 }}>Your morning brief is ready</div>
          <div style={{ fontSize: 19, color: C.textDim, marginTop: 4 }}>Cash up $12.4k this week · 3 bills due Friday</div>
        </div>
      </div>
      {v3 ? <ProofChip t={t} /> : null}
    </AbsoluteFill>
  );
};

/** v3 only: the proof number. Month-end close counts down from 12 days and lands on 4 hours. */
const ProofChip: React.FC<{ t: number }> = ({ t }) => {
  const t0 = 27.95; // v3 cue proofIn
  const c0 = 28.15; // proofCount
  const c1 = 28.9; // proofDone (+0.05)
  const inP = spr(t, t0, { stiffness: 210, damping: 20 });
  const roll = tw(t, [c0, c1], [0, 1], ease.inOut);
  const done = spr(t, c1 + 0.03, { stiffness: 320, damping: 13 });
  const flipped = t >= c1 + 0.03;
  const days = Math.max(1, Math.ceil(12 * (1 - roll) - 1e-6));
  return (
    <div
      style={{
        position: "absolute",
        left: 70,
        bottom: 76,
        width: 640,
        ...glass(28),
        background: "rgba(30,26,36,0.95)",
        padding: "24px 30px",
        boxSizing: "border-box",
        display: "flex",
        gap: 24,
        alignItems: "center",
        fontFamily: FONT.sans,
        color: C.text,
        transform: `translateX(${(1 - inP) * -780}px)`,
        opacity: inP > 0.001 ? 1 : 0,
        boxShadow: `0 40px 80px -20px rgba(74,38,26,0.55), 0 0 ${done * 60}px rgba(95,227,204,${done * 0.35})`,
      }}
    >
      <div style={{ width: 68, height: 68, borderRadius: 20, background: `linear-gradient(135deg, ${C.teal}, ${C.tealDeep})`, display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Timer size={36} color="#fff" strokeWidth={2.2} />
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ ...label(21), color: C.textDim }}>Month-end close</div>
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 4, height: 68 }}>
          <span style={{ position: "relative", fontSize: 30, color: C.textFaint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
            12 days
            <span style={{ position: "absolute", left: -3, top: "52%", height: 3, width: `${roll * 106}%`, background: C.red, borderRadius: 2 }} />
          </span>
          <ArrowRight size={28} color={C.textDim} />
          <span
            style={{
              fontSize: 58,
              fontWeight: 650,
              letterSpacing: "-0.045em",
              fontVariantNumeric: "tabular-nums",
              whiteSpace: "nowrap",
              color: flipped ? C.teal : C.text,
              display: "inline-block",
              transform: `scale(${flipped ? 0.7 + 0.3 * done : 1})`,
              transformOrigin: "0% 60%",
              textShadow: flipped ? `0 0 ${24 * done}px rgba(95,227,204,0.6)` : undefined,
            }}
          >
            {flipped ? "4 hrs" : `${days} day${days === 1 ? "" : "s"}`}
          </span>
        </div>
      </div>
    </div>
  );
};

/* ───────────────────────── S13 · "Need an answer? Just ask." ───────────────────────── */

const QUERY = "How much did we spend on software this quarter?";
const SPEND = [
  ["Design tools", 6240],
  ["Cloud hosting", 5180],
  ["CRM", 4300],
  ["Other", 2700],
] as const;

export const Ask: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [29.25, 29.7], [0, 1], ease.out);
  const out = tw(t, [33.82, 34.12], [0, 1], ease.in);
  const send = ev("send");
  const typed = Math.round(tw(t, [ev("typing"), ev("typing") + 1.1], [0, QUERY.length], (x) => x));
  const sent = tw(t, [send, send + 0.45], [0, 1], ease.inOut);
  const focus = tw(t, [ev("inputClick"), ev("inputClick") + 0.2]);
  const think = tw(t, [send + 0.15, send + 0.35]) * (1 - tw(t, [ev("answerPop") - 0.05, ev("answerPop") + 0.1]));
  const ans = spr(t, ev("answerPop"), { stiffness: 220, damping: 18 });
  const lines = tw(t, [ev("lightLines"), ev("lightLines") + 0.7], [0, 1], ease.out);
  const inputY = 540 + sent * 380;
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(1, enter * 1.4) * (1 - out),
        transform: `scale(${1.08 - 0.08 * enter - out * 0.06})`,
        filter: enter < 1 || out > 0 ? `blur(${(1 - enter) * 12 + out * 16}px)` : undefined,
        fontFamily: FONT.sans,
        color: C.text,
      }}
    >
      <AbsoluteFill style={{ background: "var(--scene-bg, #08070B)" }} />
      <Glow
        t={t}
        blobs={[
          { x: 960, y: 1160, w: 2200, h: 700, color: "rgba(255,122,69,0.5)" },
          { x: 360, y: 980, w: 1000, h: 500, color: "rgba(232,80,110,0.3)", phase: 2 },
          { x: 1600, y: 1000, w: 1000, h: 500, color: "rgba(255,181,71,0.3)", phase: 4 },
        ]}
      />
      {/* headline before sending */}
      <div style={{ position: "absolute", top: 300, width: 1920, textAlign: "center", opacity: 1 - sent, transform: `translateY(${-sent * 60}px)` }}>
        <Words id="ask" t={t} size={84} styles={{ 3: "accent", 4: "accent" }} />
      </div>
      {/* sent bubble */}
      <div
        style={{
          position: "absolute",
          right: 240,
          top: 150,
          maxWidth: 820,
          padding: "22px 30px",
          borderRadius: "30px 30px 8px 30px",
          background: `linear-gradient(135deg, ${C.copper}, ${C.rose})`,
          fontSize: 30,
          fontWeight: 560,
          letterSpacing: "-0.02em",
          opacity: sent,
          transform: `translateY(${(1 - sent) * 300}px) scale(${0.9 + 0.1 * sent})`,
          transformOrigin: "100% 100%",
          boxShadow: "0 20px 50px rgba(255,90,90,0.35)",
        }}
      >
        {QUERY}
      </div>
      {/* Penny thinking / answer */}
      <div style={{ position: "absolute", left: 240, top: 300, opacity: tw(t, [send + 0.1, send + 0.3]) }}>
        <Orb size={78} t={t} energy={think} glow={0.8 + think} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 350,
          top: 318,
          fontSize: 28,
          opacity: think,
          backgroundImage: `linear-gradient(90deg, var(--floor-dim, ${C.textFaint}) 0%, var(--floor-fg, ${C.text}) 50%, var(--floor-dim, ${C.textFaint}) 100%)`,
          backgroundSize: "200% 100%",
          backgroundPosition: `${200 - ((t * 140) % 200)}% 0`,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
        }}
      >
        Pulling your numbers…
      </div>
      <div
        style={{
          position: "absolute",
          left: 350,
          top: 300,
          width: 1060,
          ...glass(30),
          padding: "34px 40px",
          boxSizing: "border-box",
          opacity: ans,
          transform: `translateY(${(1 - ans) * 40}px) scale(${0.94 + 0.06 * ans})`,
          transformOrigin: "0% 0%",
        }}
      >
        <div style={{ fontSize: 32, lineHeight: 1.35, letterSpacing: "-0.02em" }}>
          You spent <span style={{ color: C.amber, fontWeight: 680 }}>$18,420</span> on software this quarter,{" "}
          <span style={{ color: "#7EE08A" }}>9% less</span> than last quarter.
        </div>
        {SPEND.map(([k, v], i) => {
          const g = tw(t, [ev(`bar${i}`), ev(`bar${i}`) + 0.35], [0, 1], ease.out);
          return (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 20, marginTop: i === 0 ? 30 : 14, fontSize: 23 }}>
              <div style={{ width: 190, color: C.textDim }}>{k}</div>
              <div style={{ flex: 1, height: 16, borderRadius: 8, background: "rgba(255,255,255,0.06)" }}>
                <div style={{ width: `${(v / 6240) * 100 * g}%`, height: "100%", borderRadius: 8, background: `linear-gradient(90deg, ${C.copper}, ${C.amber})` }} />
              </div>
              <div style={{ width: 110, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{money(v * g)}</div>
            </div>
          );
        })}
      </div>
      {/* "answered in seconds" pill with light streaks */}
      <div style={{ position: "absolute", left: 0, top: 790, width: 1920, height: 4, opacity: lines * (1 - tw(t, [33.3, 33.8])) }}>
        {[-1, 1].map((dir) => (
          <div
            key={dir}
            style={{
              position: "absolute",
              top: 0,
              left: dir < 0 ? 960 - 960 * lines : 960,
              width: 960 * lines,
              height: 3,
              background: `linear-gradient(${dir < 0 ? 270 : 90}deg, rgba(255,230,200,0.95), rgba(255,181,71,0.6) 40%, rgba(95,227,204,0) 100%)`,
              boxShadow: "0 0 18px rgba(255,181,71,0.9)",
            }}
          />
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 960 - 190,
          top: 762,
          width: 380,
          height: 60,
          borderRadius: 30,
          ...glass(30),
          background: "rgba(30,26,36,0.95)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          fontSize: 23,
          fontWeight: 600,
          color: C.amber,
          transform: `scale(${spr(t, ev("lightLines") - 0.05, { stiffness: 300, damping: 16 })})`,
          boxShadow: `0 0 ${50 * lines}px rgba(255,181,71,0.5)`,
        }}
      >
        <Zap size={22} fill={C.amber} /> Answered in 1.2 seconds
      </div>
      {/* input */}
      <div
        style={{
          position: "absolute",
          left: 960 - 560,
          top: inputY - 56,
          width: 1120,
          height: 112,
          borderRadius: 56,
          ...glass(56),
          background: "rgba(24,21,29,0.92)",
          border: `1.5px solid rgba(255,140,80,${0.15 + focus * 0.55 * (1 - sent)})`,
          boxShadow: `0 0 ${focus * (1 - sent) * 50}px rgba(255,122,69,0.4), 0 30px 70px rgba(0,0,0,0.5)`,
          display: "flex",
          alignItems: "center",
          gap: 20,
          padding: "0 22px 0 26px",
          boxSizing: "border-box",
          opacity: 1 - out,
        }}
      >
        <Orb size={56} t={t} glow={0.5} />
        <div style={{ fontSize: 30, letterSpacing: "-0.02em", color: typed > 0 && sent < 0.5 ? C.text : C.textFaint, flex: 1, whiteSpace: "nowrap", overflow: "hidden" }}>
          {sent >= 0.5 ? "Ask a follow-up…" : typed > 0 ? QUERY.slice(0, typed) : "Ask Penny anything…"}
          {focus > 0 && sent < 0.5 && Math.floor(t * 3) % 2 === 0 ? <span style={{ color: C.amber }}>|</span> : null}
        </div>
        <div
          style={{
            width: 70,
            height: 70,
            borderRadius: "50%",
            background: typed === QUERY.length ? `linear-gradient(135deg, ${C.copper}, ${C.amber})` : "rgba(255,255,255,0.1)",
            display: "grid",
            placeItems: "center",
            transform: `scale(${t > send - 0.05 && t < send + 0.15 ? 0.88 : 1})`,
          }}
        >
          <ArrowUp size={34} color="#fff" strokeWidth={2.6} />
        </div>
      </div>
      <Cursor
        t={t}
        path={[
          { t: 29.35, x: 1500, y: 980 },
          { t: 29.68, x: 900, y: 556 },
          { t: 30.6, x: 1290, y: 640 },
          { t: 31.05, x: 1442, y: 556 },
          { t: 31.6, x: 1600, y: 860 },
        ]}
        clicks={[ev("inputClick"), send]}
        vanish={31.7}
      />
    </AbsoluteFill>
  );
};

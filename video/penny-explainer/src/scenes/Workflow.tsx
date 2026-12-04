import React from "react";
import { AbsoluteFill } from "remotion";
import { Camera, Check, CreditCard, Landmark, Link2, Lock, PiggyBank, ScanLine, Sparkles, Wallet } from "lucide-react";
import { C, FONT, glass } from "../theme";
import { ease, ev, keys, spr, tw } from "../lib/time";
import { Words } from "../components/Words";
import { Orb } from "../components/Orb";
import { Cursor } from "../components/Cursor";

/* ───────────────────────── S4 · "Let me show you how it works." ───────────────────────── */

export const Show: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [7.4, 7.9], [0, 1], ease.out);
  const out = tw(t, [9.08, 9.4], [0, 1], ease.in);
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        transform: `scale(${1.25 - 0.25 * enter - out * 0.08}) translateY(${-out * 70}px)`,
        filter: enter < 1 || out > 0 ? `blur(${(1 - enter) * 12 + out * 16}px)` : undefined,
        opacity: Math.min(1, enter * 1.5) * (1 - out),
      }}
    >
      <div style={{ position: "absolute", top: 330, left: 960 - 36, transform: `scale(${spr(t, 7.45, { damping: 14 })})` }}>
        <Orb size={72} t={t} glow={0.9} energy={0.4} />
      </div>
      <Words id="show" t={t} size={88} styles={{ 4: "dim", 5: "dim", 6: "dim" }} />
    </AbsoluteFill>
  );
};

/* ───────────────────────── S5 · "Connect your bank and cards," ───────────────────────── */

const CARD_W = 900;
const CARD_X = 960 - CARD_W / 2;
const CARD_Y = 196;
const ROW_Y0 = 186; // row top inside card
const ROW_H = 96;
const ROW_GAP = 12;
const TOGGLE_X = CARD_W - 44 - 76; // toggle left inside card

const ACCOUNTS = [
  { icon: Landmark, name: "Business Checking", sub: "•••• 4821", ev: "toggle1" },
  { icon: CreditCard, name: "Company Card", sub: "•••• 1907", ev: "toggle2" },
  { icon: PiggyBank, name: "Reserve Savings", sub: "•••• 5530", ev: "toggle3" },
  { icon: Wallet, name: "Payments Balance", sub: "Online sales", ev: "toggle4" },
];

const Toggle: React.FC<{ on: number }> = ({ on }) => (
  <div
    style={{
      width: 76,
      height: 42,
      borderRadius: 21,
      background: `linear-gradient(90deg, rgba(95,227,204,${on}) , rgba(30,156,138,${on}))`,
      backgroundColor: "rgba(255,255,255,0.13)",
      position: "relative",
      boxShadow: on > 0.5 ? `0 0 22px rgba(95,227,204,${0.45 * on})` : "none",
    }}
  >
    <div
      style={{
        position: "absolute",
        top: 4,
        left: 4 + on * 34,
        width: 34,
        height: 34,
        borderRadius: "50%",
        background: "#fff",
        boxShadow: "0 3px 8px rgba(0,0,0,0.35)",
      }}
    />
  </div>
);

export const Connect: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [ev("cardRise") - 0.05, ev("cardRise") + 0.55], [0, 1], ease.out);
  const out = tw(t, [ev("whipToReceipts") - 0.02, ev("whipToReceipts") + 0.24], [0, 1], ease.in);
  const tiltY = keys(t, [9.8, 11.0], [0, -5]);
  const connected = ACCOUNTS.filter((a) => t >= ev(a.ev)).length;
  const toggleY = (i: number) => CARD_Y + ROW_Y0 + i * (ROW_H + ROW_GAP) + ROW_H / 2;
  return (
    <AbsoluteFill style={{ perspective: 2200 }}>
      <AbsoluteFill
        style={{
          transform: `translateX(${-out * 1500}px) translateY(${(1 - enter) * 320}px) rotateX(${(1 - enter) * 26}deg) rotateY(${tiltY}deg) scale(${0.9 + 0.1 * enter})`,
          opacity: Math.min(1, enter * 1.4),
          filter: out > 0 ? `blur(${out * 26}px)` : undefined,
        }}
      >
        <div style={{ position: "absolute", left: CARD_X, top: CARD_Y, width: CARD_W, height: 690, ...glass(34), fontFamily: FONT.sans, color: C.text }}>
          <div style={{ position: "absolute", left: 44, top: 44, display: "flex", gap: 22, alignItems: "center" }}>
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: 20,
                background: `linear-gradient(135deg, ${C.copper}, ${C.blush})`,
                display: "grid",
                placeItems: "center",
                boxShadow: "0 10px 30px rgba(255,122,69,0.45)",
              }}
            >
              <Link2 size={36} color="#fff" />
            </div>
            <div>
              <div style={{ fontSize: 40, fontWeight: 620, letterSpacing: "-0.03em" }}>Connect your accounts</div>
              <div style={{ fontSize: 22, color: C.textDim, marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
                <Lock size={18} /> Read-only · bank-grade encryption
              </div>
            </div>
          </div>
          {ACCOUNTS.map((a, i) => {
            const rowIn = tw(t, [ev("cardRise") + 0.15 + i * 0.07, ev("cardRise") + 0.6 + i * 0.07], [0, 1], ease.out);
            const on = tw(t, [ev(a.ev), ev(a.ev) + 0.16], [0, 1], ease.out);
            const badge = spr(t, ev(a.ev) + 0.05, { stiffness: 300, damping: 16 });
            const Icon = a.icon;
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: 32,
                  right: 32,
                  top: ROW_Y0 + i * (ROW_H + ROW_GAP),
                  height: ROW_H,
                  borderRadius: 22,
                  background: `rgba(255,255,255,${0.04 + on * 0.03})`,
                  border: `1px solid rgba(95,227,204,${on * 0.35})`,
                  display: "flex",
                  alignItems: "center",
                  padding: "0 24px",
                  gap: 20,
                  opacity: rowIn,
                  transform: `translateY(${(1 - rowIn) * 30}px)`,
                }}
              >
                <div style={{ width: 56, height: 56, borderRadius: 16, background: "rgba(255,255,255,0.08)", display: "grid", placeItems: "center" }}>
                  <Icon size={28} color={C.peach} />
                </div>
                <div>
                  <div style={{ fontSize: 27, fontWeight: 580, letterSpacing: "-0.02em" }}>{a.name}</div>
                  <div style={{ fontSize: 20, color: C.textFaint, marginTop: 2 }}>{a.sub}</div>
                </div>
                <div
                  style={{
                    marginLeft: "auto",
                    marginRight: 22,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: C.teal,
                    fontSize: 21,
                    fontWeight: 600,
                    opacity: badge,
                    transform: `scale(${0.6 + 0.4 * badge})`,
                  }}
                >
                  <Check size={22} strokeWidth={3} /> Connected
                </div>
                <Toggle on={on} />
              </div>
            );
          })}
          <div style={{ position: "absolute", left: 44, right: 44, bottom: 40 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 21, color: C.textDim }}>
              <span>
                {connected} of 4 connected
              </span>
              <span style={{ color: connected === 4 ? C.teal : C.textDim }}>{connected === 4 ? "All set" : "Syncing…"}</span>
            </div>
            <div style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,0.08)", marginTop: 12, overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${keys(t, [9.9, ev("toggle1") + 0.15, ev("toggle4") + 0.2], [0, 25, 100], ease.out)}%`,
                  borderRadius: 4,
                  background: `linear-gradient(90deg, ${C.copper}, ${C.amber}, ${C.teal})`,
                }}
              />
            </div>
          </div>
        </div>
        <Cursor
          t={t}
          path={[
            { t: 9.5, x: 1620, y: 980 },
            { t: 9.92, x: CARD_X + TOGGLE_X + 46, y: toggleY(0) + 4 },
            { t: 10.5, x: CARD_X + TOGGLE_X + 120, y: toggleY(2) + 40 },
            { t: 11.1, x: 1560, y: 900 },
          ]}
          clicks={[ev("toggle1")]}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ───────────────────────── S6 · "snap your receipts," ───────────────────────── */

export const Paper: React.FC<{ w?: number; merchant: string; total: string; scan?: number; lines?: number }> = ({
  w = 250,
  merchant,
  total,
  scan = -1,
  lines = 5,
}) => {
  const h = w * 1.38;
  const zig = Array.from({ length: 21 })
    .map((_, i) => `${100 - (i / 20) * 100}% ${i % 2 === 0 ? 100 : 97}%`)
    .join(", ");
  const hl = (y: number) => (scan >= 0 && scan * h > y ? 1 : 0);
  return (
    <div
      style={{
        width: w,
        height: h,
        background: "linear-gradient(180deg, #FFFDF8 0%, #F3ECE1 100%)",
        clipPath: `polygon(0% 0%, 100% 0%, ${zig})`,
        padding: w * 0.09,
        boxSizing: "border-box",
        fontFamily: "'Courier New', monospace",
        color: "#2B2620",
        position: "relative",
      }}
    >
      <div style={{ fontFamily: FONT.sans, fontWeight: 750, fontSize: w * 0.085, textAlign: "center", letterSpacing: "0.04em", outline: hl(w * 0.12) ? `3px solid ${C.teal}` : "none", borderRadius: 4 }}>
        {merchant}
      </div>
      <div style={{ fontSize: w * 0.05, textAlign: "center", opacity: 0.55, marginTop: 4 }}>MAR 14 · 08:42</div>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} style={{ display: "flex", justifyContent: "space-between", marginTop: w * 0.05 }}>
          <div style={{ height: w * 0.03, width: `${45 + ((i * 37) % 30)}%`, background: "rgba(43,38,32,0.22)", borderRadius: 3 }} />
          <div style={{ height: w * 0.03, width: "16%", background: "rgba(43,38,32,0.22)", borderRadius: 3 }} />
        </div>
      ))}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: w * 0.08,
          fontWeight: 700,
          fontSize: w * 0.07,
          fontFamily: FONT.sans,
          outline: hl(h * 0.78) ? `3px solid ${C.teal}` : "none",
          borderRadius: 4,
          padding: "0 4px",
        }}
      >
        <span>TOTAL</span>
        <span>{total}</span>
      </div>
      {scan >= 0 && scan <= 1 ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: scan * h - 2,
            height: 4,
            background: C.teal,
            boxShadow: `0 0 18px 6px rgba(95,227,204,0.75), 0 -40px 60px rgba(95,227,204,0.25)`,
          }}
        />
      ) : null}
    </div>
  );
};

const FIELDS = [
  ["Merchant", "Corner Café"],
  ["Date", "Mar 14"],
  ["Total", "$14.20"],
  ["Tax", "$1.18"],
];

export const Snap: React.FC<{ t: number }> = ({ t }) => {
  const enter = tw(t, [ev("whipToReceipts"), ev("whipToReceipts") + 0.3], [0, 1], ease.out);
  const out = tw(t, [12.42, 12.68], [0, 1], ease.in);
  const flash = tw(t, [ev("shutter") - 0.02, ev("shutter") + 0.03]) * (1 - tw(t, [ev("shutter") + 0.05, ev("shutter") + 0.3]));
  const scan = tw(t, [ev("scan"), ev("scan") + 0.5], [0, 1], ease.inOut);
  const rcpts = [
    { e: "receipt3", rot: 7, dx: 36, dy: 22, m: "PAPER & CO.", tot: "$86.15" },
    { e: "receipt2", rot: -6, dx: -30, dy: 12, m: "NORTHWIND AIR", tot: "$612.40" },
    { e: "receipt1", rot: -1.5, dx: 0, dy: 0, m: "CORNER CAFÉ", tot: "$14.20" },
  ];
  return (
    <AbsoluteFill style={{ perspective: 2200 }}>
      <AbsoluteFill
        style={{
          transform: `translateX(${(1 - enter) * 1500}px) scale(${1 - out * 0.35}) rotateY(${4 - t * 0.5}deg)`,
          filter: enter < 1 || out > 0 ? `blur(${(1 - enter) * 26 + out * 18}px)` : undefined,
          opacity: 1 - out,
        }}
      >
        {/* capture card */}
        <div style={{ position: "absolute", left: 300, top: 200, width: 600, height: 680, ...glass(34), fontFamily: FONT.sans, color: C.text }}>
          <div style={{ position: "absolute", left: 40, top: 36, display: "flex", gap: 16, alignItems: "center" }}>
            <Camera size={32} color={C.peach} />
            <div style={{ fontSize: 34, fontWeight: 620, letterSpacing: "-0.03em" }}>Receipts</div>
          </div>
          <div
            style={{
              position: "absolute",
              left: 40,
              right: 40,
              top: 110,
              bottom: 40,
              borderRadius: 26,
              border: "2px dashed rgba(255,255,255,0.2)",
              background: "rgba(255,255,255,0.03)",
            }}
          />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 64, textAlign: "center", fontSize: 21, color: C.textFaint }}>
            Snap a photo or forward to receipts@penny
          </div>
          {rcpts.map((r, i) => {
            const land = spr(t, ev(r.e) - 0.12, { stiffness: 170, damping: 19 });
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: 175 + r.dx,
                  top: 150 + r.dy,
                  transform: `translate(${(1 - land) * 700}px, ${(1 - land) * -620}px) rotate(${r.rot + (1 - land) * 40}deg)`,
                  opacity: land > 0 ? 1 : 0,
                  filter: "drop-shadow(0 24px 30px rgba(0,0,0,0.45))",
                }}
              >
                <Paper merchant={r.m} total={r.tot} scan={i === 2 ? scan : -1} />
              </div>
            );
          })}
        </div>
        {/* extracted card */}
        <div style={{ position: "absolute", left: 960, top: 260, width: 640, height: 560, ...glass(34), fontFamily: FONT.sans, color: C.text, padding: 40, boxSizing: "border-box" }}>
          <div style={{ display: "flex", gap: 14, alignItems: "center", fontSize: 30, fontWeight: 620, letterSpacing: "-0.03em" }}>
            <ScanLine size={30} color={C.teal} /> Read by Penny
          </div>
          {FIELDS.map(([k, v], i) => {
            const p = tw(t, [ev("scan") + 0.12 + i * 0.1, ev("scan") + 0.4 + i * 0.1], [0, 1], ease.out);
            return (
              <div
                key={k}
                style={{
                  display: "flex",
                  alignItems: "center",
                  marginTop: i === 0 ? 34 : 14,
                  height: 70,
                  borderRadius: 18,
                  background: "rgba(255,255,255,0.05)",
                  padding: "0 22px",
                  fontSize: 25,
                }}
              >
                <span style={{ color: C.textDim, width: 150 }}>{k}</span>
                <span style={{ opacity: p, filter: p < 1 ? `blur(${(1 - p) * 8}px)` : undefined, fontWeight: 560 }}>{v}</span>
                <span style={{ marginLeft: "auto", opacity: p }}>
                  <Check size={24} color={C.teal} strokeWidth={3} />
                </span>
              </div>
            );
          })}
          <div style={{ marginTop: 22, display: "flex", gap: 12, alignItems: "center", opacity: tw(t, [ev("scan") + 0.5, ev("scan") + 0.7]) }}>
            <span style={{ fontSize: 22, color: C.textDim }}>Category</span>
            <span style={{ fontSize: 22, padding: "6px 16px", borderRadius: 20, background: "rgba(255,181,71,0.16)", color: C.amber, fontWeight: 600 }}>Meals</span>
          </div>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "#FFF6EA", opacity: flash * 0.75 }} />
    </AbsoluteFill>
  );
};

/* ───────────────────────── S7 · "and I'll handle the rest." ───────────────────────── */

export const Rest: React.FC<{ t: number }> = ({ t }) => {
  const click = ev("restClick");
  const enter = tw(t, [12.42, 12.85], [0, 1], ease.out);
  const pop = spr(t, ev("restIn"), { stiffness: 220, damping: 15 });
  const press = t > click - 0.06 && t < click + 0.16 ? 0.94 : 1;
  const burst = tw(t, [click + 0.04, click + 0.75], [0, 1], ease.out);
  const zoom = tw(t, [14.0, 14.4], [0, 1], ease.in);
  const spin = (t - 12.4) * 120 + burst * 220;
  return (
    <AbsoluteFill
      style={{
        transform: `scale(${1.15 - 0.15 * enter + zoom * 0.85})`,
        transformOrigin: "960px 690px",
        filter: zoom > 0 ? `blur(${zoom * 14}px)` : enter < 1 ? `blur(${(1 - enter) * 10}px)` : undefined,
        opacity: Math.min(1, enter * 1.6) * (1 - tw(t, [14.25, 14.45])),
      }}
    >
      <div style={{ position: "absolute", top: 330, width: 1920, textAlign: "center" }}>
        <Words id="rest" t={t} size={80} styles={{ 4: "accent" }} />
      </div>
      {/* light burst */}
      <div
        style={{
          position: "absolute",
          left: 960 - 900,
          top: 690 - 900,
          width: 1800,
          height: 1800,
          borderRadius: "50%",
          background: `radial-gradient(circle, rgba(255,236,210,${0.85 * burst * (1 - burst * 0.55)}) 0%, rgba(255,181,71,${0.45 * burst}) 18%, rgba(255,122,69,${0.22 * burst}) 35%, rgba(0,0,0,0) 62%)`,
          transform: `scale(${0.3 + burst * 0.9})`,
        }}
      />
      {Array.from({ length: 14 }).map((_, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: 960,
            top: 690,
            width: 900 * burst,
            height: 3,
            transformOrigin: "0 50%",
            transform: `rotate(${i * (360 / 14) + burst * 25}deg) translateX(${120 + burst * 140}px)`,
            background: `linear-gradient(90deg, rgba(255,230,200,${0.9 * (1 - burst)}), rgba(255,230,200,0))`,
          }}
        />
      ))}
      {/* the button */}
      <div
        style={{
          position: "absolute",
          left: 960 - 340,
          top: 690 - 68,
          width: 680,
          height: 136,
          borderRadius: 68,
          padding: 3,
          background: `conic-gradient(from ${spin}deg, ${C.copper}, ${C.amber}, ${C.blush}, ${C.teal}, ${C.copper})`,
          transform: `scale(${(0.55 + 0.45 * pop) * press})`,
          opacity: Math.min(1, pop * 2),
          boxShadow: `0 0 ${60 + burst * 120}px rgba(255,140,80,${0.35 + burst * 0.4})`,
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: 66,
            background: `linear-gradient(180deg, #1D1922, #121016)`,
            display: "flex",
            alignItems: "center",
            gap: 26,
            padding: "0 40px 0 26px",
            boxSizing: "border-box",
            fontFamily: FONT.sans,
            color: C.text,
          }}
        >
          <Orb size={84} t={t} glow={0.6 + burst} energy={burst} />
          <div style={{ fontSize: 42, fontWeight: 600, letterSpacing: "-0.03em" }}>Hand it to Penny</div>
          <Sparkles size={36} color={C.amber} style={{ marginLeft: "auto" }} />
        </div>
      </div>
      <Cursor
        t={t}
        path={[
          { t: 12.6, x: 1560, y: 980 },
          { t: 13.18, x: 1150, y: 712 },
          { t: 13.7, x: 1210, y: 790 },
        ]}
        clicks={[click]}
        vanish={13.8}
      />
    </AbsoluteFill>
  );
};

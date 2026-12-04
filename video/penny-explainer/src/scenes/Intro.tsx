import React from "react";
import { AbsoluteFill } from "remotion";
import { AlertCircle, CalendarClock, FileSpreadsheet, Landmark, Mail, Play, RefreshCw, Receipt } from "lucide-react";
import { C, FONT } from "../theme";
import { ease, ev, keys, rand, spr, tw } from "../lib/time";
import { Words } from "../components/Words";
import { Orb } from "../components/Orb";
import { Glow, WarmAurora } from "../components/Atmos";

/* ───────────────────────── S1 · "Bookkeeping is a mess." ───────────────────────── */

const card: React.CSSProperties = {
  position: "absolute",
  background: "rgba(26,24,32,0.94)",
  border: "1px solid rgba(255,255,255,0.09)",
  borderRadius: 20,
  color: "#EDE7DF",
  fontFamily: FONT.sans,
  boxShadow: "0 30px 60px rgba(0,0,0,0.5)",
  letterSpacing: "-0.01em",
};

type Frag = { x: number; y: number; depth: number; rot: number; pop?: string; node: React.ReactNode };

const Alert = ({ title, sub }: { title: string; sub: string }) => (
  <div style={{ ...card, padding: "18px 24px", display: "flex", gap: 16, alignItems: "center", width: 430 }}>
    <div style={{ width: 46, height: 46, borderRadius: 14, background: "rgba(255,90,95,0.16)", display: "grid", placeItems: "center" }}>
      <AlertCircle color={C.red} size={26} />
    </div>
    <div>
      <div style={{ fontSize: 22, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 18, color: "rgba(237,231,223,0.55)", marginTop: 3 }}>{sub}</div>
    </div>
  </div>
);

const BankNote = () => (
  <div style={{ ...card, padding: "18px 22px", width: 470, background: "rgba(240,235,228,0.95)", color: C.inkText }}>
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: "#1E1B24", display: "grid", placeItems: "center" }}>
        <Landmark color="#fff" size={22} />
      </div>
      <div style={{ fontSize: 20, fontWeight: 650 }}>Business Checking</div>
      <div style={{ marginLeft: "auto", fontSize: 16, color: "rgba(23,20,28,0.5)" }}>now</div>
    </div>
    <div style={{ fontSize: 21, marginTop: 10 }}>
      −$2,480.00 · <span style={{ color: "#D9531E", fontWeight: 600 }}>Uncategorized</span>
    </div>
  </div>
);

const Sheet = () => {
  const cells = ["Vendor", "Amount", "Cat.", "Northwind", "612.40", "???", "Adwise", "#REF!", "—", "Café", "=SUM(B2", "Meals?"];
  return (
    <div style={{ ...card, padding: 0, width: 420, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid rgba(255,255,255,0.08)", fontSize: 17, color: "rgba(237,231,223,0.6)" }}>
        <FileSpreadsheet size={18} color="#57C27A" /> expenses_FINAL_v7.xlsx
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 0.8fr", fontSize: 18 }}>
        {cells.map((c, i) => (
          <div
            key={i}
            style={{
              padding: "9px 14px",
              borderRight: "1px solid rgba(255,255,255,0.06)",
              borderBottom: "1px solid rgba(255,255,255,0.06)",
              color: c.startsWith("#") || c.startsWith("=") ? C.red : i < 3 ? "rgba(237,231,223,0.5)" : "#EDE7DF",
              fontFamily: c.startsWith("=") || c.startsWith("#") ? FONT.mono : FONT.sans,
            }}
          >
            {c}
          </div>
        ))}
      </div>
    </div>
  );
};

const Bubble = ({ who, text, hue }: { who: string; text: string; hue: string }) => (
  <div style={{ ...card, padding: "16px 20px", width: 470, display: "flex", gap: 14 }}>
    <div style={{ width: 46, height: 46, borderRadius: "50%", background: hue, flexShrink: 0, display: "grid", placeItems: "center", fontWeight: 700, fontSize: 20, color: "#1a1a1a" }}>
      {who[0]}
    </div>
    <div>
      <div style={{ fontSize: 19, fontWeight: 650 }}>
        {who} <span style={{ fontWeight: 400, color: "rgba(237,231,223,0.45)", fontSize: 16 }}>9:41 PM</span>
      </div>
      <div style={{ fontSize: 20, marginTop: 4, color: "rgba(237,231,223,0.85)" }}>{text}</div>
    </div>
  </div>
);

const Event = ({ time, title, color }: { time: string; title: string; color: string }) => (
  <div style={{ ...card, padding: "14px 20px", width: 330, borderLeft: `4px solid ${color}`, background: `linear-gradient(90deg, ${color}26, rgba(26,24,32,0.94))` }}>
    <div style={{ fontSize: 17, color, display: "flex", alignItems: "center", gap: 8 }}>
      <CalendarClock size={18} /> {time}
    </div>
    <div style={{ fontSize: 21, fontWeight: 600, marginTop: 4 }}>{title}</div>
  </div>
);

const MailRow = () => (
  <div style={{ ...card, padding: "16px 22px", width: 460, display: "flex", gap: 14, alignItems: "center" }}>
    <Mail size={24} color={C.amber} />
    <div>
      <div style={{ fontSize: 20, fontWeight: 600 }}>Re: Re: Fwd: March receipts</div>
      <div style={{ fontSize: 17, color: "rgba(237,231,223,0.5)", marginTop: 3 }}>“still missing 47 of them…”</div>
    </div>
  </div>
);

const Voice = () => (
  <div style={{ ...card, borderRadius: 40, padding: "12px 22px 12px 12px", display: "flex", alignItems: "center", gap: 14, background: "rgba(240,235,228,0.95)", color: C.inkText }}>
    <div style={{ width: 44, height: 44, borderRadius: "50%", background: C.copper, display: "grid", placeItems: "center" }}>
      <Play size={20} color="#fff" fill="#fff" />
    </div>
    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
      {Array.from({ length: 22 }).map((_, i) => (
        <div key={i} style={{ width: 4, height: 8 + rand(i) * 26, borderRadius: 2, background: "rgba(23,20,28,0.65)" }} />
      ))}
    </div>
    <div style={{ fontSize: 18, fontWeight: 600 }}>0:42</div>
  </div>
);

const ReceiptScrap = () => (
  <div style={{ ...card, width: 200, padding: "18px 18px 26px", background: "#F4EFE6", color: "#2b2620", borderRadius: 6 }}>
    <div style={{ fontSize: 17, fontWeight: 700, textAlign: "center" }}>CORNER CAFÉ</div>
    {[0.9, 0.7, 0.8, 0.6].map((w, i) => (
      <div key={i} style={{ height: 8, width: `${w * 100}%`, background: "rgba(43,38,32,0.25)", borderRadius: 4, marginTop: 12 }} />
    ))}
    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 16, fontWeight: 700 }}>
      <span>TOTAL</span>
      <span>$14.20</span>
    </div>
  </div>
);

const Sync = () => (
  <div style={{ ...card, padding: "14px 20px", display: "flex", gap: 12, alignItems: "center" }}>
    <RefreshCw size={22} color={C.amber} />
    <div style={{ fontSize: 20 }}>
      <b>3</b> bank syncs failed
    </div>
  </div>
);

const Pill = ({ text, n }: { text: string; n: string }) => (
  <div style={{ ...card, borderRadius: 40, padding: "12px 20px", display: "flex", gap: 10, alignItems: "center", background: "rgba(255,90,95,0.14)", border: "1px solid rgba(255,90,95,0.4)" }}>
    <Receipt size={20} color={C.red} />
    <span style={{ fontSize: 20, color: "#FFB3B5", fontWeight: 600 }}>{text}</span>
    <span style={{ fontSize: 17, background: C.red, color: "#fff", borderRadius: 20, padding: "2px 10px", fontWeight: 700 }}>{n}</span>
  </div>
);

const FRAGS: Frag[] = [
  { x: 120, y: 70, depth: 0.55, rot: -3, node: <Sheet /> },
  { x: 1310, y: 60, depth: 0.85, rot: 2, pop: "notif1", node: <Bubble who="Sam · Ops" text="where’s the receipt for the team dinner??" hue={C.peach} /> },
  { x: 30, y: 430, depth: 0.95, rot: -2, pop: "notif3", node: <Alert title="Invoice #1042 overdue" sub="32 days · $4,800.00" /> },
  { x: 1420, y: 420, depth: 0.7, rot: 3, pop: "notif2", node: <Event time="Fri · 5:00 PM" title="Month-end close" color={C.blush} /> },
  { x: 610, y: 40, depth: 0.35, rot: 1, node: <Event time="9 days left" title="Q3 estimated taxes" color={C.amber} /> },
  { x: 1180, y: 790, depth: 0.9, rot: -2, pop: "notif4", node: <BankNote /> },
  { x: 160, y: 800, depth: 0.75, rot: 2, pop: "notif5", node: <MailRow /> },
  { x: 700, y: 900, depth: 0.5, rot: 0, pop: "notif6", node: <Voice /> },
  { x: 1660, y: 250, depth: 0.4, rot: 8, node: <ReceiptScrap /> },
  { x: 560, y: 250, depth: 0.25, rot: -1, pop: "notif7", node: <Pill text="Missing receipts" n="47" /> },
  { x: 1050, y: 230, depth: 0.3, rot: 2, node: <Sync /> },
  { x: -60, y: 220, depth: 1.0, rot: -6, node: <ReceiptScrap /> },
  { x: 1530, y: 640, depth: 0.6, rot: -2, node: <Event time="Tomorrow · 9:00 AM" title="Payroll due" color={C.violet} /> },
  { x: 380, y: 990, depth: 0.45, rot: 1, node: <Alert title="Card payment declined" sub="Cloudbase · $329.00" /> },
  { x: 1500, y: 960, depth: 0.3, rot: 0, node: <Sync /> },
];

export const Problem: React.FC<{ t: number }> = ({ t }) => {
  const out = tw(t, [ev("problemOut"), ev("problemOut") + 0.33], [0, 1], ease.in);
  const shake = tw(t, [1.45, 1.5], [0, 1]) * (1 - tw(t, [1.5, 1.85], [0, 1]));
  const push = 1 + t * 0.03;
  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <Glow
        t={t}
        blobs={[
          { x: 960, y: 540, w: 1500, h: 900, color: "rgba(120,30,50,0.32)" },
          { x: 300, y: 900, w: 900, h: 600, color: "rgba(255,90,95,0.10)" },
        ]}
      />
      <AbsoluteFill
        style={{
          transform: `scale(${push}) translate(${Math.sin(t * 40) * 6 * shake}px, ${Math.cos(t * 47) * 4 * shake}px)`,
        }}
      >
        {FRAGS.map((f, i) => {
          const p0 = f.pop ? ev(f.pop) : 0.0 + i * 0.03;
          const pop = spr(t, p0 - 0.05, { stiffness: 260, damping: 17 });
          const near = f.depth;
          const blur = Math.abs(near - 0.62) * 9; // depth-of-field: mid-ground is sharpest
          const dx = (f.x + 200 - 960) / 960;
          const dy = (f.y + 60 - 540) / 540;
          const fly = out * (700 + near * 900);
          const drift = Math.sin(t * 0.9 + i) * 10 * near;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: f.x + dx * fly + drift,
                top: f.y + dy * fly + t * (near - 0.5) * 14,
                transform: `rotate(${f.rot + out * dx * 25}deg) scale(${(0.72 + near * 0.42) * (0.7 + 0.3 * pop)})`,
                transformOrigin: "50% 50%",
                opacity: Math.min(1, pop * 1.4) * (1 - out) * (0.78 + near * 0.22),
                filter: `blur(${blur * 0.8 + out * 18}px)`,
              }}
            >
              {f.node}
            </div>
          );
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ position: "relative", opacity: 1 - out, filter: `blur(${out * 12}px)`, transform: `scale(${1 + out * 0.15})` }}>
          <Words id="problem" t={t} size={96} />
          <MessScribble t={t} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const MessScribble: React.FC<{ t: number }> = ({ t }) => {
  const p = tw(t, [ev("messHit") + 0.05, ev("messHit") + 0.42], [0, 1], ease.inOut);
  return (
    <svg width="330" height="60" viewBox="0 0 330 60" style={{ position: "absolute", right: -20, bottom: -38 }}>
      <path
        d="M10 30 C 60 10, 110 48, 160 26 S 250 12, 320 34"
        fill="none"
        stroke={C.red}
        strokeWidth="7"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - p}
        style={{ filter: `drop-shadow(0 0 10px ${C.red})` }}
      />
    </svg>
  );
};

/* ───────────────────────── S2 · "We just made it effortless." ───────────────────────── */

const Sparkle: React.FC<{ x: number; y: number; s: number; t: number; t0: number }> = ({ x, y, s, t, t0 }) => {
  const p = tw(t, [t0, t0 + 0.25]) * (1 - tw(t, [t0 + 0.35, t0 + 0.9]));
  return (
    <svg
      width={s}
      height={s}
      viewBox="-10 -10 20 20"
      style={{ position: "absolute", left: x - s / 2, top: y - s / 2, opacity: p, transform: `scale(${0.4 + p * 0.8}) rotate(${(t - t0) * 90}deg)` }}
    >
      <path d="M0 -10 C1 -2, 2 -1, 10 0 C2 1, 1 2, 0 10 C-1 2, -2 1, -10 0 C-2 -1, -1 -2, 0 -10Z" fill="#FFE9C9" style={{ filter: "drop-shadow(0 0 6px #FFB547)" }} />
    </svg>
  );
};

export const Effortless: React.FC<{ t: number }> = ({ t }) => {
  const t0 = ev("riser1");
  const rise = tw(t, [t0 - 0.1, ev("drop1") - 0.1], [0, 1], ease.inOut);
  const flood = tw(t, [ev("drop1") - 0.24, ev("drop1") + 0.02], [0, 1], ease.in);
  const shine = ev("effortlessShine");
  const textUp = tw(t, [ev("drop1") - 0.3, ev("drop1")], [0, 1], ease.in);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: "#050407", opacity: tw(t, [2.2, 2.45]) }} />
      <WarmAurora t={t} rise={rise} intensity={0.25 + rise * 1.1} />
      <AbsoluteFill
        style={{
          opacity: rise,
          background: `radial-gradient(ellipse 75% ${20 + rise * 34}% at 50% 104%, rgba(255,210,160,0.7) 0%, rgba(255,122,69,0.25) 50%, rgba(0,0,0,0) 100%)`,
        }}
      />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ position: "relative", transform: `translateY(${-textUp * 40}px) scale(${1 + textUp * 0.06})`, opacity: 1 - textUp * 0.6 }}>
          <Words id="effortless" t={t} size={96} styles={{ 4: "accent" }} />
          <Sparkle x={1010} y={10} s={44} t={t} t0={shine} />
          <Sparkle x={1160} y={96} s={28} t={t} t0={shine + 0.12} />
          <Sparkle x={760} y={110} s={22} t={t} t0={shine + 0.22} />
        </div>
      </AbsoluteFill>
      {/* warm light flood into the daylight scene */}
      <AbsoluteFill
        style={{
          opacity: flood,
          background: `radial-gradient(ellipse ${60 + flood * 120}% ${40 + flood * 140}% at 50% 110%, #FFF4E8 0%, #FFE2C4 45%, rgba(255,181,71,0.6) 75%, rgba(255,122,69,0) 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};

/* ───────────────────────── S3 · "Hi, I'm Penny, your AI bookkeeper." ───────────────────────── */

export const HiPenny: React.FC<{ t: number }> = ({ t }) => {
  const d0 = ev("drop1");
  const swap = ev("heroSwap");
  const zoom = ev("orbZoom");
  const enter = 1 - tw(t, [d0 - 0.08, d0 + 0.5], [0, 1], ease.out); // white flash fading
  const orbIn = spr(t, d0, { stiffness: 210, damping: 13 });
  const swapP = tw(t, [swap, swap + 0.55], [0, 1], ease.inOut);
  const zoomP = tw(t, [zoom, zoom + 0.3], [0, 1], ease.in);
  const orbSize = 150 + swapP * 380;
  const orbX = keys(swapP, [0, 1], [565, 960]);
  const orbY = 540;
  return (
    <AbsoluteFill style={{ background: C.cream, overflow: "hidden" }}>
      <Glow
        t={t}
        blobs={[
          { x: 520, y: -40, w: 1500, h: 520, color: "rgba(255,190,150,0.75)", drift: 80 },
          { x: 1450, y: -60, w: 1400, h: 520, color: "rgba(150,232,215,0.55)", drift: 90, phase: 2 },
          { x: 960, y: 1180, w: 1900, h: 420, color: "rgba(255,210,175,0.45)", drift: 60 },
        ]}
      />
      <AbsoluteFill style={{ transform: `scale(${1 + zoomP * 0.95})`, transformOrigin: `${orbX}px ${orbY}px`, filter: zoomP > 0 ? `blur(${zoomP * 14}px)` : undefined }}>
        <div
          style={{
            position: "absolute",
            left: orbX - orbSize / 2,
            top: orbY - orbSize / 2,
            transform: `scale(${orbIn})`,
            opacity: 1 - swapP * 0.12,
          }}
        >
          <Orb size={orbSize} t={t} glow={0.9 + swapP * 0.5} />
        </div>
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
          <div style={{ position: "absolute", left: 680, top: 470, opacity: 1 - swapP, filter: swapP > 0 ? `blur(${swapP * 16}px)` : undefined }}>
            <Words id="hi" t={t} size={104} range={[0, 2]} base="ink" styles={{ 2: "inkAccent" }} align="left" />
          </div>
          <div style={{ position: "absolute", width: 1920, top: 470, textAlign: "center" }}>
            <Words id="hi" t={t} size={110} range={[3, 5]} base="ink" styles={{ 5: "inkAccent" }} />
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "#FFF8EE", opacity: enter }} />
      {/* v1/v2 zoom into the dark walkthrough; v3 into its light floor */}
      <AbsoluteFill style={{ background: `var(--hi-exit, ${C.ink})`, opacity: tw(t, [zoom + 0.06, zoom + 0.26], [0, 1], ease.in) }} />
    </AbsoluteFill>
  );
};

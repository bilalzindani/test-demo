import React from "react";
import { useLook } from "../lib/look";
import { AbsoluteFill } from "remotion";
import { ease, rand, spr, tw } from "../lib/time";
import { FONT, alpha, glass, label, solid, usePal } from "../lib/brand";
import { ev } from "../lib/timeline";
import { Icon } from "../components/Icon";
import { Cursor } from "../components/Cursor";
import { Center, Chip, SceneProps, Say, countTo, popIn } from "./common";

/* The walkthrough templates. Each takes its content from the beat's `data` and its timing from named
 * moments (`ev`) that the sound effects share; every moment has a fallback so a scene still plays
 * without the planner. Cards are dark on every floor; the words around them follow the floor. */

const hueOf = (p: ReturnType<typeof usePal>, i: number) => [p.a1, p.good, p.a3, p.a2, ...p.extra][i % (4 + p.extra.length)];

/** Words on the left, visual on the right. */
const Left: React.FC<{ children: React.ReactNode; top?: number }> = ({ children, top = 0 }) => (
  <div style={{ position: "absolute", left: 130, top: 0, bottom: 0, width: 760, display: "flex", alignItems: "center", paddingTop: top }}>{children}</div>
);

/* ───────────────────────── list: a card of rows that switch on ─────────────────────────
 * data: { title, icon?, items: [{ label, sub?, icon?, trail?: toggle|check|chip|value, value? }] }
 * Moments: card, row<i>, on<i>, done.
 */
export const List: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const items: any[] = b.data?.items ?? [];
  const cardT = ev(b, "card", b.in + 0.05);
  const done = ev(b, "done", ev(b, `on${items.length - 1}`, cardT + 0.6 + items.length * 0.22) + 0.15);
  const enter = spr(t, cardT, { stiffness: 170, damping: 19 });
  const tilt = tw(t, [cardT, cardT + 1.2], [10, 3], ease.out);
  return (
    <AbsoluteFill>
      <Left>
        <Say b={b} t={t} size={86} align="left" maxWidth={740} />
      </Left>
      <div
        style={{
          position: "absolute",
          left: 960,
          top: 540 - (items.length * 92 + 120) / 2,
          width: 760,
          perspective: 1600,
        }}
      >
        <div style={{ ...glass(p, 34), padding: "30px 30px 18px", opacity: enter, transform: `translateY(${(1 - enter) * 160}px) rotateY(${-tilt}deg) rotateX(${tilt * 0.4}deg)` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18 }}>
            <div style={{ width: 50, height: 50, borderRadius: 15, background: `linear-gradient(135deg, ${p.a1}, ${p.a3})`, display: "grid", placeItems: "center" }}>
              <Icon name={b.data?.icon ?? "layers"} size={26} color="#fff" />
            </div>
            <div style={{ fontSize: 28, fontWeight: 620, letterSpacing: "-0.02em" }}>{b.data?.title ?? ""}</div>
            <div style={{ marginLeft: "auto", ...label(20), color: alpha(p.text, 0.5) }}>
              {Math.min(items.length, items.filter((_, i) => t >= ev(b, `on${i}`, cardT + 0.6 + i * 0.22)).length)} / {items.length}
            </div>
          </div>
          {items.map((it, i) => {
            const rowT = ev(b, `row${i}`, cardT + 0.15 + i * 0.08);
            const onT = ev(b, `on${i}`, cardT + 0.6 + i * 0.22);
            const on = tw(t, [onT, onT + 0.18], [0, 1], ease.out);
            const trail = it.trail ?? "toggle";
            const hue = hueOf(p, i);
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 8px", borderTop: "1px solid rgba(255,255,255,0.07)", ...popIn(t, rowT, 18, 0.96) }}>
                <div style={{ width: 46, height: 46, borderRadius: 13, background: alpha(hue, 0.18), display: "grid", placeItems: "center", flexShrink: 0 }}>
                  <Icon name={it.icon ?? "circle"} size={24} color={hue} />
                </div>
                <div>
                  <div style={{ fontSize: 24, fontWeight: 580 }}>{it.label}</div>
                  {it.sub ? <div style={{ fontSize: 18, color: alpha(p.text, 0.5), marginTop: 2 }}>{it.sub}</div> : null}
                </div>
                <div style={{ marginLeft: "auto" }}>
                  {trail === "toggle" ? (
                    <div style={{ width: 66, height: 38, borderRadius: 19, background: on > 0.5 ? p.good : "rgba(255,255,255,0.14)", position: "relative", boxShadow: on > 0.5 ? `0 0 22px ${alpha(p.good, 0.5)}` : "none" }}>
                      <div style={{ position: "absolute", top: 4, left: 4 + on * 28, width: 30, height: 30, borderRadius: 15, background: "#fff" }} />
                    </div>
                  ) : trail === "check" ? (
                    <div style={{ width: 38, height: 38, borderRadius: 19, background: on > 0.5 ? p.good : "transparent", border: `2px solid ${on > 0.5 ? p.good : "rgba(255,255,255,0.25)"}`, display: "grid", placeItems: "center", transform: `scale(${0.8 + 0.2 * on})` }}>
                      {on > 0.5 ? <Icon name="check" size={22} color={p.ink} strokeWidth={3} /> : null}
                    </div>
                  ) : trail === "value" ? (
                    <div style={{ fontFamily: FONT.mono, fontSize: 24, color: on > 0.5 ? p.good : alpha(p.text, 0.4) }}>{on > 0 ? countTo(String(it.value ?? ""), t, onT, onT + 0.5) : "—"}</div>
                  ) : (
                    <Chip text={it.value ?? "Ready"} color={on > 0.5 ? p.good : "#8a8794"} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ position: "absolute", right: 24, bottom: -64, opacity: tw(t, [done, done + 0.3]), transform: `translateY(${(1 - tw(t, [done, done + 0.4], [0, 1], ease.out)) * 20}px)` }}>
          <Chip text={b.data?.done ?? "All set"} color={p.good} solid />
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ───────────────────────── rows: items sort themselves ─────────────────────────
 * data: { items: [{ label, amount?, chip, icon? }] }  · Moments: rows, chip<i>.
 */
export const Rows: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const items: any[] = b.data?.items ?? [];
  const r0 = ev(b, "rows", b.in + 0.05);
  return (
    <AbsoluteFill>
      <Left>
        <Say b={b} t={t} size={86} align="left" maxWidth={740} />
      </Left>
      <div style={{ position: "absolute", left: 930, top: 540 - items.length * 58, width: 860, perspective: 1800 }}>
        <div style={{ transform: "rotateY(-16deg) rotateX(6deg)", transformStyle: "preserve-3d" }}>
          {items.map((it, i) => {
            const rowT = r0 + i * 0.09;
            const chipT = ev(b, `chip${i}`, r0 + 0.5 + i * 0.14);
            const c = spr(t, chipT, { stiffness: 300, damping: 16 });
            const hue = hueOf(p, i);
            return (
              <div key={i} style={{ ...solid(p, 22), display: "flex", alignItems: "center", gap: 18, padding: "18px 24px", marginBottom: 16, ...popIn(t, rowT, 50, 0.92) }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: "rgba(255,255,255,0.07)", display: "grid", placeItems: "center" }}>
                  <Icon name={it.icon ?? "receipt"} size={22} color={alpha(p.text, 0.75)} />
                </div>
                <div style={{ fontSize: 24, fontWeight: 560, flex: 1 }}>{it.label}</div>
                {it.amount ? <div style={{ fontFamily: FONT.mono, fontSize: 22, color: alpha(p.text, 0.7), marginRight: 10 }}>{it.amount}</div> : null}
                <div style={{ transform: `scale(${c})`, opacity: c > 0.02 ? 1 : 0 }}>
                  <Chip text={it.chip} color={hue} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ───────────────────────── transform: inputs in, structured data out ─────────────────────────
 * data: { sources: [{ kind: receipt|doc|photo|mail|audio|chat, label }], title, fields: [{ k, v }] }
 * Papers fly into a capture frame, a shutter flash, a scan line, then the extracted fields fill a card.
 * Moments: paper<i>, snap, scan, field<i>.
 */
export const Transform: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const sources: any[] = b.data?.sources ?? [{ kind: "doc", label: "Document" }];
  const fields: any[] = b.data?.fields ?? [];
  const snap = ev(b, "snap", b.in + 0.9);
  const scan = ev(b, "scan", snap + 0.15);
  const flash = tw(t, [snap, snap + 0.04]) * (1 - tw(t, [snap + 0.04, snap + 0.3]));
  const scanP = tw(t, [scan, scan + 0.7], [0, 1], ease.inOut);
  const out = spr(t, scan + 0.45, { stiffness: 170, damping: 19 });
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", top: 110, width: 1920, display: "flex", justifyContent: "center" }}>
        <Say b={b} t={t} size={80} maxWidth={1500} />
      </div>
      {/* capture frame */}
      <div style={{ position: "absolute", left: 360, top: 330, width: 520, height: 560 }}>
        {sources.slice(0, 3).map((s, i) => {
          const pt = ev(b, `paper${i}`, b.in + 0.1 + i * 0.18);
          const k = spr(t, pt, { stiffness: 150, damping: 17 });
          const sx = (rand(i + 2) - 0.5) * 900 - 300;
          const sy = (rand(i + 7) - 0.5) * 600;
          const dark = s.kind === "audio" || s.kind === "chat";
          const paper = s.kind === "photo" ? "linear-gradient(135deg, #cfc4b8, #8d8378)" : dark ? "linear-gradient(180deg, #24212C, #17151D)" : "#F7F3EC";
          const icon = ({ mail: "mail", receipt: "receipt", photo: "image", audio: "audio-lines", chat: "messages-square" } as Record<string, string>)[s.kind] ?? "file-text";
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: 90 + i * 22,
                top: 70 + i * 26,
                width: 300,
                height: 380,
                borderRadius: 10,
                background: paper,
                color: dark ? "#F1EEF6" : "#2b2620",
                padding: 26,
                boxShadow: "0 30px 60px rgba(0,0,0,0.35)",
                transform: `translate(${(1 - k) * sx}px, ${(1 - k) * sy}px) rotate(${(i - 1) * 6 + (1 - k) * 30}deg)`,
                opacity: Math.min(1, k * 2),
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 18 }}>
                <Icon name={icon} size={20} /> {s.label}
              </div>
              {s.kind === "audio" ? (
                <div style={{ display: "flex", alignItems: "center", gap: 5, height: 200, marginTop: 40 }}>
                  {Array.from({ length: 26 }).map((_, j) => (
                    <div key={j} style={{ flex: 1, borderRadius: 3, background: j < 10 ? p.a2 : "rgba(241,238,246,0.35)", height: `${18 + 82 * Math.abs(Math.sin(j * 1.7 + t * (j % 3 + 2))) * (0.35 + 0.65 * rand(j + 40))}%` }} />
                  ))}
                </div>
              ) : (
                [0.9, 0.7, 0.8, 0.55, 0.75, 0.6].map((w, j) => (
                  <div key={j} style={{ height: 9, width: `${w * 100}%`, background: dark ? "rgba(241,238,246,0.18)" : "rgba(43,38,32,0.18)", borderRadius: 5, marginTop: 18 }} />
                ))
              )}
            </div>
          );
        })}
        {/* viewfinder corners + scan */}
        {[0, 1, 2, 3].map((c) => {
          const r = c % 2 === 1;
          const bt = c > 1;
          const s = tw(t, [snap - 0.25, snap], [1.25, 1], ease.out);
          return (
            <div
              key={c}
              style={{
                position: "absolute",
                [r ? "right" : "left"]: 20,
                [bt ? "bottom" : "top"]: 20,
                width: 70,
                height: 70,
                borderStyle: "solid",
                borderColor: "var(--fg)",
                borderWidth: `${bt ? 0 : 5}px ${r ? 5 : 0}px ${bt ? 5 : 0}px ${r ? 0 : 5}px`,
                borderRadius: 14,
                transform: `translate(${(r ? 1 : -1) * (s - 1) * 160}px, ${(bt ? 1 : -1) * (s - 1) * 160}px)`,
                opacity: tw(t, [snap - 0.3, snap - 0.1]),
              }}
            />
          );
        })}
        <div style={{ position: "absolute", left: 40, right: 40, top: 40 + scanP * 470, height: 4, borderRadius: 2, background: p.good, boxShadow: `0 0 24px 6px ${alpha(p.good, 0.6)}`, opacity: scanP > 0 && scanP < 1 ? 1 : 0 }} />
      </div>
      {/* arrow */}
      <div style={{ position: "absolute", left: 930, top: 590, opacity: out, transform: `translateX(${(1 - out) * -30}px)` }}>
        <Icon name="arrow-right" size={56} color="var(--fg-dim)" />
      </div>
      {/* extracted card */}
      <div style={{ position: "absolute", left: 1060, top: 360, width: 520, ...glass(p, 30), padding: 30, opacity: out, transform: `translateY(${(1 - out) * 90}px) scale(${0.9 + 0.1 * out})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <Icon name="sparkles" size={24} color={p.a2} />
          <div style={{ fontSize: 26, fontWeight: 620 }}>{b.data?.title ?? "Captured"}</div>
          <div style={{ marginLeft: "auto" }}>
            <Chip text="Done" color={p.good} />
          </div>
        </div>
        {fields.map((f, i) => {
          const ft = ev(b, `field${i}`, scan + 0.55 + i * 0.12);
          return (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "13px 0", borderTop: "1px solid rgba(255,255,255,0.07)", ...popIn(t, ft, 14, 0.97) }}>
              <span style={{ ...label(20), color: alpha(p.text, 0.5) }}>{f.k}</span>
              <span style={{ fontSize: 23, fontWeight: 560 }}>{f.v}</span>
            </div>
          );
        })}
      </div>
      <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.7 }} />
    </AbsoluteFill>
  );
};

/* ───────────────────────── match: pairs found and linked ─────────────────────────
 * data: { left, right, pairs: [{ a, b, value? }], badge? }  · Moments: pair<i>.
 */
export const Match: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const pairs: any[] = b.data?.pairs ?? [];
  const n = pairs.length;
  const top = 380;
  const gap = Math.min(150, 560 / Math.max(1, n));
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", top: 110, width: 1920, display: "flex", justifyContent: "center" }}>
        <Say b={b} t={t} size={80} maxWidth={1500} />
      </div>
      <div style={{ position: "absolute", left: 300, top: top - 60, ...label(22), color: "var(--fg-dim)" }}>{b.data?.left ?? ""}</div>
      <div style={{ position: "absolute", right: 300, top: top - 60, ...label(22), color: "var(--fg-dim)", textAlign: "right" }}>{b.data?.right ?? ""}</div>
      <svg width={1920} height={1080} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        {pairs.map((_, i) => {
          const pt = ev(b, `pair${i}`, b.in + 0.5 + i * 0.35);
          const d = tw(t, [pt - 0.25, pt], [0, 1], ease.inOut);
          const y = top + 45 + i * gap;
          return (
            <path
              key={i}
              d={`M 760 ${y} C 900 ${y - 40}, 1020 ${y + 40}, 1160 ${y}`}
              fill="none"
              stroke={p.good}
              strokeWidth={4}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray={`${d} 1`}
              style={{ filter: `drop-shadow(0 0 8px ${alpha(p.good, 0.8)})` }}
            />
          );
        })}
      </svg>
      {pairs.map((pr, i) => {
        const pt = ev(b, `pair${i}`, b.in + 0.5 + i * 0.35);
        const y = top + i * gap;
        const ok = tw(t, [pt, pt + 0.2]);
        const badge = spr(t, pt, { stiffness: 320, damping: 15 });
        const card = (x: number, txt: string, sub: string | undefined, j: number) => (
          <div style={{ position: "absolute", left: x, top: y, width: 460, ...solid(p, 20), padding: "16px 22px", display: "flex", alignItems: "center", gap: 14, border: `1px solid ${ok > 0.5 ? alpha(p.good, 0.55) : "rgba(255,255,255,0.08)"}`, ...popIn(t, b.in + 0.1 + i * 0.07 + j * 0.04, 30, 0.94) }}>
            <Icon name={j ? "file-check" : "landmark"} size={24} color={ok > 0.5 ? p.good : alpha(p.text, 0.6)} />
            <div style={{ fontSize: 22, fontWeight: 560, flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{txt}</div>
            {sub ? <div style={{ fontFamily: FONT.mono, fontSize: 20, color: alpha(p.text, 0.65) }}>{sub}</div> : null}
          </div>
        );
        return (
          <React.Fragment key={i}>
            {card(300, pr.a, pr.value, 0)}
            {card(1160, pr.b, pr.value, 1)}
            <div style={{ position: "absolute", left: 960 - 70, top: y + 6, width: 140, display: "flex", justifyContent: "center", transform: `scale(${badge})`, opacity: badge > 0.02 ? 1 : 0 }}>
              <Chip text={b.data?.badge ?? "Matched"} color={p.good} solid />
            </div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};

/* ───────────────────────── progress: the work gets done ─────────────────────────
 * data: { label, value: "100%", caption?, cells?: 35, strike?: true }
 * A calendar of cells fills in a sweep while a ring climbs to the value; a pill confirms it.
 * Moments: sweep, done, strike.
 */
export const Progress: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const cells = b.data?.cells ?? 35;
  const sweep = ev(b, "sweep", b.in + 0.3);
  const done = ev(b, "done", sweep + 1.35);
  const strike = ev(b, "strike", done + 0.45);
  const fill = tw(t, [sweep, done], [0, 1], (x) => x);
  const ring = tw(t, [sweep, done], [0, 1], ease.inOut);
  const pill = spr(t, done, { stiffness: 280, damping: 15 });
  const R = 150;
  const C = 2 * Math.PI * R;
  const value: string = b.data?.value ?? "100%";
  return (
    <AbsoluteFill>
      <Left>
        <div>
          <Say b={b} t={t} size={86} align="left" maxWidth={740} />
          {b.data?.caption ? (
            <div style={{ marginTop: 28, ...label(24), color: "var(--fg-dim)", position: "relative", display: "inline-block", opacity: tw(t, [b.in + 0.3, b.in + 0.6]) }}>
              {b.data.caption}
              <div style={{ position: "absolute", left: -6, right: -6, top: "52%", height: 4, background: p.bad, borderRadius: 2, transform: `scaleX(${tw(t, [strike, strike + 0.3], [0, 1], ease.out)})`, transformOrigin: "0 50%" }} />
            </div>
          ) : null}
        </div>
      </Left>
      <div style={{ position: "absolute", left: 960, top: 230, width: 600, ...glass(p, 32), padding: 30, ...popIn(t, b.in, 60, 0.92) }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 18 }}>
          <span style={{ fontSize: 24, fontWeight: 600 }}>{b.data?.label ?? "Progress"}</span>
          <span style={{ ...label(20), color: alpha(p.text, 0.5) }}>{Math.round(fill * cells)} / {cells}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 10 }}>
          {Array.from({ length: cells }).map((_, i) => {
            const on = fill * cells > i;
            const last = i === cells - 1;
            return (
              <div
                key={i}
                style={{
                  height: 50,
                  borderRadius: 10,
                  background: on ? (last ? p.good : alpha(p.good, 0.25 + 0.5 * (i / cells))) : "rgba(255,255,255,0.06)",
                  boxShadow: on && last ? `0 0 26px ${alpha(p.good, 0.7)}` : "none",
                  display: "grid",
                  placeItems: "center",
                  fontFamily: FONT.mono,
                  fontSize: 15,
                  color: on ? p.ink : alpha(p.text, 0.35),
                }}
              >
                {i + 1}
              </div>
            );
          })}
        </div>
      </div>
      <svg width={360} height={360} style={{ position: "absolute", left: 1490, top: 560, overflow: "visible", ...popIn(t, b.in + 0.15, 40, 0.9) }}>
        <circle cx={180} cy={180} r={R} fill={alpha(p.card, 0.92)} stroke="rgba(255,255,255,0.08)" strokeWidth={22} />
        <circle cx={180} cy={180} r={R} fill="none" stroke={p.good} strokeWidth={22} strokeLinecap="round" strokeDasharray={`${C * ring} ${C}`} transform="rotate(-90 180 180)" style={{ filter: `drop-shadow(0 0 12px ${alpha(p.good, 0.6)})` }} />
        <text x={180} y={196} textAnchor="middle" fontFamily="Geist" fontWeight={650} fontSize={64} fill={p.text} letterSpacing="-2">
          {countTo(value, t, sweep, done)}
        </text>
      </svg>
      <div style={{ position: "absolute", left: 1530, top: 940, transform: `scale(${pill})`, opacity: pill > 0.02 ? 1 : 0 }}>
        <Chip text={b.data?.done ?? "Done"} color={p.good} solid style={{ fontSize: 24, padding: "10px 22px" }} />
      </div>
    </AbsoluteFill>
  );
};

/* ───────────────────────── button: hand it over ─────────────────────────
 * data: { label, icon? }  · Moments: click.
 */
export const Button: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const look = useLook();
  const click = ev(b, "click", b.end - 0.2);
  const btn = spr(t, b.in + 0.1, { stiffness: 220, damping: 17 });
  const press = t > click - 0.06 && t < click + 0.14 ? 0.93 : 1;
  const burst = tw(t, [click, click + 0.7], [0, 1], ease.out);
  const text: string = b.data?.label ?? "Get started";
  const w = Math.max(560, text.length * 30 + 200);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", top: 210, width: 1920, display: "flex", justifyContent: "center" }}>
        <Say b={b} t={t} size={92} maxWidth={1500} />
      </div>
      <Center style={{ paddingTop: 260 }}>
        <div style={{ position: "relative" }}>
          <div style={{ position: "absolute", left: "50%", top: "50%", width: 900, height: 900, marginLeft: -450, marginTop: -450, borderRadius: "50%", background: `radial-gradient(circle, ${alpha(p.tint, 0.6 * (1 - burst))} 0%, ${alpha(p.a1, 0.3 * (1 - burst))} 35%, rgba(0,0,0,0) 65%)`, transform: `scale(${0.3 + burst * 1.2})`, opacity: t >= click ? 1 : 0 }} />
          <div
            style={{
              width: w,
              height: 136,
              borderRadius: "calc(68px * var(--radius-k, 1))",
              background: look.glow > 0 ? `linear-gradient(100deg, ${p.a1}, ${p.a2} 60%, ${p.a3})` : "var(--accent-solid)",
              border: look.card === "key" ? "3px solid #15121C" : undefined,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 20,
              fontSize: 50,
              fontWeight: 640,
              letterSpacing: "-0.035em",
              color: look.glow > 0 ? p.ink : "var(--accent-on)",
              transform: `scale(${btn * press}) translateY(${(1 - btn) * 60}px)`,
              boxShadow: `0 30px 80px ${alpha(p.a1, 0.45)}, inset 0 2px 0 rgba(255,255,255,0.45)`,
            }}
          >
            <Icon name={b.data?.icon ?? "sparkles"} size={46} strokeWidth={2.2} /> {text}
          </div>
        </div>
      </Center>
      <Cursor
        t={t}
        path={[
          { t: click - 0.9, x: 1500, y: 1000 },
          { t: click - 0.1, x: 960 + w * 0.22, y: 690 },
          { t: click + 0.5, x: 960 + w * 0.25, y: 720 },
        ]}
        clicks={[click]}
        vanish={click + 0.6}
      />
    </AbsoluteFill>
  );
};

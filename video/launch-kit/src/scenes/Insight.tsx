import React from "react";
import { AbsoluteFill } from "remotion";
import { ease, keys, rand, spr, tw } from "../lib/time";
import { FONT, alpha, glass, label, solid, usePal } from "../lib/brand";
import { ev } from "../lib/timeline";
import type { Beat } from "../lib/timeline";
import { Icon } from "../components/Icon";
import { Mark as Orb } from "../components/Mark";
import { Chip, SceneProps, Say, countTo, popIn } from "./common";

/** The scene's line, then each following ("same") beat's line in the same place. */
const Lines: React.FC<{ beats: Beat[]; t: number; size: number; align?: "left" | "center"; maxWidth?: number }> = ({ beats, t, size, align = "center", maxWidth }) => {
  const k = Math.max(0, beats.filter((x, i) => i === 0 || t >= x.start - 0.3).length - 1);
  const cur = beats[k];
  const next = beats[k + 1];
  return <Say key={k} b={cur} t={t} size={size} align={align} maxWidth={maxWidth} exitAt={next ? next.start - 0.36 : undefined} />;
};

/* ───────────────────────── dashboard: everything in one place ─────────────────────────
 * data: { app?, nav?: [..], kpis: [{ label, value, delta? }], chart?: { title, bars: [numbers] },
 *         toast?: { title, sub }, proof?: { label, from, to } }
 * Arrives on the second drop at full strength. The camera drifts across it; KPIs count up, bars draw,
 * a toast slides in, and an optional proof chip flips a before/after number.
 * Moments: kpi<i>, chart, toast, proof, proofDone.
 */
export const Dashboard: React.FC<SceneProps> = ({ b, t, tl, follow }) => {
  const p = usePal();
  const d = b.data ?? {};
  const kpis: any[] = d.kpis ?? [];
  const bars: number[] = d.chart?.bars ?? [0.35, 0.5, 0.42, 0.66, 0.58, 0.8, 0.72, 0.94];
  const nav: string[] = d.nav ?? ["Overview", "Activity", "Reports", "Settings"];
  const k0 = ev(b, "kpi0", b.in + 0.35);
  const chartT = ev(b, "chart", k0 + 0.6);
  const toastT = ev(b, "toast", chartT + 1.2);
  const proofT = d.proof ? ev(b, "proof", toastT + 1.0) : 1e9;
  const proofDone = d.proof ? ev(b, "proofDone", proofT + 1.0) : 1e9;
  const end = follow.length ? follow[follow.length - 1].end + 0.4 : b.out;
  const cam = {
    s: keys(t, [b.in, k0 + 0.5, chartT + 0.8, toastT + 0.4, end], [1.0, 1.06, 1.1, 1.08, 1.12]),
    x: keys(t, [b.in, k0 + 0.5, chartT + 0.8, toastT + 0.4, end], [0, 40, -30, -60, -20]),
    y: keys(t, [b.in, k0 + 0.5, chartT + 0.8, toastT + 0.4, end], [0, 20, -10, 10, 0]),
  };
  const enter = tw(t, [b.in, b.in + 0.35], [0, 1], ease.out);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 70, width: 1920, display: "flex", justifyContent: "center" }}>
        <Lines beats={[b, ...follow]} t={t} size={72} maxWidth={1600} />
      </div>
      <div style={{ position: "absolute", left: 210, top: 250, width: 1500, height: 760, perspective: 2200 }}>
        <div
          style={{
            ...glass(p, 30),
            position: "absolute",
            inset: 0,
            overflow: "hidden",
            display: "flex",
            transform: `translate(${cam.x}px, ${cam.y + (1 - enter) * 120}px) scale(${cam.s * (0.94 + 0.06 * enter)}) rotateX(${(1 - enter) * 12 + 3}deg)`,
            transformOrigin: "50% 30%",
          }}
        >
          {/* sidebar */}
          <div style={{ width: 250, borderRight: "1px solid rgba(255,255,255,0.07)", padding: "28px 20px", background: "rgba(0,0,0,0.12)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 34 }}>
              <Orb size={34} t={t} glow={0.3} />
              <div style={{ fontSize: 24, fontWeight: 650, letterSpacing: "-0.04em" }}>{d.app ?? tl.wordmark}</div>
            </div>
            {nav.map((n, i) => (
              <div key={i} style={{ padding: "11px 14px", borderRadius: 12, marginBottom: 6, fontSize: 19, background: i === 0 ? "rgba(255,255,255,0.08)" : "transparent", color: i === 0 ? p.text : alpha(p.text, 0.55) }}>
                {n}
              </div>
            ))}
          </div>
          {/* main */}
          <div style={{ flex: 1, padding: "28px 34px" }}>
            <div style={{ display: "flex", alignItems: "center", marginBottom: 24 }}>
              <div style={{ fontSize: 30, fontWeight: 620, letterSpacing: "-0.03em" }}>{d.heading ?? nav[0]}</div>
              <div style={{ marginLeft: "auto", ...label(18), color: alpha(p.text, 0.45) }}>{d.period ?? "This month"}</div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, kpis.length)}, 1fr)`, gap: 18, marginBottom: 22 }}>
              {kpis.map((k, i) => {
                const kt = ev(b, `kpi${i}`, k0 + i * 0.18);
                return (
                  <div key={i} style={{ ...solid(p, 20), padding: "20px 22px", ...popIn(t, kt - 0.1, 24, 0.95) }}>
                    <div style={{ ...label(18), color: alpha(p.text, 0.5) }}>{k.label}</div>
                    <div style={{ fontSize: 48, fontWeight: 640, letterSpacing: "-0.04em", marginTop: 8 }}>{countTo(String(k.value), t, kt, kt + 0.75)}</div>
                    {k.delta ? <div style={{ fontSize: 18, color: p.good, marginTop: 4 }}>{k.delta}</div> : null}
                  </div>
                );
              })}
            </div>
            <div style={{ ...solid(p, 20), padding: "22px 26px", height: 330, position: "relative" }}>
              <div style={{ fontSize: 21, fontWeight: 580 }}>{d.chart?.title ?? "Trend"}</div>
              <div style={{ position: "absolute", left: 26, right: 26, bottom: 24, height: 230, display: "flex", alignItems: "flex-end", gap: 16 }}>
                {bars.map((v, i) => {
                  const g = tw(t, [chartT + i * 0.05, chartT + 0.5 + i * 0.05], [0, 1], ease.out);
                  const hi = i === bars.length - 1;
                  return <div key={i} style={{ flex: 1, height: `${v * 100 * g}%`, borderRadius: 10, background: hi ? `linear-gradient(180deg, ${p.a2}, ${p.a1})` : alpha(p.text, 0.14), boxShadow: hi ? `0 0 26px ${alpha(p.a1, 0.5)}` : "none" }} />;
                })}
              </div>
            </div>
          </div>
        </div>
        {/* toast */}
        {d.toast ? (
          <div style={{ position: "absolute", right: -40, top: 60, width: 440, ...solid(p, 22), padding: "18px 22px", display: "flex", gap: 14, alignItems: "center", ...popIn(t, toastT, -30, 0.9) }}>
            <div style={{ width: 44, height: 44, borderRadius: 13, background: alpha(p.good, 0.2), display: "grid", placeItems: "center" }}>
              <Icon name={d.toast.icon ?? "bell"} size={24} color={p.good} />
            </div>
            <div>
              <div style={{ fontSize: 21, fontWeight: 620 }}>{d.toast.title}</div>
              {d.toast.sub ? <div style={{ fontSize: 17, color: alpha(p.text, 0.55), marginTop: 2 }}>{d.toast.sub}</div> : null}
            </div>
          </div>
        ) : null}
        {/* proof chip: before → after */}
        {d.proof ? (
          <div style={{ position: "absolute", left: -60, bottom: 40, ...solid(p, 26), padding: "20px 26px", ...popIn(t, proofT, 30, 0.9) }}>
            <div style={{ ...label(18), color: alpha(p.text, 0.5) }}>{d.proof.label}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginTop: 6 }}>
              <span style={{ fontSize: 34, color: alpha(p.text, 0.45), textDecoration: t > proofDone - 0.2 ? "line-through" : "none" }}>{d.proof.from}</span>
              <Icon name="arrow-right" size={26} color={alpha(p.text, 0.5)} />
              <span style={{ fontSize: 46, fontWeight: 660, letterSpacing: "-0.03em", color: t > proofDone - 0.05 ? p.good : p.text }}>{t > proofT ? countTo(String(d.proof.to), t, proofT + 0.2, proofDone) : ""}</span>
            </div>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/* ───────────────────────── chat: ask, think, answer ─────────────────────────
 * data: { question, answer: { title, value?, bars?: [{ label, v }], note? }, time? }
 * The question types into an input, sends as a bubble, the mark thinks, and an answer card pops with
 * bars; a pill says how long it took. The narration continues in the following ("same") beats.
 * Moments: type, send, think, answer, pill.
 */
export const Chat: React.FC<SceneProps> = ({ b, t, follow }) => {
  const p = usePal();
  const d = b.data ?? {};
  const q: string = d.question ?? b.line;
  const typeT = ev(b, "type", b.in + 0.2);
  const sendT = ev(b, "send", typeT + Math.min(1.4, q.length * 0.035) + 0.15);
  const thinkT = ev(b, "think", sendT + 0.25);
  const answerT = ev(b, "answer", thinkT + 0.9);
  const pillT = ev(b, "pill", answerT + 0.8);
  const typed = q.slice(0, Math.round(tw(t, [typeT, sendT - 0.15], [0, q.length], (x) => x)));
  const sent = t >= sendT;
  const thinking = t >= thinkT && t < answerT;
  const bars: any[] = d.answer?.bars ?? [];
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div style={{ position: "absolute", top: 80, width: 1920, display: "flex", justifyContent: "center" }}>
        <Lines beats={[b, ...follow]} t={t} size={74} maxWidth={1600} />
      </div>
      <div style={{ position: "absolute", left: 460, top: 270, width: 1000 }}>
        {/* the question bubble */}
        {sent ? (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 22, ...popIn(t, sendT, 30, 0.9) }}>
            <div style={{ ...solid(p, 26), padding: "18px 26px", fontSize: 28, maxWidth: 760, background: `linear-gradient(135deg, ${p.a1}, ${p.a3})`, color: "#fff", borderRadius: "26px 26px 6px 26px" }}>{q}</div>
          </div>
        ) : null}
        {/* thinking */}
        {t >= thinkT ? (
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 20, opacity: thinking ? 1 : 0.0 + tw(t, [answerT, answerT + 0.2], [1, 0]) }}>
            <Orb size={56} t={t} energy={1} glow={0.6} />
            <span style={{ fontFamily: FONT.serif, fontStyle: "italic", fontSize: 32, backgroundImage: "var(--accent-grad)", backgroundSize: "220% 100%", backgroundPosition: `${(1 - ((t * 0.8) % 1)) * 100}% 0`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
              Thinking…
            </span>
          </div>
        ) : null}
        {/* answer card */}
        {t >= answerT ? (
          <div style={{ ...glass(p, 30), padding: "26px 30px", ...popIn(t, answerT, 40, 0.9) }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Orb size={36} t={t} glow={0.3} />
              <div style={{ fontSize: 25, fontWeight: 600 }}>{d.answer?.title ?? "Here's what I found"}</div>
              {d.answer?.value ? <div style={{ marginLeft: "auto", fontSize: 40, fontWeight: 660, letterSpacing: "-0.03em", color: p.good }}>{countTo(String(d.answer.value), t, answerT + 0.1, answerT + 0.8)}</div> : null}
            </div>
            {bars.map((r, i) => {
              const g = tw(t, [answerT + 0.25 + i * 0.12, answerT + 0.8 + i * 0.12], [0, 1], ease.out);
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 16 }}>
                  <div style={{ width: 220, fontSize: 20, color: alpha(p.text, 0.7) }}>{r.label}</div>
                  <div style={{ flex: 1, height: 18, borderRadius: 9, background: "rgba(255,255,255,0.07)" }}>
                    <div style={{ width: `${(r.v ?? 0.5) * 100 * g}%`, height: "100%", borderRadius: 9, background: i === 0 ? `linear-gradient(90deg, ${p.a1}, ${p.a2})` : alpha(p.text, 0.3) }} />
                  </div>
                </div>
              );
            })}
            {d.answer?.note ? <div style={{ marginTop: 18, fontSize: 20, color: alpha(p.text, 0.6) }}>{d.answer.note}</div> : null}
          </div>
        ) : null}
        {/* input */}
        <div style={{ ...solid(p, 40), marginTop: 26, padding: "18px 18px 18px 30px", display: "flex", alignItems: "center", gap: 16, opacity: tw(t, [b.in, b.in + 0.25]) }}>
          <div style={{ flex: 1, fontSize: 26, color: sent || !typed ? alpha(p.text, 0.4) : p.text }}>
            {sent ? "Ask anything…" : typed || "Ask anything…"}
            {!sent && t >= typeT ? <span style={{ opacity: Math.floor(t * 3) % 2 ? 1 : 0.2 }}>|</span> : null}
          </div>
          <div style={{ width: 54, height: 54, borderRadius: 27, background: `linear-gradient(135deg, ${p.a1}, ${p.a2})`, display: "grid", placeItems: "center", transform: `scale(${t > sendT - 0.08 && t < sendT + 0.1 ? 0.88 : 1})` }}>
            <Icon name="arrow-up" size={28} color={p.ink} strokeWidth={2.6} />
          </div>
        </div>
        {d.time ? (
          <div style={{ position: "absolute", right: 0, top: -64, transform: `scale(${spr(t, pillT, { stiffness: 300, damping: 15 })})` }}>
            <Chip text={`Answered in ${d.time}`} color={p.good} solid />
          </div>
        ) : null}
      </div>
      {/* a few drifting motes for depth */}
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} style={{ position: "absolute", left: rand(i) * 1920, top: (rand(i + 3) * 1080 + (t - b.in) * 20 * (0.5 + rand(i + 6))) % 1080, width: 6, height: 6, borderRadius: 3, background: alpha(p.a2, 0.35) }} />
      ))}
    </AbsoluteFill>
  );
};

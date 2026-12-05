import React from "react";
import { AbsoluteFill } from "remotion";
import { ease, keys, rand, spr, tw } from "../lib/time";
import { FONT, alpha, floorVars, glass, gradText, label, serifPx, usePal } from "../lib/brand";
import { floorBg, useLook } from "../lib/look";
import { ev } from "../lib/timeline";
import type { Word } from "../lib/timeline";
import { Glow, Ground } from "../components/Atmos";
import { Icon } from "../components/Icon";
import { Mark as Orb } from "../components/Mark";
import { Center, SceneProps, Say, Sparkle, leave } from "./common";

/* ───────────────────────── problem: the mess ─────────────────────────
 * data.frags: [{ kind: alert|message|event|mail|file|pill|bank|note, title, sub?, who?, n? }]
 * The line sits in the middle of a field of UI fragments at several depths (sharpest in the
 * mid-ground). Fragments pop on the "pop<i>" moments; a red scribble draws under the accent word on
 * "messHit"; everything flies out past the camera on "out".
 */

type Frag = { kind: string; title: string; sub?: string; who?: string; n?: string | number; icon?: string };

const fragCard = (p: ReturnType<typeof usePal>): React.CSSProperties => ({
  background: alpha(p.card, 0.94),
  border: "1px solid rgba(255,255,255,0.09)",
  borderRadius: 20,
  color: p.text,
  fontFamily: FONT.sans,
  boxShadow: "0 30px 60px rgba(0,0,0,0.5)",
  letterSpacing: "-0.01em",
});

const KIND_ICON: Record<string, string> = {
  alert: "alert-circle",
  message: "message-circle",
  event: "calendar-clock",
  mail: "mail",
  file: "file-spreadsheet",
  pill: "triangle-alert",
  bank: "landmark",
  note: "sticky-note",
};

const FragView: React.FC<{ f: Frag; i: number }> = ({ f, i }) => {
  const p = usePal();
  const card = fragCard(p);
  const ic = f.icon ?? KIND_ICON[f.kind] ?? "circle-alert";
  const hues = [p.a1, p.a2, p.a3, p.good, ...p.extra];
  if (f.kind === "pill")
    return (
      <div style={{ ...card, borderRadius: 40, padding: "12px 20px", display: "flex", gap: 10, alignItems: "center", background: alpha(p.bad, 0.14), border: `1px solid ${alpha(p.bad, 0.4)}` }}>
        <Icon name={ic} size={20} color={p.bad} />
        <span style={{ fontSize: 20, color: p.bad, fontWeight: 600, filter: "brightness(1.5)" }}>{f.title}</span>
        {f.n !== undefined ? <span style={{ fontSize: 17, background: p.bad, color: "#fff", borderRadius: 20, padding: "2px 10px", fontWeight: 700 }}>{f.n}</span> : null}
      </div>
    );
  if (f.kind === "message")
    return (
      <div style={{ ...card, padding: "16px 20px", width: 470, display: "flex", gap: 14 }}>
        <div style={{ width: 46, height: 46, borderRadius: "50%", background: hues[i % hues.length], flexShrink: 0, display: "grid", placeItems: "center", fontWeight: 700, fontSize: 20, color: "#1a1a1a" }}>
          {(f.who ?? "?")[0]}
        </div>
        <div>
          <div style={{ fontSize: 19, fontWeight: 650 }}>
            {f.who ?? "Team"} <span style={{ fontWeight: 400, color: alpha(p.text, 0.45), fontSize: 16 }}>{f.sub ?? "9:41 PM"}</span>
          </div>
          <div style={{ fontSize: 20, marginTop: 4, color: alpha(p.text, 0.85) }}>{f.title}</div>
        </div>
      </div>
    );
  if (f.kind === "event") {
    const c = hues[(i + 1) % hues.length];
    return (
      <div style={{ ...card, padding: "14px 20px", width: 340, borderLeft: `4px solid ${c}`, background: `linear-gradient(90deg, ${alpha(c, 0.16)}, ${alpha(p.card, 0.94)})` }}>
        <div style={{ fontSize: 17, color: c, display: "flex", alignItems: "center", gap: 8 }}>
          <Icon name={ic} size={18} /> {f.sub ?? "Today"}
        </div>
        <div style={{ fontSize: 21, fontWeight: 600, marginTop: 4 }}>{f.title}</div>
      </div>
    );
  }
  if (f.kind === "note" || f.kind === "bank")
    return (
      <div style={{ ...card, padding: "18px 22px", width: 440, background: alpha(p.floor, 0.96), color: p.inkText }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: p.ink, display: "grid", placeItems: "center" }}>
            <Icon name={ic} color="#fff" size={22} />
          </div>
          <div style={{ fontSize: 20, fontWeight: 650 }}>{f.who ?? f.title}</div>
          <div style={{ marginLeft: "auto", fontSize: 16, color: alpha(p.inkText, 0.5) }}>now</div>
        </div>
        <div style={{ fontSize: 21, marginTop: 10 }}>{f.who ? f.title : f.sub}</div>
      </div>
    );
  // alert, mail, file and anything else: icon tile + title + sub
  const tone = f.kind === "alert" ? p.bad : f.kind === "mail" ? p.a2 : p.good;
  return (
    <div style={{ ...card, padding: "18px 24px", display: "flex", gap: 16, alignItems: "center", width: 440 }}>
      <div style={{ width: 46, height: 46, borderRadius: 14, background: alpha(tone, 0.16), display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Icon name={ic} color={tone} size={26} />
      </div>
      <div>
        <div style={{ fontSize: 22, fontWeight: 600 }}>{f.title}</div>
        {f.sub ? <div style={{ fontSize: 18, color: alpha(p.text, 0.55), marginTop: 3 }}>{f.sub}</div> : null}
      </div>
    </div>
  );
};

// fixed slots around the centre line (x, y of the card's top-left; depth 0 far … 1 near)
const SLOTS = [
  { x: 1310, y: 60, depth: 0.85, rot: 2 },
  { x: 30, y: 430, depth: 0.95, rot: -2 },
  { x: 1420, y: 420, depth: 0.7, rot: 3 },
  { x: 1180, y: 790, depth: 0.9, rot: -2 },
  { x: 160, y: 800, depth: 0.75, rot: 2 },
  { x: 120, y: 70, depth: 0.55, rot: -3 },
  { x: 700, y: 910, depth: 0.5, rot: 0 },
  { x: 610, y: 40, depth: 0.35, rot: 1 },
  { x: 1530, y: 640, depth: 0.6, rot: -2 },
  { x: 560, y: 250, depth: 0.25, rot: -1 },
  { x: 1080, y: 230, depth: 0.3, rot: 2 },
  { x: 380, y: 1000, depth: 0.45, rot: 1 },
];

export const Problem: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const frags: Frag[] = b.data?.frags?.length ? b.data.frags : [{ kind: "alert", title: "Something broke" }];
  const outT = ev(b, "out", b.out - 0.33);
  const out = tw(t, [outT, outT + 0.33], [0, 1], ease.in);
  const hit = ev(b, "messHit", b.words[b.accent[0] ?? b.words.length - 1]?.start ?? b.start);
  const shake = tw(t, [hit, hit + 0.05], [0, 1]) * (1 - tw(t, [hit + 0.05, hit + 0.4], [0, 1]));
  const push = 1 + (t - b.in) * 0.03;
  const scribble = tw(t, [hit + 0.05, hit + 0.42], [0, 1], ease.inOut);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Glow t={t} blobs={[{ x: 960, y: 540, w: 1500, h: 900, color: alpha(p.bad, 0.16) }, { x: 300, y: 900, w: 900, h: 600, color: alpha(p.bad, 0.1) }]} />
      <AbsoluteFill style={{ transform: `scale(${push}) translate(${Math.sin(t * 40) * 6 * shake}px, ${Math.cos(t * 47) * 4 * shake}px)` }}>
        {SLOTS.map((s, i) => {
          const f = frags[i % frags.length];
          const popT = ev(b, `pop${i}`, b.in - 0.05 + i * 0.03);
          const pop = spr(t, popT - 0.05, { stiffness: 260, damping: 17 });
          const blur = Math.abs(s.depth - 0.62) * 9;
          const dx = (s.x + 200 - 960) / 960;
          const dy = (s.y + 60 - 540) / 540;
          const fly = out * (700 + s.depth * 900);
          const drift = Math.sin(t * 0.9 + i) * 10 * s.depth;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: s.x + dx * fly + drift,
                top: s.y + dy * fly + (t - b.in) * (s.depth - 0.5) * 14,
                transform: `rotate(${s.rot + out * dx * 25}deg) scale(${(0.72 + s.depth * 0.42) * (0.7 + 0.3 * pop)})`,
                opacity: Math.min(1, pop * 1.4) * (1 - out) * (0.78 + s.depth * 0.22),
                filter: `blur(${blur * 0.8 + out * 18}px)`,
              }}
            >
              <FragView f={f} i={i} />
            </div>
          );
        })}
      </AbsoluteFill>
      <Center>
        <div style={{ position: "relative", opacity: 1 - out, filter: out > 0 ? `blur(${out * 12}px)` : undefined, transform: `scale(${1 + out * 0.15})` }}>
          <Say b={b} t={t} size={96} />
          {b.accent.length ? (
            <svg width="330" height="60" viewBox="0 0 330 60" style={{ position: "absolute", right: -20, bottom: -38 }}>
              <path
                d="M10 30 C 60 10, 110 48, 160 26 S 250 12, 320 34"
                fill="none"
                stroke={p.bad}
                strokeWidth="7"
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - scribble}
                style={{ filter: `drop-shadow(0 0 10px ${p.bad})` }}
              />
            </svg>
          ) : null}
        </div>
      </Center>
    </AbsoluteFill>
  );
};

/* ───────────────────────── statement: one line, four moods ─────────────────────────
 * data.style:
 *   "until"     the turn after the problem ("Until now."): black, a seam of light opens under the accent word
 *   "riser"     the pickup into the reveal: the aurora rises, sparkles on the accent word, light floods at the drop
 *   "breakdown" the bar before the dashboard drop: a big calm line with a slow push
 *   "plain"     words on the floor
 */
export const Statement: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const style = b.data?.style ?? "plain";
  const acc = b.words[b.accent[0] ?? b.words.length - 1] ?? b.words[0];
  if (style === "until") {
    const push = tw(t, [b.in, b.out], [1, 1.07], (x) => x);
    const ember = tw(t, [b.in, b.in + 0.06]) * tw(t, [b.in + 0.1, b.in + 1.4], [1, 0.35], ease.out);
    const line = tw(t, [acc.start - 0.02, acc.start + 0.55], [0, 1], ease.out);
    const fade = 1 - tw(t, [acc.start + 0.5, acc.start + 1.0]);
    return (
      <AbsoluteFill style={{ background: "#050407", overflow: "hidden" }}>
        <Glow t={t} opacity={ember} blobs={[{ x: 960, y: 1210, w: 2300, h: 720, color: alpha(p.a1, 0.5), drift: 20 }, { x: 960, y: 1260, w: 1100, h: 420, color: alpha(p.tint, 0.45), drift: 20, phase: 2 }]} />
        <Center style={{ transform: `scale(${push})` }}>
          <Say b={b} t={t} size={176} />
          <div
            style={{
              position: "absolute",
              left: 960 - 520 * line,
              top: 668,
              width: 1040 * line,
              height: 3,
              borderRadius: 2,
              opacity: fade,
              background: `linear-gradient(90deg, ${alpha(p.a1, 0)}, ${p.tint} 50%, ${alpha(p.a1, 0)})`,
              boxShadow: `0 0 26px 4px ${alpha(p.a2, 0.55)}`,
            }}
          />
        </Center>
      </AbsoluteFill>
    );
  }
  if (style === "riser") {
    const drop = ev(b, "drop", b.out);
    const rise = tw(t, [b.in, drop - 0.1], [0, 1], ease.inOut);
    const flood = tw(t, [drop - 0.24, drop + 0.02], [0, 1], ease.in);
    const up = tw(t, [drop - 0.3, drop], [0, 1], ease.in);
    const shine = ev(b, "shine", acc.start + 0.1);
    const look = useLook();
    if (look.glow <= 0) {
      // flat looks: a band of the accent rises from the bottom and the reveal's floor floods up on the drop
      return (
        <AbsoluteFill style={{ overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${rise * 14}%`, background: p.a1 }} />
          <Center>
            <div style={{ transform: `translateY(${-up * 40}px)` }}>
              <Say b={b} t={t} size={96} />
            </div>
          </Center>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${flood * 100}%`, background: floorBg(look.reveal, p) }} />
        </AbsoluteFill>
      );
    }
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        <AbsoluteFill
          style={{
            opacity: rise,
            background: `radial-gradient(ellipse 75% ${20 + rise * 34}% at 50% 104%, ${alpha(p.tint, 0.7)} 0%, ${alpha(p.a1, 0.25)} 50%, rgba(0,0,0,0) 100%)`,
          }}
        />
        <Center>
          <div style={{ position: "relative", transform: `translateY(${-up * 40}px) scale(${1 + up * 0.06})`, opacity: 1 - up * 0.6 }}>
            <Say b={b} t={t} size={96} />
            <Sparkle x={1010} y={10} s={44} t={t} t0={shine} />
            <Sparkle x={1160} y={96} s={28} t={t} t0={shine + 0.12} />
            <Sparkle x={760} y={110} s={22} t={t} t0={shine + 0.22} />
          </div>
        </Center>
        <AbsoluteFill
          style={{
            opacity: flood,
            background: `radial-gradient(ellipse ${60 + flood * 120}% ${40 + flood * 140}% at 50% 110%, #FFFFFF 0%, ${floorBg(look.reveal, p)} 45%, ${alpha(p.a2, 0.6)} 75%, ${alpha(p.a1, 0)} 100%)`,
          }}
        />
      </AbsoluteFill>
    );
  }
  const big = style === "breakdown";
  const push = tw(t, [b.in, b.out], [1, big ? 1.06 : 1.03], (x) => x);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Center style={{ transform: `scale(${push})` }}>
        <Say b={b} t={t} size={big ? 112 : 92} maxWidth={1500} />
      </Center>
    </AbsoluteFill>
  );
};

/* ───────────────────────── contrast: "Stop X. Start Y." ─────────────────────────
 * parts[0] and parts[1] are the two sentences. data: { from, to } are the words that flip
 * (from = the last word of sentence 1, to = the last word of sentence 2, by default).
 * Sentence 1 sits in a muted glass capsule with grey bubbles; on "flip" the capsule turns over to
 * sentence 2, the bubbles colour up and the accent word shimmers.
 */
export const Contrast: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const [s1, s2] = b.parts.length >= 2 ? b.parts : [b.parts[0] ?? { words: b.words, start: b.start, end: b.end }, null];
  const flipT = ev(b, "flip", s2 ? s2.start - 0.08 : b.end);
  const f = tw(t, [flipT, flipT + 0.4], [0, 1], ease.inOut);
  const lift = tw(t, [flipT, flipT + 0.6], [0, 1], ease.out);
  const capsule = spr(t, b.in, { stiffness: 220, damping: 20 });
  const n = 9;
  const words = (ws: Word[], hot: boolean) =>
    ws.map((w, i) => {
      const last = i === ws.length - 1;
      const pp = tw(t, [w.start - 0.07, w.start + 0.35], [0, 1], ease.out);
      const style: React.CSSProperties =
        last && hot
          ? {
              fontFamily: FONT.serif,
              fontStyle: "italic",
              fontWeight: 400,
              fontSize: serifPx(108 * 1.16),
              backgroundImage: gradText(p),
              backgroundSize: "220% 100%",
              backgroundPosition: `${tw(t, [w.start, w.start + 1.2], [100, 0], ease.soft)}% 0`,
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
              paddingRight: "0.08em",
            }
          : { color: hot ? p.text : alpha(p.text, last ? 0.9 : 0.6) };
      return (
        <span key={i} style={{ display: "inline-block", marginRight: "0.24em", opacity: pp, filter: pp < 1 ? `blur(${(1 - pp) * 14}px)` : undefined, transform: `translateY(${(1 - pp) * 26}px)`, ...style }}>
          {w.text.replace(/'/g, "’")}
        </span>
      );
    });
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Glow t={t} opacity={0.4 + lift * 0.6} blobs={[{ x: 960, y: 1150, w: 2200, h: 640, color: alpha(p.good, 0.25) }, { x: 960, y: 560, w: 1300, h: 600, color: alpha(p.a1, 0.12 + lift * 0.12) }]} />
      {/* bubbles orbit the capsule; grey before the flip, the "good" colour after */}
      {Array.from({ length: n }).map((_, i) => {
        const a = (i / n) * Math.PI * 2 + t * 0.25;
        const r = 520 + rand(i) * 120;
        const s = 56 + rand(i + 4) * 50;
        const pop = spr(t, b.in + 0.1 + i * 0.06, { stiffness: 220, damping: 16 });
        const col = keys(lift, [0, 1], [0, 1]);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 960 + Math.cos(a) * r - s / 2,
              top: 540 + Math.sin(a) * r * 0.48 - s / 2,
              width: s,
              height: s,
              borderRadius: "50%",
              background: col > 0.5 ? `radial-gradient(circle at 35% 30%, #fff, ${p.good} 60%, ${p.goodDeep})` : "radial-gradient(circle at 35% 30%, #9a96a3, #4a4652 70%)",
              opacity: pop * (0.55 + 0.45 * col),
              transform: `scale(${pop * (1 + 0.12 * Math.sin(t * 2 + i))})`,
              boxShadow: col > 0.5 ? `0 0 30px ${alpha(p.good, 0.6)}` : "none",
            }}
          />
        );
      })}
      <Center>
        <div style={{ perspective: 1400 }}>
          <div
            style={{
              ...glass(p, 120),
              padding: "46px 86px",
              minWidth: 980,
              textAlign: "center",
              transform: `rotateX(${f * 180}deg) scale(${0.8 + 0.2 * capsule})`,
              transformStyle: "preserve-3d",
              opacity: capsule,
            }}
          >
            <div style={{ fontSize: 96, fontWeight: 560, letterSpacing: "-0.045em", backfaceVisibility: "hidden", whiteSpace: "nowrap" }}>{words(s1.words, false)}</div>
            {s2 ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "grid",
                  placeItems: "center",
                  fontSize: 96,
                  fontWeight: 560,
                  letterSpacing: "-0.045em",
                  transform: "rotateX(180deg)",
                  backfaceVisibility: "hidden",
                  whiteSpace: "nowrap",
                }}
              >
                <div>{words(s2.words, true)}</div>
              </div>
            ) : null}
          </div>
        </div>
      </Center>
    </AbsoluteFill>
  );
};

/* ───────────────────────── triple: three words on three beats ─────────────────────────
 * parts: the three words. data.icons: three lucide icon names. Each word gets its own floor (light,
 * ink, accent) and a hard cut on its beat; a step marker counts 1/3, 2/3, 3/3.
 */
const TRIPLE_FLOORS: Record<string, string[]> = { paper: ["light", "dark", "accent"], print: ["light", "accent", "dark"], stage: ["dark", "black", "accent"], blocks: ["c0", "c1", "c2"] };

export const Triple: React.FC<SceneProps> = (props) => {
  const look = useLook();
  return look.name === "aurora" ? <TripleAurora {...props} /> : <TripleLook {...props} />;
};

/** The triple in any look but aurora: three floors of the look, the word in its head face, the middle one accented. */
const TripleLook: React.FC<SceneProps> = ({ b, t, tl }) => {
  const p = usePal();
  const look = useLook();
  const icons: string[] = b.data?.icons ?? ["sparkles", "zap", "circle-check-big"];
  const parts = b.parts.length ? b.parts : b.words.map((w) => ({ start: w.start, end: w.end, words: [w] }));
  const at = parts.map((q, i) => ev(b, `w${i}`, q.start - 0.02));
  const floors = TRIPLE_FLOORS[look.floors] ?? ["light", "dark", "accent"];
  const pre = t < at[0];
  const k = pre ? -1 : Math.min(parts.length - 1, at.filter((x) => t >= x).length - 1);
  const floor = pre ? (look.floors === "blocks" ? "c3" : "dark") : floors[k % 3];
  const local = pre ? t - b.in : t - at[k];
  const pop = tw(local, [0, 0.3], [1.12, 1], ease.out);
  return (
    <AbsoluteFill style={{ overflow: "hidden", ...floorVars(floor, p, look) }}>
      <Ground t={t} floor={floor as never} since={local} index={40 + Math.max(0, k)} label={tl.product} />
      {pre ? (
        <Center style={{ transform: `scale(${tw(t, [b.in, at[0]], [1, 1.04], (x) => x)})` }}>
          <div style={{ display: "flex", gap: 56 }}>
            {parts.map((_, i) => {
              const s = spr(t, b.in + i * 0.07, { stiffness: 260, damping: 18 });
              return (
                <div key={i} style={{ ...glass(p, 60), width: 230, height: 230, display: "grid", placeItems: "center", opacity: s > 0.01 ? 1 : 0, transform: `translateY(${(1 - s) * 140}px) scale(${0.8 + 0.2 * s})` }}>
                  <Icon name={icons[i] ?? "circle"} size={96} color={p.a1} strokeWidth={1.6} style={{ opacity: 0.5 }} />
                </div>
              );
            })}
          </div>
        </Center>
      ) : (
        <Center style={{ transform: `scale(${pop * (1 + local * 0.03)})` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 70 }}>
            <div style={{ ...glass(p, 58), width: 224, height: 224, display: "grid", placeItems: "center", flexShrink: 0 }}>
              <Icon name={icons[k] ?? "circle"} size={112} color={p.a1} strokeWidth={1.9} />
            </div>
            <div
              style={{
                fontFamily: FONT.head,
                fontWeight: look.font.weight,
                fontSize: look.font.upper ? 210 : 250,
                letterSpacing: `${look.font.tracking - 0.01}em`,
                textTransform: look.font.upper ? "uppercase" : undefined,
                lineHeight: 1,
                whiteSpace: "nowrap",
                color: k === 1 ? "var(--accent-solid)" : "var(--fg)",
              }}
            >
              {parts[k].words.map((x) => x.text).join(" ").replace(/'/g, "’")}
            </div>
          </div>
        </Center>
      )}
      {!pre ? (
        <div style={{ position: "absolute", bottom: 86, width: 1920, display: "flex", justifyContent: "center", gap: 14 }}>
          {parts.map((_, i) => (
            <div key={i} style={{ width: i === k ? 64 : 14, height: 14, borderRadius: "calc(7px * var(--radius-k, 1))", background: i <= k ? "var(--fg)" : "var(--fg-faint)" }} />
          ))}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

const TripleAurora: React.FC<SceneProps> = ({ b, t }) => {
  const p = usePal();
  const icons: string[] = b.data?.icons ?? ["sparkles", "zap", "circle-check-big"];
  const parts = b.parts.length ? b.parts : b.words.map((w) => ({ start: w.start, end: w.end, words: [w] }));
  const at = parts.map((q, i) => ev(b, `w${i}`, q.start - 0.02));
  if (t < at[0]) {
    const push = tw(t, [b.in, at[0]], [1, 1.04], (x) => x);
    return (
      <AbsoluteFill style={{ background: "#0A090E", overflow: "hidden" }}>
        <Glow t={t} blobs={[{ x: 960, y: 1180, w: 2200, h: 640, color: alpha(p.a1, 0.42) }]} />
        <Center style={{ transform: `scale(${push})` }}>
          <div style={{ display: "flex", gap: 56 }}>
            {parts.map((_, i) => {
              const s = spr(t, b.in + i * 0.07, { stiffness: 260, damping: 18 });
              return (
                <div key={i} style={{ ...glass(p, 60), width: 230, height: 230, display: "grid", placeItems: "center", opacity: s > 0.01 ? 1 : 0, transform: `translateY(${(1 - s) * 140}px) scale(${0.8 + 0.2 * s})` }}>
                  <Icon name={icons[i] ?? "circle"} size={96} color={p.a2} strokeWidth={1.6} style={{ opacity: 0.5 }} />
                </div>
              );
            })}
          </div>
        </Center>
      </AbsoluteFill>
    );
  }
  const k = Math.min(parts.length - 1, at.filter((x) => t >= x).length - 1);
  const local = t - at[k];
  const mode = (["light", "ink", "accent"] as const)[k % 3];
  const w = parts[k].words.map((x) => x.text).join(" ");
  const pop = tw(local, [0, 0.3], [1.12, 1], ease.out);
  const drift = 1 + local * 0.03;
  const bg =
    mode === "light"
      ? `radial-gradient(ellipse 110% 95% at 50% 38%, ${p.floor} 45%, ${p.floorDeep} 100%)`
      : mode === "ink"
        ? "#0A090E"
        : `linear-gradient(135deg, ${p.a1} 0%, ${p.a2} 55%, ${p.a3} 100%)`;
  const onLight = mode !== "ink";
  const wordStyle: React.CSSProperties =
    mode === "ink"
      ? {
          fontFamily: FONT.serif,
          fontStyle: "italic",
          fontWeight: 400,
          fontSize: serifPx(250 * 1.16),
          backgroundImage: gradText(p),
          backgroundSize: "220% 100%",
          backgroundPosition: `${tw(local, [0, 0.5], [90, 20], ease.soft)}% 0`,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          paddingRight: "0.08em",
        }
      : { fontFamily: FONT.sans, fontWeight: 640, fontSize: 250, letterSpacing: "-0.055em", color: p.inkText };
  const flash = mode === "light" ? 1 - tw(local, [0.02, 0.2]) : 0;
  const ring = tw(local, [0, 0.45], [0, 1], ease.out);
  return (
    <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
      <Glow
        t={t}
        blobs={
          mode === "light"
            ? [{ x: 260, y: 1020, w: 1600, h: 720, color: alpha(p.a1, 0.35) }, { x: 1700, y: 60, w: 1200, h: 540, color: alpha(p.extra[0] ?? p.a3, 0.3), phase: 3 }]
            : mode === "ink"
              ? [{ x: 960, y: 1180, w: 2200, h: 640, color: alpha(p.good, 0.22) }, { x: 400, y: 1100, w: 1200, h: 560, color: alpha(p.a1, 0.3), phase: 2 }]
              : [{ x: 1500, y: 100, w: 1400, h: 700, color: "rgba(255,255,255,0.35)" }]
        }
      />
      <Center style={{ transform: `scale(${pop * drift})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 70, position: "relative" }}>
          <div
            style={{
              width: 224,
              height: 224,
              borderRadius: 58,
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              position: "relative",
              background: mode === "light" ? `linear-gradient(180deg, ${p.card}, ${p.ink})` : mode === "ink" ? `linear-gradient(135deg, ${p.good}, ${p.goodDeep})` : "#FFFFFF",
              boxShadow: onLight ? `0 40px 80px -24px ${alpha(p.deep, 0.55)}` : `0 0 ${70 * (1 - ring) + 30}px ${alpha(p.good, 0.45)}`,
            }}
          >
            <Icon name={icons[k] ?? "circle"} size={112} color={mode === "light" ? p.a2 : mode === "ink" ? "#fff" : p.a1} strokeWidth={1.9} />
            {mode === "accent" ? <div style={{ position: "absolute", inset: -22 - ring * 60, borderRadius: 80 + ring * 40, border: `4px solid rgba(255,255,255,${0.9 * (1 - ring)})` }} /> : null}
          </div>
          <div style={{ lineHeight: 1, whiteSpace: "nowrap", ...wordStyle }}>{w.replace(/'/g, "’")}</div>
        </div>
      </Center>
      <div style={{ position: "absolute", bottom: 86, width: 1920, display: "flex", justifyContent: "center", gap: 14 }}>
        {parts.map((_, i) => (
          <div key={i} style={{ width: i === k ? 64 : 14, height: 14, borderRadius: 7, background: onLight ? (i <= k ? p.inkText : alpha(p.inkText, 0.22)) : i <= k ? p.text : alpha(p.text, 0.25) }} />
        ))}
      </div>
      <div style={{ position: "absolute", top: 80, left: 100, ...label(26), color: onLight ? alpha(p.inkText, 0.55) : alpha(p.text, 0.56) }}>{`0${k + 1} / 0${parts.length}`}</div>
      <AbsoluteFill style={{ background: "#FFFFFF", opacity: flash * 0.85 }} />
    </AbsoluteFill>
  );
};

/* ───────────────────────── payoff: the emotional line at dusk ─────────────────────────
 * A dusk sky in the palette's deep colours, the mark rising like a moon, stars twinkling in.
 */
export const Payoff: React.FC<SceneProps> = ({ b, t, tl }) => {
  const p = usePal();
  const look = useLook();
  const u = t - b.in;
  const rise = tw(u, [0, 2.2], [0, 1], ease.out);
  const exitAt = b.out - 0.35;
  if (look.payoff !== "dusk") {
    const f = look.payoff;
    return (
      <AbsoluteFill style={{ overflow: "hidden", ...floorVars(f, p, look) }}>
        <Ground t={t} floor={f} since={u} index={50} label={tl.product} />
        <div style={{ position: "absolute", left: 960 - 100, top: 700 - rise * 420 }}>
          <Orb size={200} t={t} glow={1} />
        </div>
        <Center style={{ ...leave(t, exitAt), paddingTop: 300 }}>
          <Say b={b} t={t} size={104} maxWidth={1500} />
        </Center>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, #0B0A14 0%, ${p.deep} 52%, ${alpha(p.a1, 0.85)} 88%, ${p.tint} 100%)`, overflow: "hidden" }}>
      {Array.from({ length: 34 }).map((_, i) => {
        const tw0 = b.in + 0.2 + rand(i) * 1.4;
        const o = tw(t, [tw0, tw0 + 0.4]) * (0.45 + 0.55 * Math.abs(Math.sin(t * 1.6 + i)));
        return <div key={i} style={{ position: "absolute", left: rand(i + 9) * 1920, top: rand(i + 3) * 520, width: 3, height: 3, borderRadius: 2, background: "#fff", opacity: o * 0.8, boxShadow: "0 0 6px #fff" }} />;
      })}
      <div style={{ position: "absolute", left: 960 - 110, top: 760 - rise * 450 }}>
        <Orb size={220} t={t} dusk glow={1.2} />
      </div>
      <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(0,0,0,0) 70%, ${alpha(p.ink, 0.55)} 100%)` }} />
      <Center style={{ ...leave(t, exitAt), paddingTop: 300, ["--accent-grad" as string]: `linear-gradient(90deg, ${p.tint}, #FFFFFF 50%, ${p.tint})` }}>
        <Say b={b} t={t} size={104} maxWidth={1500} />
      </Center>
      {/* the horizon glow brightens on the accent word */}
      <AbsoluteFill style={{ opacity: tw(t, [b.words[b.accent[0] ?? 0]?.start ?? b.start, (b.words[b.accent[0] ?? 0]?.start ?? b.start) + 0.6]) * 0.5, background: `radial-gradient(ellipse 70% 30% at 50% 100%, ${alpha(p.tint, 0.6)}, rgba(0,0,0,0))` }} />
    </AbsoluteFill>
  );
};

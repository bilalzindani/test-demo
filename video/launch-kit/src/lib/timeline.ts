// The timeline is written by tools/plan.py from a project's spec.json and its voice take.
// Everything the picture needs is in it: when each phrase is spoken, when each scene is on screen,
// the named moments its animation and its sound effects share, the palette and the punch-ins.

export type Word = { text: string; start: number; end: number };

export type SceneType =
  | "problem"
  | "statement"
  | "reveal"
  | "list"
  | "rows"
  | "transform"
  | "match"
  | "progress"
  | "button"
  | "dashboard"
  | "chat"
  | "contrast"
  | "triple"
  | "payoff"
  | "cta"
  | "same";

/** dark: the look's dark ground · light: its light ground · black: near-black · accent: a full field of the
 * accent colour · c0–c4: the "block" look's colour fields · own: the scene paints its own ground */
export type Floor = "dark" | "light" | "black" | "own" | "accent" | "c0" | "c1" | "c2" | "c3" | "c4";

export type Part = { start: number; end: number; words: Word[] };

export type Beat = {
  id: string;
  scene: SceneType;
  line: string;
  start: number; // first word spoken
  end: number; // last word ends
  words: Word[];
  parts: Part[]; // sentences (contrast), single words (triple), or the continuation lines of a scene
  in: number; // scene cuts or fades in
  out: number; // next scene's `in`
  cut: "hard" | "soft"; // how this scene arrives
  floor: Floor;
  accent: number[];
  dim: number[];
  ev: Record<string, number>; // named moments (seconds), shared with the sound effects
  data: any; // the scene's content from the spec
};

export type Punch = { at: number; until: number; s: number; x: number; y: number };

export type Palette = {
  a1: string;
  a2: string;
  a3: string;
  good: string;
  goodDeep: string;
  bad: string;
  ink: string;
  card: string;
  text: string;
  inkText: string;
  floor: string;
  floorDeep: string;
  tint: string;
  deep: string;
  inkAccent: [string, string, string];
  extra: string[];
  accentFloor?: string; // the "accent" floor's colour (defaults to a1)
  blocks?: string[]; // the "block" look's colour fields
};

/** A look (tools/looks.json): the film's visual style. */
export type Look = {
  name: string;
  floors: string;
  ground: "aurora" | "stage" | "paper" | "print" | "hud" | "block" | "editorial";
  font: { head: string; sans: string; accent: string; mono: string; weight: number; tracking: number; accentItalic: boolean; accentScale: number; upper: boolean; size?: number };
  align: "center" | "left";
  enter: "blur" | "light" | "mask" | "slam" | "type" | "pop";
  accent: "serif" | "signal" | "box" | "underline" | "double" | "scramble" | "select";
  cut: "blur" | "expand" | "wipe" | "stamp" | "glitch" | "push" | "slide" | "pixel" | "dots";
  mark: "orb" | "tile" | "disc" | "stamp" | "reticle" | "ring";
  card: "glass" | "raised" | "flat" | "key" | "bracket" | "paper";
  reveal: Floor;
  payoff: "dusk" | "accent" | "dark" | "light";
  end: "black" | "dark" | "light";
  grain: number;
  vignette: number;
  glow: number;
  push: number;
  punch: number;
  score: string;
};

export type Timeline = {
  slug: string;
  product: string;
  wordmark: string;
  tagline: string;
  cta: string;
  url?: string;
  duration: number;
  fps: number;
  bpm: number;
  palette: Palette;
  look?: Look;
  audio: string | null;
  beats: Beat[];
  punches: Punch[];
};

export const ev = (b: Beat, name: string, fallback?: number): number => {
  const v = b.ev[name];
  if (v === undefined) {
    if (fallback !== undefined) return fallback;
    throw new Error(`beat ${b.id}: no event "${name}"`);
  }
  return v;
};

/** Word index of the first word whose text (lowercased, without punctuation) matches. */
export const findWord = (words: Word[], text: string, from = 0): number => {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%$&']/gu, "");
  const want = norm(text);
  for (let i = from; i < words.length; i++) if (norm(words[i].text) === want) return i;
  return -1;
};

import type React from "react";
import type { SceneType } from "../lib/timeline";
import type { SceneProps } from "./common";
import { Contrast, Payoff, Problem, Statement, Triple } from "./Type";
import { Cta, Reveal } from "./Brand";
import { Button, List, Match, Progress, Rows, Transform } from "./Product";
import { Chat, Dashboard } from "./Insight";

/** Every scene template the planner can use, by the `scene` name in a spec. */
export const SCENES: Partial<Record<SceneType, React.FC<SceneProps>>> = {
  problem: Problem,
  statement: Statement,
  reveal: Reveal,
  list: List,
  rows: Rows,
  transform: Transform,
  match: Match,
  progress: Progress,
  button: Button,
  dashboard: Dashboard,
  chat: Chat,
  contrast: Contrast,
  triple: Triple,
  payoff: Payoff,
  cta: Cta,
};

import React from "react";
import type { Cut } from "../theme";

/** Which cut is rendering. Only v3 sets it; scenes check `useCut() === "v3"` for v3-only behaviour. */
export const CutContext = React.createContext<Cut>("v1");
export const useCut = () => React.useContext(CutContext);

import React from "react";
import * as L from "lucide-react";

type IconProps = { name?: string; size?: number; color?: string; strokeWidth?: number; fill?: string; style?: React.CSSProperties };

const toPascal = (s: string) =>
  s
    .replace(/[-_ ]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/^(.)/, (c) => c.toUpperCase());

/** A lucide icon by name ("calendar-check", "CalendarCheck"). Unknown names fall back to a dot. */
export const Icon: React.FC<IconProps> = ({ name = "circle", ...rest }) => {
  const lib = L as unknown as Record<string, React.FC<Omit<IconProps, "name">>>;
  const C = lib[toPascal(name)] ?? lib[name] ?? lib.Circle;
  return <C {...rest} />;
};

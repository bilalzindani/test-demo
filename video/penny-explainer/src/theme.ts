// Penny brand system — warm copper/amber/blush on ink, cream for daylight moments,
// teal as the "done / matched" signal.
export const C = {
  ink: "#09080C",
  ink2: "#121018",
  plum: "#2A1530",
  cream: "#FBF6EF",
  creamDeep: "#F3E9DC",
  text: "#F6F1EA",
  textDim: "rgba(246,241,234,0.56)",
  textFaint: "rgba(246,241,234,0.32)",
  inkText: "#17141C",
  copper: "#FF7A45",
  amber: "#FFB547",
  blush: "#FF8FA3",
  rose: "#E8506E",
  peach: "#FFD3B0",
  teal: "#5FE3CC",
  tealDeep: "#1E9C8A",
  red: "#FF5A5F",
  violet: "#9C8CFF",
  sky: "#7CC6FF",
};

export const GRADIENT_TEXT = `linear-gradient(100deg, ${C.copper} 0%, ${C.amber} 38%, ${C.blush} 72%, ${C.copper} 100%)`;

export const FONT = {
  sans: "'Inter Var', 'Inter', system-ui, sans-serif",
  serif: "'Instrument Serif', Georgia, serif",
};

export const glass = (radius = 28, strength = 1): React.CSSProperties => ({
  background: `linear-gradient(180deg, rgba(255,255,255,${0.085 * strength}) 0%, rgba(255,255,255,${0.035 * strength}) 100%)`,
  border: "1px solid rgba(255,255,255,0.13)",
  borderRadius: radius,
  boxShadow:
    "0 50px 120px -20px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.03)",
});

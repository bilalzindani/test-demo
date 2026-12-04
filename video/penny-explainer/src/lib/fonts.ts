import { continueRender, delayRender, staticFile } from "remotion";

let loaded = false;

export const loadFonts = () => {
  if (loaded || typeof document === "undefined") return;
  loaded = true;
  const handle = delayRender("Loading fonts");
  const faces = [
    new FontFace("Inter Var", `url(${staticFile("fonts/inter-var.woff2")}) format('woff2')`, {
      weight: "100 900",
      style: "normal",
    }),
    new FontFace("Instrument Serif", `url(${staticFile("fonts/instrument-serif.woff2")}) format('woff2')`, {
      weight: "400",
      style: "normal",
    }),
    new FontFace(
      "Instrument Serif",
      `url(${staticFile("fonts/instrument-serif-italic.woff2")}) format('woff2')`,
      { weight: "400", style: "italic" },
    ),
    // v2
    new FontFace("Geist", `url(${staticFile("fonts/geist-var.woff2")}) format('woff2')`, { weight: "100 900", style: "normal" }),
    new FontFace("Geist Mono", `url(${staticFile("fonts/geist-mono-var.woff2")}) format('woff2')`, {
      weight: "100 900",
      style: "normal",
    }),
    new FontFace("DM Serif Display", `url(${staticFile("fonts/dm-serif-display-italic.woff2")}) format('woff2')`, {
      weight: "400",
      style: "italic",
    }),
  ];
  Promise.all(faces.map((f) => f.load()))
    .then((ff) => {
      ff.forEach((f) => document.fonts.add(f));
      continueRender(handle);
    })
    .catch((err) => {
      console.error(err);
      continueRender(handle);
    });
};

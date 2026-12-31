import { continueRender, delayRender, staticFile } from "remotion";

let loaded = false;

/** Geist, Geist Mono and DM Serif Display italic (the aurora look); Inter Tight, JetBrains Mono, Bricolage Grotesque,
 * Instrument Serif and Anton (the other looks); Cinzel, Great Vibes and Montserrat (product reels). All SIL OFL 1.1,
 * licences in public/fonts/licenses. */
export const loadFonts = () => {
  if (loaded || typeof document === "undefined") return;
  loaded = true;
  const handle = delayRender("Loading fonts");
  const faces = [
    new FontFace("Geist", `url(${staticFile("fonts/geist-var.woff2")}) format('woff2')`, { weight: "100 900", style: "normal" }),
    new FontFace("Geist Mono", `url(${staticFile("fonts/geist-mono-var.woff2")}) format('woff2')`, { weight: "100 900", style: "normal" }),
    new FontFace("DM Serif Display", `url(${staticFile("fonts/dm-serif-display-italic.woff2")}) format('woff2')`, { weight: "400", style: "italic" }),
    // the other looks' faces (looks.json)
    new FontFace("Inter Tight", `url(${staticFile("fonts/inter-tight-var.woff2")}) format('woff2')`, { weight: "100 900", style: "normal" }),
    new FontFace("JetBrains Mono", `url(${staticFile("fonts/jetbrains-mono-var.woff2")}) format('woff2')`, { weight: "100 800", style: "normal" }),
    new FontFace("Bricolage Grotesque", `url(${staticFile("fonts/bricolage-var.woff2")}) format('woff2')`, { weight: "200 800", style: "normal" }),
    new FontFace("Instrument Serif", `url(${staticFile("fonts/instrument-serif.woff2")}) format('woff2')`, { weight: "400", style: "normal" }),
    new FontFace("Instrument Serif", `url(${staticFile("fonts/instrument-serif-italic.woff2")}) format('woff2')`, { weight: "400", style: "italic" }),
    new FontFace("Anton", `url(${staticFile("fonts/anton.woff2")}) format('woff2')`, { weight: "400", style: "normal" }),
    // product reels (src/reels): a classical capital, a script and a geometric sans
    new FontFace("Cinzel", `url(${staticFile("fonts/cinzel-var.woff2")}) format('woff2')`, { weight: "400 900", style: "normal" }),
    new FontFace("Great Vibes", `url(${staticFile("fonts/great-vibes.woff2")}) format('woff2')`, { weight: "400", style: "normal" }),
    new FontFace("Montserrat", `url(${staticFile("fonts/montserrat-var.woff2")}) format('woff2')`, { weight: "100 900", style: "normal" }),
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

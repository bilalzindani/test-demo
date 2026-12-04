import React, { useEffect, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';

const FACES: { family: string; file: string; desc: FontFaceDescriptors }[] = [
  { family: 'Archivo', file: 'fonts/archivo-var.woff2', desc: { weight: '100 900', stretch: '62% 125%', style: 'normal' } },
  { family: 'Instrument Serif', file: 'fonts/instrument-serif-italic.woff2', desc: { weight: '400', style: 'italic' } },
  { family: 'Instrument Serif', file: 'fonts/instrument-serif.woff2', desc: { weight: '400', style: 'normal' } },
  { family: 'JetBrains Mono', file: 'fonts/jetbrains-mono-var.woff2', desc: { weight: '100 800', style: 'normal' } },
];

let loading: Promise<void> | null = null;
const loadAll = () => {
  if (!loading) {
    loading = Promise.all(
      FACES.map(async ({ family, file, desc }) => {
        const face = new FontFace(family, `url(${staticFile(file)}) format('woff2')`, desc);
        await face.load();
        document.fonts.add(face);
      }),
    ).then(() => undefined);
  }
  return loading;
};

// Renders children only once every face is loaded, so text measurement is exact.
export const FontGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [handle] = useState(() => delayRender('fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadAll().then(() => {
      setReady(true);
      continueRender(handle);
    });
  }, [handle]);
  return ready ? <>{children}</> : null;
};

// Names of cells in the generated sign / graffiti atlases (drawn in the browser).
export const SIGN_CELLS = [
  // [text, style]   style: enamel (blue/white), red, paint (stencil on tile), deco (green/gold), plaque
  ['VESTIAIRES', 'enamel'], ['DOUCHES', 'enamel'], ['ACCUEIL', 'enamel'], ['BASSIN', 'enamel'],
  ['LOCAL TECHNIQUE', 'enamel'], ['CAISSE', 'enamel'], ['INFIRMERIE', 'enamel'], ['SORTIE', 'enamel'],
  ['DÉFENSE DE PLONGER', 'red'], ['ACCÈS INTERDIT', 'red'], ['BAINS-DOUCHES', 'plaque'], ['FILTRATION', 'enamel'],
  ['1m00', 'paint'], ['1m20', 'paint'], ['2m20', 'paint'], ['2m60', 'paint'],
  ['DANGER', 'red'], ['PROPRIÉTÉ DE LA VILLE', 'plaque'], ['HOMMES', 'enamel'], ['DAMES', 'enamel'],
  ['CABINES', 'enamel'], ['GRAND BAIN', 'enamel'], ['PETIT BAIN', 'enamel'], ['TARIFS 1958', 'poster'],
  ['PRIVÉ', 'enamel'], ['EYECHART', 'chart'], ['SILENCE', 'enamel'], ['EAU NON POTABLE', 'red'],
  ['3m', 'paint'], ['5m', 'paint'], ['HORAIRES', 'poster'], ['BUREAU', 'enamel'],
];
export const SIGN_GRID = [4, 8]; // cols, rows ; each cell 4:1 aspect
export function signUV(text) {
  const i = SIGN_CELLS.findIndex(c => c[0] === text);
  if (i < 0) throw new Error('sign ' + text);
  const [cols, rows] = SIGN_GRID;
  const cx = i % cols, cy = Math.floor(i / cols);
  return [cx / cols, 1 - (cy + 1) / rows, (cx + 1) / cols, 1 - cy / rows];
}

// graffiti atlas: 4 x 8 cells of 2:1 aspect
export const GRAF_CELLS = [
  ['OMZ', 'piece'], ['VEKS', 'piece'], ['SURF', 'piece'], ['KAOS', 'piece'], ['ORMES', 'piece'], ['DOME', 'piece'],
  ['SEKT', 'throw'], ['BOM', 'throw'], ['RIP', 'throw'], ['NOX', 'throw'],
  ['eye', 'eye'], ['eye2', 'eye'],
  ['tag1', 'tag'], ['tag2', 'tag'], ['tag3', 'tag'], ['tag4', 'tag'], ['tag5', 'tag'], ['tag6', 'tag'],
  ['tag7', 'tag'], ['tag8', 'tag'], ['ORF', 'vertical'], ['NAWAK', 'tag'],
  ['drips', 'drips'], ['arrow', 'arrow'], ['heart', 'heart'], ['crown', 'crown'],
  ['poster1', 'poster'], ['poster2', 'poster'], ['poster3', 'poster'], ['butterfly', 'butterfly'], ['stencil', 'stencil'], ['x', 'x'],
];
export const GRAF_GRID = [4, 8];
export function grafUV(name) {
  const i = GRAF_CELLS.findIndex(c => c[0] === name);
  if (i < 0) throw new Error('graf ' + name);
  const [cols, rows] = GRAF_GRID;
  const cx = i % cols, cy = Math.floor(i / cols);
  return [cx / cols, 1 - (cy + 1) / rows, (cx + 1) / cols, 1 - cy / rows];
}

// Names of the cells in the sign, poster and wall-writing atlases (drawn in js/render/art.js).
export const SIGN_CELLS = [ // [text, style]: plate (cream enamel), black, red, paint (stencilled numerals), chart
  ['CHANGING ROOMS', 'plate'], ['SHOWERS', 'plate'], ['FIRST AID', 'plate'], ['FILTER ROOM', 'plate'],
  ['OFFICE', 'plate'], ['TICKETS', 'black'], ['WAY OUT', 'black'], ['POOL', 'black'],
  ['NO DIVING', 'red'], ['KEEP OUT', 'red'], ['DEEP END', 'plate'], ['SHALLOW END', 'plate'],
  ['1.0 M', 'paint'], ['1.2 M', 'paint'], ['2.0 M', 'paint'], ['2.6 M', 'paint'],
  ['DANGER 415 V', 'red'], ['STAFF ONLY', 'plate'], ['MEN', 'plate'], ['WOMEN', 'plate'],
  ['SPECTATORS', 'black'], ['TOWELS 6D', 'plate'], ['SLIPPERS ON HIRE', 'plate'], ['NOT DRINKING WATER', 'red'],
  ['TO THE BATHS', 'black'], ['SITE UNSAFE', 'red'], ['MIND THE STEP', 'plate'], ['PLANT 2', 'paint'],
];
const S = 2048;
export function signUV(text) {
  const nm = ['MARROW STREET', 'BATHS'].indexOf(text); if (nm >= 0) return [nm / 2 + 2 / S, 1 - 1022 / S, nm / 2 + 0.5 - 2 / S, 1 - 898 / S]; // the lettering over the entrance, 8:1
  const i = SIGN_CELLS.findIndex(c => c[0] === text); if (i < 0) throw new Error('sign ' + text);
  const cx = (i % 4) * 512, cy = Math.floor(i / 4) * 128;
  return [(cx + 1) / S, 1 - (cy + 127) / S, (cx + 511) / S, 1 - (cy + 1) / S];
}
// posters: 1:2 portrait, in the lower half of the same sheet
export const POSTERS = ['RULES', 'HOURS', 'GALA', 'CHART'];
export function posterUV(name) { const i = POSTERS.indexOf(name); if (i < 0) throw new Error('poster ' + name); return [(i * 512 + 2) / S, 2 / S, (i * 512 + 510) / S, 0.5 - 2 / S]; }

// writing on the walls, 4 x 8 cells of 2:1
export const GRAF_CELLS = [
  ['LAST', 'roller'], ['ONE', 'roller'], ['IN', 'roller'], ['fish', 'fish'],
  ['MOTH', 'tag'], ['QUILL', 'tag'], ['PLUM', 'tag'], ['OTTO', 'tag'],
  ['tide', 'tag'], ['HUSH', 'tag'], ['wren', 'tag'], ['SALT 19', 'tag'],
  ['KESTREL', 'throw'], ['OONA', 'throw'], ['tally', 'tally'], ['ripples', 'ripples'],
  ['JB + RM', 'chalk'], ['float', 'chalk'], ['mind your head', 'chalk'], ['heron', 'heron'],
  ['survey', 'survey'], ['cross', 'cross'], ['runs', 'runs'], ['buff', 'buff'],
];
export function grafUV(name) {
  const i = GRAF_CELLS.findIndex(c => c[0] === name); if (i < 0) throw new Error('graf ' + name);
  const cx = i % 4, cy = Math.floor(i / 4); return [cx / 4, 1 - (cy + 1) / 8, (cx + 1) / 4, 1 - cy / 8];
}
// leak stains, 4 x 2 cells: runs, rust runs, damp bloom, soot
export const STAINS = ['runs', 'runs2', 'rust', 'rust2', 'damp', 'damp2', 'soot', 'drip'];
export function stainUV(name) { const i = STAINS.indexOf(name); const cx = i % 4, cy = Math.floor(i / 4); return [cx / 4 + 0.002, 1 - (cy + 1) / 2 + 0.002, (cx + 1) / 4 - 0.002, 1 - cy / 2 - 0.002]; }

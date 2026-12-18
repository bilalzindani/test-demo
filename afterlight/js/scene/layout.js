// Master layout of the Piscine des Ormes (meters, Y up).
// x: west(-) -> east(+), z: south(-) -> north(+). Sun is low in the WSW.
export const HALL = { x0: -26, x1: 26, z0: -11, z1: 11, H: 9, T: 0.6 };
export const BAYS = 12;
export const BAY = (HALL.x1 - HALL.x0) / BAYS;
export const POOL = { x0: -21, x1: 12, z0: -7, z1: 4.5, shallow: -1.0, mid: -1.25, deep: -2.6 };
// pool floor profile along x (east -> west)
export const POOL_PROFILE = [[12, -1.0], [4, -1.05], [-1, -1.3], [-12, -2.6], [-21, -2.6]];
export function poolFloorY(x) {
  const P = POOL_PROFILE;
  if (x >= P[0][0]) return P[0][1];
  for (let i = 0; i < P.length - 1; i++) {
    const [xa, ya] = P[i], [xb, yb] = P[i + 1];
    if (x <= xa && x >= xb) { const t = (xa - x) / (xa - xb); return ya + (yb - ya) * t; }
  }
  return P[P.length - 1][1];
}
export const COLON_Z = 6.5;            // colonnade column centers
export const GALLERY = { y: 4.0, t: 0.35, z0: 6.1, z1: 11 };
export const CABIN_Z = 9.6;            // cabin fronts on gallery
// barrel vault over the hall
export const VAULT = (() => {
  const half = (HALL.z1 - HALL.z0) / 2, rise = 4.5;
  const R = (half * half + rise * rise) / (2 * rise);
  const yc = HALL.H + rise - R;
  return { R, yc, half, rise, phi0: Math.asin(half / R), zc: (HALL.z0 + HALL.z1) / 2 };
})();
export function vaultPoint(phi, inset = 0) {
  return [VAULT.zc + (VAULT.R - inset) * Math.sin(phi), VAULT.yc + (VAULT.R - inset) * Math.cos(phi)];
}
// window bays on the south wall
export const WIN = { w: 3.0, sill: 1.3, spring: 6.3 };
// rooms behind the north wall (z 11.6 .. 19.6)
export const NROOMS = { z0: 11.6, z1: 19.6, H: 3.6, T: 0.2, ext: 0.35,
  rooms: [
    { id: 'filtration', x0: -26, x1: -14, door: -20 },
    { id: 'douches', x0: -14, x1: -4, door: -10 },
    { id: 'vestiaires', x0: -4, x1: 6, door: 0 },
    { id: 'infirmerie', x0: 6, x1: 16, door: 10 },
    { id: 'bureau', x0: 16, x1: 26.6, door: null },
  ] };
// fenced site around the building
export const SITE = { x0: -36, x1: 66, z0: -27, z1: 28 };
// vestibule east of the hall, exterior forecourt beyond
export const VEST = { x0: 26.6, x1: 36, z0: -6, z1: 6, H: 5 };
export const SUN_DIR = (() => { const v = [0.62, 0.30, -0.72]; const l = Math.hypot(...v); return v.map(x => x / l); })();

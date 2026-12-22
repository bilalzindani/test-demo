// Master layout of the Marrow Street Baths (meters, Y up).
// x: west(-) -> east(+), z: south(-) -> north(+). The sun is low in the south-east.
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
// roof: concrete arches carrying three stepped slabs with clerestory windows between them
export const ROOF = { t: 0.2, zA: 8.35, zB: 4.9, yA: 9.0, yB: 11.5, yC: 13.1, light: 1.15 }; // half-widths and undersides
export const ARCH = { half: 10.72, y0: 2.2, rise: 10.1, w: 0.44, d: 0.52 };
export const archY = (z) => ARCH.y0 + ARCH.rise * Math.sqrt(Math.max(0, 1 - (z / ARCH.half) ** 2));
export const FALL = { x0: 3.4, x1: 10.6, cx: 6.7, cz: -1.3 }; // the bay that came down
export const slabY = (z) => (Math.abs(z) > ROOF.zA ? ROOF.yA : Math.abs(z) > ROOF.zB ? ROOF.yB : ROOF.yC);
// tall steel windows on the south wall
export const WIN = { w: 3.0, sill: 1.46, head: 7.7 };
// rooms behind the north wall (z 11.6 .. 19.6)
export const NROOMS = { z0: 11.6, z1: 19.6, H: 3.6, T: 0.2, ext: 0.35,
  rooms: [
    { id: 'filter', x0: -26, x1: -14, door: -20 },
    { id: 'showers', x0: -14, x1: -4, door: -10 },
    { id: 'changing', x0: -4, x1: 6, door: 0 },
    { id: 'firstaid', x0: 6, x1: 16, door: 10 },
    { id: 'office', x0: 16, x1: 26.6, door: 17.2 },
  ] };
// fenced site around the building
export const SITE = { x0: -36, x1: 66, z0: -27, z1: 28 };
// vestibule east of the hall, exterior forecourt beyond
export const VEST = { x0: 26.6, x1: 36, z0: -6, z1: 6, H: 5 };
export const SUN_DIR = (() => { const e = 19.12 * Math.PI / 180, a = Math.atan2(-0.72, 0.62); return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)]; })();
export const WATER_Y = -1.16;           // surface of the rainwater standing in the deep end

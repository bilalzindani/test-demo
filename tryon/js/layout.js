// Shared garment "sewing pattern" layout.
//
// Every garment is baked into one texture atlas laid out like a flat sewing
// pattern: the front body panel on the left, one sleeve panel on the right
// (used for both arms). The mesh builder maps the same pattern coordinates onto
// the tracked body, so whatever is drawn here lands on the right body part.
//
// Body pattern units:  x in shoulder-widths (0 = centre front, -x = wearer's right)
//                      t in torso-lengths (0 = shoulder line, 1 = hip line)
// Sleeve pattern units: u across the sleeve (0..1), s along the arm
//                      (0 = shoulder seam, 1 = wrist)

export const ATLAS = {
  W: 2304,
  H: 2048,
  bodyX0: 8,
  bodyX1: 1672,
  sleeveX0: 1700,
  sleeveX1: 2296,
};

export const BODY = { xMin: -0.8, xMax: 0.8, tMin: -0.2, tMax: 1.3 };
export const SLEEVE = { sMin: -0.05, sMax: 1.05 };

export const bodyPx = (x, t) => [
  ATLAS.bodyX0 + ((x - BODY.xMin) / (BODY.xMax - BODY.xMin)) * (ATLAS.bodyX1 - ATLAS.bodyX0),
  ((t - BODY.tMin) / (BODY.tMax - BODY.tMin)) * ATLAS.H,
];

export const sleevePx = (u, s) => [
  ATLAS.sleeveX0 + u * (ATLAS.sleeveX1 - ATLAS.sleeveX0),
  ((s - SLEEVE.sMin) / (SLEEVE.sMax - SLEEVE.sMin)) * ATLAS.H,
];

// atlas pixels per pattern unit (used for mip selection and motif scaling)
export const BODY_PX_PER_X = (ATLAS.bodyX1 - ATLAS.bodyX0) / (BODY.xMax - BODY.xMin);
export const BODY_PX_PER_T = ATLAS.H / (BODY.tMax - BODY.tMin);
export const SLEEVE_PX_PER_S = ATLAS.H / (SLEEVE.sMax - SLEEVE.sMin);
export const SLEEVE_PX_W = ATLAS.sleeveX1 - ATLAS.sleeveX0;

// Fit presets: ease is extra half-width in shoulder-widths, hem is torso-lengths.
export const SIZES = { S: -0.035, M: 0, L: 0.045, XL: 0.095 };
export const LENGTHS = { Cropped: 0.9, Regular: 1.06, Long: 1.2 };

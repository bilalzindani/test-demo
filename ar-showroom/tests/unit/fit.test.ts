import { describe, expect, it } from 'vitest';
import { CLEARANCE_TIPS, checkFit, clearanceText } from '../../src/utils/fit';

const sofa = { width: 2.2, depth: 0.95, height: 0.82 };

describe('fit checker', () => {
  it('fits with room to spare', () => {
    const r = checkFit(sofa, { width: 2.5, depth: 1.2 });
    expect(r.fits).toBe(true);
    expect(r.rotated).toBe(false);
    expect(r.spare.width).toBeCloseTo(0.3, 6);
    expect(r.spare.height).toBeNull();
  });

  it('reports what is too big, and by how much', () => {
    const r = checkFit(sofa, { width: 2.0, depth: 1.2 });
    expect(r.fits).toBe(false);
    expect(r.limiting).toBe('width');
    expect(r.spare.width).toBeCloseTo(-0.2, 6);
  });

  it('tries turning the piece 90°', () => {
    const r = checkFit({ width: 1.0, depth: 0.5, height: 0.4 }, { width: 0.6, depth: 1.2 });
    expect(r.fits).toBe(true);
    expect(r.rotated).toBe(true);
  });

  it('checks height only when given', () => {
    expect(checkFit(sofa, { width: 3, depth: 3, height: 0.8 })).toMatchObject({ fits: false, limiting: 'height' });
    expect(checkFit(sofa, { width: 3, depth: 3, height: 0 }).fits).toBe(true);
    expect(checkFit(sofa, { width: 3, depth: 3, height: null }).fits).toBe(true);
  });
});

describe('clearance tips', () => {
  it('are written in the reader’s units', () => {
    const tip = 'Leave about {0.45} to the table and {0.75-0.9} for walkways.';
    expect(clearanceText(tip, 'metric')).toBe('Leave about 45 cm to the table and 75–90 cm for walkways.');
    expect(clearanceText(tip, 'imperial')).toBe('Leave about 18 in to the table and 30–35 in for walkways.');
  });

  it('leave no placeholders behind', () => {
    for (const tip of Object.values(CLEARANCE_TIPS)) {
      if (!tip) continue;
      expect(clearanceText(tip.text, 'metric')).not.toMatch(/[{}]/);
      expect(clearanceText(tip.text, 'imperial')).not.toMatch(/[{}]/);
    }
  });
});

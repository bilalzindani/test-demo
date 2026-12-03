import { describe, expect, it } from 'vitest';
import { defaultUnitSystem, formatDimensions, formatDistance, formatLength, parseLength, toInputValue } from '../../src/utils/units';

describe('showing lengths', () => {
  it('uses whole centimetres or quarter inches, like furniture spec sheets', () => {
    expect(formatLength(1.81, 'metric')).toBe('181 cm');
    expect(formatLength(0.026, 'metric')).toBe('2.6 cm');
    expect(formatLength(1.8085, 'imperial')).toBe('71¼ in');
    expect(formatLength(0.0063, 'imperial')).toBe('¼ in');
    expect(formatLength(Number.NaN, 'metric')).toBe('–');
  });

  it('formats a product’s outer size', () => {
    const sofa = { width: 2.2, depth: 0.95, height: 0.82 };
    expect(formatDimensions(sofa, 'metric')).toBe('W 220 × D 95 × H 82 cm');
    expect(formatDimensions(sofa, 'imperial')).toBe('W 86½ × D 37½ × H 32¼ in');
  });

  it('formats tape-measure distances', () => {
    expect(formatDistance(1.5, 'metric')).toBe('1.50 m');
    expect(formatDistance(0.84, 'metric')).toBe('84 cm');
    expect(formatDistance(2.73, 'imperial')).toBe('8′ 11½″');
    expect(formatDistance(0.3048, 'imperial')).toBe('1′');
    expect(formatDistance(0.1, 'imperial')).toBe('4″');
  });
});

describe('reading what people type', () => {
  const cases: [string, 'metric' | 'imperial', number | null][] = [
    ['180', 'metric', 1.8],
    ['180cm', 'metric', 1.8],
    ['1.8 m', 'metric', 1.8],
    ['1,8m', 'metric', 1.8],
    ['1800mm', 'metric', 1.8],
    ['74', 'imperial', 1.8796],
    ['74in', 'metric', 1.8796],
    ['74"', 'metric', 1.8796],
    ["6'2\"", 'metric', 1.8796],
    ['6 ft 2 in', 'metric', 1.8796],
    ['6′ 2″', 'imperial', 1.8796],
    ['6ft', 'metric', 1.8288],
    ['', 'metric', null],
    ['abc', 'metric', null],
    ['-5', 'metric', null],
    ['12 apples', 'metric', null],
  ];
  for (const [input, system, expected] of cases) {
    it(`“${input}” (${system})`, () => {
      const value = parseLength(input, system);
      if (expected === null) expect(value).toBeNull();
      else expect(value).toBeCloseTo(expected, 6);
    });
  }

  it('pre-fills inputs in the active units', () => {
    expect(toInputValue(0.5, 'metric')).toBe('50');
    expect(toInputValue(0.555, 'metric')).toBe('55.5');
    expect(toInputValue(1.8796, 'imperial')).toBe('74');
  });

  it('picks inches only where furniture is sold in inches', () => {
    expect(defaultUnitSystem('en-US')).toBe('imperial');
    expect(defaultUnitSystem('en-GB')).toBe('metric');
    expect(defaultUnitSystem('ur-PK')).toBe('metric');
    expect(defaultUnitSystem('en')).toBe('metric');
    expect(defaultUnitSystem(undefined)).toBe('metric');
  });
});

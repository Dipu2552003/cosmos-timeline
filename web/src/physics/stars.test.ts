import { describe, expect, it } from 'vitest';
import {
  apparentMagnitude,
  blackbodyChromaticity,
  blackbodyColor,
  blackbodyColorFast,
  fluxRatio,
  luminosityFromAbsMag,
} from './stars';

describe('blackbody colour (criterion 3.C)', () => {
  it('reproduces published Planckian chromaticities (CIE 1931) within 0.004', () => {
    // CIE illuminant A (2856 K): x 0.4476, y 0.4074; 6504 K Planckian: x 0.3135, y 0.3237
    const [xa, ya] = blackbodyChromaticity(2856);
    expect(Math.abs(xa - 0.4476)).toBeLessThan(0.004);
    expect(Math.abs(ya - 0.4074)).toBeLessThan(0.004);
    const [x6, y6] = blackbodyChromaticity(6504);
    expect(Math.abs(x6 - 0.3135)).toBeLessThan(0.004);
    expect(Math.abs(y6 - 0.3237)).toBeLessThan(0.004);
  });

  it('gives orange for 3000 K, near-white for the Sun, blue-white for 10000 K', () => {
    const [r3, g3, b3] = blackbodyColor(3000);
    expect(r3).toBe(1);
    expect(g3).toBeLessThan(0.6);
    expect(b3).toBeLessThan(0.25);

    const sun = blackbodyColor(5772);
    expect(Math.min(...sun)).toBeGreaterThan(0.75); // near-white, slightly warm
    expect(sun[0]).toBe(1);

    const [r10, g10, b10] = blackbodyColor(10000);
    expect(b10).toBe(1);
    expect(r10).toBeLessThan(g10);
    expect(r10).toBeGreaterThan(0.6); // blue-white, not saturated blue
  });

  it('fast lookup matches the exact colour within 1%', () => {
    const out = [0, 0, 0];
    for (const t of [2400, 3700, 5772, 8000, 15000, 40000]) {
      blackbodyColorFast(t, out);
      const exact = blackbodyColor(t);
      for (let c = 0; c < 3; c++) expect(Math.abs(out[c]! - exact[c]!)).toBeLessThan(0.01);
    }
  });
});

describe('magnitudes', () => {
  it('5 magnitudes is a factor of 100 in flux', () => {
    expect(fluxRatio(5)).toBeCloseTo(0.01, 12);
    expect(fluxRatio(-5)).toBeCloseTo(100, 9);
  });

  it('apparent magnitude equals absolute magnitude at 10 pc, +5 at 100 pc', () => {
    expect(apparentMagnitude(4.83, 10)).toBeCloseTo(4.83, 12);
    expect(apparentMagnitude(4.83, 100)).toBeCloseTo(9.83, 12);
  });

  it('the Sun seen from 1 AU has m ≈ −26.7', () => {
    const auInPc = 1 / 206264.806;
    expect(apparentMagnitude(4.83, auInPc)).toBeCloseTo(-26.74, 1);
  });

  it('luminosity is 1 for the Sun and ×100 five magnitudes brighter', () => {
    expect(luminosityFromAbsMag(4.83)).toBeCloseTo(1, 12);
    expect(luminosityFromAbsMag(-0.17)).toBeCloseTo(100, 6);
  });
});

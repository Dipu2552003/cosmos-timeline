import { describe, expect, it } from 'vitest';
import {
  CRITICAL_IMPACT,
  ISCO,
  diskTemperature,
  frequencyShift,
  orbitalRate,
  traceRay,
} from './physics';

describe('Schwarzschild light paths', () => {
  it('captures light inside the critical impact parameter and lets the rest go', () => {
    expect(traceRay(CRITICAL_IMPACT * 0.99).captured).toBe(true);
    expect(traceRay(CRITICAL_IMPACT * 1.01).captured).toBe(false);
  });

  it("bends distant light by Einstein's angle", () => {
    const b = 40;
    // 4M/b plus the second-order term, with M = 1/2
    const expected = 2 / b + (15 * Math.PI) / (16 * b * b);
    expect(traceRay(b).deflection).toBeCloseTo(expected, 3);
  });

  it('winds light most of the way round near the shadow edge', () => {
    expect(traceRay(CRITICAL_IMPACT * 1.002).deflection).toBeGreaterThan(Math.PI);
  });
});

describe('accretion disk', () => {
  it('redshifts the inner edge seen face-on by √½', () => {
    expect(frequencyShift(ISCO, 0)).toBeCloseTo(Math.SQRT1_2, 12);
  });

  it('is brighter and bluer on the side coming toward us', () => {
    const r = 6;
    expect(frequencyShift(r, r)).toBeGreaterThan(1);
    expect(frequencyShift(r, -r)).toBeLessThan(frequencyShift(r, 0));
  });

  it('orbits faster closer in (Kepler)', () => {
    expect(orbitalRate(3) / orbitalRate(12)).toBeCloseTo(8, 10);
  });

  it('is cold at the inner edge and hottest just outside it', () => {
    expect(diskTemperature(ISCO)).toBe(0);
    expect(diskTemperature((49 / 36) * ISCO)).toBeCloseTo(1, 12);
    expect(diskTemperature(12)).toBeLessThan(0.65);
  });
});

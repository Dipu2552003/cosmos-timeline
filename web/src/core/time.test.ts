import { describe, expect, it } from 'vitest';
import { CosmicTime, J2000_UNIX_MS } from './time';
import { referenceCosmology as cosmo } from './cosmology';
import { JULIAN_YEAR } from './units';

const AGE = cosmo.ageSeconds;

describe('CosmicTime', () => {
  it('advances a real-time (1 s/s) clock at the present epoch', () => {
    // The failure it prevents: a single "seconds since Big Bang" double has a ~64 s
    // ulp today, so 1/60 s steps are lost entirely.
    let bbOnly = AGE;
    for (let i = 0; i < 600; i++) bbOnly += 1 / 60;
    expect(bbOnly - AGE).toBe(0);

    const start = CosmicTime.fromUnixMs(Date.UTC(2026, 10, 28), AGE);
    let t = start;
    for (let i = 0; i < 600; i++) t = t.add(1 / 60);
    expect(t.sinceEpochS - start.sinceEpochS).toBeCloseTo(10, 9);
    expect(t.diff(start)).toBeCloseTo(10, 9);
  });

  it('resolves 1e-36 s steps right after the Big Bang', () => {
    const t = CosmicTime.fromSinceBigBang(1e-36, AGE).add(1e-36);
    expect(t.sinceBigBangS).toBe(2e-36);
  });

  it('round-trips UTC timestamps near the present to the millisecond', () => {
    const ms = Date.UTC(2026, 10, 28, 12, 34, 56, 789);
    expect(CosmicTime.fromUnixMs(ms, AGE).toUnixMs()).toBeCloseTo(ms, 3);
    expect(CosmicTime.fromUnixMs(J2000_UNIX_MS, AGE).sinceEpochS).toBe(0);
  });

  it('identifies J2000.0 with the cosmological present (a = 1)', () => {
    const t = CosmicTime.fromSinceEpoch(0, AGE);
    expect(t.sinceBigBangS).toBe(AGE);
    expect(cosmo.scaleFactorAtSeconds(t.sinceBigBangS)).toBeCloseTo(1, 12);
  });

  it('compares and clamps in the precise coordinate', () => {
    const min = CosmicTime.fromSinceBigBang(1e-36, AGE);
    const max = CosmicTime.fromSinceEpoch(10 * JULIAN_YEAR, AGE);
    const a = CosmicTime.fromSinceEpoch(1, AGE);
    const b = CosmicTime.fromSinceEpoch(2, AGE); // differ by 1 s near today
    expect(a.isBefore(b)).toBe(true);
    expect(b.diff(a)).toBe(1);
    expect(CosmicTime.fromSinceBigBang(1e-40, AGE).clamp(min, max)).toBe(min);
    expect(CosmicTime.fromSinceEpoch(20 * JULIAN_YEAR, AGE).clamp(min, max)).toBe(max);
    expect(a.clamp(min, max)).toBe(a);
  });

  it('rejects non-finite values', () => {
    expect(() => CosmicTime.fromSinceBigBang(NaN, AGE)).toThrow(RangeError);
    expect(() => CosmicTime.fromSinceEpoch(0, AGE).add(Infinity)).toThrow(RangeError);
  });
});

import { describe, expect, it } from 'vitest';
import { Cosmology, PLANCK18, photonDensityH2, referenceCosmology as cosmo } from './cosmology';
import { GYR, KYR, MYR, secondsToYears } from './units';

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);

describe('reference cosmology (Planck 2018)', () => {
  it('derives Ωγh² from physical constants (astropy value 2.4730e-5 at 2.7255 K)', () => {
    expect(rel(photonDensityH2(2.7255), 2.473e-5)).toBeLessThan(2e-4);
  });

  it('is flat and has Ωr ≈ 9.1e-5', () => {
    expect(cosmo.Om0 + cosmo.Or0 + cosmo.Ol0).toBeCloseTo(1, 14);
    expect(cosmo.Or0).toBeGreaterThan(9.0e-5);
    expect(cosmo.Or0).toBeLessThan(9.3e-5);
  });

  it('gives a present-day age of 13.787 Gyr to within 3 Myr', () => {
    // Planck 2018: 13.787 ± 0.020 Gyr. The remaining ~1 Myr offset comes from our
    // simplified massive-neutrino treatment (SCIENCE_NOTES §1); astropy check: Phase 8.
    expect(Math.abs(cosmo.ageYears / GYR - 13.787)).toBeLessThan(0.003);
  });

  it('places recombination (z ≈ 1090) at ~370–380 kyr', () => {
    const t = cosmo.timeAtScaleFactor(Cosmology.aFromZ(1090));
    expect(t / KYR).toBeGreaterThan(365);
    expect(t / KYR).toBeLessThan(385);
  });

  it('places matter–radiation equality near z ≈ 3400 at ~50 kyr', () => {
    const zEq = Cosmology.zFromA(cosmo.aEq);
    expect(zEq).toBeGreaterThan(3300);
    expect(zEq).toBeLessThan(3500);
    const t = cosmo.timeAtScaleFactor(cosmo.aEq) / KYR;
    expect(t).toBeGreaterThan(45);
    expect(t).toBeLessThan(55);
  });

  it('inverts consistently (Newton) across 50 orders of magnitude', () => {
    for (const t of [1e-43, 1e-30, 1e-10, 1e-3, 1, 1e3, 380e3, 1e8, 1e9, 5e9, cosmo.ageYears]) {
      expect(rel(cosmo.timeAtScaleFactor(cosmo.scaleFactorAt(t)), t)).toBeLessThan(1e-9);
    }
  });

  it('rejects invalid inputs with RangeError', () => {
    expect(() => cosmo.scaleFactorAt(NaN)).toThrow(RangeError);
    expect(() => cosmo.scaleFactorAt(-1)).toThrow(RangeError);
    expect(() => cosmo.timeAtScaleFactor(0)).toThrow(RangeError);
    expect(() => cosmo.growthFactor(5)).toThrow(RangeError);
  });

  it('has the CMB temperature ~2973 K at z = 1090', () => {
    expect(cosmo.temperature(Cosmology.aFromZ(1090))).toBeCloseTo(2.7255 * 1091, 6);
  });
});

describe('integrator vs closed-form solutions', () => {
  it('matches matter + Λ (no radiation) to 1e-6 from a = 1e-25 to 1.5', () => {
    const c = new Cosmology({ ...PLANCK18, Or0: 0 });
    const exact = (a: number) =>
      (2 / (3 * c.H0s * Math.sqrt(c.Ol0))) * Math.asinh(Math.sqrt(c.Ol0 / c.Om0) * a ** 1.5);
    for (const a of [1e-25, 1e-12, 1e-6, 1e-3, 0.0123, 0.1, 0.3, 0.517, 0.8, 1, 1.5]) {
      expect(rel(c.timeAtScaleFactorSeconds(a), exact(a))).toBeLessThan(1e-6);
    }
    expect(rel(c.ageYears, secondsToYears(exact(1)))).toBeLessThan(1e-9);
  });

  it('matches radiation + matter (no Λ) to 1e-6, incl. the radiation era', () => {
    const Or0 = 1e-4;
    const c = new Cosmology({ ...PLANCK18, Om0: 1 - Or0, Or0 });
    expect(Math.abs(c.Ol0)).toBeLessThan(1e-15);
    const { Om0, H0s } = c;
    // t = 2/(3 H0 Ωm²) [ (Ωm a − 2Ωr) √(Ωm a + Ωr) + 2 Ωr^{3/2} ], series for tiny a
    const exact = (a: number) => {
      const eps = (Om0 * a) / Or0;
      if (eps < 1e-4)
        return ((a * a) / (2 * H0s * Math.sqrt(Or0))) * (1 - eps / 3 + (eps * eps) / 8);
      return (
        (2 / (3 * H0s * Om0 * Om0)) *
        ((Om0 * a - 2 * Or0) * Math.sqrt(Om0 * a + Or0) + 2 * Or0 ** 1.5)
      );
    };
    for (const a of [1e-20, 1e-9, 1e-6, 3.3e-5, 1e-4, 1e-3, 0.01, 0.2, 1]) {
      expect(rel(c.timeAtScaleFactorSeconds(a), exact(a))).toBeLessThan(1e-6);
    }
  });
});

describe('linear growth factor', () => {
  it('is normalised to 1 today and suppressed by Λ at late times (D(0.5) ≈ 0.61)', () => {
    expect(cosmo.growthFactor(1)).toBeCloseTo(1, 12);
    expect(cosmo.growthFactor(0.5)).toBeGreaterThan(0.59);
    expect(cosmo.growthFactor(0.5)).toBeLessThan(0.63);
  });

  it('matches the Heath integral for matter + Λ to 1e-5', () => {
    const c = new Cosmology({ ...PLANCK18, Or0: 0 });
    const E = (a: number) => Math.sqrt(c.Om0 / a ** 3 + c.Ol0);
    // independent Simpson integration of ∫0^a da' / (a' E)^3 in ln a
    const heath = (a: number) => {
      const n = 20000;
      const x0 = Math.log(1e-12);
      const h = (Math.log(a) - x0) / n;
      let s = 0;
      for (let i = 0; i <= n; i++) {
        const ai = Math.exp(x0 + i * h);
        const f = ai / (ai * E(ai)) ** 3;
        s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f;
      }
      const integral = (s * h) / 3 + (0.4 * 1e-12 ** 2.5) / c.Om0 ** 1.5;
      return E(a) * integral;
    };
    for (const a of [0.01, 0.1, 0.5, 0.8]) {
      expect(rel(c.growthFactor(a), heath(a) / heath(1))).toBeLessThan(1e-5);
    }
  });

  it('follows the exact Mészáros solution D ∝ 1 + 3a/(2a_eq) with radiation (no Λ)', () => {
    const Or0 = 1e-4;
    const c = new Cosmology({ ...PLANCK18, Om0: 1 - Or0, Or0 });
    const m = (a: number) => 1 + (1.5 * a) / c.aEq;
    for (const [a1, a2] of [
      [1e-6, 1e-5],
      [1e-4, 1e-3],
      [1e-3, 0.5],
    ] as const) {
      expect(rel(c.growthFactor(a1) / c.growthFactor(a2), m(a1) / m(a2))).toBeLessThan(1e-4);
    }
  });

  it('captures radiation-era suppression in Planck 2018 (D(1e-3)/D(2e-3) ≈ 0.545)', () => {
    const r = cosmo.growthFactor(1e-3) / cosmo.growthFactor(2e-3);
    expect(r).toBeGreaterThan(0.54);
    expect(r).toBeLessThan(0.55);
  });
});

describe('early-universe limit', () => {
  it('follows a ∝ t^{1/2} in the radiation era', () => {
    expect(cosmo.scaleFactorAt(4e-20) / cosmo.scaleFactorAt(1e-20)).toBeCloseTo(2, 6);
  });

  it('places z = 20 at ~180 Myr', () => {
    const t = cosmo.timeAtScaleFactor(Cosmology.aFromZ(20)) / MYR;
    expect(t).toBeGreaterThan(150);
    expect(t).toBeLessThan(200);
  });
});

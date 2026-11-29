/**
 * Canonical time representation.
 *
 * One float64 cannot cover the whole timeline: "seconds since the Big Bang" is
 * exact near the Big Bang but, at the present epoch (~4.35e17 s), one ulp is
 * ~64 s, so a 1 s/s clock would never advance. "Seconds since J2000" has the
 * opposite problem (1e-36 s after the Big Bang is not representable).
 *
 * CosmicTime therefore carries BOTH coordinates and advances them together:
 *   - `sinceBigBangS` is authoritative early on (cosmology, eras);
 *   - `sinceEpochS`   is authoritative near the present (orbits, calendar).
 * Each is accurate in its own regime, because `add` applies the same
 * increment to both (as double-doubles, so steps accumulate without drift). Consumers read the one that suits their physics.
 *
 * Conventions:
 *   - The reference epoch is J2000.0 (2000-01-01T12:00:00 TT), and the cosmology's
 *     present (a = 1, age = cosmology age) is identified with that epoch. The ~27 yr
 *     difference to "today" changes a by ~2e-9, far below any model uncertainty.
 *   - Conversions to UTC ignore TT−UTC drift and leap seconds after 2000
 *     (error ≲ 10 s), acceptable for visualization; documented in SCIENCE_NOTES.
 */

import { JULIAN_YEAR, secondsToYears } from './units';

/** J2000.0 (2000-01-01T12:00:00 TT) as a UTC Unix timestamp in ms. */
export const J2000_UNIX_MS = Date.UTC(2000, 0, 1, 11, 58, 55, 816);

/** Error-free sum (Knuth TwoSum): a + b = s + e exactly. */
function twoSum(a: number, b: number): [number, number] {
  const s = a + b;
  const bb = s - a;
  const e = a - (s - bb) + (b - bb);
  return [s, e];
}

/** Add `d` to the double-double (hi, lo) and renormalise. */
function ddAdd(hi: number, lo: number, d: number): [number, number] {
  const [s, e] = twoSum(hi, d);
  return twoSum(s, e + lo);
}

export class CosmicTime {
  /**
   * Each coordinate is a double-double (hi + lo), so repeated small steps
   * (e.g. 1/60 s for hours of real-time playback) accumulate without drift.
   */
  private constructor(
    private readonly bbHi: number,
    private readonly bbLo: number,
    private readonly epHi: number,
    private readonly epLo: number,
  ) {}

  /** Seconds since the Big Bang (authoritative for early times). */
  get sinceBigBangS(): number {
    return this.bbHi + this.bbLo;
  }

  /** Seconds since J2000.0 (authoritative near the present). Negative in the past. */
  get sinceEpochS(): number {
    return this.epHi + this.epLo;
  }

  /** @param ageAtEpochS cosmic age at J2000.0 in seconds (from the cosmology). */
  static fromSinceBigBang(seconds: number, ageAtEpochS: number): CosmicTime {
    assertFinite(seconds);
    const [eh, el] = twoSum(seconds, -ageAtEpochS);
    return new CosmicTime(seconds, 0, eh, el);
  }

  static fromYearsSinceBigBang(years: number, ageAtEpochS: number): CosmicTime {
    return CosmicTime.fromSinceBigBang(years * JULIAN_YEAR, ageAtEpochS);
  }

  static fromSinceEpoch(seconds: number, ageAtEpochS: number): CosmicTime {
    assertFinite(seconds);
    const [bh, bl] = twoSum(ageAtEpochS, seconds);
    return new CosmicTime(bh, bl, seconds, 0);
  }

  static fromUnixMs(ms: number, ageAtEpochS: number): CosmicTime {
    return CosmicTime.fromSinceEpoch((ms - J2000_UNIX_MS) / 1000, ageAtEpochS);
  }

  /** Cosmic time in years since the Big Bang. */
  get years(): number {
    return secondsToYears(this.sinceBigBangS);
  }

  /** Advance by `seconds` (may be negative). Both coordinates get the same exact step. */
  add(seconds: number): CosmicTime {
    assertFinite(seconds);
    const [bh, bl] = ddAdd(this.bbHi, this.bbLo, seconds);
    const [eh, el] = ddAdd(this.epHi, this.epLo, seconds);
    return new CosmicTime(bh, bl, eh, el);
  }

  /** UTC Unix ms (meaningful only within a few thousand years of the present). */
  toUnixMs(): number {
    return J2000_UNIX_MS + this.sinceEpochS * 1000;
  }

  /**
   * Signed difference this − other in seconds, computed in whichever coordinate is
   * more precise for these two instants.
   */
  diff(other: CosmicTime): number {
    const early = Math.min(Math.abs(this.sinceBigBangS), Math.abs(other.sinceBigBangS));
    const late = Math.min(Math.abs(this.sinceEpochS), Math.abs(other.sinceEpochS));
    return early <= late
      ? this.bbHi - other.bbHi + (this.bbLo - other.bbLo)
      : this.epHi - other.epHi + (this.epLo - other.epLo);
  }

  isBefore(other: CosmicTime): boolean {
    return this.diff(other) < 0;
  }

  isAfter(other: CosmicTime): boolean {
    return this.diff(other) > 0;
  }

  /** Clamp into [min, max]. */
  clamp(min: CosmicTime, max: CosmicTime): CosmicTime {
    if (this.isBefore(min)) return min;
    if (this.isAfter(max)) return max;
    return this;
  }
}

function assertFinite(v: number): void {
  if (!Number.isFinite(v)) throw new RangeError(`time value must be finite, got ${v}`);
}

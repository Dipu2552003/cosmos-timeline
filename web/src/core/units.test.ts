import { describe, expect, it } from 'vitest';
import {
  AU,
  GYR,
  JULIAN_YEAR,
  KILOPARSEC,
  LIGHT_YEAR,
  MEGAPARSEC,
  PARSEC,
  SPEED_OF_LIGHT,
  formatCosmicTime,
  formatDistance,
  yearsToSeconds,
  fmt,
  formatSpeed,
} from './units';

describe('units', () => {
  it('defines the light year as c × Julian year', () => {
    expect(LIGHT_YEAR).toBeCloseTo(SPEED_OF_LIGHT * JULIAN_YEAR, 0);
  });

  it('defines the parsec as 648000/π AU', () => {
    expect(PARSEC / ((648000 / Math.PI) * AU)).toBeCloseTo(1, 14);
  });

  it('formats distances with sensible units', () => {
    expect(formatDistance(3)).toBe('3.00 m');
    expect(formatDistance(AU)).toBe('1.00 AU');
    expect(formatDistance(4.2 * LIGHT_YEAR)).toBe('4.20 ly');
    expect(formatDistance(8 * KILOPARSEC)).toBe('8.00 kpc');
    expect(formatDistance(780e-3 * MEGAPARSEC)).toBe('780 kpc');
    expect(formatDistance(14 * 1e3 * MEGAPARSEC)).toBe('14.0 Gpc');
  });

  it('formats cosmic time across scales', () => {
    expect(formatCosmicTime(13.787 * GYR)).toBe('13.8 Gyr');
    expect(formatCosmicTime(380e3)).toBe('380 kyr');
    expect(yearsToSeconds(1)).toBe(JULIAN_YEAR);
    expect(formatCosmicTime(1 / JULIAN_YEAR)).toBe('1.00 s');
    expect(formatCosmicTime(1e-36 / JULIAN_YEAR)).toBe('1.00e-36 s');
  });
});

describe('fmt', () => {
  it('switches to exponent form when rounding reaches 1e4 or toPrecision would', () => {
    expect(fmt(999.9)).toBe('1.00e3');
    expect(fmt(12.345)).toBe('12.3');
    expect(fmt(0.001234)).toBe('1.23e-3');
    expect(fmt(NaN)).toBe('NaN');
  });
});

describe('formatSpeed', () => {
  it('uses m/s, km/s, multiples of c, then distance per second', () => {
    expect(formatSpeed(12)).toBe('12.0 m/s');
    expect(formatSpeed(3e5)).toBe('300 km/s');
    expect(formatSpeed(SPEED_OF_LIGHT * 2)).toBe('2.00 c');
    expect(formatSpeed(PARSEC * 5000)).toBe('5.00 kpc/s');
  });
});

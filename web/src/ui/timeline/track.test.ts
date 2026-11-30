import { describe, expect, it } from 'vitest';
import { referenceCosmology as cosmo } from '@/core/cosmology';
import { GYR, JULIAN_YEAR } from '@/core/units';
import { createTrack, defaultSegments, EARLIEST_S } from './track';

const PRESENT = cosmo.ageSeconds + 27 * JULIAN_YEAR;
const track = createTrack(defaultSegments(PRESENT));

describe('timeline track mapping (criterion 2.C)', () => {
  it('maps the ends and the segment boundaries exactly', () => {
    expect(track.toPosition(EARLIEST_S)).toBe(0);
    expect(track.toPosition(PRESENT)).toBe(1);
    expect(track.toPosition(1)).toBeCloseTo(0.08, 12);
    expect(track.toPosition(GYR * JULIAN_YEAR)).toBeCloseTo(0.4, 12);
    [0, 0.08, 0.2, 0.4, 1].forEach((b, i) => expect(track.boundaries[i]).toBeCloseTo(b, 12));
    expect(track.boundaries[4]).toBe(1);
  });

  it('is strictly monotonic over 53 orders of magnitude', () => {
    let prev = -1;
    for (let e = -36; e <= Math.log10(PRESENT); e += 0.05) {
      const p = track.toPosition(10 ** e);
      expect(p).toBeGreaterThan(prev);
      prev = p;
    }
  });

  it('round-trips position → time → position', () => {
    for (let p = 0.001; p < 1; p += 0.0137) {
      expect(track.toPosition(track.toSeconds(p))).toBeCloseTo(p, 10);
    }
  });

  it('round-trips time → position → time to display precision', () => {
    for (const t of [1e-30, 1e-6, 0.5, 3600, 1e12, 3e14, 5e16, 4e17]) {
      expect(Math.abs(track.toSeconds(track.toPosition(t)) / t - 1)).toBeLessThan(1e-9);
    }
  });

  it('clamps out-of-range input', () => {
    expect(track.toPosition(1e-50)).toBe(0);
    expect(track.toPosition(1e30)).toBe(1);
    expect(track.toSeconds(-1)).toBe(EARLIEST_S);
    expect(track.toSeconds(2)).toBe(PRESENT);
  });

  it('rejects inconsistent layouts', () => {
    const bad = defaultSegments(PRESENT).map((s) => ({ ...s, width: 0.3 }));
    expect(() => createTrack(bad)).toThrow(/sum to 1/);
  });
});

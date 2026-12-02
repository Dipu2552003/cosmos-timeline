import { describe, expect, it } from 'vitest';
import { referenceCosmology as cosmo } from '@/core/cosmology';
import { GYR, JULIAN_YEAR } from '@/core/units';
import { buildRulerTicks, nearestRateIndex, RATE_PRESETS } from './ruler';
import { createTrack, defaultSegments } from './track';

const PRESENT = cosmo.ageSeconds;
const track = createTrack(defaultSegments(PRESENT));

describe('ruler ticks', () => {
  const ticks = buildRulerTicks(track, PRESENT);

  it('are sorted and inside the track', () => {
    for (let i = 0; i < ticks.length; i++) {
      expect(ticks[i]!.position).toBeGreaterThanOrEqual(0);
      expect(ticks[i]!.position).toBeLessThanOrEqual(1);
      if (i > 0) expect(ticks[i]!.position).toBeGreaterThanOrEqual(ticks[i - 1]!.position);
    }
  });

  it('mark every segment boundary and label the key scales', () => {
    expect(ticks.filter((t) => t.major)).toHaveLength(track.boundaries.length);
    const labels = ticks.filter((t) => t.label).map((t) => t.label);
    expect(labels).toEqual(expect.arrayContaining(['1 s', '380 kyr', '1 Gyr', '13 Gyr']));
  });

  it('keep all labels ≥ 5% apart (wide rulers) and primary labels ≥ 7.5% apart (narrow, short labels)', () => {
    const all = ticks.filter((t) => t.label).map((t) => t.position);
    for (let i = 1; i < all.length; i++) expect(all[i]! - all[i - 1]!).toBeGreaterThan(0.05);
    const primary = ticks.filter((t) => t.label && !t.secondary).map((t) => t.position);
    for (let i = 1; i < primary.length; i++) {
      expect(primary[i]! - primary[i - 1]!).toBeGreaterThan(0.075);
    }
  });
});

describe('rate presets', () => {
  it('are increasing and include real time and 1 Gyr/s', () => {
    for (let i = 1; i < RATE_PRESETS.length; i++) {
      expect(RATE_PRESETS[i]!.value).toBeGreaterThan(RATE_PRESETS[i - 1]!.value);
    }
    expect(RATE_PRESETS[0]!.value).toBe(1);
    expect(RATE_PRESETS.at(-1)!.value).toBe(GYR * JULIAN_YEAR);
  });

  it('finds the nearest preset for any rate, ignoring direction', () => {
    expect(nearestRateIndex(-GYR * JULIAN_YEAR)).toBe(RATE_PRESETS.length - 1);
    expect(nearestRateIndex(0.7)).toBe(0);
    expect(RATE_PRESETS[nearestRateIndex(2e8 * JULIAN_YEAR)]!.label).toBe('100 Myr/s');
  });
});

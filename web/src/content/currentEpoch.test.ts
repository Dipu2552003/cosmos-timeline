import { describe, expect, it } from 'vitest';
import { referenceCosmology as cosmo, Cosmology } from '@/core/cosmology';
import { JULIAN_YEAR, MYR } from '@/core/units';
import { buildEpochs } from './epochs';
import { currentEpoch } from './currentEpoch';

const epochs = buildEpochs(cosmo, cosmo.ageSeconds);

describe('currentEpoch', () => {
  it('prefers a containing range', () => {
    expect(currentEpoch(epochs, 50 * MYR * JULIAN_YEAR)?.epoch.id).toBe('dark-ages');
    expect(currentEpoch(epochs, 600)?.epoch.id).toBe('nucleosynthesis');
  });

  it('falls back to the most recent milestone', () => {
    const noon = cosmo.timeAtScaleFactorSeconds(Cosmology.aFromZ(2));
    expect(currentEpoch(epochs, noon * 1.2)).toEqual({
      epoch: expect.objectContaining({ id: 'cosmic-noon' }),
      relation: 'after',
    });
  });

  it('handles the very beginning', () => {
    expect(currentEpoch(epochs, 1e-36)?.epoch.id).toBe('inflation');
  });
});

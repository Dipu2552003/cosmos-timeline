import { describe, expect, it } from 'vitest';
import { JULIAN_YEAR } from '@/core/units';
import { cosmicTimeParts, sci } from './format';

describe('UI formatting', () => {
  it('splits cosmic time into value and unit across scales', () => {
    expect(cosmicTimeParts(3.28e9)).toEqual({ value: '3.28', unit: 'Gyr' });
    expect(cosmicTimeParts(372e3)).toEqual({ value: '372', unit: 'kyr' });
    expect(cosmicTimeParts(1e-36 / JULIAN_YEAR)).toEqual({ value: '1.00e-36', unit: 's' });
  });

  it('renders exponents as superscripts', () => {
    expect(sci('1.00e-36')).toBe('1.00 × 10⁻³⁶');
    expect(sci('4.2e5')).toBe('4.2 × 10⁵');
    expect(sci('12.3')).toBe('12.3');
  });
});

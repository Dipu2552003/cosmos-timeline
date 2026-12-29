import { describe, expect, it } from 'vitest';
import { Vec3d } from '@/core/math64';
import { KILOPARSEC } from '@/core/units';
import { angularRate, orbitYears, PATTERN_RATE, rotateInPlane, turned } from './motion';

const SUN_R = 8.2 * KILOPARSEC;

describe('galaxy motion', () => {
  it('gives the Sun a lap of about 220 million years, about 21 since it formed', () => {
    expect(orbitYears(SUN_R) / 1e6).toBeGreaterThan(210);
    expect(orbitYears(SUN_R) / 1e6).toBeLessThan(240);
    const laps = 4.57e9 / orbitYears(SUN_R);
    expect(laps).toBeGreaterThan(19);
    expect(laps).toBeLessThan(22);
  });

  it('turns inner orbits faster, and the pattern at its own speed', () => {
    expect(angularRate(4 * KILOPARSEC)).toBeGreaterThan(angularRate(SUN_R));
    expect(angularRate(SUN_R)).toBeGreaterThan(angularRate(14 * KILOPARSEC));
    expect(angularRate(SUN_R)).not.toBeCloseTo(PATTERN_RATE, 18);
  });

  it('leaves today unmoved and returns after one lap', () => {
    expect(turned(angularRate(SUN_R), 0)).toBe(0);
    const p = new Vec3d(SUN_R, 0, 0);
    const back = rotateInPlane(p, turned(angularRate(SUN_R), -orbitYears(SUN_R)));
    expect(back.distanceTo(p) / SUN_R).toBeLessThan(1e-9);
  });

  it('moves the Sun the way it is going today (towards l = 90°, which is −z)', () => {
    const p = rotateInPlane(new Vec3d(SUN_R, 0, 0), turned(angularRate(SUN_R), 1e6));
    expect(p.z).toBeLessThan(0);
  });
});

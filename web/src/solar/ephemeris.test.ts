/** Checks against well-known sky events (dates and times in UT). */
import { describe, expect, it } from 'vitest';
import { Vec3d } from '@/core/math64';
import { J2000_UNIX_MS } from '@/core/time';
import { AU } from '@/core/units';
import {
  bodyAxes,
  ECLIPTIC_TO_GALAXY,
  moonPosition,
  planetPosition,
  type PlanetId,
} from './ephemeris';

const day = (iso: string) => (Date.parse(iso) - J2000_UNIX_MS) / 86_400_000;
const deg = (r: number) => (r * 180) / Math.PI;
const lon = (v: Vec3d) => (deg(Math.atan2(v.y, v.x)) + 360) % 360;
const wrap = (a: number) => ((a + 540) % 360) - 180;
const dot = (a: Vec3d, b: Vec3d) => a.x * b.x + a.y * b.y + a.z * b.z;
const angle = (a: Vec3d, b: Vec3d) => deg(Math.acos(dot(a, b) / (a.length() * b.length())));
const fromEarth = (id: PlanetId, d: number) =>
  planetPosition(id, d).sub(planetPosition('earth', d));
const sunFromEarth = (d: number) => planetPosition('earth', d).scale(-1);

describe('planets', () => {
  it.each([
    ['venus', '2004-06-08T08:20Z'],
    ['venus', '2012-06-06T01:29Z'],
    ['mercury', '2016-05-09T14:57Z'],
    ['mercury', '2019-11-11T15:20Z'],
  ] as const)('%s crosses the Sun on %s', (id, when) => {
    const d = day(when);
    expect(angle(fromEarth(id, d), sunFromEarth(d))).toBeLessThan(0.5);
  });

  it.each(['2020-10-13T23:20Z', '2022-12-08T05:36Z'])('Mars is opposite the Sun on %s', (when) => {
    const d = day(when);
    expect(Math.abs(wrap(lon(fromEarth('mars', d)) - lon(sunFromEarth(d)) - 180))).toBeLessThan(1);
  });

  it('Jupiter and Saturn nearly touch on 21 December 2020', () => {
    const d = day('2020-12-21T18:00Z');
    expect(angle(fromEarth('jupiter', d), fromEarth('saturn', d))).toBeLessThan(0.3);
  });

  // 325.9° in 1846 coordinates, plus 2.1° of precession to J2000 axes
  it('Neptune is where it was discovered in 1846', () => {
    expect(Math.abs(lon(fromEarth('neptune', day('1846-09-23T23:00Z'))) - 328.0)).toBeLessThan(1.5);
  });

  it('keeps Earth about one astronomical unit from the Sun', () => {
    const r = planetPosition('earth', day('2030-01-03T00:00Z')).length() / AU;
    expect(r).toBeCloseTo(0.983, 2);
  });
});

describe('the Moon', () => {
  it.each(['1999-08-11T11:03Z', '2017-08-21T18:26Z', '2024-04-08T18:17Z'])(
    'covers the Sun in the eclipse of %s',
    (when) => {
      const d = day(when);
      expect(angle(moonPosition(d), sunFromEarth(d))).toBeLessThan(1);
    },
  );
});

describe("Earth's tilt and spin", () => {
  it.each([
    ['2024-03-20T12:00Z', 0.15, 1.85],
    ['2024-06-20T12:00Z', 23.44, 0.4],
    ['2024-11-03T12:00Z', -15.2, -4.1],
  ] as const)('puts the Sun overhead at the right place on %s', (when, lat, long) => {
    const d = day(when);
    const s = bodyAxes('earth', d).transpose().applyTo(sunFromEarth(d));
    expect(Math.abs(deg(Math.asin(s.z / s.length())) - lat)).toBeLessThan(2);
    expect(Math.abs(wrap(deg(Math.atan2(s.y, s.x)) - long))).toBeLessThan(2);
  });
});

describe('galaxy axes', () => {
  it('tilts the ecliptic about 60° to the galactic plane', () => {
    const pole = ECLIPTIC_TO_GALAXY.applyTo(new Vec3d(0, 0, 1));
    expect(deg(Math.acos(-pole.y))).toBeCloseTo(60.2, 0);
  });
});

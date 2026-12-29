/**
 * How the Milky Way turns, simplified (MODELLED): circular orbits on a flat
 * rotation curve, and a spiral pattern turning rigidly at its own speed.
 *
 * Everything is measured from today, so at the present nothing is moved. Angles
 * are positive about the galaxy frame's +y axis, the direction of rotation.
 */

import { Vec3d } from '@/core/math64';
import { JULIAN_YEAR, KILOPARSEC } from '@/core/units';
import type { FrameEvaluator } from '@/frames/FrameGraph';
import type { Frame } from '@/frames/FrameGraph';

/** Flat part of the rotation curve, m/s. */
export const ORBIT_SPEED = 230_000;
/** Inside this radius the curve rises almost like a solid body. */
export const CORE_RADIUS = 1.5 * KILOPARSEC;
/** Spiral pattern speed: 25 km/s per kpc (estimates run from about 20 to 28). */
export const PATTERN_RATE = 25_000 / KILOPARSEC;

/** Angular speed (rad/s) of a circular orbit of radius `r` metres. */
export function angularRate(r: number): number {
  return ORBIT_SPEED / Math.hypot(r, CORE_RADIUS);
}

/** Years for one orbit of radius `r`. */
export const orbitYears = (r: number): number => (2 * Math.PI) / angularRate(r) / JULIAN_YEAR;

/** Angle turned from today to `years` after the present (negative: the past), radians. */
export function turned(rate: number, years: number): number {
  return (rate * years * JULIAN_YEAR) % (2 * Math.PI);
}

export function rotateInPlane(p: Vec3d, angle: number, out = new Vec3d()): Vec3d {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return out.set(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}

/** Today's positions of frames that travel with a circular orbit. */
const bases = new WeakMap<Frame, Vec3d>();

/**
 * Moves a child of the galaxy frame with the orbit of radius `radius`. `base` is
 * its position today and may be changed later through `setBase`.
 */
export function orbiting(
  base: Vec3d,
  radius: number,
  presentYears: number,
): { evaluate: FrameEvaluator; attach(frame: Frame): void } {
  const rate = angularRate(radius);
  const today = base.clone();
  return {
    evaluate: (ctx, t) => {
      rotateInPlane(today, turned(rate, ctx.timeYears - presentYears), t.translation);
    },
    attach: (frame) => bases.set(frame, today),
  };
}

/** Change where an orbiting frame is today (a better catalogue position). */
export function setBase(frame: Frame, position: Vec3d): void {
  (bases.get(frame) ?? frame.toParent.translation).copy(position);
}

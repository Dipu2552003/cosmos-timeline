/**
 * Light around a non-rotating (Schwarzschild) black hole. Units: the Schwarzschild
 * radius r_s = 1, so M = 1/2.
 *
 * A photon's path obeys  d²x/dλ² = −(3/2) h² x / r⁵,  h = |x × dx/dλ|.
 * This gives the exact shape of a Schwarzschild null geodesic (the orbit equation
 * u'' + u = (3/2) u²). The shader in `shader.ts` runs the same steps per pixel;
 * this copy exists so the physics can be tested against known results.
 */

export const HORIZON = 1;
export const PHOTON_SPHERE = 1.5;
/** Innermost stable circular orbit: the disk's inner edge. */
export const ISCO = 3;
export const DISK_OUTER = 12;
/** Impact parameter below which light is captured: the shadow's edge. */
export const CRITICAL_IMPACT = (3 * Math.sqrt(3)) / 2;

/** Integration step: fine near the hole, long far from it. */
export const STEP = { factor: 0.09, min: 0.025, max: 4 } as const;

export const stepSize = (r: number) =>
  Math.min(STEP.max, Math.max(STEP.min, STEP.factor * (r - HORIZON)));

/** Angular speed of a circular orbit at radius r, in coordinate time. */
export const orbitalRate = (r: number) => Math.sqrt(0.5 / (r * r * r));

/**
 * Observed frequency ÷ emitted frequency for gas on a circular orbit, seen far away.
 * `lambda` is the photon's angular momentum about the disk axis divided by its
 * energy: positive when the gas is moving toward the observer.
 */
export function frequencyShift(r: number, lambda: number): number {
  return Math.sqrt(1 - PHOTON_SPHERE / r) / (1 - orbitalRate(r) * lambda);
}

/** Thin-disk temperature, relative to its peak (zero at the inner edge). */
export function diskTemperature(r: number): number {
  if (r <= ISCO) return 0;
  const profile = (x: number) => x ** -0.75 * (1 - Math.sqrt(ISCO / x)) ** 0.25;
  return profile(r) / profile((49 / 36) * ISCO);
}

export interface TracedRay {
  captured: boolean;
  /** Angle the light was bent by, radians. */
  deflection: number;
  steps: number;
}

/** Trace a ray in a plane that arrives from far away with impact parameter b. */
export function traceRay(b: number, start = 2000, maxSteps = 100_000): TracedRay {
  // at distance `start` the path is almost straight; give it the exact speed there
  const x0 = -Math.sqrt(start * start - b * b);
  let x = x0;
  let y = b;
  const h = b; // far-away speed is 1, so h equals the impact parameter
  // the speed at this distance, split so that |x × v| = h
  const speed = Math.sqrt(1 + (h * h) / start ** 3);
  const vt = h / start;
  const vr = -Math.sqrt(speed * speed - vt * vt);
  let vx = (vr * x + vt * y) / start;
  let vy = (vr * y - vt * x) / start;
  const inAngle = Math.atan2(vy, vx);

  const k = -1.5 * h * h;
  let steps = 0;
  for (; steps < maxSteps; steps++) {
    let r = Math.hypot(x, y);
    if (r < HORIZON) return { captured: true, deflection: Infinity, steps };
    if (r > start && x * vx + y * vy > 0) break;
    const dl = stepSize(r) * (r > 20 ? 1 : 0.5);
    let f = k / r ** 5;
    vx += 0.5 * dl * f * x;
    vy += 0.5 * dl * f * y;
    x += dl * vx;
    y += dl * vy;
    r = Math.hypot(x, y);
    f = k / r ** 5;
    vx += 0.5 * dl * f * x;
    vy += 0.5 * dl * f * y;
  }
  let turn = inAngle - Math.atan2(vy, vx);
  while (turn < 0) turn += 2 * Math.PI;
  return { captured: false, deflection: turn, steps };
}

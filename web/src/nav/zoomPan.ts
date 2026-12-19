/**
 * Smooth and efficient zooming and panning (van Wijk & Nuij, 2003).
 *
 * The optimal camera path between two views, where a view is a centre u along
 * the line between them and a visible width w. Far apart views produce a
 * zoom-out / pan / zoom-in arc; nearby views a mostly lateral move. The path
 * parameter s is arc length in the paper's metric, so equal steps of s look
 * equally fast at every scale — that is what makes flights across 15+ orders
 * of magnitude feel even.
 *
 * Numerics: the paper's r = ln(−b + √(b²+1)) cancels catastrophically for the
 * huge b values we get (b ~ 10¹²); it is −asinh(b), which is stable. u(s) is
 * evaluated in a cancellation-free form for the same reason.
 */

/** ρ: trade-off between zooming and panning. √2 is the paper's recommendation. */
export const DEFAULT_RHO = Math.SQRT2;

export interface ZoomPanPath {
  /** Total path length (dimensionless). */
  readonly S: number;
  /** Distance along the line from the start centre at path parameter s ∈ [0, S]. */
  u(s: number): number;
  /** View width at path parameter s. */
  w(s: number): number;
}

/**
 * Plan a path from width `w0` at u = 0 to width `w1` at u = `u1` (u1 ≥ 0).
 * Widths must be positive.
 */
export function planZoomPan(w0: number, w1: number, u1: number, rho = DEFAULT_RHO): ZoomPanPath {
  if (!(w0 > 0 && w1 > 0)) throw new Error('planZoomPan: widths must be positive');
  const rho2 = rho * rho;
  const dist = Math.abs(u1);

  // (nearly) the same centre: pure zoom, w = w0·e^{kρs}
  if (dist < 1e-9 * Math.min(w0, w1)) {
    const k = w1 >= w0 ? 1 : -1;
    const S = Math.abs(Math.log(w1 / w0)) / rho;
    return {
      S,
      u: (s) => (S === 0 ? 0 : (u1 * Math.min(s, S)) / S),
      w: (s) => w0 * Math.exp(k * rho * Math.min(s, S)),
    };
  }

  const b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * dist * dist) / (2 * w0 * rho2 * dist);
  const b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * dist * dist) / (2 * w1 * rho2 * dist);
  const r0 = -Math.asinh(b0);
  const r1 = -Math.asinh(b1);
  const S = (r1 - r0) / rho;
  const c0 = Math.cosh(r0);
  const e0 = Math.exp(r0); // cosh r0 + sinh r0

  return {
    S,
    // u = w0/ρ² · (cosh r0 · tanh(ρs + r0) − sinh r0)
    //   = w0/ρ² · (cosh r0 · (1 + tanh x) − e^{r0}),  1 + tanh x = 2 / (1 + e^{−2x})
    u: (s) => {
      if (s <= 0) return 0;
      if (s >= S) return u1;
      const x = rho * Math.min(Math.max(s, 0), S) + r0;
      const onePlusTanh = 2 / (1 + Math.exp(-2 * x));
      const u = (w0 / rho2) * (c0 * onePlusTanh - e0);
      return Math.sign(u1) * Math.min(Math.max(u, 0), dist);
    },
    w: (s) => (w0 * c0) / Math.cosh(rho * Math.min(Math.max(s, 0), S) + r0),
  };
}

/** Flight time limits, seconds. */
export const FLIGHT_MIN_S = 1.5;
export const FLIGHT_MAX_S = 6;

/**
 * Flight duration for a path length S: grows linearly with S (S itself grows
 * with the log of the distance ratio), clamped to [1.5, 6] s.
 */
export function flightDuration(S: number): number {
  return Math.min(FLIGHT_MAX_S, Math.max(FLIGHT_MIN_S, 1.2 + 0.12 * S));
}

/** Ease in-out with zero velocity at both ends (time → path fraction). */
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

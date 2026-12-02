/**
 * Timeline view window: the visible part of the track, [start, end] ⊂ [0, 1].
 *
 * Track positions are doubles, so near the end of the track (the present) one
 * ulp ≈ 1e-16 of the track ≈ 70 s of cosmic time. MIN_SPAN (≈ 1 day of the
 * linear segment) keeps that below one pixel at any zoom.
 */

export interface View {
  readonly start: number;
  readonly end: number;
}

export const FULL_VIEW: View = { start: 0, end: 1 };
export const MIN_SPAN = 1e-13;

export const span = (v: View): number => v.end - v.start;
export const isFullView = (v: View): boolean => span(v) >= 1 - 1e-9;

/** Track position → fraction of the visible width (may lie outside [0, 1]). */
export const toScreen = (p: number, v: View): number => (p - v.start) / span(v);
/** Fraction of the visible width → track position. */
export const fromScreen = (x: number, v: View): number => v.start + x * span(v);

/** A valid view with the given start and span (span clamped, window kept inside the track). */
export function makeView(start: number, width: number): View {
  const s = Math.min(1, Math.max(MIN_SPAN, width));
  const a = Math.min(1 - s, Math.max(0, start));
  return { start: a, end: s >= 1 ? 1 : a + s };
}

/** Zoom by `factor` (> 1 zooms in) keeping track position `anchor` fixed on screen. */
export function zoomView(v: View, anchor: number, factor: number): View {
  const f = toScreen(anchor, v);
  const s = span(v) / factor;
  return makeView(anchor - f * s, s);
}

/** Pan by `dp` track units. */
export const panView = (v: View, dp: number): View => makeView(v.start + dp, span(v));

/** Place track position `p` at screen fraction `at` without changing the zoom. */
export const placeAt = (v: View, p: number, at = 0.5): View => makeView(p - at * span(v), span(v));

/** Magnification relative to the full track. */
export const zoomLevel = (v: View): number => 1 / span(v);

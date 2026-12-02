import { describe, expect, it } from 'vitest';
import {
  FULL_VIEW,
  MIN_SPAN,
  fromScreen,
  isFullView,
  makeView,
  panView,
  placeAt,
  span,
  toScreen,
  zoomLevel,
  zoomView,
} from './view';

describe('timeline view', () => {
  it('maps between track and screen coordinates', () => {
    const v = makeView(0.2, 0.4);
    expect(toScreen(0.4, v)).toBeCloseTo(0.5, 12);
    expect(fromScreen(0.25, v)).toBeCloseTo(0.3, 12);
    expect(toScreen(fromScreen(0.37, v), v)).toBeCloseTo(0.37, 12);
  });

  it('zooms around an anchor that stays fixed on screen', () => {
    const v = zoomView(FULL_VIEW, 0.3, 4);
    expect(span(v)).toBeCloseTo(0.25, 12);
    expect(toScreen(0.3, v)).toBeCloseTo(0.3, 12);
    expect(zoomLevel(v)).toBeCloseTo(4, 9);
  });

  it('never leaves the track and never zooms out beyond the full view', () => {
    const v = zoomView(makeView(0.9, 0.1), 0.99, 0.01);
    expect(v).toEqual(FULL_VIEW);
    expect(isFullView(v)).toBe(true);
    const p = panView(makeView(0.5, 0.2), 10);
    expect(p.end).toBe(1);
    expect(p.start).toBeCloseTo(0.8, 12);
    expect(panView(makeView(0.5, 0.2), -10).start).toBe(0);
  });

  it('clamps the deepest zoom to MIN_SPAN and stays precise near the present', () => {
    let v = FULL_VIEW;
    for (let i = 0; i < 60; i++) v = zoomView(v, 1, 10);
    // the span is a difference of numbers near 1, so it is exact only to ~1e-16 absolute
    expect(Math.abs(span(v) / MIN_SPAN - 1)).toBeLessThan(1e-3);
    expect(v.end).toBe(1);
    // one screen pixel (of 1000) is still resolvable: 1e-16 relative to the span
    const px = fromScreen(0.999, v);
    expect(px).toBeLessThan(1);
    expect(toScreen(px, v)).toBeCloseTo(0.999, 2);
  });

  it('places a position at a screen fraction', () => {
    const v = placeAt(makeView(0, 0.1), 0.5, 0.1);
    expect(toScreen(0.5, v)).toBeCloseTo(0.1, 12);
  });
});

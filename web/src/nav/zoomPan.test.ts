import { describe, expect, it } from 'vitest';
import { KILOPARSEC } from '@/core/units';
import { flightDuration, planZoomPan, FLIGHT_MAX_S, FLIGHT_MIN_S } from './zoomPan';

const KPC = KILOPARSEC;
const SUN_R = 6.957e8;

describe('planZoomPan', () => {
  it('starts and ends at the requested views', () => {
    const p = planZoomPan(1e10, 2e21, 2.4e22);
    expect(p.u(0)).toBe(0);
    expect(p.w(0)).toBeCloseTo(1e10, -2);
    expect(p.u(p.S) / 2.4e22).toBeCloseTo(1, 9);
    expect(p.w(p.S) / 2e21).toBeCloseTo(1, 9);
  });

  it('is monotonic in u and stays finite across 30 orders of magnitude', () => {
    for (const [w0, w1, u1] of [
      [1, 1e26, 1e26],
      [8e9, 1.5e21, 2.5e20],
      [1e-3, 1e-3, 5],
      [1e24, 10, 3e22],
    ] as const) {
      const p = planZoomPan(w0, w1, u1);
      expect(Number.isFinite(p.S)).toBe(true);
      let prev = -1;
      for (let i = 0; i <= 200; i++) {
        const s = (p.S * i) / 200;
        const u = p.u(s);
        const w = p.w(s);
        expect(Number.isFinite(u) && Number.isFinite(w) && w > 0).toBe(true);
        expect(u).toBeGreaterThanOrEqual(prev);
        prev = u;
      }
    }
  });

  it('zooms out above both ends when the views are far apart', () => {
    const p = planZoomPan(12 * SUN_R, 3 * 20 * KPC, 765 * KPC);
    let maxW = 0;
    for (let i = 0; i <= 100; i++) maxW = Math.max(maxW, p.w((p.S * i) / 100));
    expect(maxW).toBeGreaterThan(3 * 20 * KPC);
  });

  it('handles a pure zoom (same centre)', () => {
    const p = planZoomPan(10, 1000, 0);
    expect(p.S).toBeCloseTo(Math.log(100) / Math.SQRT2, 12);
    expect(p.w(p.S)).toBeCloseTo(1000, 6);
    expect(p.u(p.S / 2)).toBe(0);
  });

  it('rejects non-positive widths', () => {
    expect(() => planZoomPan(0, 1, 1)).toThrow();
  });
});

describe('flightDuration', () => {
  it('grows with path length and stays within limits', () => {
    expect(flightDuration(0)).toBe(FLIGHT_MIN_S);
    expect(flightDuration(1000)).toBe(FLIGHT_MAX_S);
    expect(flightDuration(20)).toBeGreaterThan(flightDuration(10));
  });

  it('keeps the Sun → galaxy → M31 chain under 10 s (criterion 4.A)', () => {
    const toGalaxy = planZoomPan(12 * SUN_R, 48 * KPC, 8.2 * KPC);
    const toM31 = planZoomPan(48 * KPC, 6 * 22 * KPC, 765 * KPC);
    const total = flightDuration(toGalaxy.S) + flightDuration(toM31.S);
    expect(total).toBeLessThan(10);
  });
});

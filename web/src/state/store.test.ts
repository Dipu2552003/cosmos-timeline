import { describe, expect, it } from 'vitest';
import { CosmicTime } from '@/core/time';
import { JULIAN_YEAR } from '@/core/units';
import { EARLIEST_SECONDS, createAppStore } from './store';

const PRESENT = Date.UTC(2026, 10, 28, 12);

describe('cosmic clock', () => {
  it('starts at the injected present and spans 1e-36 s … now', () => {
    const s = createAppStore({ presentUnixMs: PRESENT });
    const { time, timeMin, timeMax } = s.getState();
    expect(time).toBe(timeMax);
    expect(timeMax.toUnixMs()).toBeCloseTo(PRESENT, 3);
    expect(timeMin.sinceBigBangS).toBe(EARLIEST_SECONDS);
  });

  it('runs a real-time clock near the present (1 s/s for 10 s)', () => {
    const s = createAppStore({ presentUnixMs: PRESENT });
    const start = CosmicTime.fromUnixMs(PRESENT - 3600e3, s.getState().cosmology.ageSeconds);
    s.getState().setTime(start);
    s.getState().setRate(1);
    s.getState().setPlaying(true);
    for (let i = 0; i < 600; i++) s.getState().tick(1 / 60);
    expect(s.getState().time.diff(start)).toBeCloseTo(10, 9);
  });

  it('advances and reverses deterministically at cosmic rates', () => {
    const s = createAppStore({ presentUnixMs: PRESENT });
    s.getState().setTimeYears(1e9);
    const t0 = s.getState().time;
    s.getState().setRate(1e8 * JULIAN_YEAR);
    s.getState().setPlaying(true);
    s.getState().tick(2);
    expect(s.getState().time.years).toBeCloseTo(1.2e9, 0);
    s.getState().reverse();
    s.getState().tick(2);
    expect(s.getState().time.diff(t0)).toBeCloseTo(0, 0);
  });

  it('clamps to the timeline and stops at the ends', () => {
    const s = createAppStore({ presentUnixMs: PRESENT });
    const age = s.getState().cosmology.ageSeconds;
    s.getState().setTime(CosmicTime.fromUnixMs(PRESENT - 5000, age));
    s.getState().setRate(10);
    s.getState().setPlaying(true);
    s.getState().tick(1);
    expect(s.getState().time).toBe(s.getState().timeMax);
    expect(s.getState().playing).toBe(false);
    s.getState().setTimeYears(-5);
    expect(s.getState().time).toBe(s.getState().timeMin);
  });

  it('ignores non-finite input instead of breaking the loop', () => {
    const s = createAppStore({ presentUnixMs: PRESENT });
    const before = s.getState().time;
    s.getState().setTimeYears(NaN);
    s.getState().setRate(Infinity);
    expect(s.getState().time).toBe(before);
    expect(Number.isFinite(s.getState().rate)).toBe(true);
  });

  it('does nothing while paused, and numbers preset requests', () => {
    const s = createAppStore({ presentUnixMs: PRESENT });
    const before = s.getState().time;
    s.getState().tick(10);
    expect(s.getState().time).toBe(before);
    s.getState().requestPreset('a');
    const first = s.getState().presetRequest;
    s.getState().requestPreset('a');
    expect(s.getState().presetRequest?.seq).toBe((first?.seq ?? 0) + 1);
  });
});

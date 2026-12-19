import { describe, expect, it } from 'vitest';
import { QualityGovernor, type QualityTier } from './quality';

/** Feed `seconds` of frames at `ms` each; returns the tier changes. */
function run(g: QualityGovernor, ms: number, seconds: number): Array<[number, QualityTier]> {
  const changes: Array<[number, QualityTier]> = [];
  let t = 0;
  while (t < seconds) {
    const c = g.sample(ms);
    t += ms / 1000;
    if (c) changes.push([t, c]);
  }
  return changes;
}

describe('quality governor (criterion 3.E)', () => {
  // Most tests use warmupS: 0 so the series starts counting immediately.
  const now = { warmupS: 0 };

  it('steps down within ~2–3 s of sustained slow frames', () => {
    const g = new QualityGovernor('high', now);
    const changes = run(g, 33, 3.2);
    expect(changes).toHaveLength(1);
    expect(changes[0]![1]).toBe('medium');
    expect(changes[0]![0]).toBeLessThan(3.2);
  });

  it('keeps stepping down if still slow, after the cooldown', () => {
    const g = new QualityGovernor('high', now);
    const changes = run(g, 40, 10);
    expect(changes.map((c) => c[1])).toEqual(['medium', 'low']);
    expect(changes[1]![0] - changes[0]![0]).toBeGreaterThanOrEqual(4); // cooldown respected
  });

  it('never goes below low or above high', () => {
    const slow = new QualityGovernor('low', now);
    expect(run(slow, 50, 10)).toEqual([]);
    const fast = new QualityGovernor('high', now);
    expect(run(fast, 8, 20)).toEqual([]);
  });

  it('steps back up after sustained fast frames (hysteresis: slower than going down)', () => {
    const g = new QualityGovernor('low', now);
    const changes = run(g, 8, 8);
    expect(changes.map((c) => c[1])).toEqual(['medium']);
    expect(changes[0]![0]).toBeGreaterThan(5.5);
  });

  it('steps up when vsync-locked (60 Hz / 75 Hz frames can never beat 12 ms)', () => {
    for (const ms of [1000 / 60, 1000 / 75]) {
      const g = new QualityGovernor('low', now);
      expect(run(g, ms, 20).map((c) => c[1])).toEqual(['medium', 'high']);
    }
  });

  it('does not step up when frames are slower than the display has shown it can go', () => {
    const g = new QualityGovernor('medium', now);
    run(g, 1000 / 75, 1); // the display has shown 13.3 ms
    g.tier = 'medium';
    expect(run(g, 17, 60)).toEqual([]); // 17 ms: GPU-bound, not vsync-locked
  });

  it('backs off exponentially instead of flapping between tiers', () => {
    // high can't hold vsync (25 ms), medium can (13.3 ms)
    const g = new QualityGovernor('high', now);
    const changes: Array<[number, QualityTier]> = [];
    let t = 0;
    while (t < 120) {
      const ms = g.tier === 'high' ? 25 : 1000 / 75;
      const c = g.sample(ms);
      t += ms / 1000;
      if (c) changes.push([t, c]);
    }
    const ups = changes.filter((c) => c[1] === 'high').map((c) => c[0]);
    // each retry of 'high' waits at least twice as long as the one before
    expect(ups.length).toBeGreaterThan(0);
    expect(ups.length).toBeLessThanOrEqual(3);
    expect(changes.length).toBeLessThanOrEqual(7);
  });

  it('ignores the warm-up period (shader compiles) and the seconds after warmUp()', () => {
    const g = new QualityGovernor('high');
    expect(run(g, 80, 2.9)).toEqual([]); // 2.9 s of 80 ms frames during warm-up
    expect(run(g, 1000 / 75, 5)).toEqual([]);
    g.warmUp();
    expect(run(g, 80, 2.9)).toEqual([]);
    expect(run(g, 40, 3).map((c) => c[1])).toEqual(['medium']); // real slowness still counts
  });

  it('ignores isolated spikes and tab-switch gaps', () => {
    const g = new QualityGovernor('high', now);
    let changed = false;
    for (let i = 0; i < 600; i++) if (g.sample(i % 60 === 0 ? 120 : 14)) changed = true;
    expect(g.sample(5000)).toBeNull();
    expect(changed).toBe(false);
  });
});

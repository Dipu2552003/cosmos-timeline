import { describe, expect, it } from 'vitest';
import { referenceCosmology as cosmo } from '@/core/cosmology';
import { J2000_UNIX_MS } from '@/core/time';
import { GYR, JULIAN_YEAR, MYR } from '@/core/units';
import { createTrack, defaultSegments } from './track';
import { FULL_VIEW, makeView, toScreen, zoomView } from './view';
import { buildViewTicks, tickLabel } from './viewTicks';

const AGE = cosmo.ageSeconds;
const PRESENT = AGE + (Date.UTC(2026, 11, 2) - J2000_UNIX_MS) / 1000;
const track = createTrack(defaultSegments(PRESENT));
const ctx = { presentS: PRESENT, ageS: AGE };
const yr = (y: number) => y * JULIAN_YEAR;

const labels = (v: ReturnType<typeof makeView>) =>
  buildViewTicks(track, v, ctx).filter((t) => t.label);

function expectWellFormed(v: ReturnType<typeof makeView>) {
  const ls = labels(v);
  expect(ls.length).toBeGreaterThanOrEqual(3);
  const xs = ls.map((t) => toScreen(t.position, v));
  for (const x of xs) {
    expect(x).toBeGreaterThanOrEqual(-0.001);
    expect(x).toBeLessThanOrEqual(1.001);
  }
  for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(0.075);
  return ls.map((t) => t.label);
}

describe('tick labels', () => {
  it('format compactly across scales', () => {
    expect(tickLabel(1e-12)).toBe('10⁻¹² s');
    expect(tickLabel(2e-12)).toBe('2×10⁻¹² s');
    expect(tickLabel(yr(1.25 * GYR))).toBe('1.25 Gyr');
    expect(tickLabel(yr(380e3))).toBe('380 kyr');
    expect(tickLabel(3600)).toBe('1 h');
  });
});

describe('adaptive view ticks', () => {
  it('uses the curated ruler at full view', () => {
    expect(labels(FULL_VIEW).map((t) => t.label)).toContain('380 kyr');
  });

  it('zoomed into 1–2 Gyr: nice linear steps', () => {
    const v = makeView(
      track.toPosition(yr(GYR)),
      track.toPosition(yr(2 * GYR)) - track.toPosition(yr(GYR)),
    );
    const ls = expectWellFormed(v);
    expect(ls).toEqual(expect.arrayContaining(['1.2 Gyr', '1.4 Gyr']));
  });

  it('zoomed into the first second: decades of seconds', () => {
    const v = makeView(0.02, 0.04);
    const ls = expectWellFormed(v);
    expect(ls.every((l) => /s$/.test(l!))).toBe(true);
  });

  it('zoomed into the dark ages (log, < 2 decades): fill-in mantissas', () => {
    const a = track.toPosition(yr(10 * MYR));
    const b = track.toPosition(yr(40 * MYR));
    expectWellFormed(makeView(a, b - a));
  });

  it('near the present: calendar years → months → days → hours as you zoom in', () => {
    let v = FULL_VIEW;
    const byZoom = new Map<number, string[]>();
    for (let i = 1; i <= 13; i++) {
      v = zoomView(v, 1, 10);
      if (i >= 9) byZoom.set(i, expectWellFormed(v) as string[]);
    }
    expect(byZoom.get(9)!.some((l) => /^\d{4}$/.test(l))).toBe(true); // ~21 yr window: years
    expect(byZoom.get(10)!.some((l) => /^[A-Z][a-z]{2} \d{4}$/.test(l))).toBe(true); // ~2 yr: months
    expect(byZoom.get(11)!.some((l) => /^\d{1,2} [A-Z][a-z]{2}$/.test(l))).toBe(true); // ~78 d: days
    expect(byZoom.get(13)!.some((l) => /^\d{2}:00$/.test(l))).toBe(true); // < 1 d: hours
  });

  it('marks segment boundaries inside the view', () => {
    const v = makeView(0.15, 0.1);
    const majors = buildViewTicks(track, v, ctx).filter((t) => t.major);
    expect(majors.map((t) => t.position)).toEqual([0.2]);
  });
});

describe('labels at intermediate zoom stay distinct', () => {
  it('never repeats a label in any view from ×10 to ×10¹³ near the present or mid-history', () => {
    for (const anchor of [1, 0.8, 0.45]) {
      let v = FULL_VIEW;
      for (let i = 1; i <= 13; i++) {
        v = zoomView(v, anchor, 10);
        const ls = labels(v).map((t) => t.label);
        expect(new Set(ls).size, `anchor ${anchor}, zoom 1e${i}: ${ls.join(' | ')}`).toBe(
          ls.length,
        );
      }
    }
  });
});

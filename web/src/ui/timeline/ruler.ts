/**
 * Ruler ticks and playback-rate presets for the timeline.
 */

import { DAY, GYR, JULIAN_YEAR, KYR, MYR } from '@/core/units';
import type { Track } from './track';

export interface RulerTick {
  position: number;
  label?: string;
  /** Segment boundary (tall tick). */
  major?: boolean;
  /** Label hidden on narrower rulers (below 1280 px viewports). */
  secondary?: boolean;
}

const SUP: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};
const pow10 = (n: number) => `10${String(n).replace(/[-0-9]/g, (c) => SUP[c] ?? c)}`;
const yr = (y: number) => y * JULIAN_YEAR;

/** Labelled, minor and boundary ticks, sorted by position. */
export function buildRulerTicks(track: Track, presentS: number): RulerTick[] {
  // [seconds, label, secondary?]
  const labelled: Array<[number, string, boolean]> = [
    [1e-36, `${pow10(-36)} s`, false],
    [1, '1 s', false],
    [yr(1), '1 yr', true],
    [yr(380 * KYR), '380 kyr', false],
    [yr(10 * MYR), '10 Myr', true],
    [yr(100 * MYR), '100 Myr', true],
    [yr(GYR), '1 Gyr', false],
  ];
  for (let g = 3; g * GYR < presentS / JULIAN_YEAR; g += 2) {
    labelled.push([yr(g * GYR), g === 13 ? '13 Gyr' : String(g), g % 4 === 3]);
  }
  const ticks: RulerTick[] = labelled.map(([s, label, secondary]) => ({
    position: track.toPosition(s),
    label,
    ...(secondary ? { secondary } : {}),
  }));
  // minor ticks: every decade of seconds in the log segments, every 0.5 Gyr in the linear one
  const lastLog = track.segments.filter((s) => s.scale === 'log').at(-1);
  if (lastLog) {
    for (let e = Math.ceil(Math.log10(track.segments[0]!.startS)); 10 ** e < lastLog.endS; e++) {
      ticks.push({ position: track.toPosition(10 ** e) });
    }
  }
  for (let g = 1.5; yr(g * GYR) < presentS; g += 0.5)
    ticks.push({ position: track.toPosition(yr(g * GYR)) });
  for (const b of track.boundaries) ticks.push({ position: b, major: true });
  return ticks.sort((a, b) => a.position - b.position);
}

/** Playback rates in simulated seconds per real second. */
export const RATE_PRESETS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: 'Real time' },
  { value: DAY, label: '1 day/s' },
  { value: JULIAN_YEAR, label: '1 yr/s' },
  { value: KYR * JULIAN_YEAR, label: '1 kyr/s' },
  { value: MYR * JULIAN_YEAR, label: '1 Myr/s' },
  { value: 10 * MYR * JULIAN_YEAR, label: '10 Myr/s' },
  { value: 100 * MYR * JULIAN_YEAR, label: '100 Myr/s' },
  { value: GYR * JULIAN_YEAR, label: '1 Gyr/s' },
];

/** Index of the preset closest (in log space) to |rate|. */
export function nearestRateIndex(rate: number): number {
  const r = Math.log(Math.max(Math.abs(rate), 1e-12));
  let best = 0;
  RATE_PRESETS.forEach((p, i) => {
    if (Math.abs(Math.log(p.value) - r) < Math.abs(Math.log(RATE_PRESETS[best]!.value) - r))
      best = i;
  });
  return best;
}

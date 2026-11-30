/**
 * Timeline track mapping: cosmic time (seconds since the Big Bang) ↔ track
 * position in [0, 1].
 *
 * 53 orders of magnitude don't fit a linear slider, so the track is piecewise:
 * logarithmic segments for the early universe and a linear segment for the last
 * ~12.8 Gyr. Segment boundaries are drawn on the track so the user is never misled
 * about proportions (PROJECT.md §5.2).
 */

import { GYR, JULIAN_YEAR, KYR } from '@/core/units';

export interface TrackSegment {
  id: string;
  label: string;
  /** Seconds since the Big Bang. */
  startS: number;
  endS: number;
  scale: 'log' | 'linear';
  /** Fraction of the track width. */
  width: number;
}

export interface Track {
  readonly segments: readonly TrackSegment[];
  /** Track position in [0, 1] (clamped) for a time in seconds since the Big Bang. */
  toPosition(seconds: number): number;
  /** Time in seconds since the Big Bang for a track position (clamped to [0, 1]). */
  toSeconds(position: number): number;
  /** Start position of each segment (same order as `segments`), plus 1 at the end. */
  readonly boundaries: readonly number[];
}

export const EARLIEST_S = 1e-36;

/** Default segment layout. `presentS` is "now" in seconds since the Big Bang. */
export function defaultSegments(presentS: number): TrackSegment[] {
  return [
    {
      id: 'first-second',
      label: 'The first second',
      startS: EARLIEST_S,
      endS: 1,
      scale: 'log',
      width: 0.08,
    },
    {
      id: 'primordial',
      label: 'Primordial plasma',
      startS: 1,
      endS: 380 * KYR * JULIAN_YEAR,
      scale: 'log',
      width: 0.12,
    },
    {
      id: 'dawn',
      label: 'Dark ages → cosmic dawn',
      startS: 380 * KYR * JULIAN_YEAR,
      endS: GYR * JULIAN_YEAR,
      scale: 'log',
      width: 0.2,
    },
    {
      id: 'galaxies',
      label: 'Galaxies → today',
      startS: GYR * JULIAN_YEAR,
      endS: presentS,
      scale: 'linear',
      width: 0.6,
    },
  ];
}

export function createTrack(segments: readonly TrackSegment[]): Track {
  const total = segments.reduce((s, x) => s + x.width, 0);
  if (Math.abs(total - 1) > 1e-9) throw new Error(`segment widths must sum to 1, got ${total}`);
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]!;
    if (!(s.endS > s.startS) || (s.scale === 'log' && s.startS <= 0)) {
      throw new Error(`invalid segment "${s.id}"`);
    }
    if (i > 0 && segments[i - 1]!.endS !== s.startS) throw new Error(`gap before "${s.id}"`);
  }
  const boundaries: number[] = [0];
  for (const s of segments) boundaries.push(boundaries[boundaries.length - 1]! + s.width);
  boundaries[boundaries.length - 1] = 1;

  const first = segments[0]!;
  const last = segments[segments.length - 1]!;

  const toPosition = (t: number): number => {
    if (!(t > first.startS)) return 0;
    if (t >= last.endS) return 1;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i]!;
      if (t <= s.endS) {
        const f =
          s.scale === 'log'
            ? Math.log(t / s.startS) / Math.log(s.endS / s.startS)
            : (t - s.startS) / (s.endS - s.startS);
        return boundaries[i]! + f * s.width;
      }
    }
    return 1;
  };

  const toSeconds = (p: number): number => {
    if (!(p > 0)) return first.startS;
    if (p >= 1) return last.endS;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i]!;
      if (p <= boundaries[i + 1]!) {
        const f = (p - boundaries[i]!) / s.width;
        return s.scale === 'log'
          ? s.startS * Math.pow(s.endS / s.startS, f)
          : s.startS + f * (s.endS - s.startS);
      }
    }
    return last.endS;
  };

  return { segments, toPosition, toSeconds, boundaries };
}

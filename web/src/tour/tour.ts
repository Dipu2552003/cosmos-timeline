/**
 * Guided journey (M2 step 2.2): "From the first light to you". Time and camera
 * are scripted together; the engine asks `tourAt` every frame. Pure, so the
 * whole script is unit-testable.
 */

import { createTrack, defaultSegments } from '@/ui/timeline/track';
import { yearsToSeconds } from '@/core/units';

export interface TourChapter {
  title: string;
  /** Length in seconds of real time. */
  seconds: number;
  /** Cosmic time at the end of the chapter, years; null = the present. */
  until: number | null;
  /** Camera move when the chapter starts. */
  camera?: { preset: string } | { flyTo: string };
}

export const TOUR_START_YEARS = 1e-30;

export const TOUR: readonly TourChapter[] = [
  { title: 'The first second', seconds: 8, until: 3e-8, camera: { preset: 'galaxy' } },
  { title: 'A universe of glowing fog', seconds: 12, until: 3.72e5 },
  { title: 'The first light is set free', seconds: 8, until: 2e6 },
  { title: 'Darkness, and seeds', seconds: 10, until: 1e8 },
  { title: 'The first stars', seconds: 14, until: 9.5e8 },
  { title: 'Our galaxy grows', seconds: 14, until: 9.25e9 },
  { title: 'The Sun is born', seconds: 12, until: 9.4e9, camera: { flyTo: 'sun' } },
  { title: 'You are here', seconds: 12, until: null, camera: { preset: 'galaxy' } },
];

export const TOUR_SECONDS = TOUR.reduce((s, c) => s + c.seconds, 0);

export interface TourMoment {
  chapter: number;
  /** Seconds since the Big Bang. */
  timeS: number;
  done: boolean;
}

export function tourAt(elapsed: number, presentS: number): TourMoment {
  const track = createTrack(defaultSegments(presentS));
  // the track starts at 1e-36 s; positions are interpolated so motion looks even
  let from = track.toPosition(yearsToSeconds(TOUR_START_YEARS));
  let start = 0;
  for (let i = 0; i < TOUR.length; i++) {
    const c = TOUR[i]!;
    const endS = c.until === null ? presentS : yearsToSeconds(c.until);
    const to = track.toPosition(endS);
    if (elapsed < start + c.seconds) {
      const f = Math.max(0, elapsed - start) / c.seconds;
      return { chapter: i, timeS: track.toSeconds(from + (to - from) * f), done: false };
    }
    start += c.seconds;
    from = to;
  }
  return { chapter: TOUR.length - 1, timeS: presentS, done: true };
}

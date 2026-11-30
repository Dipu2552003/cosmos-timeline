/**
 * Shared content for the Phase 2.1 style boards. Physical values are computed
 * from the reference cosmology; the catalogue object is clearly marked as sample
 * data (real catalogue data arrives in Phase 8).
 */

import { Cosmology } from '@/core/cosmology';
import { GYR, JULIAN_YEAR, MYR } from '@/core/units';
import { buildEpochs, type Epoch } from '@/content/epochs';
import { createTrack, defaultSegments, type Track } from '@/ui/timeline/track';

export interface RulerTick {
  position: number;
  label?: string;
  major?: boolean;
}

export interface PlacedEpoch extends Epoch {
  position: number;
  endPosition?: number;
}

export interface BoardData {
  track: Track;
  epochs: PlacedEpoch[];
  ticks: RulerTick[];
  playhead: { seconds: number; position: number };
  now: {
    gyr: number;
    z: number;
    temperatureK: number;
    a: number;
    hubble: number;
    scale: string;
  };
  era: { kicker: string; title: string; deck: string };
  object: SampleObject;
}

export interface SampleObject {
  name: string;
  aliases: string[];
  type: string;
  provenance: 'observed';
  facts: Array<[string, string]>;
  context: string;
  sources: string[];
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
export const sup = (n: number | string) => String(n).replace(/[-0-9]/g, (c) => SUP[c] ?? c);

export function buildBoardData(cosmo: Cosmology, presentS: number): BoardData {
  const track = createTrack(defaultSegments(presentS));
  const yr = (y: number) => y * JULIAN_YEAR;

  const epochs: PlacedEpoch[] = buildEpochs(cosmo, presentS).map((e) => ({
    ...e,
    position: track.toPosition(e.startS),
    ...(e.endS !== undefined ? { endPosition: track.toPosition(e.endS) } : {}),
  }));

  const labelled: Array<[number, string]> = [
    [1e-36, `10${sup(-36)} s`],
    [1e-12, `10${sup(-12)} s`],
    [1, '1 s'],
    [yr(1), '1 yr'],
    [yr(380e3), '380 kyr'],
    [yr(10 * MYR), '10 Myr'],
    [yr(100 * MYR), '100 Myr'],
    [yr(GYR), '1 Gyr'],
    [yr(3 * GYR), '3'],
    [yr(5 * GYR), '5'],
    [yr(7 * GYR), '7'],
    [yr(9 * GYR), '9'],
    [yr(11 * GYR), '11'],
    [yr(13 * GYR), '13 Gyr'],
  ];
  const ticks: RulerTick[] = labelled.map(([s, label]) => ({
    position: track.toPosition(s),
    label,
  }));
  // unlabelled minor ticks: every decade in the log segments, every 0.5 Gyr in the linear one
  for (let e = -36; e <= 16; e++) ticks.push({ position: track.toPosition(10 ** e) });
  for (let g = 1.5; g < presentS / yr(GYR); g += 0.5)
    ticks.push({ position: track.toPosition(yr(g * GYR)) });
  for (const b of track.boundaries) ticks.push({ position: b, major: true });

  const a = Cosmology.aFromZ(2);
  const seconds = cosmo.timeAtScaleFactorSeconds(a);
  return {
    track,
    epochs,
    ticks,
    playhead: { seconds, position: track.toPosition(seconds) },
    now: {
      gyr: seconds / yr(GYR),
      z: 2,
      temperatureK: cosmo.temperature(a),
      a,
      hubble: cosmo.hubbleKmSMpc(a),
      scale: '2.4 Gpc',
    },
    era: {
      kicker: 'Epoch',
      title: 'Cosmic noon',
      deck: 'The universe is forming stars faster than at any time before or since.',
    },
    object: {
      name: 'Andromeda Galaxy',
      aliases: ['M31', 'NGC 224', 'UGC 454'],
      type: 'Spiral galaxy · SA(s)b',
      provenance: 'observed',
      facts: [
        ['Distance', '≈ 765 kpc · 2.5 Mly'],
        ['Apparent magnitude', '3.4'],
        ['Stellar mass', `≈ 1 × 10${sup(11)} M☉`],
        ['Light-travel time', '≈ 2.5 Myr'],
      ],
      context:
        'The nearest large spiral galaxy, visible to the naked eye. It is approaching the Milky Way.',
      sources: ['NED', 'SIMBAD'],
    },
  };
}

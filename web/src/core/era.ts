/**
 * EraModel (Phase 5.1): one pure function from cosmic time to the weights that
 * drive every era visual. Layers read these; nothing is a prerecorded animation.
 *
 * Physics inputs come from the reference cosmology and the Madau & Dickinson
 * (2014) star-formation fit. The ramps (when the fog clears, how many knots are
 * lit) are schematic and documented in docs/SCIENCE_NOTES.md.
 */

import type { Cosmology } from './cosmology';
import { secondsToYears, yearsToSeconds } from './units';

export interface EraState {
  years: number;
  scaleFactor: number;
  redshift: number;
  temperatureK: number;
  /** Linear growth factor D(a), D(1) = 1. */
  growth: number;
  /** 1 before ~1 s: the abstract (artistic) early universe. */
  primordial: number;
  /** Opacity of the plasma fog: 1 before recombination, 0 after. */
  fog: number;
  /** Fading glow just after the fog clears. */
  afterglow: number;
  /** Fraction of the densest knots that shine. */
  litFraction: number;
  /** Reionization progress, 0 → 1 (z 15 → 6). */
  reionized: number;
  /** Cosmic star-formation rate relative to its peak. */
  starFormation: number;
  /** Fraction of today's stellar mass already formed. */
  assembled: number;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Madau & Dickinson 2014, eq. 15 (M☉ yr⁻¹ Mpc⁻³). */
export function starFormationRate(z: number): number {
  return (0.015 * Math.pow(1 + z, 2.7)) / (1 + Math.pow((1 + z) / 2.9, 5.6));
}

/** Time of the first stars, years (schematic; observationally uncertain). */
export const FIRST_STARS_YEARS = 1e8;

/** (years, lit fraction): schematic ramp, interpolated in log time. */
const LIT: ReadonlyArray<readonly [number, number]> = [
  [FIRST_STARS_YEARS, 0],
  [2.5e8, 0.004],
  [1e9, 0.04],
  [3.3e9, 0.16],
  [9e9, 0.3],
  [1.4e10, 0.34],
];

function litFraction(years: number): number {
  if (years <= LIT[0]![0]) return 0;
  for (let i = 1; i < LIT.length; i++) {
    const [t1, v1] = LIT[i]!;
    if (years <= t1) {
      const [t0, v0] = LIT[i - 1]!;
      return v0 + ((v1 - v0) * Math.log(years / t0)) / Math.log(t1 / t0);
    }
  }
  return LIT[LIT.length - 1]![1];
}

const HISTORY_STEPS = 512;
const histories = new WeakMap<Cosmology, Float64Array>();

/** Cumulative star formation on a linear time grid from 0 to the present. */
function assemblyHistory(cosmo: Cosmology): Float64Array {
  let h = histories.get(cosmo);
  if (h) return h;
  h = new Float64Array(HISTORY_STEPS + 1);
  const dt = cosmo.ageYears / HISTORY_STEPS;
  for (let i = 1; i <= HISTORY_STEPS; i++) {
    const a = cosmo.scaleFactorAtSeconds(yearsToSeconds((i - 0.5) * dt));
    h[i] = h[i - 1]! + starFormationRate(1 / a - 1) * dt;
  }
  const total = h[HISTORY_STEPS]!;
  for (let i = 0; i <= HISTORY_STEPS; i++) h[i] = h[i]! / total;
  histories.set(cosmo, h);
  return h;
}

export function eraState(cosmo: Cosmology, sinceBigBangS: number): EraState {
  const a = cosmo.scaleFactorAtSeconds(sinceBigBangS);
  const z = 1 / a - 1;
  const years = secondsToYears(sinceBigBangS);
  const fog = smoothstep(900, 1300, z);
  const h = assemblyHistory(cosmo);
  const x = Math.min(1, Math.max(0, years / cosmo.ageYears)) * HISTORY_STEPS;
  const i = Math.min(HISTORY_STEPS - 1, Math.floor(x));
  // Madau & Dickinson peaks at z ≈ 1.86
  const peak = starFormationRate(1.86);
  return {
    years,
    scaleFactor: a,
    redshift: z,
    temperatureK: cosmo.temperature(a),
    growth: cosmo.growthFactor(a),
    primordial: 1 - smoothstep(-0.5, 0.5, Math.log10(sinceBigBangS)),
    fog,
    afterglow:
      (1 - fog) * smoothstep(Math.log10(120), Math.log10(1100), Math.log10(Math.max(z, 1))),
    litFraction: litFraction(years),
    reionized: 1 - smoothstep(6, 15, z),
    starFormation: years < FIRST_STARS_YEARS ? 0 : starFormationRate(z) / peak,
    assembled: h[i]! + (h[i + 1]! - h[i]!) * (x - i),
  };
}

export interface EraCaptionText {
  id: string;
  title: string;
  text: string;
  provenance: 'artistic' | 'modeled' | 'observed';
}

/** What the viewer is seeing, in plain words, and what it rests on. */
export function eraCaption(e: EraState): EraCaptionText {
  const is = (
    id: string,
    provenance: EraCaptionText['provenance'],
    title: string,
    text: string,
  ): EraCaptionText => ({ id, provenance, title, text });
  if (e.primordial > 0.5)
    return is(
      'first-second',
      'artistic',
      'The first second',
      'An artist’s impression. Nothing here can be seen or has been simulated.',
    );
  if (e.fog > 0.9)
    return is(
      'plasma',
      'artistic',
      'A glowing fog',
      'Light cannot travel far. The colour follows the model temperature; the brightness is artistic.',
    );
  if (e.fog > 0.02 || e.afterglow > 0.5)
    return is(
      'release',
      'modeled',
      'The fog clears',
      'Atoms form and light is set free, evenly in every direction, at about 3000 K.',
    );
  if (e.years < FIRST_STARS_YEARS)
    return is(
      'dark-ages',
      'modeled',
      'Dark ages',
      'No stars yet. Faint matter density, with contrast exaggerated so you can see it.',
    );
  if (e.years < 1e9)
    return is(
      'first-stars',
      'modeled',
      'First stars',
      'The densest knots light up and clear bubbles around them. Schematic; timing is uncertain.',
    );
  if (e.years < 9.22e9)
    return is(
      'galaxies',
      'modeled',
      'Galaxies assemble',
      'Galaxies fill with stars and the cosmic web sharpens (pull back to see it). A model, not a map of ours.',
    );
  return is(
    'recent',
    'modeled',
    'The Sun’s era',
    'Positions of nearby objects are a small rounded sample; the stars around them are procedural.',
  );
}

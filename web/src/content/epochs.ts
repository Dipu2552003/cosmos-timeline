/**
 * Epoch markers for the timeline (PROJECT.md §15.3).
 *
 * Model-defined epochs (equality, recombination, redshift-defined milestones) are
 * computed from the active cosmology. Observationally uncertain milestones are
 * ranges flagged `uncertain`. Times are seconds since the Big Bang.
 */

import { Cosmology } from '@/core/cosmology';
import { GYR, JULIAN_YEAR, MYR } from '@/core/units';
import type { Provenance } from '@/layers/Layer';

export interface Epoch {
  id: string;
  label: string;
  /** Short label for dense displays. */
  short: string;
  startS: number;
  /** End of the epoch for ranges; omitted for instants. */
  endS?: number;
  uncertain?: boolean;
  /** Key milestone: always labelled on the timeline (others are ticks with a tooltip). */
  key?: boolean;
  provenance: Provenance;
  basis: string;
}

const yr = (y: number) => y * JULIAN_YEAR;

export function buildEpochs(cosmo: Cosmology, presentS: number): Epoch[] {
  const atZ = (z: number) => cosmo.timeAtScaleFactorSeconds(Cosmology.aFromZ(z));
  const recombination = atZ(1090);
  return [
    {
      id: 'inflation',
      label: 'Inflation',
      short: 'Inflation',
      startS: 1e-36,
      endS: 1e-32,
      provenance: 'artistic',
      basis: 'Inflationary models (not simulated)',
    },
    {
      id: 'electroweak',
      key: true,
      label: 'Electroweak transition',
      short: 'Electroweak',
      startS: 1e-12,
      provenance: 'modeled',
      basis: 'Standard Model of particle physics',
    },
    {
      id: 'quark-hadron',
      label: 'Quark–hadron transition',
      short: 'Hadrons',
      startS: 1e-5,
      provenance: 'modeled',
      basis: 'QCD',
    },
    {
      id: 'neutrino-decoupling',
      label: 'Neutrino decoupling',
      short: 'Neutrinos',
      startS: 1,
      provenance: 'modeled',
      basis: 'Standard cosmology',
    },
    {
      id: 'nucleosynthesis',
      label: 'Big Bang nucleosynthesis',
      short: 'Nuclei',
      startS: 180,
      endS: 1200,
      provenance: 'modeled',
      basis: 'Standard cosmology',
    },
    {
      id: 'equality',
      label: 'Matter–radiation equality',
      short: 'Equality',
      startS: cosmo.timeAtScaleFactorSeconds(cosmo.aEq),
      provenance: 'modeled',
      basis: 'Reference cosmology (Planck 2018)',
    },
    {
      id: 'recombination',
      key: true,
      label: 'Recombination · CMB released',
      short: 'CMB',
      startS: recombination,
      provenance: 'observed',
      basis: 'Planck CMB observations + reference cosmology',
    },
    {
      id: 'dark-ages',
      label: 'Dark ages',
      short: 'Dark ages',
      startS: recombination,
      endS: yr(100 * MYR),
      provenance: 'modeled',
      basis: 'Models',
    },
    {
      id: 'first-stars',
      key: true,
      label: 'First stars',
      short: 'First stars',
      startS: yr(100 * MYR),
      endS: yr(250 * MYR),
      uncertain: true,
      provenance: 'modeled',
      basis: 'Models; JWST constraints evolving',
    },
    {
      id: 'reionization',
      key: true,
      label: 'Reionization',
      short: 'Reionization',
      startS: atZ(15),
      endS: atZ(6),
      uncertain: true,
      provenance: 'observed',
      basis: 'CMB, quasar spectra, JWST',
    },
    {
      id: 'cosmic-noon',
      key: true,
      label: 'Cosmic noon',
      short: 'Cosmic noon',
      startS: atZ(2),
      provenance: 'observed',
      basis: 'Peak of cosmic star formation · Madau & Dickinson 2014',
    },
    {
      id: 'solar-system',
      key: true,
      label: 'Solar System forms',
      short: 'Sun',
      startS: presentS - yr(4.568 * GYR),
      provenance: 'observed',
      basis: 'Meteorite (CAI) dating',
    },
    {
      id: 'today',
      key: true,
      label: 'Present day',
      short: 'Today',
      startS: presentS,
      provenance: 'observed',
      basis: 'Catalogues and surveys of the present-day universe',
    },
  ];
}

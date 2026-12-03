/**
 * Object information schema (shared by search and the info panel) and a small
 * SAMPLE set of well-known objects for Phase 2.
 *
 * The sample values are rounded textbook figures, marked `sample: true` and
 * shown as "Sample data" in the UI. Real catalogue data (with per-field sources)
 * replaces them in Phase 8. Do not present these as catalogue values.
 */

import type { Provenance } from '@/layers/Layer';

export type ObjectKind = 'galaxy' | 'star' | 'planet' | 'nebula' | 'cluster' | 'structure';

export interface ObjectFact {
  label: string;
  value: string;
  /** Optional per-field source; falls back to the object's sources. */
  source?: string;
  uncertain?: boolean;
}

export interface ObjectInfo {
  id: string;
  name: string;
  aliases: readonly string[];
  kind: ObjectKind;
  /** Human type, e.g. "Spiral galaxy · SA(s)b". */
  typeLabel: string;
  provenance: Provenance;
  /** True for placeholder content that is not from a catalogue. */
  sample: boolean;
  facts: readonly ObjectFact[];
  summary?: string;
  sources: readonly string[];
}

const SAMPLE_SOURCES = ['Rounded reference values — catalogue data arrives in Phase 8'];

const sample = (o: Omit<ObjectInfo, 'sample' | 'provenance' | 'sources'>): ObjectInfo => ({
  ...o,
  provenance: 'observed',
  sample: true,
  sources: SAMPLE_SOURCES,
});

export const SAMPLE_OBJECTS: readonly ObjectInfo[] = [
  sample({
    id: 'milky-way',
    name: 'Milky Way',
    aliases: ['our galaxy', 'the galaxy'],
    kind: 'galaxy',
    typeLabel: 'Barred spiral galaxy · SBbc',
    facts: [
      { label: 'Disk diameter', value: '≈ 30 kpc · 100 kly' },
      { label: 'Stars', value: '≈ 100–400 billion', uncertain: true },
      { label: 'Sun’s distance from centre', value: '≈ 8.2 kpc' },
    ],
    summary: 'Our home galaxy. The Sun orbits its centre about once every 230 million years.',
  }),
  sample({
    id: 'm31',
    name: 'Andromeda Galaxy',
    aliases: ['M31', 'NGC 224'],
    kind: 'galaxy',
    typeLabel: 'Spiral galaxy · SA(s)b',
    facts: [
      { label: 'Distance', value: '≈ 765 kpc · 2.5 Mly' },
      { label: 'Apparent magnitude', value: '3.4' },
    ],
    summary:
      'The nearest large spiral galaxy, visible to the naked eye. It is approaching the Milky Way.',
  }),
  sample({
    id: 'm33',
    name: 'Triangulum Galaxy',
    aliases: ['M33', 'NGC 598'],
    kind: 'galaxy',
    typeLabel: 'Spiral galaxy · SA(s)cd',
    facts: [
      { label: 'Distance', value: '≈ 0.86 Mpc · 2.8 Mly' },
      { label: 'Apparent magnitude', value: '5.7' },
    ],
    summary: 'The third-largest member of the Local Group.',
  }),
  sample({
    id: 'lmc',
    name: 'Large Magellanic Cloud',
    aliases: ['LMC'],
    kind: 'galaxy',
    typeLabel: 'Magellanic spiral (dwarf) galaxy',
    facts: [
      { label: 'Distance', value: '≈ 50 kpc · 160 kly' },
      { label: 'Apparent magnitude', value: '0.9' },
    ],
    summary: 'A satellite galaxy of the Milky Way, prominent in the southern sky.',
  }),
  sample({
    id: 'sun',
    name: 'Sun',
    aliases: ['Sol'],
    kind: 'star',
    typeLabel: 'Main-sequence star · G2V',
    facts: [
      { label: 'Age', value: '≈ 4.6 Gyr' },
      { label: 'Radius', value: '≈ 696,000 km' },
      { label: 'Surface temperature', value: '≈ 5,800 K' },
    ],
  }),
  sample({
    id: 'proxima',
    name: 'Proxima Centauri',
    aliases: ['Alpha Centauri C', 'Gliese 551'],
    kind: 'star',
    typeLabel: 'Red dwarf · M5.5V',
    facts: [
      { label: 'Distance', value: '≈ 4.24 ly · 1.30 pc' },
      { label: 'Known planets', value: 'At least 2', uncertain: true },
    ],
    summary: 'The nearest known star to the Sun.',
  }),
  sample({
    id: 'sirius',
    name: 'Sirius',
    aliases: ['Alpha Canis Majoris', 'Dog Star'],
    kind: 'star',
    typeLabel: 'Binary: main-sequence star A1V + white dwarf',
    facts: [
      { label: 'Distance', value: '≈ 8.6 ly · 2.64 pc' },
      { label: 'Apparent magnitude', value: '−1.46' },
    ],
    summary: 'The brightest star in the night sky.',
  }),
  sample({
    id: 'betelgeuse',
    name: 'Betelgeuse',
    aliases: ['Alpha Orionis'],
    kind: 'star',
    typeLabel: 'Red supergiant · M1–M2 Ia–ab',
    facts: [
      { label: 'Distance', value: '≈ 500–650 ly', uncertain: true },
      { label: 'Radius', value: '≈ 700–1,000 solar radii', uncertain: true },
    ],
    summary: 'A red supergiant in Orion, expected to end as a supernova.',
  }),
  sample({
    id: 'earth',
    name: 'Earth',
    aliases: ['Terra'],
    kind: 'planet',
    typeLabel: 'Terrestrial planet',
    facts: [
      { label: 'Mean radius', value: '6,371 km' },
      { label: 'Orbit', value: '1 AU · 365.25 days' },
    ],
  }),
  sample({
    id: 'jupiter',
    name: 'Jupiter',
    aliases: [],
    kind: 'planet',
    typeLabel: 'Gas giant',
    facts: [
      { label: 'Mean radius', value: '≈ 69,900 km' },
      { label: 'Orbit', value: '≈ 5.2 AU · 11.9 yr' },
    ],
  }),
  sample({
    id: 'm42',
    name: 'Orion Nebula',
    aliases: ['M42', 'NGC 1976'],
    kind: 'nebula',
    typeLabel: 'Emission nebula · star-forming region',
    facts: [{ label: 'Distance', value: '≈ 1,340 ly · 412 pc' }],
    summary: 'The nearest large region of massive star formation.',
  }),
  sample({
    id: 'm45',
    name: 'Pleiades',
    aliases: ['M45', 'Seven Sisters'],
    kind: 'cluster',
    typeLabel: 'Open star cluster',
    facts: [
      { label: 'Distance', value: '≈ 440 ly · 136 pc' },
      { label: 'Age', value: '≈ 100 Myr', uncertain: true },
    ],
  }),
  sample({
    id: 'virgo-cluster',
    name: 'Virgo Cluster',
    aliases: [],
    kind: 'structure',
    typeLabel: 'Galaxy cluster',
    facts: [
      { label: 'Distance', value: '≈ 16.5 Mpc · 54 Mly' },
      { label: 'Member galaxies', value: '≈ 1,300–2,000', uncertain: true },
    ],
  }),
  sample({
    id: 'laniakea',
    name: 'Laniakea Supercluster',
    aliases: ['Laniakea', 'Local Supercluster'],
    kind: 'structure',
    typeLabel: 'Supercluster',
    facts: [{ label: 'Extent', value: '≈ 160 Mpc · 520 Mly', uncertain: true }],
    summary:
      'The supercluster that contains the Milky Way, defined by galaxy flows (Tully et al. 2014).',
  }),
];

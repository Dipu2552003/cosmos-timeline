/**
 * The bodies of the Solar System shown in the scene: sizes, how they are listed
 * and a few rounded facts (textbook values).
 */

import { AU } from '@/core/units';
import type { BodyId, PlanetId } from './ephemeris';

export interface SolarBody {
  id: BodyId;
  name: string;
  /** Mean radius, metres. */
  radius: number;
  /** Planet it circles (moons only). */
  parent?: PlanetId;
  /** Orbit size: around the Sun for planets, around the parent for moons, metres. */
  orbit: number;
  /** Camera is carried along within this distance, metres. */
  influence: number;
  /** Colour of its dot and orbit line. */
  tint: number;
  typeLabel: string;
  facts: readonly [string, string][];
  summary: string;
}

const km = 1000;

export const SOLAR_BODIES: readonly SolarBody[] = [
  {
    id: 'mercury',
    name: 'Mercury',
    radius: 2439.7 * km,
    orbit: 0.387 * AU,
    influence: 4e8,
    tint: 0xb5aca2,
    typeLabel: 'Terrestrial planet',
    facts: [
      ['Mean radius', '2,440 km'],
      ['Orbit', '0.39 AU · 88 days'],
    ],
    summary: 'The smallest planet and the closest to the Sun.',
  },
  {
    id: 'venus',
    name: 'Venus',
    radius: 6051.8 * km,
    orbit: 0.723 * AU,
    influence: 1.2e9,
    tint: 0xe8d29a,
    typeLabel: 'Terrestrial planet',
    facts: [
      ['Mean radius', '6,052 km'],
      ['Orbit', '0.72 AU · 225 days'],
    ],
    summary: 'Wrapped in thick cloud; hotter at the surface than Mercury.',
  },
  {
    id: 'earth',
    name: 'Earth',
    radius: 6371 * km,
    orbit: AU,
    influence: 1.5e9,
    tint: 0x6ea8ff,
    typeLabel: 'Terrestrial planet',
    facts: [
      ['Mean radius', '6,371 km'],
      ['Orbit', '1 AU · 365.25 days'],
    ],
    summary: 'Home. The coastlines shown here are roughly drawn, not a map.',
  },
  {
    id: 'moon',
    name: 'Moon',
    radius: 1737.4 * km,
    parent: 'earth',
    orbit: 3.844e8,
    influence: 4e7,
    tint: 0xbbbbbb,
    typeLabel: "Earth's moon",
    facts: [
      ['Mean radius', '1,737 km'],
      ['Orbit', '384,400 km · 27.3 days'],
    ],
    summary: 'Always shows Earth the same face.',
  },
  {
    id: 'mars',
    name: 'Mars',
    radius: 3389.5 * km,
    orbit: 1.524 * AU,
    influence: 1e9,
    tint: 0xd9774f,
    typeLabel: 'Terrestrial planet',
    facts: [
      ['Mean radius', '3,390 km'],
      ['Orbit', '1.52 AU · 687 days'],
    ],
    summary: 'A cold desert with polar ice caps.',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    radius: 69911 * km,
    orbit: 5.203 * AU,
    influence: 2e10,
    tint: 0xd9b48c,
    typeLabel: 'Gas giant',
    facts: [
      ['Mean radius', '≈ 69,900 km'],
      ['Orbit', '≈ 5.2 AU · 11.9 yr'],
    ],
    summary: 'The largest planet, more massive than all the others together.',
  },
  {
    id: 'io',
    name: 'Io',
    radius: 1821.6 * km,
    parent: 'jupiter',
    orbit: 4.218e8,
    influence: 3e7,
    tint: 0xe6d36a,
    typeLabel: 'Moon of Jupiter',
    facts: [
      ['Mean radius', '1,822 km'],
      ['Orbit', '421,800 km · 1.8 days'],
    ],
    summary: 'The most volcanic world known.',
  },
  {
    id: 'europa',
    name: 'Europa',
    radius: 1560.8 * km,
    parent: 'jupiter',
    orbit: 6.711e8,
    influence: 3e7,
    tint: 0xd8cfbd,
    typeLabel: 'Moon of Jupiter',
    facts: [
      ['Mean radius', '1,561 km'],
      ['Orbit', '671,100 km · 3.6 days'],
    ],
    summary: 'An ice shell that very probably covers a water ocean.',
  },
  {
    id: 'ganymede',
    name: 'Ganymede',
    radius: 2634 * km,
    parent: 'jupiter',
    orbit: 1.0704e9,
    influence: 5e7,
    tint: 0xa9a298,
    typeLabel: 'Moon of Jupiter',
    facts: [
      ['Mean radius', '2,634 km'],
      ['Orbit', '1.07 million km · 7.2 days'],
    ],
    summary: 'The largest moon in the Solar System.',
  },
  {
    id: 'callisto',
    name: 'Callisto',
    radius: 2410 * km,
    parent: 'jupiter',
    orbit: 1.8827e9,
    influence: 5e7,
    tint: 0x8c8378,
    typeLabel: 'Moon of Jupiter',
    facts: [
      ['Mean radius', '2,410 km'],
      ['Orbit', '1.88 million km · 16.7 days'],
    ],
    summary: 'Heavily cratered and geologically quiet.',
  },
  {
    id: 'saturn',
    name: 'Saturn',
    radius: 58232 * km,
    orbit: 9.537 * AU,
    influence: 2e10,
    tint: 0xe3cc94,
    typeLabel: 'Gas giant',
    facts: [
      ['Mean radius', '≈ 58,200 km'],
      ['Orbit', '≈ 9.5 AU · 29.5 yr'],
    ],
    summary: 'Circled by broad rings of ice.',
  },
  {
    id: 'titan',
    name: 'Titan',
    radius: 2575 * km,
    parent: 'saturn',
    orbit: 1.2219e9,
    influence: 5e7,
    tint: 0xd9a04a,
    typeLabel: 'Moon of Saturn',
    facts: [
      ['Mean radius', '2,575 km'],
      ['Orbit', '1.22 million km · 15.9 days'],
    ],
    summary: 'Has a thick orange atmosphere and lakes of methane.',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    radius: 25362 * km,
    orbit: 19.19 * AU,
    influence: 8e9,
    tint: 0x9fdbe0,
    typeLabel: 'Ice giant',
    facts: [
      ['Mean radius', '25,360 km'],
      ['Orbit', '19.2 AU · 84 yr'],
    ],
    summary: 'Tipped almost onto its side.',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    radius: 24622 * km,
    orbit: 30.07 * AU,
    influence: 8e9,
    tint: 0x5b7fe8,
    typeLabel: 'Ice giant',
    facts: [
      ['Mean radius', '24,620 km'],
      ['Orbit', '30.1 AU · 165 yr'],
    ],
    summary: 'The farthest planet, found in 1846 by calculation.',
  },
];

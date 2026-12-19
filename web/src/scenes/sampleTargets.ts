/**
 * Navigation targets for Phase 4 (provenance: SAMPLE).
 *
 * A handful of real objects at rounded positions, so go-to has somewhere real to
 * go before the catalogues arrive (Phase 8 replaces all of this). Positions are
 * galactic longitude/latitude and distance from the Sun, rounded from SIMBAD /
 * NED values; radii are rounded literature values (diffuse objects: visual extent).
 *
 * Galaxy-frame convention (matches the procedural galaxy): disk in the x–z
 * plane, Sun at +x. From the Sun, the galactic centre (l = 0°) is −x, the
 * direction of rotation (l = 90°) is −z, so the north galactic pole is −y.
 */

import { Vec3d } from '@/core/math64';
import { KILOPARSEC, MEGAPARSEC, PARSEC } from '@/core/units';
import type { NavTarget } from '@/nav/types';
import { SUN_POSITION } from './galaxy/proceduralGalaxy';

export const SUN_RADIUS = 6.957e8;

const DEG = Math.PI / 180;

/** Galaxy-frame position (metres) of an object at galactic (l, b) and distance from the Sun. */
export function galactic(lDeg: number, bDeg: number, distance: number): Vec3d {
  const l = lDeg * DEG;
  const b = bDeg * DEG;
  const x = Math.cos(b) * Math.cos(l); // towards the galactic centre
  const y = Math.cos(b) * Math.sin(l); // direction of rotation
  const z = Math.sin(b); // north galactic pole
  return new Vec3d(
    SUN_POSITION[0] - x * distance,
    SUN_POSITION[1] - z * distance,
    SUN_POSITION[2] - y * distance,
  );
}

export interface StarSpec {
  kind: 'star';
  /** Effective temperature, K. */
  temperature: number;
  /** Absolute visual magnitude. */
  absMag: number;
}
export interface ClusterSpec {
  kind: 'cluster';
  count: number;
  seed: number;
  /** Young (blue) or mixed population. */
  young: boolean;
}
export interface GalaxySpec {
  kind: 'galaxy';
  count: number;
  seed: number;
  /** Size relative to the Milky Way generator. */
  scale: number;
  arms: number;
  bulgeFraction: number;
  /** Disk orientation in the parent frame: axis and angle. */
  tilt: readonly [number, number, number, number];
}

export interface SampleTarget extends NavTarget {
  /**
   * Parent frame. Positions are always given in galaxy axes (the Local Group
   * frame shares them; the scene rotates them for the universe frame).
   */
  parent: 'galaxy' | 'lg' | 'universe';
  position: Vec3d;
  influenceRadius: number;
  /** How to draw it (none: marker only). */
  body?: StarSpec | ClusterSpec | GalaxySpec;
}

export const SAMPLE_TARGETS: readonly SampleTarget[] = [
  {
    id: 'sun',
    label: 'Sun',
    frame: 'sun',
    parent: 'galaxy',
    position: new Vec3d(...SUN_POSITION),
    radius: SUN_RADIUS,
    solid: true,
    viewDistance: 12 * SUN_RADIUS,
    influenceRadius: 0.5 * PARSEC,
    markerRange: [0, 80 * KILOPARSEC],
  },
  {
    id: 'proxima',
    label: 'Proxima Centauri',
    frame: 'proxima',
    parent: 'galaxy',
    position: galactic(313.94, -1.93, 1.302 * PARSEC),
    radius: 0.154 * SUN_RADIUS,
    solid: true,
    influenceRadius: 0.4 * PARSEC,
    markerRange: [0, 300 * PARSEC],
    body: { kind: 'star', temperature: 3042, absMag: 15.5 },
  },
  {
    id: 'sirius',
    label: 'Sirius',
    frame: 'sirius',
    parent: 'galaxy',
    position: galactic(227.23, -8.89, 2.64 * PARSEC),
    radius: 1.711 * SUN_RADIUS,
    solid: true,
    influenceRadius: 0.5 * PARSEC,
    markerRange: [0, 500 * PARSEC],
    body: { kind: 'star', temperature: 9940, absMag: 1.42 },
  },
  {
    id: 'betelgeuse',
    label: 'Betelgeuse',
    frame: 'betelgeuse',
    parent: 'galaxy',
    position: galactic(199.79, -8.96, 168 * PARSEC),
    radius: 764 * SUN_RADIUS,
    solid: true,
    influenceRadius: 0.5 * PARSEC,
    markerRange: [0, 3 * KILOPARSEC],
    body: { kind: 'star', temperature: 3600, absMag: -5.85 },
  },
  {
    id: 'm45',
    label: 'Pleiades (M45)',
    frame: 'm45',
    parent: 'galaxy',
    position: galactic(166.57, -23.52, 136 * PARSEC),
    radius: 4 * PARSEC,
    solid: false,
    influenceRadius: 40 * PARSEC,
    markerRange: [0, 3 * KILOPARSEC],
    body: { kind: 'cluster', count: 220, seed: 45, young: true },
  },
  {
    id: 'm42',
    label: 'Orion Nebula (M42)',
    frame: 'm42',
    parent: 'galaxy',
    position: galactic(209.01, -19.38, 412 * PARSEC),
    radius: 4 * PARSEC,
    solid: false,
    influenceRadius: 40 * PARSEC,
    markerRange: [0, 3 * KILOPARSEC],
    body: { kind: 'cluster', count: 160, seed: 42, young: true },
  },
  {
    id: 'milky-way',
    label: 'Milky Way',
    frame: 'galaxy',
    parent: 'lg',
    position: new Vec3d(),
    radius: 16 * KILOPARSEC,
    solid: false,
    influenceRadius: 100 * KILOPARSEC,
    markerRange: [120 * KILOPARSEC, 60 * MEGAPARSEC],
  },
  {
    id: 'lmc',
    label: 'Large Magellanic Cloud',
    frame: 'lmc',
    parent: 'galaxy',
    position: galactic(280.47, -32.89, 49.97 * KILOPARSEC),
    radius: 4.8 * KILOPARSEC,
    solid: false,
    influenceRadius: 10 * KILOPARSEC,
    markerRange: [10 * KILOPARSEC, 3 * MEGAPARSEC],
    body: {
      kind: 'galaxy',
      count: 20_000,
      seed: 7,
      scale: 0.3,
      arms: 1,
      bulgeFraction: 0.25,
      tilt: [1, 0, 0.2, 0.6],
    },
  },
  {
    id: 'm31',
    label: 'Andromeda (M31)',
    frame: 'm31',
    parent: 'lg',
    position: galactic(121.17, -21.57, 765 * KILOPARSEC),
    radius: 22 * KILOPARSEC,
    solid: false,
    influenceRadius: 250 * KILOPARSEC,
    markerRange: [60 * KILOPARSEC, 60 * MEGAPARSEC],
    body: {
      kind: 'galaxy',
      count: 80_000,
      seed: 31,
      scale: 1.4,
      arms: 2,
      bulgeFraction: 0.22,
      tilt: [1, 0, 0.2, 1.25],
    },
  },
  {
    id: 'm33',
    label: 'Triangulum (M33)',
    frame: 'm33',
    parent: 'lg',
    position: galactic(133.61, -31.33, 860 * KILOPARSEC),
    radius: 9 * KILOPARSEC,
    solid: false,
    influenceRadius: 100 * KILOPARSEC,
    markerRange: [25 * KILOPARSEC, 30 * MEGAPARSEC],
    body: {
      kind: 'galaxy',
      count: 30_000,
      seed: 33,
      scale: 0.55,
      arms: 2,
      bulgeFraction: 0.05,
      tilt: [0.3, 0, 1, 0.95],
    },
  },
  {
    id: 'virgo-cluster',
    label: 'Virgo Cluster',
    frame: 'virgo',
    parent: 'universe',
    position: galactic(283.78, 74.49, 16.5 * MEGAPARSEC),
    radius: 2.2 * MEGAPARSEC,
    solid: false,
    influenceRadius: 20 * MEGAPARSEC,
    markerRange: [3 * MEGAPARSEC, 2000 * MEGAPARSEC],
  },
  {
    id: 'laniakea',
    label: 'Laniakea Supercluster',
    frame: 'laniakea',
    parent: 'universe',
    position: galactic(307.8, 9.3, 77 * MEGAPARSEC),
    radius: 80 * MEGAPARSEC,
    solid: false,
    influenceRadius: 600 * MEGAPARSEC,
    markerRange: [40 * MEGAPARSEC, 5000 * MEGAPARSEC],
  },
];

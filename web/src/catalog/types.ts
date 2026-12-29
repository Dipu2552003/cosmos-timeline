/**
 * Shape of the files built by `scripts/build-catalogues.ts`. No imports.
 */

export type CatalogKind = 'star' | 'galaxy' | 'nebula' | 'cluster';

/** How a distance was obtained. */
export type DistanceSource = 'parallax' | 'redshift' | 'reference';

export interface CatalogPlanet {
  name: string;
  year: number | null;
  method: string;
  /** Orbital period, days. */
  period: number | null;
  /** Earth radii / Earth masses. */
  radius: number | null;
  mass: number | null;
}

export interface CatalogEntry {
  id: string;
  kind: CatalogKind;
  name: string;
  aliases: string[];
  /** Human type, e.g. "Globular cluster". */
  type: string;
  /** Offset from the Sun in galaxy axes, parsecs; absent when no usable distance. */
  pos?: [number, number, number];
  dist?: number;
  by?: DistanceSource;
  uncertain?: boolean;
  /** Apparent and absolute visual magnitude. */
  mag?: number;
  absMag?: number;
  /** B−V colour index. */
  ci?: number;
  spect?: string;
  /** Largest apparent diameter, arcminutes. */
  size?: number;
  planets?: CatalogPlanet[];
  /** Index of this star in `stars.bin`, so its point can be hidden near by. */
  star?: number;
}

export interface CatalogFile {
  version: 1;
  entries: CatalogEntry[];
}

/** `stars.bin`: uint32 count, float32 xyz[count] (pc), int16 absMag·100, int16 (B−V)·1000. */
export const STARS_FILE = 'data/stars.bin';
export const OBJECTS_FILE = 'data/objects.json';

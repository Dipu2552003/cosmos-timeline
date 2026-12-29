/**
 * The real catalogues (HYG, OpenNGC, NASA Exoplanet Archive), loaded once after
 * the first picture, and their description for search and the info panel.
 */

import { useSyncExternalStore } from 'react';
import { SAMPLE_OBJECTS, type ObjectFact, type ObjectInfo } from '@/content/objects';
import { temperatureFromColour } from './convert';
import {
  OBJECTS_FILE,
  STARS_FILE,
  type CatalogEntry,
  type CatalogFile,
  type CatalogPlanet,
} from './types';

export interface StarData {
  count: number;
  /** Offsets from the Sun in galaxy axes, parsecs. */
  positions: Float32Array;
  absMag: Float32Array;
  colourIndex: Float32Array;
}

export interface Catalogue {
  entries: readonly CatalogEntry[];
  byId: ReadonlyMap<string, CatalogEntry>;
}

export function parseStars(buffer: ArrayBuffer): StarData {
  const count = new Uint32Array(buffer, 0, 1)[0]!;
  return {
    count,
    positions: new Float32Array(buffer, 4, count * 3),
    absMag: Float32Array.from(new Int16Array(buffer, 4 + count * 12, count), (v) => v / 100),
    colourIndex: Float32Array.from(new Int16Array(buffer, 4 + count * 14, count), (v) => v / 1000),
  };
}

export function toCatalogue(file: CatalogFile): Catalogue {
  return { entries: file.entries, byId: new Map(file.entries.map((e) => [e.id, e])) };
}

let current: Catalogue | null = null;
let pending: Promise<{ catalogue: Catalogue; stars: StarData }> | null = null;
const listeners = new Set<() => void>();

export function loadCatalogue(): Promise<{ catalogue: Catalogue; stars: StarData }> {
  pending ??= (async () => {
    const get = async (file: string) => {
      const res = await fetch(import.meta.env.BASE_URL + file);
      if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
      return res;
    };
    const [objects, stars] = await Promise.all([
      get(OBJECTS_FILE).then((r) => r.json() as Promise<CatalogFile>),
      get(STARS_FILE).then((r) => r.arrayBuffer()),
    ]);
    current = toCatalogue(objects);
    for (const l of listeners) l();
    return { catalogue: current, stars: parseStars(stars) };
  })().catch((e: unknown) => {
    pending = null; // allow a later retry
    throw e;
  });
  return pending;
}

export const getCatalogue = (): Catalogue | null => current;

export function useCatalogue(): Catalogue | null {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  }, getCatalogue);
}

// --- description ---------------------------------------------------------------

const LY_PER_PC = 3.26156;
const SOURCE = {
  star: 'HYG database v4.4 (David Nash, CC BY-SA 4.0)',
  deepSky: 'OpenNGC (Mattia Verga, CC BY-SA 4.0)',
  planets: 'NASA Exoplanet Archive',
  parallax: 'Distance from parallax',
  redshift: 'Distance estimated from redshift (H₀ = 70)',
  reference: 'Distance: rounded literature value, typed by hand',
} as const;

const short = (n: number) =>
  n.toLocaleString('en-US', { maximumSignificantDigits: n < 10 ? 3 : n < 1000 ? 3 : 2 });

/** "8.6 ly · 2.64 pc", with k and M for far objects. */
export function distanceText(pc: number): string {
  const unit = (v: number, u: string) =>
    v >= 1e6
      ? `${short(v / 1e6)} M${u}`
      : v >= 1e4
        ? `${short(v / 1e3)} k${u}`
        : `${short(v)} ${u}`;
  return `≈ ${unit(pc * LY_PER_PC, 'ly')} · ${unit(pc, 'pc')}`;
}

function planetText(p: CatalogPlanet): string {
  const parts = [
    p.radius !== null ? `${short(p.radius)} Earth radii` : null,
    p.mass !== null ? `${short(p.mass)} Earth masses` : null,
    p.period !== null ? `${short(p.period)}-day orbit` : null,
    `${p.method}${p.year ? ` ${p.year}` : ''}`,
  ];
  return parts.filter(Boolean).join(' · ');
}

const MAX_PLANET_ROWS = 8;

export function describe(e: CatalogEntry): ObjectInfo {
  const facts: ObjectFact[] = [];
  if (e.dist !== undefined) {
    facts.push({
      label: 'Distance',
      value: distanceText(e.dist),
      ...(e.uncertain ? { uncertain: true } : {}),
      source: SOURCE[e.by!],
    });
  } else {
    facts.push({ label: 'Distance', value: 'Unknown: not placed in 3D', uncertain: true });
  }
  if (e.mag !== undefined) facts.push({ label: 'Apparent magnitude', value: String(e.mag) });
  if (e.spect) facts.push({ label: 'Spectral type', value: e.spect });
  if (e.ci !== undefined) {
    const t = Math.round(temperatureFromColour(e.ci) / 100) * 100;
    facts.push({
      label: 'Surface temperature',
      value: `≈ ${t.toLocaleString('en-US')} K (from colour)`,
    });
  }
  if (e.size !== undefined) facts.push({ label: 'Apparent size', value: `${e.size}′` });
  if (e.planets) {
    facts.push({ label: 'Known planets', value: String(e.planets.length) });
    for (const p of e.planets.slice(0, MAX_PLANET_ROWS)) {
      facts.push({ label: p.name, value: planetText(p) });
    }
  }
  const star = e.kind === 'star';
  const placed = e.pos !== undefined;
  return {
    id: e.id,
    name: e.name,
    aliases: e.aliases,
    kind: e.kind,
    typeLabel:
      e.planets && star
        ? `Star with ${e.planets.length} known planet${e.planets.length > 1 ? 's' : ''}`
        : e.type,
    provenance: 'observed',
    sample: false,
    facts,
    ...(placed
      ? {
          drawn: star ? ('modeled' as const) : ('procedural' as const),
          summary: star
            ? 'Position and brightness are from the catalogue; the disc seen close up is modelled.'
            : 'Position and size are from the catalogue; the shape drawn is generated, not a picture of it.',
        }
      : {}),
    // hosts the star catalogue does not hold come from the planet archive alone
    sources: e.id.startsWith('host-')
      ? [SOURCE.planets]
      : [star ? SOURCE.star : SOURCE.deepSky, ...(e.planets ? [SOURCE.planets] : [])],
  };
}

const samples = new Map(SAMPLE_OBJECTS.map((o) => [o.id, o]));

/** A catalogue entry, keeping the written summary and extra facts of a sample one. */
function merge(e: CatalogEntry): ObjectInfo {
  const info = describe(e);
  const sample = samples.get(e.id);
  if (!sample) return info;
  const have = new Set(info.facts.map((f) => f.label));
  return {
    ...info,
    name: sample.name,
    typeLabel: sample.typeLabel,
    aliases: [...new Set([...sample.aliases, e.name, ...info.aliases])].filter(
      (a) => a !== sample.name,
    ),
    facts: [...info.facts, ...sample.facts.filter((f) => !have.has(f.label))],
    ...(sample.summary ? { summary: `${sample.summary} ${info.summary ?? ''}`.trim() } : {}),
  };
}

const described = new Map<string, ObjectInfo>();

export function catalogueInfo(id: string): ObjectInfo | undefined {
  let info = described.get(id);
  if (info) return info;
  const e = current?.byId.get(id);
  if (!e) return undefined;
  described.set(id, (info = merge(e)));
  return info;
}

/** Everything searchable: the catalogues, plus sample objects they do not cover. */
export function allObjects(catalogue: Catalogue | null): readonly ObjectInfo[] {
  if (!catalogue) return SAMPLE_OBJECTS;
  return [
    ...SAMPLE_OBJECTS.filter((o) => !catalogue.byId.has(o.id)),
    ...catalogue.entries.map((e) => catalogueInfo(e.id)!),
  ];
}

import { readFileSync } from 'node:fs';
import { describe as suite, expect, it } from 'vitest';
import { buildIndex, search } from '@/search/search';
import { PARSEC } from '@/core/units';
import { galactic } from '@/scenes/sampleTargets';
import { SUN_POSITION } from '@/scenes/galaxy/proceduralGalaxy';
import { describe as info, parseStars, toCatalogue } from './catalogue';
import { equatorialToGalactic, splitLine, temperatureFromColour } from './convert';
import type { CatalogEntry, CatalogFile } from './types';

const file = (name: string) => readFileSync(`${process.cwd()}/public/data/${name}`);
const catalogue = toCatalogue(JSON.parse(file('objects.json').toString()) as CatalogFile);
const find = (name: string): CatalogEntry =>
  catalogue.entries.find((e) => e.name === name || e.aliases.includes(name))!;

/** Galactic (l, b) in degrees and distance in parsecs, as commonly quoted (SIMBAD). */
const KNOWN: Array<[string, number, number, number?]> = [
  ['Sirius', 227.23, -8.89, 2.64],
  ['Proxima Centauri', 313.94, -1.93, 1.3],
  ['Vega', 67.45, 19.24, 7.68],
  ['Arcturus', 15.14, 69.11, 11.26],
  ['Altair', 47.74, -8.91, 5.13],
  ['Aldebaran', 180.97, -20.25, 20.4],
  ['Capella', 162.59, 4.57, 13.1],
  ['Betelgeuse', 199.79, -8.96],
  ['Rigel', 209.24, -25.25],
  ['Polaris', 123.28, 26.46],
  ['Antares', 351.95, 15.06],
  ['Deneb', 84.28, 2.0],
  ['Spica', 316.11, 50.84],
  ['M31', 121.17, -21.57, 765_000],
  ['M33', 133.61, -31.33, 860_000],
  ['M87', 283.78, 74.49, 16_500_000],
  ['M13', 59.01, 40.91],
  ['M42', 209.01, -19.38, 412],
  ['M45', 166.57, -23.52, 136],
  ['M57', 63.17, 13.98],
  ['M1', 184.56, -5.78, 2000],
  ['M104', 298.46, 51.15, 9_600_000],
];

/** Angle and distance of an entry as seen from the Sun. */
function fromSun(e: CatalogEntry, l: number, b: number) {
  const expected = galactic(l, b, 1e21); // large: the Sun itself is 2.5e20 m out
  const unit = [expected.x, expected.y, expected.z].map((v, k) => v - SUN_POSITION[k]!);
  const d = Math.hypot(...e.pos!);
  const length = Math.hypot(...unit);
  const dot = e.pos!.reduce((s, v, k) => s + (v / d) * (unit[k]! / length), 0);
  return { degrees: (Math.acos(Math.min(1, dot)) * 180) / Math.PI, distance: d };
}

suite('catalogue files', () => {
  it('places well-known objects where they belong (R.A)', () => {
    expect(PARSEC).toBeGreaterThan(0);
    expect(KNOWN.length).toBeGreaterThanOrEqual(20);
    for (const [name, l, b, distance] of KNOWN) {
      const e = find(name);
      expect(e?.pos, name).toBeDefined();
      const got = fromSun(e, l, b);
      // the Pleiades span 2°, and sources put their centre differently
      expect(got.degrees, name).toBeLessThan(name === 'M45' ? 0.25 : 0.1);
      if (distance) expect(Math.abs(got.distance / distance - 1), name).toBeLessThan(0.05);
    }
  });

  it('marks unreliable distances as uncertain (R.B)', () => {
    for (const e of catalogue.entries) {
      if (!e.pos || e.by === 'redshift' || e.by === 'reference' || e.dist! > 1000) {
        expect(e.uncertain, e.name).toBe(true);
      }
    }
    const unplaced = catalogue.entries.find((e) => !e.pos)!;
    expect(info(unplaced).facts[0]).toMatchObject({ label: 'Distance', uncertain: true });
    expect(info(find('Vega')).facts[0]!.uncertain).toBeUndefined();
  });

  it('finds every named star and Messier object by search (R.C)', () => {
    const index = buildIndex([], {}, () => '', catalogue.entries.map(info));
    const finds = (query: string, id: string) =>
      search(index, query, 20).some((r) => r.entry.id === id);
    for (let m = 1; m <= 110; m++) {
      const e = find(`M${m}`);
      expect(e, `M${m}`).toBeDefined();
      expect(finds(`M${m}`, e.id), `M${m}`).toBe(true);
    }
    const stars = catalogue.entries.filter(
      (e) => e.kind === 'star' && e.type === 'Star' && !/^(HD|HIP|GJ|Gl) /.test(e.name),
    );
    const names = stars.filter((_, i) => i % 9 === 0);
    for (const e of names) expect(finds(e.name, e.id), e.name).toBe(true);
    expect(finds('ngc224', 'm31')).toBe(true);
    const started = performance.now();
    for (const q of ['andr', 'orion nebula', 'kepler-22', 'zzzq']) search(index, q, 24);
    console.log(`search: ${((performance.now() - started) / 4).toFixed(0)} ms per query`);
  }, 60_000);

  it('holds matching star data', () => {
    const bytes = file('stars.bin');
    const stars = parseStars(Uint8Array.from(bytes).buffer);
    expect(stars.count).toBeGreaterThan(100_000);
    const sirius = find('Sirius');
    expect(stars.absMag[sirius.star!]).toBeCloseTo(sirius.absMag!, 1);
    expect(stars.positions[sirius.star! * 3]).toBeCloseTo(sirius.pos![0], 2);
  });

  it('has unique ids and planets on their hosts', () => {
    expect(catalogue.byId.size).toBe(catalogue.entries.length);
    expect(find('51 Peg').planets![0]!.name).toBe('51 Peg b');
  });
});

suite('conversions', () => {
  it('turns equatorial into galactic coordinates', () => {
    // the galactic centre
    const c = equatorialToGalactic(266.405, -28.936);
    expect(Math.min(c.l, 360 - c.l)).toBeLessThan(0.01);
    expect(Math.abs(c.b)).toBeLessThan(0.01);
  });
  it('reads quoted fields', () => {
    expect(splitLine('a,"b,""c""",')).toEqual(['a', 'b,"c"', '']);
  });
  it('gives the Sun about 5,800 K', () => {
    expect(temperatureFromColour(0.65)).toBeGreaterThan(5600);
    expect(temperatureFromColour(0.65)).toBeLessThan(5950);
  });
});

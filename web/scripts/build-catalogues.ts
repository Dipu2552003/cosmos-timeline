/**
 * Turns the downloaded catalogues (`../data-raw`, not committed) into the two
 * files the app loads (`public/data`). Run: `npm run data`.
 * Sources and licences: `docs/DATA_SOURCES.md`.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { galaxyOffset, parseTable } from '../src/catalog/convert.ts';
import type { CatalogEntry, CatalogKind, CatalogPlanet } from '../src/catalog/types.ts';
import { REFERENCE_DISTANCES_PC } from './reference-distances.ts';

const raw = new URL('../../data-raw/', import.meta.url);
const out = new URL('../public/data/', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, raw), 'utf8');

/** HYG uses this distance for "no usable parallax". */
const HYG_NO_DISTANCE = 100_000;
/** Beyond this, parallax errors are large (Hipparcos ~1 mas): marked uncertain. */
const UNCERTAIN_BEYOND_PC = 300;
/** km/s per Mpc, for redshift distances. */
const H0 = 70;
/** Below this recession speed, the galaxy's own motion swamps the Hubble flow. */
const MIN_REDSHIFT_SPEED = 1000;

const num = (s: string | undefined): number | undefined => {
  if (s === undefined || s === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};
const round = (n: number, digits = 4) => Number(n.toPrecision(digits + 2));
const roundPos = (p: [number, number, number]) =>
  p.map((v) => round(v)) as [number, number, number];
const unique = (list: Array<string | undefined>, not: string) => [
  ...new Set(list.filter((a): a is string => !!a && a !== not)),
];

const entries: CatalogEntry[] = [];

// --- exoplanets, grouped by host star ----------------------------------------

interface Host {
  name: string;
  hip?: string;
  hd?: string;
  ra: number;
  dec: number;
  dist?: number;
  planets: CatalogPlanet[];
}

const hosts = new Map<string, Host>();
for (const r of parseTable(read('exoplanets.csv'))) {
  let h = hosts.get(r.hostname!);
  if (!h) {
    h = {
      name: r.hostname!,
      ra: Number(r.ra),
      dec: Number(r.dec),
      planets: [],
      ...(r.hip_name ? { hip: r.hip_name.replace(/^HIP\s*/, '').replace(/\D.*$/, '') } : {}),
      ...(r.hd_name ? { hd: r.hd_name.replace(/^HD\s*/, '').replace(/\D.*$/, '') } : {}),
      ...(num(r.sy_dist) !== undefined ? { dist: num(r.sy_dist)! } : {}),
    };
    hosts.set(h.name, h);
  }
  h.planets.push({
    name: r.pl_name!,
    year: num(r.disc_year) ?? null,
    method: r.discoverymethod!,
    period: num(r.pl_orbper) !== undefined ? round(num(r.pl_orbper)!, 3) : null,
    radius: num(r.pl_rade) !== undefined ? round(num(r.pl_rade)!, 2) : null,
    mass: num(r.pl_bmasse) !== undefined ? round(num(r.pl_bmasse)!, 2) : null,
  });
}
for (const h of hosts.values()) h.planets.sort((a, b) => a.name.localeCompare(b.name));

const hostByHip = new Map<string, Host>();
const hostByHd = new Map<string, Host>();
for (const h of hosts.values()) {
  if (h.hip) hostByHip.set(h.hip, h);
  if (h.hd) hostByHd.set(h.hd, h);
}

// --- stars ---------------------------------------------------------------------

/** Ids the app already uses for some stars. */
const STAR_IDS: Record<string, string> = {
  Sirius: 'sirius',
  'Proxima Centauri': 'proxima',
  Betelgeuse: 'betelgeuse',
};

const GREEK: Record<string, string> = {
  Alp: 'Alpha',
  Bet: 'Beta',
  Gam: 'Gamma',
  Del: 'Delta',
  Eps: 'Epsilon',
  Zet: 'Zeta',
  Eta: 'Eta',
  The: 'Theta',
  Iot: 'Iota',
  Kap: 'Kappa',
  Lam: 'Lambda',
  Mu: 'Mu',
  Nu: 'Nu',
  Xi: 'Xi',
  Omi: 'Omicron',
  Pi: 'Pi',
  Rho: 'Rho',
  Sig: 'Sigma',
  Tau: 'Tau',
  Ups: 'Upsilon',
  Phi: 'Phi',
  Chi: 'Chi',
  Psi: 'Psi',
  Ome: 'Omega',
};

const positions: number[] = [];
const absMags: number[] = [];
const colours: number[] = [];
const matched = new Set<Host>();

const hyg = gunzipSync(readFileSync(new URL('hyg_v44.csv.gz', raw))).toString('utf8');
for (const r of parseTable(hyg)) {
  if (r.proper === 'Sol') continue;
  const dist = num(r.dist);
  const placed = dist !== undefined && dist > 0 && dist < HYG_NO_DISTANCE;
  const ra = Number(r.ra) * 15; // HYG gives hours
  const dec = Number(r.dec);
  const pos = placed ? galaxyOffset(ra, dec, dist) : undefined;
  const absMag = num(r.absmag);
  const ci = num(r.ci);
  const star = pos && absMag !== undefined ? absMags.length : undefined;
  if (pos && absMag !== undefined) {
    positions.push(...pos);
    absMags.push(Math.max(-327, Math.min(327, absMag)));
    colours.push(ci ?? 0.65);
  }

  const host =
    (r.hip ? hostByHip.get(r.hip) : undefined) ?? (r.hd ? hostByHd.get(r.hd) : undefined);
  if (!r.proper && !host) continue;
  if (host) {
    if (matched.has(host)) continue; // one entry for a multiple system
    matched.add(host);
  }

  const greek = r.bayer ? GREEK[r.bayer.split('-')[0]!] : undefined;
  const name = r.proper || host!.name;
  entries.push({
    id: STAR_IDS[name] ?? (r.hip ? `hip-${r.hip}` : `hyg-${r.id}`),
    kind: 'star',
    name,
    aliases: unique(
      [
        host?.name,
        greek && `${greek} ${r.con}`,
        r.flam && `${r.flam} ${r.con}`,
        r.hip && `HIP ${r.hip}`,
        r.hd && `HD ${r.hd}`,
        r.gl || undefined,
      ],
      name,
    ),
    type: 'Star',
    ...(star !== undefined ? { star } : {}),
    ...(pos
      ? {
          pos: roundPos(pos),
          dist: round(dist!),
          by: 'parallax' as const,
          ...(dist! > UNCERTAIN_BEYOND_PC ? { uncertain: true } : {}),
        }
      : { uncertain: true }),
    ...(num(r.mag) !== undefined ? { mag: num(r.mag)! } : {}),
    ...(absMag !== undefined && placed ? { absMag } : {}),
    ...(ci !== undefined ? { ci } : {}),
    ...(r.spect ? { spect: r.spect } : {}),
    ...(host ? { planets: host.planets } : {}),
  });
}

for (const h of hosts.values()) {
  if (matched.has(h)) continue;
  const placed = h.dist !== undefined && h.dist > 0;
  entries.push({
    id: `host-${h.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    kind: 'star',
    name: h.name,
    aliases: unique([h.hip && `HIP ${h.hip}`, h.hd && `HD ${h.hd}`], h.name),
    type: 'Star with known planets',
    ...(placed
      ? {
          pos: roundPos(galaxyOffset(h.ra, h.dec, h.dist!)),
          dist: round(h.dist!),
          by: 'parallax' as const,
          ...(h.dist! > UNCERTAIN_BEYOND_PC ? { uncertain: true } : {}),
        }
      : { uncertain: true }),
    planets: h.planets,
  });
}

// --- deep-sky objects ----------------------------------------------------------

const DSO_TYPES: Record<string, [CatalogKind, string]> = {
  G: ['galaxy', 'Galaxy'],
  GPair: ['galaxy', 'Galaxy pair'],
  GTrpl: ['galaxy', 'Galaxy triplet'],
  GGroup: ['galaxy', 'Galaxy group'],
  OCl: ['cluster', 'Open star cluster'],
  GCl: ['cluster', 'Globular cluster'],
  '*Ass': ['cluster', 'Stellar association'],
  '**': ['cluster', 'Double star'],
  'Cl+N': ['nebula', 'Star cluster with nebula'],
  PN: ['nebula', 'Planetary nebula'],
  HII: ['nebula', 'Ionised hydrogen region'],
  EmN: ['nebula', 'Emission nebula'],
  Neb: ['nebula', 'Nebula'],
  RfN: ['nebula', 'Reflection nebula'],
  SNR: ['nebula', 'Supernova remnant'],
  DrkN: ['nebula', 'Dark nebula'],
  Other: ['cluster', 'Deep-sky object'],
};

const DSO_IDS: Record<string, string> = {
  NGC0224: 'm31',
  NGC0598: 'm33',
  NGC1976: 'm42',
  Mel022: 'm45',
  'ESO056-115': 'lmc',
};

/** "NGC0224" → "NGC 224". */
const pretty = (n: string) => n.replace(/^(NGC|IC|Mel|ESO|B|C|Cl|H|M)0*(?=\d)/, '$1 ');

const degrees = (s: string, scale: number): number => {
  const sign = s.trim().startsWith('-') ? -1 : 1;
  const [a = 0, b = 0, c = 0] = s.replace(/^[+-]/, '').split(':').map(Number);
  return sign * (a + b / 60 + c / 3600) * scale;
};

const rows = [...parseTable(read('NGC.csv'), ';'), ...parseTable(read('addendum.csv'), ';')];
for (const r of rows) {
  const messier = r.M ? `M${Number(r.M)}` : undefined;
  const spec = DSO_TYPES[r.Type!];
  // doubles and "other" are only worth listing when they are Messier objects
  if (!spec || !r.RA || ((r.Type === '**' || r.Type === 'Other') && !messier)) continue;
  const [kind, type] = spec;
  const common = (r['Common names'] ?? '').split(',').filter(Boolean);
  const code = pretty(r.Name!);
  const name = common[0] ?? (messier ? `${messier} (${code})` : code);
  const ra = degrees(r.RA, 15);
  const dec = degrees(r.Dec!, 1);

  const pax = num(r.Pax);
  const speed = num(r.RadVel);
  const reference = REFERENCE_DISTANCES_PC[r.Name!];
  let dist: number | undefined;
  let by: CatalogEntry['by'];
  let uncertain = false;
  if (reference !== undefined) {
    dist = reference;
    by = 'reference';
    uncertain = true;
  } else if (kind !== 'galaxy' && pax !== undefined && pax > 0.04) {
    dist = 1000 / pax;
    by = 'parallax';
    uncertain = pax < 1;
  } else if (kind === 'galaxy' && speed !== undefined && speed > MIN_REDSHIFT_SPEED) {
    dist = (speed / H0) * 1e6;
    by = 'redshift';
    uncertain = true;
  }

  const size = num(r.MajAx);
  const mag = num(r['V-Mag']) ?? num(r['B-Mag']);
  entries.push({
    id: DSO_IDS[r.Name!] ?? r.Name!.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    kind,
    name,
    aliases: unique(
      [
        messier,
        code,
        r.NGC ? `NGC ${Number(r.NGC)}` : undefined,
        r.IC ? `IC ${Number(r.IC)}` : undefined,
        ...common.slice(1),
      ],
      name,
    ),
    type: r.Hubble ? `${type} · ${r.Hubble}` : type,
    ...(dist !== undefined
      ? { pos: roundPos(galaxyOffset(ra, dec, dist)), dist: round(dist), by: by! }
      : {}),
    ...(uncertain || dist === undefined ? { uncertain: true } : {}),
    ...(mag !== undefined ? { mag } : {}),
    ...(size !== undefined ? { size } : {}),
  });
}

// M102 is listed as a duplicate of M101; keep it findable
const m101 = entries.find((e) => e.aliases.includes('M101') || e.name.startsWith('M101'));
if (m101 && !entries.some((e) => e.aliases.includes('M102'))) m101.aliases.push('M102');

const seen = new Set<string>();
for (const e of entries) {
  let id = e.id;
  for (let i = 2; seen.has(id); i++) id = `${e.id}-${i}`;
  e.id = id;
  seen.add(id);
}

// --- write -----------------------------------------------------------------------

const count = absMags.length;
const buffer = new ArrayBuffer(4 + count * 16);
new Uint32Array(buffer, 0, 1)[0] = count;
new Float32Array(buffer, 4, count * 3).set(positions);
new Int16Array(buffer, 4 + count * 12, count).set(absMags.map((m) => Math.round(m * 100)));
new Int16Array(buffer, 4 + count * 14, count).set(colours.map((c) => Math.round(c * 1000)));

mkdirSync(out, { recursive: true });
writeFileSync(new URL('stars.bin', out), new Uint8Array(buffer));
writeFileSync(new URL('objects.json', out), JSON.stringify({ version: 1, entries }));
console.log(
  `${count} stars, ${entries.length} searchable objects ` +
    `(${entries.filter((e) => e.pos).length} with a position, ${matched.size} planet hosts matched)`,
);

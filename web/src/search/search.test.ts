import { describe, expect, it } from 'vitest';
import { referenceCosmology as cosmo } from '@/core/cosmology';
import { buildEpochs } from '@/content/epochs';
import { EPOCH_ALIASES } from '@/content/epochAliases';
import { SAMPLE_OBJECTS } from '@/content/objects';
import { buildIndex, groupResults, search } from './search';

const index = buildIndex(
  buildEpochs(cosmo, cosmo.ageSeconds),
  EPOCH_ALIASES,
  () => '',
  SAMPLE_OBJECTS,
);
const top = (q: string) => search(index, q)[0]?.entry.id;

describe('search', () => {
  it('finds objects by name, prefix and catalogue designation', () => {
    expect(top('Andromeda Galaxy')).toBe('m31');
    expect(top('andro')).toBe('m31');
    expect(top('M31')).toBe('m31');
    expect(top('ngc 224')).toBe('m31');
    expect(top('pleiades')).toBe('m45');
  });

  it('finds epochs by label and by alias', () => {
    expect(top('recombination')).toBe('recombination');
    expect(top('cmb')).toBe('recombination');
    expect(top('cosmic microwave')).toBe('recombination');
    expect(top('bbn')).toBe('nucleosynthesis');
    expect(top('now')).toBe('today');
  });

  it('matches word starts inside names', () => {
    expect(top('magellanic')).toBe('lmc');
    expect(top('noon')).toBe('cosmic-noon');
  });

  it('tolerates missing letters (subsequence) and diacritics', () => {
    expect(top('btlgs')).toBe('betelgeuse');
    expect(top('Bételgeuse')).toBe('betelgeuse');
  });

  it('returns nothing for empty or unmatched queries', () => {
    expect(search(index, '   ')).toEqual([]);
    expect(search(index, 'qqqzzz')).toEqual([]);
  });

  it('reports highlight ranges for contiguous matches', () => {
    const r = search(index, 'galax').find((x) => x.entry.id === 'm31')!;
    expect(r.match.text.slice(r.match.start, r.match.end).toLowerCase()).toBe('galax');
  });

  it('groups results with the best match’s group first', () => {
    const groups = groupResults(search(index, 'star'));
    expect(groups[0]!.results[0]!.score).toBe(
      Math.max(...search(index, 'star').map((r) => r.score)),
    );
    expect(new Set(groups.map((g) => g.kind)).size).toBe(groups.length);
  });

  it('marks sample objects as such', () => {
    expect(search(index, 'sirius')[0]!.entry.sample).toBe(true);
  });
});

describe('fuzzy matching is only a fallback', () => {
  it('does not return loose subsequence matches when direct matches exist', () => {
    const ids = search(index, 'star').map((r) => r.entry.id);
    expect(ids).toContain('first-stars');
    expect(ids).not.toContain('recombination'); // "laST scAtteRing" would match loosely
  });
});

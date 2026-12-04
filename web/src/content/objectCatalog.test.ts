import { describe, expect, it } from 'vitest';
import {
  completeFacts,
  EXPECTED_FACTS,
  fetchObjectInfo,
  getCachedObjectInfo,
  ObjectNotFoundError,
} from './objectCatalog';
import { SAMPLE_OBJECTS } from './objects';

describe('object catalogue access', () => {
  it('serves cached sample objects synchronously', () => {
    expect(getCachedObjectInfo('m31')?.name).toBe('Andromeda Galaxy');
    expect(getCachedObjectInfo('nope')).toBeUndefined();
  });

  it('resolves, rejects unknown ids, and honours abort', async () => {
    await expect(fetchObjectInfo('sirius')).resolves.toMatchObject({ name: 'Sirius' });
    await expect(fetchObjectInfo('nope')).rejects.toBeInstanceOf(ObjectNotFoundError);
    const ac = new AbortController();
    const p = fetchObjectInfo('sirius', { signal: ac.signal, delayMs: 50 });
    ac.abort();
    await expect(p).rejects.toBeDefined();
  });

  it('adds placeholders for expected facts the catalogue lacks (partial data)', () => {
    const sun = getCachedObjectInfo('sun')!; // a star without Distance / Apparent magnitude
    const facts = completeFacts(sun);
    expect(facts.filter((f) => f.missing).map((f) => f.label)).toEqual(EXPECTED_FACTS.star);
    expect(facts.filter((f) => !f.missing)).toHaveLength(sun.facts.length);
  });

  it('every sample object is flagged as sample data with a source note', () => {
    for (const o of SAMPLE_OBJECTS) {
      expect(o.sample).toBe(true);
      expect(o.sources.length).toBeGreaterThan(0);
    }
  });
});

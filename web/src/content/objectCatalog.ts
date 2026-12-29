/**
 * Object information access for the UI.
 *
 * Phase 2 serves the sample set synchronously; Phase 8 replaces the source with
 * streamed catalogue tiles, which is why the API is asynchronous with a
 * synchronous cache path (no loading flicker for data already in memory).
 */

import { catalogueInfo } from '@/catalog/catalogue';
import { SAMPLE_OBJECTS, type ObjectFact, type ObjectInfo, type ObjectKind } from './objects';

/**
 * Facts the UI expects per kind. Missing ones are shown as "not in catalogue"
 * rather than silently omitted (partial-data state).
 */
export const EXPECTED_FACTS: Record<ObjectKind, readonly string[]> = {
  galaxy: ['Distance', 'Apparent magnitude'],
  star: ['Distance', 'Apparent magnitude'],
  planet: ['Mean radius', 'Orbit'],
  nebula: ['Distance'],
  cluster: ['Distance', 'Age'],
  structure: ['Distance'],
};

export interface DisplayFact extends ObjectFact {
  /** True when the catalogue has no value for this expected field. */
  missing?: boolean;
}

/** All facts of the object, plus placeholders for expected but missing ones. */
export function completeFacts(info: ObjectInfo): DisplayFact[] {
  const have = new Set(info.facts.map((f) => f.label));
  const missing = EXPECTED_FACTS[info.kind]
    .filter((label) => !have.has(label))
    .map<DisplayFact>((label) => ({ label, value: '—', missing: true }));
  return [...info.facts, ...missing];
}

const byId = new Map(SAMPLE_OBJECTS.map((o) => [o.id, o]));

/** Synchronous lookup of data already in memory (undefined if not loaded / unknown). */
export function getCachedObjectInfo(id: string): ObjectInfo | undefined {
  return catalogueInfo(id) ?? byId.get(id);
}

export class ObjectNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`No catalogue entry for "${id}"`);
  }
}

/**
 * Asynchronous lookup (the Phase 8 shape). `delayMs` simulates network latency
 * for the gallery and tests.
 */
export function fetchObjectInfo(
  id: string,
  { signal, delayMs = 0 }: { signal?: AbortSignal; delayMs?: number } = {},
): Promise<ObjectInfo> {
  return new Promise((resolve, reject) => {
    const finish = () => {
      const info = getCachedObjectInfo(id);
      if (info) resolve(info);
      else reject(new ObjectNotFoundError(id));
    };
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(finish, delayMs);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

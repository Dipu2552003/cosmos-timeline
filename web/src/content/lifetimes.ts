/**
 * Honest clock (Phase 5.0): when each object starts to exist. Nothing may be
 * drawn, marked, flown to or ranged before that time.
 *
 * Values are rounded literature estimates (several are uncertain by tens of per
 * cent); see docs/SCIENCE_NOTES.md.
 */

/** Ages before the present, years. */
const AGE_BEFORE_PRESENT: Readonly<Record<string, number>> = {
  sun: 4.568e9,
  mercury: 4.55e9,
  venus: 4.55e9,
  earth: 4.54e9,
  moon: 4.5e9,
  mars: 4.55e9,
  jupiter: 4.56e9,
  io: 4.55e9,
  europa: 4.55e9,
  ganymede: 4.55e9,
  callisto: 4.55e9,
  saturn: 4.55e9,
  titan: 4.55e9,
  uranus: 4.55e9,
  neptune: 4.55e9,
  proxima: 4.85e9,
  sirius: 2.4e8,
  betelgeuse: 1e7,
  m45: 1.1e8,
  m42: 3e6,
};

/** Modeled assembly times, years after the Big Bang. */
const FORMED_AT: Readonly<Record<string, number>> = {
  'milky-way': 1e9,
  lmc: 1e9,
  m31: 1e9,
  m33: 1e9,
  'virgo-cluster': 4e9,
  laniakea: 1e10,
};

/** Ages of objects added while the app runs (catalogue objects). */
const added = new Map<string, number>();

export function registerBirth(id: string, yearsBeforePresent: number): void {
  added.set(id, yearsBeforePresent);
}

/** Cosmic time (years since the Big Bang) from which `id` exists; 0 if not listed. */
export function bornYears(id: string, ageYears: number): number {
  const age = AGE_BEFORE_PRESENT[id] ?? added.get(id);
  if (age !== undefined) return ageYears - age;
  return FORMED_AT[id] ?? 0;
}

export function existsAt(id: string, years: number, ageYears: number): boolean {
  return years >= bornYears(id, ageYears);
}

/**
 * Time-fade fraction for a layer born at `born`: short enough that something
 * born recently is fully visible today.
 */
export function birthFade(born: number, ageYears: number): number {
  return born > 0 ? Math.min(0.05, Math.max(0, ageYears - born) / born / 2) : 0;
}

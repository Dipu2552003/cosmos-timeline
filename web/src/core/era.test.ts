import { describe, expect, it } from 'vitest';
import { bornYears, birthFade, existsAt } from '@/content/lifetimes';
import { SAMPLE_OBJECTS } from '@/content/objects';
import { timeFade } from '@/layers/Layer';
import { SAMPLE_TARGETS } from '@/scenes/sampleTargets';
import { buildWebField } from '@/scenes/cosmos/web';
import { createAppStore, JOURNEY_SECONDS } from '@/state/store';
import { referenceCosmology as c } from './cosmology';
import { eraCaption, eraState } from './era';
import { yearsToSeconds } from './units';

const at = (years: number) => eraState(c, yearsToSeconds(years));
const age = c.ageYears;

describe('lifetimes (5.A)', () => {
  it('gives every target and object a birth no later than today', () => {
    for (const { id } of [...SAMPLE_TARGETS, ...SAMPLE_OBJECTS]) {
      expect(bornYears(id, age), id).toBeGreaterThan(0);
      expect(existsAt(id, age, age), id).toBe(true);
      expect(existsAt(id, 3.72e5, age), id).toBe(false);
    }
  });

  it('keeps recently born things fully visible today', () => {
    for (const id of ['betelgeuse', 'm42', 'm45', 'sirius', 'sun']) {
      const born = bornYears(id, age);
      expect(timeFade(age, [born, Infinity], birthFade(born, age)), id).toBe(1);
      expect(timeFade(born * 0.999999, [born, Infinity], birthFade(born, age)), id).toBe(0);
    }
  });
});

describe('era model (5.1, 5.B)', () => {
  it('goes from abstract, to fog, to clear', () => {
    expect(eraState(c, 1e-30).primordial).toBe(1);
    expect(at(1).primordial).toBe(0);
    expect(at(1e4).fog).toBe(1);
    expect(at(3.72e5).fog).toBeGreaterThan(0.1);
    expect(at(3.72e5).fog).toBeLessThan(0.9);
    expect(at(1e7).fog).toBe(0);
  });

  it('lights stars only after the dark ages, then reionizes', () => {
    expect(at(5e7).litFraction).toBe(0);
    expect(at(5e7).starFormation).toBe(0);
    expect(at(1e9).litFraction).toBeGreaterThan(at(2e8).litFraction);
    expect(at(1.5e8).reionized).toBe(0);
    expect(at(1.5e9).reionized).toBe(1);
  });

  it('grows monotonically in structure and stellar mass', () => {
    let prev = at(1e3);
    for (let y = 1e4; y < age; y *= 1.3) {
      const e = at(y);
      expect(e.growth).toBeGreaterThanOrEqual(prev.growth);
      expect(e.assembled).toBeGreaterThanOrEqual(prev.assembled);
      prev = e;
    }
    expect(at(age).growth).toBeCloseTo(1, 3);
    expect(at(age).assembled).toBeCloseTo(1, 3);
  });

  it('captions every era', () => {
    const ids = [1e-20, 1e3, 3.72e5, 2e7, 5e8, 3e9, age].map((y) => eraCaption(at(y)).id);
    expect(ids).toEqual([
      'first-second',
      'plasma',
      'release',
      'dark-ages',
      'first-stars',
      'galaxies',
      'recent',
    ]);
  });
});

describe('cosmic web field (5.3)', () => {
  const f = buildWebField(7, 24);

  it('is deterministic and has zero mean displacement, roughly', () => {
    expect(buildWebField(7, 24).psi).toEqual(f.psi);
    let sum = 0;
    for (let i = 0; i < f.count; i++) sum += f.psi[i * 3]!;
    expect(Math.abs(sum / f.count)).toBeLessThan(3);
  });

  it('ranks the densest particle first', () => {
    const densest = f.rank.indexOf(0);
    expect(f.delta[densest]).toBe(Math.max(...f.delta));
  });
});

describe('even-speed playback (5.6, 5.H)', () => {
  it('covers the whole history in the journey time, both ways', () => {
    const s = createAppStore();
    s.getState().togglePlaying(); // at the end: restarts from the beginning
    let seconds = 0;
    while (s.getState().playing && seconds < 200) {
      s.getState().tick(1 / 60);
      seconds += 1 / 60;
    }
    expect(seconds).toBeGreaterThan(JOURNEY_SECONDS - 1);
    expect(seconds).toBeLessThan(JOURNEY_SECONDS + 1);
    expect(s.getState().time).toBe(s.getState().timeMax);
    s.getState().reverse();
    s.getState().togglePlaying();
    s.getState().tick(JOURNEY_SECONDS * 2);
    expect(s.getState().time).toBe(s.getState().timeMin);
  });
});

import { describe, expect, it } from 'vitest';
import { referenceCosmology } from '@/core/cosmology';
import { decodeShare, encodeShare } from '@/share/share';
import { existsAt } from '@/content/lifetimes';
import { TOUR, TOUR_SECONDS, tourAt } from './tour';

const presentS = referenceCosmology.ageSeconds;

describe('guided journey (M2.B)', () => {
  it('lasts 75–120 s and runs forward to the present', () => {
    expect(TOUR_SECONDS).toBeGreaterThanOrEqual(75);
    expect(TOUR_SECONDS).toBeLessThanOrEqual(120);
    let last = 0;
    for (let e = 0; e < TOUR_SECONDS; e += 0.25) {
      const m = tourAt(e, presentS);
      expect(m.timeS).toBeGreaterThanOrEqual(last);
      last = m.timeS;
    }
    expect(tourAt(TOUR_SECONDS, presentS)).toMatchObject({ done: true, timeS: presentS });
    expect(tourAt(TOUR_SECONDS - 0.001, presentS).chapter).toBe(TOUR.length - 1);
  });
});

describe('journey camera', () => {
  it('only flies to things that exist when the chapter starts', () => {
    let start = 0;
    for (const c of TOUR) {
      const years = tourAt(start, presentS).timeS / (365.25 * 86400);
      if (c.camera && 'flyTo' in c.camera) {
        expect(existsAt(c.camera.flyTo, years, referenceCosmology.ageYears), c.title).toBe(true);
      }
      start += c.seconds;
    }
  });
});

describe('share links (M2.D)', () => {
  it('round-trips time and place', () => {
    const state = {
      years: 3.72e5,
      view: { frame: 'sun', distance: 8.35e9, yaw: 0.4, pitch: -0.15 },
    };
    expect(decodeShare(encodeShare(state))).toEqual(state);
    expect(decodeShare(encodeShare({ years: null, view: null }))).toEqual({
      years: null,
      view: null,
    });
  });

  it('survives distances written with an exponent', () => {
    const view = { frame: 'galaxy', distance: 3.4406536e21, yaw: 1.5708, pitch: 0.0024 };
    const hash = encodeShare({ years: 5e9, view });
    expect(hash).not.toContain('+');
    expect(decodeShare(hash)?.view).toEqual(view);
  });

  it('rejects junk', () => {
    expect(decodeShare('')).toBeNull();
    expect(decodeShare('#t=abc')).toBeNull();
    expect(decodeShare('#t=now&v=sun,-1,0,0')?.view).toBeNull();
    expect(decodeShare('#t=now&v=sun,1,x,0')?.view).toBeNull();
  });
});

/**
 * Watching the galaxy turn: lap counter and the two ways of looking.
 */

import { useStore } from 'zustand';
import { KILOPARSEC } from '@/core/units';
import { bornYears } from '@/content/lifetimes';
import type { AppStore } from '@/state/store';
import { useDisplayTime } from '@/ui/useDisplayTime';
import { orbitYears } from './motion';
import './motion.css';

/** The Sun's distance from the galactic centre. */
const SUN_RADIUS_M = 8.2 * KILOPARSEC;

export function MotionHud({ store }: { store: AppStore }) {
  const watching = useStore(store, (s) => s.galaxyMotion);
  const follow = useStore(store, (s) => s.followSun);
  const playing = useStore(store, (s) => s.playing);
  const time = useDisplayTime(store, 8);
  if (!watching) return null;

  const age = store.getState().cosmology.ageYears;
  const born = bornYears('sun', age);
  const lap = orbitYears(SUN_RADIUS_M);
  const done = Math.max(0, time.years - born) / lap;
  const total = (age - born) / lap;
  const s = store.getState();

  return (
    <section className="motion-hud" aria-label="The Sun's orbit">
      <p className="motion-title">The Sun’s orbit</p>
      <p className="motion-lap">
        {time.years < born
          ? 'The Sun has not formed yet'
          : `Lap ${done.toFixed(1)} of ${total.toFixed(1)}`}
      </p>
      <p className="motion-note">
        One lap ≈ {Math.round(lap / 1e6)} million years. Modelled: a simple circle, spiral arms
        turning as a pattern.
      </p>
      <div className="motion-row">
        <button type="button" className="motion-btn" onClick={() => s.togglePlaying()}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className="motion-btn"
          aria-pressed={follow}
          onClick={() => s.setFollowSun(!follow)}
        >
          Follow the Sun
        </button>
        <button type="button" className="motion-btn" onClick={() => s.stopGalaxyMotion()}>
          Close
        </button>
      </div>
    </section>
  );
}

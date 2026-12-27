/**
 * Calendar controls, shown near the Sun: pick a date and watch the planets move.
 */

import { useStore } from 'zustand';
import type { AppStore } from '@/state/store';
import { CALENDAR_YEARS } from '@/state/store';
import { useDisplayTime } from '@/ui/useDisplayTime';
import { AU } from '@/core/units';
import { ACCURATE_YEARS } from './ephemeris';
import './solar.css';

const DAY = 86400;
const SPEEDS = [
  { label: '1 hour / s', value: 3600 },
  { label: '1 day / s', value: DAY },
  { label: '10 days / s', value: 10 * DAY },
  { label: '1 month / s', value: 30.44 * DAY },
  { label: '1 year / s', value: 365.25 * DAY },
];

export function SolarClock({ store }: { store: AppStore }) {
  const near = useStore(
    store,
    (s) =>
      s.tourChapter === null &&
      s.stats.cameraDistance > 0 &&
      s.stats.nearSolar !== null &&
      s.stats.nearSolar < 200 * AU,
  );
  const playing = useStore(store, (s) => s.playing && s.calendar !== null);
  const speed = useStore(store, (s) => s.calendar ?? DAY);
  const time = useDisplayTime(store, 10);
  const ms = time.toUnixMs();
  const year = new Date(ms).getUTCFullYear();
  // outside the calendar (deep time) the timeline is the clock
  if (!near || !(year >= CALENDAR_YEARS[0] && year <= CALENDAR_YEARS[1])) return null;
  const date = new Date(ms).toISOString().slice(0, 10);
  const s = store.getState();
  return (
    <div className="solar-clock" role="group" aria-label="Solar System calendar">
      <input
        type="date"
        aria-label="Date"
        value={date}
        min={`${CALENDAR_YEARS[0]}-01-01`}
        max={`${CALENDAR_YEARS[1]}-12-31`}
        onChange={(e) => {
          if (e.target.value) s.setDate(Date.parse(`${e.target.value}T12:00:00Z`));
        }}
      />
      <button type="button" onClick={() => (playing ? s.stopCalendar() : s.playCalendar(speed))}>
        {playing ? 'Pause' : 'Play'}
      </button>
      <select
        aria-label="Speed"
        value={speed}
        onChange={(e) => s.playCalendar(Number(e.target.value))}
      >
        {SPEEDS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <button type="button" onClick={() => s.setDate(Date.now())}>
        Now
      </button>
      {(year < ACCURATE_YEARS[0] || year > ACCURATE_YEARS[1]) && (
        <small>Outside 1800–2050 planet positions are rough</small>
      )}
    </div>
  );
}

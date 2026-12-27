/** Voyage instruments: radar, destinations, boost travel and the way out. */

import { useState } from 'react';
import { useStore } from 'zustand';
import { AU, LIGHT_YEAR, SPEED_OF_LIGHT } from '@/core/units';
import type { AppStore, Contact } from '@/state/store';
import { SHIPS } from './ship';
import './voyage.css';

/** Distance as light would cover it: honest, and readable at every scale. */
export function lightTime(metres: number): string {
  const seconds = metres / SPEED_OF_LIGHT;
  const years = metres / LIGHT_YEAR;
  if (seconds < 120) return `${seconds.toFixed(0)} light-seconds`;
  if (metres < 100 * AU) return `${(seconds / 60).toFixed(0)} light-minutes`;
  if (years < 0.1) return `${(years * 365.25).toFixed(1)} light-days`;
  const big = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
  return `${big.format(years)} light-years`;
}

function speedInC(c: number): string {
  if (c < 100) return c.toFixed(c < 0.01 ? 4 : 2);
  return new Intl.NumberFormat('en', { notation: 'compact', compactDisplay: 'long' }).format(c);
}

/** Radar radius, 0…1: logarithmic from 1 AU to 100 million light-years. */
function radius(metres: number): number {
  const lo = Math.log10(AU);
  const hi = Math.log10(1e8 * LIGHT_YEAR);
  return Math.min(1, Math.max(0.12, (Math.log10(Math.max(metres, 1)) - lo) / (hi - lo)));
}

function Radar({ contacts, target }: { contacts: Contact[]; target: string | null }) {
  return (
    <svg className="voy-radar" viewBox="-52 -52 104 104" aria-hidden>
      <circle r="50" />
      <circle r="33" />
      <circle r="17" />
      <path d="M0 -50V0" />
      <path className="voy-ship" d="M0 -5 3 4 -3 4Z" />
      {contacts.map((c) => (
        <circle
          key={c.id}
          className={c.id === target ? 'voy-blip is-target' : 'voy-blip'}
          cx={48 * radius(c.distance) * Math.sin(c.bearing)}
          cy={-48 * radius(c.distance) * Math.cos(c.bearing)}
          r={c.id === target ? 3 : 1.8}
        />
      ))}
    </svg>
  );
}

export function VoyageHud({ store }: { store: AppStore }) {
  const contacts = useStore(store, (s) => s.contacts);
  const mode = useStore(store, (s) => s.stats.navMode);
  const speed = useStore(store, (s) => s.stats.cameraSpeed);
  const [target, setTarget] = useState<string | null>(null);
  const goal = contacts.find((c) => c.id === target);
  const boosting = mode === 'flight' && goal;
  const c = speed / SPEED_OF_LIGHT;
  const ship = useStore(store, (s) => s.shipModel);

  return (
    <aside className="voy" aria-label="Voyage instruments">
      <div className="voy-status" role="status">
        <p className="voy-title">
          {boosting ? `Boosting to ${goal.label}` : goal ? goal.label : 'Voyage'}
        </p>
        <p>{goal ? lightTime(goal.distance) : 'Pick a destination'}</p>
      </div>
      <div className="voy-ships" role="group" aria-label="Choose your ship">
        {SHIPS.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={m.id === ship}
            onClick={() => store.getState().setShipModel(m.id)}
          >
            {m.name}
          </button>
        ))}
      </div>
      <div className="voy-side">
        <Radar contacts={contacts} target={target} />
        <ul>
          {contacts.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                aria-pressed={t.id === target}
                onClick={() => {
                  setTarget(t.id);
                  store.getState().sendNav({ type: 'flyTo', id: t.id });
                }}
              >
                <span>{t.label}</span>
                <small>{lightTime(t.distance)}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="voy-foot">
        <p>
          <b>{speedInC(c)} c</b>
          {c > 1 ? ' faster than light: fiction' : ''}
        </p>
        <p className="voy-keys">W A S D fly · Q E up and down · Shift thrust · drag to look</p>
        <p>The ship and boost travel are fiction. Positions are a small rounded sample.</p>
        <button type="button" onClick={() => store.getState().stopVoyage()}>
          Leave Voyage (Esc)
        </button>
      </div>
    </aside>
  );
}

/**
 * Main-screen layout shell (Phase 2.3, Direction "Telemetry").
 *
 * Regions: instrument frame + reticle · top bar (identity, live status, search
 * trigger) · telemetry column (live cosmic state) · object panel slot (2.6) ·
 * timeline slot (2.4). The 3D view underneath stays interactive: the shell is
 * pointer-transparent except for its controls and panels.
 */

import { useEffect, useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { formatDistance, fmt } from '@/core/units';
import { buildEpochs } from '@/content/epochs';
import { currentEpoch } from '@/content/currentEpoch';
import { SAMPLE_OBJECTS } from '@/content/objects';
import { PROVENANCE_LABEL } from '@/layers/Layer';
import type { AppStore } from '@/state/store';
import { cosmicTimeParts, sci } from '../format';
import './shell.css';
import { Timeline } from '../timeline/Timeline';
import { SearchPalette } from '../search/SearchPalette';
import { useDisplayTime } from '../useDisplayTime';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLInputElement ||
  t instanceof HTMLTextAreaElement ||
  t instanceof HTMLSelectElement;

export function Shell({ store }: { store: AppStore }) {
  const [searchOpen, setSearchOpen] = useState(false);

  // "/" or Ctrl/⌘+K opens search from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !isTyping(e.target))) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="shell">
      <ShellFrame />
      <TopBar store={store} onSearch={() => setSearchOpen(true)} />
      <TelemetryColumn store={store} />
      <SelectionStub store={store} />
      <div className="shell-timeline">
        <Timeline store={store} />
      </div>
      {searchOpen && <SearchPalette store={store} onClose={() => setSearchOpen(false)} />}
    </div>
  );
}

/** Temporary selection readout until the info panel lands (step 2.6). */
function SelectionStub({ store }: { store: AppStore }) {
  const id = useStore(store, (s) => s.selectedId);
  const obj = SAMPLE_OBJECTS.find((o) => o.id === id);
  if (!obj) return null;
  return (
    <aside className="shell-selection" aria-label="Selected object">
      <p className="shell-label">Selected</p>
      <p className="shell-selection-name">{obj.name}</p>
      <p className="shell-selection-note">{obj.typeLabel} · details panel arrives in step 2.6</p>
      <button
        type="button"
        className="shell-selection-clear"
        onClick={() => store.getState().select(null)}
      >
        Clear
      </button>
    </aside>
  );
}

function ShellFrame() {
  return (
    <div className="shell-frame" aria-hidden>
      <span className="shell-corner shell-c-tl" />
      <span className="shell-corner shell-c-tr" />
      <span className="shell-corner shell-c-bl" />
      <span className="shell-corner shell-c-br" />
      <span className="shell-reticle" />
    </div>
  );
}

function TopBar({ store, onSearch }: { store: AppStore; onSearch: () => void }) {
  const playing = useStore(store, (s) => s.playing);
  const frame = useStore(store, (s) => s.stats.cameraFrame);
  return (
    <header className="shell-top">
      <div className="shell-brand">
        <span className="shell-logo" aria-hidden>
          UTT
        </span>
        <div>
          <h1>Universe Through Time</h1>
          <p className="shell-status">
            <i className={playing ? 'is-live' : undefined} aria-hidden />
            {playing ? 'Playing' : 'Paused'}
            {frame && <span> · frame {frame}</span>}
          </p>
        </div>
      </div>
      <button
        className="shell-search"
        type="button"
        aria-keyshortcuts="/ Control+K"
        aria-haspopup="dialog"
        title="Search (/ or Ctrl+K)"
        onClick={onSearch}
      >
        <span className="shell-search-icon" aria-hidden>
          ⌕
        </span>
        <span className="shell-search-text">Query object or epoch</span>
        <kbd>Ctrl K</kbd>
      </button>
    </header>
  );
}

function TelemetryColumn({ store }: { store: AppStore }) {
  const time = useDisplayTime(store);
  const range = useStore(store, (s) => s.stats.cameraDistance);
  const { cosmology, timeMax } = store.getState();
  const epochs = useMemo(() => buildEpochs(cosmology, timeMax.sinceBigBangS), [cosmology, timeMax]);

  const st = cosmology.stateAtSeconds(time.sinceBigBangS);
  const t = cosmicTimeParts(time.years, 3);
  const z = Math.abs(st.redshift) < 1e-6 ? 0 : st.redshift;
  const phase = currentEpoch(epochs, time.sinceBigBangS);

  return (
    <section className="shell-telemetry" aria-label="Current cosmic state">
      <p className="shell-label">Cosmic time</p>
      <p className="shell-hero" aria-live="off">
        <span className="shell-hero-prefix">T+</span>
        {sci(t.value)}
        <span className="shell-hero-unit">{t.unit}</span>
      </p>
      <dl className="shell-grid">
        <div>
          <dt>Redshift z</dt>
          <dd>{sci(fmt(z, 4))}</dd>
        </div>
        <div>
          <dt>T cmb</dt>
          <dd>
            {sci(fmt(st.temperatureK, 4))}
            <small> K</small>
          </dd>
        </div>
        <div>
          <dt>Scale a</dt>
          <dd>{sci(fmt(st.scaleFactor, 4))}</dd>
        </div>
        <div>
          <dt>H(z)</dt>
          <dd>
            {sci(fmt(st.hubbleKmSMpc, 4))}
            <small> km/s/Mpc</small>
          </dd>
        </div>
        <div className="is-wide">
          <dt>Range</dt>
          <dd>{range > 0 ? formatDistance(range) : '—'}</dd>
        </div>
      </dl>
      {phase && (
        <div className="shell-phase">
          <p className="shell-label">
            {phase.relation === 'within' || phase.epoch.id === 'today' ? 'Phase' : 'Since'}
          </p>
          <p className="shell-phase-name">{phase.epoch.label}</p>
          <p className="shell-phase-note">
            <span className="shell-chip">{PROVENANCE_LABEL[phase.epoch.provenance]}</span>
            {phase.epoch.uncertain && <span className="shell-chip">Uncertain</span>}
            <span>{phase.epoch.basis}</span>
          </p>
        </div>
      )}
    </section>
  );
}

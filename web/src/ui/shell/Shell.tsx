/**
 * Main-screen layout shell (Phase 2.3, Direction "Telemetry").
 *
 * Regions: instrument frame + reticle · top bar (identity, live status, search
 * trigger) · telemetry column (live cosmic state) · object panel slot (2.6) ·
 * timeline slot (2.4). The 3D view underneath stays interactive: the shell is
 * pointer-transparent except for its controls and panels.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { formatDistance, formatSpeed, fmt } from '@/core/units';
import { buildEpochs } from '@/content/epochs';
import { currentEpoch } from '@/content/currentEpoch';
import { PROVENANCE_LABEL } from '@/layers/Layer';
import type { AppStore } from '@/state/store';
import type { QualityMode } from '@/engine/quality';
import { cosmicTimeParts, sci } from '../format';
import './shell.css';
import { Timeline } from '../timeline/Timeline';
import { EraCaption } from '../caption/EraCaption';
import { Landing } from '../public/Landing';
import { PublicControls } from '../public/PublicControls';
import { decodeShare } from '@/share/share';
import { VoyageHud } from '@/voyage/VoyageHud';
import { SolarClock } from '@/solar/SolarClock';
import { MotionHud } from '@/galaxy/MotionHud';
import { SearchPalette } from '../search/SearchPalette';
import { InfoPanel } from '../panel/InfoPanel';
import { ShortcutsHelp } from '../help/ShortcutsHelp';
import { matchShortcut, stepRate, type KeyLike } from '../shortcuts';
import { useDisplayTime } from '../useDisplayTime';
import { useIdle } from '../useIdle';

const IDLE_MS = 5000;
const NAV_MODE_LABEL = { orbit: 'orbit', fly: 'free fly', flight: 'in flight' } as const;
const AUTO_HIDE_KEY = 'utt.autoHide';
const QUALITY_KEY = 'utt.quality';

function targetKind(t: EventTarget | null): KeyLike['targetKind'] {
  if (
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement ||
    (t instanceof HTMLElement && t.isContentEditable)
  ) {
    return 'text';
  }
  return t instanceof HTMLButtonElement ? 'button' : 'other';
}

/** Per-viewer preference (browser storage may be unavailable: default on). */
function readAutoHide(): boolean {
  try {
    return localStorage.getItem(AUTO_HIDE_KEY) !== 'off';
  } catch {
    return true;
  }
}
function writeAutoHide(on: boolean): void {
  try {
    localStorage.setItem(AUTO_HIDE_KEY, on ? 'on' : 'off');
  } catch {
    // non-essential preference
  }
}

/** Per-viewer quality override (Phase 3.5); null = not set, use auto. */
function readQuality(): QualityMode | null {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    return v === 'auto' || v === 'high' || v === 'medium' || v === 'low' ? v : null;
  } catch {
    return null;
  }
}
function writeQuality(q: QualityMode): void {
  try {
    localStorage.setItem(QUALITY_KEY, q);
  } catch {
    // non-essential preference
  }
}

export function Shell({ store }: { store: AppStore }) {
  // a plain visit shows the landing page; share links and test views skip it
  const [landing, setLanding] = useState(() => !location.hash && !location.search);
  useEffect(() => store.getState().setDrift(landing), [store, landing]);
  // ?record: the journey alone, without controls, for screen recording
  const [record] = useState(() => new URLSearchParams(location.search).has('record'));
  useEffect(() => {
    if (!record) return;
    // a moment for the engine to start and for the recorder to be ready
    const timer = setTimeout(() => store.getState().startTour(), 2000);
    return () => clearTimeout(timer);
  }, [store, record]);
  const [searchOpen, setSearchOpen] = useState(false);
  const voyage = useStore(store, (s) => s.voyage);
  // ?voyage opens straight into the ship
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('voyage')) return;
    const timer = setTimeout(() => store.getState().startVoyage());
    return () => clearTimeout(timer);
  }, [store]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cinema, setCinema] = useState(false);
  const [autoHide, setAutoHide] = useState(readAutoHide);
  const qualityMode = useStore(store, (s) => s.qualityMode);
  const chromeRef = useRef<HTMLDivElement>(null);

  // restore the viewer's quality override once (the engine follows the store)
  useEffect(() => {
    const saved = readQuality();
    if (saved) store.getState().setQualityMode(saved);
  }, [store]);

  // Idle auto-hide: never while a dialog is open or the pointer rests on the UI.
  const idle = useIdle(IDLE_MS, autoHide && !cinema, () => {
    if (searchOpen || helpOpen || landing || store.getState().tourChapter !== null) return true;
    return !!chromeRef.current?.querySelector(
      '.shell-top:hover, .shell-telemetry:hover, .ip:hover, .shell-timeline:hover, .pub-controls:hover, .tour-bar:hover',
    );
  });

  // hide the mouse cursor (and the 3D markers) together with the interface
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('hide-cursor', idle || cinema);
    root.classList.toggle('is-cinema-root', cinema);
    return () => root.classList.remove('hide-cursor', 'is-cinema-root');
  }, [idle, cinema]);

  // open a share link: time first, then the place
  useEffect(() => {
    const open = () => {
      const shared = decodeShare(location.hash);
      if (!shared) return;
      const s = store.getState();
      if (shared.years === null) s.setTime(s.timeMax);
      else s.setTimeYears(shared.years);
      if (shared.view) s.sendNav({ type: 'view', ...shared.view });
    };
    // after the engine (created in the parent's effect) is listening
    const timer = setTimeout(open);
    window.addEventListener('hashchange', open);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('hashchange', open);
    };
  }, [store]);

  // global shortcuts (definitions in ../shortcuts.ts)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // handled by a focused component (palette, dialog)
      if (e.key === 'Escape' && store.getState().tourChapter !== null) {
        store.getState().stopTour();
        return;
      }
      if (landing) return;
      if (e.key === 'Escape' && store.getState().voyage) {
        store.getState().stopVoyage();
        return;
      }
      const action = matchShortcut({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        targetKind: targetKind(e.target),
      });
      if (!action) return;
      if ((searchOpen || helpOpen) && action !== 'search') return; // dialogs own the keyboard
      const s = store.getState();
      e.preventDefault();
      switch (action) {
        case 'search':
          setHelpOpen(false);
          setSearchOpen(true);
          break;
        case 'help':
          setHelpOpen(true);
          break;
        case 'playPause':
          s.togglePlaying();
          break;
        case 'reverse':
          s.reverse();
          break;
        case 'slower':
          s.setRate(stepRate(s.rate, -1));
          break;
        case 'faster':
          s.setRate(stepRate(s.rate, 1));
          break;
        case 'focusTimeline':
          setCinema(false);
          chromeRef.current?.querySelector<HTMLElement>('.tl-slider')?.focus();
          break;
        case 'cinema':
          setCinema((c) => !c);
          break;
        case 'escape':
          if (cinema) setCinema(false);
          else if (s.selectedId !== null) s.select(null);
          break;
        case 'back':
          s.sendNav({ type: 'back' });
          break;
        case 'home':
          s.sendNav({ type: 'home' });
          break;
        case 'flyMode':
          s.sendNav({ type: 'toggleFly' });
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen, helpOpen, cinema, landing, store]);

  return (
    <div
      className={`shell${idle && !record ? ' is-idle' : ''}${cinema ? ' is-cinema' : ''}${record ? ' is-record' : ''}${voyage ? ' is-voyage' : ''}`}
    >
      <div ref={chromeRef} className="shell-chrome" inert={cinema}>
        <ShellFrame />
        <TopBar
          store={store}
          onDashboard={() => {
            const s = store.getState();
            s.stopTour();
            s.select(null);
            setSearchOpen(false);
            setHelpOpen(false);
            setLanding(true);
          }}
          onSearch={() => setSearchOpen(true)}
          onHelp={() => setHelpOpen(true)}
        />
        <TelemetryColumn store={store} />
        <InfoPanel store={store} />
        <EraCaption store={store} />
        <PublicControls store={store} />
        <div className="shell-timeline">
          <Timeline store={store} />
        </div>
      </div>
      {cinema && (
        <p className="shell-cinema-hint" role="status">
          Cinema mode · press <kbd>C</kbd> or <kbd>Esc</kbd> to show the interface
        </p>
      )}
      {voyage && <VoyageHud store={store} />}
      <SolarClock store={store} />
      <MotionHud store={store} />
      {landing && (
        <Landing
          onVoyage={() => {
            setLanding(false);
            store.getState().startVoyage();
          }}
          onJourney={() => {
            setLanding(false);
            store.getState().startTour();
          }}
          onExplore={() => setLanding(false)}
        />
      )}
      {searchOpen && <SearchPalette store={store} onClose={() => setSearchOpen(false)} />}
      {helpOpen && (
        <ShortcutsHelp
          onClose={() => setHelpOpen(false)}
          autoHide={autoHide}
          onAutoHide={(v) => {
            setAutoHide(v);
            writeAutoHide(v);
          }}
          quality={qualityMode}
          onQuality={(q) => {
            store.getState().setQualityMode(q);
            writeQuality(q);
          }}
        />
      )}
    </div>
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

export function TopBar({
  store,
  onSearch,
  onHelp,
  onDashboard,
}: {
  store: AppStore;
  onDashboard: () => void;
  onSearch: () => void;
  onHelp: () => void;
}) {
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
        <button className="shell-home" type="button" onClick={onDashboard}>
          <span aria-hidden>←</span> <span className="shell-home-text">Dashboard</span>
        </button>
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
      <button
        className="shell-help"
        type="button"
        aria-label="Keyboard shortcuts"
        aria-keyshortcuts="?"
        aria-haspopup="dialog"
        title="Keyboard shortcuts (?)"
        onClick={onHelp}
      >
        ?
      </button>
    </header>
  );
}

export function TelemetryColumn({ store }: { store: AppStore }) {
  const time = useDisplayTime(store);
  const range = useStore(store, (s) => s.stats.cameraDistance);
  const rangeTo = useStore(store, (s) => s.stats.nearestLabel);
  const speed = useStore(store, (s) => s.stats.cameraSpeed);
  const navMode = useStore(store, (s) => s.stats.navMode);
  const { cosmology, timeMax } = store.getState();
  const epochs = useMemo(() => buildEpochs(cosmology, timeMax.sinceBigBangS), [cosmology, timeMax]);

  const st = cosmology.stateAtSeconds(time.sinceBigBangS);
  const t = cosmicTimeParts(time.years, 3);
  const z = Math.abs(st.redshift) < 1e-6 ? 0 : st.redshift;
  const phase = currentEpoch(epochs, time.sinceBigBangS);

  return (
    <section className="shell-telemetry" aria-label="Current cosmic state">
      <p className="shell-label">Cosmic time</p>
      <p className={`shell-hero${sci(t.value).length > 5 ? ' is-long' : ''}`} aria-live="off">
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
          <dt>Range{rangeTo && <> · {rangeTo}</>}</dt>
          <dd>{range > 0 ? formatDistance(range) : '—'}</dd>
        </div>
        <div className="is-wide">
          <dt>Speed · {NAV_MODE_LABEL[navMode]}</dt>
          <dd>{speed > 1e-9 ? formatSpeed(speed) : '—'}</dd>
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

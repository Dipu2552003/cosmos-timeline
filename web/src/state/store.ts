/**
 * Shared application state. A vanilla Zustand store: the engine reads/writes it
 * imperatively every frame; React components subscribe with selectors.
 *
 * Note: `time` changes every frame while playing, so components that subscribe to
 * it re-render every frame. Keep such components small (timeline readouts only).
 */

import { createStore } from 'zustand/vanilla';
import { referenceCosmology, type Cosmology } from '@/core/cosmology';
import { CosmicTime } from '@/core/time';
import { createTrack, defaultSegments } from '@/ui/timeline/track';
import type { SharedView } from '@/share/share';
import type { ShipId } from '@/voyage/ship';
import type { LayerStatus } from '@/layers/LayerRegistry';
import type { QualityMode, QualityTier } from '@/engine/quality';
import type { DepthMode, PipelineToggles } from '@/render/Pipeline';
import type { NavCommand, NavMode } from '@/nav/types';

/** Earliest represented instant: 1e-36 s after the Big Bang (by convention; see SCIENCE_NOTES). */
export const EARLIEST_SECONDS = 1e-36;
/** Real seconds for the default playback to cover the whole history. */
export const JOURNEY_SECONDS = 90;

/** The calendar reaches past "today" so the planets can be watched ahead. */
export const CALENDAR_YEARS: readonly [number, number] = [1800, 2100];

export interface Contact {
  id: string;
  label: string;
  /** Metres from the ship. */
  distance: number;
  /** Radians from dead ahead, positive to the right. */
  bearing: number;
}

export interface EngineStats {
  fps: number;
  frameMs: number;
  cameraFrame: string;
  cameraDistance: number;
  floatingOriginError: number;
  naiveGlobalError: number;
  /** Camera distance to the precision probe vertex, metres. */
  probeDistance: number;
  layers: LayerStatus[];
  /** Last error caught in the frame loop (rendering continues). */
  loopError: string | null;
  /** Depth strategy the GPU got (reversed-Z, logarithmic or standard). */
  depthMode: DepthMode | null;
  /** Active quality tier (auto-selected or forced). */
  qualityTier: QualityTier;
  /** Navigation (Phase 4). */
  navMode: NavMode;
  /** Camera speed, m/s. */
  cameraSpeed: number;
  /** Nearest target and distance to its surface (metres), or null. */
  nearestLabel: string | null;
  nearestDistance: number;
  /** Camera distance to the Sun, metres (null in scenes without one). */
  nearSolar: number | null;
  /** Id of the orbited / flown-to target, or null. */
  focusId: string | null;
  /** Last camera frame switch, e.g. "sun → galaxy" (diagnostics). */
  lastReparent: string | null;
  reparentCount: number;
  canGoBack: boolean;
}

export interface StoreOptions {
  cosmology?: Cosmology;
  /** "Now" as UTC Unix ms — the end of the timeline. Defaults to the load time. */
  presentUnixMs?: number;
}

export interface AppState {
  readonly cosmology: Cosmology;
  readonly timeMin: CosmicTime;
  readonly timeMax: CosmicTime;
  time: CosmicTime;
  playing: boolean;
  /** Playback rate in simulated seconds per real second (negative = backwards). */
  rate: number;
  /** Even speed along the timeline track (the default); `rate` then only gives direction. */
  journey: boolean;
  setJourney(): void;
  /** Shown while the camera stands in for something that does not exist yet. */
  regionNotice: string | null;
  setRegionNotice(n: string | null): void;
  stats: EngineStats;
  /** Voyage mode: the ship is shown and the instruments are its own. */
  voyage: boolean;
  startVoyage(): void;
  /** Which ship design is flown. */
  shipModel: ShipId;
  setShipModel(id: ShipId): void;
  stopVoyage(): void;
  /** What is around the ship (only while in Voyage). */
  contacts: Contact[];
  setContacts(c: Contact[]): void;
  /** Watching the Milky Way turn (orbit lines shown). */
  galaxyMotion: boolean;
  /** While watching: the camera rides with the Sun instead of the galaxy. */
  followSun: boolean;
  watchGalaxy(): void;
  setFollowSun(follow: boolean): void;
  stopGalaxyMotion(): void;
  /** Guided journey: current chapter, or null when not running. */
  tourChapter: number | null;
  startTour(): void;
  stopTour(): void;
  /** The camera turns slowly by itself (behind the landing page). */
  drift: boolean;
  setDrift(on: boolean): void;
  setTourChapter(i: number): void;
  /** Set by the engine: the view to put in a share link. */
  captureView: (() => SharedView | null) | null;
  setCaptureView(f: (() => SharedView | null) | null): void;
  /** Navigation request; `seq` increases on every request so repeats are seen. */
  presetRequest: { id: string; seq: number } | null;
  /** Id of the selected object (search, picking), or null. */
  selectedId: string | null;
  /** Navigation request; `seq` increases on every request so repeats are seen. */
  navCommand: (NavCommand & { seq: number }) | null;
  /** Ids of objects the camera can fly to (set by the engine from the scene). */
  navTargets: readonly string[];

  setTime(t: CosmicTime): void;
  /** Set time from years since the Big Bang (ignored if not finite). */
  setTimeYears(years: number): void;
  setPlaying(p: boolean): void;
  togglePlaying(): void;
  setRate(secondsPerSecond: number): void;
  /** Calendar playback: simulated seconds per real second, or null when not in use. */
  calendar: number | null;
  /** Jump to a date (within CALENDAR_YEARS, so it may be in the future). */
  setDate(unixMs: number): void;
  playCalendar(secondsPerSecond: number): void;
  stopCalendar(): void;
  reverse(): void;
  /** Advance the clock by dt real seconds (called by the engine). */
  tick(dt: number): void;
  requestPreset(id: string): void;
  select(id: string | null): void;
  sendNav(cmd: NavCommand): void;
  setNavTargets(ids: readonly string[]): void;
  setStats(s: EngineStats): void;
  /** Quality: automatic (governor) or a forced tier. */
  qualityMode: QualityMode;
  setQualityMode(m: QualityMode): void;
  /** Pipeline stage toggles for comparison in the dev panel. */
  renderToggles: PipelineToggles;
  setRenderToggles(t: Partial<PipelineToggles>): void;
}

function savedShip(): ShipId {
  try {
    return localStorage.getItem('utt.ship') === 'orb' ? 'orb' : 'hauler';
  } catch {
    return 'hauler';
  }
}

/** Ten million years each second: the Sun takes about 22 s a lap. */
const MOTION_RATE = 1e7 * 365.25 * 86400;
/** Watching starts this far in the past. */
const MOTION_SPAN = 1e9 * 365.25 * 86400;
/** Looking almost straight down on the disc. */
const galaxyView = (frame: 'galaxy' | 'sun') =>
  ({ type: 'view', frame, distance: 1.5e21, yaw: 0, pitch: 1.45 }) as const;

export const createAppStore = (opts: StoreOptions = {}) => {
  const cosmology = opts.cosmology ?? referenceCosmology;
  const age = cosmology.ageSeconds;
  const timeMin = CosmicTime.fromSinceBigBang(EARLIEST_SECONDS, age);
  const timeMax = CosmicTime.fromUnixMs(opts.presentUnixMs ?? Date.now(), age);
  const clamp = (t: CosmicTime) => t.clamp(timeMin, timeMax);
  const calMin = CosmicTime.fromUnixMs(Date.UTC(CALENDAR_YEARS[0], 0, 1), age);
  const calMax = CosmicTime.fromUnixMs(Date.UTC(CALENDAR_YEARS[1], 11, 31), age);
  let seq = 0;
  const track = createTrack(defaultSegments(timeMax.sinceBigBangS));

  return createStore<AppState>()((set, get) => ({
    cosmology,
    timeMin,
    timeMax,
    time: timeMax,
    playing: false,
    rate: 1e8 * 365.25 * 86400, // 100 Myr per second
    journey: true,
    calendar: null,
    galaxyMotion: false,
    followSun: false,
    watchGalaxy: () => {
      set({
        galaxyMotion: true,
        followSun: false,
        selectedId: null,
        tourChapter: null,
        voyage: false,
        calendar: null,
        journey: false,
        rate: MOTION_RATE,
        time: clamp(timeMax.add(-MOTION_SPAN)),
        playing: true,
        navCommand: { ...galaxyView('galaxy'), seq: ++seq },
      });
    },
    setFollowSun: (followSun) => {
      set({ followSun, navCommand: { ...galaxyView(followSun ? 'sun' : 'galaxy'), seq: ++seq } });
    },
    stopGalaxyMotion: () => set({ galaxyMotion: false, playing: false, time: timeMax }),
    setDate: (unixMs) => {
      if (!Number.isFinite(unixMs)) return;
      set({ time: CosmicTime.fromUnixMs(unixMs, age).clamp(calMin, calMax), tourChapter: null });
    },
    playCalendar: (calendar) => {
      const t = get().time;
      // from deep time, calendar playback starts today
      const time = t.isBefore(calMin) ? timeMax : t;
      set({ calendar, time, playing: true });
    },
    stopCalendar: () => set({ calendar: null, playing: false }),
    setJourney: () => set({ journey: true, calendar: null }),
    regionNotice: null,
    setRegionNotice: (n) => set({ regionNotice: n }),
    stats: {
      fps: 0,
      frameMs: 0,
      cameraFrame: '',
      cameraDistance: 0,
      floatingOriginError: 0,
      naiveGlobalError: 0,
      probeDistance: 0,
      layers: [],
      loopError: null,
      depthMode: null,
      qualityTier: 'high',
      navMode: 'orbit',
      cameraSpeed: 0,
      nearestLabel: null,
      nearestDistance: 0,
      nearSolar: null,
      focusId: null,
      lastReparent: null,
      reparentCount: 0,
      canGoBack: false,
    },
    presetRequest: null,
    tourChapter: null,
    voyage: false,
    shipModel: savedShip(),
    setShipModel: (shipModel) => {
      try {
        localStorage.setItem('utt.ship', shipModel);
      } catch {
        // non-essential preference
      }
      set({ shipModel });
    },
    contacts: [],
    setContacts: (contacts) => set({ contacts }),
    startVoyage: () => {
      set({
        voyage: true,
        galaxyMotion: false,
        tourChapter: null,
        playing: false,
        selectedId: null,
      });
      get().setTime(get().timeMax);
      get().requestPreset('sun');
    },
    stopVoyage: () => set({ voyage: false }),
    startTour: () => set({ tourChapter: 0, galaxyMotion: false, playing: false, selectedId: null }),
    stopTour: () => set({ tourChapter: null }),
    drift: false,
    setDrift: (on) => set({ drift: on }),
    setTourChapter: (i) => set({ tourChapter: i }),
    captureView: null,
    setCaptureView: (f) => set({ captureView: f }),
    selectedId: null,
    navCommand: null,
    navTargets: [],

    setTime: (t) => set({ time: clamp(t), calendar: null }),
    setTimeYears: (years) => {
      if (!Number.isFinite(years)) return;
      const time = clamp(CosmicTime.fromYearsSinceBigBang(Math.max(0, years), age));
      set({ time, calendar: null });
    },
    setPlaying: (p) => set({ playing: p }),
    togglePlaying: () => {
      const { playing, time, rate, calendar } = get();
      if (!playing && calendar === null) {
        // restarting at an end of the timeline: jump back to the other end
        if (rate > 0 && !time.isBefore(timeMax)) set({ time: timeMin });
        if (rate < 0 && !time.isAfter(timeMin)) set({ time: timeMax });
      }
      set({ playing: !playing });
    },
    setRate: (r) => {
      if (Number.isFinite(r)) set({ rate: r, journey: false, calendar: null });
    },
    reverse: () => set({ rate: -get().rate }),
    tick: (dt) => {
      const { playing, rate, time, journey, calendar } = get();
      if (!playing) return;
      if (calendar !== null) {
        const step = calendar * dt;
        if (!Number.isFinite(step)) return;
        const t = time.add(step).clamp(calMin, calMax);
        set({ time: t, playing: t !== calMax && t !== calMin });
        return;
      }
      if (journey) {
        if (!Number.isFinite(dt)) return;
        const p = track.toPosition(time.sinceBigBangS) + (Math.sign(rate) * dt) / JOURNEY_SECONDS;
        const t =
          p >= 1
            ? timeMax
            : p <= 0
              ? timeMin
              : CosmicTime.fromSinceBigBang(track.toSeconds(p), age);
        set({ time: t, playing: p > 0 && p < 1 });
        return;
      }
      const step = rate * dt;
      if (!Number.isFinite(step)) return;
      const t = clamp(time.add(step));
      const atEnd = (rate > 0 && t === timeMax) || (rate < 0 && t === timeMin);
      set({ time: t, playing: !atEnd });
    },
    requestPreset: (id) => set({ presetRequest: { id, seq: ++seq } }),
    select: (id) => set({ selectedId: id }),
    sendNav: (cmd) => set({ navCommand: { ...cmd, seq: ++seq } }),
    setNavTargets: (ids) => set({ navTargets: ids }),
    setStats: (s) => set({ stats: s }),
    qualityMode: 'auto',
    setQualityMode: (m) => set({ qualityMode: m }),
    renderToggles: { bloom: true, toneMapping: true },
    setRenderToggles: (t) => set({ renderToggles: { ...get().renderToggles, ...t } }),
  }));
};

export type AppStore = ReturnType<typeof createAppStore>;

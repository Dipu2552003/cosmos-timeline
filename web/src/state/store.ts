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
import type { LayerStatus } from '@/layers/LayerRegistry';
import type { QualityMode, QualityTier } from '@/engine/quality';
import type { DepthMode, PipelineToggles } from '@/render/Pipeline';
import type { NavCommand, NavMode } from '@/nav/types';

/** Earliest represented instant: 1e-36 s after the Big Bang (by convention; see SCIENCE_NOTES). */
export const EARLIEST_SECONDS = 1e-36;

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
  stats: EngineStats;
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

export const createAppStore = (opts: StoreOptions = {}) => {
  const cosmology = opts.cosmology ?? referenceCosmology;
  const age = cosmology.ageSeconds;
  const timeMin = CosmicTime.fromSinceBigBang(EARLIEST_SECONDS, age);
  const timeMax = CosmicTime.fromUnixMs(opts.presentUnixMs ?? Date.now(), age);
  const clamp = (t: CosmicTime) => t.clamp(timeMin, timeMax);
  let seq = 0;

  return createStore<AppState>()((set, get) => ({
    cosmology,
    timeMin,
    timeMax,
    time: timeMax,
    playing: false,
    rate: 1e8 * 365.25 * 86400, // 100 Myr per second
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
      focusId: null,
      lastReparent: null,
      reparentCount: 0,
      canGoBack: false,
    },
    presetRequest: null,
    selectedId: null,
    navCommand: null,
    navTargets: [],

    setTime: (t) => set({ time: clamp(t) }),
    setTimeYears: (years) => {
      if (!Number.isFinite(years)) return;
      set({ time: clamp(CosmicTime.fromYearsSinceBigBang(Math.max(0, years), age)) });
    },
    setPlaying: (p) => set({ playing: p }),
    togglePlaying: () => {
      const { playing, time, rate } = get();
      if (!playing) {
        // restarting at an end of the timeline: jump back to the other end
        if (rate > 0 && !time.isBefore(timeMax)) set({ time: timeMin });
        if (rate < 0 && !time.isAfter(timeMin)) set({ time: timeMax });
      }
      set({ playing: !playing });
    },
    setRate: (r) => {
      if (Number.isFinite(r)) set({ rate: r });
    },
    reverse: () => set({ rate: -get().rate }),
    tick: (dt) => {
      const { playing, rate, time } = get();
      if (!playing) return;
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

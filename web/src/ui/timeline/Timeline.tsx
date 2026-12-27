/**
 * Timeline (Phase 2.4, zoom added in 2.4b): segmented ruler over 10⁻³⁶ s … today,
 * epoch markers, playhead, hover readout, drag/keyboard scrubbing, playback
 * controls, and a zoomable/pannable view with an overview strip.
 *
 * Zoom: wheel or trackpad pinch over the ruler (around the cursor), Shift+wheel
 * or horizontal scroll to pan, −/+/Fit buttons, keys + − 0 on the slider. While
 * playing, the view follows the playhead.
 *
 * Performance: the playhead, overview marker and slider ARIA value are updated
 * imperatively from a store subscription, so playing costs no React re-render of
 * the ruler (criterion 2.G). The ruler re-renders only when the view changes.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { useStore } from 'zustand';
import { CosmicTime } from '@/core/time';
import { JULIAN_YEAR } from '@/core/units';
import { buildEpochs, type Epoch } from '@/content/epochs';
import type { AppStore } from '@/state/store';
import { cosmicTimeParts, sci } from '../format';
import { nearestRateIndex, RATE_PRESETS, type RulerTick } from './ruler';
import { createTrack, defaultSegments, type Track } from './track';
import {
  FULL_VIEW,
  fromScreen,
  isFullView,
  panView,
  placeAt,
  span,
  toScreen,
  zoomLevel,
  zoomView,
  type View,
} from './view';
import { buildViewTicks, describeView } from './viewTicks';
import './timeline.css';

const pct = (x: number) => `${(x * 100).toFixed(3)}%`;
const clamp01 = (p: number) => Math.min(1, Math.max(0, p));
const inView = (x: number) => x >= -1e-9 && x <= 1 + 1e-9;

/** Pointer capture that never throws (e.g. for synthetic or already-released pointers). */
function capturePointer(e: PointerEvent<Element>): void {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    // capture is a convenience; dragging still works while the pointer stays inside
  }
}

/** "3.28 Gyr", "1.00 × 10⁻³⁶ s" … for seconds since the Big Bang. */
export function timeText(seconds: number): string {
  const t = cosmicTimeParts(seconds / JULIAN_YEAR, 3);
  return `${sci(t.value)} ${t.unit}`;
}

/** UTC calendar text for times near the present ("2026-11-28 14:05"). */
function calendarText(time: CosmicTime): string {
  return new Date(time.toUnixMs()).toISOString().replace('T', ' ').slice(0, 16);
}

interface PlacedEpoch extends Epoch {
  position: number;
  endPosition?: number;
}

/** Keyboard steps as fractions of the visible window. */
const STEP = 0.002;
const PAGE = 0.05;
/** Zoom factor per button press / key press. */
const ZOOM_STEP = 2;
/** Calendar readouts are used when the view spans less than this many years near today. */
const CALENDAR_SPAN_YEARS = 3000;

/** Calendar readouts when the view spans < 3000 yr and the time is within 10 kyr of today. */
function isCalendarMode(track: Track, presentS: number, v: View, time: CosmicTime): boolean {
  const spanYears = (track.toSeconds(v.end) - track.toSeconds(v.start)) / JULIAN_YEAR;
  return spanYears < CALENDAR_SPAN_YEARS && presentS - time.sinceBigBangS < 1e4 * JULIAN_YEAR;
}

export function Timeline({
  store,
  initialView = FULL_VIEW,
}: {
  store: AppStore;
  initialView?: View;
}) {
  const { cosmology, timeMin, timeMax } = store.getState();
  const presentS = timeMax.sinceBigBangS;

  const track = useMemo(() => createTrack(defaultSegments(presentS)), [presentS]);
  const epochs = useMemo<PlacedEpoch[]>(
    () =>
      buildEpochs(cosmology, presentS).map((e) => ({
        ...e,
        position: track.toPosition(e.startS),
        ...(e.endS !== undefined ? { endPosition: track.toPosition(e.endS) } : {}),
      })),
    [cosmology, presentS, track],
  );

  const playing = useStore(store, (s) => s.playing);
  const rulerRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLSpanElement>(null);
  const flagRef = useRef<HTMLSpanElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const overviewDotRef = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const resumeAfterDrag = useRef(false);

  const [view, setViewState] = useState<View>(initialView);
  const viewRef = useRef<View>(initialView);
  const setView = useCallback((v: View) => {
    viewRef.current = v;
    setViewState(v);
  }, []);

  // label spacing follows the ruler's real width (≥ ~70 px between labels)
  const [rulerWidth, setRulerWidth] = useState(1000);
  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setRulerWidth(Math.max(1, entry.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ticks = useMemo(
    () =>
      buildViewTicks(
        track,
        view,
        { presentS, ageS: cosmology.ageSeconds },
        { minSpacing: Math.max(0.075, 70 / rulerWidth) },
      ),
    [track, view, presentS, cosmology, rulerWidth],
  );

  const calendar = useCallback(
    (time: CosmicTime, v: View) => isCalendarMode(track, presentS, v, time),
    [track, presentS],
  );

  // Playhead, overview marker and slider value: updated outside React rendering.
  const applyRef = useRef<(t: CosmicTime, playing: boolean, follow: boolean) => void>(() => {});
  useEffect(() => {
    let lastLeft = '';
    let lastFlag = '';
    let lastVisible = true;
    const apply = (t: CosmicTime, isPlaying: boolean, follow: boolean) => {
      const v = viewRef.current;
      const p = track.toPosition(t.sinceBigBangS);
      const x = toScreen(p, v);
      overviewDotRef.current?.style.setProperty('left', pct(p));

      if (!inView(x)) {
        // Time moved out of view (playback or a jump): follow it. A manual
        // pan/zoom away from the playhead is respected — it just hides.
        if (follow && !draggingRef.current) {
          const rate = store.getState().rate;
          setView(isPlaying ? placeAt(v, p, rate >= 0 ? 0.1 : 0.9) : placeAt(v, p, 0.5));
          return; // the view effect re-applies
        }
        if (lastVisible) playheadRef.current?.style.setProperty('display', 'none');
        lastVisible = false;
        return;
      }
      if (!lastVisible) playheadRef.current?.style.removeProperty('display');
      lastVisible = true;

      const left = pct(x);
      if (left !== lastLeft) {
        playheadRef.current?.style.setProperty('left', left);
        lastLeft = left;
      }
      const text = calendar(t, v) ? calendarText(t) : `T+${timeText(t.sinceBigBangS)}`;
      if (text !== lastFlag && flagRef.current) {
        flagRef.current.textContent = text;
        lastFlag = text;
      }
      // near the right edge, the flag hangs to the left of the playhead
      flagRef.current?.classList.toggle('is-end', x > 0.85);

      const r = sliderRef.current;
      if (r && !isPlaying) {
        r.setAttribute('aria-valuenow', String(Math.round(p * 1000)));
        r.setAttribute(
          'aria-valuetext',
          calendar(t, v)
            ? `${calendarText(t)} UTC`
            : `${timeText(t.sinceBigBangS)} after the Big Bang`,
        );
      }
    };
    applyRef.current = apply;
    const s0 = store.getState();
    apply(s0.time, s0.playing, true);
    return store.subscribe((s, prev) => {
      if (s.time !== prev.time || s.playing !== prev.playing) {
        apply(s.time, s.playing, s.time !== prev.time);
      }
    });
  }, [store, track, setView, calendar]);

  // re-place the playhead whenever the view changes (no follow: the user moved the view)
  useEffect(() => {
    const s = store.getState();
    applyRef.current(s.time, s.playing, false);
  }, [view, store]);

  // wheel zoom / pan (non-passive listener so the page doesn't scroll)
  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      const scale = e.deltaMode === 1 ? 33 : 1;
      const dx = (e.shiftKey ? e.deltaY : e.deltaX) * scale;
      const dy = e.shiftKey ? 0 : e.deltaY * scale;
      if (Math.abs(dx) > Math.abs(dy)) {
        setView(panView(v, (dx / r.width) * span(v)));
        return;
      }
      const anchor = fromScreen(clamp01((e.clientX - r.left) / r.width), v);
      const k = e.ctrlKey ? 0.01 : 0.0015; // ctrl = trackpad pinch
      setView(zoomView(v, anchor, Math.exp(-dy * k)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setView]);

  const seek = (p: number) => {
    const q = clamp01(p);
    const t =
      q <= 0
        ? timeMin
        : q >= 1
          ? timeMax
          : CosmicTime.fromSinceBigBang(track.toSeconds(q), cosmology.ageSeconds);
    store.getState().setTime(t);
  };

  const screenX = (e: PointerEvent) => {
    const r = rulerRef.current!.getBoundingClientRect();
    return clamp01((e.clientX - r.left) / r.width);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    capturePointer(e);
    sliderRef.current?.focus({ preventScroll: true });
    resumeAfterDrag.current = store.getState().playing;
    store.getState().setPlaying(false);
    draggingRef.current = true;
    setDragging(true);
    seek(fromScreen(screenX(e), viewRef.current));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const x = screenX(e);
    setHover(x);
    if (draggingRef.current) seek(fromScreen(x, viewRef.current));
  };
  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    if (resumeAfterDrag.current) store.getState().setPlaying(true);
  };

  /** Zoom around the playhead if visible, otherwise around the centre. */
  const zoomBy = (factor: number) => {
    const v = viewRef.current;
    const p = track.toPosition(store.getState().time.sinceBigBangS);
    setView(zoomView(v, inView(toScreen(p, v)) ? p : fromScreen(0.5, v), factor));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const zoomKeys: Record<string, () => void> = {
      '+': () => zoomBy(ZOOM_STEP),
      '=': () => zoomBy(ZOOM_STEP),
      '-': () => zoomBy(1 / ZOOM_STEP),
      _: () => zoomBy(1 / ZOOM_STEP),
      '0': () => setView(FULL_VIEW),
    };
    const z = zoomKeys[e.key];
    if (z) {
      e.preventDefault();
      z();
      return;
    }
    const w = span(viewRef.current);
    const p = track.toPosition(store.getState().time.sinceBigBangS);
    const fine = (e.shiftKey ? STEP / 10 : STEP) * w;
    const next: Record<string, number> = {
      ArrowLeft: p - fine,
      ArrowDown: p - fine,
      ArrowRight: p + fine,
      ArrowUp: p + fine,
      PageDown: p - PAGE * w,
      PageUp: p + PAGE * w,
      Home: 0,
      End: 1,
    };
    const target = next[e.key];
    if (target === undefined) return;
    e.preventDefault();
    seek(target);
  };

  const jumpTo = useCallback(
    (e: PlacedEpoch) =>
      store
        .getState()
        .setTime(
          e.id === 'today' ? timeMax : CosmicTime.fromSinceBigBang(e.startS, cosmology.ageSeconds),
        ),
    [store, timeMax, cosmology],
  );

  const zoomed = !isFullView(view);
  const hoverTime =
    hover === null
      ? null
      : CosmicTime.fromSinceBigBang(track.toSeconds(fromScreen(hover, view)), cosmology.ageSeconds);

  return (
    <div
      className={`tl${dragging ? ' is-dragging' : ''}${playing ? ' is-playing' : ''}${zoomed ? ' is-zoomed' : ''}`}
      aria-label="Cosmic timeline"
      role="group"
    >
      <Controls
        store={store}
        zoom={zoomLevel(view)}
        onZoomIn={() => zoomBy(ZOOM_STEP)}
        onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
        onFit={() => setView(FULL_VIEW)}
        canZoomOut={zoomed}
      />
      <div className="tl-main">
        <div
          ref={rulerRef}
          className="tl-ruler"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => setHover(null)}
        >
          {/* The slider is a sibling of the epoch buttons: slider children are
              presentational in ARIA, so buttons inside it would be hidden. */}
          <div
            ref={sliderRef}
            className="tl-slider"
            role="slider"
            tabIndex={0}
            aria-label="Cosmic time"
            aria-valuemin={0}
            aria-valuemax={1000}
            aria-orientation="horizontal"
            aria-keyshortcuts="ArrowLeft ArrowRight PageUp PageDown Home End + - 0"
            onKeyDown={onKeyDown}
          />
          <Ruler track={track} view={view} ticks={ticks} epochs={epochs} onJump={jumpTo} />
          {hover !== null && hoverTime && !dragging && (
            <span className="tl-hover" style={{ left: pct(hover) }} aria-hidden>
              <span>
                {calendar(hoverTime, view)
                  ? calendarText(hoverTime)
                  : timeText(hoverTime.sinceBigBangS)}
              </span>
            </span>
          )}
          <span ref={playheadRef} className="tl-playhead" aria-hidden>
            <span ref={flagRef} className="tl-flag" />
          </span>
        </div>
        {zoomed && <Overview track={track} view={view} onView={setView} dotRef={overviewDotRef} />}
      </div>
    </div>
  );
}

/** Clip [a, b] (screen fractions) to the visible window; null if invisible. */
function clip(a: number, b: number): [number, number] | null {
  const x0 = Math.max(0, a);
  const x1 = Math.min(1, b);
  return x1 > x0 ? [x0, x1] : null;
}

const Ruler = memo(function Ruler({
  track,
  view,
  ticks,
  epochs,
  onJump,
}: {
  track: Track;
  view: View;
  ticks: RulerTick[];
  epochs: PlacedEpoch[];
  onJump: (e: PlacedEpoch) => void;
}) {
  const x = (p: number) => toScreen(p, view);
  const keyEpochs = epochs.filter((e) => e.key && inView(x(e.position)));
  return (
    <>
      {track.segments.map((s, i) => {
        const c = clip(x(track.boundaries[i]!), x(track.boundaries[i + 1]!));
        if (!c) return null;
        return (
          <span key={s.id} className="tl-seg" style={{ left: pct(c[0]), width: pct(c[1] - c[0]) }}>
            <span>{s.label}</span>
            <em>{s.scale === 'log' ? 'LOG' : 'LIN'}</em>
          </span>
        );
      })}
      {epochs.map((e) => {
        if (e.endPosition === undefined) return null;
        const c = clip(x(e.position), x(e.endPosition));
        if (!c) return null;
        return (
          <span
            key={`${e.id}-range`}
            className={`tl-range${e.uncertain ? ' is-uncertain' : ''}`}
            style={{ left: pct(c[0]), width: pct(c[1] - c[0]) }}
            title={`${e.label}${e.uncertain ? ' (uncertain)' : ''}`}
          />
        );
      })}
      <span className="tl-baseline" />
      {ticks.map((t, i) => (
        <span
          key={`${t.position}-${i}`}
          className={`tl-tick${t.major ? ' is-major' : t.label ? ' is-labelled' : ''}${t.secondary ? ' is-secondary' : ''}`}
          style={{ left: pct(x(t.position)) }}
        >
          {t.label && <span>{t.label}</span>}
        </span>
      ))}
      {epochs
        .filter((e) => !e.key && e.endPosition === undefined && inView(x(e.position)))
        .map((e) => (
          <span
            key={e.id}
            className="tl-epoch is-minor"
            style={{ left: pct(x(e.position)) }}
            title={e.label}
          />
        ))}
      {keyEpochs.map((e, i) => (
        <button
          key={e.id}
          type="button"
          className={`tl-epoch ${i % 2 ? 'is-row-low' : 'is-row-high'}${x(e.position) > 0.95 ? ' is-end' : ''}`}
          style={{ left: pct(x(e.position)) }}
          title={`Jump to: ${e.label}${e.uncertain ? ' (uncertain)' : ''}`}
          aria-label={`Jump to ${e.label}`}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={() => onJump(e)}
        >
          <span>{e.short}</span>
        </button>
      ))}
    </>
  );
});

/** Whole-history strip shown while zoomed: where you are, and drag to pan. */
function Overview({
  track,
  view,
  onView,
  dotRef,
}: {
  track: Track;
  view: View;
  onView: (v: View) => void;
  dotRef: React.RefObject<HTMLSpanElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x0: number; start: View } | null>(null);
  const at = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return clamp01((e.clientX - r.left) / r.width);
  };
  // keep tiny windows visible as a minimum-width bracket
  const w = Math.max(span(view), 0.006);
  const left = Math.min(1 - w, Math.max(0, (view.start + view.end) / 2 - w / 2));

  return (
    <div className="tl-overview">
      <div
        ref={ref}
        className="tl-overview-bar"
        role="presentation"
        onPointerDown={(e) => {
          capturePointer(e);
          const p = at(e);
          if (p < view.start || p > view.end) onView(placeAt(view, p, 0.5));
          drag.current = {
            x0: p,
            start: p < view.start || p > view.end ? placeAt(view, p, 0.5) : view,
          };
        }}
        onPointerMove={(e) => {
          if (drag.current) onView(panView(drag.current.start, at(e) - drag.current.x0));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {track.boundaries.slice(1, -1).map((b) => (
          <span key={b} className="tl-overview-boundary" style={{ left: pct(b) }} />
        ))}
        <span className="tl-overview-window" style={{ left: pct(left), width: pct(w) }} />
        <span ref={dotRef} className="tl-overview-dot" />
      </div>
      <span className="tl-overview-text">Viewing {describeView(track, view)}</span>
    </div>
  );
}

function Controls({
  store,
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
  canZoomOut,
}: {
  store: AppStore;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  canZoomOut: boolean;
}) {
  const playing = useStore(store, (s) => s.playing);
  const rate = useStore(store, (s) => s.rate);
  const journey = useStore(store, (s) => s.journey);
  const act = store.getState();
  const reversed = rate < 0;
  const zoomText =
    zoom < 1.05
      ? '×1'
      : `×${sci(zoom >= 1e4 ? zoom.toExponential(1) : zoom.toFixed(zoom < 10 ? 1 : 0))}`;
  return (
    <div className="tl-controls">
      <div className="tl-row">
        <button
          type="button"
          className="tl-btn"
          aria-pressed={reversed}
          aria-label="Play backwards"
          title="Play backwards"
          onClick={act.reverse}
        >
          ◀◀
        </button>
        <button
          type="button"
          className="tl-btn tl-play"
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause' : 'Play'}
          onClick={act.togglePlaying}
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <label className="tl-rate">
          <span className="tl-label">Rate{reversed ? ' · reverse' : ''}</span>
          <select
            value={journey ? 'journey' : nearestRateIndex(rate)}
            onChange={(e) => {
              if (e.target.value === 'journey') act.setJourney();
              else act.setRate((reversed ? -1 : 1) * RATE_PRESETS[Number(e.target.value)]!.value);
            }}
          >
            <option value="journey">Full story · 90 s</option>
            {RATE_PRESETS.map((p, i) => (
              <option key={p.label} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="tl-row tl-zoom" role="group" aria-label="Timeline zoom">
        <button
          type="button"
          className="tl-btn tl-btn-sm"
          aria-label="Zoom out"
          title="Zoom out (−)"
          onClick={onZoomOut}
          disabled={!canZoomOut}
        >
          −
        </button>
        <span className="tl-zoom-level" aria-live="polite">
          {zoomText}
        </span>
        <button
          type="button"
          className="tl-btn tl-btn-sm"
          aria-label="Zoom in"
          title="Zoom in (+)"
          onClick={onZoomIn}
        >
          +
        </button>
        <button
          type="button"
          className="tl-btn tl-btn-sm tl-fit"
          aria-label="Show the whole history"
          title="Fit (0)"
          onClick={onFit}
          disabled={!canZoomOut}
        >
          Fit
        </button>
      </div>
    </div>
  );
}

/**
 * Timeline (Phase 2.4): segmented ruler over 10⁻³⁶ s … today, epoch markers,
 * playhead, hover readout, drag/keyboard scrubbing and playback controls.
 *
 * Performance: the playhead and the slider's ARIA value are updated imperatively
 * from a store subscription, so playing time costs no React re-render of the
 * ruler (criterion 2.G). The static ruler is memoised.
 */

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { useStore } from 'zustand';
import { CosmicTime } from '@/core/time';
import { JULIAN_YEAR } from '@/core/units';
import { buildEpochs, type Epoch } from '@/content/epochs';
import type { AppStore } from '@/state/store';
import { cosmicTimeParts, sci } from '../format';
import { buildRulerTicks, nearestRateIndex, RATE_PRESETS, type RulerTick } from './ruler';
import { createTrack, defaultSegments, type Track } from './track';
import './timeline.css';

const pct = (p: number) => `${(p * 100).toFixed(3)}%`;
const clamp01 = (p: number) => Math.min(1, Math.max(0, p));

/** "3.28 Gyr", "1.00 × 10⁻³⁶ s" … for seconds since the Big Bang. */
export function timeText(seconds: number): string {
  const t = cosmicTimeParts(seconds / JULIAN_YEAR, 3);
  return `${sci(t.value)} ${t.unit}`;
}

interface PlacedEpoch extends Epoch {
  position: number;
  endPosition?: number;
}

/** Keyboard steps in track units. */
const STEP = 0.002;
const PAGE = 0.05;

export function Timeline({ store }: { store: AppStore }) {
  const { cosmology, timeMin, timeMax } = store.getState();
  const presentS = timeMax.sinceBigBangS;

  const track = useMemo(() => createTrack(defaultSegments(presentS)), [presentS]);
  const ticks = useMemo(() => buildRulerTicks(track, presentS), [track, presentS]);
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
  const [hover, setHover] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const resumeAfterDrag = useRef(false);

  // Playhead and slider value, updated outside React rendering. DOM writes are
  // skipped when unchanged; the spoken slider value is only updated when not
  // playing, so screen readers aren't flooded during playback (criterion 2.E/2.G).
  useEffect(() => {
    let lastLeft = '';
    let lastFlag = '';
    const apply = (t: CosmicTime, playing: boolean) => {
      const p = track.toPosition(t.sinceBigBangS);
      const left = pct(p);
      if (left !== lastLeft) {
        playheadRef.current?.style.setProperty('left', left);
        lastLeft = left;
      }
      const text = timeText(t.sinceBigBangS);
      const flag = `T+${text}`;
      if (flag !== lastFlag && flagRef.current) {
        flagRef.current.textContent = flag;
        // near the right end, the flag hangs to the left of the playhead
        flagRef.current.classList.toggle('is-end', p > 0.85);
        lastFlag = flag;
      }
      const r = sliderRef.current;
      if (r && !playing) {
        r.setAttribute('aria-valuenow', String(Math.round(p * 1000)));
        r.setAttribute('aria-valuetext', `${text} after the Big Bang`);
      }
    };
    const s0 = store.getState();
    apply(s0.time, false);
    return store.subscribe((s, prev) => {
      if (s.time !== prev.time || s.playing !== prev.playing) apply(s.time, s.playing);
    });
  }, [store, track]);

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

  const positionOf = (e: PointerEvent) => {
    const r = rulerRef.current!.getBoundingClientRect();
    return clamp01((e.clientX - r.left) / r.width);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    sliderRef.current?.focus({ preventScroll: true });
    resumeAfterDrag.current = store.getState().playing;
    store.getState().setPlaying(false);
    setDragging(true);
    seek(positionOf(e));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = positionOf(e);
    setHover(p);
    if (dragging) seek(p);
  };
  const endDrag = () => {
    if (!dragging) return;
    setDragging(false);
    if (resumeAfterDrag.current) store.getState().setPlaying(true);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const p = track.toPosition(store.getState().time.sinceBigBangS);
    const fine = e.shiftKey ? STEP / 10 : STEP;
    const next: Record<string, number> = {
      ArrowLeft: p - fine,
      ArrowDown: p - fine,
      ArrowRight: p + fine,
      ArrowUp: p + fine,
      PageDown: p - PAGE,
      PageUp: p + PAGE,
      Home: 0,
      End: 1,
    };
    const target = next[e.key];
    if (target === undefined) return;
    e.preventDefault();
    seek(target);
  };

  const jumpTo = (e: PlacedEpoch) =>
    store
      .getState()
      .setTime(
        e.id === 'today' ? timeMax : CosmicTime.fromSinceBigBang(e.startS, cosmology.ageSeconds),
      );

  return (
    <div
      className={`tl${dragging ? ' is-dragging' : ''}${playing ? ' is-playing' : ''}`}
      aria-label="Cosmic timeline"
      role="group"
    >
      <Controls store={store} />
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
          aria-keyshortcuts="ArrowLeft ArrowRight PageUp PageDown Home End"
          onKeyDown={onKeyDown}
        />
        <StaticRuler track={track} ticks={ticks} epochs={epochs} onJump={jumpTo} />
        {hover !== null && !dragging && (
          <span className="tl-hover" style={{ left: pct(hover) }} aria-hidden>
            <span>{timeText(track.toSeconds(hover))}</span>
          </span>
        )}
        <span ref={playheadRef} className="tl-playhead" aria-hidden>
          <span ref={flagRef} className="tl-flag" />
        </span>
      </div>
    </div>
  );
}

const StaticRuler = memo(function StaticRuler({
  track,
  ticks,
  epochs,
  onJump,
}: {
  track: Track;
  ticks: RulerTick[];
  epochs: PlacedEpoch[];
  onJump: (e: PlacedEpoch) => void;
}) {
  return (
    <>
      {track.segments.map((s, i) => (
        <span
          key={s.id}
          className="tl-seg"
          style={{ left: pct(track.boundaries[i]!), width: pct(s.width) }}
        >
          <span>{s.label}</span>
          <em>{s.scale === 'log' ? 'LOG' : 'LIN'}</em>
        </span>
      ))}
      {epochs.map((e) =>
        e.endPosition !== undefined ? (
          <span
            key={`${e.id}-range`}
            className={`tl-range${e.uncertain ? ' is-uncertain' : ''}`}
            style={{ left: pct(e.position), width: pct(e.endPosition - e.position) }}
            title={`${e.label}${e.uncertain ? ' (uncertain)' : ''}`}
          />
        ) : null,
      )}
      <span className="tl-baseline" />
      {ticks.map((t, i) => (
        <span
          key={i}
          className={`tl-tick${t.major ? ' is-major' : t.label ? ' is-labelled' : ''}${t.secondary ? ' is-secondary' : ''}`}
          style={{ left: pct(t.position) }}
        >
          {t.label && <span>{t.label}</span>}
        </span>
      ))}
      {epochs
        .filter((e) => !e.key && e.endPosition === undefined)
        .map((e) => (
          <span
            key={e.id}
            className="tl-epoch is-minor"
            style={{ left: pct(e.position) }}
            title={e.label}
          />
        ))}
      {epochs
        .filter((e) => e.key)
        .map((e, i) => (
          <button
            key={e.id}
            type="button"
            className={`tl-epoch ${i % 2 ? 'is-row-low' : 'is-row-high'}${e.position > 0.95 ? ' is-end' : ''}`}
            style={{ left: pct(e.position) }}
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

function Controls({ store }: { store: AppStore }) {
  const playing = useStore(store, (s) => s.playing);
  const rate = useStore(store, (s) => s.rate);
  const act = store.getState();
  const reversed = rate < 0;
  return (
    <div className="tl-controls">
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
          value={nearestRateIndex(rate)}
          onChange={(e) =>
            act.setRate((reversed ? -1 : 1) * RATE_PRESETS[Number(e.target.value)]!.value)
          }
        >
          {RATE_PRESETS.map((p, i) => (
            <option key={p.label} value={i}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

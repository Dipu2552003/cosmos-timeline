/** Opening page: a live black hole, with the ways in beside it. */

import { useEffect, useRef, useState } from 'react';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import { createBlackHole, type BlackHole, type View } from '../../blackhole/renderer';
import { Cursor } from './Cursor';
import './public.css';

const REST: View = { elevation: 7, distance: 24 };
/** Each way in turns the camera to its own angle. */
const VIEWS = {
  journey: REST,
  explore: { elevation: 27, distance: 27 },
  voyage: { elevation: 3, distance: 17 },
  sandbox: { elevation: 62, distance: 30 },
} satisfies Record<string, View>;

export function Landing({
  onJourney,
  onExplore,
  onVoyage,
}: {
  onJourney(): void;
  onExplore(): void;
  onVoyage(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const angle = useRef<HTMLSpanElement>(null);
  const hole = useRef<BlackHole | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // a modal dialog keeps keyboard and screen readers inside until a choice is made
    const d = dialog.current;
    if (d && !d.open) d.showModal?.();
    // focus the page, not a choice: none should look picked before the visitor picks
    d?.focus({ preventScroll: true });

    const host = sky.current!;
    const canvas = document.createElement('canvas');
    host.append(canvas);
    hole.current = createBlackHole(canvas, REST, (el) => {
      if (angle.current) angle.current.textContent = `${el.toFixed(0)}°`;
    });

    // drag to swing round the hole (it keeps turning when let go), wheel to move in
    // and out, click without dragging to drop a star there
    let drag: { x: number; y: number; t: number } | null = null;
    let travelled = 0;
    let speed = 0;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      travelled = 0;
      speed = 0;
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      // a release that never arrived must not leave the view stuck to the mouse
      if (e.pointerType === 'mouse' && e.buttons === 0) drag = null;
      if (!drag) {
        hole.current?.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
        return;
      }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      travelled += Math.abs(dx) + Math.abs(dy);
      hole.current?.orbit(-dx * 0.25, dy * 0.2);
      speed = (-dx * 0.25 * 1000) / Math.max(8, e.timeStamp - drag.t);
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      if (travelled < 6) hole.current?.feed({ x: e.clientX, y: e.clientY });
      else if (e.timeStamp - drag.t < 80) hole.current?.fling(speed);
      drag = null;
    };
    const cancel = () => (drag = null);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      hole.current?.zoom(Math.exp(e.deltaY * 0.0012));
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', cancel);
    return () => {
      clearTimeout(timer.current);
      hole.current?.dispose();
      hole.current = null;
      canvas.remove();
      d?.close?.();
    };
  }, []);

  // the way under the pointer or focus turns the camera to its angle
  const look = (e: { target: EventTarget }) => {
    const name = (e.target as Element).closest<HTMLElement>('[data-view]')?.dataset.view;
    hole.current?.aim(name ? VIEWS[name as keyof typeof VIEWS] : REST);
  };
  const rest = () => hole.current?.aim(REST);
  // fall into the hole, then open what was chosen
  const go = (open: () => void) => {
    if (leaving) return;
    const wait = hole.current?.dive() ?? 0;
    if (!wait) return open();
    setLeaving(true);
    timer.current = setTimeout(open, wait);
  };

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={leaving ? 'landing is-leaving' : 'landing'}
      aria-labelledby="landing-title"
      onCancel={onExplore}
    >
      <div ref={sky} className="land-sky" aria-hidden="true" />
      <Cursor onMove={(at) => hole.current?.lens(at)} />
      <div className="land-page">
        <header className="land-head">
          <h1 id="landing-title">
            Universe <em>Through Time</em>
          </h1>
          <p>
            13.8 billion years, from the first light to you. Fly through it, and always know what is
            real and what is a model.
          </p>
        </header>

        <nav
          className="land-ways"
          aria-label="Ways in"
          onPointerOver={look}
          onPointerLeave={rest}
          onFocus={look}
          onBlur={rest}
        >
          <button type="button" onClick={() => go(onJourney)} data-view="journey">
            <b>Watch the journey</b>
            <span>The whole story, from the Big Bang to today</span>
            <i>90 s</i>
          </button>
          <button type="button" onClick={() => go(onExplore)} data-view="explore">
            <b>Explore on your own</b>
            <span>Search, travel and move through time</span>
            <i>Open</i>
          </button>
          <button type="button" onClick={() => go(onVoyage)} data-view="voyage">
            <b>Fly the spaceship</b>
            <span>Pilot a ship from world to world</span>
            <i>Voyage</i>
          </button>
          <p className="land-soon" data-view="sandbox">
            <b>Sandbox</b>
            <span>Build your own system</span>
            <i>Coming soon</i>
          </p>
        </nav>

        <aside className="land-note">
          <p>
            <strong>Simulated live</strong> Light bending round a non-spinning black hole, and the
            gas orbiting it. The jets, the torn star and the colours are illustrations.
          </p>
          <p>
            Drag to swing round it · scroll to zoom · click to feed it a star · viewing{' '}
            <span ref={angle}>7°</span> above the disk
          </p>
        </aside>
      </div>
    </dialog>
  );
}

/**
 * The landing page's own pointer: a tiny black hole whose ring lags behind and
 * stretches when it moves fast. Mouse only; touch and reduced motion keep theirs.
 */

import { useEffect, useRef } from 'react';

export function Cursor({ onMove }: { onMove(at: { x: number; y: number } | null): void }) {
  const root = useRef<HTMLDivElement>(null);
  const core = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const report = useRef(onMove);
  useEffect(() => {
    report.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const el = root.current!;
    const page = el.closest('dialog');
    if (!page || !matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)').matches)
      return;
    page.classList.add('has-cursor');

    const at = { x: -100, y: -100 };
    const trail = { x: -100, y: -100 };
    let pressed = false;
    let raf = 0;

    const state = (target: EventTarget | null) => {
      const over = (target as Element | null)?.closest?.('button');
      el.dataset.state = over ? 'over' : pressed ? 'grab' : 'idle';
    };
    const move = (e: PointerEvent) => {
      if (!el.classList.contains('is-on')) {
        trail.x = e.clientX;
        trail.y = e.clientY;
      }
      at.x = e.clientX;
      at.y = e.clientY;
      el.classList.add('is-on');
      state(e.target);
      report.current(at);
    };
    const down = (e: PointerEvent) => {
      pressed = true;
      state(e.target);
      const fall = document.createElement('i');
      fall.className = 'land-infall';
      fall.style.left = `${e.clientX}px`;
      fall.style.top = `${e.clientY}px`;
      fall.onanimationend = () => fall.remove();
      el.append(fall);
    };
    const up = (e: PointerEvent) => {
      pressed = false;
      state(e.target);
    };
    const leave = () => {
      el.classList.remove('is-on');
      report.current(null);
    };

    const tick = () => {
      trail.x += (at.x - trail.x) * 0.22;
      trail.y += (at.y - trail.y) * 0.22;
      const dx = at.x - trail.x;
      const dy = at.y - trail.y;
      // tides: the ring is drawn out along the way it is being pulled
      const pull = Math.min(0.7, Math.hypot(dx, dy) / 70);
      const angle = Math.atan2(dy, dx);
      core.current!.style.transform = `translate(${at.x}px, ${at.y}px)`;
      ring.current!.style.transform =
        `translate(${trail.x}px, ${trail.y}px) rotate(${angle}rad) ` +
        `scale(${1 + pull}, ${1 - pull * 0.5}) rotate(${-angle}rad)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    page.addEventListener('pointermove', move);
    page.addEventListener('pointerdown', down);
    page.addEventListener('pointerup', up);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(raf);
      page.classList.remove('has-cursor');
      page.removeEventListener('pointermove', move);
      page.removeEventListener('pointerdown', down);
      page.removeEventListener('pointerup', up);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, []);

  return (
    <div ref={root} className="land-cursor" aria-hidden="true">
      <div ref={ring} className="land-ring" />
      <div ref={core} className="land-core" />
    </div>
  );
}

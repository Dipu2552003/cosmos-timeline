/**
 * Input layer: turns DOM events into navigation intents (`NavInput`), consumed
 * once per frame by the engine. Covers mouse, trackpad (two-finger scroll and
 * pinch, which browsers send as ctrl+wheel), touch (one finger orbits, two pinch
 * and turn) and held keys (WASD/QE, Shift).
 *
 * Keys are ignored while typing in a field or with Ctrl/⌘/Alt held, so they never
 * conflict with search, the timeline or browser shortcuts (criterion 4.G).
 */

import { emptyInput, type NavInput } from './types';

/** Wheel pixels per zoom notch (a classic mouse notch is 100 px). */
const PX_PER_NOTCH = 100;
/** Trackpad pinch reports small ctrl+wheel deltas: make them as strong as a scroll. */
const PINCH_GAIN = 6;
const MOVE_KEYS: Record<string, [number, number, number]> = {
  w: [0, 0, 1],
  s: [0, 0, -1],
  a: [-1, 0, 0],
  d: [1, 0, 0],
  e: [0, 1, 0],
  q: [0, -1, 0],
};

function isTyping(t: EventTarget | null): boolean {
  return (
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement ||
    (t instanceof HTMLElement && t.isContentEditable)
  );
}

export class InputLayer {
  private readonly acc: NavInput = emptyInput();
  private readonly held = new Set<string>();
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private dom: HTMLElement | null = null;
  /** When set, a click without drag on the canvas is reported here (picking). */
  onClick: ((x: number, y: number) => void) | null = null;
  private downAt: { x: number; y: number } | null = null;

  attach(dom: HTMLElement): void {
    this.dom = dom;
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointercancel', this.onUp);
    dom.addEventListener('lostpointercapture', this.onLost);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    const dom = this.dom;
    if (!dom) return;
    dom.removeEventListener('pointerdown', this.onDown);
    dom.removeEventListener('pointermove', this.onMove);
    dom.removeEventListener('pointerup', this.onUp);
    dom.removeEventListener('pointercancel', this.onUp);
    dom.removeEventListener('lostpointercapture', this.onLost);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.dom = null;
  }

  /** Intents accumulated since the last call; resets the per-frame parts. */
  consume(out: NavInput = emptyInput()): NavInput {
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (const k of this.held) {
      const m = MOVE_KEYS[k];
      if (m) {
        mx += m[0];
        my += m[1];
        mz += m[2];
      }
    }
    out.dragX = this.acc.dragX;
    out.dragY = this.acc.dragY;
    out.zoom = this.acc.zoom;
    out.dragging = this.pointers.size > 0;
    out.moveX = Math.sign(mx);
    out.moveY = Math.sign(my);
    out.moveZ = Math.sign(mz);
    out.boost = this.held.has('shift');
    out.active = this.acc.active || mx !== 0 || my !== 0 || mz !== 0;
    this.acc.dragX = 0;
    this.acc.dragY = 0;
    this.acc.zoom = 0;
    this.acc.active = false;
    return out;
  }

  // --- pointer -------------------------------------------------------------------

  private readonly onDown = (e: PointerEvent) => {
    this.dom?.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) this.downAt = { x: e.clientX, y: e.clientY };
    if (this.pointers.size === 2) this.pinchDist = this.spread();
    this.acc.active = true;
  };

  private readonly onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    // the release can get lost (a menu, another window): a mouse with no button
    // down is not dragging
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      this.onLost(e);
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 1) {
      this.acc.dragX += dx;
      this.acc.dragY += dy;
    } else if (this.pointers.size === 2) {
      // two fingers: pinch zooms, moving together turns (half weight per finger)
      const d = this.spread();
      if (this.pinchDist > 0 && d > 0) this.acc.zoom += Math.log(d / this.pinchDist) / 0.15;
      this.pinchDist = d;
      this.acc.dragX += dx / 2;
      this.acc.dragY += dy / 2;
    }
    if (dx !== 0 || dy !== 0) this.acc.active = true;
  };

  private readonly onUp = (e: PointerEvent) => {
    const wasSingle = this.pointers.size === 1;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (wasSingle && this.downAt) {
      const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
      if (moved < 4 && e.type === 'pointerup') this.onClick?.(e.clientX, e.clientY);
    }
    if (this.pointers.size === 0) this.downAt = null;
  };

  /** Let go of a pointer without counting it as a click. */
  private readonly onLost = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    this.pinchDist = 0;
    if (this.pointers.size === 0) this.downAt = null;
  };

  private spread(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    const notches = (-e.deltaY * unit) / PX_PER_NOTCH;
    this.acc.zoom += e.ctrlKey ? notches * PINCH_GAIN : notches;
    this.acc.active = true;
  };

  private readonly onContext = (e: Event) => e.preventDefault();

  // --- keyboard --------------------------------------------------------------------

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Shift') {
      this.held.add('shift');
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    const k = e.key.toLowerCase();
    if (MOVE_KEYS[k]) {
      this.held.add(k);
      e.preventDefault();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    if (e.key === 'Shift') this.held.delete('shift');
    else this.held.delete(e.key.toLowerCase());
  };

  private readonly onBlur = () => {
    this.held.clear();
    this.pointers.clear();
    this.pinchDist = 0;
  };
}

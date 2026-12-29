/**
 * Target markers (Phase 4.1): a ring and a name at each navigation target's
 * screen position, so you can see where things are and click to go there.
 *
 * Plain DOM, updated by the engine every frame (no React re-render per frame).
 * A marker shows only within its distance range and while the object itself is
 * small on screen; it fades rather than pops.
 */

import type { NavTarget } from '@/nav/types';
import './markers.css';

export interface MarkerState {
  id: string;
  /** CSS pixels from the top-left of the view. */
  x: number;
  y: number;
  /** 0 hides the marker. */
  opacity: number;
}

export class MarkerOverlay {
  private readonly root: HTMLDivElement;
  private readonly items = new Map<string, HTMLButtonElement>();
  private focusId: string | null = null;

  constructor(
    container: HTMLElement,
    targets: readonly NavTarget[],
    private readonly onPick: (id: string) => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'nav-markers';
    for (const t of targets) this.add(t);
    container.appendChild(this.root);
  }

  add(t: NavTarget): void {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'nav-marker';
    b.title = `Fly to ${t.label}`;
    b.setAttribute('aria-label', `Fly to ${t.label}`);
    b.tabIndex = -1; // search is the keyboard route; markers are a pointer shortcut
    const ring = document.createElement('span');
    ring.className = 'nav-marker-ring';
    const label = document.createElement('span');
    label.className = 'nav-marker-label';
    label.textContent = t.label;
    b.append(ring, label);
    b.style.display = 'none';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onPick(t.id);
    });
    // don't let the canvas start a drag from a marker
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.appendChild(b);
    this.items.set(t.id, b);
  }

  update(states: readonly MarkerState[], focusId: string | null): void {
    if (focusId !== this.focusId) {
      this.items.get(this.focusId ?? '')?.classList.remove('is-focus');
      this.items.get(focusId ?? '')?.classList.add('is-focus');
      this.focusId = focusId;
    }
    for (const s of states) {
      const el = this.items.get(s.id);
      if (!el) continue;
      if (s.opacity < 0.02) {
        if (el.style.display !== 'none') el.style.display = 'none';
        continue;
      }
      if (el.style.display === 'none') el.style.display = '';
      el.style.opacity = s.opacity.toFixed(3);
      el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y - 7).toFixed(1)}px)`;
    }
  }

  dispose(): void {
    this.root.remove();
    this.items.clear();
  }
}

/**
 * Keyboard shortcuts overlay (Phase 2.7), generated from `SHORTCUTS`, plus the
 * auto-hide preference.
 */

import { useEffect, useId, useRef } from 'react';
import { SHORTCUTS, type Shortcut } from '../shortcuts';
import './help.css';

const GROUPS: ReadonlyArray<Shortcut['group']> = ['Time', 'Explore', 'View'];

export function ShortcutsHelp({
  onClose,
  autoHide,
  onAutoHide,
  embedded = false,
}: {
  onClose: () => void;
  autoHide: boolean;
  onAutoHide: (v: boolean) => void;
  /** Rendered inside a page (gallery): no focus grabbing. */
  embedded?: boolean;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    if (embedded) return;
    closeRef.current?.focus();
    return () => previous?.focus?.();
  }, [embedded]);

  return (
    <div
      className="kh-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === '?') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="kh" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="kh-head">
          <h2 id={titleId}>Keyboard shortcuts</h2>
          <button
            ref={closeRef}
            type="button"
            className="kh-close"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="kh-groups">
          {GROUPS.map((g) => (
            <section key={g} aria-label={g}>
              <h3>{g}</h3>
              <dl>
                {SHORTCUTS.filter((s) => s.group === g).map((s) => (
                  <div key={s.label}>
                    <dt>
                      {s.keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dt>
                    <dd>{s.label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <footer className="kh-foot">
          <label>
            <input
              type="checkbox"
              checked={autoHide}
              onChange={(e) => onAutoHide(e.target.checked)}
            />
            Hide the interface after 5 s without activity
          </label>
          <span>Mouse wheel over the timeline zooms it · drag the 3D view to orbit</span>
        </footer>
      </div>
    </div>
  );
}

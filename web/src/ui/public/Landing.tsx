/** Landing page (M2 step 2.1), drawn over the live view. */

import { useEffect, useRef } from 'react';
import './public.css';

export function Landing({
  onJourney,
  onExplore,
  onVoyage,
}: {
  onJourney(): void;
  onExplore(): void;
  onVoyage(): void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // a modal dialog keeps keyboard and screen readers inside until a choice is made
    const d = dialog.current;
    if (d && !d.open) d.showModal?.();
    first.current?.focus();
    return () => d?.close?.();
  }, []);
  return (
    <dialog ref={dialog} className="landing" aria-labelledby="landing-title" onCancel={onExplore}>
      <h1 id="landing-title">Universe Through Time</h1>
      <p>
        13.8 billion years, from the first light to you. Always labelled: what is real, and what is
        a model.
      </p>
      <button ref={first} type="button" className="pub-btn is-primary" onClick={onJourney}>
        Watch the journey · 90 s
      </button>
      <button type="button" className="pub-btn" onClick={onExplore}>
        Explore on your own
      </button>
      <button type="button" className="pub-btn" onClick={onVoyage}>
        Fly the spaceship
      </button>
      <ul>
        <li>
          <b>Sandbox</b> · build your own system <em>coming soon</em>
        </li>
      </ul>
    </dialog>
  );
}

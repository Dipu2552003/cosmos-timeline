/**
 * Visitor controls: the Fly button and movement hint (2.3), share link (2.4),
 * and the journey bar with its skip button (2.2).
 */

import { useState } from 'react';
import { useStore } from 'zustand';
import { encodeShare } from '@/share/share';
import type { AppStore } from '@/state/store';
import { TOUR } from '@/tour/tour';
import './public.css';

const HINT_KEY = 'utt.hintSeen';

function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === 'yes';
  } catch {
    return false;
  }
}

export function PublicControls({ store }: { store: AppStore }) {
  const chapter = useStore(store, (s) => s.tourChapter);
  const flying = useStore(store, (s) => s.stats.navMode === 'fly');
  const [hint, setHint] = useState(() => !hintSeen());
  const past = useStore(store, (s) => s.time.isBefore(s.timeMax));
  const [copied, setCopied] = useState<string | null>(null);
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  const closeHint = () => {
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, 'yes');
    } catch {
      // non-essential preference
    }
  };

  const share = async () => {
    const s = store.getState();
    const present = !s.time.isBefore(s.timeMax);
    const hash = encodeShare({
      years: present ? null : s.time.years,
      view: s.captureView?.() ?? null,
    });
    history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied('Link copied');
    } catch {
      setCopied('Link is in the address bar');
    }
    setTimeout(() => setCopied(null), 2500);
  };

  if (chapter !== null) {
    return (
      <div className="tour-bar">
        <p role="status">
          <span>
            Journey {chapter + 1}/{TOUR.length}
          </span>{' '}
          {TOUR[chapter]!.title}
        </p>
        <button type="button" className="pub-btn" onClick={() => store.getState().stopTour()}>
          Skip
        </button>
      </div>
    );
  }

  return (
    <div className="pub-controls">
      {/* the past has an era caption in this space */}
      {hint && !past && (
        <div className="pub-hint" role="note">
          <p>
            {touch
              ? 'Drag to look around · pinch to zoom · tap a name to travel there'
              : 'Drag to look around · W A S D to fly · scroll to zoom · click a name to travel'}
          </p>
          <button type="button" className="pub-btn" onClick={closeHint}>
            Got it
          </button>
        </div>
      )}
      <div className="pub-row">
        <span role="status">{copied}</span>
        <button type="button" className="pub-btn" onClick={() => store.getState().startTour()}>
          Journey
        </button>
        <button type="button" className="pub-btn" onClick={() => store.getState().watchGalaxy()}>
          Orbit
        </button>
        <button type="button" className="pub-btn" onClick={() => store.getState().startVoyage()}>
          Voyage
        </button>
        <button type="button" className="pub-btn" onClick={() => void share()}>
          Share
        </button>
        {!touch && (
          <button
            type="button"
            className="pub-btn"
            aria-pressed={flying}
            title="Free flight (F)"
            onClick={() => {
              closeHint();
              setHint(true);
              store.getState().sendNav({ type: 'toggleFly' });
            }}
          >
            {flying ? 'Stop flying' : 'Fly'}
          </button>
        )}
      </div>
    </div>
  );
}

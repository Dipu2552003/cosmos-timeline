import { useEffect, useState } from 'react';
import type { CosmicTime } from '@/core/time';
import type { AppStore } from '@/state/store';

/**
 * Cosmic time for text readouts. While playing, updates are throttled to
 * `hz` per second (numbers changing at 60 Hz are unreadable and cost a React
 * render per frame); when paused or scrubbing, updates are immediate.
 */
export function useDisplayTime(store: AppStore, hz = 20): CosmicTime {
  const [time, setTime] = useState(() => store.getState().time);
  useEffect(() => {
    const interval = 1000 / hz;
    let last = 0;
    let timer: number | null = null;
    const flush = () => {
      timer = null;
      last = performance.now();
      setTime(store.getState().time);
    };
    const unsubscribe = store.subscribe((s, prev) => {
      if (s.time === prev.time && s.playing === prev.playing) return;
      const now = performance.now();
      if (!s.playing || now - last >= interval) {
        if (timer !== null) window.clearTimeout(timer);
        timer = null;
        last = now;
        setTime(s.time);
      } else if (timer === null) {
        timer = window.setTimeout(flush, interval - (now - last));
      }
    });
    return () => {
      unsubscribe();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [store, hz]);
  return time;
}

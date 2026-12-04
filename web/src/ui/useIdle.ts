import { useEffect, useRef, useState } from 'react';

const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * True after `timeoutMs` without pointer/keyboard activity. While
 * `keepAwake()` returns true (e.g. hovering a panel, a dialog open) the
 * countdown restarts instead of going idle.
 */
export function useIdle(timeoutMs: number, enabled: boolean, keepAwake: () => boolean): boolean {
  const [idle, setIdle] = useState(false);
  const keepAwakeRef = useRef(keepAwake);
  useEffect(() => {
    keepAwakeRef.current = keepAwake;
  });

  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (keepAwakeRef.current()) arm();
        else setIdle(true);
      }, timeoutMs);
    };
    const onActivity = () => {
      setIdle(false);
      arm();
    };
    for (const type of ACTIVITY) window.addEventListener(type, onActivity, { passive: true });
    arm();
    return () => {
      window.clearTimeout(timer);
      for (const type of ACTIVITY) window.removeEventListener(type, onActivity);
    };
  }, [timeoutMs, enabled]);

  return enabled && idle;
}

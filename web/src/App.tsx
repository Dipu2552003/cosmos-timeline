import { useEffect, useRef, useState } from 'react';
import { Engine } from '@/engine/Engine';
import { buildPrecisionLab, PRECISION_LAB_PRESETS } from '@/scenes/precisionLab';
import { createAppStore } from '@/state/store';
import { DevHud } from '@/ui/DevHud';

/** Returns an error message if WebGL 2 is unavailable, otherwise null. */
function detectWebGL2(): string | null {
  try {
    const ok = !!document.createElement('canvas').getContext('webgl2');
    return ok ? null : 'This browser or device does not support WebGL 2, which is required.';
  } catch {
    return 'WebGL 2 could not be initialised.';
  }
}

export function App() {
  const viewport = useRef<HTMLDivElement>(null);
  const [store] = useState(() => createAppStore());
  const [fatal, setFatal] = useState<string | null>(detectWebGL2);

  useEffect(() => {
    if (!viewport.current || fatal) return;
    // The scene is built per engine instance: the engine owns and disposes it
    // (StrictMode mounts effects twice in development).
    let engine: Engine;
    try {
      engine = new Engine(viewport.current, store, buildPrecisionLab());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      queueMicrotask(() => setFatal(msg));
      return;
    }
    return () => engine.dispose();
  }, [store, fatal]);

  return (
    <>
      <div className="viewport" ref={viewport} />
      {fatal ? (
        <div className="fatal" role="alert">
          <h1>Universe Through Time can’t start</h1>
          <p>{fatal}</p>
        </div>
      ) : (
        <DevHud store={store} presets={PRECISION_LAB_PRESETS} />
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { CosmicTime } from '@/core/time';
import { Engine } from '@/engine/Engine';
import { buildPrecisionLab, PRECISION_LAB_PRESETS } from '@/scenes/precisionLab';
import { createAppStore, type AppStore } from '@/state/store';
import { DevHud } from '@/ui/DevHud';
import { Shell } from '@/ui/shell/Shell';
import { buildBoardData, type BoardData } from '@/design/boards/boardData';
import { BoardAtlas } from '@/design/boards/BoardAtlas';
import { BoardTelemetry } from '@/design/boards/BoardTelemetry';
import { Gallery } from '@/design/gallery/Gallery';

/** `main` = product UI; `dev` = Phase 1 diagnostics; `gallery` = Phase 2 component review; boards = archived Phase 2.1 style boards. */
type View = 'main' | 'dev' | 'gallery' | 'board-a' | 'board-b';

function readView(): View {
  const v = new URLSearchParams(window.location.search).get('view');
  return v === 'dev' || v === 'gallery' || v === 'board-a' || v === 'board-b' ? v : 'main';
}

/** Returns an error message if WebGL 2 is unavailable, otherwise null. */
function detectWebGL2(): string | null {
  try {
    const ok = !!document.createElement('canvas').getContext('webgl2');
    return ok ? null : 'This browser or device does not support WebGL 2, which is required.';
  } catch {
    return 'WebGL 2 could not be initialised.';
  }
}

/** Board views show the same moment (cosmic noon) in the 3D backdrop and the overlay. */
function initBoards(store: AppStore): BoardData {
  const s = store.getState();
  const data = buildBoardData(s.cosmology, s.timeMax.sinceBigBangS);
  s.setTime(CosmicTime.fromSinceBigBang(data.playhead.seconds, s.cosmology.ageSeconds));
  return data;
}

/** Backtick (`) toggles the developer diagnostics panel over the main view. */
function useDevToggle(enabled: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '`' && !(e.target instanceof HTMLInputElement)) setOn((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
  return on;
}

export function App() {
  const [view] = useState(readView);
  // the gallery renders real components with isolated stores and needs no 3D engine
  return view === 'gallery' ? <Gallery /> : <MainApp view={view} />;
}

function MainApp({ view }: { view: Exclude<View, 'gallery'> }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [store] = useState(() => createAppStore());
  const [boardData] = useState(() =>
    view === 'board-a' || view === 'board-b' ? initBoards(store) : null,
  );
  const [fatal, setFatal] = useState<string | null>(detectWebGL2);
  const devOverlay = useDevToggle(view === 'main');

  useEffect(() => {
    if (!viewport.current || fatal) return;
    // The scene is built per engine instance: the engine owns and disposes it
    // (StrictMode mounts effects twice in development).
    let engine: Engine;
    try {
      engine = new Engine(
        viewport.current,
        store,
        buildPrecisionLab(view === 'dev' ? 'probe' : 'overview'),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      queueMicrotask(() => setFatal(msg));
      return;
    }
    return () => engine.dispose();
  }, [store, fatal, view]);

  let overlay: React.ReactNode;
  if (fatal) {
    overlay = (
      <div className="fatal" role="alert">
        <h1>Universe Through Time can’t start</h1>
        <p>{fatal}</p>
      </div>
    );
  } else if (view === 'board-a' && boardData) {
    overlay = <BoardAtlas data={boardData} />;
  } else if (view === 'board-b' && boardData) {
    overlay = <BoardTelemetry data={boardData} />;
  } else if (view === 'dev') {
    overlay = <DevHud store={store} presets={PRECISION_LAB_PRESETS} />;
  } else {
    overlay = (
      <>
        <Shell store={store} />
        {devOverlay && (
          <div className="dev-overlay">
            <DevHud store={store} presets={PRECISION_LAB_PRESETS} />
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div className="viewport" ref={viewport} />
      {overlay}
    </>
  );
}

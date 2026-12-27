import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CosmicTime } from '@/core/time';
import { Engine } from '@/engine/Engine';
import { buildPrecisionLab, PRECISION_LAB_PRESETS } from '@/scenes/precisionLab';
import { buildMilkyWayScene, MILKY_WAY_PRESETS } from '@/scenes/milkyWay';
import { buildDepthLab, DEPTH_LAB_PRESETS } from '@/scenes/depthLab';
import { createAppStore, type AppStore } from '@/state/store';
import { DevHud } from '@/ui/DevHud';
import { Shell } from '@/ui/shell/Shell';
import { buildBoardData, type BoardData } from '@/design/boards/boardData';

// review-only views load on demand, so visitors don't download them
const BoardAtlas = lazy(() =>
  import('@/design/boards/BoardAtlas').then((m) => ({ default: m.BoardAtlas })),
);
const BoardTelemetry = lazy(() =>
  import('@/design/boards/BoardTelemetry').then((m) => ({ default: m.BoardTelemetry })),
);
const Gallery = lazy(() =>
  import('@/design/gallery/Gallery').then((m) => ({ default: m.Gallery })),
);

/** `main` = product UI; `dev` = Phase 1 diagnostics; `depth` = Phase 3 depth/shader sweep; `gallery` = Phase 2 component review; boards = archived Phase 2.1 style boards. */
type View = 'main' | 'dev' | 'depth' | 'gallery' | 'board-a' | 'board-b';

function readView(): View {
  const v = new URLSearchParams(window.location.search).get('view');
  return v === 'dev' || v === 'depth' || v === 'gallery' || v === 'board-a' || v === 'board-b'
    ? v
    : 'main';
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
  return <Suspense>{view === 'gallery' ? <Gallery /> : <MainApp view={view} />}</Suspense>;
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
    // URL options for testing: ?preset=<id> (starting view), ?depth=log (force log depth)
    const params = new URLSearchParams(window.location.search);
    const preset = params.get('preset');
    try {
      const scene =
        view === 'main'
          ? buildMilkyWayScene(preset ?? 'galaxy')
          : view === 'depth'
            ? buildDepthLab(preset ?? 'd0')
            : buildPrecisionLab(view === 'dev' ? (preset ?? 'probe') : 'overview');
      engine = new Engine(viewport.current, store, scene, {
        depth: params.get('depth') === 'log' ? 'log' : 'auto',
      });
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
  } else if (view === 'depth') {
    overlay = <DevHud store={store} presets={DEPTH_LAB_PRESETS} />;
  } else if (view === 'dev') {
    overlay = <DevHud store={store} presets={PRECISION_LAB_PRESETS} />;
  } else {
    overlay = (
      <>
        <Shell store={store} />
        {devOverlay && (
          <div className="dev-overlay">
            <DevHud store={store} presets={MILKY_WAY_PRESETS} />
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

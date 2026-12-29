/**
 * Object info panel (Phase 2.6).
 *
 * `InfoPanelView` is presentational (all states, used by the gallery);
 * `InfoPanel` connects it to the store's selection. States: loading, ready
 * (with partial-data placeholders for expected but missing facts) and error.
 */

import { existsAt } from '@/content/lifetimes';
import { useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useStore } from 'zustand';
import { JULIAN_YEAR } from '@/core/units';
import type { ObjectInfo } from '@/content/objects';
import { useCatalogue } from '@/catalog/catalogue';
import { completeFacts, fetchObjectInfo, getCachedObjectInfo } from '@/content/objectCatalog';
import { PROVENANCE_LABEL } from '@/layers/Layer';
import type { AppStore } from '@/state/store';
import { timeText } from '../timeline/Timeline';
import { useDisplayTime } from '../useDisplayTime';
import './panel.css';

export type PanelState =
  | { status: 'loading'; id: string }
  | { status: 'ready'; info: ObjectInfo }
  | { status: 'error'; id: string; message: string };

const KIND_GLYPH: Record<ObjectInfo['kind'], string> = {
  galaxy: '◎',
  star: '✦',
  planet: '●',
  nebula: '☁',
  cluster: '⁘',
  structure: '⌗',
};

export function InfoPanelView({
  state,
  timeNote,
  onClose,
  headingRef,
  onFlyTo,
  flyNote,
}: {
  flyNote?: string | undefined;
  state: PanelState;
  timeNote?: string | undefined;
  onClose: () => void;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  /** Present when the camera can fly to this object. */
  onFlyTo?: (() => void) | undefined;
}) {
  const headingId = useId();
  const ready = state.status === 'ready' ? state.info : null;

  return (
    <aside className="ip" aria-labelledby={headingId} aria-busy={state.status === 'loading'}>
      <header className="ip-head">
        <span className="ip-kicker">
          <span aria-hidden>{ready ? KIND_GLYPH[ready.kind] : '◎'}</span> Target
        </span>
        {ready?.sample && <span className="ip-chip is-sample">Sample data</span>}
        <button type="button" className="ip-close" aria-label="Close details" onClick={onClose}>
          ×
        </button>
      </header>

      {state.status === 'loading' && (
        <div className="ip-loading" role="status">
          <h2 id={headingId} className="ip-visually-hidden">
            Loading
          </h2>
          <span className="ip-skel is-title" />
          <span className="ip-skel" />
          <span className="ip-skel" />
          <span className="ip-skel is-short" />
          <p>Loading catalogue entry…</p>
        </div>
      )}

      {state.status === 'error' && (
        <div className="ip-error" role="alert">
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="ip-name">
            Not found
          </h2>
          <p>{state.message}</p>
          <p className="ip-muted">
            It is not in the loaded catalogues. Search by another name or catalogue number.
          </p>
        </div>
      )}

      {ready && (
        <ReadyBody
          info={ready}
          headingId={headingId}
          headingRef={headingRef}
          timeNote={timeNote}
          onFlyTo={onFlyTo}
          flyNote={flyNote}
        />
      )}
    </aside>
  );
}

function ReadyBody({
  info,
  headingId,
  headingRef,
  timeNote,
  onFlyTo,
  flyNote,
}: {
  flyNote?: string | undefined;
  info: ObjectInfo;
  headingId: string;
  headingRef?: RefObject<HTMLHeadingElement | null> | undefined;
  timeNote?: string | undefined;
  onFlyTo?: (() => void) | undefined;
}) {
  const facts = completeFacts(info);
  const anyUncertain = facts.some((f) => f.uncertain);
  const anyMissing = facts.some((f) => f.missing);
  const perFieldSources = [...new Set(facts.map((f) => f.source).filter((s): s is string => !!s))];

  return (
    <div className="ip-body">
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="ip-name">
        {info.name}
      </h2>
      {info.aliases.length > 0 && <p className="ip-aliases">{info.aliases.join('  /  ')}</p>}
      <p className="ip-chips">
        <span className="ip-chip is-provenance">{PROVENANCE_LABEL[info.provenance]}</span>
        <span className="ip-chip">{info.typeLabel}</span>
        {info.drawn && <span className="ip-chip">Shape: {info.drawn}</span>}
      </p>

      {timeNote && <p className="ip-time-note">{timeNote}</p>}

      <table className="ip-facts">
        <caption className="ip-visually-hidden">Key facts</caption>
        <tbody>
          {facts.map((f) => (
            <tr key={f.label} className={f.missing ? 'is-missing' : undefined}>
              <th scope="row">{f.label}</th>
              <td>
                {f.missing ? (
                  'not in catalogue'
                ) : (
                  <>
                    {f.value}
                    {f.uncertain && (
                      <abbr className="ip-unc" title="Uncertain or disputed value">
                        ±
                      </abbr>
                    )}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(anyUncertain || anyMissing) && (
        <p className="ip-footnote">
          {anyUncertain && <span>± uncertain or disputed value. </span>}
          {anyMissing && (
            <span>“Not in catalogue”: the data source has no value for this field.</span>
          )}
        </p>
      )}

      {info.summary && <p className="ip-summary">{info.summary}</p>}

      <div className="ip-sources">
        <p className="ip-label">Sources</p>
        <ul>
          {[...info.sources, ...perFieldSources].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </div>

      <div className="ip-actions">
        <button
          type="button"
          className="ip-btn"
          disabled={!onFlyTo}
          onClick={onFlyTo}
          aria-describedby={onFlyTo ? undefined : `${headingId}-fly`}
        >
          Fly to
        </button>
        {!onFlyTo && (
          <span id={`${headingId}-fly`} className="ip-muted">
            {flyNote ?? 'No reliable distance, so it is not placed in 3D'}
          </span>
        )}
      </div>
    </div>
  );
}

/** Asynchronous object data with a synchronous cache path (no flicker for loaded data). */
function useObjectInfo(id: string | null): PanelState | null {
  const [fetched, setFetched] = useState<{ id: string; state: PanelState } | null>(null);
  useCatalogue(); // re-read once the catalogues arrive
  const cached = id ? getCachedObjectInfo(id) : undefined;

  useEffect(() => {
    if (!id || cached) return;
    const ac = new AbortController();
    fetchObjectInfo(id, { signal: ac.signal }).then(
      (info) => setFetched({ id, state: { status: 'ready', info } }),
      (err: unknown) => {
        if (ac.signal.aborted) return;
        setFetched({
          id,
          state: { status: 'error', id, message: err instanceof Error ? err.message : String(err) },
        });
      },
    );
    return () => ac.abort();
  }, [id, cached]);

  if (!id) return null;
  if (cached) return { status: 'ready', info: cached };
  if (fetched?.id === id) return fetched.state;
  return { status: 'loading', id };
}

/** Connected panel: shows the store's selected object. */
export function InfoPanel({ store }: { store: AppStore }) {
  const id = useStore(store, (s) => s.selectedId);
  const state = useObjectInfo(id);
  const time = useDisplayTime(store, 4);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const canFly = useStore(store, (s) => (id ? s.navTargets.includes(id) : false));
  const formed = !id || existsAt(id, time.years, store.getState().cosmology.ageYears);

  // move focus to the panel heading when a new object becomes ready (screen readers)
  const readyId = state?.status === 'ready' ? state.info.id : null;
  useEffect(() => {
    if (readyId) headingRef.current?.focus({ preventScroll: true });
  }, [readyId]);

  if (!state) return null;

  // Catalogue values describe objects as observed today; be explicit when the
  // timeline is elsewhere (their past appearance is modelled in Phases 6–7).
  const presentS = store.getState().timeMax.sinceBigBangS;
  const lookbackYears = (presentS - time.sinceBigBangS) / JULIAN_YEAR;
  const timeNote =
    lookbackYears > 1e4
      ? `Values describe this object as observed today. You are viewing T+${timeText(
          time.sinceBigBangS,
        )}; its appearance then is modelled in later phases.`
      : undefined;

  return (
    <InfoPanelView
      state={state}
      timeNote={timeNote}
      onClose={() => store.getState().select(null)}
      headingRef={headingRef}
      onFlyTo={
        canFly && id && formed ? () => store.getState().sendNav({ type: 'flyTo', id }) : undefined
      }
      flyNote={formed ? undefined : 'Not formed yet at this point in time'}
    />
  );
}

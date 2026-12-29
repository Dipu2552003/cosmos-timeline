/**
 * Search palette (Phase 2.5): opened with "/" or Ctrl/⌘+K or the search button.
 *
 * Accessible combobox in a modal dialog: the input owns focus; ↑/↓ move the
 * active option (aria-activedescendant), Enter opens it, Esc closes. Epochs jump
 * the timeline; objects become the current selection (shown by the info panel).
 */

import { existsAt } from '@/content/lifetimes';
import { useStore } from 'zustand';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { CosmicTime } from '@/core/time';
import { buildEpochs } from '@/content/epochs';
import { EPOCH_ALIASES } from '@/content/epochAliases';
import { allObjects, useCatalogue } from '@/catalog/catalogue';
import { PROVENANCE_LABEL } from '@/layers/Layer';
import {
  buildIndex,
  GROUP_LABEL,
  groupResults,
  search,
  type ResultGroup,
  type ResultKind,
  type SearchEntry,
  type SearchResult,
} from '@/search/search';
import type { AppStore } from '@/state/store';
import { timeText } from '../timeline/Timeline';
import { createTrack, defaultSegments } from '../timeline/track';
import { SearchPreview } from './SearchPreview';
import './search.css';

const KIND_GLYPH: Record<ResultKind, string> = {
  epoch: '◷',
  galaxy: '◎',
  star: '✦',
  planet: '●',
  nebula: '☁',
  cluster: '⁘',
  structure: '⌗',
};

const SUGGESTED = [
  'recombination',
  'first-stars',
  'cosmic-noon',
  'today',
  'm31',
  'm42',
  'sun',
  'laniakea',
];

export function SearchPalette({
  store,
  onClose,
  initialQuery = '',
  embedded = false,
}: {
  store: AppStore;
  onClose: () => void;
  /** Pre-filled query (gallery). */
  initialQuery?: string;
  /** Rendered inside a page (gallery): no focus grabbing or scrolling. */
  embedded?: boolean;
}) {
  const { cosmology, timeMax } = store.getState();
  const presentS = timeMax.sinceBigBangS;
  const epochs = useMemo(() => buildEpochs(cosmology, presentS), [cosmology, presentS]);
  const catalogue = useCatalogue();
  const objects = useMemo(() => allObjects(catalogue), [catalogue]);
  const index = useMemo(
    () =>
      buildIndex(
        epochs,
        EPOCH_ALIASES,
        (e) => (e.id === 'today' ? 'Now' : `${timeText(e.startS)} after the Big Bang`),
        objects,
      ),
    [epochs, objects],
  );

  const navTargets = useStore(store, (s) => s.navTargets);
  const previewCtx = useMemo(
    () => ({
      epochs,
      objects,
      cosmology,
      track: createTrack(defaultSegments(presentS)),
      navTargets,
      formed: (id: string) => existsAt(id, store.getState().time.years, cosmology.ageYears),
    }),
    [epochs, objects, cosmology, presentS, navTargets, store],
  );

  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const listId = `${uid}-list`;
  const optionId = (i: number) => `${uid}-opt-${i}`;

  const groups: ResultGroup[] = useMemo(() => {
    if (!query.trim()) {
      const byId = new Map(index.map((e) => [e.id, e]));
      const picks = SUGGESTED.map((id) => byId.get(id)).filter((e): e is SearchEntry => !!e);
      const asResults = picks.map<SearchResult>((entry) => ({
        entry,
        score: 0,
        match: { text: entry.name, isAlias: false, start: -1, end: -1 },
      }));
      return [
        {
          kind: 'epoch',
          label: 'Jump to an epoch',
          results: asResults.filter((r) => r.entry.kind === 'epoch'),
        },
        {
          kind: 'galaxy',
          label: 'Explore',
          results: asResults.filter((r) => r.entry.kind !== 'epoch'),
        },
      ];
    }
    return groupResults(search(index, query, 24));
  }, [index, query]);

  const flat = useMemo(() => groups.flatMap((g) => g.results), [groups]);
  const activeIndex = Math.min(active, Math.max(0, flat.length - 1));

  // focus the input on open; restore focus to whatever had it on close
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    if (embedded) return;
    inputRef.current?.focus();
    return () => previous?.focus?.();
  }, [embedded]);

  // keep the active option scrolled into view
  useEffect(() => {
    if (embedded) return;
    document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: 'nearest' });
  });

  const choose = (r: SearchResult | undefined) => {
    if (!r) return;
    const s = store.getState();
    if (r.entry.kind === 'epoch') {
      const epoch = epochs.find((e) => e.id === r.entry.id);
      if (epoch) {
        s.setTime(
          epoch.id === 'today'
            ? s.timeMax
            : CosmicTime.fromSinceBigBang(epoch.startS, cosmology.ageSeconds),
        );
      }
    } else {
      s.select(r.entry.id);
      if (s.navTargets.includes(r.entry.id)) s.sendNav({ type: 'flyTo', id: r.entry.id });
    }
    onClose();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (flat.length === 0) return;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + d + flat.length) % flat.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(flat[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Tab') {
      e.preventDefault(); // keep focus inside the dialog
    }
  };

  // index of each group's first option within the flat option list
  const groupStart = groups.map((_, gi) =>
    groups.slice(0, gi).reduce((n, g) => n + g.results.length, 0),
  );
  const hasQuery = query.trim().length > 0;

  return (
    <div className="sp-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sp" role="dialog" aria-modal="true" aria-label="Search the universe">
        <div className="sp-field">
          <span className="sp-icon" aria-hidden>
            ⌕
          </span>
          <input
            ref={inputRef}
            className="sp-input"
            type="text"
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls={listId}
            aria-activedescendant={flat.length ? optionId(activeIndex) : undefined}
            aria-autocomplete="list"
            placeholder="Search epochs, galaxies, stars…"
            value={query}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <kbd className="sp-esc">Esc</kbd>
        </div>

        <div className="sp-body">
          <div ref={listRef} id={listId} className="sp-list" role="listbox" aria-label="Results">
            {groups.map((g, gi) => {
              const headingId = `${uid}-g-${g.label}`;
              return (
                <div key={g.label} role="group" aria-labelledby={headingId} className="sp-group">
                  <div id={headingId} className="sp-group-label">
                    {g.label}
                  </div>
                  {g.results.map((r, ri) => {
                    const idx = groupStart[gi]! + ri;
                    return (
                      <Option
                        key={`${r.entry.kind}-${r.entry.id}`}
                        id={optionId(idx)}
                        result={r}
                        active={idx === activeIndex}
                        onHover={() => setActive(idx)}
                        onChoose={() => choose(r)}
                      />
                    );
                  })}
                </div>
              );
            })}
            {hasQuery && flat.length === 0 && (
              <div className="sp-empty" role="status">
                <p>
                  No matches for <strong>“{query.trim()}”</strong>.
                </p>
                <p>
                  Try a common name (Andromeda), a catalogue number (M31, NGC 224) or an epoch (CMB,
                  first stars). Full catalogues arrive in Phase 8.
                </p>
              </div>
            )}
          </div>
          <SearchPreview id={`${uid}-preview`} result={flat[activeIndex]} ctx={previewCtx} />
        </div>

        <div className="sp-footer">
          <span aria-live="polite">
            {hasQuery ? `${flat.length} result${flat.length === 1 ? '' : 's'}` : 'Suggestions'}
          </span>
          <span className="sp-keys" aria-hidden>
            <kbd>↑</kbd>
            <kbd>↓</kbd> navigate <kbd>↵</kbd> open <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}

function Option({
  id,
  result,
  active,
  onHover,
  onChoose,
}: {
  id: string;
  result: SearchResult;
  active: boolean;
  onHover: () => void;
  onChoose: () => void;
}) {
  const { entry, match } = result;
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      className={`sp-option${active ? ' is-active' : ''}`}
      onPointerMove={onHover}
      onClick={onChoose}
    >
      <span className="sp-glyph" aria-hidden title={GROUP_LABEL[entry.kind]}>
        {KIND_GLYPH[entry.kind]}
      </span>
      <span className="sp-text">
        <span className="sp-name">
          {!match.isAlias ? (
            <Highlight text={entry.name} start={match.start} end={match.end} />
          ) : (
            entry.name
          )}
        </span>
        <span className="sp-detail">
          {match.isAlias && (
            <>
              <Highlight text={match.text} start={match.start} end={match.end} />
              {' · '}
            </>
          )}
          {entry.detail}
        </span>
      </span>
      <span className="sp-chips">
        {entry.uncertain && <span className="sp-chip">Uncertain</span>}
        {entry.sample ? (
          <span className="sp-chip is-sample">Sample data</span>
        ) : (
          <span className="sp-chip">{PROVENANCE_LABEL[entry.provenance]}</span>
        )}
      </span>
    </div>
  );
}

function Highlight({ text, start, end }: { text: string; start: number; end: number }) {
  if (start < 0 || end <= start) return <>{text}</>;
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

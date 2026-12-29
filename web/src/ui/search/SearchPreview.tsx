/**
 * Detail preview for the active search result (Phase 2.5b): what you will get
 * before you open it. Epochs show the physical state at that time and where it
 * sits on the timeline; objects show type, aliases, key facts and provenance.
 */

import type { Cosmology } from '@/core/cosmology';
import { fmt } from '@/core/units';
import type { Epoch } from '@/content/epochs';
import type { ObjectInfo } from '@/content/objects';
import { PROVENANCE_LABEL } from '@/layers/Layer';
import { GROUP_LABEL, type SearchResult } from '@/search/search';
import { sci } from '../format';
import { timeText } from '../timeline/Timeline';
import type { Track } from '../timeline/track';

const pct = (p: number) => `${(p * 100).toFixed(2)}%`;
const num = (v: number) => sci(fmt(Math.abs(v) < 1e-6 ? 0 : v, 4));

export interface PreviewContext {
  epochs: readonly Epoch[];
  objects: readonly ObjectInfo[];
  cosmology: Cosmology;
  track: Track;
  /** Objects the camera can fly to (empty in previews without a 3D view). */
  navTargets?: readonly string[];
  /** Whether an object exists at the current cosmic time (default: yes). */
  formed?: (id: string) => boolean;
}

export function SearchPreview({
  id,
  result,
  ctx,
}: {
  id: string;
  result: SearchResult | undefined;
  ctx: PreviewContext;
}) {
  if (!result) {
    return (
      <section id={id} className="spv spv-empty" aria-label="Preview">
        <p>Highlight a result to preview it.</p>
      </section>
    );
  }
  const { entry } = result;
  return (
    <section id={id} className="spv" aria-label={`Preview: ${entry.name}`}>
      <p className="spv-kicker">{GROUP_LABEL[entry.kind]}</p>
      <h2 className="spv-name">{entry.name}</h2>
      {entry.kind === 'epoch' ? (
        <EpochPreview epoch={ctx.epochs.find((e) => e.id === entry.id)} ctx={ctx} />
      ) : (
        <ObjectPreview
          obj={ctx.objects.find((o) => o.id === entry.id)}
          canFly={!!ctx.navTargets?.includes(entry.id)}
          formed={ctx.formed?.(entry.id) ?? true}
        />
      )}
    </section>
  );
}

function Chips({
  provenance,
  sample,
  uncertain,
}: {
  provenance: Epoch['provenance'];
  sample?: boolean;
  uncertain?: boolean;
}) {
  return (
    <p className="spv-chips">
      {sample ? (
        <span className="spv-chip is-sample">Sample data</span>
      ) : (
        <span className="spv-chip">{PROVENANCE_LABEL[provenance]}</span>
      )}
      {uncertain && <span className="spv-chip">Uncertain</span>}
    </p>
  );
}

function EpochPreview({ epoch, ctx }: { epoch: Epoch | undefined; ctx: PreviewContext }) {
  if (!epoch) return null;
  const st = ctx.cosmology.stateAtSeconds(epoch.startS);
  const isToday = epoch.id === 'today';
  const p0 = ctx.track.toPosition(epoch.startS);
  const p1 = epoch.endS !== undefined ? ctx.track.toPosition(epoch.endS) : undefined;
  return (
    <>
      <Chips provenance={epoch.provenance} {...(epoch.uncertain ? { uncertain: true } : {})} />
      <dl className="spv-facts">
        <div>
          <dt>{epoch.endS !== undefined ? 'From' : 'Time'}</dt>
          <dd>{isToday ? 'Now' : `${timeText(epoch.startS)} after the Big Bang`}</dd>
        </div>
        {epoch.endS !== undefined && (
          <div>
            <dt>Until</dt>
            <dd>{timeText(epoch.endS)}</dd>
          </div>
        )}
        <div>
          <dt>Redshift z</dt>
          <dd>{num(st.redshift)}</dd>
        </div>
        <div>
          <dt>CMB temperature</dt>
          <dd>{num(st.temperatureK)} K</dd>
        </div>
        <div>
          <dt>Scale factor a</dt>
          <dd>{num(st.scaleFactor)}</dd>
        </div>
      </dl>
      <div className="spv-track" aria-hidden>
        {ctx.track.boundaries.slice(1, -1).map((b) => (
          <span key={b} className="spv-track-boundary" style={{ left: pct(b) }} />
        ))}
        {p1 !== undefined ? (
          <span
            className="spv-track-range"
            style={{ left: pct(p0), width: pct(Math.max(0.004, p1 - p0)) }}
          />
        ) : (
          <span className="spv-track-mark" style={{ left: pct(p0) }} />
        )}
      </div>
      <p className="spv-note">Basis: {epoch.basis}</p>
      <p className="spv-action">
        <kbd>↵</kbd> Jump the timeline here
      </p>
    </>
  );
}

function ObjectPreview({
  obj,
  canFly,
  formed,
}: {
  obj: ObjectInfo | undefined;
  canFly: boolean;
  formed: boolean;
}) {
  if (!obj) return null;
  return (
    <>
      <p className="spv-type">{obj.typeLabel}</p>
      {obj.aliases.length > 0 && <p className="spv-aliases">{obj.aliases.join(' · ')}</p>}
      <Chips provenance={obj.provenance} sample={obj.sample} />
      {obj.drawn && <p className="spv-note">Shape: {obj.drawn}</p>}
      <dl className="spv-facts">
        {obj.facts.slice(0, 4).map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>
              {f.value}
              {f.uncertain && (
                <span className="spv-uncertain" title="Uncertain value">
                  {' '}
                  ±
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {obj.summary && <p className="spv-summary">{obj.summary}</p>}
      <p className="spv-note">{obj.sources.join(' · ')}</p>
      <p className="spv-action">
        <kbd>↵</kbd>{' '}
        {!formed
          ? 'Show details · not formed yet at this point in time'
          : canFly
            ? 'Fly there and show details'
            : 'Show details · no position yet (catalogues, Phase 8)'}
      </p>
    </>
  );
}

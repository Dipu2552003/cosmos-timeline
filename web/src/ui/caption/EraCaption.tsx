/**
 * Era caption (Phase 5.6): what you are looking at and what it rests on. Also
 * carries the "not formed yet" notice from the place-and-time rule.
 */

import { useStore } from 'zustand';
import { eraCaption, eraState } from '@/core/era';
import { PROVENANCE_LABEL } from '@/layers/Layer';
import type { AppStore } from '@/state/store';
import { useDisplayTime } from '../useDisplayTime';
import './caption.css';

export function EraCaption({ store }: { store: AppStore }) {
  const time = useDisplayTime(store);
  const notice = useStore(store, (s) => s.regionNotice);
  const { cosmology, timeMax } = store.getState();
  // at the present the view speaks for itself
  if (!notice && !time.isBefore(timeMax)) return null;
  const c = eraCaption(eraState(cosmology, time.sinceBigBangS));
  return (
    <aside className="era-caption" role="status">
      <p className="era-caption-title">
        {c.title}
        <span className="shell-chip">{PROVENANCE_LABEL[c.provenance]}</span>
      </p>
      <p>{c.text}</p>
      {notice && <p className="era-caption-notice">{notice}</p>}
    </aside>
  );
}

import type { Epoch } from './epochs';

export interface EpochStatus {
  epoch: Epoch;
  /** 'within' a range epoch, or 'after' the most recent instant milestone. */
  relation: 'within' | 'after';
}

/**
 * The epoch that best describes time `t` (seconds since the Big Bang): the
 * innermost range containing t, otherwise the most recent milestone before t.
 */
export function currentEpoch(epochs: readonly Epoch[], t: number): EpochStatus | null {
  let range: Epoch | null = null;
  let last: Epoch | null = null;
  for (const e of epochs) {
    if (e.endS !== undefined) {
      if (t >= e.startS && t <= e.endS && (!range || e.startS >= range.startS)) range = e;
    } else if (e.startS <= t && (!last || e.startS >= last.startS)) {
      last = e;
    }
  }
  if (range && (!last || range.startS >= last.startS)) return { epoch: range, relation: 'within' };
  if (last) return { epoch: last, relation: 'after' };
  return range ? { epoch: range, relation: 'within' } : null;
}

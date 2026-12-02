/**
 * Adaptive ruler ticks for any zoomed view of the timeline.
 *
 *  - Full view: the curated ruler (`buildRulerTicks`).
 *  - Log segments: decades (with 2× and 5× fill-ins, or 1–9× when zoomed into
 *    less than a decade), in seconds below 1 yr and in years above.
 *  - Linear stretches: "nice" steps (1, 2, 5 × 10ⁿ) in years or seconds.
 *  - Near the present (span < 3000 yr): calendar years, months or days (UTC).
 *
 * Labels are thinned greedily so they never sit closer than `minSpacing` of the
 * visible width.
 */

import { DAY, GYR, HOUR, JULIAN_YEAR, KYR, MINUTE, MYR } from '@/core/units';
import { J2000_UNIX_MS } from '@/core/time';
import { buildRulerTicks, type RulerTick } from './ruler';
import type { Track } from './track';
import { isFullView, span, toScreen, type View } from './view';

export interface ViewTickContext {
  presentS: number;
  /** Cosmic age at J2000 in seconds (to convert to calendar dates). */
  ageS: number;
}

interface Candidate {
  seconds: number;
  label: string;
}

const SUP: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};
const sup = (n: number) => String(n).replace(/[-0-9]/g, (c) => SUP[c] ?? c);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Up to 4 significant digits, trailing zeros removed. */
const num = (v: number) => String(Number(v.toPrecision(4)));

/** Compact label for a time in seconds since the Big Bang. */
export function tickLabel(seconds: number): string {
  if (seconds < 1) {
    const e = Math.floor(Math.log10(seconds) + 1e-9);
    const m = Number((seconds / 10 ** e).toPrecision(3));
    return m === 1 ? `10${sup(e)} s` : `${num(m)}×10${sup(e)} s`;
  }
  const y = seconds / JULIAN_YEAR;
  if (y >= GYR) return `${num(y / GYR)} Gyr`;
  if (y >= MYR) return `${num(y / MYR)} Myr`;
  if (y >= KYR) return `${num(y / KYR)} kyr`;
  if (y >= 1) return `${num(y)} yr`;
  if (seconds >= DAY) return `${num(seconds / DAY)} d`;
  if (seconds >= HOUR) return `${num(seconds / HOUR)} h`;
  if (seconds >= MINUTE) return `${num(seconds / MINUTE)} min`;
  return `${num(seconds)} s`;
}

/** 1, 2 or 5 × 10ⁿ step close to `rough`. */
function niceStep(rough: number): number {
  const e = Math.floor(Math.log10(rough));
  const f = rough / 10 ** e;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * 10 ** e;
}

function logCandidates(ta: number, tb: number): Candidate[] {
  const out: Candidate[] = [];
  const pass = (lo: number, hi: number, unit: number) => {
    if (!(hi > lo)) return;
    const a = lo / unit;
    const b = hi / unit;
    const decades = Math.log10(b / a);
    const mant = decades > 8 ? [1] : decades > 1.5 ? [1, 2, 5] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
    for (let k = Math.floor(Math.log10(a)); k <= Math.ceil(Math.log10(b)); k++) {
      for (const m of mant) {
        const v = m * 10 ** k;
        // tolerance: window edges come from a round trip through track positions
        if (v >= a * (1 - 1e-9) && v <= b * (1 + 1e-9)) {
          out.push({ seconds: v * unit, label: tickLabel(v * unit) });
        }
      }
    }
  };
  pass(ta, Math.min(tb, JULIAN_YEAR), 1);
  pass(Math.max(ta, JULIAN_YEAR), tb, JULIAN_YEAR);
  return out;
}

/** Display unit (in seconds) and name for a time of this magnitude. */
function displayUnit(seconds: number): [number, string] {
  const y = seconds / JULIAN_YEAR;
  if (y >= GYR) return [GYR * JULIAN_YEAR, 'Gyr'];
  if (y >= MYR) return [MYR * JULIAN_YEAR, 'Myr'];
  if (y >= KYR) return [KYR * JULIAN_YEAR, 'kyr'];
  if (y >= 1) return [JULIAN_YEAR, 'yr'];
  if (seconds >= DAY) return [DAY, 'd'];
  if (seconds >= HOUR) return [HOUR, 'h'];
  if (seconds >= MINUTE) return [MINUTE, 'min'];
  return [1, 's'];
}

/** Decimals beyond which labels switch to "anchor + offsets". */
const MAX_DECIMALS = 3;

function linearCandidates(ta: number, tb: number, target: number): Candidate[] {
  const unit = tb - ta >= JULIAN_YEAR ? JULIAN_YEAR : 1;
  const a = ta / unit;
  const b = tb / unit;
  const step = niceStep((b - a) / target);
  const values: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b; v += step) values.push(v * unit);

  // labels precise enough to tell neighbouring ticks apart
  const [u, name] = displayUnit(tb);
  const decimals = Math.max(0, Math.ceil(-Math.log10((step * unit) / u) - 1e-9));
  if (decimals <= MAX_DECIMALS) {
    return values.map((s) => ({ seconds: s, label: `${(s / u).toFixed(decimals)} ${name}` }));
  }
  // too many digits (e.g. kyr steps at 13.8 Gyr): first tick is the anchor, others offsets
  const base = values[0]!;
  return values.map((s, i) => ({
    seconds: s,
    label:
      i === 0 ? `${(s / u).toFixed(Math.min(decimals, 6))} ${name}` : `+${tickLabel(s - base)}`,
  }));
}

/** Calendar ticks (UTC) for windows near the present. */
function calendarCandidates(ta: number, tb: number, ageS: number, target: number): Candidate[] {
  const toMs = (s: number) => J2000_UNIX_MS + (s - ageS) * 1000;
  const toS = (ms: number) => ageS + (ms - J2000_UNIX_MS) / 1000;
  const msA = toMs(ta);
  const msB = toMs(tb);
  const years = (tb - ta) / JULIAN_YEAR;
  const out: Candidate[] = [];
  const yearLabel = (y: number) => (y <= 0 ? `${1 - y} BCE` : String(y));

  if (years > 4) {
    const step = Math.max(1, niceStep(years / target));
    const y0 = new Date(msA).getUTCFullYear();
    for (let y = Math.ceil(y0 / step) * step; ; y += step) {
      const d = new Date(0);
      d.setUTCFullYear(y, 0, 1);
      const ms = d.getTime();
      if (ms > msB) break;
      if (ms >= msA) out.push({ seconds: toS(ms), label: yearLabel(y) });
    }
  } else if ((msB - msA) / 86400e3 > 120) {
    const months = (msB - msA) / (30.44 * 86400e3);
    const step = [1, 2, 3, 6, 12].find((s) => months / s <= target) ?? 12;
    const d = new Date(msA);
    let y = d.getUTCFullYear();
    let m = d.getUTCMonth() + 1;
    for (;;) {
      if (m > 11) {
        y += Math.floor(m / 12);
        m %= 12;
      }
      const ms = Date.UTC(y, m, 1);
      if (ms > msB) break;
      if (m % step === 0) {
        out.push({ seconds: toS(ms), label: m === 0 ? String(y) : `${MONTHS[m]} ${y}` });
      }
      m += 1;
    }
  } else if ((msB - msA) / 86400e3 < 3) {
    // hours (UTC); time resolution near the present is ~1 min (see view.ts)
    const hours = (msB - msA) / 3600e3;
    const step = [1, 2, 3, 6, 12].find((s) => hours / s <= target) ?? 12;
    let ms = Math.ceil(msA / 3600e3) * 3600e3;
    for (; ms <= msB; ms += 3600e3) {
      const d = new Date(ms);
      const h = d.getUTCHours();
      if (h % step !== 0) continue;
      const label =
        h === 0
          ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
          : `${String(h).padStart(2, '0')}:00`;
      out.push({ seconds: toS(ms), label });
    }
  } else {
    const days = (msB - msA) / 86400e3;
    const step = [1, 2, 7, 14].find((s) => days / s <= target) ?? 14;
    const start = new Date(msA);
    let ms = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 1);
    for (let i = 0; ms <= msB; i++, ms += 86400e3) {
      const d = new Date(ms);
      if (step === 1 || i % step === 0) {
        out.push({ seconds: toS(ms), label: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` });
      }
    }
  }
  return out;
}

/**
 * Ticks for the visible window. Positions are track positions; each labelled
 * tick is at least `minSpacing` of the visible width from its labelled neighbours.
 */
export function buildViewTicks(
  track: Track,
  view: View,
  ctx: ViewTickContext,
  { target = 7, minSpacing = 0.075 } = {},
): RulerTick[] {
  if (isFullView(view)) return buildRulerTicks(track, ctx.presentS);

  const candidates: Candidate[] = [];
  track.segments.forEach((seg, i) => {
    const a = Math.max(view.start, track.boundaries[i]!);
    const b = Math.min(view.end, track.boundaries[i + 1]!);
    if (!(b > a)) return;
    const ta = track.toSeconds(a);
    const tb = track.toSeconds(b);
    const nearPresent =
      seg.scale === 'linear' &&
      tb >= ctx.presentS - 1e4 * JULIAN_YEAR &&
      tb - ta < 3000 * JULIAN_YEAR;
    if (nearPresent) candidates.push(...calendarCandidates(ta, tb, ctx.ageS, target));
    else if (seg.scale === 'log' && tb / ta > 3) candidates.push(...logCandidates(ta, tb));
    else candidates.push(...linearCandidates(ta, tb, target));
  });

  const ticks: RulerTick[] = [];
  let lastLabelled = -Infinity;
  candidates
    .map((c) => ({ ...c, position: track.toPosition(c.seconds) }))
    .sort((x, y) => x.position - y.position)
    .forEach((c) => {
      const x = toScreen(c.position, view);
      if (x < -0.001 || x > 1.001) return;
      if (x - lastLabelled >= minSpacing) {
        ticks.push({ position: c.position, label: c.label });
        lastLabelled = x;
      } else {
        ticks.push({ position: c.position });
      }
    });
  for (const b of track.boundaries) {
    const x = toScreen(b, view);
    if (x >= 0 && x <= 1) ticks.push({ position: b, major: true });
  }
  return ticks.sort((x, y) => x.position - y.position);
}

/** Human description of the visible window, e.g. "1.20 Gyr – 2.40 Gyr". */
export function describeView(track: Track, view: View): string {
  const a = track.toSeconds(view.start);
  const b = track.toSeconds(view.end);
  // log windows read naturally as a range; narrow linear windows as width + position
  if (b / a > 2) return `${tickLabel(a)} – ${tickLabel(b)}`;
  const [u, name] = displayUnit(b);
  const mid = (a + b) / 2;
  const decimals = Math.min(6, Math.max(1, Math.ceil(-Math.log10((b - a) / u)) + 1));
  return `${tickLabel(b - a)} window at ${(mid / u).toFixed(decimals)} ${name}`;
}

export { span as viewSpan };

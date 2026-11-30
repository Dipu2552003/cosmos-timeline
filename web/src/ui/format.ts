/** UI number formatting that splits values and units for typographic layouts. */

import { DAY, GYR, HOUR, KYR, MINUTE, MYR, fmt, yearsToSeconds } from '@/core/units';

export interface ValueUnit {
  value: string;
  unit: string;
}

/** Cosmic time (years since the Big Bang) as a value + unit pair, e.g. { "3.28", "Gyr" }. */
export function cosmicTimeParts(years: number, digits = 3): ValueUnit {
  const abs = Math.abs(years);
  if (abs >= GYR) return { value: fmt(years / GYR, digits), unit: 'Gyr' };
  if (abs >= MYR) return { value: fmt(years / MYR, digits), unit: 'Myr' };
  if (abs >= KYR) return { value: fmt(years / KYR, digits), unit: 'kyr' };
  if (abs >= 1) return { value: fmt(years, digits), unit: 'yr' };
  const s = yearsToSeconds(years);
  if (s >= DAY) return { value: fmt(s / DAY, digits), unit: 'days' };
  if (s >= HOUR) return { value: fmt(s / HOUR, digits), unit: 'h' };
  if (s >= MINUTE) return { value: fmt(s / MINUTE, digits), unit: 'min' };
  return { value: fmt(s, digits), unit: 's' };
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

/** Pretty scientific notation with a × 10ⁿ superscript ("1.23e-3" → "1.23 × 10⁻³"). */
export function sci(text: string): string {
  const m = /^(-?[\d.]+)e([+-]?\d+)$/.exec(text);
  if (!m) return text;
  const exp = m[2]!.replace('+', '').replace(/[-0-9]/g, (c) => SUP[c] ?? c);
  return `${m[1]} × 10${exp}`;
}

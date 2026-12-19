/**
 * Physical units and constants. Canonical units inside the engine:
 *   length = metres, time (physical) = seconds, cosmic time = years.
 * All values are IAU / CODATA exact or conventional definitions.
 */

// ---- Length (metres) -------------------------------------------------------
export const METER = 1;
export const KILOMETER = 1e3;
/** IAU 2012 exact astronomical unit. */
export const AU = 1.495978707e11;
/** Light year (Julian year × c). */
export const LIGHT_YEAR = 9.4607304725808e15;
/** IAU 2015 parsec = 648000/π AU. */
export const PARSEC = (648000 / Math.PI) * AU; // ≈ 3.0856775814913673e16 m
export const KILOPARSEC = 1e3 * PARSEC;
export const MEGAPARSEC = 1e6 * PARSEC;
export const GIGAPARSEC = 1e9 * PARSEC;

// ---- Time ------------------------------------------------------------------
export const SECOND = 1;
export const MINUTE = 60;
export const HOUR = 3600;
export const DAY = 86400;
/** Julian year in seconds (IAU convention for light year and astronomy). */
export const JULIAN_YEAR = 365.25 * DAY;

export const YEAR = 1; // cosmic-time unit
export const KYR = 1e3;
export const MYR = 1e6;
export const GYR = 1e9;

export const secondsToYears = (s: number): number => s / JULIAN_YEAR;
export const yearsToSeconds = (yr: number): number => yr * JULIAN_YEAR;

// ---- Physical constants ----------------------------------------------------
/** Speed of light in vacuum, m/s (exact). */
export const SPEED_OF_LIGHT = 299_792_458;

// ---- Formatting ------------------------------------------------------------

/** Significant-digit formatting; exponent form outside [1e-2, 1e4) (incl. after rounding). */
export const fmt = (v: number, digits = 3): string => {
  if (v === 0) return '0';
  if (!Number.isFinite(v)) return String(v);
  const p = v.toPrecision(digits); // may itself switch to exponent form, e.g. 999.9 → "1.00e+3"
  const abs = Math.abs(Number(p));
  if (abs >= 1e4 || abs < 1e-2 || p.includes('e')) {
    return v.toExponential(digits - 1).replace('e+', 'e');
  }
  return p;
};

/** [lower threshold, unit, label] — light years are used for the stellar neighbourhood
 * (familiar to the public), parsecs beyond ~1000 ly as is usual in astronomy. */
const LENGTH_UNITS: ReadonlyArray<readonly [number, number, string]> = [
  [GIGAPARSEC, GIGAPARSEC, 'Gpc'],
  [MEGAPARSEC, MEGAPARSEC, 'Mpc'],
  [KILOPARSEC, KILOPARSEC, 'kpc'],
  [1000 * LIGHT_YEAR, PARSEC, 'pc'],
  [0.1 * LIGHT_YEAR, LIGHT_YEAR, 'ly'],
  [0.01 * AU, AU, 'AU'],
  [KILOMETER, KILOMETER, 'km'],
  [METER, METER, 'm'],
];

/** Human-readable distance, choosing an astronomical unit appropriate to the magnitude. */
export function formatDistance(meters: number, digits = 3): string {
  const abs = Math.abs(meters);
  for (const [threshold, unit, name] of LENGTH_UNITS) {
    if (abs >= threshold) return `${fmt(meters / unit, digits)} ${name}`;
  }
  return `${fmt(meters, digits)} m`;
}

/**
 * Human-readable speed: m/s and km/s, then multiples of c, then distance per
 * second once multiples of c stop meaning anything (navigation speed is not physical).
 */
export function formatSpeed(mps: number, digits = 3): string {
  const abs = Math.abs(mps);
  if (abs < KILOMETER) return `${fmt(mps, digits)} m/s`;
  if (abs < 0.01 * SPEED_OF_LIGHT) return `${fmt(mps / KILOMETER, digits)} km/s`;
  if (abs < 1e4 * SPEED_OF_LIGHT) return `${fmt(mps / SPEED_OF_LIGHT, digits)} c`;
  return `${formatDistance(mps, digits)}/s`;
}

/** Human-readable cosmic time (input in years). */
export function formatCosmicTime(years: number, digits = 3): string {
  const abs = Math.abs(years);
  if (abs >= GYR) return `${fmt(years / GYR, digits)} Gyr`;
  if (abs >= MYR) return `${fmt(years / MYR, digits)} Myr`;
  if (abs >= KYR) return `${fmt(years / KYR, digits)} kyr`;
  if (abs >= 1) return `${fmt(years, digits)} yr`;
  const s = yearsToSeconds(years);
  if (s >= DAY) return `${fmt(s / DAY, digits)} days`;
  if (s >= HOUR) return `${fmt(s / HOUR, digits)} h`;
  if (s >= MINUTE) return `${fmt(s / MINUTE, digits)} min`;
  return `${fmt(s, digits)} s`;
}

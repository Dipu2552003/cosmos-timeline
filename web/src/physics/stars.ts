/**
 * Stellar photometry and colour.
 *
 * Colour: a star's spectrum is approximated by a blackbody at its effective
 * temperature. The spectrum is integrated against the CIE 1931 2° colour-matching
 * functions (multi-lobe Gaussian fit of Wyman, Sloan & Shirley 2013, JCGT 2(2))
 * to get XYZ, then converted to linear sRGB (D65) and normalised so the
 * brightest channel is 1. Brightness is handled separately (magnitudes).
 *
 * Magnitudes: m − M = 5 log10(d / 10 pc); a flux ratio of 100 is 5 magnitudes.
 */

/** Absolute bolometric-ish visual magnitude of the Sun (M_V). */
export const SUN_ABS_MAG = 4.83;

const H = 6.62607015e-34; // Planck constant, J s (exact)
const C = 299792458; // m/s (exact)
const KB = 1.380649e-23; // Boltzmann constant, J/K (exact)

/** Planck spectral radiance B_λ(T) (arbitrary units are fine for colour). */
export function planck(lambdaNm: number, temperatureK: number): number {
  const l = lambdaNm * 1e-9;
  return (2 * H * C * C) / (l ** 5 * (Math.exp((H * C) / (l * KB * temperatureK)) - 1));
}

/** Piecewise Gaussian used by the Wyman et al. CMF fit. */
function g(x: number, mu: number, s1: number, s2: number): number {
  const t = (x - mu) / (x < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
}

/** CIE 1931 2° colour-matching functions (Wyman, Sloan & Shirley 2013 fit). */
export function cieCmf(lambdaNm: number): [number, number, number] {
  const l = lambdaNm;
  const x =
    1.056 * g(l, 599.8, 37.9, 31.0) +
    0.362 * g(l, 442.0, 16.0, 26.7) -
    0.065 * g(l, 501.1, 20.4, 26.2);
  const y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
  const z = 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
  return [x, y, z];
}

/** CIE XYZ of a blackbody (unnormalised). */
export function blackbodyXYZ(temperatureK: number): [number, number, number] {
  let X = 0;
  let Y = 0;
  let Z = 0;
  for (let l = 380; l <= 780; l += 2) {
    const b = planck(l, temperatureK);
    const [x, y, z] = cieCmf(l);
    X += b * x;
    Y += b * y;
    Z += b * z;
  }
  return [X, Y, Z];
}

/** CIE 1931 chromaticity (x, y) of a blackbody. */
export function blackbodyChromaticity(temperatureK: number): [number, number] {
  const [X, Y, Z] = blackbodyXYZ(temperatureK);
  const s = X + Y + Z;
  return [X / s, Y / s];
}

/** XYZ → linear sRGB (IEC 61966-2-1, D65). */
export function xyzToLinearSrgb([X, Y, Z]: [number, number, number]): [number, number, number] {
  return [
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.204 * Y + 1.057 * Z,
  ];
}

/**
 * Linear-sRGB colour of a blackbody, normalised so the largest channel is 1
 * (out-of-gamut negative components are clipped to 0).
 */
export function blackbodyColor(temperatureK: number): [number, number, number] {
  const rgb = xyzToLinearSrgb(blackbodyXYZ(temperatureK)).map((v) => Math.max(0, v));
  const m = Math.max(...rgb, 1e-12);
  return [rgb[0]! / m, rgb[1]! / m, rgb[2]! / m];
}

const LUT_MIN = 1000;
const LUT_MAX = 50000;
const LUT_N = 256;
let lut: Float32Array | null = null;

/** Fast colour lookup (log-spaced table of `blackbodyColor`), for bulk star generation. */
export function blackbodyColorFast(
  temperatureK: number,
  out: Float32Array | number[],
  offset = 0,
): void {
  if (!lut) {
    lut = new Float32Array(LUT_N * 3);
    for (let i = 0; i < LUT_N; i++) {
      const t = LUT_MIN * (LUT_MAX / LUT_MIN) ** (i / (LUT_N - 1));
      lut.set(blackbodyColor(t), i * 3);
    }
  }
  const f =
    (Math.log(Math.min(LUT_MAX, Math.max(LUT_MIN, temperatureK)) / LUT_MIN) /
      Math.log(LUT_MAX / LUT_MIN)) *
    (LUT_N - 1);
  const i = Math.min(LUT_N - 2, Math.floor(f));
  const w = f - i;
  for (let c = 0; c < 3; c++)
    out[offset + c] = lut[i * 3 + c]! * (1 - w) + lut[(i + 1) * 3 + c]! * w;
}

// --- magnitudes -------------------------------------------------------------------

/** Flux ratio for a magnitude difference Δm = m1 − m2 (F1/F2). */
export const fluxRatio = (deltaMag: number): number => 10 ** (-0.4 * deltaMag);

/** Apparent magnitude from absolute magnitude and distance in parsecs. */
export const apparentMagnitude = (absMag: number, distancePc: number): number =>
  absMag + 5 * Math.log10(distancePc) - 5;

/** Luminosity in solar units from absolute visual magnitude. */
export const luminosityFromAbsMag = (absMag: number): number => fluxRatio(absMag - SUN_ABS_MAG);

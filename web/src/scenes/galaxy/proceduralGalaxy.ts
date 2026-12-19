/**
 * Procedural Milky-Way-like star field (Phase 3, provenance: PROCEDURAL).
 *
 * A statistically plausible galaxy, not real stars: real catalogues arrive in
 * Phase 8 and replace this layer. Components:
 *  - exponential stellar disk (radial scale length ~2.6 kpc, scale height
 *    ~0.3 kpc for old stars and ~0.1 kpc for young hot stars) with a
 *    logarithmic-spiral density modulation that is strong for young stars;
 *  - a flattened bulge of old stars.
 * Each sampled star is a *representative* of many real stars; the sample is
 * weighted towards luminous types so the visible sky is not empty.
 *
 * Output is sorted brightest first, so drawing the first N stars (quality
 * tiers) keeps the most visible ones.
 */

import { createRng, gaussian, type Rng } from '@/core/random';
import { KILOPARSEC, PARSEC } from '@/core/units';
import { blackbodyColorFast } from '@/physics/stars';

export interface GalaxyStars {
  count: number;
  /** xyz in metres, galaxy frame (disk in the x–z plane, y up). */
  positions: Float32Array;
  /** Linear-sRGB colour per star (max channel 1). */
  colors: Float32Array;
  /** Absolute visual magnitude per star. */
  absMag: Float32Array;
}

export interface GalaxyOptions {
  count: number;
  seed?: number;
  /** Keep this point (e.g. the Sun, metres) free of stars within `clearRadius`. */
  clearCentre?: [number, number, number];
  clearRadius?: number;
  diskScaleLength?: number;
  arms?: number;
  /** Spiral pitch angle in radians. */
  pitch?: number;
  /** Multiplies every length (disk, bulge, extent): 1 = Milky-Way-sized. */
  scale?: number;
  /** Fraction of stars in the bulge (default 0.15). */
  bulgeFraction?: number;
}

interface StellarClass {
  weight: number;
  t: [number, number];
  m: [number, number];
  young: boolean;
}

/** Representative (visibility-weighted) mix of stellar types. */
const CLASSES: readonly StellarClass[] = [
  { weight: 0.004, t: [30000, 42000], m: [-5.5, -4], young: true }, // O
  { weight: 0.05, t: [10000, 30000], m: [-3, 0.5], young: true }, // B
  { weight: 0.08, t: [7500, 10000], m: [0.5, 2.5], young: true }, // A
  { weight: 0.12, t: [6000, 7500], m: [2.5, 4], young: false }, // F
  { weight: 0.15, t: [5200, 6000], m: [4, 5.5], young: false }, // G
  { weight: 0.2, t: [3700, 5200], m: [5.5, 8], young: false }, // K
  { weight: 0.3, t: [2400, 3700], m: [8, 14], young: false }, // M dwarfs
  { weight: 0.096, t: [3500, 5000], m: [-1, 1], young: false }, // K/M giants
];
const TOTAL = CLASSES.reduce((s, c) => s + c.weight, 0);

function pickClass(r: Rng, oldOnly: boolean): StellarClass {
  for (;;) {
    let u = r() * TOTAL;
    for (const c of CLASSES) {
      u -= c.weight;
      if (u <= 0) {
        if (oldOnly && c.young) break; // resample: bulges have no young stars
        return c;
      }
    }
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Exponential sample with mean `scale`. */
const expSample = (r: Rng, scale: number) => -scale * Math.log(1 - r());

export function generateGalaxyStars(opts: GalaxyOptions): GalaxyStars {
  const {
    count,
    seed = 2026,
    clearCentre,
    clearRadius = 0,
    scale = 1,
    bulgeFraction = 0.15,
    diskScaleLength = 2.6 * KILOPARSEC * scale,
    arms = 4,
    pitch = (12 * Math.PI) / 180,
  } = opts;
  const r = createRng(seed);
  const pos = new Float64Array(count * 3);
  const absMag = new Float32Array(count);
  const temp = new Float32Array(count);
  const rMax = 16 * KILOPARSEC * scale;
  const r0 = 3 * KILOPARSEC * scale;
  const tanPitch = Math.tan(pitch);

  let n = 0;
  while (n < count) {
    const bulge = r() < bulgeFraction;
    const cls = pickClass(r, bulge);
    let x: number;
    let y: number;
    let z: number;
    if (bulge) {
      // flattened exponential sphere
      const rad = expSample(r, 0.7 * KILOPARSEC * scale);
      const th = r() * Math.PI * 2;
      const cphi = 2 * r() - 1;
      const sphi = Math.sqrt(1 - cphi * cphi);
      x = rad * sphi * Math.cos(th);
      z = rad * sphi * Math.sin(th);
      y = rad * cphi * 0.6;
    } else {
      // surface density ∝ R e^{-R/h}  →  R = −h ln(u1 u2)
      const R = -diskScaleLength * Math.log((1 - r()) * (1 - r()));
      if (R > rMax) continue;
      let th = r() * Math.PI * 2;
      // spiral arms: accept with probability ∝ 1 + A cos(m(θ − ln(R/r0)/tan p))
      const A = cls.young ? 0.92 : 0.25;
      const phase = arms * (th - Math.log(Math.max(R, 0.3 * KILOPARSEC * scale) / r0) / tanPitch);
      if (r() * (1 + A) > 1 + A * Math.cos(phase)) continue;
      th += gaussian(r) * 0.02;
      x = R * Math.cos(th);
      z = R * Math.sin(th);
      const h = (cls.young ? 0.1 : 0.3) * KILOPARSEC * Math.sqrt(scale);
      y = (r() < 0.5 ? -1 : 1) * expSample(r, h);
    }
    if (clearCentre) {
      const dx = x - clearCentre[0];
      const dy = y - clearCentre[1];
      const dz = z - clearCentre[2];
      if (dx * dx + dy * dy + dz * dz < clearRadius * clearRadius) continue;
    }
    pos[n * 3] = x;
    pos[n * 3 + 1] = y;
    pos[n * 3 + 2] = z;
    absMag[n] = lerp(cls.m[0], cls.m[1], r());
    temp[n] = lerp(cls.t[0], cls.t[1], r());
    n++;
  }

  // sort brightest first (so a draw range keeps the most visible stars)
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => absMag[a]! - absMag[b]!);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const mags = new Float32Array(count);
  order.forEach((src, dst) => {
    positions[dst * 3] = pos[src * 3]!;
    positions[dst * 3 + 1] = pos[src * 3 + 1]!;
    positions[dst * 3 + 2] = pos[src * 3 + 2]!;
    mags[dst] = absMag[src]!;
    blackbodyColorFast(temp[src]!, colors, dst * 3);
  });
  return { count, positions, colors, absMag: mags };
}

/** The Sun's position in the procedural galaxy (metres): 8.2 kpc from the centre, 20 pc above the plane. */
export const SUN_POSITION: [number, number, number] = [8.2 * KILOPARSEC, 20 * PARSEC, 0];

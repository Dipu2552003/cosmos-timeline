/**
 * Where the planets and large moons are on a given date, and how they are tilted.
 *
 * Planets: JPL "Approximate Positions of the Planets" (Standish), elements for
 * 1800–2050. Moon: low-precision lunar series (largest terms of the classical
 * theory). Other moons: mean circular orbits; size and period are right, the
 * position along the orbit is only approximate. Axes and spin: IAU rounded.
 *
 * Positions are metres in the J2000 ecliptic frame; `ECLIPTIC_TO_GALAXY` turns
 * them into the scene's galaxy axes. `d` is days since J2000.0.
 */

import { Mat3d, Vec3d } from '@/core/math64';
import { AU } from '@/core/units';

const DEG = Math.PI / 180;
const OBLIQUITY = 23.43928 * DEG;
const mul = (a: Mat3d, b: Mat3d): Mat3d => new Mat3d().multiplyMatrices(a, b);

/** Dates for which the planet elements are meant (years). */
export const ACCURATE_YEARS: readonly [number, number] = [1800, 2050];

export type PlanetId =
  'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';
export type MoonId = 'moon' | 'io' | 'europa' | 'ganymede' | 'callisto' | 'titan';
export type BodyId = PlanetId | MoonId;

/** [value at J2000, change per century]: a (AU), e, i, L, ϖ, Ω (degrees). */
type Elements = readonly [number, number][];

const ELEMENTS: Record<PlanetId, Elements> = {
  mercury: [
    [0.38709927, 0.00000037],
    [0.20563593, 0.00001906],
    [7.00497902, -0.00594749],
    [252.2503235, 149472.67411175],
    [77.45779628, 0.16047689],
    [48.33076593, -0.12534081],
  ],
  venus: [
    [0.72333566, 0.0000039],
    [0.00677672, -0.00004107],
    [3.39467605, -0.0007889],
    [181.9790995, 58517.81538729],
    [131.60246718, 0.00268329],
    [76.67984255, -0.27769418],
  ],
  earth: [
    [1.00000261, 0.00000562],
    [0.01671123, -0.00004392],
    [-0.00001531, -0.01294668],
    [100.46457166, 35999.37244981],
    [102.93768193, 0.32327364],
    [0, 0],
  ],
  mars: [
    [1.52371034, 0.00001847],
    [0.0933941, 0.00007882],
    [1.84969142, -0.00813131],
    [-4.55343205, 19140.30268499],
    [-23.94362959, 0.44441088],
    [49.55953891, -0.29257343],
  ],
  jupiter: [
    [5.202887, -0.00011607],
    [0.04838624, -0.00013253],
    [1.30439695, -0.00183714],
    [34.39644051, 3034.74612775],
    [14.72847983, 0.21252668],
    [100.47390909, 0.20469106],
  ],
  saturn: [
    [9.53667594, -0.0012506],
    [0.05386179, -0.00050991],
    [2.48599187, 0.00193609],
    [49.95424423, 1222.49362201],
    [92.59887831, -0.41897216],
    [113.66242448, -0.28867794],
  ],
  uranus: [
    [19.18916464, -0.00196176],
    [0.04725744, -0.00004397],
    [0.77263783, -0.00242939],
    [313.23810451, 428.48202785],
    [170.9542763, 0.40805281],
    [74.01692503, 0.04240589],
  ],
  neptune: [
    [30.06992276, 0.00026291],
    [0.00859048, 0.00005105],
    [1.77004347, 0.00035372],
    [-55.12002969, 218.45945325],
    [44.96476227, -0.32241464],
    [131.78422574, -0.00508664],
  ],
};

function solveKepler(m: number, e: number): number {
  let E = m + e * Math.sin(m);
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  return E;
}

/** Elements at day `d`; slow changes stop accumulating far outside their fit. */
function elementsAt(id: PlanetId, d: number) {
  const T = d / 36525;
  const slow = Math.min(30, Math.max(-30, T));
  const [a, e, i, L, peri, node] = ELEMENTS[id].map(
    ([v, rate], k) => v + rate * (k === 3 ? T : slow),
  ) as [number, number, number, number, number, number];
  return { a, e, i: i * DEG, L: L * DEG, peri: peri * DEG, node: node * DEG };
}

function onEllipse(el: ReturnType<typeof elementsAt>, E: number, out: Vec3d): Vec3d {
  const x = el.a * (Math.cos(E) - el.e);
  const y = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  const w = el.peri - el.node;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const cn = Math.cos(el.node);
  const sn = Math.sin(el.node);
  const ci = Math.cos(el.i);
  const u = cw * x - sw * y;
  const v = sw * x + cw * y;
  return out.set((cn * u - sn * ci * v) * AU, (sn * u + cn * ci * v) * AU, Math.sin(el.i) * v * AU);
}

/** Heliocentric position of a planet, J2000 ecliptic, metres. */
export function planetPosition(id: PlanetId, d: number, out = new Vec3d()): Vec3d {
  const el = elementsAt(id, d);
  const m = (((el.L - el.peri) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI);
  return onEllipse(el, solveKepler(m - Math.PI, el.e), out);
}

/** The whole orbit as `n` points (for drawing). */
export function orbitPoints(id: PlanetId, d: number, n: number): Vec3d[] {
  const el = elementsAt(id, d);
  return Array.from({ length: n }, (_, k) => onEllipse(el, (2 * Math.PI * k) / n, new Vec3d()));
}

/** The Moon relative to Earth, J2000 ecliptic, metres. */
export function moonPosition(d: number, out = new Vec3d()): Vec3d {
  const s = (deg: number, rate: number) => ((deg + rate * d) % 360) * DEG;
  const L = s(218.316, 13.17639648);
  const M = s(134.963, 13.06499295);
  const F = s(93.272, 13.2293502);
  const D = s(297.85, 12.19074912);
  const Ms = s(357.529, 0.98560028);
  const lonDeg =
    6.289 * Math.sin(M) +
    1.274 * Math.sin(2 * D - M) +
    0.658 * Math.sin(2 * D) +
    0.214 * Math.sin(2 * M) -
    0.186 * Math.sin(Ms) -
    0.114 * Math.sin(2 * F) -
    (1.397 * d) / 36525; // precession: of-date longitude back to J2000
  const lat =
    (5.128 * Math.sin(F) +
      0.281 * Math.sin(M + F) +
      0.278 * Math.sin(M - F) +
      0.173 * Math.sin(2 * D - F)) *
    DEG;
  const r =
    (385001 - 20905 * Math.cos(M) - 3699 * Math.cos(2 * D - M) - 2956 * Math.cos(2 * D)) * 1000;
  const lon = L + lonDeg * DEG;
  return out.set(
    r * Math.cos(lat) * Math.cos(lon),
    r * Math.cos(lat) * Math.sin(lon),
    r * Math.sin(lat),
  );
}

/** Turn equatorial (ICRF) axes into ecliptic axes. */
const EQUATORIAL_TO_ECLIPTIC = Mat3d.fromAxisAngle(1, 0, 0, -OBLIQUITY);

/** Axes of the equator plane with north pole (ra, dec), in the ecliptic frame. */
function equatorPlane(ra: number, dec: number): Mat3d {
  const node = Mat3d.fromAxisAngle(0, 0, 1, (ra + 90) * DEG);
  const tilt = Mat3d.fromAxisAngle(1, 0, 0, (90 - dec) * DEG);
  return mul(EQUATORIAL_TO_ECLIPTIC, mul(node, tilt));
}

/** North pole (RA, Dec, degrees) and prime meridian (W0, degrees per day). */
export const SPIN: Record<PlanetId, readonly [number, number, number, number]> = {
  mercury: [281.01, 61.41, 329.6, 6.1385],
  venus: [272.76, 67.16, 160.2, -1.4813688],
  earth: [0, 90, 190.147, 360.9856235],
  mars: [317.68, 52.89, 176.63, 350.89198],
  jupiter: [268.06, 64.5, 284.95, 870.536],
  saturn: [40.59, 83.54, 38.9, 810.794],
  uranus: [257.31, -15.18, 203.81, -501.16],
  neptune: [299.36, 43.46, 253.18, 536.313],
};

/**
 * Body-fixed axes → ecliptic. Body x points to 0° longitude on the equator,
 * z to the north pole.
 */
export function bodyAxes(id: PlanetId, d: number): Mat3d {
  const [ra, dec, w0, rate] = SPIN[id];
  const w = ((w0 + rate * d) % 360) * DEG;
  return mul(equatorPlane(ra, dec), Mat3d.fromAxisAngle(0, 0, 1, w));
}

/** Mean orbits of the large moons: parent, radius (km), period (days), longitude at J2000. */
export const SATELLITES: Record<
  Exclude<MoonId, 'moon'>,
  { parent: PlanetId; km: number; period: number; phase: number }
> = {
  io: { parent: 'jupiter', km: 421_800, period: 1.769138, phase: 106 },
  europa: { parent: 'jupiter', km: 671_100, period: 3.551181, phase: 176 },
  ganymede: { parent: 'jupiter', km: 1_070_400, period: 7.154553, phase: 121 },
  callisto: { parent: 'jupiter', km: 1_882_700, period: 16.689018, phase: 84 },
  titan: { parent: 'saturn', km: 1_221_900, period: 15.945, phase: 15 },
};

/** A moon relative to its planet, J2000 ecliptic, metres. */
export function moonOffset(id: MoonId, d: number, out = new Vec3d()): Vec3d {
  if (id === 'moon') return moonPosition(d, out);
  const s = SATELLITES[id];
  const [ra, dec] = SPIN[s.parent];
  const lon = ((s.phase + (360 / s.period) * d) % 360) * DEG;
  // in the planet's equator plane (without its spin)
  return equatorPlane(ra, dec).applyTo(
    out.set(s.km * 1000 * Math.cos(lon), s.km * 1000 * Math.sin(lon), 0),
    out,
  );
}

/**
 * Ecliptic → the scene's galaxy axes (x = −toward centre, y = −north galactic
 * pole, z = −direction of rotation).
 */
export const ECLIPTIC_TO_GALAXY: Mat3d = (() => {
  // rows of the standard ICRF → galactic rotation
  const g = [
    [-0.0548755604, -0.8734370902, -0.4838350155],
    [0.4941094279, -0.44482963, 0.7469822445],
    [-0.867666149, -0.1980763734, 0.4559837762],
  ] as const;
  const [x, y, z] = g;
  const m = Mat3d.identity();
  // prettier-ignore
  Object.assign(m, {
    m00: -x[0], m01: -x[1], m02: -x[2],
    m10: -z[0], m11: -z[1], m12: -z[2],
    m20: -y[0], m21: -y[1], m22: -y[2],
  });
  return mul(m, Mat3d.fromAxisAngle(1, 0, 0, OBLIQUITY));
})();

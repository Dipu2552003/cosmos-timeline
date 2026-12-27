/**
 * Surfaces generated in code (no downloaded imagery). They suggest each world's
 * look; only Earth's coastlines and a few large features are placed from memory
 * of real maps, and even those are rough. Equirectangular, south row first.
 */

import { createRng } from '@/core/random';
import type { BodyId } from './ephemeris';

type Rgb = [number, number, number];
/** Unit vector of the point, plus latitude and longitude in degrees. */
type Painter = (x: number, y: number, z: number, lat: number, lon: number) => Rgb;

const hash = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const at = (i: number, j: number, k: number) => hash(xi + i, yi + j, zi + k);
  return lerp(
    lerp(lerp(at(0, 0, 0), at(1, 0, 0), u), lerp(at(0, 1, 0), at(1, 1, 0), u), v),
    lerp(lerp(at(0, 0, 1), at(1, 0, 1), u), lerp(at(0, 1, 1), at(1, 1, 1), u), v),
    w,
  );
}

/** Fractal noise on the sphere, about 0…1 (no seams or pinching at the poles). */
function fbm(x: number, y: number, z: number, freq: number, octaves = 5, seed = 0): number {
  let sum = 0;
  let amp = 0.5;
  let f = freq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * f + seed, y * f + seed * 2, z * f + seed * 3);
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / (1 - amp * 2);
}

/** Craters: darker floors with bright rims. Returns a brightness factor. */
function craters(seed: number, count: number, maxDeg: number) {
  const r = createRng(seed);
  const list = Array.from({ length: count }, () => {
    const z = r() * 2 - 1;
    const a = r() * 2 * Math.PI;
    const s = Math.sqrt(1 - z * z);
    const size = ((0.15 + 0.85 * r() ** 4) * maxDeg * Math.PI) / 180;
    return { x: s * Math.cos(a), y: s * Math.sin(a), z, size, cos: Math.cos(size * 1.3) };
  });
  return (x: number, y: number, z: number) => {
    let k = 1;
    for (const c of list) {
      const d = x * c.x + y * c.y + z * c.z;
      if (d < c.cos) continue;
      const t = Math.acos(Math.min(1, d)) / c.size;
      if (t < 0.85) k *= 0.86;
      else if (t < 1.15) k *= 1.18;
    }
    return k;
  };
}

/** Rough coastlines as [longitude, latitude] loops. */
const LAND: readonly (readonly number[])[] = [
  // North and Central America
  [
    -168, 66, -156, 71, -128, 70, -95, 69, -82, 73, -62, 60, -56, 51, -66, 44, -75, 38, -81, 31,
    -80, 25, -83, 30, -90, 29, -97, 26, -97, 19, -87, 21, -83, 10, -79, 9, -86, 13, -96, 16, -106,
    23, -112, 30, -117, 33, -124, 40, -125, 48, -135, 58, -152, 60, -165, 55, -158, 58,
  ],
  // Greenland
  [-55, 60, -44, 60, -20, 70, -18, 80, -35, 83, -60, 81, -73, 78, -55, 70],
  // South America
  [
    -78, 8, -62, 11, -50, 1, -35, -6, -40, -22, -48, -28, -58, -38, -65, -42, -68, -55, -73, -50,
    -72, -30, -70, -18, -81, -6, -80, 1,
  ],
  // Africa
  [
    -17, 15, -17, 21, -10, 31, -6, 36, 10, 37, 20, 32, 32, 31, 43, 12, 51, 12, 40, -5, 40, -16, 33,
    -26, 20, -35, 12, -17, 9, -1, 9, 4, -8, 4,
  ],
  // Europe and Asia
  [
    -10, 37, -9, 43, -2, 44, -5, 48, 4, 52, 8, 57, 5, 61, 15, 69, 28, 71, 45, 68, 70, 73, 105, 77,
    140, 73, 170, 70, 180, 66, 163, 60, 157, 51, 140, 54, 135, 43, 129, 35, 121, 39, 122, 30, 110,
    20, 108, 12, 103, 2, 98, 8, 92, 22, 80, 13, 77, 8, 72, 20, 60, 25, 57, 24, 52, 17, 43, 13, 35,
    28, 36, 36, 27, 37, 26, 40, 22, 37, 19, 42, 13, 45, 18, 40, 12, 38, 8, 44, 3, 43, -2, 37,
  ],
  // Britain
  [-5, 50, 1, 51, -2, 56, -4, 58, -6, 55, -3, 54],
  // Japan
  [130, 32, 136, 35, 141, 36, 142, 43, 139, 40, 133, 35],
  // Australia
  [
    114, -22, 122, -18, 131, -12, 136, -12, 142, -11, 146, -19, 153, -28, 150, -37, 140, -38, 131,
    -32, 116, -35,
  ],
  // New Guinea, Borneo, Sumatra, Madagascar, New Zealand
  [131, -1, 141, -3, 150, -10, 141, -9],
  [109, 1, 117, 7, 119, 1, 116, -4, 110, -3],
  [95, 5, 106, -6, 102, -5],
  [44, -12, 50, -15, 47, -25, 44, -20],
  [173, -35, 178, -38, 174, -41, 167, -46, 172, -40],
];

function isLand(lon: number, lat: number): boolean {
  let inside = false;
  for (const p of LAND) {
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const xi = p[i]!;
      const yi = p[i + 1]!;
      const xj = p[j]!;
      const yj = p[j + 1]!;
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

const earth: Painter = (x, y, z, lat, lon) => {
  // ragged coasts: look up a slightly displaced place
  const la = lat + (fbm(x, y, z, 14, 4, 1) - 0.5) * 7;
  const lo = lon + (fbm(x, y, z, 14, 4, 9) - 0.5) * 9;
  const n = fbm(x, y, z, 6, 5, 3);
  const ice =
    step(68, 76, Math.abs(lat) + (n - 0.5) * 14) * (lat < 0 ? 1 : isLand(lo, la) ? 1 : 0.7);
  if (lat < -66 + (n - 0.5) * 10) return shade([225, 232, 238], 0.9 + n * 0.2);
  if (!isLand(lo, la)) {
    const sea = mix([8, 30, 72], [14, 56, 104], n);
    return mix(sea, [220, 230, 238], ice);
  }
  const dry =
    step(0.42, 0.62, fbm(x, y, z, 3, 4, 5)) *
    (1 - step(30, 45, Math.abs(lat))) *
    step(8, 20, Math.abs(lat));
  let c = mix([30, 74, 34], [86, 104, 50], n);
  c = mix(c, [176, 146, 92], Math.min(1, dry * 1.6));
  c = mix(c, [92, 80, 62], step(0.56, 0.72, fbm(x, y, z, 11, 4, 8)));
  c = mix(c, [108, 112, 88], step(50, 66, Math.abs(lat)));
  return mix(c, [232, 236, 240], ice);
};

const spot = (lat: number, lon: number, at: number, along: number, rLat: number, rLon: number) => {
  const dl = ((lon - along + 540) % 360) - 180;
  return Math.hypot((lat - at) / rLat, dl / rLon);
};

function banded(stops: readonly Rgb[], warp: number, seed: number, streaks = 0): Painter {
  return (x, y, z, lat) => {
    // large swirls plus fine streaks drawn out along the bands
    const w =
      (fbm(x, y, z, 5, 5, seed) - 0.5) * warp + (fbm(x, y, z * 7, 7, 5, seed + 8) - 0.5) * streaks;
    const t = ((lat + w + 90) / 180) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.max(0, Math.floor(t)));
    const c = mix(stops[i]!, stops[i + 1]!, step(0.25, 0.75, t - i));
    const grain = fbm(x, y, z * 6, 9, 4, seed + 4) - 0.5;
    return shade(c, 1 + (0.16 + streaks * 0.02) * grain);
  };
}

function painters(id: BodyId): Painter {
  switch (id) {
    case 'earth':
      return earth;
    case 'moon': {
      const c = craters(11, 420, 7);
      const maria: [number, number, number][] = [
        [33, -16, 17],
        [28, 17, 11],
        [9, 31, 13],
        [-8, 51, 9],
        [17, 59, 8],
        [-21, -17, 11],
        [18, -57, 22],
        [-24, -39, 7],
      ];
      return (x, y, z, lat, lon) => {
        const n = fbm(x, y, z, 7, 5, 2);
        let dark = 0;
        for (const [a, o, r] of maria) {
          dark = Math.max(dark, 1 - step(0.7, 1.15, spot(lat, lon, a, o, r, r) + (n - 0.5)));
        }
        return shade(mix([152, 148, 142], [78, 76, 76], dark), (0.8 + 0.4 * n) * c(x, y, z));
      };
    }
    case 'mercury': {
      const c = craters(5, 600, 8);
      return (x, y, z) => shade([140, 128, 116], (0.7 + 0.6 * fbm(x, y, z, 5, 5)) * c(x, y, z));
    }
    case 'venus':
      return (x, y, z, lat) => {
        const n = fbm(x, y, z * 2.5, 3, 5, 6);
        return mix([196, 160, 98], [240, 222, 172], step(0.3, 0.7, n + Math.abs(lat) / 500));
      };
    case 'mars': {
      const c = craters(17, 160, 6);
      return (x, y, z, lat, lon) => {
        const n = fbm(x, y, z, 4, 6, 3);
        const dark = Math.max(
          step(0.5, 0.66, fbm(x, y, z, 2.2, 5, 12)) * (1 - step(45, 65, Math.abs(lat))),
          1 - step(0.6, 1.2, spot(lat, lon, 8, 70, 18, 10) + (n - 0.5)),
        );
        let col = mix([188, 100, 58], [112, 68, 50], dark);
        col = shade(col, (0.82 + 0.36 * n) * (0.5 + 0.5 * c(x, y, z)));
        const cap = step(76, 82, Math.abs(lat) + (n - 0.5) * 12);
        return mix(col, [236, 232, 228], cap);
      };
    }
    case 'jupiter': {
      const bands = banded(
        [
          [120, 108, 100],
          [160, 140, 122],
          [196, 172, 146],
          [150, 112, 84],
          [224, 208, 180],
          [176, 128, 90],
          [232, 222, 200],
          [164, 116, 82],
          [228, 212, 184],
          [156, 120, 92],
          [190, 168, 144],
          [150, 134, 120],
          [112, 104, 98],
        ],
        8,
        21,
        14,
      );
      return (x, y, z, lat, lon) => {
        // the Great Red Spot: an oval with a pale collar and ragged edge
        const d = spot(lat, lon, -22, -60, 8, 14) + (fbm(x, y, z, 24, 4, 22) - 0.5) * 0.7;
        const around = mix(bands(x, y, z, lat, lon), [232, 220, 200], 1 - step(1.1, 1.6, d));
        return mix(
          around,
          mix([150, 62, 40], [196, 112, 76], step(0, 1, d)),
          1 - step(0.75, 1.05, d),
        );
      };
    }
    case 'saturn':
      return banded(
        [
          [128, 120, 110],
          [172, 152, 116],
          [206, 184, 136],
          [188, 164, 118],
          [224, 204, 154],
          [232, 214, 166],
          [222, 200, 150],
          [190, 168, 122],
          [208, 186, 138],
          [176, 158, 122],
          [122, 124, 122],
        ],
        4,
        31,
      );
    case 'uranus':
      return banded(
        [
          [156, 206, 212],
          [164, 218, 222],
          [156, 210, 216],
          [176, 226, 228],
        ],
        3,
        41,
      );
    case 'neptune':
      return banded(
        [
          [58, 88, 170],
          [72, 112, 204],
          [60, 92, 188],
          [86, 128, 214],
          [62, 100, 194],
          [50, 80, 160],
        ],
        8,
        51,
      );
    case 'io':
      return (x, y, z) => {
        const n = fbm(x, y, z, 5, 5, 61);
        const v = fbm(x, y, z, 13, 3, 62);
        const c = mix([214, 190, 92], [232, 222, 148], n);
        return mix(mix(c, [178, 108, 52], step(0.55, 0.68, n)), [52, 36, 30], step(0.68, 0.76, v));
      };
    case 'europa':
      return (x, y, z) => {
        const n = fbm(x, y, z, 4, 5, 71);
        const crack = Math.abs(fbm(x, y, z, 6, 4, 72) - 0.5);
        const c = mix([206, 198, 182], [232, 230, 222], n);
        return mix([146, 104, 76], c, step(0.004, 0.028, crack));
      };
    case 'ganymede': {
      const c = craters(81, 260, 6);
      return (x, y, z) =>
        shade(
          mix([96, 86, 76], [178, 172, 162], step(0.4, 0.6, fbm(x, y, z, 3, 5, 82))),
          c(x, y, z),
        );
    }
    case 'callisto': {
      const c = craters(91, 700, 5);
      return (x, y, z) => shade([88, 78, 68], (0.8 + 0.4 * fbm(x, y, z, 6, 5, 92)) * c(x, y, z));
    }
    case 'titan':
      return (x, y, z) => shade([204, 142, 58], 0.9 + 0.2 * fbm(x, y, z, 2.5, 4, 93));
  }
}

export interface Pixels {
  data: Uint8Array<ArrayBuffer>;
  w: number;
  h: number;
}

function image(w: number, h: number, pixel: (lat: number, lon: number) => number[]): Pixels {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const lat = -90 + (180 * (j + 0.5)) / h;
    for (let i = 0; i < w; i++) {
      const rgba = pixel(lat, -180 + (360 * (i + 0.5)) / w);
      for (let k = 0; k < 4; k++) data[(j * w + i) * 4 + k] = Math.min(255, rgba[k] ?? 255);
    }
  }
  return { data, w, h };
}

const DEG = Math.PI / 180;
const onSphere = (lat: number, lon: number): [number, number, number] => [
  Math.cos(lat * DEG) * Math.cos(lon * DEG),
  Math.cos(lat * DEG) * Math.sin(lon * DEG),
  Math.sin(lat * DEG),
];

/** RGBA pixels for a world's surface, or for Earth's clouds. Slow: run off the main thread. */
export function paintSurface(id: BodyId | 'clouds'): Pixels {
  if (id === 'clouds') {
    // white, with coverage in alpha
    return image(1024, 512, (lat, lon) => {
      const [x, y, z] = onSphere(lat, lon);
      const swirl = fbm(x, y, z, 3, 4, 101) * 2.2;
      const n = fbm(x + swirl * 0.25, y - swirl * 0.25, z * 1.8, 4.5, 6, 102);
      return [245, 247, 250, 235 * step(0.48, 0.72, n)];
    });
  }
  const paint = painters(id);
  const w = id === 'earth' || id === 'moon' || id === 'mars' || id === 'jupiter' ? 1024 : 512;
  return image(w, w / 2, (lat, lon) => paint(...onSphere(lat, lon), lat, lon));
}

/** Saturn's rings, inner to outer (metres along u); alpha is how much they block. */
export const RING_INNER = 74_500_000;
export const RING_OUTER = 136_800_000;

export function paintRings(): Pixels {
  const w = 1024;
  const data = new Uint8Array(w * 4);
  const r = createRng(7);
  const fine = Array.from({ length: 128 }, () => r());
  for (let i = 0; i < w; i++) {
    const km = (RING_INNER + ((RING_OUTER - RING_INNER) * (i + 0.5)) / w) / 1000;
    // C ring faint, B ring dense, Cassini division, A ring with the Encke gap
    let a = km < 92_000 ? 0.18 : km < 117_580 ? 0.85 : km < 122_170 ? 0.08 : 0.62;
    if (Math.abs(km - 133_590) < 200) a = 0.02;
    const grain = 0.75 + 0.5 * fine[(i * 7) % 128]! * fine[Math.floor(i / 9) % 128]!;
    data.set([214 * grain, 196 * grain, 164 * grain, 255 * a], i * 4);
  }
  return { data, w, h: 1 };
}

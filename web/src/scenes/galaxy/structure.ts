/**
 * What makes a spiral galaxy read as one from outside (PROCEDURAL, like the
 * stars): unresolved starlight, dust lanes on the inner edge of the arms and
 * pink star-forming regions on the arm crests. Same spiral law as the stars.
 */

import { createRng, gaussian } from '@/core/random';
import { KILOPARSEC } from '@/core/units';
import type { GalaxyOptions } from './proceduralGalaxy';

export interface Sprites {
  /** xyz in metres, galaxy frame (disk in the x–z plane). */
  positions: Float32Array;
  colors: Float32Array;
  /** World radius per sprite, metres. */
  radius: Float32Array;
}

function shape(opts: GalaxyOptions) {
  const scale = opts.scale ?? 1;
  const tanPitch = Math.tan(opts.pitch ?? (12 * Math.PI) / 180);
  const arms = opts.arms ?? 4;
  const h = opts.diskScaleLength ?? 2.6 * KILOPARSEC * scale;
  /** 0 on an arm crest, ±π between arms. */
  const phase = (R: number, th: number) => {
    const p =
      arms *
      (th - Math.log(Math.max(R, 0.3 * KILOPARSEC * scale) / (3 * KILOPARSEC * scale)) / tanPitch);
    return Math.atan2(Math.sin(p), Math.cos(p));
  };
  return { scale, arms, h, phase };
}

/** Darkens and reddens stars that lie in the dust lanes. Changes `colors` in place. */
export function applyDust(
  positions: Float32Array,
  colors: Float32Array,
  opts: GalaxyOptions,
): void {
  const { scale, h, phase } = shape(opts);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    const R = Math.hypot(x, z);
    if (R < 0.3 * h) continue;
    const lane = Math.exp(-(((phase(R, Math.atan2(z, x)) - 1.1) / 0.55) ** 2));
    const plane = Math.exp(-((y / (0.25 * KILOPARSEC * scale)) ** 2));
    const d = 0.8 * lane * plane;
    colors[i] = colors[i]! * (1 - 0.8 * d);
    colors[i + 1] = colors[i + 1]! * (1 - 0.9 * d);
    colors[i + 2] = colors[i + 2]! * (1 - d);
  }
}

function sprites(n: number, fill: (i: number, s: Sprites) => void): Sprites {
  const s = {
    positions: new Float32Array(n * 3),
    colors: new Float32Array(n * 3),
    radius: new Float32Array(n),
  };
  for (let i = 0; i < n; i++) fill(i, s);
  return s;
}

function put(s: Sprites, i: number, p: number[], c: number[], radius: number): void {
  s.positions.set(p, i * 3);
  s.colors.set(c, i * 3);
  s.radius[i] = radius;
}

/** Soft starlight too faint to show as single stars: warm core, bluer arms. */
export function glowSprites(n: number, opts: GalaxyOptions): Sprites {
  const { scale, h, phase } = shape(opts);
  const r = createRng((opts.seed ?? 2026) + 1);
  return sprites(n, (i, s) => {
    if (r() < 0.16) {
      const rad = -0.6 * KILOPARSEC * scale * Math.log(1 - r());
      const th = r() * Math.PI * 2;
      const c = 2 * r() - 1;
      const q = Math.sqrt(1 - c * c);
      put(
        s,
        i,
        [rad * q * Math.cos(th), rad * c * 0.55, rad * q * Math.sin(th)],
        [1, 0.74, 0.45],
        0.55 * KILOPARSEC * scale,
      );
      return;
    }
    if (r() < 0.22) {
      // a broad, even disc under the arms
      const R = -h * Math.log((1 - r()) * (1 - r()));
      const th = r() * Math.PI * 2;
      const fade = R > 5.5 * h ? 0 : 0.35;
      put(
        s,
        i,
        [R * Math.cos(th), 0, R * Math.sin(th)],
        [fade, 0.8 * fade, 0.66 * fade],
        1.3 * KILOPARSEC * scale,
      );
      return;
    }
    let R: number;
    let th: number;
    let crest: number;
    do {
      R = -h * Math.log((1 - r()) * (1 - r()));
      th = r() * Math.PI * 2;
      crest = 0.5 + 0.5 * Math.cos(phase(R, th));
    } while (R > 5.5 * h || r() > 0.04 + 0.96 * crest ** 3);
    const inner = Math.exp(-R / h);
    const blue = crest ** 2 * (1 - inner);
    // ragged, patchy arms rather than perfect curves
    th +=
      gaussian(r) * 0.07 + 0.09 * Math.sin((3.1 * R) / h + 2 * th) + 0.05 * Math.sin((7.7 * R) / h);
    const lum = 0.35 + 1.1 * r() ** 2;
    put(
      s,
      i,
      [R * Math.cos(th), gaussian(r) * 0.12 * KILOPARSEC * scale, R * Math.sin(th)],
      [lum * (1 - 0.62 * blue), lum * (0.76 - 0.16 * blue), lum * (0.55 + 0.45 * blue)],
      (0.14 + 0.6 * r() ** 2) * KILOPARSEC * scale,
    );
  });
}

/** Star-forming (H II) regions, strung along the arm crests. */
export function nebulaSprites(n: number, opts: GalaxyOptions): Sprites {
  const { scale, h, phase } = shape(opts);
  const r = createRng((opts.seed ?? 2026) + 2);
  return sprites(n, (i, s) => {
    let R: number;
    let th: number;
    do {
      R = -h * Math.log((1 - r()) * (1 - r()));
      th = r() * Math.PI * 2;
    } while (R < 0.9 * h || R > 4.5 * h || Math.abs(phase(R, th) - 0.25) > 0.4);
    put(
      s,
      i,
      [R * Math.cos(th), gaussian(r) * 0.05 * KILOPARSEC * scale, R * Math.sin(th)],
      [1, 0.28 + 0.15 * r(), 0.5 + 0.2 * r()],
      (0.06 + 0.12 * r() ** 3) * KILOPARSEC * scale,
    );
  });
}

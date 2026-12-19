import { describe, expect, it } from 'vitest';
import { KILOPARSEC, PARSEC } from '@/core/units';
import { generateGalaxyStars, SUN_POSITION } from './proceduralGalaxy';

const N = 20000;
const g = generateGalaxyStars({ count: N, clearCentre: SUN_POSITION, clearRadius: 2 * PARSEC });

describe('procedural galaxy', () => {
  it('produces the requested number of stars, deterministically', () => {
    expect(g.count).toBe(N);
    const again = generateGalaxyStars({ count: 500 });
    const again2 = generateGalaxyStars({ count: 500 });
    expect(Array.from(again.positions.slice(0, 30))).toEqual(
      Array.from(again2.positions.slice(0, 30)),
    );
  });

  it('is sorted brightest first', () => {
    for (let i = 1; i < N; i++) expect(g.absMag[i]!).toBeGreaterThanOrEqual(g.absMag[i - 1]!);
  });

  it('keeps the area around the Sun clear', () => {
    let min = Infinity;
    for (let i = 0; i < N; i++) {
      const dx = g.positions[i * 3]! - SUN_POSITION[0];
      const dy = g.positions[i * 3 + 1]! - SUN_POSITION[1];
      const dz = g.positions[i * 3 + 2]! - SUN_POSITION[2];
      min = Math.min(min, Math.hypot(dx, dy, dz));
    }
    expect(min).toBeGreaterThanOrEqual(2 * PARSEC * 0.999);
  });

  it('has a thin disk and an exponential radial profile', () => {
    const absY: number[] = [];
    const radii: number[] = [];
    for (let i = 0; i < N; i++) {
      const x = g.positions[i * 3]!;
      const y = g.positions[i * 3 + 1]!;
      const z = g.positions[i * 3 + 2]!;
      const R = Math.hypot(x, z);
      if (R > 4 * KILOPARSEC) absY.push(Math.abs(y));
      radii.push(R);
    }
    absY.sort((a, b) => a - b);
    radii.sort((a, b) => a - b);
    const medianZ = absY[absY.length >> 1]! / KILOPARSEC;
    expect(medianZ).toBeGreaterThan(0.05);
    expect(medianZ).toBeLessThan(0.3); // ln 2 × 0.3 kpc ≈ 0.21 for old stars, thinner for young
    const medianR = radii[radii.length >> 1]! / KILOPARSEC;
    expect(medianR).toBeGreaterThan(2.5);
    expect(medianR).toBeLessThan(5.5);
  });

  it('has valid colours (max channel 1) and a realistic magnitude range', () => {
    for (let i = 0; i < N; i += 97) {
      const c = [g.colors[i * 3]!, g.colors[i * 3 + 1]!, g.colors[i * 3 + 2]!];
      expect(Math.max(...c)).toBeCloseTo(1, 2);
      expect(Math.min(...c)).toBeGreaterThanOrEqual(0);
    }
    expect(g.absMag[0]!).toBeLessThan(-3); // some luminous O/B stars
    expect(g.absMag[N - 1]!).toBeGreaterThan(8); // and faint M dwarfs
  });
});
